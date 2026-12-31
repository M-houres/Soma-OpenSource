import { createHash } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { z } from 'zod'

import {
  parseSomaCaseDataManifest,
  parseSomaCasePackage,
  SOMA_CASE_MAX_SOURCE_BYTES,
  type SomaCasePackage
} from '../../shared/soma-case-package'
import {
  assertSomaCaseCompatibility,
  SomaCaseCompatibilityError
} from '../../shared/soma-case-compatibility'
import { SOMA_CASE_VERSION_PATTERN } from '../../shared/soma-case-identifiers'
import {
  SOMA_CASE_PROJECT_RECEIPT_PATH,
  somaCaseProjectReceiptSchema,
  type SomaCaseCatalogEntry,
  type SomaCaseImportRequest,
  type SomaCaseImportResult,
  type SomaCaseProjectReceipt,
  type SomaCaseProjectReceiptInspection,
  type SomaCaseResearchDetail
} from '../../shared/soma-cases'
import {
  parseSomaResourceLockYaml,
  SOMA_RESOURCE_LOCK_FILE_NAME
} from '../../shared/soma-resource-lock'
import type { ProjectRepository } from '../projects/repository'

import {
  importSomaCaseArchive,
  type SomaCaseArchiveStage,
  type SomaCaseArchiveSummary
} from './case-archive'
import { computeSomaCaseContentDigest, type SomaCaseContentFile } from './case-content-digest'
import { createSomaCaseProjectCopy } from './case-project'
import { getSomaProjectResourceRoot, SOMA_PROJECTS_DIR } from './project-resources'
import { assertSomaResourceLockMatchesRequirements } from './resource-lock-builder'

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u)
const verificationOutputSchema = z
  .object({
    path: z.string().trim().min(1).max(512),
    bytes: z.number().int().nonnegative(),
    sha256: sha256Schema
  })
  .strict()
const verificationCommandSchema = z
  .object({
    step: z.string().trim().min(1).max(64),
    command: z.string().trim().min(1).max(1_000),
    exitCode: z.number().int().nonnegative(),
    durationMs: z.number().int().nonnegative(),
    stdoutSha256: sha256Schema,
    stderrSha256: sha256Schema,
    reused: z.boolean().optional()
  })
  .strict()
const verificationAttestationSchema = z
  .object({
    kind: z.literal('soma-case-execution-attestation-v1'),
    runId: z.string().uuid(),
    verifier: z
      .object({
        name: z.string().trim().min(1).max(80),
        version: z.string().trim().min(1).max(80)
      })
      .strict(),
    environment: z
      .object({
        node: z.string().trim().min(1).max(80),
        platform: z.string().trim().min(1).max(80),
        arch: z.string().trim().min(1).max(80),
        osRelease: z.string().trim().min(1).max(160)
      })
      .strict(),
    startedAt: z.string().datetime({ offset: true }),
    completedAt: z.string().datetime({ offset: true }),
    inputDigest: sha256Schema,
    outputDigest: sha256Schema,
    commandsDigest: sha256Schema,
    commands: z.array(verificationCommandSchema).min(1).max(200)
  })
  .strict()
const verificationSchema = z
  .object({
    schemaVersion: z.literal(2),
    verificationMode: z.literal('executed'),
    runId: z.string().uuid(),
    caseId: z.string().trim().min(3).max(80),
    version: z.string().trim().min(5).max(128),
    caseDigest: sha256Schema,
    status: z.literal('passed'),
    startedAt: z.string().datetime({ offset: true }),
    verifiedAt: z.string().datetime({ offset: true }),
    summary: z.string().trim().min(1).max(4_000),
    sourceVerification: z.enum(['not-declared', 'local-only', 'full']),
    outputs: z.array(verificationOutputSchema).min(1).max(4_096),
    attestation: verificationAttestationSchema
  })
  .strict()
  .superRefine((value, context) => {
    if (value.runId !== value.attestation.runId) {
      context.addIssue({
        code: 'custom',
        path: ['attestation', 'runId'],
        message: 'runId mismatch'
      })
    }
    if (value.startedAt !== value.attestation.startedAt) {
      context.addIssue({
        code: 'custom',
        path: ['attestation', 'startedAt'],
        message: 'startedAt mismatch'
      })
    }
    if (value.verifiedAt !== value.attestation.completedAt) {
      context.addIssue({
        code: 'custom',
        path: ['attestation', 'completedAt'],
        message: 'completion time mismatch'
      })
    }
  })

