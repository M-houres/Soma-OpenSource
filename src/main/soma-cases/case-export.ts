import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'

import {
  SOMA_CASE_MAX_SOURCE_BYTES,
  parseSomaCaseDataManifest,
  parseSomaCasePackage,
  type SomaCaseDataManifest,
  type SomaCasePackage
} from '../../shared/soma-case-package'
import {
  SOMA_CASE_PROJECT_RECEIPT_PATH,
  somaCaseProjectReceiptSchema,
  type SomaCaseProjectReceipt
} from '../../shared/soma-cases'

import {
  SOMA_CASE_EXPORT_BASENAMES,
  SOMA_CASE_EXPORT_EXTENSIONS,
  SOMA_CASE_EXPORT_MAX_FILE_BYTES,
  SOMA_CASE_EXPORT_MAX_FILES,
  SOMA_CASE_EXPORT_MAX_TOTAL_BYTES,
  SomaCaseFileAccessError,
  assertSomaCasePlainDirectory,
  collectSomaCaseFiles,
  hashSomaCaseBuffer,
  isExportableSomaCaseFile,
  isSensitiveSomaCaseFile,
  readSomaCaseFileBytes,
  readSomaCaseTextFile,
  readSomaCaseTextFileWithinRoot,
  statSomaCaseFile,
  type SomaCaseFileAccessCode
} from './case-file-access'
import { SomaCaseInspection, SOMA_CASE_RUN_ID_PATTERN } from './case-inspection'
import { getSomaProjectResourceRoot } from './project-resources'

export const SOMA_CASE_EXPORT_SCHEMA_VERSION = 1 as const
export const SOMA_CASE_EXPORT_MANIFEST_FILE = 'manifest.json'
export const SOMA_CASE_EXPORT_CODEX_GUIDE_FILE = 'CODEX.md'
export const SOMA_CASE_EXPORT_STAGING_STALE_MS = 24 * 60 * 60 * 1_000

const SOMA_CASE_EXPORT_STAGING_NAME =
  /^\.soma-case-export-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/u

const SAFE_PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u
const SAFE_EXPORT_ID = /^[a-z0-9][a-z0-9-]{0,31}$/u
const TOP_LEVEL_EXPORT_FILES = [
  'case.yaml',
  'README.md',
  'AGENTS.md',
  'LICENSE',
  'COPYING',
  'NOTICE',
  'resources.lock.yaml'
] as const
const DATA_EXPORT_DOCUMENTS = ['DATA.md', 'README.md'] as const
const DIRECTORY_EXPORT_ROOTS = [
  'workflow',
  'research',
  'results',
  'evidence',
  'exports',
  'environment',
  'code'
] as const
const GENERATED_EXPORT_FILES = new Set(['exports/CODEX.md', 'exports/manifest.json'])
const STATIC_EXCLUSIONS = [
  {
    path: 'data/cache/**',
    reason: 'Downloaded source data is fetched at runtime and is never bundled.'
  },
  {
    path: '.soma-case/**',
    reason: 'Soma import state, run records, logs, and caches remain local.'
  },
  {
    path: '**/*.log',
    reason: 'Execution logs may contain machine-specific or sensitive output.'
  },
  {
    path: '**/.env*, **/*.pem, **/*.key, **/*.p12, **/*.pfx, **/*.sqlite, **/*.db',
    reason: 'Potential credentials, private keys, or private local databases are excluded.'
  }
] as const

export type SomaCaseExportIssueCode =
  | SomaCaseFileAccessCode
  | 'internal-error'
  | 'export-file-too-large'
  | 'export-too-many-files'
  | 'export-too-large'
  | 'invalid-case-package'
  | 'invalid-data-manifest'
  | 'invalid-export-id'
  | 'invalid-project-id'
  | 'invalid-target'
  | 'missing-fetch-script'
  | 'not-a-case-project'
  | 'rollback-failed'
  | 'source-run-invalid'
  | 'target-conflict'
  | 'target-inside-project'

