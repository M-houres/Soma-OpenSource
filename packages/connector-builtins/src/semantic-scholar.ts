import type { ToolContext, ToolDescriptor } from '@aipoch/connector-core'

// Semantic Scholar Graph API. The public endpoint is readable without a key, but is shared and
// aggressively rate-limited. These tools return metadata only; they do not mirror abstracts or
// full text into another product.
const BASE = 'https://api.semanticscholar.org/graph/v1'
const MAX_SEARCH_OFFSET = 1_000
const PAPER_FIELDS = [
  'paperId',
  'externalIds',
  'url',
  'title',
  'abstract',
  'year',
  'venue',
  'publicationVenue',
  'publicationDate',
  'journal',
  'authors',
  'citationCount',
  'influentialCitationCount',
  'referenceCount',
  'isOpenAccess',
  'openAccessPdf',
  'tldr',
  'fieldsOfStudy'
].join(',')

type Row = Record<string, unknown>

const object = (value: unknown, field: string): Row => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Semantic Scholar returned an invalid ${field}`)
  }
  return value as Row
}

const array = (value: unknown, field: string): unknown[] => {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`Semantic Scholar returned an invalid ${field}`)
  return value
}

const number = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`Semantic Scholar returned an invalid ${field}`)
  }
  return value
}

const textField = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

const identifierField = (value: unknown): string | null =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : textField(value)

const numberField = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

const leanAuthor = (value: unknown): { author_id: string | null; name: string } => {
  const author = object(value, 'author')
  return {
    author_id: textField(author.authorId),
    name: textField(author.name) ?? 'Unknown author'
  }
}

const leanPaper = (value: unknown): Row => {
  const paper = object(value, 'paper')
  const external = paper.externalIds ? object(paper.externalIds, 'externalIds') : {}
  const openAccessPdf = paper.openAccessPdf ? object(paper.openAccessPdf, 'openAccessPdf') : {}
  const tldr = paper.tldr ? object(paper.tldr, 'tldr') : {}
  const journal = paper.journal ? object(paper.journal, 'journal') : {}
  return {
    paper_id: textField(paper.paperId),
    title: textField(paper.title) ?? 'Untitled',
    abstract: textField(paper.abstract),
    tldr: textField(tldr.text),
    year: numberField(paper.year),
    publication_date: textField(paper.publicationDate),
    venue: textField(paper.venue) ?? textField(journal.name),
    journal: Object.keys(journal).length ? journal : null,
    authors: array(paper.authors, 'authors').map(leanAuthor),
    citation_count: numberField(paper.citationCount),
    influential_citation_count: numberField(paper.influentialCitationCount),
    reference_count: numberField(paper.referenceCount),
    is_open_access: typeof paper.isOpenAccess === 'boolean' ? paper.isOpenAccess : null,
    open_access_pdf: Object.keys(openAccessPdf).length ? openAccessPdf : null,
    fields_of_study: array(paper.fieldsOfStudy, 'fieldsOfStudy').filter(
      (entry): entry is string => typeof entry === 'string'
    ),
    external_ids: {
      doi: textField(external.DOI),
      pmid: textField(external.PubMed),
      pmcid: textField(external.PubMedCentral),
      arxiv: textField(external.ArXiv),
      corpus_id: identifierField(external.CorpusId)
    },
    semanticscholar_url: textField(paper.url)
  }
}

const count = (value: unknown): number => {
  if (value === undefined) return 0
  return number(value, 'total')
}

const encode = (value: string): string => encodeURIComponent(value.trim())

const scholarUrl = (path: string, params: Record<string, string | number | undefined>): string => {
  const url = new URL(`${BASE}${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value))
  }
  return url.toString()
}

const fetchScholarJson = async (ctx: ToolContext, url: string): Promise<unknown> => {
  const response = await ctx.fetchJsonWithHeaders(url, { allowHttpStatuses: [429] })
  if (response.status === 429) {
    throw new Error(
      'Semantic Scholar is rate-limiting anonymous requests (HTTP 429). Retry later; this is not an empty result.'
    )
  }
  return response.body
}

