import { JSON_SCHEMA, load, YAMLException } from 'js-yaml'
import { z } from 'zod'

import { SOMA_CASE_ID_PATTERN, SOMA_CASE_VERSION_PATTERN } from './soma-case-identifiers'
import { somaCaseVariableSchema } from './soma-case-variables'

export const SOMA_CASE_PACKAGE_SCHEMA_VERSION = 1 as const
export const SOMA_CASE_DATA_MANIFEST_SCHEMA_VERSION = 1 as const
export const SOMA_CASE_MAX_SOURCE_BYTES = 1_000_000

export type SomaCasePackageIssueCode =
  'invalid-yaml' | 'invalid-case-package' | 'invalid-data-manifest'

export type SomaCasePackageIssue = Readonly<{
  code: SomaCasePackageIssueCode
  path: string
  message: string
}>

export type SomaCasePackageParseResult =
  | Readonly<{ ok: true; value: SomaCasePackage }>
  | Readonly<{ ok: false; issues: readonly SomaCasePackageIssue[] }>

export type SomaCaseDataManifestParseResult =
  | Readonly<{ ok: true; value: SomaCaseDataManifest }>
  | Readonly<{ ok: false; issues: readonly SomaCasePackageIssue[] }>

type UnknownRecord = Record<string, unknown>

class SomaCaseNormalizationError extends Error {
  constructor(
    readonly path: string,
    message: string
  ) {
    super(message)
    this.name = 'SomaCaseNormalizationError'
  }
}

const isRecord = (value: unknown): value is UnknownRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const cloneRecord = (value: UnknownRecord): UnknownRecord => ({ ...value })

const renameAlias = (
  record: UnknownRecord,
  alias: string,
  canonical: string,
  path: string
): void => {
  if (!(alias in record)) return
  if (canonical in record) {
    throw new SomaCaseNormalizationError(
      path,
      `Use either "${canonical}" or its legacy alias "${alias}", not both.`
    )
  }
  record[canonical] = record[alias]
  delete record[alias]
}

const normalizeRecordField = (
  root: UnknownRecord,
  field: string,
  normalizer: (value: unknown) => unknown
): void => {
  if (field in root) root[field] = normalizer(root[field])
}

const isSafeRelativePath = (value: string): boolean => {
  if (value.length === 0 || value.includes('\\') || value.includes('\0')) return false
  if (value.startsWith('/') || value.startsWith('~') || /^[A-Za-z]:/u.test(value)) return false
  const segments = value.split('/')
  return segments.every(
    (segment) =>
      segment.length > 0 && segment !== '.' && segment !== '..' && !/[<>:"|?*]/u.test(segment)
  )
}

const relativePathSchema = z.string().trim().min(1).max(512).refine(isSafeRelativePath, {
  message: 'Must be a relative POSIX path without traversal or absolute-path segments.'
})

const caseIdSchema = z.string().trim().min(3).max(80).regex(SOMA_CASE_ID_PATTERN, {
  message: 'Must be a lowercase slug such as geo-example-001.'
})

const resourceIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9._-]*$/u, {
    message:
      'Must be a lowercase resource id containing letters, digits, dots, underscores or hyphens.'
  })

const stepIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u, {
    message:
      'Must start with a lowercase letter and contain only lowercase letters, digits and hyphens.'
  })

const semanticVersionSchema = z.string().trim().max(128).regex(SOMA_CASE_VERSION_PATTERN, {
  message: 'Must be a semantic version such as 1.0.0.'
})

const shortTextSchema = (maximum: number): z.ZodString => z.string().trim().min(1).max(maximum)

const domainSchema = shortTextSchema(120)

const resourceRequirementSchema = z
  .object({
    id: resourceIdSchema,
    required: z.boolean().default(true),
    purpose: shortTextSchema(500).optional()
  })
  .strict()

