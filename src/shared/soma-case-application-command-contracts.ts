import { z } from 'zod'

import { defineApplicationCommandContract } from './application-command-contract'
import {
  somaCaseCatalogEntrySchema,
  somaCaseCatalogSchema,
  somaCaseCancelRunRequestSchema,
  somaCaseCancelRunResultSchema,
  somaCaseImportRequestSchema,
  somaCaseImportResultSchema,
  somaCaseLatestRunSchema,
  somaCaseRunRequestSchema,
  somaCaseRunSnapshotSchema
} from './soma-cases'
import {
  somaCaseExportRequestSchema,
  somaCaseExportResultSchema,
  somaCaseOpenArtifactRequestSchema,
  somaCaseReadArtifactRequestSchema,
  somaCaseReadArtifactResultSchema,
  somaCaseReadLogRequestSchema,
  somaCaseReadLogResultSchema,
  somaCaseWorkbenchSchema
} from './soma-case-inspection'

export const somaCaseCatalogListContract = defineApplicationCommandContract<
  readonly [],
  ReturnType<typeof somaCaseCatalogSchema.parse>
>(
  { parse: (value) => value as readonly [] },
  { parse: (value) => somaCaseCatalogSchema.parse(value) }
)

export const somaCaseImportContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCaseImportRequestSchema.parse>],
  ReturnType<typeof somaCaseImportResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1) throw new Error('Expected one argument.')
      return [somaCaseImportRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCaseImportResultSchema.parse(value) }
)

export const somaCaseRunContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCaseRunRequestSchema.parse>],
  ReturnType<typeof somaCaseRunSnapshotSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1) throw new Error('Expected one argument.')
      return [somaCaseRunRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCaseRunSnapshotSchema.parse(value) }
)

export const somaCaseCancelRunContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCaseCancelRunRequestSchema.parse>],
  ReturnType<typeof somaCaseCancelRunResultSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1) throw new Error('Expected one argument.')
      return [somaCaseCancelRunRequestSchema.parse(value[0])] as const
    }
  },
  { parse: (value) => somaCaseCancelRunResultSchema.parse(value) }
)

export const somaCaseLatestRunContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCaseLatestRunSchema.parse>
>(
  {
    parse: (value) => {
      if (!Array.isArray(value) || value.length !== 1 || typeof value[0] !== 'string') {
        throw new Error('Expected one Project id.')
      }
      return [value[0]] as const
    }
  },
  { parse: (value) => somaCaseLatestRunSchema.parse(value) }
)

const oneArgumentContract = <T>(
  schema: { parse(value: unknown): T },
  label: string
): { parse(value: unknown): readonly [T] } => ({
  parse: (value) => {
    if (!Array.isArray(value) || value.length !== 1) throw new Error(`Expected one ${label}.`)
    return [schema.parse(value[0])] as const
  }
})

export const somaCaseWorkbenchContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCaseWorkbenchSchema.parse>
>(oneArgumentContract({ parse: (value) => String(value) }, 'Project id'), {
  parse: (value) => somaCaseWorkbenchSchema.parse(value)
})

export const somaCaseInstalledCaseContract = defineApplicationCommandContract<
  readonly [string],
  ReturnType<typeof somaCaseCatalogEntrySchema.parse>
>(oneArgumentContract({ parse: (value) => String(value) }, 'Project id'), {
  parse: (value) => somaCaseCatalogEntrySchema.parse(value)
})

export const somaCaseReadArtifactContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCaseReadArtifactRequestSchema.parse>],
  ReturnType<typeof somaCaseReadArtifactResultSchema.parse>
>(oneArgumentContract(somaCaseReadArtifactRequestSchema, 'artifact request'), {
  parse: (value) => somaCaseReadArtifactResultSchema.parse(value)
})

export const somaCaseOpenArtifactContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCaseOpenArtifactRequestSchema.parse>],
  void
>(oneArgumentContract(somaCaseOpenArtifactRequestSchema, 'artifact request'), {
  parse: (value) => z.void().parse(value)
})

export const somaCaseReadLogContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCaseReadLogRequestSchema.parse>],
  ReturnType<typeof somaCaseReadLogResultSchema.parse>
>(oneArgumentContract(somaCaseReadLogRequestSchema, 'log request'), {
  parse: (value) => somaCaseReadLogResultSchema.parse(value)
})

export const somaCaseExportContract = defineApplicationCommandContract<
  readonly [ReturnType<typeof somaCaseExportRequestSchema.parse>],
  ReturnType<typeof somaCaseExportResultSchema.parse>
>(oneArgumentContract(somaCaseExportRequestSchema, 'export request'), {
  parse: (value) => somaCaseExportResultSchema.parse(value)
})
