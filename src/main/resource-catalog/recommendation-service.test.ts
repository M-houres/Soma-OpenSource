import { describe, expect, it } from 'vitest'

import {
  searchSomaResources,
  suggestSomaResources,
  type SomaResourceEntry
} from './recommendation-service'
import { SessionSuggestionState } from './suggestion-state'
import { buildBundledResourceCatalog } from './bundled-resource-catalog'
import curatedDocument from '../../../resources/soma-recommendations/curated.json'

const resource = (
  overrides: Partial<SomaResourceEntry> & Pick<SomaResourceEntry, 'id' | 'type' | 'name'>
): SomaResourceEntry => ({
  description: 'generic research resource',
  status: 'not_installed',
  ...overrides
})

const catalog = (): SomaResourceEntry[] => [
  resource({
    id: 'trajectory-inference',
    type: 'skill',
    name: '轨迹推断',
    description: '单细胞轨迹与伪时间分析',
    scenarios: ['单细胞', '轨迹'],
    priority: 300
  }),
  resource({
    id: 'cellranger',
    type: 'skill',
    name: 'Cell Ranger',
    description: '单细胞原始数据处理',
    status: 'installed'
  }),
  resource({
    id: 'cellxgene',
    type: 'connector',
    name: 'CELLxGENE',
    description: '单细胞公共图谱检索',
    status: 'connected'
  }),
  resource({
    id: 'single-cell-portal',
    type: 'database',
    name: 'Single Cell Portal',
    description: '单细胞图谱数据库',
    status: 'not_connected',
    accessPath: 'connector'
  }),
  resource({
    id: 'seer',
    type: 'database',
    name: 'SEER',
    description: '肿瘤登记数据库，需要申请',
    status: 'needs_application',
    accessPath: 'application'
  }),
  resource({
    id: 'single-cell-atlas-expert',
    type: 'expert',
    name: '单细胞与空间公共图谱专家',
    description: '细胞注释、整合与轨迹',
    scenarios: ['单细胞', '空间转录组']
  })
]

describe('searchSomaResources', () => {
  it('searches all resource types and orders name hits before description hits', () => {
    const results = searchSomaResources(catalog(), { query: '单细胞' })
    expect(results[0]?.name).toBe('单细胞与空间公共图谱专家')
    expect(results.map(({ type }) => type)).toEqual(
      expect.arrayContaining(['skill', 'connector', 'database', 'expert'])
    )
  })

  it('filters by type and clamps the result limit', () => {
    expect(
      searchSomaResources(catalog(), { query: '单细胞', type: 'database' }).map(({ id }) => id)
    ).toEqual(['single-cell-portal'])
    expect(searchSomaResources(catalog(), { query: '单细胞', limit: 100 })).toHaveLength(5)
    expect(searchSomaResources(catalog(), { query: '单细胞', limit: 1 })).toHaveLength(1)
  })

  it('uses curated priority as a tiebreaker and returns projected access paths', () => {
    const results = searchSomaResources(catalog(), { query: '单细胞', type: 'database' })
    expect(results[0]?.accessPath).toBe('connector')
    expect(results[0]).toEqual(
      expect.objectContaining({
        id: 'single-cell-portal',
        type: 'database',
        status: 'not_connected'
      })
    )
  })

  it('prefers a database when the user asks to find public clinical data', () => {
    const results = searchSomaResources(
      [
        resource({
          id: 'clinical-data-cleaning-skill',
          type: 'skill',
          name: '临床数据清洗',
          description: '清洗公开临床数据并生成分析表'
        }),
        resource({
          id: 'clinical-data-database',
          type: 'database',
          name: 'Clinical Data Registry',
          description: '公开临床数据与队列登记数据库',
          accessPath: 'browser'
        })
      ],
      { query: '想找公开的临床数据' }
    )

    expect(results[0]).toMatchObject({
      id: 'clinical-data-database',
      type: 'database'
    })
  })
})