type CatalogRecord = Readonly<{
  sourceDirectory: string
  package: SomaCasePackage
  verification: SomaCaseCatalogEntry['verification'] | null
}>

export type SomaCaseCatalogDependencies = Readonly<{
  catalogRoot: string
  dataRoot: string
  somaVersion?: string
  platform?: NodeJS.Platform
  snapshotRevalidateMs?: number
  projectRepository: Pick<ProjectRepository, 'create' | 'delete' | 'get'>
  prepareProjectResources(projectId: string): Promise<void>
}>

export type SomaCaseCatalogImportValue = Readonly<{
  project: Awaited<ReturnType<ProjectRepository['create']>>
  output: SomaCaseImportResult
  summary: SomaCaseArchiveSummary
}>

export class SomaCaseCatalogError extends Error {
  constructor(
    readonly code:
      | 'catalog-unavailable'
      | 'case-not-found'
      | 'case-incompatible'
      | 'case-not-verified'
      | 'case-import-failed'
      | 'project-receipt-invalid',
    message: string
  ) {
    super(message)
    this.name = 'SomaCaseCatalogError'
  }
}

const isMissing = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')

const readRegularFile = async (path: string): Promise<string> => {
  const details = await lstat(path)
  if (!details.isFile() || details.isSymbolicLink()) {
    throw new SomaCaseCatalogError('catalog-unavailable', `${path} is not a regular file.`)
  }
  if (details.size > SOMA_CASE_MAX_SOURCE_BYTES) {
    throw new SomaCaseCatalogError('catalog-unavailable', `${path} exceeds the catalog size limit.`)
  }
  return readFile(path, 'utf8')
}

const CASE_RESEARCH_TEXT_BYTES = 256 * 1024
const CASE_DELIVERABLE_LIMIT = 64

const readOptionalCaseText = async (
  sourceDirectory: string,
  relativePath: string,
  maxBytes = CASE_RESEARCH_TEXT_BYTES
): Promise<string | undefined> => {
  try {
    const absolutePath = resolve(sourceDirectory, ...relativePath.split('/'))
    const relation = relative(sourceDirectory, absolutePath)
    if (relation.startsWith('..') || relation.startsWith('/') || relation.startsWith('\\')) {
      return undefined
    }
    const details = await lstat(absolutePath)
    if (!details.isFile() || details.isSymbolicLink() || details.size > maxBytes) return undefined
    return await readFile(absolutePath, 'utf8')
  } catch {
    return undefined
  }
}

const markdownSection = (
  markdown: string | undefined,
  keywords: readonly string[]
): string | undefined => {
  if (!markdown) return undefined
  const lines = markdown.split(/\r?\n/u)
  let selectedLevel = 0
  let bodyStart = -1
  for (let index = 0; index < lines.length; index += 1) {
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/u.exec(lines[index] ?? '')
    if (!heading) continue
    const level = heading[1]!.length
    const title = heading[2]!.toLocaleLowerCase()
    if (bodyStart >= 0 && level <= selectedLevel) {
      const body = lines.slice(bodyStart, index).join('\n').trim()
      return body || undefined
    }
    if (bodyStart < 0 && keywords.some((keyword) => title.includes(keyword.toLocaleLowerCase()))) {
      selectedLevel = level
      bodyStart = index + 1
    }
  }
  if (bodyStart < 0) return undefined
  const body = lines.slice(bodyStart).join('\n').trim()
  return body || undefined
}

const DELIVERABLE_PRIORITY = [
  'research/question.md',
  'research/protocol.md',
  'data/DATA.md',
  'data/manifest.yaml',
  'data/source-lock.json',
  'workflow/steps.yaml',
  'results/summary.md',
  'results/manifest.json',
  'results/validation.json',
  'evidence/verification.json',
  'evidence/run-summary.json',
  'exports/CODEX.md',
  'exports/generic.md',
  'README.md',
  'case.yaml'
] as const

