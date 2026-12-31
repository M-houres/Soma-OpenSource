import { createHash } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { extname, resolve } from 'node:path'

import {
  SOMA_CASE_RUNS_DIR,
  somaCaseRunSnapshotSchema,
  type SomaCaseRunSnapshot
} from '../../shared/soma-cases'

import {
  SOMA_CASE_DOCUMENT_MAX_BYTES,
  SOMA_CASE_LIST_MAX_DEPTH,
  SOMA_CASE_LIST_MAX_ENTRIES,
  SOMA_CASE_LOG_MAX_BYTES,
  SOMA_CASE_RUN_RECORD_MAX_BYTES,
  SOMA_CASE_TEXT_EXTENSIONS,
  SomaCaseFileAccessError,
  assertSomaCasePlainDirectory,
  assertSomaCasePlainDirectoryChain,
  collectSomaCaseFiles,
  hashSomaCaseBuffer,
  mediaTypeForSomaCaseFile,
  parseSomaCaseRelativePath,
  readSomaCaseFileBytesWithinRoot,
  readSomaCaseTextFileWithinRoot,
  type SomaCaseFileAccessCode,
  type SomaCaseSkippedEntry
} from './case-file-access'
import { getSomaProjectResourceRoot } from './project-resources'

export const SOMA_CASE_RUN_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const SAFE_PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u
const SAFE_STEP_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u
const ARTIFACT_AREAS = ['results', 'evidence', 'research', 'exports'] as const
const SOMA_CASE_IMAGE_PREVIEW_MAX_BYTES = 8 * 1024 * 1024
const SOMA_CASE_SYSTEM_OPEN_MAX_BYTES = 10 * 1024 * 1024
const RASTER_IMAGE_MEDIA_TYPES = {
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
} as const
const RASTER_IMAGE_EXTENSIONS = Object.freeze(Object.keys(RASTER_IMAGE_MEDIA_TYPES))
const TEXT_EXTENSION_SET = new Set<string>(SOMA_CASE_TEXT_EXTENSIONS)
const SYSTEM_OPEN_TEXT_EXTENSIONS = [
  '.csv',
  '.json',
  '.md',
  '.txt',
  '.tsv',
  '.xml',
  '.yaml',
  '.yml'
] as const
const SYSTEM_OPEN_EXTENSIONS: readonly string[] = Object.freeze([
  ...SYSTEM_OPEN_TEXT_EXTENSIONS,
  ...RASTER_IMAGE_EXTENSIONS,
  '.pdf'
])

export type SomaCaseInspectionIssueCode =
  | SomaCaseFileAccessCode
  | 'internal-error'
  | 'invalid-project-id'
  | 'invalid-run-id'
  | 'invalid-step-id'
  | 'invalid-stream'
  | 'log-not-found'
  | 'run-invalid'
  | 'run-not-found'

export type SomaCaseInspectionIssue = Readonly<{
  code: SomaCaseInspectionIssueCode
  message: string
  path: string
}>

export type SomaCaseInspectionResult<T> =
  | Readonly<{ ok: true; value: T }>
  | Readonly<{ ok: false; issues: readonly SomaCaseInspectionIssue[] }>

export type SomaCaseInspectionDependencies = Readonly<{ dataRoot: string }>

export type SomaCaseRunList = Readonly<{
  invalidRuns: readonly SomaCaseInspectionIssue[]
  runs: readonly SomaCaseRunSnapshot[]
}>

export type SomaCaseArtifactArea = (typeof ARTIFACT_AREAS)[number]
export type SomaCaseLogStream = 'stdout' | 'stderr'

export type SomaCaseFileEntry = Readonly<{
  area: SomaCaseArtifactArea
  bytes: number
  mediaType: string
  modifiedAt: string
  path: string
  projectPath: string
  textReadable: boolean
}>

export type SomaCaseDirectoryListing = Readonly<{
  files: readonly SomaCaseFileEntry[]
  skipped: readonly SomaCaseSkippedEntry[]
}>

export type SomaCaseReadTextValue = Readonly<{
  area: SomaCaseArtifactArea
  bytes: number
  content: string
  kind: 'text'
  mediaType: string
  path: string
  projectPath: string
  sha256: string
}>

export type SomaCaseReadImageValue = Readonly<{
  area: SomaCaseArtifactArea
  bytes: number
  dataUrl: string
  kind: 'image'
  mediaType: (typeof RASTER_IMAGE_MEDIA_TYPES)[keyof typeof RASTER_IMAGE_MEDIA_TYPES]
  path: string
  projectPath: string
  sha256: string
}>

