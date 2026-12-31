import type { ToolContext } from '@aipoch/connector-core'
import { describe, expect, it, vi } from 'vitest'

import { SEMANTIC_SCHOLAR_TOOLS } from './semantic-scholar'

const context = (
  payload: unknown,
  status = 200
): { ctx: ToolContext; fetchJsonWithHeaders: ReturnType<typeof vi.fn> } => {
  const fetchJsonWithHeaders = vi.fn().mockResolvedValue({
    body: payload,
    headers: new Headers(),
    status
  })
  return {
    fetchJsonWithHeaders,
    ctx: {
      credentials: {},
      fetchJson: vi.fn(),
      fetchText: vi.fn(),
      fetchJsonWithHeaders,
      postJson: vi.fn(),
      postForm: vi.fn()
    }
  }
}

const tool = (id: string) => {
  const descriptor = SEMANTIC_SCHOLAR_TOOLS.find((candidate) => candidate.id === id)
  if (!descriptor?.run) throw new Error(`Missing Semantic Scholar tool ${id}`)
  return descriptor
}

describe('Semantic Scholar connector', () => {
  it('searches metadata, coerces numeric corpus identifiers and maps stable identifiers', async () => {
    const { ctx, fetchJsonWithHeaders } = context({
      total: 1,
      data: [
        {
          paperId: 'paper-1',
          externalIds: { DOI: '10.1000/example', PubMed: '123', CorpusId: 987654 },
          url: 'https://www.semanticscholar.org/paper/paper-1',
          title: 'A paper',
          abstract: 'An abstract.',
          year: 2024,
          venue: 'Journal',
          authors: [{ authorId: 'author-1', name: 'Ada Lovelace' }],
          citationCount: 12,
          influentialCitationCount: 4,
          referenceCount: 20,
          isOpenAccess: true,
          fieldsOfStudy: ['Medicine']
        }
      ]
    })

    const result = (await tool('search_papers').run!(ctx, {
      query: 'single cell',
      fields_of_study: 'Medicine',
      limit: 5
    })) as Record<string, unknown>

    expect(result).toMatchObject({ total: 1, returned: 1 })
    expect(result.papers).toEqual([
      expect.objectContaining({
        paper_id: 'paper-1',
        title: 'A paper',
        citation_count: 12,
        external_ids: expect.objectContaining({
          doi: '10.1000/example',
          pmid: '123',
          corpus_id: '987654'
        })
      })
    ])
    expect(fetchJsonWithHeaders).toHaveBeenCalledOnce()
    expect(String(fetchJsonWithHeaders.mock.calls[0][0])).toContain('fieldsOfStudy=Medicine')
  })

  it('rejects pagination beyond the supported search window', async () => {
    const { ctx } = context({})
    await expect(tool('search_papers').run!(ctx, { query: 'x', offset: 1001 })).rejects.toThrow(
      'offset'
    )
  })

  it('fetches a paper by a colon-qualified identifier', async () => {
    const { ctx, fetchJsonWithHeaders } = context({ paperId: 'paper-2', title: 'Paper two' })
    const result = (await tool('get_paper').run!(ctx, {
      paper_id: 'DOI:10.1000/example'
    })) as { paper: Record<string, unknown> }

    expect(result.paper).toMatchObject({ paper_id: 'paper-2', title: 'Paper two' })
    expect(String(fetchJsonWithHeaders.mock.calls[0][0])).toContain('DOI%3A10.1000%2Fexample')
  })

  it('reports anonymous rate limiting as an error rather than an empty result', async () => {
    const { ctx } = context({ message: 'Too Many Requests' }, 429)
    await expect(tool('search_papers').run!(ctx, { query: 'x' })).rejects.toThrow(
      'rate-limiting anonymous requests'
    )
  })

  it('fails closed when the upstream shape changes', async () => {
    const { ctx } = context({ data: 'not-an-array' })
    await expect(tool('search_papers').run!(ctx, { query: 'x' })).rejects.toThrow('data')
  })
})