const DELIVERABLE_LABELS: Readonly<Record<string, string>> = {
  'research/question.md': '研究问题',
  'research/protocol.md': '研究方案',
  'data/DATA.md': '数据说明',
  'data/manifest.yaml': '数据来源清单',
  'data/source-lock.json': '来源版本锁',
  'workflow/steps.yaml': '执行步骤',
  'results/summary.md': '研究报告',
  'results/manifest.json': '结果文件清单',
  'results/validation.json': '执行验收记录',
  'evidence/verification.json': '完整执行证据',
  'evidence/run-summary.json': '运行摘要',
  'exports/CODEX.md': 'Codex 导出说明',
  'exports/generic.md': '通用智能体导出说明',
  'README.md': '案例说明',
  'case.yaml': '案例定义'
}

const deliverableKind = (path: string): SomaCaseResearchDetail['deliverables'][number]['kind'] => {
  if (path === 'case.yaml' || path === 'README.md' || path.startsWith('research/'))
    return 'research'
  if (path.startsWith('data/')) return 'data'
  if (path.startsWith('workflow/')) return 'workflow'
  if (path.startsWith('results/')) return 'result'
  if (path.startsWith('evidence/')) return 'evidence'
  return 'export'
}

const collectCaseDeliverablePaths = async (
  sourceDirectory: string,
  relativeDirectory: string,
  paths: Set<string>,
  depth = 0
): Promise<void> => {
  if (depth > 4) return
  let entries
  try {
    entries = await readdir(join(sourceDirectory, ...relativeDirectory.split('/')), {
      withFileTypes: true
    })
  } catch {
    return
  }
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isSymbolicLink()) continue
    const child = `${relativeDirectory}/${entry.name}`
    if (entry.isDirectory()) {
      await collectCaseDeliverablePaths(sourceDirectory, child, paths, depth + 1)
    } else if (entry.isFile()) {
      paths.add(child)
    }
  }
}

const collectCaseDeliverables = async (
  sourceDirectory: string
): Promise<SomaCaseResearchDetail['deliverables']> => {
  const paths = new Set<string>(DELIVERABLE_PRIORITY)
  for (const directory of ['research', 'workflow', 'results', 'evidence', 'exports'] as const) {
    await collectCaseDeliverablePaths(sourceDirectory, directory, paths)
  }
  const priority = new Map(DELIVERABLE_PRIORITY.map((path, index) => [path, index]))
  const sorted = [...paths].sort((left, right) => {
    const leftPriority = priority.get(left as (typeof DELIVERABLE_PRIORITY)[number])
    const rightPriority = priority.get(right as (typeof DELIVERABLE_PRIORITY)[number])
    if (leftPriority !== undefined || rightPriority !== undefined) {
      return (leftPriority ?? 10_000) - (rightPriority ?? 10_000)
    }
    return left.localeCompare(right)
  })
  const deliverables: SomaCaseResearchDetail['deliverables'] = []
  for (const path of sorted) {
    if (deliverables.length >= CASE_DELIVERABLE_LIMIT) break
    try {
      const details = await lstat(join(sourceDirectory, ...path.split('/')))
      if (!details.isFile() || details.isSymbolicLink()) continue
      deliverables.push({
        label: DELIVERABLE_LABELS[path] ?? path.split('/').at(-1) ?? path,
        path,
        bytes: details.size,
        kind: deliverableKind(path)
      })
    } catch {
      continue
    }
  }
  return deliverables
}

