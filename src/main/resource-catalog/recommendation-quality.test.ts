import { describe, expect, it } from 'vitest'

import { buildBundledResourceCatalog } from './bundled-resource-catalog'
import { searchSomaResources } from './recommendation-service'
import searchAliasesDocument from '../../../resources/skills/search-aliases.json'

const catalog = buildBundledResourceCatalog()

// Sentence-style queries are the realistic input: users describe an intent, not a keyword. Each
// expected list mirrors the orchestration acceptance set so a scoring change cannot quietly regress
// the top result without failing here.
const TOP_RESULT_CASES: ReadonlyArray<{ query: string; expected: readonly string[] }> = [
  { query: '想做 NHANES 的复杂抽样和加权分析', expected: ['SOMA-DB-0001'] },
  { query: '想把一个科研问题从检索做到分析', expected: ['auto-research-specialist'] },
  { query: '想按关键词检索 PubMed', expected: ['pubmed', 'SOMA-DB-0017'] },
  { query: '帮我做单细胞聚类和细胞类型注释', expected: ['bio-single-cell-markers-annotation'] },
  {
    query: '设计一个临床预测模型并做外部验证',
    expected: ['clinical-prediction-validation', 'clinical-prediction-model-specialist']
  },
  { query: '从 GEO 批量下载表达数据', expected: ['SOMA-DB-0027'] },
  { query: '做一次差异表达分析', expected: ['04-transcriptomics-deseq2'] },
  {
    query: '蛋白结构预测结果怎么验证',
    expected: ['bio-structural-biology-structure-validation']
  },
  { query: '富集分析 GO KEGG', expected: ['gokegg'] },
  {
    query: 'meta 分析',
    expected: ['evidence-synthesis-meta-analysis-specialist', 'dose-response-meta']
  },
  {
    query: '分子对接',
    expected: [
      '12-structural-biology-molecular-docking',
      '22-ai-ai-drug-discovery-docking-ai',
      'diffdock',
      'bio-chemo-pose-validation',
      'drug-pose-energy-validation'
    ]
  },
  {
    query: '想找公开的临床数据',
    expected: ['SOMA-DB-0242']
  },
  { query: '分析 16S 扩增子', expected: ['09-metagenomics-16s-analysis'] }
]

describe('resource search ranking', () => {
  it.each(TOP_RESULT_CASES)(
    'ranks an expected resource first for "$query"',
    ({ query, expected }) => {
      const [top] = searchSomaResources(catalog, { query, limit: 1 })
      expect(top, `no result for ${query}`).toBeDefined()
      expect(expected, `top was ${top?.name} [${top?.id}]`).toContain(top?.id)
    }
  )

  it('keeps both drug repurposing and molecular docking in the first three results', () => {
    const ids = searchSomaResources(catalog, {
      query: '帮我做药物重定位和分子对接',
      limit: 3
    }).map(({ id }) => id)

    expect(ids).toEqual(
      expect.arrayContaining([
        'bio-causal-genomics-proteome-mr-drug-target',
        '12-structural-biology-molecular-docking'
      ])
    )
  })

  it('prefers databases when the user asks for data without an analysis operation', () => {
    const [top] = searchSomaResources(catalog, { query: '临床队列数据', limit: 1 })

    expect(top?.type).toBe('database')
  })

  it('uses priority only to break ties between equally matched resources', () => {
    const exact = {
      id: 'exact',
      type: 'skill' as const,
      name: '分子对接',
      description: '',
      status: 'not_installed' as const
    }
    const partialHighPriority = {
      id: 'partial',
      type: 'skill' as const,
      name: '分子结构标准化',
      description: '',
      status: 'not_installed' as const,
      priority: 300
    }
    const ordered = searchSomaResources([partialHighPriority, exact], { query: '分子对接' })
    expect(ordered.map(({ id }) => id)).toEqual(['exact', 'partial'])
  })

  it('resolves every curated search alias to a catalog id', () => {
    const ids = new Set(catalog.map(({ id }) => id))
    const unresolved = Object.keys(searchAliasesDocument.aliases).filter((id) => !ids.has(id))
    expect(unresolved).toEqual([])
  })
})