const search = async (ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> => {
  const query = String(args.query).trim()
  const limit = Number(args.limit ?? 20)
  const offset = Number(args.offset ?? 0)
  if (!query) throw new Error('query must not be empty')
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('limit must be an integer between 1 and 100')
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > MAX_SEARCH_OFFSET) {
    throw new Error(`offset must be an integer between 0 and ${MAX_SEARCH_OFFSET}`)
  }
  const payload = object(
    await fetchScholarJson(
      ctx,
      scholarUrl('/paper/search', {
        query,
        limit,
        offset,
        year: typeof args.year === 'string' ? args.year.trim() : undefined,
        fieldsOfStudy:
          typeof args.fields_of_study === 'string' ? args.fields_of_study.trim() : undefined,
        minCitationCount:
          typeof args.min_citation_count === 'number' ? args.min_citation_count : undefined,
        fields: PAPER_FIELDS
      })
    ),
    'search response'
  )
  const papers = array(payload.data, 'data').map(leanPaper)
  return {
    total: count(payload.total),
    offset,
    limit,
    returned: papers.length,
    next_offset:
      papers.length === limit && offset + limit <= MAX_SEARCH_OFFSET ? offset + limit : null,
    papers
  }
}

const getPaper = async (ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> => {
  const paperId = String(args.paper_id).trim()
  if (!paperId) throw new Error('paper_id must not be empty')
  const payload = await fetchScholarJson(
    ctx,
    `${BASE}/paper/${encode(paperId)}?fields=${PAPER_FIELDS}`
  )
  return { paper: leanPaper(payload) }
}

export const SEMANTIC_SCHOLAR_TOOLS: ToolDescriptor[] = [
  {
    id: 'search_papers',
    connector: 'literature',
    credentialKeys: [],
    description:
      'Search Semantic Scholar paper metadata by topic, title, author or phrase. Returns citation counts, influential-citation counts, authors, venue and DOI/PMID/arXiv identifiers. The public endpoint is rate-limited; a 429 means retry later, not that no papers exist.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 300, pattern: '\\S' },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        offset: { type: 'integer', minimum: 0, maximum: MAX_SEARCH_OFFSET, default: 0 },
        year: {
          type: 'string',
          pattern: '^\\d{4}(?:-\\d{4})?$',
          description: 'One year (2024) or an inclusive range (2019-2024).'
        },
        fields_of_study: {
          type: 'string',
          maxLength: 160,
          description: 'Comma-separated Semantic Scholar fields, such as Medicine,Biology.'
        },
        min_citation_count: { type: 'integer', minimum: 0, maximum: 1000000 }
      },
      required: ['query']
    },
    returns:
      '{total,offset,limit,returned,next_offset,papers:[{paper_id,title,abstract,tldr,year,publication_date,venue,journal,authors,citation_count,influential_citation_count,reference_count,is_open_access,open_access_pdf,fields_of_study,external_ids:{doi,pmid,pmcid,arxiv,corpus_id},semanticscholar_url}]}',
    exampleArgs: { query: 'single-cell CRISPR screen', limit: 10 },
    run: search
  },
  {
    id: 'get_paper',
    connector: 'literature',
    credentialKeys: [],
    description:
      'Retrieve one Semantic Scholar paper by paper ID, DOI:10.xxxx/..., PMID:..., PMCID:..., ARXIV:..., CorpusId:..., or a Semantic Scholar URL. Returns metadata and citation counts; it does not download the PDF.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        paper_id: { type: 'string', minLength: 3, maxLength: 512, pattern: '\\S' }
      },
      required: ['paper_id']
    },
    returns:
      '{paper:{paper_id,title,abstract,tldr,year,publication_date,venue,journal,authors,citation_count,influential_citation_count,reference_count,is_open_access,open_access_pdf,fields_of_study,external_ids,semanticscholar_url}}',
    exampleArgs: { paper_id: 'DOI:10.1038/s41586-020-2649-2' },
    run: getPaper
  }
]
