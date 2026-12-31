import { z } from 'zod'

import { SOMA_CASE_ID_PATTERN, SOMA_CASE_VERSION_PATTERN } from './soma-case-identifiers'
import {
  somaCaseVariableSchema,
  somaCaseVariableValueSchema,
  somaCaseVariableValuesSchema
} from './soma-case-variables'
import { somaCommerceCaseProductSchema } from './soma-commerce'

export const SOMA_CASE_STORE_CATALOG_VERSION = 1 as const
export const SOMA_CASE_PACKAGE_PROGRESS_CHANNEL = 'soma-cases:package-progress' as const

const caseIdSchema = z.string().trim().min(3).max(80).regex(SOMA_CASE_ID_PATTERN)
const caseVersionSchema = z.string().trim().min(5).max(128).regex(SOMA_CASE_VERSION_PATTERN)

export const somaCaseVerificationSchema = z
  .object({
    status: z.literal('passed'),
    verifiedAt: z.string().datetime(),
    evidencePath: z.string().trim().min(1).max(512)
  })
  .strict()

export const somaCaseWorkflowStepSummarySchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    needs: z.array(z.string().trim().min(1).max(64)).max(100),
    usesVariables: z.array(z.string().trim().min(1).max(64)).max(64),
    requiresApproval: z.boolean().optional()
  })
  .strict()

const somaCaseDataAuthoritySchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(200),
    provider: z.string().trim().min(1).max(160),
    accession: z.string().trim().min(1).max(200).optional(),
    version: z.string().trim().min(1).max(200),
    access: z.literal('public'),
    fileCount: z.number().int().nonnegative().max(1000),
    totalBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
  })
  .strict()

const somaCaseWorkflowDetailSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    run: z.string().trim().min(1).max(512),
    outputs: z.array(z.string().trim().min(1).max(512)).max(100),
    successCriteria: z.array(z.string().trim().min(1).max(1000)).max(20)
  })
  .strict()

const somaCaseDeliverableSchema = z
  .object({
    label: z.string().trim().min(1).max(120),
    path: z.string().trim().min(1).max(512),
    bytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    kind: z.enum(['research', 'data', 'workflow', 'result', 'evidence', 'export'])
  })
  .strict()

// A local case entry can expose the research assets that already exist in its package. Remote
// store summaries omit this field until the verified package is installed locally.
export const somaCaseResearchDetailSchema = z
  .object({
    question: z.string().trim().min(1).max(4_000),
    dataSources: z.array(somaCaseDataAuthoritySchema).max(100).default([]),
    protocol: z.string().max(80_000).optional(),
    resultSummary: z.string().max(80_000).optional(),
    limitations: z.string().max(40_000).optional(),
    workflow: z.array(somaCaseWorkflowDetailSchema).max(200).default([]),
    deliverables: z.array(somaCaseDeliverableSchema).max(64).default([]),
    exports: z
      .array(z.enum(['soma', 'codex', 'generic']))
      .max(3)
      .default([])
  })
  .strict()

export type SomaCaseResearchDetail = z.infer<typeof somaCaseResearchDetailSchema>

// Public, package-free detail used before a case is claimed. It is limited to the same public
// narrative the website may show: question, public sources, step outline, result preview and
// boundaries. Runnable scripts, local paths and downloaded payloads never belong here.
const somaCasePublicDataSourceSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(200),
    provider: z.string().trim().min(1).max(160),
    accession: z.string().trim().min(1).max(200).optional(),
    version: z.string().trim().min(1).max(200).optional(),
    access: z.literal('public'),
    fileCount: z.number().int().nonnegative().max(1000),
    totalBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
  })
  .strict()

export const somaCasePublicStepSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    title: z.string().trim().min(1).max(200),
    detail: z.string().trim().min(1).max(2000).optional(),
    minutes: z.number().int().min(0).max(10_080).optional()
  })
  .strict()