const requiredResourcesSchema = z
  .object({
    skills: z.array(resourceRequirementSchema).max(100).default([]),
    connectors: z.array(resourceRequirementSchema).max(100).default([]),
    models: z
      .object({
        requiredCapabilities: z.array(stepIdSchema).min(1).max(30),
        recommended: shortTextSchema(120).optional()
      })
      .strict(),
    permissions: z
      .object({
        default: z.enum(['ask', 'auto', 'full'])
      })
      .strict()
  })
  .strict()

const dataManifestReferenceSchema = z
  .object({
    manifestPath: relativePathSchema.default('data/manifest.yaml'),
    downloadRequired: z.boolean().default(true),
    totalDownloadBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    access: z
      .literal('public', {
        message: 'Launch case packages may only declare public data access.'
      })
      .default('public'),
    rawDataBundled: z
      .literal(false, {
        message: 'Raw data must not be bundled in a Soma case package.'
      })
      .default(false)
  })
  .strict()

const workflowStepSchema = z
  .object({
    id: stepIdSchema,
    run: relativePathSchema,
    needs: z.array(stepIdSchema).max(100).default([]),
    outputs: z.array(relativePathSchema).min(1).max(100),
    successCriteria: z.array(shortTextSchema(500)).min(1).max(50),
    recovery: shortTextSchema(1_000).optional(),
    requiresApproval: z.boolean().default(false),
    skippable: z.boolean().default(false),
    estimatedMinutes: z.number().int().min(1).max(10_080),
    cache: relativePathSchema.optional(),
    usesVariables: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(64)
          .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u)
      )
      .max(64)
      .default([])
  })
  .strict()

const workflowSchema = z
  .object({
    entry: relativePathSchema.default('workflow/steps.yaml'),
    validation: relativePathSchema.default('workflow/validation.yaml'),
    steps: z.array(workflowStepSchema).min(1).max(200)
  })
  .strict()

const validationCheckKindSchema = z.enum([
  'file-exists',
  'sha256-matches',
  'row-count',
  'column-count',
  'required-value',
  'numeric-range',
  'file-openable',
  'report-matches-results',
  'reproducible-within-tolerance'
])

const validationCheckSchema = z
  .object({
    id: stepIdSchema,
    kind: validationCheckKindSchema,
    target: shortTextSchema(512),
    description: shortTextSchema(1_000).optional()
  })
  .strict()

const validationSchema = z
  .object({
    path: relativePathSchema.default('workflow/validation.yaml'),
    checks: z.array(validationCheckSchema).min(1).max(200)
  })
  .strict()

const exportsSchema = z
  .object({
    soma: z.literal(true, {
      message: 'Every Soma case package must support Soma export.'
    }),
    codex: z.boolean(),
    generic: z.boolean()
  })
  .strict()

const compatibilitySchema = z
  .object({
    somaMinVersion: semanticVersionSchema,
    operatingSystems: z
      .array(z.enum(['windows', 'macos', 'linux']))
      .min(1)
      .max(3),
    runtimes: z
      .array(z.enum(['python', 'r', 'node', 'other']))
      .min(1)
      .max(8)
  })
  .strict()

const duplicateIndexes = (values: readonly string[]): number[] => {
  const seen = new Set<string>()
  const duplicates: number[] = []
  values.forEach((value, index) => {
    if (seen.has(value)) duplicates.push(index)
    else seen.add(value)
  })
  return duplicates
}

const validateResourceReferences = (
  resources: readonly { id: string }[],
  path: string,
  label: string,
  context: z.RefinementCtx
): void => {
  for (const index of duplicateIndexes(resources.map(({ id }) => id))) {
    context.addIssue({
      code: 'custom',
      path: [path, index, 'id'],
      message: `Duplicate ${label} resource reference "${resources[index]?.id ?? ''}".`
    })
  }
}