export type SomaCaseExportIssue = Readonly<{
  code: SomaCaseExportIssueCode
  message: string
  path: string
}>

export type SomaCaseExportFileRecord = Readonly<{
  bytes: number
  path: string
  sha256: string
}>

export type SomaCaseExportExclusion = Readonly<{
  path: string
  reason: string
}>

export type SomaCaseExportManifest = Readonly<{
  case: Readonly<{
    id: string
    title: string
    version: string
  }>
  data: Readonly<{
    datasets: readonly Readonly<{
      datasetArg: string
      expectedRoot: string
      fetchScript: string
      id: string
      name: string
      sourceUrl: string
      sourceVersion: string
    }>[]
    manifestPath: string
    rawDataBundled: false
  }>
  excluded: readonly SomaCaseExportExclusion[]
  exportDirectoryName: string
  exportedAt: string
  files: readonly SomaCaseExportFileRecord[]
  migration: Readonly<{
    codexGuide: typeof SOMA_CASE_EXPORT_CODEX_GUIDE_FILE
    workflowEntry: string
  }>
  schemaVersion: typeof SOMA_CASE_EXPORT_SCHEMA_VERSION
  sourceProjectId: string
  sourceRunId?: string
}>

export type SomaCaseExportValue = Readonly<{
  excluded: readonly SomaCaseExportExclusion[]
  exportDirectory: string
  exportDirectoryName: string
  files: readonly SomaCaseExportFileRecord[]
  manifestPath: string
}>

export type SomaCaseExportResult =
  | Readonly<{ ok: true; value: SomaCaseExportValue }>
  | Readonly<{ ok: false; issues: readonly SomaCaseExportIssue[] }>

export type SomaCaseExporterDependencies = Readonly<{
  createExportId?(): string
  dataRoot: string
  now?(): Date
}>

export type SomaCaseExportOptions = Readonly<{ runId?: string }>

type SourceCandidate = Readonly<{
  bytes: number
  modifiedAt: string
  projectPath: string
}>

type CaseProjectContext = Readonly<{
  casePackage: SomaCasePackage
  dataManifest: SomaCaseDataManifest
  projectRoot: string
  receipt: SomaCaseProjectReceipt
}>

class SomaCaseExportFailure extends Error {
  constructor(readonly issues: readonly SomaCaseExportIssue[]) {
    super(issues[0]?.message ?? 'Case export failed.')
    this.name = 'SomaCaseExportFailure'
  }
}

const isMissing = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const exportIssue = (
  code: SomaCaseExportIssueCode,
  path: string,
  message: string
): SomaCaseExportIssue => ({ code, path, message })

const fail = (code: SomaCaseExportIssueCode, path: string, message: string): never => {
  throw new SomaCaseExportFailure([exportIssue(code, path, message)])
}

const issueFromError = (error: unknown, path: string): SomaCaseExportIssue => {
  if (error instanceof SomaCaseFileAccessError) {
    return { code: error.code, path: error.path, message: error.message }
  }
  return { code: 'internal-error', path, message: errorMessage(error) }
}

const validateProjectId = (projectId: string): void => {
  if (!SAFE_PROJECT_ID.test(projectId) || projectId === '.' || projectId === '..') {
    fail('invalid-project-id', projectId || '(empty)', 'Project id is not a safe path segment.')
  }
}

const isPathInside = (parent: string, child: string): boolean => {
  const relation = relative(parent, child)
  return relation !== '' && !relation.startsWith('..') && !isAbsolute(relation)
}

const normalizedExportTimestamp = (date: Date): string => {
  if (Number.isNaN(date.getTime())) {
    fail('invalid-target', '(clock)', 'Export timestamp is invalid.')
  }
  return date.toISOString().replace(/[-:.]/gu, '')
}

