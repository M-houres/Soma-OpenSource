import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants as fsConstants, createReadStream } from 'node:fs'
import { hostname } from 'node:os'
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
  type FileHandle
} from 'node:fs/promises'
import { extname, join, relative, resolve } from 'node:path'

import { sanitizeNodeTlsEnvironment } from '@aipoch/environment'

import {
  parseSomaCasePackage,
  parseSomaCaseDataManifest,
  type SomaCaseDataManifest,
  type SomaCasePackage,
  type SomaCaseValidationCheck,
  type SomaCaseWorkflowStep
} from '../../shared/soma-case-package'
import {
  assertSomaCaseCompatibility,
  SomaCaseCompatibilityError
} from '../../shared/soma-case-compatibility'
import {
  SOMA_CASE_RUNS_DIR,
  somaCaseProjectReceiptSchema,
  somaCaseRunSnapshotSchema,
  type SomaCaseCancelRunResult,
  type SomaCaseRunSnapshot,
  type SomaCaseRunStep
} from '../../shared/soma-cases'
import {
  getSomaProjectResourceRoot,
  readSomaProjectResourceLock,
  assertSomaProjectResourceCompatibility,
  SomaProjectResourceLockUnavailableError
} from './project-resources'
import type { SomaResourceLock } from '../../shared/soma-resource-lock'
import {
  affectedSomaCaseStepIds,
  changedSomaCaseVariableIds,
  resolveSomaCaseVariables,
  SomaCaseVariableError,
  type SomaCaseVariableValues
} from '../../shared/soma-case-variables'
import {
  assertSomaCaseRuntimesAvailable,
  assertSomaCaseScriptLock,
  SomaCaseScriptLockError
} from './case-script-lock'
import {
  materializeSomaCaseBundledSnapshots,
  SomaCaseBundledSnapshotError
} from './bundled-snapshots'
import { terminateProcessTree } from '../process-tree'

const RUN_RECORD_FILE = 'run.json'
const RUN_LOCK_FILE = '.soma-case/run.lock'
const RUN_LOCK_SCHEMA_VERSION = 1
const RUN_HOST = hostname()
const MAX_LOG_BYTES = 256 * 1024
const STEP_TIMEOUT_MS = 15 * 60 * 1000
const LEGACY_STALE_LOCK_AGE_MS = 2 * 60 * 1000
const PROCESS_EXIT_FALLBACK_MS = 5_000

export type SomaCaseRunnerDependencies = Readonly<{
  dataRoot: string
  somaVersion?: string
  platform?: NodeJS.Platform
  getAvailableResources(): Promise<SomaResourceLock>
}>

export type SomaCaseRunOptions = Readonly<{
  mode?: 'full' | 'incremental'
  variables?: Readonly<Record<string, unknown>>
  approvedStepIds?: readonly string[]
}>

export class SomaCaseRunError extends Error {
  constructor(
    readonly code:
      | 'case-project-not-found'
      | 'case-project-invalid'
      | 'case-run-conflict'
      | 'case-step-failed'
      | 'case-validation-failed'
      | 'case-run-blocked'
      | 'case-run-cancelled',
    message: string
  ) {
    super(message)
    this.name = 'SomaCaseRunError'
  }
}

const isMissing = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')

const readRegularFile = async (path: string, maxBytes = 4 * 1024 * 1024): Promise<string> => {
  let details
  try {
    details = await lstat(path)
  } catch (error) {
    if (isMissing(error))
      throw new SomaCaseRunError('case-project-not-found', `${path} is missing.`)
    throw error
  }
  if (!details.isFile() || details.isSymbolicLink())
    throw new SomaCaseRunError('case-project-invalid', `${path} is not a regular file.`)
  if (details.size > maxBytes)
    throw new SomaCaseRunError('case-project-invalid', `${path} exceeds the supported size.`)
  return readFile(path, 'utf8')
}

const pathInside = (root: string, relativePath: string): string => {
  const target = resolve(root, ...relativePath.split('/'))
  const relation = relative(root, target)
  if (!relation || relation.startsWith('..') || relation.includes(':'))
    throw new SomaCaseRunError('case-project-invalid', `Path escapes the Project: ${relativePath}`)
  return target
}

const writeJsonAtomically = async (path: string, value: unknown): Promise<void> => {
  const temporary = `${path}.${randomUUID()}.tmp`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600
  })
  const { rename } = await import('node:fs/promises')
  await rename(temporary, path)
}