const caseResearchDetail = async (
  sourceDirectory: string,
  casePackage: SomaCasePackage
): Promise<SomaCaseResearchDetail> => {
  const [manifestText, protocol, resultSummary, readme, deliverables] = await Promise.all([
    readOptionalCaseText(sourceDirectory, casePackage.dataManifest.manifestPath),
    readOptionalCaseText(sourceDirectory, 'research/protocol.md'),
    readOptionalCaseText(sourceDirectory, 'results/summary.md'),
    readOptionalCaseText(sourceDirectory, 'README.md'),
    collectCaseDeliverables(sourceDirectory)
  ])
  const parsedManifest = manifestText ? parseSomaCaseDataManifest(manifestText) : undefined
  const dataSources =
    parsedManifest?.ok === true
      ? parsedManifest.value.datasets.map((dataset) => ({
          id: dataset.id,
          name: dataset.name,
          provider: dataset.source.name,
          ...(dataset.source.accession ? { accession: dataset.source.accession } : {}),
          version: dataset.source.version,
          access: 'public' as const,
          fileCount: dataset.files.length,
          totalBytes: dataset.files.reduce((total, file) => total + file.sizeBytes, 0)
        }))
      : []
  const limitations =
    markdownSection(resultSummary, ['限制', '边界', 'limitation']) ??
    markdownSection(readme, ['限制', '边界', 'limitation']) ??
    markdownSection(protocol, ['限制', '边界', 'limitation'])
  const exports = (['soma', 'codex', 'generic'] as const).filter(
    (kind) => casePackage.exports[kind]
  )

  return {
    question: casePackage.researchQuestion,
    dataSources,
    ...(protocol ? { protocol } : {}),
    ...(resultSummary ? { resultSummary } : {}),
    ...(limitations ? { limitations } : {}),
    workflow: casePackage.workflow.steps.map((step) => ({
      id: step.id,
      run: step.run,
      outputs: [...step.outputs],
      successCriteria: [...step.successCriteria]
    })),
    deliverables,
    exports
  }
}

const requireRegularCatalogFile = async (
  sourceDirectory: string,
  relativePath: string
): Promise<void> => {
  const absolutePath = resolve(sourceDirectory, ...relativePath.split('/'))
  const relation = relative(sourceDirectory, absolutePath)
  if (relation.startsWith('..') || relation.startsWith('/') || relation.startsWith('\\')) {
    throw new SomaCaseCatalogError(
      'catalog-unavailable',
      `${relativePath} resolves outside the case package.`
    )
  }
  const details = await lstat(absolutePath)
  if (!details.isFile() || details.isSymbolicLink()) {
    throw new SomaCaseCatalogError('catalog-unavailable', `${relativePath} is not a regular file.`)
  }
}

const assertCatalogFiles = async (
  sourceDirectory: string,
  casePackage: SomaCasePackage
): Promise<void> => {
  const requiredFiles = new Set<string>([
    SOMA_RESOURCE_LOCK_FILE_NAME,
    casePackage.dataManifest.manifestPath,
    casePackage.workflow.entry,
    casePackage.workflow.validation,
    casePackage.validation.path,
    ...casePackage.workflow.steps.map(({ run }) => run)
  ])
  for (const path of requiredFiles) await requireRegularCatalogFile(sourceDirectory, path)
}

const readCatalogPackage = async (sourceDirectory: string): Promise<SomaCasePackage | null> => {
  try {
    const parsed = parseSomaCasePackage(await readRegularFile(join(sourceDirectory, 'case.yaml')))
    if (!parsed.ok) return null
    await assertCatalogFiles(sourceDirectory, parsed.value)
    const resourceLock = parseSomaResourceLockYaml(
      await readRegularFile(join(sourceDirectory, SOMA_RESOURCE_LOCK_FILE_NAME))
    )
    assertSomaResourceLockMatchesRequirements(resourceLock, parsed.value.requiredResources)
    return parsed.value
  } catch {
    return null
  }
}