const safeExportDirectoryName = (
  casePackage: SomaCasePackage,
  exportedAt: Date,
  exportId: string
): string => {
  const casePart = `${casePackage.id}-${casePackage.version}`.replace(/[^A-Za-z0-9._-]/gu, '-')
  return `soma-case-export-${casePart}-${normalizedExportTimestamp(exportedAt)}-${exportId}`
}

export const sweepStaleSomaCaseExportStaging = async (
  targetDirectory: string,
  options: Readonly<{ now?: () => number }> = {}
): Promise<number> => {
  const target = resolve(targetDirectory)
  let targetDetails
  try {
    targetDetails = await lstat(target)
  } catch (error) {
    if (isMissing(error)) return 0
    throw error
  }
  if (!targetDetails.isDirectory() || targetDetails.isSymbolicLink()) {
    throw new Error('The export staging root must be a real directory.')
  }

  const now = options.now?.() ?? Date.now()
  let removed = 0
  for (const name of await readdir(target)) {
    if (!SOMA_CASE_EXPORT_STAGING_NAME.test(name)) continue
    const candidate = join(target, name)
    let details
    try {
      details = await lstat(candidate)
    } catch (error) {
      if (isMissing(error)) continue
      throw error
    }
    if (!details.isDirectory() || details.isSymbolicLink()) continue
    if (now - details.mtimeMs < SOMA_CASE_EXPORT_STAGING_STALE_MS) continue
    await rm(candidate, { recursive: true, force: true })
    removed += 1
  }
  return removed
}

const parseCaseProject = async (
  projectId: string,
  dataRoot: string,
  runId?: string
): Promise<CaseProjectContext> => {
  validateProjectId(projectId)
  const projectRoot = getSomaProjectResourceRoot(dataRoot, projectId)
  await assertSomaCasePlainDirectory(projectRoot)

  let receipt: SomaCaseProjectReceipt | undefined
  try {
    const receiptPath = SOMA_CASE_PROJECT_RECEIPT_PATH.split('/')
    const source = await readSomaCaseTextFileWithinRoot(projectRoot, receiptPath, {
      allowedExtensions: ['.json'],
      maxBytes: 64 * 1024,
      missingCode: 'file-not-found'
    })
    receipt = somaCaseProjectReceiptSchema.parse(JSON.parse(source))
  } catch (error) {
    if (error instanceof SomaCaseFileAccessError) throw error
    fail(
      'not-a-case-project',
      SOMA_CASE_PROJECT_RECEIPT_PATH,
      `The Project has no readable Soma case receipt: ${errorMessage(error)}`
    )
  }
  if (!receipt) {
    throw new SomaCaseExportFailure([
      exportIssue(
        'not-a-case-project',
        SOMA_CASE_PROJECT_RECEIPT_PATH,
        'The case receipt is unavailable.'
      )
    ])
  }

  const caseYaml = await readSomaCaseTextFile(projectRoot, 'case.yaml', {
    allowedExtensions: ['.yaml', '.yml'],
    maxBytes: SOMA_CASE_MAX_SOURCE_BYTES,
    missingCode: 'file-not-found'
  })
  const parsedCase = parseSomaCasePackage(caseYaml)
  if (!parsedCase.ok) {
    throw new SomaCaseExportFailure(
      parsedCase.issues.map((issue) =>
        exportIssue('invalid-case-package', issue.path, issue.message)
      )
    )
  }
  if (parsedCase.value.id !== receipt.caseId || parsedCase.value.version !== receipt.version) {
    fail(
      'not-a-case-project',
      'case.yaml',
      'The Project receipt does not match the case package id and version.'
    )
  }

  const manifestPath = parsedCase.value.dataManifest.manifestPath
  const manifestText = await readSomaCaseTextFile(projectRoot, manifestPath, {
    allowedExtensions: ['.yaml', '.yml'],
    maxBytes: SOMA_CASE_MAX_SOURCE_BYTES,
    missingCode: 'file-not-found'
  })
  const parsedManifest = parseSomaCaseDataManifest(manifestText)
  if (!parsedManifest.ok) {
    throw new SomaCaseExportFailure(
      parsedManifest.issues.map((issue) =>
        exportIssue('invalid-data-manifest', issue.path, issue.message)
      )
    )
  }
  if (parsedManifest.value.caseId !== parsedCase.value.id) {
    fail(
      'invalid-data-manifest',
      manifestPath,
      'The data manifest caseId does not match case.yaml.'
    )
  }

  if (runId !== undefined) {
    if (!SOMA_CASE_RUN_ID_PATTERN.test(runId)) {
      fail('source-run-invalid', runId, 'The requested run id is not a canonical UUID.')
    }
    const inspection = await new SomaCaseInspection({ dataRoot }).getRun(projectId, runId)
    if (!inspection.ok) {
      throw new SomaCaseExportFailure(
        inspection.issues.map((issue) =>
          exportIssue('source-run-invalid', issue.path, issue.message)
        )
      )
    }
  }

  return {
    casePackage: parsedCase.value,
    dataManifest: parsedManifest.value,
    projectRoot,
    receipt
  }
}

