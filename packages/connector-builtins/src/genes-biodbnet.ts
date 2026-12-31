import type { ToolDescriptor } from '@aipoch/connector-core'
import { z } from 'zod'

const BIODBNET_API =
  'https://biodbnet-abcc.ncifcrf.gov/webServices/rest.php/biodbnetRestApi.json'
const DATABASE_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u
const IDENTIFIER = /^[^,;\s\u0000-\u001f\u007f]{1,200}$/u

const databaseName = z.string().min(1).max(64).regex(DATABASE_NAME)
const identifier = z.string().min(1).max(200).regex(IDENTIFIER)

const convertArgs = z
  .object({
    from_db: databaseName,
    to_dbs: z.array(databaseName).min(1).max(8),
    ids: z.array(identifier).min(1).max(200),
    taxon_id: z.number().int().min(1).max(2_147_483_647).default(9606)
  })
  .strict()

const asRow = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('BioDBnet returned an invalid row record')
  }
  return value as Record<string, unknown>
}

const splitValues = (value: unknown): string[] => {
  if (value == null) return []
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new Error('BioDBnet returned a non-text field value')
  }
  return String(value)
    .split('//')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

export const GENES_BIODBNET_TOOLS: ToolDescriptor[] = [
  {
    id: 'biodbnet_convert_ids',
    connector: 'genes',
    credentialKeys: [],
    description:
      'Convert a batch of biological identifiers with BioDBnet db2db. from_db and to_dbs use BioDBnet database names (examples: genesymbol, geneid, ensemblgeneid, uniprotaccession, refseqmrnaid, refseqproteinid, genbankaccession, homologeneid). taxon_id defaults to human 9606; set the correct NCBI taxonomy ID for another organism. The result preserves one record per returned input and exposes upstream display labels, including multiple values separated by //. A missing field means BioDBnet returned no mapping for that target; it does not establish that the identifier is invalid. BioDBnet is a convenience mapping service, so verify critical mappings against the authoritative source before analysis.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        from_db: { type: 'string', minLength: 1, maxLength: 64, pattern: DATABASE_NAME.source },
        to_dbs: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: { type: 'string', minLength: 1, maxLength: 64, pattern: DATABASE_NAME.source }
        },
        ids: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          items: { type: 'string', minLength: 1, maxLength: 200, pattern: IDENTIFIER.source }
        },
        taxon_id: { type: 'integer', minimum: 1, maximum: 2_147_483_647, default: 9606 }
      },
      required: ['from_db', 'to_dbs', 'ids']
    },
    returns:
      '{tool, from_db, to_dbs, taxon_id, n_input, n_unique_input, mapped_input_values, unmatched_input_values, missing_inputs, records:[{input_value, fields:{upstream_display_label:string[]}}]}. Fields use the labels returned by BioDBnet, and repeated separators are split into arrays. No automatic retries or identifier-name inference.',
    exampleArgs: {
      from_db: 'genesymbol',
      to_dbs: ['geneid', 'ensemblgeneid', 'uniprotaccession'],
      ids: ['TP53', 'EGFR'],
      taxon_id: 9606
    },
    totalTimeoutMs: 60_000,
    maxResponseBytes: 2_000_000,
    run: async (ctx, args) => {
      const input = convertArgs.parse(args)
      const ids = [...new Set(input.ids)]
      const query = new URLSearchParams({
        method: 'db2db',
        input: input.from_db,
        inputValues: ids.join(','),
        outputs: [...new Set(input.to_dbs)].join(','),
        taxonId: String(input.taxon_id),
        format: 'row'
      })
      const raw = await ctx.fetchJson(`${BIODBNET_API}?${query.toString()}`)
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const upstream = asRow(raw)
        if (typeof upstream.error === 'string' && upstream.error.trim()) {
          throw new Error(`BioDBnet: ${upstream.error.trim()}`)
        }
      }
      if (!Array.isArray(raw)) throw new Error('BioDBnet returned an invalid result list')

      const records = raw.map((entry) => {
        const row = asRow(entry)
        const inputValue = splitValues(row.InputValue)[0]
        if (!inputValue) throw new Error('BioDBnet returned a row without InputValue')
        const fields: Record<string, string[]> = {}
        for (const [label, value] of Object.entries(row)) {
          if (label === 'InputValue') continue
          const values = splitValues(value)
          if (values.length > 0) fields[label] = values
        }
        return { input_value: inputValue, fields }
      })

      const returnedInputs = new Set(records.map((record) => record.input_value))
      return {
        tool: 'biodbnet_convert_ids',
        from_db: input.from_db,
        to_dbs: input.to_dbs,
        taxon_id: input.taxon_id,
        n_input: input.ids.length,
        n_unique_input: ids.length,
        mapped_input_values: records
          .filter((record) => Object.keys(record.fields).length > 0)
          .map((record) => record.input_value),
        unmatched_input_values: records
          .filter((record) => Object.keys(record.fields).length === 0)
          .map((record) => record.input_value),
        missing_inputs: ids.filter((identifierValue) => !returnedInputs.has(identifierValue)),
        records
      }
    }
  }
]