describe('suggestSomaResources', () => {
  it('accepts up to three resources and suppresses repeats within the session', () => {
    const state = new SessionSuggestionState()
    const first = suggestSomaResources(catalog(), state, {
      type: 'skill',
      contextLabel: '为这次单细胞分析',
      resourceIds: ['trajectory-inference']
    })
    expect(first).toEqual({
      accepted: true,
      items: [
        expect.objectContaining({
          id: 'trajectory-inference',
          type: 'skill',
          contextLabel: '为这次单细胞分析'
        })
      ]
    })
    expect(
      suggestSomaResources(catalog(), state, {
        type: 'skill',
        contextLabel: 'again',
        resourceIds: ['trajectory-inference']
      })
    ).toEqual({ accepted: false, reason: 'already-suggested' })
  })

  it('rejects installed, connected, unknown, mismatched, and over-limit requests', () => {
    const state = new SessionSuggestionState()
    expect(
      suggestSomaResources(catalog(), state, {
        type: 'skill',
        contextLabel: 'x',
        resourceIds: ['cellranger']
      })
    ).toEqual({ accepted: false, reason: 'already-installed' })
    expect(
      suggestSomaResources(catalog(), state, {
        type: 'connector',
        contextLabel: 'x',
        resourceIds: ['cellxgene']
      })
    ).toEqual({ accepted: false, reason: 'already-connected' })
    expect(
      suggestSomaResources(catalog(), state, {
        type: 'skill',
        contextLabel: 'x',
        resourceIds: ['missing']
      })
    ).toEqual({ accepted: false, reason: 'unknown-resource' })
    expect(
      suggestSomaResources(catalog(), state, {
        type: 'skill',
        contextLabel: 'x',
        resourceIds: ['cellxgene']
      })
    ).toEqual({ accepted: false, reason: 'type-mismatch' })
    expect(
      suggestSomaResources(catalog(), state, {
        type: 'database',
        contextLabel: 'x',
        resourceIds: ['single-cell-portal', 'seer', 'unknown', 'extra']
      })
    ).toEqual({ accepted: false, reason: 'invalid-request' })
  })

  it('rejects dismissed resources and keeps failed multi-resource requests atomic', () => {
    const state = new SessionSuggestionState()
    state.dismiss('database', 'seer')
    expect(
      suggestSomaResources(catalog(), state, {
        type: 'database',
        contextLabel: 'x',
        resourceIds: ['seer']
      })
    ).toEqual({ accepted: false, reason: 'already-dismissed' })

    expect(
      suggestSomaResources(catalog(), state, {
        type: 'database',
        contextLabel: 'x',
        resourceIds: ['single-cell-portal', 'seer']
      })
    ).toEqual({ accepted: false, reason: 'already-dismissed' })
    expect(state.isSuggested('database', 'single-cell-portal')).toBe(false)
  })

  it('returns directory-only, paid, and application resources as suggestions', () => {
    const state = new SessionSuggestionState()
    const result = suggestSomaResources(
      catalog().map((entry) =>
        entry.id === 'single-cell-portal' ? { ...entry, status: 'directory_only' as const } : entry
      ),
      state,
      {
        type: 'database',
        contextLabel: '补充证据',
        resourceIds: ['single-cell-portal', 'seer']
      }
    )
    expect(result.accepted).toBe(true)
    if (!result.accepted) throw new Error('expected accepted suggestion')
    expect(result.items.map(({ status }) => status)).toEqual([
      'directory_only',
      'needs_application'
    ])
  })

  it('keeps paid databases distinct from directory-only entries', () => {
    const state = new SessionSuggestionState()
    const paidCatalog = catalog().map((entry) =>
      entry.id === 'single-cell-portal'
        ? { ...entry, status: 'paid' as const, accessPath: 'paid' as const }
        : entry
    )
    const result = suggestSomaResources(paidCatalog, state, {
      type: 'database',
      contextLabel: '订阅后可取数',
      resourceIds: ['single-cell-portal']
    })
    expect(result).toEqual({
      accepted: true,
      items: [expect.objectContaining({ status: 'paid', accessPath: 'paid' })]
    })
  })
})

describe('buildBundledResourceCatalog', () => {
  const bundledCatalog = buildBundledResourceCatalog()
  const byId = new Map(bundledCatalog.map((entry) => [entry.id, entry]))

  it('resolves every curated recommendation into the catalog', () => {
    const unresolved = curatedDocument.candidates
      .filter((candidate) => !byId.has(candidate.id))
      .map((candidate) => candidate.id)
    expect(unresolved).toEqual([])

    for (const candidate of curatedDocument.candidates) {
      const entry = byId.get(candidate.id)
      expect(entry?.type, candidate.id).toBe(candidate.type)
      expect(entry?.scenarios, candidate.id).toEqual(expect.arrayContaining(candidate.scenarios))
      expect(entry?.priority, candidate.id).toBe(candidate.priority)
      if (entry?.status === 'installed' || entry?.status === 'connected') {
        expect(entry.statusHint, candidate.id).not.toBe(candidate.statusHint)
      } else {
        expect(entry?.statusHint, candidate.id).toBe(candidate.statusHint)
      }
    }
  })

  it.each([
    ['想做 NHANES 的复杂抽样和加权分析', 'SOMA-DB-0001'],
    ['想把一个科研问题从检索做到分析', 'auto-research-specialist'],
    ['想按关键词检索 PubMed', 'pubmed'],
    ['帮我做药物重定位和分子对接', 'bio-causal-genomics-proteome-mr-drug-target'],
    ['帮我做药物重定位和分子对接', '12-structural-biology-molecular-docking']
  ])('ranks the curated match for %s in the top three', (query, expectedId) => {
    const results = searchSomaResources(bundledCatalog, { query, limit: 3 })
    expect(results.map(({ id }) => id)).toContain(expectedId)
  })
})
