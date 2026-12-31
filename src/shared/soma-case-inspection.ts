import { z } from 'zod'

import { somaCaseRunSnapshotSchema } from './soma-cases'

export const somaCaseInspectionIssueCodeSchema = z.enum([
  'binary-file',
  'export-file-too-large',
  'export-too-many-files',
  'export-too-large',
  'file-not-found',
  'file-too-large',
  'internal-error',
  'invalid-case-package',
  'invalid-data-manifest',
  'invalid-export-id',
  'invalid-project-id',
  'invalid-relative-path',
  'invalid-run-id',
  'invalid-step-id',
  'invalid-stream',
  'invalid-target',
  'log-not-found',
  'missing-fetch-script',
  'not-a-case-project',
  'not-a-directory',
  'not-a-file',
  'path-escape',
  'project-invalid',
  'project-not-found',
  'rollback-failed',
  'run-invalid',
  'run-not-found',
  'source-run-invalid',
  'symlink-rejected',
  'target-conflict',
  'target-inside-project',
  'too-many-entries',
  'unsupported-file-type'
])

export const somaCaseInspectionIssueSchema = z
  .object({
    code: somaCaseInspectionIssueCodeSchema,
    message: z.string().trim().min(1).max(4_000),
    path: z.string().trim().min(1).max(1_024)
  })
  .strict()

export type SomaCaseInspectionIssue = z.infer<typeof somaCaseInspectionIssueSchema>

export const somaCaseArtifactAreaSchema = z.enum(['results', 'evidence', 'research', 'exports'])
export type SomaCaseArtifactArea = z.infer<typeof somaCaseArtifactAreaSchema>

export const somaCaseFileEntrySchema = z
  .object({
    area: somaCaseArtifactAreaSchema,
    bytes: z.number().int().nonnegative(),
    mediaType: z.string().trim().min(1).max(200),
    modifiedAt: z.string().datetime(),
    path: z.string().trim().min(1).max(1_024),
    projectPath: z.string().trim().min(1).max(1_024),
    textReadable: z.boolean()
  })
  .strict()

export type SomaCaseFileEntry = z.infer<typeof somaCaseFileEntrySchema>

export const somaCaseSkippedEntrySchema = z
  .object({
    path: z.string().trim().min(1).max(1_024),
    reason: z.enum(['directory-depth-limit', 'hidden', 'special-file', 'symlink'])
  })
  .strict()

export type SomaCaseSkippedEntry = z.infer<typeof somaCaseSkippedEntrySchema>

export const somaCaseDirectoryListingSchema = z
  .object({
    files: z.array(somaCaseFileEntrySchema).max(2_000),
    skipped: z.array(somaCaseSkippedEntrySchema).max(2_000)
  })
  .strict()

export type SomaCaseDirectoryListing = z.infer<typeof somaCaseDirectoryListingSchema>

export const somaCaseReadTextValueSchema = z
  .object({
    area: somaCaseArtifactAreaSchema,
    bytes: z.number().int().nonnegative(),
    content: z.string(),
    kind: z.literal('text'),
    mediaType: z.string().trim().min(1).max(200),
    path: z.string().trim().min(1).max(1_024),
    projectPath: z.string().trim().min(1).max(1_024),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u)
  })
  .strict()

export type SomaCaseReadTextValue = z.infer<typeof somaCaseReadTextValueSchema>

export const somaCaseReadImageValueSchema = z
  .object({
    area: somaCaseArtifactAreaSchema,
    bytes: z.number().int().nonnegative(),
    dataUrl: z.string().regex(/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/u),
    kind: z.literal('image'),
    mediaType: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp']),
    path: z.string().trim().min(1).max(1_024),
    projectPath: z.string().trim().min(1).max(1_024),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u)
  })
  .strict()

export type SomaCaseReadImageValue = z.infer<typeof somaCaseReadImageValueSchema>

export const somaCaseReadArtifactValueSchema = z.discriminatedUnion('kind', [
  somaCaseReadTextValueSchema,
  somaCaseReadImageValueSchema
])

export type SomaCaseReadArtifactValue = z.infer<typeof somaCaseReadArtifactValueSchema>

export const somaCaseLogStreamSchema = z.enum(['stdout', 'stderr'])
export type SomaCaseLogStream = z.infer<typeof somaCaseLogStreamSchema>