const validateWorkflow = (
  workflow: z.infer<typeof workflowSchema>,
  variables: readonly z.infer<typeof somaCaseVariableSchema>[],
  context: z.RefinementCtx
): void => {
  const steps = workflow.steps
  const variableIds = new Set(variables.map(({ id }) => id))
  const indexesById = new Map<string, number>()
  const duplicateSteps = duplicateIndexes(steps.map(({ id }) => id))

  steps.forEach((step, index) => {
    if (!indexesById.has(step.id)) indexesById.set(step.id, index)
  })

  for (const index of duplicateSteps) {
    context.addIssue({
      code: 'custom',
      path: ['workflow', 'steps', index, 'id'],
      message: `Duplicate workflow step id "${steps[index]?.id ?? ''}".`
    })
  }

  steps.forEach((step, index) => {
    for (const dependencyIndex of duplicateIndexes(step.needs)) {
      context.addIssue({
        code: 'custom',
        path: ['workflow', 'steps', index, 'needs', dependencyIndex],
        message: `Duplicate dependency "${step.needs[dependencyIndex] ?? ''}" on step "${step.id}".`
      })
    }
    for (const outputIndex of duplicateIndexes(step.outputs)) {
      context.addIssue({
        code: 'custom',
        path: ['workflow', 'steps', index, 'outputs', outputIndex],
        message: `Duplicate output path "${step.outputs[outputIndex] ?? ''}" on step "${step.id}".`
      })
    }
    for (const variableIndex of duplicateIndexes(step.usesVariables)) {
      context.addIssue({
        code: 'custom',
        path: ['workflow', 'steps', index, 'usesVariables', variableIndex],
        message: `Duplicate variable reference "${step.usesVariables[variableIndex] ?? ''}" on step "${step.id}".`
      })
    }
    step.usesVariables.forEach((variableId, variableIndex) => {
      if (!variableIds.has(variableId)) {
        context.addIssue({
          code: 'custom',
          path: ['workflow', 'steps', index, 'usesVariables', variableIndex],
          message: `Unknown case variable "${variableId}" on step "${step.id}".`
        })
      }
    })
    step.needs.forEach((dependency, dependencyIndex) => {
      if (dependency === step.id) {
        context.addIssue({
          code: 'custom',
          path: ['workflow', 'steps', index, 'needs', dependencyIndex],
          message: `Step "${step.id}" cannot depend on itself.`
        })
      } else if (!indexesById.has(dependency)) {
        context.addIssue({
          code: 'custom',
          path: ['workflow', 'steps', index, 'needs', dependencyIndex],
          message: `Unknown workflow dependency "${dependency}" on step "${step.id}".`
        })
      }
    })
  })

  const state = new Map<string, 'visiting' | 'visited'>()
  const stack: string[] = []
  const reportedCycles = new Set<string>()

  const visit = (id: string): void => {
    const currentState = state.get(id)
    if (currentState === 'visited') return
    if (currentState === 'visiting') {
      const cycleStart = stack.indexOf(id)
      const cycle = [...stack.slice(cycleStart), id]
      const cycleKey = [...new Set(cycle)].sort().join('|')
      if (!reportedCycles.has(cycleKey)) {
        reportedCycles.add(cycleKey)
        context.addIssue({
          code: 'custom',
          path: ['workflow', 'steps'],
          message: `Workflow dependency cycle detected: ${cycle.join(' -> ')}.`
        })
      }
      return
    }

    state.set(id, 'visiting')
    stack.push(id)
    const step = steps[indexesById.get(id) ?? -1]
    for (const dependency of step?.needs ?? []) {
      if (indexesById.has(dependency)) visit(dependency)
    }
    stack.pop()
    state.set(id, 'visited')
  }

  for (const step of steps) visit(step.id)
}

