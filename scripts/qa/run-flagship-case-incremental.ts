import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import type { Project } from '../../src/shared/projects'

import { SomaCaseCatalog } from '../../src/main/soma-cases/case-catalog'
import { SomaCaseRunner } from '../../src/main/soma-cases/case-runner'
import { getSomaProjectResourceRoot } from '../../src/main/soma-cases/project-resources'

const argument = (name: string): string | undefined => {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const requiredArgument = (name: string): string => {
  const value = argument(name)
  if (!value) throw new Error(`${name} is required.`)
  return value
}

const catalogRoot = resolve(requiredArgument('--catalog-root'))
const outputPath = resolve(requiredArgument('--output'))
const caseId = argument('--case-id') ?? 'pubmed-evidence-map-001'
const version = argument('--version') ?? '1.0.0'
const changedYear = Number(argument('--changed-year') ?? '2022')
if (caseId !== 'pubmed-evidence-map-001' || version !== '1.0.0') {
  throw new Error('This probe is intentionally scoped to the reviewed PubMed 1.0.0 case.')
}
if (!Number.isInteger(changedYear) || changedYear < 1990 || changedYear > 2026) {
  throw new Error('--changed-year must be an integer between 1990 and 2026.')
}

class MemoryProjectRepository {
  private readonly projects = new Map<string, Project>()
  private sequence = 0

  async create(request: { name: string; description?: string }): Promise<Project> {
    const now = Date.now()
    const project: Project = {
      id: `incremental-probe-${++this.sequence}`,
      name: request.name,
      description: request.description ?? '',
      isExample: false,
      pinned: false,
      createdAt: now,
      updatedAt: now
    }
    this.projects.set(project.id, project)
    return project
  }

  async get(id: string): Promise<Project | null> {
    return this.projects.get(id) ?? null
  }

  async delete(id: string): Promise<void> {
    this.projects.delete(id)
  }
}

const sha256File = async (path: string): Promise<string> =>
  createHash('sha256').update(await readFile(path)).digest('hex')

const main = async (): Promise<void> => {
const dataRoot = await mkdtemp(join(tmpdir(), 'soma-incremental-probe-'))
const projectRepository = new MemoryProjectRepository()
const catalog = new SomaCaseCatalog({
  catalogRoot,
  dataRoot,
  projectRepository,
  prepareProjectResources: async (projectId) => {
    const lockPath = join(getSomaProjectResourceRoot(dataRoot, projectId), 'resources.lock.yaml')
    const lock = await readFile(lockPath, 'utf8')
    if (!/^schemaVersion:\s*1\s*$/mu.test(lock)) {
      throw new Error('The imported case resource lock is invalid.')
    }
  }
})
const runner = new SomaCaseRunner({
  dataRoot,
  somaVersion: '1.0.0',
  platform: 'win32',
  getAvailableResources: async () => ({ schemaVersion: 1, resources: [] })
})

const expectedReusedStepIds = [
  'fetch-sources',
  'prepare-search',
  'normalize-records',
  'deduplicate-records'
]
const expectedRerunStepIds = [
  'screen-records',
  'verify-metadata',
  'map-evidence',
  'sensitivity-analysis',
  'research-report',
  'validate-results'
]

const fail = (message: string): never => {
  throw new Error(message)
}

try {
  const entries = await catalog.list()
  const entry = entries.find((candidate) => candidate.id === caseId && candidate.version === version)
  if (!entry) fail(`The verified ${caseId}@${version} case is not in the catalog.`)
  if (entry.verification?.status !== 'passed') fail('The catalog case verification is not passed.')

  const imported = await catalog.importCase({ caseId, version })
  const projectRoot = getSomaProjectResourceRoot(dataRoot, imported.project.id)
  const screeningPath = join(projectRoot, 'results', 'screening', 'screening-summary.json')
  const dedupedPath = join(projectRoot, 'data', 'cache', 'work', 'deduplicated-records.json')
  const validationPath = join(projectRoot, 'results', 'validation.json')

  const baseline = await runner.run(imported.project.id)
  if (baseline.status !== 'passed') fail(`Baseline run failed: ${baseline.message ?? 'unknown'}`)
  const baselineScreening = JSON.parse(await readFile(screeningPath, 'utf8')) as {
    includedCount: number
    variables: Record<string, unknown>
  }
  const baselineDedupedHash = await sha256File(dedupedPath)
  const baselineScreeningHash = await sha256File(screeningPath)
  const baselineValidationHash = await sha256File(validationPath)

  const incremental = await runner.run(imported.project.id, {
    mode: 'incremental',
    variables: { 'minimum-publication-year': changedYear }
  })
  if (incremental.status !== 'passed') {
    fail(`Incremental run failed: ${incremental.message ?? 'unknown'}`)
  }
  if (incremental.baseRunId !== baseline.runId) fail('Incremental run is not linked to the baseline.')
  if (JSON.stringify(incremental.changedVariables) !== JSON.stringify(['minimum-publication-year'])) {
    fail(`Unexpected changed variable set: ${JSON.stringify(incremental.changedVariables)}`)
  }

  const stepsById = new Map(incremental.steps.map((step) => [step.id, step]))
  const actualReused = incremental.steps
    .filter((step) => step.reusedFromRunId === baseline.runId)
    .map((step) => step.id)
  const actualRerun = incremental.steps
    .filter((step) => step.reusedFromRunId === undefined)
    .map((step) => step.id)
  if (JSON.stringify(actualReused) !== JSON.stringify(expectedReusedStepIds)) {
    fail(`Unexpected reused steps: ${JSON.stringify(actualReused)}`)
  }
  if (JSON.stringify(actualRerun) !== JSON.stringify(expectedRerunStepIds)) {
    fail(`Unexpected rerun steps: ${JSON.stringify(actualRerun)}`)
  }
  for (const stepId of expectedReusedStepIds) {
    if (stepsById.get(stepId)?.status !== 'passed') fail(`Reused step ${stepId} is not passed.`)
  }
  for (const stepId of expectedRerunStepIds) {
    if (stepsById.get(stepId)?.status !== 'passed') fail(`Rerun step ${stepId} is not passed.`)
  }

  const incrementalScreening = JSON.parse(await readFile(screeningPath, 'utf8')) as {
    includedCount: number
    variables: Record<string, unknown>
  }
  const incrementalDedupedHash = await sha256File(dedupedPath)
  const incrementalScreeningHash = await sha256File(screeningPath)
  const incrementalValidationHash = await sha256File(validationPath)
  if (incrementalScreening.variables['minimum-publication-year'] !== changedYear) {
    fail('The screening result did not apply the changed minimum-publication-year.')
  }
  if (incrementalDedupedHash !== baselineDedupedHash) {
    fail('An upstream step output changed even though that step was reused.')
  }
  if (incrementalScreeningHash === baselineScreeningHash) {
    fail('The screening evidence did not change after changing the shared variable.')
  }
  if (incrementalValidationHash === baselineValidationHash) {
    fail('The final validation evidence did not change after the downstream rerun.')
  }

  const runsRoot = join(projectRoot, '.soma-case', 'runs')
  const incrementalLogs = await readdir(join(runsRoot, incremental.runId, 'logs'))
  const expectedLogNames = expectedRerunStepIds.flatMap((stepId) => [
    `${stepId}.stdout.log`,
    `${stepId}.stderr.log`
  ])
  if (JSON.stringify(incrementalLogs.sort()) !== JSON.stringify(expectedLogNames.sort())) {
    fail(`Unexpected executed step logs: ${JSON.stringify(incrementalLogs.sort())}`)
  }

  const validation = JSON.parse(await readFile(validationPath, 'utf8')) as {
    status?: string
    runId?: string
  }
  if (validation.status !== 'passed') fail('The final case validation is not passed.')

  const result = {
    schemaVersion: 1,
    status: 'passed',
    generatedAt: new Date().toISOString(),
    host: hostname(),
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    caseId,
    version,
    catalogRoot,
    catalogVerification: entry.verification,
    fullRun: {
      runId: baseline.runId,
      status: baseline.status,
      variables: baseline.variables,
      steps: baseline.steps.length,
      screeningIncludedCount: baselineScreening.includedCount,
      dedupedCacheSha256: baselineDedupedHash,
      screeningSummarySha256: baselineScreeningHash,
      validationSha256: baselineValidationHash
    },
    incrementalRun: {
      runId: incremental.runId,
      baseRunId: incremental.baseRunId,
      status: incremental.status,
      changedVariables: incremental.changedVariables,
      variables: incremental.variables,
      reusedStepIds: actualReused,
      rerunStepIds: actualRerun,
      screeningIncludedCount: incrementalScreening.includedCount,
      dedupedCacheSha256: incrementalDedupedHash,
      screeningSummarySha256: incrementalScreeningHash,
      validationSha256: incrementalValidationHash,
      executedLogFiles: incrementalLogs.sort(),
      steps: incremental.steps.map((step) => ({
        id: step.id,
        status: step.status,
        validation: step.validation,
        reusedFromRunId: step.reusedFromRunId,
        outputDigests: step.outputDigests
      }))
    }
  }
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
} finally {
  await rm(dataRoot, { recursive: true, force: true }).catch(() => undefined)
}
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
  process.exitCode = 1
})