const executableFor = (scriptPath: string): { command: string; args: string[] } => {
  switch (extname(scriptPath).toLowerCase()) {
    case '.mjs':
    case '.js':
      return {
        command: process.execPath,
        args: [
          ...(process.env.SOMA_CASE_NODE_PRELOAD
            ? ['--require', process.env.SOMA_CASE_NODE_PRELOAD]
            : []),
          scriptPath
        ]
      }
    case '.py':
      return { command: process.platform === 'win32' ? 'python' : 'python3', args: [scriptPath] }
    case '.ps1':
      return {
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-File', scriptPath]
      }
    default:
      throw new SomaCaseRunError(
        'case-project-invalid',
        `Unsupported case script type: ${extname(scriptPath) || '(none)'}`
      )
  }
}

type ProcessTermination = 'cancelled' | 'timeout'
type ProcessResult = Readonly<{
  exitCode: number
  stdout: string
  stderr: string
  termination?: ProcessTermination
}>

const runProcess = async (
  command: string,
  args: string[],
  cwd: string,
  environment: Readonly<Record<string, string>> = {},
  signal?: AbortSignal
): Promise<ProcessResult> =>
  new Promise((resolvePromise, rejectPromise) => {
    if (signal?.aborted) {
      resolvePromise({ exitCode: 1, stdout: '', stderr: '', termination: 'cancelled' })
      return
    }
    const child = spawn(command, args, {
      cwd,
      env: sanitizeNodeTlsEnvironment({
        ...process.env,
        ...(command === process.execPath ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        SOMA_CASE_PROJECT_ROOT: cwd,
        ...environment
      }),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    const capture = (current: string, chunk: Buffer): string =>
      current.length >= MAX_LOG_BYTES
        ? current
        : current + chunk.subarray(0, Math.max(0, MAX_LOG_BYTES - current.length)).toString('utf8')
    let termination: ProcessTermination | undefined
    let settled = false
    let fallbackTimer: NodeJS.Timeout | undefined
    const cleanup = (): void => {
      clearTimeout(timeoutTimer)
      if (fallbackTimer) clearTimeout(fallbackTimer)
      signal?.removeEventListener('abort', onAbort)
    }
    const settle = (exitCode: number): void => {
      if (settled) return
      settled = true
      cleanup()
      resolvePromise({ exitCode, stdout, stderr, ...(termination ? { termination } : {}) })
    }
    const terminate = (reason: ProcessTermination): void => {
      if (termination) return
      termination = reason
      fallbackTimer = setTimeout(() => settle(1), PROCESS_EXIT_FALLBACK_MS)
      fallbackTimer.unref()
      void terminateProcessTree(child)
    }
    const onAbort = (): void => terminate('cancelled')
    const timeoutTimer = setTimeout(() => terminate('timeout'), STEP_TIMEOUT_MS)
    timeoutTimer.unref()
    signal?.addEventListener('abort', onAbort, { once: true })
    child.stdout.on('data', (chunk: Buffer) => {
      stdout = capture(stdout, chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = capture(stderr, chunk)
    })
    child.once('error', (error) => {
      if (settled) return
      settled = true
      cleanup()
      rejectPromise(error)
    })
    child.once('close', (code) => {
      settle(code ?? 1)
    })
  })

const hashFile = async (
  path: string
): Promise<Readonly<{ bytes: number; sha256: string }> | null> => {
  try {
    const details = await lstat(path)
    if (!details.isFile() || details.isSymbolicLink()) return null
    const digest = createHash('sha256')
    for await (const chunk of createReadStream(path)) digest.update(chunk)
    return { bytes: details.size, sha256: digest.digest('hex') }
  } catch {
    return null
  }
}

const orderedSteps = (steps: readonly SomaCaseWorkflowStep[]): SomaCaseWorkflowStep[] => {
  const byId = new Map(steps.map((step) => [step.id, step]))
  const completed = new Set<string>()
  const ordered: SomaCaseWorkflowStep[] = []
  while (ordered.length < steps.length) {
    const next = steps.find(
      (step) =>
        !completed.has(step.id) && step.needs.every((dependency) => completed.has(dependency))
    )
    if (!next)
      throw new SomaCaseRunError('case-project-invalid', 'Case workflow has no valid order.')
    ordered.push(next)
    completed.add(next.id)
    byId.delete(next.id)
  }
  return ordered
}

const fileExists = async (path: string): Promise<boolean> => {
  try {
    const details = await lstat(path)
    return details.isFile() && !details.isSymbolicLink()
  } catch {
    return false
  }
}

const throwIfRunCancelled = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw new SomaCaseRunError('case-run-cancelled', 'Case run cancelled by the user.')
  }
}

type ProjectRunLock = Readonly<{
  schemaVersion: typeof RUN_LOCK_SCHEMA_VERSION
  projectId: string
  runId: string
  pid: number
  host: string
  startedAt: string
}>

const parseProjectRunLock = (raw: string): ProjectRunLock | null => {
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    const candidate = value as Record<string, unknown>
    if (
      candidate.schemaVersion !== RUN_LOCK_SCHEMA_VERSION ||
      typeof candidate.projectId !== 'string' ||
      typeof candidate.runId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
        candidate.runId
      ) ||
      !Number.isSafeInteger(candidate.pid) ||
      (candidate.pid as number) <= 0 ||
      typeof candidate.host !== 'string' ||
      typeof candidate.startedAt !== 'string'
    ) {
      return null
    }
    return candidate as ProjectRunLock
  } catch {
    return null
  }
}

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'EPERM')
  }
}