const sourceCandidates = async (
  context: CaseProjectContext
): Promise<{
  candidates: readonly SourceCandidate[]
  excluded: readonly SomaCaseExportExclusion[]
}> => {
  const candidates = new Map<string, SourceCandidate>()
  const excluded = new Map<string, SomaCaseExportExclusion>()
  const excludedEntry = (path: string, reason: string): void => {
    excluded.set(`${path}\u0000${reason}`, { path, reason })
  }
  const add = (candidate: SourceCandidate): void => {
    if (!candidates.has(candidate.projectPath)) candidates.set(candidate.projectPath, candidate)
  }
  const addExact = async (projectPath: string, required = false): Promise<void> => {
    try {
      const metadata = await statSomaCaseFile(context.projectRoot, projectPath, {
        allowedBasenames: SOMA_CASE_EXPORT_BASENAMES,
        allowedExtensions: SOMA_CASE_EXPORT_EXTENSIONS,
        maxBytes: SOMA_CASE_EXPORT_MAX_FILE_BYTES,
        missingCode: 'file-not-found'
      })
      add({ ...metadata, projectPath })
    } catch (error) {
      if (
        !required &&
        error instanceof SomaCaseFileAccessError &&
        error.code === 'file-not-found'
      ) {
        return
      }
      throw error
    }
  }

  await addExact('case.yaml', true)
  for (const path of TOP_LEVEL_EXPORT_FILES) {
    if (path !== 'case.yaml') await addExact(path)
  }
  await addExact(context.casePackage.dataManifest.manifestPath, true)
  for (const document of DATA_EXPORT_DOCUMENTS) {
    await addExact(`data/${document}`)
  }

  const fetchScripts = new Set(context.dataManifest.datasets.map((dataset) => dataset.fetch.script))
  for (const fetchScript of fetchScripts) {
    try {
      await addExact(fetchScript, true)
    } catch (error) {
      if (error instanceof SomaCaseFileAccessError && error.code === 'file-not-found') {
        fail(
          'missing-fetch-script',
          fetchScript,
          'The declared data fetch script is missing, so the case cannot be reproduced.'
        )
      }
      throw error
    }
  }

  for (const directory of DIRECTORY_EXPORT_ROOTS) {
    const collected = await collectSomaCaseFiles(context.projectRoot, [directory], {
      allowMissingRoot: true,
      maxDepth: 8,
      maxEntries: SOMA_CASE_EXPORT_MAX_FILES,
      onSymlink: 'reject'
    })
    for (const file of collected.files) {
      add({
        bytes: file.bytes,
        modifiedAt: file.modifiedAt,
        projectPath: file.projectPath
      })
    }
    for (const entry of collected.skipped) {
      if (entry.reason === 'symlink')
        excludedEntry(entry.path, 'Symbolic links are never followed.')
    }
  }

  const selected: SourceCandidate[] = []
  for (const candidate of [...candidates.values()].sort((left, right) =>
    left.projectPath.localeCompare(right.projectPath)
  )) {
    if (isSensitiveSomaCaseFile(candidate.projectPath)) {
      excludedEntry(candidate.projectPath, 'Potential credential, secret, database, or log file.')
      continue
    }
    if (GENERATED_EXPORT_FILES.has(candidate.projectPath)) {
      excludedEntry(candidate.projectPath, 'Replaced by the portable export guide and manifest.')
      continue
    }
    if (!isExportableSomaCaseFile(candidate.projectPath)) {
      excludedEntry(candidate.projectPath, 'Unsupported export file type.')
      continue
    }
    if (candidate.bytes > SOMA_CASE_EXPORT_MAX_FILE_BYTES) {
      fail(
        'export-file-too-large',
        candidate.projectPath,
        `File is ${candidate.bytes} bytes; the export per-file limit is ${SOMA_CASE_EXPORT_MAX_FILE_BYTES} bytes.`
      )
    }
    selected.push(candidate)
  }
  if (selected.length > SOMA_CASE_EXPORT_MAX_FILES) {
    fail(
      'export-too-many-files',
      '(export)',
      `The export contains ${selected.length} files; the limit is ${SOMA_CASE_EXPORT_MAX_FILES}.`
    )
  }
  const totalBytes = selected.reduce((total, file) => total + file.bytes, 0)
  if (totalBytes > SOMA_CASE_EXPORT_MAX_TOTAL_BYTES) {
    fail(
      'export-too-large',
      '(export)',
      `The export is ${totalBytes} bytes; the limit is ${SOMA_CASE_EXPORT_MAX_TOTAL_BYTES} bytes.`
    )
  }

  return {
    candidates: selected,
    excluded: [...excluded.values()].sort((left, right) => left.path.localeCompare(right.path))
  }
}