export type SomaCaseReadArtifactValue = SomaCaseReadTextValue | SomaCaseReadImageValue

export type SomaCaseSystemOpenTarget = Readonly<{
  absolutePath: string
  bytes: number
  mediaType: string
  projectPath: string
}>

export type SomaCaseLogValue = Readonly<{
  bytes: number
  content: string
  path: string
  runId: string
  stepId: string
  stream: SomaCaseLogStream
}>

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const issueFromError = (error: unknown, path: string): SomaCaseInspectionIssue => {
  if (error instanceof SomaCaseFileAccessError) {
    return { code: error.code, path: error.path, message: error.message }
  }
  return { code: 'internal-error', path, message: errorMessage(error) }
}

const sha256Text = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex')

const startsWithBytes = (buffer: Buffer, expected: readonly number[]): boolean =>
  buffer.length >= expected.length && expected.every((byte, index) => buffer[index] === byte)

const ascii = (buffer: Buffer, start: number, length: number): string =>
  buffer.subarray(start, start + length).toString('ascii')

const rasterImageMediaType = (
  path: string,
  buffer: Buffer
): (typeof RASTER_IMAGE_MEDIA_TYPES)[keyof typeof RASTER_IMAGE_MEDIA_TYPES] => {
  const extension = extname(path).toLowerCase()
  const mediaType = RASTER_IMAGE_MEDIA_TYPES[extension as keyof typeof RASTER_IMAGE_MEDIA_TYPES]
  const valid =
    (mediaType === 'image/png' &&
      startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (mediaType === 'image/jpeg' && startsWithBytes(buffer, [0xff, 0xd8, 0xff])) ||
    (mediaType === 'image/gif' && ['GIF87a', 'GIF89a'].includes(ascii(buffer, 0, 6))) ||
    (mediaType === 'image/webp' &&
      buffer.length >= 12 &&
      ascii(buffer, 0, 4) === 'RIFF' &&
      ascii(buffer, 8, 4) === 'WEBP')
  if (!mediaType || !valid) {
    throw new SomaCaseFileAccessError(
      'unsupported-file-type',
      path,
      'The file content does not match a supported raster image format.'
    )
  }
  return mediaType
}

const assertPdfContent = (path: string, buffer: Buffer): void => {
  if (!startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    throw new SomaCaseFileAccessError(
      'unsupported-file-type',
      path,
      'The file content does not match the PDF signature.'
    )
  }
}

const validateProjectId = (projectId: string): void => {
  if (!SAFE_PROJECT_ID.test(projectId) || projectId === '.' || projectId === '..') {
    throw new SomaCaseFileAccessError(
      'invalid-relative-path',
      projectId,
      'Project id is not a safe storage path segment.'
    )
  }
}

const validateRunId = (runId: string): void => {
  if (!SOMA_CASE_RUN_ID_PATTERN.test(runId)) {
    throw new SomaCaseFileAccessError(
      'invalid-relative-path',
      runId,
      'Run id must be a canonical lowercase UUID.'
    )
  }
}

const validateStepId = (stepId: string): void => {
  if (stepId.length > 64 || !SAFE_STEP_ID.test(stepId)) {
    throw new SomaCaseFileAccessError(
      'invalid-relative-path',
      stepId,
      'Step id must be a lowercase slug of at most 64 characters.'
    )
  }
}

const toFileEntry = (
  area: SomaCaseArtifactArea,
  file: Readonly<{
    bytes: number
    mediaType: string
    modifiedAt: string
    projectPath: string
    relativePath: string
    textReadable: boolean
  }>
): SomaCaseFileEntry => ({
  area,
  bytes: file.bytes,
  mediaType: file.mediaType,
  modifiedAt: file.modifiedAt,
  path: file.relativePath,
  projectPath: file.projectPath,
  textReadable: file.textReadable && file.bytes <= SOMA_CASE_DOCUMENT_MAX_BYTES
})

export class SomaCaseInspection {
  private readonly dataRoot: string

  constructor(dependencies: SomaCaseInspectionDependencies) {
    this.dataRoot = resolve(dependencies.dataRoot)
  }

  private projectRoot(projectId: string): string {
    validateProjectId(projectId)
    return getSomaProjectResourceRoot(this.dataRoot, projectId)
  }

  private async ensureProject(projectId: string): Promise<string> {
    const root = this.projectRoot(projectId)
    await assertSomaCasePlainDirectory(root)
    return root
  }

  private async loadRun(projectId: string, runId: string): Promise<SomaCaseRunSnapshot> {
    validateRunId(runId)
    const root = await this.ensureProject(projectId)
    const runsSegments = SOMA_CASE_RUNS_DIR.split('/')
    const runSegments = [...runsSegments, runId]
    await assertSomaCasePlainDirectoryChain(root, runSegments, {
      missingCode: 'file-not-found'
    })

    const snapshotPath = [...runSegments, 'run.json'].join('/')
    let source: string
    try {
      source = await readSomaCaseTextFileWithinRoot(
        root,
        [...runSegments, 'run.json'],
        {
          allowedExtensions: ['.json'],
          maxBytes: SOMA_CASE_RUN_RECORD_MAX_BYTES,
          missingCode: 'file-not-found'
        }
      )
    } catch (error) {
      if (error instanceof SomaCaseFileAccessError && error.code === 'file-not-found') {
        throw new SomaCaseFileAccessError('file-not-found', snapshotPath, error.message)
      }
      throw error
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(source)
    } catch {
      throw new SomaCaseFileAccessError('run-invalid', snapshotPath, 'run.json is not valid JSON.')
    }
    const result = somaCaseRunSnapshotSchema.safeParse(parsed)
    if (!result.success) {
      throw new SomaCaseFileAccessError(
        'run-invalid',
        snapshotPath,
        result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
      )
    }
    if (result.data.runId !== runId) {
      throw new SomaCaseFileAccessError(
        'run-invalid',
        snapshotPath,
        'The run snapshot id does not match its directory.'
      )
    }
    if (result.data.projectId !== projectId) {
      throw new SomaCaseFileAccessError(
        'run-invalid',
        snapshotPath,
        'The run snapshot belongs to a different Project.'
      )
    }
    return result.data
  }

  async listRuns(projectId: string): Promise<SomaCaseInspectionResult<SomaCaseRunList>> {
    try {
      const root = await this.ensureProject(projectId)
      const runsSegments = SOMA_CASE_RUNS_DIR.split('/')
      let runsDirectory: string
      try {
        runsDirectory = await assertSomaCasePlainDirectoryChain(root, runsSegments, {
          missingCode: 'file-not-found'
        })
      } catch (error) {
        if (error instanceof SomaCaseFileAccessError && error.code === 'file-not-found') {
          return { ok: true, value: { invalidRuns: [], runs: [] } }
        }
        throw error
      }

      const entries = await readdir(runsDirectory, { withFileTypes: true })
      const runs: SomaCaseRunSnapshot[] = []
      const invalidRuns: SomaCaseInspectionIssue[] = []
      for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
        if (!entry.isDirectory() || !SOMA_CASE_RUN_ID_PATTERN.test(entry.name)) continue
        try {
          runs.push(await this.loadRun(projectId, entry.name))
        } catch (error) {
          invalidRuns.push(issueFromError(error, `${SOMA_CASE_RUNS_DIR}/${entry.name}/run.json`))
        }
      }
      runs.sort((left, right) => right.startedAt.localeCompare(left.startedAt))
      return { ok: true, value: { invalidRuns, runs } }
    } catch (error) {
      return { ok: false, issues: [issueFromError(error, '(project)')] }
    }
  }

  async getRun(projectId: string, runId: string): Promise<SomaCaseInspectionResult<SomaCaseRunSnapshot>> {
    try {
      return { ok: true, value: await this.loadRun(projectId, runId) }
    } catch (error) {
      const issue = issueFromError(error, `${SOMA_CASE_RUNS_DIR}/${runId}/run.json`)
      if (
        issue.code === 'file-not-found' ||
        issue.code === 'project-not-found' ||
        issue.code === 'project-invalid'
      ) {
        return {
          ok: false,
          issues: [
            {
              ...issue,
              code: issue.code === 'file-not-found' ? 'run-not-found' : issue.code
            }
          ]
        }
      }
      return { ok: false, issues: [issue] }
    }
  }

  async readLog(
    projectId: string,
    runId: string,
    stepId: string,
    stream: SomaCaseLogStream
  ): Promise<SomaCaseInspectionResult<SomaCaseLogValue>> {
    try {
      validateRunId(runId)
      validateStepId(stepId)
      if (stream !== 'stdout' && stream !== 'stderr') {
        throw new SomaCaseFileAccessError(
          'unsupported-file-type',
          String(stream),
          'Log stream must be stdout or stderr.'
        )
      }
      const root = await this.ensureProject(projectId)
      const run = await this.loadRun(projectId, runId)
      if (!run.steps.some((step) => step.id === stepId)) {
        throw new SomaCaseFileAccessError(
          'file-not-found',
          `${runId}/logs/${stepId}.${stream}.log`,
          'The requested step is not part of this run.'
        )
      }
      const segments = [
        ...SOMA_CASE_RUNS_DIR.split('/'),
        runId,
        'logs',
        `${stepId}.${stream}.log`
      ]
      let content: string
      try {
        content = await readSomaCaseTextFileWithinRoot(root, segments, {
          allowedExtensions: ['.log'],
          maxBytes: SOMA_CASE_LOG_MAX_BYTES,
          missingCode: 'file-not-found'
        })
      } catch (error) {
        if (error instanceof SomaCaseFileAccessError && error.code === 'file-not-found') {
          throw new SomaCaseFileAccessError('log-not-found', segments.join('/'), error.message)
        }
        throw error
      }
      return {
        ok: true,
        value: {
          bytes: Buffer.byteLength(content, 'utf8'),
          content,
          path: `logs/${stepId}.${stream}.log`,
          runId,
          stepId,
          stream
        }
      }
    } catch (error) {
      return {
        ok: false,
        issues: [issueFromError(error, `${runId}/logs/${stepId}.${stream}.log`)]
      }
    }
  }

  private async listArea(
    projectId: string,
    area: SomaCaseArtifactArea
  ): Promise<SomaCaseDirectoryListing> {
    const root = await this.ensureProject(projectId)
    const result = await collectSomaCaseFiles(root, [area], {
      allowMissingRoot: true,
      maxDepth: SOMA_CASE_LIST_MAX_DEPTH,
      maxEntries: SOMA_CASE_LIST_MAX_ENTRIES,
      onSymlink: 'skip'
    })
    return {
      files: result.files.map((file) => toFileEntry(area, file)),
      skipped: result.skipped
    }
  }

  async listResults(projectId: string): Promise<SomaCaseInspectionResult<SomaCaseDirectoryListing>> {
    try {
      return { ok: true, value: await this.listArea(projectId, 'results') }
    } catch (error) {
      return { ok: false, issues: [issueFromError(error, 'results')] }
    }
  }

  async listEvidence(projectId: string): Promise<SomaCaseInspectionResult<SomaCaseDirectoryListing>> {
    try {
      return { ok: true, value: await this.listArea(projectId, 'evidence') }
    } catch (error) {
      return { ok: false, issues: [issueFromError(error, 'evidence')] }
    }
  }

  private async readAreaFile(
    projectId: string,
    area: SomaCaseArtifactArea,
    relativePath: string
  ): Promise<SomaCaseReadTextValue> {
    const root = await this.ensureProject(projectId)
    const segments = parseSomaCaseRelativePath(relativePath)
    const projectSegments = [area, ...segments]
    const projectPath = projectSegments.join('/')
    const content = await readSomaCaseTextFileWithinRoot(root, projectSegments, {
      allowedExtensions: SOMA_CASE_TEXT_EXTENSIONS,
      maxBytes: SOMA_CASE_DOCUMENT_MAX_BYTES,
      missingCode: 'file-not-found'
    })
    return {
      area,
      bytes: Buffer.byteLength(content, 'utf8'),
      content,
      kind: 'text',
      mediaType: mediaTypeForSomaCaseFile(projectPath),
      path: segments.join('/'),
      projectPath,
      sha256: sha256Text(content)
    }
  }

  private async readAreaImage(
    projectId: string,
    area: SomaCaseArtifactArea,
    relativePath: string
  ): Promise<SomaCaseReadImageValue> {
    const root = await this.ensureProject(projectId)
    const segments = parseSomaCaseRelativePath(relativePath)
    const projectSegments = [area, ...segments]
    const projectPath = projectSegments.join('/')
    const buffer = await readSomaCaseFileBytesWithinRoot(root, projectSegments, {
      allowedExtensions: RASTER_IMAGE_EXTENSIONS,
      maxBytes: SOMA_CASE_IMAGE_PREVIEW_MAX_BYTES,
      missingCode: 'file-not-found'
    })
    const mediaType = rasterImageMediaType(projectPath, buffer)
    return {
      area,
      bytes: buffer.length,
      dataUrl: `data:${mediaType};base64,${buffer.toString('base64')}`,
      kind: 'image',
      mediaType,
      path: segments.join('/'),
      projectPath,
      sha256: hashSomaCaseBuffer(buffer)
    }
  }

  async readResult(
    projectId: string,
    relativePath: string
  ): Promise<SomaCaseInspectionResult<SomaCaseReadTextValue>> {
    try {
      return { ok: true, value: await this.readAreaFile(projectId, 'results', relativePath) }
    } catch (error) {
      return { ok: false, issues: [issueFromError(error, `results/${relativePath}`)] }
    }
  }

  async readEvidence(
    projectId: string,
    relativePath: string
  ): Promise<SomaCaseInspectionResult<SomaCaseReadTextValue>> {
    try {
      return { ok: true, value: await this.readAreaFile(projectId, 'evidence', relativePath) }
    } catch (error) {
      return { ok: false, issues: [issueFromError(error, `evidence/${relativePath}`)] }
    }
  }

  async listArtifacts(
    projectId: string
  ): Promise<SomaCaseInspectionResult<SomaCaseDirectoryListing>> {
    try {
      const files: SomaCaseFileEntry[] = []
      const skipped: SomaCaseSkippedEntry[] = []
      for (const area of ARTIFACT_AREAS) {
        const listing = await this.listArea(projectId, area)
        files.push(...listing.files)
        skipped.push(...listing.skipped)
      }
      return {
        ok: true,
        value: {
          files: files.sort((left, right) => left.projectPath.localeCompare(right.projectPath)),
          skipped
        }
      }
    } catch (error) {
      return { ok: false, issues: [issueFromError(error, '(artifacts)')] }
    }
  }

  async readArtifact(
    projectId: string,
    projectRelativePath: string
  ): Promise<SomaCaseInspectionResult<SomaCaseReadArtifactValue>> {
    try {
      const segments = parseSomaCaseRelativePath(projectRelativePath)
      const area = segments[0]
      if (!area || !ARTIFACT_AREAS.includes(area as SomaCaseArtifactArea)) {
        throw new SomaCaseFileAccessError(
          'unsupported-file-type',
          projectRelativePath,
          `Artifacts must live under ${ARTIFACT_AREAS.join(', ')}.`
        )
      }
      const relativePath = segments.slice(1).join('/')
      const extension = extname(projectRelativePath).toLowerCase()
      if (RASTER_IMAGE_EXTENSIONS.includes(extension)) {
        return {
          ok: true,
          value: await this.readAreaImage(
            projectId,
            area as SomaCaseArtifactArea,
            relativePath
          )
        }
      }
      if (TEXT_EXTENSION_SET.has(extension)) {
        return {
          ok: true,
          value: await this.readAreaFile(
            projectId,
            area as SomaCaseArtifactArea,
            relativePath
          )
        }
      }
      throw new SomaCaseFileAccessError(
        'unsupported-file-type',
        projectRelativePath,
        'This artifact type needs to be opened in a system application.'
      )
    } catch (error) {
      return { ok: false, issues: [issueFromError(error, projectRelativePath)] }
    }
  }

  async resolveArtifactForSystemOpen(
    projectId: string,
    projectRelativePath: string
  ): Promise<SomaCaseSystemOpenTarget> {
    const segments = parseSomaCaseRelativePath(projectRelativePath)
    const area = segments[0]
    if (!area || !ARTIFACT_AREAS.includes(area as SomaCaseArtifactArea)) {
      throw new SomaCaseFileAccessError(
        'unsupported-file-type',
        projectRelativePath,
        `Artifacts must live under ${ARTIFACT_AREAS.join(', ')}.`
      )
    }
    const root = await this.ensureProject(projectId)
    const projectSegments = [area, ...segments.slice(1)]
    const projectPath = projectSegments.join('/')
    const extension = extname(projectPath).toLowerCase()
    if (!SYSTEM_OPEN_EXTENSIONS.includes(extension)) {
      throw new SomaCaseFileAccessError(
        'unsupported-file-type',
        projectPath,
        'This artifact type is not approved for opening in a system application.'
      )
    }
    const buffer = await readSomaCaseFileBytesWithinRoot(root, projectSegments, {
      allowedExtensions: SYSTEM_OPEN_EXTENSIONS,
      maxBytes: SOMA_CASE_SYSTEM_OPEN_MAX_BYTES,
      missingCode: 'file-not-found'
    })
    if (extension === '.pdf') assertPdfContent(projectPath, buffer)
    if (RASTER_IMAGE_EXTENSIONS.includes(extension)) {
      rasterImageMediaType(projectPath, buffer)
    }
    return {
      absolutePath: resolve(root, ...projectSegments),
      bytes: buffer.length,
      mediaType: mediaTypeForSomaCaseFile(projectPath),
      projectPath
    }
  }
}
