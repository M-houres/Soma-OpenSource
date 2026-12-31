import type { ToolContext } from '@aipoch/connector-core'
import { describe, expect, it, vi } from 'vitest'

import { GENES_BIODBNET_TOOLS } from './genes-biodbnet'

const tool = GENES_BIODBNET_TOOLS[0]

const run = (args: Record<string, unknown>, body: unknown): Promise<unknown> => {
  const fetchJson = vi.fn(async () => body)
  return tool.run!({ fetchJson } as unknown as ToolContext, args)
}

describe('genes / biodbnet_convert_ids', () => {
  it('calls the documented db2db query and normalizes mapped fields', async () => {
    const fetchJson = vi.fn(async (url: string) => {
      void url
      return [
        {
          InputValue: 'TP53',
          'Gene ID': '7157',
          'Ensembl Gene ID': 'ENSG00000141510',
          'UniProt Accession': 'P04637//Q8J016'
        },
        { InputValue: 'NOT-A-GENE' }
      ]
    })
    const out = (await tool.run!({ fetchJson } as unknown as ToolContext, {
      from_db: 'genesymbol',
      to_dbs: ['geneid', 'ensemblgeneid', 'uniprotaccession'],
      ids: ['TP53', 'NOT-A-GENE', 'TP53']
    })) as Record<string, unknown>

    const url = new URL(String(fetchJson.mock.calls[0][0]))
    expect(url.searchParams.get('method')).toBe('db2db')
    expect(url.searchParams.get('input')).toBe('genesymbol')
    expect(url.searchParams.get('inputValues')).toBe('TP53,NOT-A-GENE')
    expect(url.searchParams.get('outputs')).toBe('geneid,ensemblgeneid,uniprotaccession')
    expect(url.searchParams.get('taxonId')).toBe('9606')
    expect(url.searchParams.get('format')).toBe('row')

    expect(out.n_input).toBe(3)
    expect(out.n_unique_input).toBe(2)
    expect(out.mapped_input_values).toEqual(['TP53'])
    expect(out.unmatched_input_values).toEqual(['NOT-A-GENE'])
    expect(out.missing_inputs).toEqual([])
    expect(out.records).toEqual([
      {
        input_value: 'TP53',
        fields: {
          'Gene ID': ['7157'],
          'Ensembl Gene ID': ['ENSG00000141510'],
          'UniProt Accession': ['P04637', 'Q8J016']
        }
      },
      { input_value: 'NOT-A-GENE', fields: {} }
    ])
  })

  it('rejects separator injection and unsupported argument shapes', async () => {
    await expect(
      run({ from_db: 'genesymbol', to_dbs: ['geneid'], ids: ['TP53,EGFR'] }, [
        { InputValue: 'TP53' }
      ])
    ).rejects.toThrow()
    await expect(run({ from_db: '', to_dbs: ['geneid'], ids: ['TP53'] }, [])).rejects.toThrow()
  })

  it('surfaces upstream API errors and malformed payloads', async () => {
    await expect(
      run({ from_db: 'genesymbol', to_dbs: ['geneid'], ids: ['TP53'] }, { error: 'bad request' })
    ).rejects.toThrow('BioDBnet: bad request')
    await expect(
      run({ from_db: 'genesymbol', to_dbs: ['geneid'], ids: ['TP53'] }, { nope: true })
    ).rejects.toThrow('invalid result list')
  })
})