const recoverInterruptedRun = async (runsDirectory: string, runId: string): Promise<void> => {
  const recordPath = join(runsDirectory, runId, RUN_RECORD_FILE)
  let snapshot: SomaCaseRunSnapshot
  try {
    snapshot = somaCaseRunSnapshotSchema.parse(JSON.parse(await readFile(recordPath, 'utf8')))
  } catch {
    return
  }
  if (snapshot.status !== 'running') return
  for (const step of snapshot.steps) {
    if (step.status === 'running') {
      step.status = 'failed'
      step.completedAt ??= new Date().toISOString()
      step.message = 'Soma exited before this step completed.'
    } else if (step.status === 'pending') {
      step.status = 'skipped'
      step.validation = 'not-run'
    }
  }
  snapshot.status = 'failed'
  snapshot.completedAt = new Date().toISOString()
  snapshot.message =
    'Soma exited before this run completed. The stale run lock was recovered before starting a new run.'
  await writeJsonAtomically(recordPath, snapshot)
}

const recoverInterruptedRunsWithoutLock = async (runsDirectory: string): Promise<void> => {
  let entries
  try {
    entries = await readdir(runsDirectory, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return
    throw error
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    await recoverInterruptedRun(runsDirectory, entry.name)
  }
}

const recoverStaleRunLock = async (lockPath: string, runsDirectory: string): Promise<boolean> => {
  let details
  let raw: string
  try {
    details = await lstat(lockPath)
    raw = await readFile(lockPath, 'utf8')
  } catch (error) {
    return isMissing(error)
  }
  if (!details.isFile() || details.isSymbolicLink()) return false
  const lock = parseProjectRunLock(raw)
  const ageMs = Math.max(0, Date.now() - details.mtimeMs)
  const stale = lock
    ? lock.pid === process.pid
      ? false
      : lock.host === RUN_HOST
        ? !isProcessAlive(lock.pid)
        : ageMs >= LEGACY_STALE_LOCK_AGE_MS
    : ageMs >= LEGACY_STALE_LOCK_AGE_MS
  if (!stale) return false

  const quarantinePath = `${lockPath}.${randomUUID()}.stale`
  try {
    await rename(lockPath, quarantinePath)
  } catch (error) {
    return isMissing(error)
  }
  let quarantined: string
  try {
    quarantined = await readFile(quarantinePath, 'utf8')
  } catch {
    await rm(quarantinePath, { force: true }).catch(() => undefined)
    return false
  }
  if (quarantined !== raw) {
    try {
      await rename(quarantinePath, lockPath)
    } catch {
      await rm(quarantinePath, { force: true }).catch(() => undefined)
    }
    return false
  }
  await rm(quarantinePath, { force: true })
  if (lock) await recoverInterruptedRun(runsDirectory, lock.runId)
  else await recoverInterruptedRunsWithoutLock(runsDirectory)
  return true
}

const acquireProjectRunLock = async (
  lockPath: string,
  runsDirectory: string
): Promise<FileHandle> => {
  const openLock = (): Promise<FileHandle> =>
    open(lockPath, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL, 0o600)
  try {
    return await openLock()
  } catch {
    if (!(await recoverStaleRunLock(lockPath, runsDirectory))) {
      throw new SomaCaseRunError(
        'case-run-conflict',
        'Another case run is already active in this Project.'
      )
    }
    try {
      return await openLock()
    } catch {
      throw new SomaCaseRunError(
        'case-run-conflict',
        'Another case run is already active in this Project.'
      )
    }
  }
}

const releaseProjectRunLock = async (lockPath: string, runId: string): Promise<void> => {
  try {
    const lock = parseProjectRunLock(await readFile(lockPath, 'utf8'))
    if (lock?.runId === runId) await rm(lockPath, { force: true })
  } catch (error) {
    if (!isMissing(error)) throw error
  }
}

const assertRequiredResourcesPresent = (
  lock: NonNullable<Awaited<ReturnType<typeof readSomaProjectResourceLock>>>,
  resources: Readonly<{
    skills: readonly { id: string; required: boolean }[]
    connectors: readonly { id: string; required: boolean }[]
  }>
): void => {
  const skillIds = new Set(
    lock.resources.filter((entry) => entry.kind === 'skill').map((entry) => entry.id)
  )
  const connectorIds = new Set(
    lock.resources.filter((entry) => entry.kind === 'connector').map((entry) => entry.id)
  )
  const missing = [
    ...resources.skills
      .filter(({ required }) => required)
      .filter(({ id }) => !skillIds.has(id))
      .map(({ id }) => `skill:${id}`),
    ...resources.connectors
      .filter(({ required }) => required)
      .filter(({ id }) => !connectorIds.has(id))
      .map(({ id }) => `connector:${id}`)
  ]
  if (missing.length > 0) {
    throw new SomaCaseRunError(
      'case-run-blocked',
      `Required resources are not pinned in this Project: ${missing.join(', ')}.`
    )
  }
}

const assertCaseDataManifest = async (
  root: string,
  casePackage: {
    id: string
    dataManifest: {
      manifestPath: string
      downloadRequired: boolean
      rawDataBundled: boolean
    }
  }
): Promise<SomaCaseDataManifest> => {
  if (casePackage.dataManifest.rawDataBundled) {
    throw new SomaCaseRunError(
      'case-project-invalid',
      'Raw data is bundled in this case package, which is not allowed.'
    )
  }
  const manifestPath = pathInside(root, casePackage.dataManifest.manifestPath)
  const parsed = parseSomaCaseDataManifest(await readRegularFile(manifestPath))
  if (!parsed.ok) {
    throw new SomaCaseRunError('case-project-invalid', 'The case data manifest is invalid.')
  }
  if (parsed.value.caseId !== casePackage.id) {
    throw new SomaCaseRunError(
      'case-project-invalid',
      'The case data manifest belongs to a different case.'
    )
  }
  for (const dataset of parsed.value.datasets) {
    if (!(await fileExists(pathInside(root, dataset.fetch.script)))) {
      throw new SomaCaseRunError(
        'case-project-invalid',
        `The data fetch script is missing: ${dataset.fetch.script}`
      )
    }
  }
  try {
    await materializeSomaCaseBundledSnapshots(root, parsed.value)
  } catch (error) {
    if (error instanceof SomaCaseBundledSnapshotError) {
      throw new SomaCaseRunError('case-project-invalid', error.message)
    }
    throw error
  }
  return parsed.value
}

const assertCaseScripts = async (
  root: string,
  casePackage: Pick<SomaCasePackage, 'workflow'>,
  dataManifest: SomaCaseDataManifest
): Promise<void> => {
  try {
    const lock = await assertSomaCaseScriptLock({
      root,
      casePackage,
      dataManifest
    })
    await assertSomaCaseRuntimesAvailable(lock)
  } catch (error) {
    if (error instanceof SomaCaseScriptLockError) {
      throw new SomaCaseRunError(
        error.code === 'runtime-unavailable' ? 'case-run-blocked' : 'case-project-invalid',
        error.message
      )
    }
    throw error
  }
}

const validateCheck = async (
  root: string,
  check: SomaCaseValidationCheck
): Promise<{ passed: boolean; message: string }> => {
  const [relativePath, ...parameters] = check.target.split('|')
  if (!relativePath) return { passed: false, message: `Validation ${check.id} has no target.` }
  const target = pathInside(root, relativePath)
  if (check.kind === 'file-exists') {
    return (await fileExists(target))
      ? { passed: true, message: `File exists: ${relativePath}` }
      : { passed: false, message: `Missing file: ${relativePath}` }
  }
  if (check.kind === 'file-openable') {
    try {
      await readFile(target)
      return { passed: true, message: `File is readable: ${relativePath}` }
    } catch {
      return { passed: false, message: `File is not readable: ${relativePath}` }
    }
  }
  if (check.kind === 'sha256-matches') {
    const expected = parameters[0]?.toLowerCase()
    if (!expected || !/^[a-f0-9]{64}$/u.test(expected)) {
      return { passed: false, message: `Validation ${check.id} needs a SHA-256 digest.` }
    }
    try {
      const actual = createHash('sha256')
        .update(await readFile(target))
        .digest('hex')
      return actual === expected
        ? { passed: true, message: `SHA-256 matches ${relativePath}` }
        : { passed: false, message: `SHA-256 mismatch for ${relativePath}.` }
    } catch {
      return { passed: false, message: `Could not hash ${relativePath}.` }
    }
  }
  if (check.kind === 'column-count') {
    try {
      const line = (await readFile(target, 'utf8')).split(/\r?\n/u).find(Boolean) ?? ''
      const columns = line.length === 0 ? 0 : line.split(',').length
      const minimum = Number(parameters[0] ?? 1)
      const maximum = parameters[1] ? Number(parameters[1]) : Number.POSITIVE_INFINITY
      return columns >= minimum && columns <= maximum
        ? { passed: true, message: `${columns} columns in ${relativePath}` }
        : { passed: false, message: `Expected ${minimum}-${maximum} columns, found ${columns}.` }
    } catch {
      return { passed: false, message: `Could not count columns in ${relativePath}.` }
    }
  }
  if (check.kind === 'row-count') {
    try {
      const rows = (await readFile(target, 'utf8')).split(/\r?\n/u).filter(Boolean).length - 1
      const minimum = Number(parameters[0] ?? 1)
      const maximum = parameters[1] ? Number(parameters[1]) : Number.POSITIVE_INFINITY
      return rows >= minimum && rows <= maximum
        ? { passed: true, message: `${rows} rows in ${relativePath}` }
        : { passed: false, message: `Expected ${minimum}-${maximum} rows, found ${rows}.` }
    } catch {
      return { passed: false, message: `Could not count rows in ${relativePath}.` }
    }
  }
  if (check.kind === 'required-value') {
    try {
      const expected = parameters.join('|')
      return (await readFile(target, 'utf8')).includes(expected)
        ? { passed: true, message: `Required value found in ${relativePath}` }
        : { passed: false, message: `Required value is missing from ${relativePath}.` }
    } catch {
      return { passed: false, message: `Could not read ${relativePath}.` }
    }
  }
  return {
    passed: false,
    message: `Validation kind ${check.kind} is not executable in this Soma build.`
  }
}

const latestRecord = async (runsDirectory: string): Promise<SomaCaseRunSnapshot | null> => {
  let entries
  try {
    entries = await readdir(runsDirectory, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
  const records: SomaCaseRunSnapshot[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    try {
      records.push(
        somaCaseRunSnapshotSchema.parse(
          JSON.parse(await readRegularFile(join(runsDirectory, entry.name, RUN_RECORD_FILE)))
        )
      )
    } catch {
      continue
    }
  }
  return records.sort((left, right) => right.startedAt.localeCompare(left.startedAt))[0] ?? null
}

const digestStepOutputs = async (
  root: string,
  step: SomaCaseWorkflowStep
): Promise<NonNullable<SomaCaseRunStep['outputDigests']>> => {
  const digests: NonNullable<SomaCaseRunStep['outputDigests']> = []
  for (const output of step.outputs) {
    const digest = await hashFile(pathInside(root, output))
    if (!digest) {
      throw new SomaCaseRunError(
        'case-validation-failed',
        `Declared output is missing or not a regular file: ${output}`
      )
    }
    digests.push({ path: output, ...digest })
  }
  return digests
}

export class SomaCaseRunner {
  private readonly activeRuns = new Map<
    string,
    Readonly<{ runId: string; controller: AbortController }>
  >()

  constructor(private readonly dependencies: SomaCaseRunnerDependencies) {}

  async latest(projectId: string): Promise<SomaCaseRunSnapshot | null> {
    const root = getSomaProjectResourceRoot(this.dependencies.dataRoot, projectId)
    return latestRecord(join(root, ...SOMA_CASE_RUNS_DIR.split('/')))
  }

  async cancel(projectId: string, runId?: string): Promise<SomaCaseCancelRunResult> {
    const active = this.activeRuns.get(projectId)
    if (!active || (runId !== undefined && active.runId !== runId)) {
      return { cancelled: false }
    }
    active.controller.abort()
    return { cancelled: true, runId: active.runId }
  }

  async run(projectId: string, options: SomaCaseRunOptions = {}): Promise<SomaCaseRunSnapshot> {
    if (this.activeRuns.has(projectId)) {
      throw new SomaCaseRunError(
        'case-run-conflict',
        'Another case run is already active in this Project.'
      )
    }
    const runId = randomUUID()
    const controller = new AbortController()
    const active = { runId, controller }
    this.activeRuns.set(projectId, active)
    try {
      return await this.executeRun(projectId, options, runId, controller.signal)
    } finally {
      if (this.activeRuns.get(projectId) === active) this.activeRuns.delete(projectId)
    }
  }

  private async executeRun(
    projectId: string,
    options: SomaCaseRunOptions,
    runId: string,
    signal: AbortSignal
  ): Promise<SomaCaseRunSnapshot> {
    throwIfRunCancelled(signal)
    const root = getSomaProjectResourceRoot(this.dependencies.dataRoot, projectId)
    const receipt = somaCaseProjectReceiptSchema.parse(
      JSON.parse(await readRegularFile(join(root, '.soma-case', 'import.json')))
    )
    const parsed = parseSomaCasePackage(await readRegularFile(join(root, 'case.yaml')))
    if (!parsed.ok)
      throw new SomaCaseRunError('case-project-invalid', 'The Project case.yaml is invalid.')
    const casePackage = parsed.value
    if (casePackage.id !== receipt.caseId || casePackage.version !== receipt.version)
      throw new SomaCaseRunError(
        'case-project-invalid',
        'The Project case receipt does not match case.yaml.'
      )
    try {
      assertSomaCaseCompatibility(casePackage, {
        somaVersion: this.dependencies.somaVersion ?? process.env.npm_package_version ?? '1.0.0',
        platform: this.dependencies.platform ?? process.platform
      })
    } catch (error) {
      if (error instanceof SomaCaseCompatibilityError) {
        throw new SomaCaseRunError('case-run-blocked', error.message)
      }
      throw error
    }
    const resourceLock = await readSomaProjectResourceLock(this.dependencies.dataRoot, projectId)
    if (!resourceLock) {
      throw new SomaCaseRunError(
        'case-run-blocked',
        'This Project has no resource lock. Start one research Session first so Soma can pin its real resources.'
      )
    }
    assertRequiredResourcesPresent(resourceLock, casePackage.requiredResources)
    try {
      await assertSomaProjectResourceCompatibility(
        this.dependencies.dataRoot,
        projectId,
        await this.dependencies.getAvailableResources()
      )
    } catch (error) {
      if (error instanceof SomaProjectResourceLockUnavailableError) {
        throw new SomaCaseRunError('case-run-blocked', error.message)
      }
      throw error
    }
    const dataManifest = await assertCaseDataManifest(root, casePackage)
    await assertCaseScripts(root, casePackage, dataManifest)

    let variables: SomaCaseVariableValues
    try {
      variables = resolveSomaCaseVariables(casePackage.variables, options.variables)
    } catch (error) {
      if (error instanceof SomaCaseVariableError) {
        throw new SomaCaseRunError('case-project-invalid', error.message)
      }
      throw error
    }

    const runsDirectory = join(root, ...SOMA_CASE_RUNS_DIR.split('/'))
    await mkdir(runsDirectory, { recursive: true, mode: 0o700 })

    const mode = options.mode ?? 'full'
    const previousRun = mode === 'incremental' ? await latestRecord(runsDirectory) : null
    if (mode === 'incremental') {
      if (!previousRun) {
        throw new SomaCaseRunError(
          'case-run-blocked',
          'An incremental run needs a completed base run in this Project.'
        )
      }
      if (previousRun.status !== 'passed') {
        throw new SomaCaseRunError(
          'case-run-blocked',
          'An incremental run can only continue from a passed base run.'
        )
      }
      if (previousRun.caseId !== casePackage.id || previousRun.version !== casePackage.version) {
        throw new SomaCaseRunError(
          'case-run-blocked',
          'The base run belongs to a different case or version.'
        )
      }
    }

    const changedVariables = previousRun
      ? changedSomaCaseVariableIds(casePackage.variables, previousRun.variables, variables)
      : casePackage.variables.map(({ id }) => id)
    if (mode === 'incremental' && changedVariables.length === 0) {
      throw new SomaCaseRunError(
        'case-run-blocked',
        'No case variable changed; a full rerun is required to execute the same inputs again.'
      )
    }
    const affectedSteps = new Set(
      previousRun
        ? affectedSomaCaseStepIds(casePackage.workflow.steps, changedVariables)
        : casePackage.workflow.steps.map(({ id }) => id)
    )
    for (const step of casePackage.workflow.steps) {
      if (affectedSteps.has(step.id)) continue
      const previousStep = previousRun?.steps.find(({ id }) => id === step.id)
      if (
        !previousStep ||
        previousStep.status !== 'passed' ||
        !previousStep.outputDigests?.length
      ) {
        affectedSteps.add(step.id)
        continue
      }
      const previousDigests = new Map(
        previousStep.outputDigests.map(({ path, bytes, sha256 }) => [path, { bytes, sha256 }])
      )
      for (const output of step.outputs) {
        const current = await hashFile(pathInside(root, output))
        const previous = previousDigests.get(output)
        if (
          !current ||
          !previous ||
          current.bytes !== previous.bytes ||
          current.sha256 !== previous.sha256
        ) {
          affectedSteps.add(step.id)
          break
        }
      }
    }
    let propagated = true
    while (propagated) {
      propagated = false
      for (const step of casePackage.workflow.steps) {
        if (affectedSteps.has(step.id)) continue
        if (step.needs.some((dependency) => affectedSteps.has(dependency))) {
          affectedSteps.add(step.id)
          propagated = true
        }
      }
    }

    throwIfRunCancelled(signal)
    const approvedStepIds = new Set(options.approvedStepIds ?? [])
    const startedAt = new Date().toISOString()
    const runDirectory = join(runsDirectory, runId)
    const logsDirectory = join(runDirectory, 'logs')
    await mkdir(logsDirectory, { recursive: true, mode: 0o700 })
    const variablesPath = join(runDirectory, 'variables.json')
    await writeFile(variablesPath, `${JSON.stringify(variables, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx'
    })

    const steps: SomaCaseRunStep[] = casePackage.workflow.steps.map((step) => ({
      id: step.id,
      status: 'pending',
      outputs: [...step.outputs],
      validation: 'pending'
    }))
    const byId = new Map(steps.map((step) => [step.id, step]))
    const snapshot: SomaCaseRunSnapshot & { steps: SomaCaseRunStep[] } = {
      runId,
      projectId,
      caseId: casePackage.id,
      version: casePackage.version,
      status: 'running',
      startedAt,
      steps,
      variables,
      ...(previousRun ? { baseRunId: previousRun.runId, changedVariables } : {})
    }
    const recordPath = join(runDirectory, RUN_RECORD_FILE)
    const lockPath = join(root, ...RUN_LOCK_FILE.split('/'))
    const lock = await acquireProjectRunLock(lockPath, runsDirectory)
    try {
      await lock.writeFile(
        `${JSON.stringify(
          {
            schemaVersion: RUN_LOCK_SCHEMA_VERSION,
            projectId,
            runId,
            pid: process.pid,
            host: RUN_HOST,
            startedAt
          } satisfies ProjectRunLock,
          null,
          2
        )}\n`,
        'utf8'
      )
      await lock.sync()
    } catch (error) {
      await lock.close().catch(() => undefined)
      await rm(lockPath, { force: true }).catch(() => undefined)
      throw error
    }

    try {
      await writeJsonAtomically(recordPath, snapshot)
      for (const step of orderedSteps(casePackage.workflow.steps)) {
        throwIfRunCancelled(signal)
        const stepRecord = byId.get(step.id)!

        if (!affectedSteps.has(step.id)) {
          for (const output of step.outputs) {
            if (!(await fileExists(pathInside(root, output)))) {
              stepRecord.status = 'failed'
              stepRecord.validation = 'failed'
              stepRecord.message = `A reused output is missing: ${output}`
              throw new SomaCaseRunError('case-validation-failed', stepRecord.message)
            }
          }
          const reusableChecks = casePackage.validation.checks.filter(({ id }) => id === step.id)
          for (const check of reusableChecks) {
            const result = await validateCheck(root, check)
            if (!result.passed) {
              stepRecord.status = 'failed'
              stepRecord.validation = 'failed'
              stepRecord.message = result.message
              throw new SomaCaseRunError('case-validation-failed', stepRecord.message)
            }
          }
          stepRecord.status = 'passed'
          stepRecord.validation = 'passed'
          stepRecord.reusedFromRunId = previousRun?.runId
          stepRecord.message = `Reused validated output from run ${previousRun?.runId ?? 'unknown'}.`
          stepRecord.outputDigests = await digestStepOutputs(root, step)
          await writeJsonAtomically(recordPath, snapshot)
          continue
        }

        if (step.requiresApproval && !approvedStepIds.has(step.id)) {
          stepRecord.status = 'failed'
          stepRecord.validation = 'not-run'
          stepRecord.message = `Step "${step.id}" requires explicit approval before execution.`
          throw new SomaCaseRunError('case-run-blocked', stepRecord.message)
        }

        if (step.requiresApproval) {
          stepRecord.approvedAt = new Date().toISOString()
        }
        stepRecord.status = 'running'
        stepRecord.startedAt = new Date().toISOString()
        await writeJsonAtomically(recordPath, snapshot)

        const scriptPath = pathInside(root, step.run)
        if (!(await fileExists(scriptPath))) {
          stepRecord.status = 'failed'
          stepRecord.validation = 'not-run'
          stepRecord.message = `Missing step script: ${step.run}`
          throw new SomaCaseRunError('case-step-failed', stepRecord.message)
        }
        const { command, args } = executableFor(scriptPath)
        throwIfRunCancelled(signal)
        const processResult = await runProcess(
          command,
          args,
          root,
          {
            SOMA_CASE_VARIABLES_FILE: variablesPath,
            SOMA_CASE_RUN_ID: runId,
            SOMA_CASE_BASE_RUN_ID: previousRun?.runId ?? '',
            SOMA_CASE_AFFECTED_STEPS: JSON.stringify([...affectedSteps])
          },
          signal
        )
        await writeFile(join(logsDirectory, `${step.id}.stdout.log`), processResult.stdout, {
          encoding: 'utf8',
          mode: 0o600
        })
        await writeFile(join(logsDirectory, `${step.id}.stderr.log`), processResult.stderr, {
          encoding: 'utf8',
          mode: 0o600
        })
        stepRecord.exitCode = processResult.exitCode
        stepRecord.completedAt = new Date().toISOString()

        if (processResult.termination === 'cancelled' || signal.aborted) {
          stepRecord.status = 'cancelled'
          stepRecord.validation = 'not-run'
          stepRecord.message = 'Cancelled by the user; the process tree was stopped.'
          throw new SomaCaseRunError('case-run-cancelled', stepRecord.message)
        }
        if (processResult.termination === 'timeout') {
          stepRecord.status = 'failed'
          stepRecord.validation = 'not-run'
          stepRecord.message = `Case step exceeded the ${STEP_TIMEOUT_MS / 60_000}-minute timeout.`
          throw new SomaCaseRunError('case-step-failed', stepRecord.message)
        }
        if (processResult.exitCode !== 0) {
          stepRecord.status = 'failed'
          stepRecord.validation = 'not-run'
          stepRecord.message =
            processResult.stderr.trim().slice(-2_000) ||
            `Step exited with code ${processResult.exitCode}.`
          throw new SomaCaseRunError('case-step-failed', stepRecord.message)
        }

        for (const output of step.outputs) {
          if (!(await fileExists(pathInside(root, output)))) {
            stepRecord.status = 'failed'
            stepRecord.validation = 'failed'
            stepRecord.message = `Step did not produce declared output: ${output}`
            throw new SomaCaseRunError('case-validation-failed', stepRecord.message)
          }
        }

        const checks = casePackage.validation.checks.filter(({ id }) => id === step.id)
        const failures: string[] = []
        for (const check of checks) {
          const result = await validateCheck(root, check)
          if (!result.passed) failures.push(result.message)
        }
        if (failures.length > 0) {
          stepRecord.status = 'failed'
          stepRecord.validation = 'failed'
          stepRecord.message = failures.join(' ')
          throw new SomaCaseRunError('case-validation-failed', stepRecord.message)
        }
        stepRecord.status = 'passed'
        stepRecord.validation = 'passed'
        stepRecord.message = undefined
        stepRecord.outputDigests = await digestStepOutputs(root, step)
        await writeJsonAtomically(recordPath, snapshot)
      }

      throwIfRunCancelled(signal)
      snapshot.status = 'passed'
      snapshot.completedAt = new Date().toISOString()
      await writeJsonAtomically(recordPath, snapshot)
      return somaCaseRunSnapshotSchema.parse(snapshot)
    } catch (error) {
      const cancelled =
        signal.aborted || (error instanceof SomaCaseRunError && error.code === 'case-run-cancelled')
      for (const stepRecord of snapshot.steps) {
        if (stepRecord.status === 'running') {
          stepRecord.status = cancelled ? 'cancelled' : 'failed'
          stepRecord.completedAt ??= new Date().toISOString()
          if (cancelled) stepRecord.message = 'Cancelled by the user.'
        } else if (stepRecord.status === 'pending') {
          stepRecord.status = 'skipped'
          stepRecord.validation = 'not-run'
        }
      }
      snapshot.status = cancelled ? 'cancelled' : 'failed'
      snapshot.completedAt = new Date().toISOString()
      snapshot.message = cancelled
        ? 'Case run cancelled by the user. The active process tree was stopped and unfinished steps were skipped.'
        : error instanceof Error
          ? error.message
          : String(error)
      await writeJsonAtomically(recordPath, snapshot)
      if (cancelled) return somaCaseRunSnapshotSchema.parse(snapshot)
      if (error instanceof SomaCaseRunError) throw error
      throw new SomaCaseRunError(
        'case-step-failed',
        error instanceof Error ? error.message : String(error)
      )
    } finally {
      await lock.close().catch(() => undefined)
      await releaseProjectRunLock(lockPath, runId).catch(() => undefined)
    }
  }
}
