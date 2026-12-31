import type { ToolContext } from '@aipoch/connector-core'
import { describe, expect, it, vi } from 'vitest'

import { BROAD_SINGLE_CELL_TOOLS } from './broad-single-cell'

const context = (payload: unknown): { ctx: ToolContext; fetchJson: ReturnType<typeof vi.fn> } => {
  const fetchJson = vi.fn().mockResolvedValue(payload)
  return {
    fetchJson,
    ctx: {
      credentials: {},
      fetchJson,
      fetchText: vi.fn(),
      fetchJsonWithHeaders: vi.fn(),
      postJson: vi.fn(),
      postForm: vi.fn()
    }
  }
}

describe('Broad Single Cell Portal connector', () => {
  it('returns lean public study metadata with absolute portal URLs', async () => {
    const { ctx, fetchJson } = context({
      current_page: 1,
      total_studies: 1,
      total_pages: 1,
      matching_accessions: ['SCP424'],
      studies: [
        {
          accession: 'SCP424',
          name: 'PBMC benchmark',
          description: '<p>Public&nbsp;study</p>',
          public: true,
          detached: false,
          cell_count: 31021,
          gene_count: 33694,
          study_url: '/single_cell/study/SCP424/pbmc-benchmark',
          metadata: {
            disease: ['normal'],
            organ: ['blood'],
            species: ['Homo sapiens'],
            sex: ['female', 'male'],
            library_preparation_protocol: ["10x 3' v3"]
          }
        }
      ]
    })

    const result = (await BROAD_SINGLE_CELL_TOOLS[0]!.run!(ctx, {
      terms: 'PBMC',
      per_page: 10
    })) as Record<string, unknown>

    expect(result).toMatchObject({
      total_studies: 1,
      matching_accessions: ['SCP424'],
      returned: 1
    })
    expect(result.studies).toEqual([
      expect.objectContaining({
        accession: 'SCP424',
        description: 'Public study',
        cell_count: 31021,
        portal_url: 'https://singlecell.broadinstitute.org/single_cell/study/SCP424/pbmc-benchmark'
      })
    ])
    expect(String(fetchJson.mock.calls[0][0])).toContain('terms=PBMC')
  })

  it('rejects unsupported page sizes', async () => {
    const { ctx } = context({})
    await expect(
      BROAD_SINGLE_CELL_TOOLS[0]!.run!(ctx, { terms: 'PBMC', per_page: 51 })
    ).rejects.toThrow('per_page')
  })

  it('fails closed on malformed upstream studies', async () => {
    const { ctx } = context({ studies: 'bad' })
    await expect(BROAD_SINGLE_CELL_TOOLS[0]!.run!(ctx, { terms: 'PBMC' })).rejects.toThrow(
      'studies'
    )
  })
})