export const somaCaseLogValueSchema = z
  .object({
    bytes: z.number().int().nonnegative(),
    content: z.string(),
    path: z.string().trim().min(1).max(1_024),
    runId: z.string().uuid(),
    stepId: z.string().trim().min(1).max(64),
    stream: somaCaseLogStreamSchema
  })
  .strict()

export type SomaCaseLogValue = z.infer<typeof somaCaseLogValueSchema>

export const somaCaseResourceIssueSchema = z
  .object({
    kind: z.enum(['skill', 'connector', 'specialist', 'native', 'notebook', 'lock']),
    id: z.string().trim().min(1).max(128),
    reason: z.enum(['lock-missing', 'missing', 'version-mismatch', 'schema-mismatch']),
    lockedVersion: z.string().trim().min(1).max(128).optional(),
    availableVersion: z.string().trim().min(1).max(128).optional(),
    message: z.string().trim().min(1).max(2_000)
  })
  .strict()

export type SomaCaseResourceIssue = z.infer<typeof somaCaseResourceIssueSchema>

export const somaCaseResourceCheckSchema = z
  .object({
    status: z.enum(['ready', 'action-required']),
    checked: z.number().int().nonnegative(),
    issues: z.array(somaCaseResourceIssueSchema).max(4_096)
  })
  .strict()

export type SomaCaseResourceCheck = z.infer<typeof somaCaseResourceCheckSchema>

export const somaCaseWorkbenchSchema = z
  .object({
    artifacts: somaCaseDirectoryListingSchema,
    invalidRuns: z.array(somaCaseInspectionIssueSchema).max(2_000),
    resourceCheck: somaCaseResourceCheckSchema.optional(),
    runs: z.array(somaCaseRunSnapshotSchema).max(2_000)
  })
  .strict()

export type SomaCaseWorkbench = z.infer<typeof somaCaseWorkbenchSchema>

export const somaCaseReadArtifactRequestSchema = z
  .object({
    projectId: z.string().trim().min(1).max(128),
    projectPath: z.string().trim().min(1).max(1_024)
  })
  .strict()

export type SomaCaseReadArtifactRequest = z.infer<typeof somaCaseReadArtifactRequestSchema>

export const somaCaseOpenArtifactRequestSchema = somaCaseReadArtifactRequestSchema
export type SomaCaseOpenArtifactRequest = SomaCaseReadArtifactRequest

export const somaCaseReadLogRequestSchema = z
  .object({
    projectId: z.string().trim().min(1).max(128),
    runId: z.string().uuid(),
    stepId: z.string().trim().min(1).max(64),
    stream: somaCaseLogStreamSchema
  })
  .strict()

export type SomaCaseReadLogRequest = z.infer<typeof somaCaseReadLogRequestSchema>

export const somaCaseExportRequestSchema = z
  .object({
    projectId: z.string().trim().min(1).max(128),
    targetDirectory: z.string().trim().min(1).max(4_096),
    runId: z.string().uuid().optional()
  })
  .strict()

export type SomaCaseExportRequest = z.infer<typeof somaCaseExportRequestSchema>

export const somaCaseExportSummarySchema = z
  .object({
    exportDirectory: z.string().trim().min(1).max(4_096),
    exportDirectoryName: z.string().trim().min(1).max(512),
    fileCount: z.number().int().nonnegative(),
    manifestPath: z.string().trim().min(1).max(4_096)
  })
  .strict()

export type SomaCaseExportSummary = z.infer<typeof somaCaseExportSummarySchema>

export const somaCaseReadArtifactResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), value: somaCaseReadArtifactValueSchema }).strict(),
  z.object({ ok: z.literal(false), issues: z.array(somaCaseInspectionIssueSchema).min(1) }).strict()
])

export type SomaCaseReadArtifactResult = z.infer<typeof somaCaseReadArtifactResultSchema>

export const somaCaseReadLogResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), value: somaCaseLogValueSchema }).strict(),
  z.object({ ok: z.literal(false), issues: z.array(somaCaseInspectionIssueSchema).min(1) }).strict()
])

export type SomaCaseReadLogResult = z.infer<typeof somaCaseReadLogResultSchema>

export const somaCaseExportResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), value: somaCaseExportSummarySchema }).strict(),
  z.object({ ok: z.literal(false), issues: z.array(somaCaseInspectionIssueSchema).min(1) }).strict()
])

export type SomaCaseExportResult = z.infer<typeof somaCaseExportResultSchema>