const runtimeCommandFor = (script: string): string => {
  switch (extname(script).toLowerCase()) {
    case '.mjs':
    case '.js':
    case '.cjs':
      return 'node'
    case '.py':
      return 'python'
    case '.ps1':
      return 'powershell.exe -NoProfile -File'
    case '.r':
      return 'Rscript'
    case '.sh':
      return 'bash'
    default:
      return 'node'
  }
}

const buildCodexGuide = (context: CaseProjectContext, manifest: SomaCaseExportManifest): string => {
  const commands = context.dataManifest.datasets
    .map(
      (dataset) =>
        `- ${dataset.id}: \`${runtimeCommandFor(dataset.fetch.script)} ${dataset.fetch.script} --case-root . --data-dir ${dataset.fetch.expectedRoot} --dataset ${dataset.fetch.datasetArg} --verify sha256\``
    )
    .join('\n')
  const steps = context.casePackage.workflow.steps
    .map(
      (step) =>
        `- \`${step.id}\`: \`${runtimeCommandFor(step.run)} ${step.run}\`${step.needs.length > 0 ? `（依赖：${step.needs.join(', ')}）` : ''}`
    )
    .join('\n')

  return `# ${context.casePackage.title} · Codex 迁移与复跑说明

该目录由 Soma 导出的科研案例资产组成，案例版本为 \`${context.casePackage.version}\`。

## 目录

- \`case.yaml\`：研究问题、步骤、验证和资源契约。
- \`data/manifest.yaml\`：数据来源、版本、许可、文件哈希和下载契约。
- \`workflow/\`、\`code/\`、\`environment/\`：可执行步骤、代码和运行环境说明。
- \`research/\`：研究问题、方案和过程资料。
- \`results/\`、\`evidence/\`、\`exports/\`：已经生成的结果、证据和用户产物。
- \`${SOMA_CASE_EXPORT_CODEX_GUIDE_FILE}\`：本迁移说明。
- \`${SOMA_CASE_EXPORT_MANIFEST_FILE}\`：导出文件清单、大小和 SHA-256。

## 不包含的内容

- 原始下载数据和 \`data/cache/\` 缓存。
- Soma 的 \`.soma-case/\` 导入状态、运行日志和内部锁。
- 潜在凭据、私钥、本地数据库和运行环境秘密。

## 重新下载数据

先阅读 \`data/manifest.yaml\` 和 \`data/DATA.md\`，确认来源、版本和许可。Soma 案例声明的命令如下；若案例自带脚本参数不同，以数据清单和脚本帮助为准。

${commands}

下载完成后，必须按清单中的 SHA-256 和大小校验文件，不得把未校验或未注明的数据放入结果。

## 执行工作流

${steps}

运行前检查 \`case.yaml\` 的 \`compatibility.runtimes\`；不要跳过 \`workflow/validation.yaml\` 中的检查。只有实际生成并通过验证的文件才能视为结果。

## 跨智能体继续研究

此包不依赖 Soma 私有格式。可以在 Codex 等本地智能体中按 \`case.yaml\`、\`data/manifest.yaml\` 和上述命令继续执行。修改数据、参数或研究假设时，保留 \`manifest.json\` 以便区分导出快照与后续衍生结果。

## 导出信息

- 案例：\`${manifest.case.id}@${manifest.case.version}\`
- 导出时间：\`${manifest.exportedAt}\`
- 文件清单：\`${SOMA_CASE_EXPORT_MANIFEST_FILE}\`
`
}

