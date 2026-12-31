import type { ToolContext, ToolDescriptor } from '@aipoch/connector-core'

// Broad Single Cell Portal's public study search. This endpoint exposes public study metadata only;
// it does not authenticate, download data files, or claim that every study is freely redistributable.
const BASE = 'https://singlecell.broadinstitute.org/single_cell/api/v1'
const SITE = 'https://singlecell.broadinstitute.org'
const MAX_PAGE = 1_000
const MAX_PER_PAGE = 50

type Row = Record<string, unknown>

const object = (value: unknown, field: string): Row => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Broad Single Cell Portal returned an invalid ${field}`)
  }
  return value as Row
}

const array = (value: unknown, field: string): unknown[] => {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    throw new Error(`Broad Single Cell Portal returned an invalid ${field}`)
  }
  return value
}

const integer = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Broad Single Cell Portal returned an invalid ${field}`)
  }
  return value
}

const textField = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const plainText = (value: unknown, maxLength = 900): string | null => {
  const raw = textField(value)
  if (!raw) return null
  const text = raw
    .replace(/<script[\s\S]*?<\/script>/giu, ' ')
    .replace(/<style[\s\S]*?<\/style>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/giu, ' ')
    .replace(/&amp;/giu, '&')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>')
    .replace(/\s+/gu, ' ')
    .trim()
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text
}

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    : []

const metadata = (value: unknown): Row => {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {}
  return {
    disease: strings(source.disease),
    organ: strings(source.organ),
    species: strings(source.species),
    sex: strings(source.sex),
    library_preparation_protocol: strings(source.library_preparation_protocol)
  }
}

const leanStudy = (value: unknown): Row => {
  const study = object(value, 'study')
  const studyUrl = textField(study.study_url)
  return {
    accession: textField(study.accession),
    name: textField(study.name) ?? 'Untitled study',
    description: plainText(study.description),
    public: typeof study.public === 'boolean' ? study.public : null,
    detached: typeof study.detached === 'boolean' ? study.detached : null,
    cell_count: integer(study.cell_count ?? 0, 'cell_count'),
    gene_count: integer(study.gene_count ?? 0, 'gene_count'),
    metadata: metadata(study.metadata),
    portal_url: studyUrl ? new URL(studyUrl, SITE).toString() : null
  }
}

const search = async (ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> => {
  const terms = String(args.terms).trim()
  const page = Number(args.page ?? 1)
  const perPage = Number(args.per_page ?? 20)
  if (!terms) throw new Error('terms must not be empty')
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
    throw new Error(`page must be an integer between 1 and ${MAX_PAGE}`)
  }
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > MAX_PER_PAGE) {
    throw new Error(`per_page must be an integer between 1 and ${MAX_PER_PAGE}`)
  }

  const url = new URL(`${BASE}/search`)
  url.searchParams.set('type', 'study')
  url.searchParams.set('terms', terms)
  url.searchParams.set('page', String(page))
  url.searchParams.set('per_page', String(perPage))
  const payload = object(await ctx.fetchJson(url.toString()), 'search response')
  const studies = array(payload.studies, 'studies').map(leanStudy)
  return {
    terms,
    page: integer(payload.current_page ?? page, 'current_page'),
    per_page: perPage,
    total_studies: integer(payload.total_studies ?? 0, 'total_studies'),
    total_pages: integer(payload.total_pages ?? 0, 'total_pages'),
    matching_accessions: strings(payload.matching_accessions),
    returned: studies.length,
    studies
  }
}

export const BROAD_SINGLE_CELL_TOOLS: ToolDescriptor[] = [
  {
    id: 'search_studies',
    connector: 'cellxgene-discover',
    credentialKeys: [],
    description:
      'Search public study metadata in the Broad Single Cell Portal by keyword. Returns study accession, title, summary, organism/tissue/disease facets, cell and gene counts, and the portal URL. This does not log in, download expression matrices, or grant reuse rights for a study.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        terms: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' },
        page: { type: 'integer', minimum: 1, maximum: MAX_PAGE, default: 1 },
        per_page: { type: 'integer', minimum: 1, maximum: MAX_PER_PAGE, default: 20 }
      },
      required: ['terms']
    },
    returns:
      '{terms,page,per_page,total_studies,total_pages,matching_accessions,returned,studies:[{accession,name,description,public,detached,cell_count,gene_count,metadata:{disease,organ,species,sex,library_preparation_protocol},portal_url}]}',
    exampleArgs: { terms: 'PBMC', per_page: 10 },
    run: search
  }
]