export const somaCasePublicPreviewSchema = z
  .object({
    question: z.string().trim().min(1).max(4_000),
    dataSources: z.array(somaCasePublicDataSourceSchema).max(100).default([]),
    steps: z.array(somaCasePublicStepSchema).max(200).default([]),
    resultSummary: z.string().max(80_000).optional(),
    limitations: z.array(z.string().trim().min(1).max(4_000)).max(40).default([]),
    figureLabel: z.string().trim().min(1).max(200).optional(),
    verification: z
      .object({
        verifiedAt: z.string().datetime(),
        mode: z.string().trim().min(1).max(40),
        runId: z.string().trim().min(1).max(128).optional()
      })
      .strict()
      .optional(),
    counts: z
      .object({
        steps: z.number().int().nonnegative().max(10_000),
        datasets: z.number().int().nonnegative().max(10_000),
        files: z.number().int().nonnegative().max(1_000_000),
        bytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        outputs: z.number().int().nonnegative().max(1_000_000).optional()
      })
      .strict()
      .optional()
  })
  .strict()

export type SomaCasePublicPreview = z.infer<typeof somaCasePublicPreviewSchema>

export const somaCaseCommerceStateSchema = z
  .object({
    status: z.enum([
      'available',
      'version-mismatch',
      'service-unavailable',
      'remote-only',
      'withdrawn'
    ]),
    product: somaCommerceCaseProductSchema.optional(),
    withdrawalReason: z.enum(['suspended', 'archived', 'inactive', 'unpublished']).optional()
  })
  .strict()

export type SomaCaseCommerceState = z.infer<typeof somaCaseCommerceStateSchema>

export const somaCaseCatalogEntrySchema = z
  .object({
    id: caseIdSchema,
    version: caseVersionSchema,
    title: z.string().trim().min(1).max(160),
    summary: z.string().trim().min(1).max(800),
    domain: z.string().trim().min(1).max(120),
    domainTags: z.array(z.string().trim().min(1).max(120)).max(20),
    difficulty: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
    estimatedMinutes: z.number().int().min(1).max(10_080).optional(),
    pricingEligibility: z.enum(['free', 'paid-eligible', 'not-for-sale']),
    requiredSkillIds: z.array(z.string()).max(100),
    requiredConnectorIds: z.array(z.string()).max(100),
    variables: z.array(somaCaseVariableSchema).max(64).default([]),
    workflowSteps: z.array(somaCaseWorkflowStepSummarySchema).max(200).default([]),
    research: somaCaseResearchDetailSchema.optional(),
    publicPreview: somaCasePublicPreviewSchema.optional(),
    detailStatus: z.enum(['complete', 'store-summary']).optional(),
    verification: somaCaseVerificationSchema.optional(),
    commerce: somaCaseCommerceStateSchema.optional(),
    importedProjectId: z.string().trim().min(1).max(128).optional(),
    // The Project id above always belongs to this exact installedVersion. Keep it separate from
    // the advertised version so an older local Project can offer an explicit, non-destructive
    // update without being mistaken for a Project that is already on the store version.
    installedVersion: caseVersionSchema.optional()
  })
  .strict()

export type SomaCaseCatalogEntry = z.infer<typeof somaCaseCatalogEntrySchema>

export const somaCasePackageProgressSchema = z
  .object({
    caseId: caseIdSchema,
    version: caseVersionSchema,
    phase: z.enum(['checking', 'downloading', 'verifying', 'importing', 'complete']),
    downloadedBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
    totalBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
    message: z.string().trim().min(1).max(1_000).optional()
  })
  .strict()

export type SomaCasePackageProgress = z.infer<typeof somaCasePackageProgressSchema>

export const somaCaseRequiresCommerceEntitlement = (
  entry: Pick<SomaCaseCatalogEntry, 'pricingEligibility' | 'commerce'>
): boolean =>
  entry.commerce?.product
    ? entry.commerce.product.accessType === 'paid'
    : entry.pricingEligibility === 'paid-eligible'

export const somaCaseCatalogSchema = z.array(somaCaseCatalogEntrySchema)

export const somaCaseImportRequestSchema = z
  .object({
    caseId: caseIdSchema,
    version: caseVersionSchema,
    projectName: z.string().trim().min(1).max(120).optional()
  })
  .strict()

export type SomaCaseImportRequest = z.infer<typeof somaCaseImportRequestSchema>