export const somaCasePackageSchema = z
  .object({
    schemaVersion: z.literal(SOMA_CASE_PACKAGE_SCHEMA_VERSION),
    id: caseIdSchema,
    version: semanticVersionSchema,
    title: shortTextSchema(160),
    summary: shortTextSchema(800),
    domain: domainSchema,
    domainTags: z.array(domainSchema).max(20).default([]),
    researchQuestion: z.string().trim().min(10).max(4_000),
    difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
    estimatedMinutes: z.number().int().min(1).max(10_080),
    pricingEligibility: z.enum(['free', 'paid-eligible', 'not-for-sale']),
    variables: z.array(somaCaseVariableSchema).max(64).default([]),
    requiredResources: requiredResourcesSchema,
    dataManifest: dataManifestReferenceSchema,
    workflow: workflowSchema,
    validation: validationSchema,
    exports: exportsSchema,
    compatibility: compatibilitySchema
  })
  .strict()
  .superRefine((value, context) => {
    for (const index of duplicateIndexes(value.variables.map(({ id }) => id))) {
      context.addIssue({
        code: 'custom',
        path: ['variables', index, 'id'],
        message: `Duplicate case variable id "${value.variables[index]?.id ?? ''}".`
      })
    }
    for (const index of duplicateIndexes(value.domainTags)) {
      context.addIssue({
        code: 'custom',
        path: ['domainTags', index],
        message: `Duplicate domain tag "${value.domainTags[index] ?? ''}".`
      })
    }
    validateResourceReferences(
      value.requiredResources.skills,
      'requiredResources.skills',
      'skill',
      context
    )
    validateResourceReferences(
      value.requiredResources.connectors,
      'requiredResources.connectors',
      'connector',
      context
    )
    const workflowStepIds = new Set(value.workflow.steps.map(({ id }) => id))
    value.validation.checks.forEach((check, index) => {
      if (!workflowStepIds.has(check.id)) {
        context.addIssue({
          code: 'custom',
          path: ['validation', 'checks', index, 'id'],
          message: `Validation check references unknown workflow step "${check.id}".`
        })
      }
    })
    validateWorkflow(value.workflow, value.variables, context)
    for (const index of duplicateIndexes(value.compatibility.operatingSystems)) {
      context.addIssue({
        code: 'custom',
        path: ['compatibility', 'operatingSystems', index],
        message: `Duplicate operating system "${value.compatibility.operatingSystems[index] ?? ''}".`
      })
    }
    for (const index of duplicateIndexes(value.compatibility.runtimes)) {
      context.addIssue({
        code: 'custom',
        path: ['compatibility', 'runtimes', index],
        message: `Duplicate runtime "${value.compatibility.runtimes[index] ?? ''}".`
      })
    }
  })

export type SomaCasePackage = z.infer<typeof somaCasePackageSchema>
export type SomaCaseRequiredResources = z.infer<typeof requiredResourcesSchema>
export type SomaCaseWorkflowStep = z.infer<typeof workflowStepSchema>
export type SomaCaseValidationCheck = z.infer<typeof validationCheckSchema>

const caseSaleEligibilitySchema = z.enum(['pending-review', 'allowed', 'not-allowed'])
const dataManifestCheckSchema = z.enum([
  'file-exists',
  'sha256-matches',
  'canonical-content-matches',
  'expected-columns',
  'required-values',
  'numeric-range',
  'file-openable'
])

const lockedSourceVersionSchema = shortTextSchema(120).refine(
  (value) => value.toLowerCase() !== 'latest',
  { message: 'Data source versions must be pinned; "latest" is not allowed.' }
)

const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => value.startsWith('https://') || value.startsWith('http://'), {
    message: 'Must be an HTTP or HTTPS URL.'
  })

const sha256Schema = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{64}$/iu, {
    message: 'Must be a 64-character SHA-256 hex digest.'
  })

const caseContentVerificationSchema = z
  .object({
    algorithm: z.literal('sha256'),
    canonicalization: z.literal('soma-json-sorted-keys-v1'),
    canonicalSha256: sha256Schema,
    volatileJsonPointers: z
      .array(
        z
          .string()
          .trim()
          .min(2)
          .max(512)
          .refine((value) => value.startsWith('/') && value !== '/', {
            message: 'Volatile JSON pointers must be absolute JSON pointers.'
          })
          .refine((value) => !/~(?![01])/u.test(value), {
            message: 'Volatile JSON pointers must escape "~" as "~0" and "/" as "~1".'
          })
      )
      .min(1)
      .max(64)
  })
  .strict()