export const readSomaCaseVerification = async (
  sourceDirectory: string,
  casePackage: SomaCasePackage
): Promise<SomaCaseCatalogEntry['verification'] | null> => {
  try {
    const path = join(sourceDirectory, 'evidence', 'verification.json')
    const parsed = verificationSchema.parse(JSON.parse(await readRegularFile(path)))
    const content = await computeSomaCaseContentDigest(sourceDirectory)
    const digestFiles = (files: readonly SomaCaseContentFile[], domain: string): string => {
      const digest = createHash('sha256').update(`${domain}\0`)
      for (const file of files) {
        digest.update(file.path)
        digest.update('\0')
        digest.update(String(file.bytes))
        digest.update('\0')
        digest.update(file.sha256)
        digest.update('\n')
      }
      return digest.digest('hex')
    }
    const isGeneratedPath = (filePath: string): boolean =>
      filePath.startsWith('results/') ||
      filePath.startsWith('data/cache/') ||
      filePath === 'evidence/run-summary.json' ||
      filePath === 'evidence/verification.json'
    const inputFiles = content.files.filter((file) => !isGeneratedPath(file.path))
    const inputDigest = digestFiles(inputFiles, 'soma-case-input-v1')
    const commandsDigest = createHash('sha256')
      .update(JSON.stringify(parsed.attestation.commands))
      .digest('hex')

    const resultManifest = JSON.parse(
      await readRegularFile(join(sourceDirectory, 'results', 'manifest.json'))
    ) as { files?: unknown; outputs?: unknown }
    const listedResultFiles = Array.isArray(resultManifest.files)
      ? resultManifest.files
      : Array.isArray(resultManifest.outputs)
        ? resultManifest.outputs
        : undefined
    if (!listedResultFiles) return null
    const contentByPath = new Map(content.files.map((file) => [file.path, file] as const))
    const resultFiles: SomaCaseContentFile[] = []
    for (const listed of listedResultFiles) {
      if (!listed || typeof listed !== 'object') return null
      const candidate = listed as { path?: unknown; bytes?: unknown; sha256?: unknown }
      if (
        typeof candidate.path !== 'string' ||
        typeof candidate.bytes !== 'number' ||
        typeof candidate.sha256 !== 'string'
      ) {
        return null
      }
      const file = contentByPath.get(candidate.path)
      if (!file || file.bytes !== candidate.bytes || file.sha256 !== candidate.sha256) return null
      resultFiles.push(file)
    }
    if (
      parsed.caseId !== casePackage.id ||
      parsed.version !== casePackage.version ||
      parsed.caseDigest !== content.digest ||
      parsed.attestation.inputDigest !== inputDigest ||
      parsed.attestation.outputDigest !== digestFiles(resultFiles, 'soma-case-output-v1') ||
      parsed.attestation.commandsDigest !== commandsDigest ||
      JSON.stringify(parsed.outputs) !== JSON.stringify(content.files)
    ) {
      return null
    }
    return {
      status: parsed.status,
      verifiedAt: new Date(parsed.verifiedAt).toISOString(),
      evidencePath: 'evidence/verification.json'
    }
  } catch {
    return null
  }
}

const entryFor = async (
  sourceDirectory: string,
  casePackage: SomaCasePackage,
  verification: SomaCaseCatalogEntry['verification']
): Promise<SomaCaseCatalogEntry> => ({
  id: casePackage.id,
  version: casePackage.version,
  title: casePackage.title,
  summary: casePackage.summary,
  domain: casePackage.domain,
  domainTags: [...casePackage.domainTags],
  difficulty: casePackage.difficulty,
  estimatedMinutes: casePackage.estimatedMinutes,
  pricingEligibility: casePackage.pricingEligibility,
  requiredSkillIds: casePackage.requiredResources.skills.map(({ id }) => id),
  requiredConnectorIds: casePackage.requiredResources.connectors.map(({ id }) => id),
  variables: casePackage.variables,
  workflowSteps: casePackage.workflow.steps.map(
    ({ id, needs, usesVariables, requiresApproval }) => ({
      id,
      needs: [...needs],
      usesVariables: [...usesVariables],
      requiresApproval
    })
  ),
  research: await caseResearchDetail(sourceDirectory, casePackage),
  detailStatus: 'complete',
  verification
})

const isDirectoryEntry = async (path: string): Promise<boolean> => {
  try {
    const details = await lstat(path)
    return details.isDirectory() && !details.isSymbolicLink()
  } catch {
    return false
  }
}

