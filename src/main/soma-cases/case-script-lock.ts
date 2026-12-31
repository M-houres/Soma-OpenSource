import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { constants as fsConstants } from 'node:fs'
import { access, lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve } from 'node:path'

import { z } from 'zod'

import type {
  SomaCaseDataManifest,
  SomaCasePackage
} from '../../shared/soma-case-package'

export const SOMA_CASE_SCRIPT_LOCK_RELATIVE_PATH = '.soma-case/scripts.lock.json'
export const SOMA_CASE_SCRIPT_LOCK_SCHEMA_VERSION = 1 as const

const MAX_SCRIPT_BYTES = 4 * 1024 * 1024
const RUNTIME_PROBE_TIMEOUT_MS = 5_000
const SHA256_PATTERN = /^[a-f0-9]{64}$/u
const ENTRYPOINT_PATTERN = /^(?:workflow-step|data-fetch):[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u

const safeRelativePath = (value: string): boolean => {
  if (value.length === 0 || value.includes('\\') || value.includes('\0')) return false
  if (value.startsWith('/') || value.startsWith('~') || /^[A-Za-z]:/u.test(value)) return false
  return value
    .split('/')
    .every(
      (segment) =>
        segment.length > 0 && segment !== '.' && segment !== '..' && !/[<>:"|?*]/u.test(segment)
    )
}

const scriptPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .refine(safeRelativePath, {
    message: 'Must be a relative POSIX path without traversal or absolute-path segments.'
  })

const runtimeSchema = z.enum(['node', 'python', 'powershell'])

const scriptEntrySchema = z
  .object({
    path: scriptPathSchema,
    runtime: runtimeSchema,
    bytes: z.number().int().min(1).max(MAX_SCRIPT_BYTES),
    sha256: z.string().regex(SHA256_PATTERN),
    entrypoints: z.array(z.string().regex(ENTRYPOINT_PATTERN)).min(1).max(1_000)
  })
  .strict()

export const somaCaseScriptLockSchema = z
  .object({
    schemaVersion: z.literal(SOMA_CASE_SCRIPT_LOCK_SCHEMA_VERSION),
    scripts: z.array(scriptEntrySchema).min(1).max(1_000)
  })
  .strict()

export type SomaCaseScriptRuntime = z.infer<typeof runtimeSchema>
export type SomaCaseScriptLockEntry = z.infer<typeof scriptEntrySchema>
export type SomaCaseScriptLock = z.infer<typeof somaCaseScriptLockSchema>

export type SomaCaseScriptLockErrorCode =
  | 'invalid-lock'
  | 'missing-lock'
  | 'missing-script'
  | 'unsupported-script'
  | 'script-too-large'
  | 'lock-mismatch'
  | 'runtime-unavailable'

export class SomaCaseScriptLockError extends Error {
  constructor(
    readonly code: SomaCaseScriptLockErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'SomaCaseScriptLockError'
  }
}

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

const scriptRuntime = (scriptPath: string): SomaCaseScriptRuntime => {
  switch (extname(scriptPath).toLowerCase()) {
    case '.mjs':
    case '.js':
      return 'node'
    case '.py':
      return 'python'
    case '.ps1':
      return 'powershell'
    default:
      throw new SomaCaseScriptLockError(
        'unsupported-script',
        `Unsupported case script type: ${extname(scriptPath) || '(none)'}`
      )
  }
}

const pathInside = (root: string, relativePath: string): string => {
  const target = resolve(root, ...relativePath.split('/'))
  const relation = relative(root, target)
  if (!relation || relation.startsWith('..') || relation.includes(':')) {
    throw new SomaCaseScriptLockError(
      'invalid-lock',
      `Case script escapes the Project: ${relativePath}`
    )
  }
  return target
}

const caseEntrypoints = (
  casePackage: Pick<SomaCasePackage, 'workflow'>,
  dataManifest: SomaCaseDataManifest | null
): ReadonlyMap<string, readonly string[]> => {
  const roles = new Map<string, Set<string>>()
  const add = (path: string, role: string): void => {
    const existing = roles.get(path) ?? new Set<string>()
    existing.add(role)
    roles.set(path, existing)
  }

  for (const step of casePackage.workflow.steps) add(step.run, `workflow-step:${step.id}`)
  for (const dataset of dataManifest?.datasets ?? []) {
    add(dataset.fetch.script, `data-fetch:${dataset.id}`)
  }

  return new Map(
    [...roles.entries()]
      .sort(([left], [right]) => compareText(left, right))
      .map(([path, values]) => [path, [...values].sort(compareText)] as const)
  )
}

const hashScript = async (
  root: string,
  path: string,
  entrypoints: readonly string[]
): Promise<SomaCaseScriptLockEntry> => {
  const absolutePath = pathInside(root, path)
  let details
  try {
    details = await lstat(absolutePath)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new SomaCaseScriptLockError('missing-script', `The case script is missing: ${path}`)
    }
    throw error
  }
  if (!details.isFile() || details.isSymbolicLink()) {
    throw new SomaCaseScriptLockError(
      'missing-script',
      `The case entrypoint must be a regular file, not a link: ${path}`
    )
  }
  if (details.size === 0 || details.size > MAX_SCRIPT_BYTES) {
    throw new SomaCaseScriptLockError(
      'script-too-large',
      `The case script must be between 1 and ${MAX_SCRIPT_BYTES} bytes: ${path}`
    )
  }
  const content = await readFile(absolutePath)
  return {
    path,
    runtime: scriptRuntime(path),
    bytes: content.byteLength,
    sha256: createHash('sha256').update(content).digest('hex'),
    entrypoints: [...entrypoints]
  }
}

export const createSomaCaseScriptLock = async (input: {
  root: string
  casePackage: Pick<SomaCasePackage, 'workflow'>
  dataManifest: SomaCaseDataManifest | null
}): Promise<SomaCaseScriptLock> => {
  const entrypoints = caseEntrypoints(input.casePackage, input.dataManifest)
  const scripts = await Promise.all(
    [...entrypoints.entries()].map(([path, roles]) => hashScript(input.root, path, roles))
  )
  if (scripts.length === 0) {
    throw new SomaCaseScriptLockError(
      'invalid-lock',
      'A case package must declare at least one workflow or data-fetch script.'
    )
  }
  return { schemaVersion: SOMA_CASE_SCRIPT_LOCK_SCHEMA_VERSION, scripts }
}

export const getSomaCaseScriptLockPath = (root: string): string =>
  join(root, ...SOMA_CASE_SCRIPT_LOCK_RELATIVE_PATH.split('/'))

export const serializeSomaCaseScriptLock = (lock: SomaCaseScriptLock): string =>
  `${JSON.stringify(somaCaseScriptLockSchema.parse(lock), null, 2)}\n`

export const writeSomaCaseScriptLock = async (
  root: string,
  lock: SomaCaseScriptLock
): Promise<void> => {
  const path = getSomaCaseScriptLockPath(root)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFile(path, serializeSomaCaseScriptLock(lock), {
    encoding: 'utf8',
    mode: 0o600,
    flag: 'wx'
  })
}

export const readSomaCaseScriptLock = async (root: string): Promise<SomaCaseScriptLock> => {
  const path = getSomaCaseScriptLockPath(root)
  let details
  try {
    details = await lstat(path)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new SomaCaseScriptLockError(
        'missing-lock',
        'This Project has no case script lock. Re-import the case before running it.'
      )
    }
    throw error
  }
  if (!details.isFile() || details.isSymbolicLink()) {
    throw new SomaCaseScriptLockError(
      'invalid-lock',
      'The case script lock must be a regular file, not a link.'
    )
  }
  let input: unknown
  try {
    input = JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    throw new SomaCaseScriptLockError(
      'invalid-lock',
      `The case script lock is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  const parsed = somaCaseScriptLockSchema.safeParse(input)
  if (!parsed.success) {
    throw new SomaCaseScriptLockError(
      'invalid-lock',
      `The case script lock is invalid: ${parsed.error.issues[0]?.message ?? 'unknown schema error'}`
    )
  }
  return parsed.data
}

const scriptIdentity = (entry: Pick<SomaCaseScriptLockEntry, 'path' | 'entrypoints'>): string =>
  `${entry.path}\0${entry.entrypoints.join('\0')}`

const assertMatchingLock = (
  locked: SomaCaseScriptLock,
  actual: SomaCaseScriptLock
): void => {
  const lockedByIdentity = new Map(locked.scripts.map((entry) => [scriptIdentity(entry), entry]))
  const actualByIdentity = new Map(actual.scripts.map((entry) => [scriptIdentity(entry), entry]))
  const missing = [...lockedByIdentity.keys()].filter((key) => !actualByIdentity.has(key))
  const added = [...actualByIdentity.keys()].filter((key) => !lockedByIdentity.has(key))
  if (missing.length > 0 || added.length > 0) {
    const changed = missing[0] ?? added[0] ?? ''
    const [path, ...roles] = changed.split('\0')
    throw new SomaCaseScriptLockError(
      'lock-mismatch',
      `The case entrypoints no longer match the imported package: ${path ?? '(unknown)'} (${roles.join(', ')}).`
    )
  }
  for (const [identity, lockedEntry] of lockedByIdentity) {
    const actualEntry = actualByIdentity.get(identity)
    if (!actualEntry) continue
    if (
      lockedEntry.runtime !== actualEntry.runtime ||
      lockedEntry.bytes !== actualEntry.bytes ||
      lockedEntry.sha256 !== actualEntry.sha256
    ) {
      throw new SomaCaseScriptLockError(
        'lock-mismatch',
        `The case script changed after import: ${lockedEntry.path}. Re-import the verified case version; do not edit locked workflow scripts in place.`
      )
    }
  }
}

export const assertSomaCaseScriptLock = async (input: {
  root: string
  casePackage: Pick<SomaCasePackage, 'workflow'>
  dataManifest: SomaCaseDataManifest | null
}): Promise<SomaCaseScriptLock> => {
  const locked = await readSomaCaseScriptLock(input.root)
  const actual = await createSomaCaseScriptLock(input)
  assertMatchingLock(locked, actual)
  return locked
}

const probeProcess = async (command: string, args: readonly string[]): Promise<boolean> =>
  new Promise((resolvePromise) => {
    const child = spawn(command, [...args], {
      windowsHide: true,
      stdio: 'ignore'
    })
    const timer = setTimeout(() => {
      child.kill()
      resolvePromise(false)
    }, RUNTIME_PROBE_TIMEOUT_MS)
    child.once('error', () => {
      clearTimeout(timer)
      resolvePromise(false)
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      resolvePromise(code === 0)
    })
  })

const runtimeAvailable = async (runtime: SomaCaseScriptRuntime): Promise<boolean> => {
  if (runtime === 'node') {
    try {
      await access(process.execPath, fsConstants.X_OK)
      return true
    } catch {
      return false
    }
  }
  if (runtime === 'python') {
    return probeProcess(process.platform === 'win32' ? 'python' : 'python3', ['--version'])
  }
  return probeProcess(
    process.platform === 'win32' ? 'powershell.exe' : 'pwsh',
    process.platform === 'win32'
      ? ['-NoProfile', '-NonInteractive', '-Command', 'exit 0']
      : ['-NoProfile', '-NonInteractive', '-Command', 'exit 0']
  )
}

export const assertSomaCaseRuntimesAvailable = async (
  lock: Pick<SomaCaseScriptLock, 'scripts'>
): Promise<void> => {
  const runtimes = [...new Set(lock.scripts.map(({ runtime }) => runtime))].sort(compareText)
  for (const runtime of runtimes) {
    if (await runtimeAvailable(runtime)) continue
    throw new SomaCaseScriptLockError(
      'runtime-unavailable',
      `The case requires a ${runtime} runtime, but it is not available on this Windows installation.`
    )
  }
}
