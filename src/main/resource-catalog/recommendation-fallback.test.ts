import { describe, expect, it } from 'vitest'

import { buildBundledResourceCatalog } from './bundled-resource-catalog'
import {
  searchSomaResources,
  searchSomaResourcesWithFallback,
  type SomaResourceEntry
} from './recommendation-service'

const catalog = buildBundledResourceCatalog()
const byId = new Map(catalog.map((entry) => [entry.id, entry]))
const FALLBACK_HINT =
  'No exact match. These are the closest available capabilities; say so before offering them.'

const expectResolvableFallback = (results: readonly { id: string; type: string }[]): void => {
  expect(results.length).toBeGreaterThan(0)
  expect(results.length).toBeLessThanOrEqual(3)
  for (const result of results) {
    expect(byId.has(result.id), result.id).toBe(true)
    expect(['skill', 'expert']).toContain(result.type)
  }
}

describe('searchSomaResourcesWithFallback', () => {
  it.each(['画火山图', '写基金标书'])(
    'falls back for "%s" with a reason and resolvable items',
    (query) => {
      const { results, fallback } = searchSomaResourcesWithFallback(catalog, { query })

      expect(fallback).toBeDefined()
      expect(fallback?.reason).toMatch(/^(starter|group)$/)
      expect(fallback?.hint).toBe(FALLBACK_HINT)
      expectResolvableFallback(results)
      expect(searchSomaResources(catalog, { query })).toEqual([])
    }
  )

  it.each(['分子对接', '分析 16S 扩增子'])('leaves normal results unchanged for "%s"', (query) => {
    const direct = searchSomaResources(catalog, { query })
    const wrapped = searchSomaResourcesWithFallback(catalog, { query })

    expect(direct.length).toBeGreaterThan(0)
    expect(wrapped.fallback).toBeUndefined()
    expect(wrapped.results).toEqual(direct)
  })

  it('returns the fixed starter set when no routing group matches', () => {
    const { results, fallback } = searchSomaResourcesWithFallback(catalog, { query: 'zzzz' })

    expect(fallback).toEqual({ reason: 'starter', hint: FALLBACK_HINT })
    expect(results.map(({ id }) => id)).toEqual([
      'figure-style',
      'literature-evidence-writing',
      'auto-research-specialist'
    ])
    expectResolvableFallback(results)
  })

  it.each(['database', 'connector'] as const)(
    'returns no fallback when the requested %s type has no fallback entries',
    (type) => {
      const { results, fallback } = searchSomaResourcesWithFallback(catalog, {
        query: '画火山图',
        type
      })

      expect(results).toEqual([])
      expect(fallback).toBeUndefined()
    }
  )

  it.each(['skill', 'expert'] as const)(
    'limits starter fallback to the requested %s type',
    (type) => {
      const { results, fallback } = searchSomaResourcesWithFallback(catalog, {
        query: 'zzzz',
        type
      })

      expect(fallback).toEqual({ reason: 'starter', hint: FALLBACK_HINT })
      expect(results.length).toBeGreaterThan(0)
      expect(results.every((result) => result.type === type)).toBe(true)
    }
  )

  it('uses the highest-scoring routing group when no direct result exists', () => {
    const { results, fallback } = searchSomaResourcesWithFallback(catalog, { query: '画火山图' })

    expect(searchSomaResources(catalog, { query: '画火山图' })).toEqual([])
    expect(fallback).toEqual({
      reason: 'group',
      group: 'visualization-reporting',
      hint: FALLBACK_HINT
    })
    expect(results.map(({ id }) => id)).toEqual([
      'figure-style',
      'figure-composer',
      'scientific-visualization'
    ])
    expectResolvableFallback(results)
  })

  it('skips a matching group whose members are absent from the caller catalog', () => {
    // "分子对接" matches both structural-biology and ai-drug-discovery. Only the latter's members
    // are present, so the fallback must descend to the next-ranked group instead of dropping to the
    // fixed starter set.
    const entries: SomaResourceEntry[] = [
      'molecular-drug-discovery',
      'drug-degrader-design',
      'bio-chemo-virtual-screening',
      'bio-chemo-admet'
    ].map((id, index) => ({
      id,
      type: 'skill',
      name: `Synthetic resource ${index + 1}`,
      description: 'Synthetic entry with no query text.',
      status: 'not_installed'
    }))

    const { results, fallback } = searchSomaResourcesWithFallback(entries, { query: '分子对接' })

    expect(fallback).toEqual({
      reason: 'group',
      group: 'ai-drug-discovery',
      hint: FALLBACK_HINT
    })
    expect(results.map(({ id }) => id)).toEqual([
      'molecular-drug-discovery',
      'drug-degrader-design',
      'bio-chemo-virtual-screening'
    ])
  })

  it('prefers preinstalled Skills when a routing group falls back', () => {
    const entries: SomaResourceEntry[] = [
      {
        id: 'scientific-visualization',
        type: 'skill',
        name: 'Alpha',
        description: 'Alpha entry.',
        status: 'not_installed'
      },
      {
        id: 'figure-style',
        type: 'skill',
        name: 'Beta',
        description: 'Beta entry.',
        status: 'not_installed',
        preinstalled: true
      },
      {
        id: 'figure-composer',
        type: 'skill',
        name: 'Gamma',
        description: 'Gamma entry.',
        status: 'not_installed'
      }
    ]

    const { results, fallback } = searchSomaResourcesWithFallback(entries, { query: '火山图' })

    expect(fallback).toEqual({
      reason: 'group',
      group: 'visualization-reporting',
      hint: FALLBACK_HINT
    })
    expect(results.map(({ id }) => id)).toEqual([
      'figure-style',
      'scientific-visualization',
      'figure-composer'
    ])
  })

  it('skips a missing starter resource instead of failing the fallback', () => {
    const partial = catalog.filter((entry) => entry.id !== 'figure-style')
    const { results, fallback } = searchSomaResourcesWithFallback(partial, { query: 'zzzz' })

    expect(fallback).toEqual({ reason: 'starter', hint: FALLBACK_HINT })
    expect(results.map(({ id }) => id)).toEqual([
      'literature-evidence-writing',
      'auto-research-specialist'
    ])
  })

  it('caps the fallback at three items and honors a smaller limit', () => {
    expect(
      searchSomaResourcesWithFallback(catalog, { query: 'zzzz', limit: 20 }).results
    ).toHaveLength(3)
    expect(
      searchSomaResourcesWithFallback(catalog, { query: 'zzzz', limit: 2 }).results
    ).toHaveLength(2)
  })
})