const catalogRecords = async (catalogRoot: string): Promise<CatalogRecord[]> => {
  let caseDirectories
  try {
    caseDirectories = await readdir(catalogRoot, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }

  const records: CatalogRecord[] = []
  for (const caseDirectory of caseDirectories.sort((left, right) =>
    left.name.localeCompare(right.name)
  )) {
    if (!caseDirectory.isDirectory() || caseDirectory.isSymbolicLink()) continue
    const caseRoot = join(catalogRoot, caseDirectory.name)
    let versionDirectories
    try {
      versionDirectories = await readdir(caseRoot, { withFileTypes: true })
    } catch {
      continue
    }
    for (const versionDirectory of versionDirectories.sort((left, right) =>
      left.name.localeCompare(right.name)
    )) {
      if (
        !versionDirectory.isDirectory() ||
        versionDirectory.isSymbolicLink() ||
        !SOMA_CASE_VERSION_PATTERN.test(versionDirectory.name)
      ) {
        continue
      }
      const sourceDirectory = join(caseRoot, versionDirectory.name)
      const casePackage = await readCatalogPackage(sourceDirectory)
      if (
        !casePackage ||
        casePackage.id !== caseDirectory.name ||
        casePackage.version !== versionDirectory.name
      ) {
        continue
      }
      records.push({
        sourceDirectory,
        package: casePackage,
        verification: await readSomaCaseVerification(sourceDirectory, casePackage)
      })
    }
  }
  return records
}

const readImportedReceipts = async (
  dependencies: SomaCaseCatalogDependencies
): Promise<Map<string, Readonly<{ projectId: string; receipt: SomaCaseProjectReceipt }>>> => {
  const projectsRoot = join(resolve(dependencies.dataRoot), SOMA_PROJECTS_DIR)
  let projects
  try {
    projects = await readdir(projectsRoot, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return new Map()
    throw error
  }

  const receipts = new Map<
    string,
    Readonly<{ projectId: string; receipt: SomaCaseProjectReceipt }>
  >()
  for (const project of projects) {
    if (!project.isDirectory() || project.isSymbolicLink()) continue
    const receiptPath = join(
      projectsRoot,
      project.name,
      ...SOMA_CASE_PROJECT_RECEIPT_PATH.split('/')
    )
    try {
      if (!(await isDirectoryEntry(join(projectsRoot, project.name)))) continue
      const receipt = somaCaseProjectReceiptSchema.parse(
        JSON.parse(await readRegularFile(receiptPath))
      )
      if (!(await dependencies.projectRepository.get(project.name))) continue
      receipts.set(
        `${receipt.caseId}@${receipt.version}@${receipt.entitlementAccountId ?? 'local'}`,
        {
          projectId: project.name,
          receipt
        }
      )
    } catch {
      continue
    }
  }
  return receipts
}

const catalogContentFingerprint = async (catalogRoot: string): Promise<string> => {
  const digest = createHash('sha256')
  const walk = async (directory: string, prefix: string): Promise<void> => {
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
      const absolutePath = join(directory, entry.name)
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        await walk(absolutePath, relativePath)
        continue
      }
      if (!entry.isFile() || entry.isSymbolicLink()) continue
      try {
        const details = await lstat(absolutePath)
        digest.update(relativePath)
        digest.update('\0')
        digest.update(String(details.size))
        digest.update('\0')
        digest.update(String(details.mtimeMs))
        digest.update('\0')
        digest.update(String(details.ctimeMs))
        digest.update('\n')
      } catch {
        return
      }
    }
  }
  await walk(catalogRoot, '')
  return digest.digest('hex')
}

type SomaCaseCatalogSnapshot = Readonly<{
  fingerprint: string
  records: CatalogRecord[]
  entries: SomaCaseCatalogEntry[]
}>

export class SomaCaseCatalog {
  private snapshotCache: SomaCaseCatalogSnapshot | undefined
  private snapshotCheckedAt = 0

  constructor(private readonly dependencies: SomaCaseCatalogDependencies) {}