const bundledSnapshotPathSchema = relativePathSchema
  .refine((value) => value.startsWith('data/snapshots/'), {
    message: 'Bundled snapshots must live under data/snapshots/.'
  })
  .refine((value) => /\.(?:csv|json|pdb|tsv|xml)$/iu.test(value), {
    message: 'Bundled snapshots must be CSV, JSON, PDB, TSV, or XML files.'
  })

const dataManifestDatasetSchema = z
  .object({
    id: stepIdSchema,
    name: shortTextSchema(160),
    source: z
      .object({
        name: shortTextSchema(120),
        accession: shortTextSchema(160).optional(),
        url: httpUrlSchema,
        version: lockedSourceVersionSchema
      })
      .strict(),
    access: z.literal('public', {
      message: 'Launch data manifests may only declare public datasets.'
    }),
    requiredCredentials: z.literal('none', {
      message: 'Launch data manifests may not require credentials.'
    }),
    redistribution: z.literal('not-bundled', {
      message: 'Raw data must not be redistributed in a Soma case package.'
    }),
    license: z
      .object({
        name: shortTextSchema(160),
        url: httpUrlSchema,
        allowsCaseSale: caseSaleEligibilitySchema,
        userMustReview: z.boolean()
      })
      .strict(),
    files: z
      .array(
        z
          .object({
            path: relativePathSchema,
            required: z.boolean(),
            sizeBytes: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
            sha256: sha256Schema,
            contentVerification: caseContentVerificationSchema.optional(),
            url: httpUrlSchema.optional(),
            bundledPath: bundledSnapshotPathSchema.optional(),
            derivedFrom: resourceIdSchema.optional(),
            derivation: shortTextSchema(500).optional()
          })
          .strict()
          .refine(
            (file) => (file.derivedFrom === undefined) === (file.derivation === undefined),
            {
              message: 'Derived data files must declare derivedFrom and derivation together.'
            }
          )
      )
      .min(1)
      .max(500),
    fetch: z
      .object({
        script: relativePathSchema,
        datasetArg: stepIdSchema,
        expectedRoot: relativePathSchema,
        resume: z.boolean(),
        verify: z.enum(['sha256', 'sha256-with-content-verification'])
      })
      .strict(),
    checks: z.array(dataManifestCheckSchema).min(1).max(20)
  })
  .strict()
  .superRefine((dataset, context) => {
    for (const index of duplicateIndexes(dataset.files.map(({ path }) => path))) {
      context.addIssue({
        code: 'custom',
        path: ['files', index, 'path'],
        message: `Duplicate data file path "${dataset.files[index]?.path ?? ''}".`
      })
    }
    for (const index of duplicateIndexes(dataset.checks)) {
      context.addIssue({
        code: 'custom',
        path: ['checks', index],
        message: `Duplicate data check "${dataset.checks[index] ?? ''}".`
      })
    }
    if (!dataset.checks.includes('sha256-matches')) {
      context.addIssue({
        code: 'custom',
        path: ['checks'],
        message: 'Data manifests using sha256 verification must declare the sha256-matches check.'
      })
    }
    const contentVerifiedFiles = dataset.files.filter(
      (file) => file.contentVerification !== undefined
    )
    if (
      dataset.fetch.verify === 'sha256-with-content-verification' &&
      contentVerifiedFiles.length === 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['files'],
        message:
          'Data manifests using content verification must declare contentVerification on at least one file.'
      })
    }
    if (
      contentVerifiedFiles.length > 0 &&
      dataset.fetch.verify !== 'sha256-with-content-verification'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['fetch', 'verify'],
        message:
          'Files with contentVerification require verify: sha256-with-content-verification.'
      })
    }
    if (
      contentVerifiedFiles.length > 0 &&
      !dataset.checks.includes('canonical-content-matches')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['checks'],
        message: 'Files with contentVerification require the canonical-content-matches check.'
      })
    }
    const volatilePointers = contentVerifiedFiles.flatMap(
      (file) => file.contentVerification?.volatileJsonPointers ?? []
    )
    if (new Set(volatilePointers).size !== volatilePointers.length) {
      context.addIssue({
        code: 'custom',
        path: ['files'],
        message: 'Volatile JSON pointers must be unique within a dataset.'
      })
    }
  })