export const somaCaseImportResultSchema = z
  .object({
    projectId: z.string().trim().min(1).max(128),
    caseId: caseIdSchema,
    version: caseVersionSchema,
    title: z.string().trim().min(1).max(160),
    created: z.boolean()
  })
  .strict()

export type SomaCaseImportResult = z.infer<typeof somaCaseImportResultSchema>

export const somaCaseRunRequestSchema = z
  .object({
    projectId: z.string().trim().min(1).max(128),
    mode: z.enum(['full', 'incremental']).default('full'),
    variables: somaCaseVariableValuesSchema.optional(),
    approvedStepIds: z.array(z.string().trim().min(1).max(64)).max(200).optional()
  })
  .strict()

export type SomaCaseRunRequest = z.infer<typeof somaCaseRunRequestSchema>

export const somaCaseCancelRunRequestSchema = z
  .object({
    projectId: z.string().trim().min(1).max(128),
    runId: z.string().uuid().optional()
  })
  .strict()

export type SomaCaseCancelRunRequest = z.infer<typeof somaCaseCancelRunRequestSchema>

export const somaCaseCancelRunResultSchema = z
  .object({
    cancelled: z.boolean(),
    runId: z.string().uuid().optional()
  })
  .strict()

export type SomaCaseCancelRunResult = z.infer<typeof somaCaseCancelRunResultSchema>

export const somaCaseRunStepSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    status: z.enum(['pending', 'running', 'passed', 'failed', 'cancelled', 'skipped']),
    outputs: z.array(z.string().trim().min(1).max(512)).max(100),
    startedAt: z.string().datetime().optional(),
    completedAt: z.string().datetime().optional(),
    exitCode: z.number().int().optional(),
    validation: z.enum(['pending', 'passed', 'failed', 'not-run']),
    approvedAt: z.string().datetime().optional(),
    message: z.string().trim().min(1).max(4_000).optional(),
    reusedFromRunId: z.string().uuid().optional(),
    outputDigests: z
      .array(
        z
          .object({
            path: z.string().trim().min(1).max(512),
            bytes: z.number().int().nonnegative(),
            sha256: z.string().regex(/^[a-f0-9]{64}$/u)
          })
          .strict()
      )
      .max(100)
      .optional()
  })
  .strict()

export const somaCaseRunSnapshotSchema = z
  .object({
    runId: z.string().uuid(),
    projectId: z.string().trim().min(1).max(128),
    caseId: caseIdSchema,
    version: caseVersionSchema,
    status: z.enum(['running', 'passed', 'failed', 'cancelled']),
    startedAt: z.string().datetime(),
    completedAt: z.string().datetime().optional(),
    steps: z.array(somaCaseRunStepSchema).min(1).max(200),
    message: z.string().trim().min(1).max(4_000).optional(),
    variables: z.record(z.string(), somaCaseVariableValueSchema).optional(),
    changedVariables: z.array(z.string()).max(64).optional(),
    baseRunId: z.string().uuid().optional()
  })
  .strict()

export type SomaCaseRunStep = z.infer<typeof somaCaseRunStepSchema>
export type SomaCaseRunSnapshot = z.infer<typeof somaCaseRunSnapshotSchema>

export const somaCaseLatestRunSchema = somaCaseRunSnapshotSchema.nullable()

export const somaCaseProjectReceiptSchema = z
  .object({
    schemaVersion: z.literal(1),
    caseId: caseIdSchema,
    version: caseVersionSchema,
    title: z.string().trim().min(1).max(160),
    importedAt: z.string().datetime(),
    entitlementAccountId: z.string().uuid().optional()
  })
  .strict()

export type SomaCaseProjectReceipt = z.infer<typeof somaCaseProjectReceiptSchema>

export type SomaCaseProjectReceiptInspection =
  | Readonly<{ status: 'missing' }>
  | Readonly<{ status: 'valid'; receipt: SomaCaseProjectReceipt }>
  | Readonly<{ status: 'invalid' }>

export const SOMA_CASE_PROJECT_RECEIPT_PATH = '.soma-case/import.json'
export const SOMA_CASE_RUNS_DIR = '.soma-case/runs'