  private async snapshot(): Promise<SomaCaseCatalogSnapshot> {
    const revalidateMs = this.dependencies.snapshotRevalidateMs ?? 0
    if (
      this.snapshotCache &&
      revalidateMs > 0 &&
      Date.now() - this.snapshotCheckedAt < revalidateMs
    ) {
      return this.snapshotCache
    }
    const fingerprint = await catalogContentFingerprint(this.dependencies.catalogRoot)
    this.snapshotCheckedAt = Date.now()
    if (this.snapshotCache?.fingerprint === fingerprint) return this.snapshotCache
    const records = await catalogRecords(this.dependencies.catalogRoot)
    const entries = await Promise.all(
      records
        .filter(
          (
            record
          ): record is CatalogRecord & {
            verification: SomaCaseCatalogEntry['verification']
          } => record.verification !== null
        )
        .map(({ sourceDirectory, package: casePackage, verification }) =>
          entryFor(sourceDirectory, casePackage, verification)
        )
    )
    const snapshot = {
      fingerprint,
      records,
      entries: entries.sort(
        (left, right) =>
          left.domain.localeCompare(right.domain) || left.title.localeCompare(right.title)
      )
    }
    this.snapshotCache = snapshot
    return snapshot
  }

  async list(): Promise<SomaCaseCatalogEntry[]> {
    const [snapshot, receipts] = await Promise.all([
      this.snapshot(),
      readImportedReceipts(this.dependencies)
    ])
    return snapshot.entries.map((entry) => {
      const receipt = receipts.get(`${entry.id}@${entry.version}@local`)
      const importedProjectId =
        receipt && !receipt.receipt.entitlementAccountId ? receipt.projectId : undefined
      return importedProjectId ? { ...entry, importedProjectId } : entry
    })
  }

  async importCase(request: SomaCaseImportRequest): Promise<SomaCaseCatalogImportValue> {
    const { records } = await this.snapshot()
    const record = records.find(
      ({ package: casePackage }) =>
        casePackage.id === request.caseId && casePackage.version === request.version
    )
    if (!record) {
      throw new SomaCaseCatalogError('case-not-found', 'This case version is not in the catalog.')
    }
    if (!record.verification) {
      throw new SomaCaseCatalogError(
        'case-not-verified',
        'This case version is not verified and cannot be imported.'
      )
    }
    try {
      assertSomaCaseCompatibility(record.package, {
        somaVersion: this.dependencies.somaVersion ?? process.env.npm_package_version ?? '1.0.0',
        platform: this.dependencies.platform ?? process.platform
      })
    } catch (error) {
      if (error instanceof SomaCaseCompatibilityError) {
        throw new SomaCaseCatalogError('case-incompatible', error.message)
      }
      throw error
    }

    const receipts = await readImportedReceipts(this.dependencies)
    const receipt = receipts.get(`${request.caseId}@${request.version}@local`)
    const existingProjectId =
      receipt && !receipt.receipt.entitlementAccountId ? receipt.projectId : undefined
    if (existingProjectId) {
      const existing = await this.dependencies.projectRepository.get(existingProjectId)
      if (existing) {
        return {
          project: existing,
          summary: {
            id: record.package.id,
            version: record.package.version,
            title: record.package.title,
            domain: record.package.domain,
            difficulty: record.package.difficulty,
            estimatedMinutes: record.package.estimatedMinutes,
            pricingEligibility: record.package.pricingEligibility,
            requiredSkillIds: record.package.requiredResources.skills.map(({ id }) => id),
            requiredConnectorIds: record.package.requiredResources.connectors.map(({ id }) => id)
          },
          output: {
            projectId: existing.id,
            caseId: record.package.id,
            version: record.package.version,
            title: record.package.title,
            created: false
          }
        }
      }
    }

    let stage: SomaCaseArchiveStage | undefined
    try {
      const imported = await importSomaCaseArchive(record.sourceDirectory, {
        stagingRoot: join(resolve(this.dependencies.dataRoot), SOMA_PROJECTS_DIR)
      })
      if (!imported.ok) {
        throw new SomaCaseCatalogError(
          'case-import-failed',
          imported.issues.map(({ path, message }) => `${path}: ${message}`).join('\n')
        )
      }
      stage = imported.value
      const copy = await createSomaCaseProjectCopy(stage, {
        projectRepository: this.dependencies.projectRepository,
        dataRoot: this.dependencies.dataRoot,
        prepareProjectResources: (projectId) =>
          this.dependencies.prepareProjectResources(projectId),
        ...(request.projectName ? { projectName: request.projectName } : {})
      })
      if (!copy.ok) {
        throw new SomaCaseCatalogError(
          'case-import-failed',
          copy.issues.map(({ path, message }) => `${path}: ${message}`).join('\n')
        )
      }
      const project = await this.dependencies.projectRepository.get(copy.value.projectId)
      if (!project) {
        throw new SomaCaseCatalogError(
          'case-import-failed',
          'The Project was created but could not be read back.'
        )
      }
      return {
        project,
        summary: copy.value.summary,
        output: {
          projectId: project.id,
          caseId: record.package.id,
          version: record.package.version,
          title: record.package.title,
          created: true
        }
      }
    } finally {
      await stage?.discard().catch(() => undefined)
    }
  }