export const somaCaseDataManifestSchema = z
  .object({
    schemaVersion: z.literal(SOMA_CASE_DATA_MANIFEST_SCHEMA_VERSION),
    caseId: caseIdSchema,
    datasets: z.array(dataManifestDatasetSchema).min(1).max(100)
  })
  .strict()
  .superRefine((manifest, context) => {
    for (const index of duplicateIndexes(manifest.datasets.map(({ id }) => id))) {
      context.addIssue({
        code: 'custom',
        path: ['datasets', index, 'id'],
        message: `Duplicate dataset id "${manifest.datasets[index]?.id ?? ''}".`
      })
    }
  })

export type SomaCaseDataManifest = z.infer<typeof somaCaseDataManifestSchema>
export type SomaCaseDataManifestDataset = z.infer<typeof dataManifestDatasetSchema>

const normalizeDataManifestReference = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const record = cloneRecord(value)
  renameAlias(record, 'manifest', 'manifestPath', 'dataManifest.manifest')
  renameAlias(record, 'download_required', 'downloadRequired', 'dataManifest.download_required')
  renameAlias(
    record,
    'total_download_bytes',
    'totalDownloadBytes',
    'dataManifest.total_download_bytes'
  )
  renameAlias(record, 'raw_data_bundled', 'rawDataBundled', 'dataManifest.raw_data_bundled')
  return record
}

const normalizeRequiredResources = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const record = cloneRecord(value)
  normalizeRecordField(record, 'models', (models) => {
    if (!isRecord(models)) return models
    const normalized = cloneRecord(models)
    renameAlias(
      normalized,
      'required_capabilities',
      'requiredCapabilities',
      'requiredResources.models'
    )
    return normalized
  })
  return record
}

const normalizeWorkflow = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const record = cloneRecord(value)
  if (Array.isArray(record.steps)) {
    record.steps = record.steps.map((candidate, index) => {
      if (!isRecord(candidate)) return candidate
      const step = cloneRecord(candidate)
      renameAlias(step, 'success_criteria', 'successCriteria', `workflow.steps[${index}]`)
      renameAlias(step, 'requires_approval', 'requiresApproval', `workflow.steps[${index}]`)
      renameAlias(step, 'estimated_minutes', 'estimatedMinutes', `workflow.steps[${index}]`)
      return step
    })
  }
  return record
}

const normalizeCompatibility = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const record = cloneRecord(value)
  renameAlias(record, 'soma_min_version', 'somaMinVersion', 'compatibility.soma_min_version')
  renameAlias(record, 'os', 'operatingSystems', 'compatibility.os')
  return record
}