const writeExportFile = async (
  exportDirectory: string,
  projectPath: string,
  buffer: Buffer
): Promise<SomaCaseExportFileRecord> => {
  const destination = resolve(exportDirectory, ...projectPath.split('/'))
  if (!isPathInside(exportDirectory, destination)) {
    fail('invalid-target', projectPath, 'An export path escaped the temporary export directory.')
  }
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
  await writeFile(destination, buffer, { flag: 'wx', mode: 0o600 })
  return {
    bytes: buffer.length,
    path: projectPath,
    sha256: hashSomaCaseBuffer(buffer)
  }
}

export class SomaCaseExporter {
  private readonly createExportId: () => string
  private readonly dataRoot: string
  private readonly now: () => Date

  constructor(dependencies: SomaCaseExporterDependencies) {
    this.dataRoot = resolve(dependencies.dataRoot)
    this.now = dependencies.now ?? (() => new Date())
    this.createExportId =
      dependencies.createExportId ?? (() => randomUUID().replace(/-/gu, '').slice(0, 12))
  }

  async exportProject(
    projectId: string,
    targetDirectory: string,
    options: SomaCaseExportOptions = {}
  ): Promise<SomaCaseExportResult> {
    let temporaryDirectory: string | undefined
    try {
      validateProjectId(projectId)
      if (!targetDirectory.trim() || !isAbsolute(targetDirectory)) {
        fail('invalid-target', targetDirectory || '(empty)', 'Target directory must be absolute.')
      }
      const target = resolve(targetDirectory)
      try {
        await assertSomaCasePlainDirectory(target, 'file-not-found', '(target)')
      } catch (error) {
        fail(
          'invalid-target',
          targetDirectory,
          `Target directory is unavailable: ${errorMessage(error)}`
        )
      }
      if (target === this.dataRoot || isPathInside(this.dataRoot, target)) {
        fail(
          'target-inside-project',
          targetDirectory,
          'Export target must be outside the Soma data root and Project directories.'
        )
      }
      await sweepStaleSomaCaseExportStaging(target).catch(() => undefined)

      const exportId = this.createExportId()
      if (!SAFE_EXPORT_ID.test(exportId)) {
        fail('invalid-export-id', exportId, 'Export id must be a short lowercase slug.')
      }
      const exportedAt = this.now()
      const context = await parseCaseProject(projectId, this.dataRoot, options.runId)
      const exportDirectoryName = safeExportDirectoryName(context.casePackage, exportedAt, exportId)
      const finalDirectory = join(target, exportDirectoryName)
      try {
        await lstat(finalDirectory)
        fail('target-conflict', finalDirectory, 'The export directory already exists.')
      } catch (error) {
        if (!isMissing(error)) throw error
      }

      const { candidates, excluded: sourceExcluded } = await sourceCandidates(context)
      temporaryDirectory = join(target, `.soma-case-export-${randomUUID()}.tmp`)
      await mkdir(temporaryDirectory, { mode: 0o700 })

      const fileRecords: SomaCaseExportFileRecord[] = []
      for (const candidate of candidates) {
        const buffer = await readSomaCaseFileBytes(context.projectRoot, candidate.projectPath, {
          allowedBasenames: SOMA_CASE_EXPORT_BASENAMES,
          allowedExtensions: SOMA_CASE_EXPORT_EXTENSIONS,
          maxBytes: SOMA_CASE_EXPORT_MAX_FILE_BYTES,
          missingCode: 'file-not-found'
        })
        fileRecords.push(await writeExportFile(temporaryDirectory, candidate.projectPath, buffer))
      }

      const manifestWithoutFiles = {
        schemaVersion: SOMA_CASE_EXPORT_SCHEMA_VERSION,
        exportedAt: exportedAt.toISOString(),
        exportDirectoryName,
        case: {
          id: context.casePackage.id,
          version: context.casePackage.version,
          title: context.casePackage.title
        },
        sourceProjectId: projectId,
        ...(options.runId ? { sourceRunId: options.runId } : {}),
        files: [] as SomaCaseExportFileRecord[],
        excluded: [...STATIC_EXCLUSIONS, ...sourceExcluded].sort((left, right) =>
          left.path.localeCompare(right.path)
        ),
        data: {
          manifestPath: context.casePackage.dataManifest.manifestPath,
          rawDataBundled: false,
          datasets: context.dataManifest.datasets.map((dataset) => ({
            id: dataset.id,
            name: dataset.name,
            sourceUrl: dataset.source.url,
            sourceVersion: dataset.source.version,
            fetchScript: dataset.fetch.script,
            expectedRoot: dataset.fetch.expectedRoot,
            datasetArg: dataset.fetch.datasetArg
          }))
        },
        migration: {
          codexGuide: SOMA_CASE_EXPORT_CODEX_GUIDE_FILE,
          workflowEntry: context.casePackage.workflow.entry
        }
      } satisfies SomaCaseExportManifest
      const codexGuide = buildCodexGuide(context, manifestWithoutFiles)
      fileRecords.push(
        await writeExportFile(
          temporaryDirectory,
          SOMA_CASE_EXPORT_CODEX_GUIDE_FILE,
          Buffer.from(codexGuide, 'utf8')
        )
      )
      const manifest: SomaCaseExportManifest = {
        ...manifestWithoutFiles,
        files: fileRecords.sort((left, right) => left.path.localeCompare(right.path))
      }
      const manifestPath = join(temporaryDirectory, SOMA_CASE_EXPORT_MANIFEST_FILE)
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600
      })

      try {
        await rename(temporaryDirectory, finalDirectory)
      } catch (error) {
        fail(
          'target-conflict',
          finalDirectory,
          `Could not atomically publish the export: ${errorMessage(error)}`
        )
      }
      temporaryDirectory = undefined
      return {
        ok: true,
        value: {
          exportDirectory: finalDirectory,
          exportDirectoryName,
          manifestPath: join(finalDirectory, SOMA_CASE_EXPORT_MANIFEST_FILE),
          files: manifest.files,
          excluded: manifest.excluded
        }
      }
    } catch (error) {
      const issues =
        error instanceof SomaCaseExportFailure
          ? [...error.issues]
          : [issueFromError(error, '(export)')]
      if (temporaryDirectory) {
        try {
          await rm(temporaryDirectory, { recursive: true, force: true })
        } catch (cleanupError) {
          issues.push(
            exportIssue(
              'rollback-failed',
              temporaryDirectory,
              `Temporary export could not be removed: ${errorMessage(cleanupError)}`
            )
          )
        }
      }
      return { ok: false, issues }
    }
  }
}