  async findImportedProject(
    caseId: string,
    version: string,
    entitlementAccountId?: string
  ): Promise<string | undefined> {
    const receipts = await readImportedReceipts(this.dependencies)
    const receipt = receipts.get(`${caseId}@${version}@${entitlementAccountId ?? 'local'}`)
    if (!receipt) return undefined
    if (entitlementAccountId) {
      return receipt.receipt.entitlementAccountId === entitlementAccountId
        ? receipt.projectId
        : undefined
    }
    return receipt.receipt.entitlementAccountId ? undefined : receipt.projectId
  }

  async getPricingEligibility(
    caseId: string,
    version: string
  ): Promise<SomaCaseCatalogEntry['pricingEligibility'] | undefined> {
    const records = await catalogRecords(this.dependencies.catalogRoot)
    return records.find(
      ({ package: casePackage }) => casePackage.id === caseId && casePackage.version === version
    )?.package.pricingEligibility
  }

  async getImportedProjectReceipt(projectId: string): Promise<SomaCaseProjectReceipt | undefined> {
    const inspection = await this.inspectImportedProjectReceipt(projectId)
    return inspection.status === 'valid' ? inspection.receipt : undefined
  }

  async inspectImportedProjectReceipt(
    projectId: string
  ): Promise<SomaCaseProjectReceiptInspection> {
    let projectRoot: string
    try {
      projectRoot = getSomaProjectResourceRoot(this.dependencies.dataRoot, projectId)
    } catch {
      return { status: 'invalid' }
    }

    try {
      const projectRootDetails = await lstat(projectRoot)
      if (!projectRootDetails.isDirectory() || projectRootDetails.isSymbolicLink()) {
        return { status: 'invalid' }
      }

      const metadataDirectory = join(projectRoot, '.soma-case')
      let metadataDetails
      try {
        metadataDetails = await lstat(metadataDirectory)
      } catch (error) {
        return isMissing(error) ? { status: 'missing' } : { status: 'invalid' }
      }
      if (!metadataDetails.isDirectory() || metadataDetails.isSymbolicLink()) {
        return { status: 'invalid' }
      }

      const receiptPath = join(projectRoot, ...SOMA_CASE_PROJECT_RECEIPT_PATH.split('/'))
      let receiptDetails
      try {
        receiptDetails = await lstat(receiptPath)
      } catch (error) {
        return isMissing(error) ? { status: 'missing' } : { status: 'invalid' }
      }
      if (
        !receiptDetails.isFile() ||
        receiptDetails.isSymbolicLink() ||
        receiptDetails.size > SOMA_CASE_MAX_SOURCE_BYTES
      ) {
        return { status: 'invalid' }
      }

      try {
        return {
          status: 'valid',
          receipt: somaCaseProjectReceiptSchema.parse(
            JSON.parse(await readFile(receiptPath, 'utf8'))
          )
        }
      } catch {
        return { status: 'invalid' }
      }
    } catch (error) {
      return isMissing(error) ? { status: 'missing' } : { status: 'invalid' }
    }
  }
}