const normalizeCasePackageInput = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const record = cloneRecord(value)

  renameAlias(record, 'schema_version', 'schemaVersion', '(root)')
  renameAlias(record, 'research_question', 'researchQuestion', '(root)')
  renameAlias(record, 'estimated_minutes', 'estimatedMinutes', '(root)')
  renameAlias(record, 'pricing_eligibility', 'pricingEligibility', '(root)')
  renameAlias(record, 'required_resources', 'requiredResources', '(root)')
  renameAlias(record, 'export', 'exports', '(root)')

  if ('data' in record) {
    if ('dataManifest' in record) {
      throw new SomaCaseNormalizationError(
        '(root)',
        'Use either "dataManifest" or its legacy alias "data", not both.'
      )
    }
    record.dataManifest = record.data
    delete record.data
  }

  if ('domains' in record) {
    if ('domain' in record) {
      throw new SomaCaseNormalizationError(
        '(root)',
        'Use either "domain" or its legacy alias "domains", not both.'
      )
    }
    if (Array.isArray(record.domains) && record.domains.length > 0) {
      record.domain = record.domains[0]
      if (record.domains.length > 1) {
        if ('domainTags' in record) {
          throw new SomaCaseNormalizationError(
            '(root)',
            'Use either multiple "domains" or "domainTags", not both.'
          )
        }
        record.domainTags = record.domains.slice(1)
      }
    } else {
      record.domain = record.domains
    }
    delete record.domains
  }

  normalizeRecordField(record, 'requiredResources', normalizeRequiredResources)
  normalizeRecordField(record, 'dataManifest', normalizeDataManifestReference)
  normalizeRecordField(record, 'workflow', normalizeWorkflow)
  normalizeRecordField(record, 'compatibility', normalizeCompatibility)
  return record
}

const normalizeDataManifestInput = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const record = cloneRecord(value)
  renameAlias(record, 'schema_version', 'schemaVersion', '(root)')
  renameAlias(record, 'case_id', 'caseId', '(root)')
  if (!Array.isArray(record.datasets)) return record

  record.datasets = record.datasets.map((candidate, index) => {
    if (!isRecord(candidate)) return candidate
    const dataset = cloneRecord(candidate)
    renameAlias(dataset, 'required_credentials', 'requiredCredentials', `datasets[${index}]`)
    normalizeRecordField(dataset, 'license', (license) => {
      if (!isRecord(license)) return license
      const normalized = cloneRecord(license)
      renameAlias(normalized, 'allows_case_sale', 'allowsCaseSale', `datasets[${index}].license`)
      renameAlias(normalized, 'user_must_review', 'userMustReview', `datasets[${index}].license`)
      if (typeof normalized.allowsCaseSale === 'string') {
        normalized.allowsCaseSale = normalized.allowsCaseSale.replaceAll('_', '-')
      }
      return normalized
    })
    if (Array.isArray(dataset.files)) {
      dataset.files = dataset.files.map((file, fileIndex) => {
        if (!isRecord(file)) return file
        const normalized = cloneRecord(file)
        renameAlias(normalized, 'size_bytes', 'sizeBytes', `datasets[${index}].files[${fileIndex}]`)
        renameAlias(
          normalized,
          'bundled_path',
          'bundledPath',
          `datasets[${index}].files[${fileIndex}]`
        )
        renameAlias(
          normalized,
          'derived_from',
          'derivedFrom',
          `datasets[${index}].files[${fileIndex}]`
        )
        renameAlias(
          normalized,
          'content_verification',
          'contentVerification',
          `datasets[${index}].files[${fileIndex}]`
        )
        normalizeRecordField(normalized, 'contentVerification', (verification) => {
          if (!isRecord(verification)) return verification
          const contentVerification = cloneRecord(verification)
          renameAlias(
            contentVerification,
            'canonical_sha256',
            'canonicalSha256',
            `datasets[${index}].files[${fileIndex}].contentVerification`
          )
          renameAlias(
            contentVerification,
            'volatile_json_pointers',
            'volatileJsonPointers',
            `datasets[${index}].files[${fileIndex}].contentVerification`
          )
          return contentVerification
        })
        return normalized
      })
    }
    normalizeRecordField(dataset, 'fetch', (fetch) => {
      if (!isRecord(fetch)) return fetch
      const normalized = cloneRecord(fetch)
      renameAlias(normalized, 'dataset_arg', 'datasetArg', `datasets[${index}].fetch`)
      renameAlias(normalized, 'expected_root', 'expectedRoot', `datasets[${index}].fetch`)
      if (typeof normalized.verify === 'string') {
        normalized.verify = normalized.verify.replaceAll('_', '-')
      }
      return normalized
    })
    if (Array.isArray(dataset.checks)) {
      dataset.checks = dataset.checks.map((check) =>
        typeof check === 'string' ? check.replaceAll('_', '-') : check
      )
    }
    if (typeof dataset.redistribution === 'string') {
      dataset.redistribution = dataset.redistribution.replaceAll('_', '-')
    }
    return dataset
  })
  return record
}

const issuePath = (path: readonly PropertyKey[]): string =>
  path.length === 0 ? '(root)' : path.map(String).join('.')

const zodIssues = (
  error: z.ZodError,
  code: SomaCasePackageIssueCode
): readonly SomaCasePackageIssue[] =>
  error.issues.map((issue) => ({
    code,
    path: issuePath(issue.path),
    message: issue.message
  }))

const normalizationIssue = (error: unknown): SomaCasePackageIssue => ({
  code: 'invalid-case-package',
  path: error instanceof SomaCaseNormalizationError ? error.path : '(root)',
  message: error instanceof Error ? error.message : String(error)
})

const parseYaml = (
  source: string,
  filename: string
):
  Readonly<{ ok: true; value: unknown }> | Readonly<{ ok: false; issue: SomaCasePackageIssue }> => {
  if (typeof source !== 'string') {
    return {
      ok: false,
      issue: {
        code: 'invalid-yaml',
        path: '(root)',
        message: `${filename} must be provided as text.`
      }
    }
  }
  if (new TextEncoder().encode(source).byteLength > SOMA_CASE_MAX_SOURCE_BYTES) {
    return {
      ok: false,
      issue: {
        code: 'invalid-yaml',
        path: '(root)',
        message: `${filename} exceeds the ${SOMA_CASE_MAX_SOURCE_BYTES}-byte validation limit.`
      }
    }
  }
  try {
    return { ok: true, value: load(source, { filename, schema: JSON_SCHEMA }) }
  } catch (error) {
    return {
      ok: false,
      issue: {
        code: 'invalid-yaml',
        path: '(root)',
        message:
          error instanceof YAMLException
            ? `Invalid ${filename}: ${error.reason}`
            : `Invalid ${filename}: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }
}

export const formatSomaCasePackageIssues = (issues: readonly SomaCasePackageIssue[]): string =>
  issues.map((issue) => `${issue.path}: ${issue.message}`).join('\n')

export const validateSomaCasePackage = (value: unknown): SomaCasePackageParseResult => {
  let normalized: unknown
  try {
    normalized = normalizeCasePackageInput(value)
  } catch (error) {
    return { ok: false, issues: [normalizationIssue(error)] }
  }
  const result = somaCasePackageSchema.safeParse(normalized)
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, issues: zodIssues(result.error, 'invalid-case-package') }
}

export const parseSomaCasePackage = (source: string): SomaCasePackageParseResult => {
  const parsed = parseYaml(source, 'case.yaml')
  if (!parsed.ok) return { ok: false, issues: [parsed.issue] }
  return validateSomaCasePackage(parsed.value)
}

export const validateSomaCaseDataManifest = (value: unknown): SomaCaseDataManifestParseResult => {
  let normalized: unknown
  try {
    normalized = normalizeDataManifestInput(value)
  } catch (error) {
    return { ok: false, issues: [normalizationIssue(error)] }
  }
  const result = somaCaseDataManifestSchema.safeParse(normalized)
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, issues: zodIssues(result.error, 'invalid-data-manifest') }
}

export const parseSomaCaseDataManifest = (source: string): SomaCaseDataManifestParseResult => {
  const parsed = parseYaml(source, 'data/manifest.yaml')
  if (!parsed.ok) return { ok: false, issues: [parsed.issue] }
  return validateSomaCaseDataManifest(parsed.value)
}
