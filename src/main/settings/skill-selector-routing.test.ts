import { describe, expect, it } from 'vitest'

import { SKILL_RANKING_MAX_CANDIDATES } from './skill-ranking'
import {
  boundedSkillSelectorCatalog,
  renderSkillSelectorCatalog,
  selectExplicitConnectorSkills,
  type SkillSelectorCandidate
} from './skill-selector-routing'

const MAX_CANDIDATES = 128
const MAX_NAME_BYTES = 128
const MAX_DESCRIPTION_BYTES = 2 * 1024
const MAX_CATALOG_BYTES = 256 * 1024

const compactDescription = (description: string): string => description.replace(/\s+/g, ' ').trim()

// Deliberately frozen copy of the pre-ranking implementation. The feature switch must preserve
// this output byte for byte, including object identity shortcuts and catalog byte accounting.
const legacyBoundedSkillSelectorCatalog = <T extends SkillSelectorCandidate>(catalog: T[]): T[] => {
  const bounded: T[] = []
  let catalogBytes = 2
  for (const original of catalog) {
    if (bounded.length === MAX_CANDIDATES) break
    const description = compactDescription(original.description)
    if (
      !original.name ||
      Buffer.byteLength(original.name, 'utf8') > MAX_NAME_BYTES ||
      Buffer.byteLength(description, 'utf8') > MAX_DESCRIPTION_BYTES
    ) {
      continue
    }
    const candidate =
      description === original.description ? original : ({ ...original, description } as T)
    const projectedBytes = Buffer.byteLength(
      JSON.stringify({ name: candidate.name, description: candidate.description }),
      'utf8'
    )
    if (catalogBytes + projectedBytes + 1 > MAX_CATALOG_BYTES) continue
    catalogBytes += projectedBytes + 1
    bounded.push(candidate)
  }
  return bounded
}

const candidate = (
  name: string,
  description = 'generic capability',
  path = `/skills/os-${name}/SKILL.md`
): SkillSelectorCandidate => ({ name, description, path })

const assertLegacyBytes = (
  catalog: SkillSelectorCandidate[],
  text = 'find the right capability'
): void => {
  const actual = boundedSkillSelectorCatalog(catalog, { text, ranking: false })
  const legacy = legacyBoundedSkillSelectorCatalog(catalog)
  expect(actual).toEqual(legacy)
  expect(Buffer.from(JSON.stringify(actual))).toEqual(Buffer.from(JSON.stringify(legacy)))
  expect(renderSkillSelectorCatalog(actual)).toBe(renderSkillSelectorCatalog(legacy))
}

describe('boundedSkillSelectorCatalog', () => {
  it('keeps the pre-ranking output byte for byte when ranking is disabled', () => {
    const catalog = [
      candidate('alpha', '  first\n description  '),
      candidate('', 'missing name'),
      candidate('too-large-description', 'x'.repeat(MAX_DESCRIPTION_BYTES + 1)),
      candidate('beta', 'second description'),
      candidate('gamma', 'third description')
    ]
    assertLegacyBytes(catalog)
    assertLegacyBytes(catalog, '')
  })

  it('keeps the pre-ranking truncation and byte budget when ranking is disabled', () => {
    const catalog = Array.from({ length: 200 }, (_, index) =>
      candidate(`skill-${String(index).padStart(3, '0')}`, `description ${index}`)
    )
    const budgetCatalog = Array.from({ length: 10 }, (_, index) =>
      candidate(`large-${index}`, `${index}`.repeat(50_000))
    )
    assertLegacyBytes(catalog)
    assertLegacyBytes(budgetCatalog)
  })

  it('sorts the full catalog before truncating to the selector limit', () => {
    const catalog = Array.from({ length: 200 }, (_, index) =>
      candidate(`skill-${String(index).padStart(3, '0')}`, 'generic capability')
    )
    catalog[180] = candidate('trajectory-inference', 'generic capability')

    const ranked = boundedSkillSelectorCatalog(catalog, {
      text: 'trajectory inference',
      ranking: true
    })

    expect(ranked).toHaveLength(SKILL_RANKING_MAX_CANDIDATES)
    expect(ranked[0]?.name).toBe('trajectory-inference')
  })

  it('does not let ineligible candidates consume ranked slots', () => {
    const catalog = [
      {
        name: 'oversized',
        description: 'x'.repeat(MAX_DESCRIPTION_BYTES + 1),
        path: '/oversized/SKILL.md'
      },
      ...Array.from({ length: 300 }, (_, index) =>
        candidate(`skill-${String(index).padStart(3, '0')}`, `description ${index}`)
      )
    ]

    const ranked = boundedSkillSelectorCatalog(catalog, { text: 'hello', ranking: true })

    expect(ranked).toHaveLength(SKILL_RANKING_MAX_CANDIDATES)
    expect(ranked.some(({ name }) => name === 'oversized')).toBe(false)
  })

  it('uses routing-index groups as a ranking bonus without filtering', () => {
    const catalog = Array.from({ length: 200 }, (_, index) =>
      candidate(
        `skill-${String(index).padStart(3, '0')}`,
        'generic capability',
        `/skills/os-skill-${String(index).padStart(3, '0')}/SKILL.md`
      )
    )
    catalog[190] = candidate(
      'unrelated-name',
      'generic capability',
      '/skills/os-single-cell-routing/SKILL.md'
    )

    const ranked = boundedSkillSelectorCatalog(catalog, {
      text: 'single cell',
      ranking: true,
      routingIndex: {
        version: 1,
        groups: [
          {
            id: 'single-cell',
            name: 'single cell',
            keywords: [],
            skillIds: ['single-cell-routing']
          }
        ]
      }
    })

    expect(ranked[0]?.name).toBe('unrelated-name')
    expect(ranked).toHaveLength(SKILL_RANKING_MAX_CANDIDATES)
  })

  it('leaves catalogs at or below the limit and empty queries in original order', () => {
    const catalog = [candidate('zeta'), candidate('alpha'), candidate('mu')]
    expect(
      boundedSkillSelectorCatalog(catalog, { text: 'alpha', ranking: true }).map(({ name }) => name)
    ).toEqual(['zeta', 'alpha', 'mu'])
    const large = Array.from({ length: 200 }, (_, index) =>
      candidate(`skill-${String(index).padStart(3, '0')}`)
    )
    expect(
      boundedSkillSelectorCatalog(large, { text: '   ', ranking: true }).map(({ name }) => name)
    ).toEqual(large.slice(0, MAX_CANDIDATES).map(({ name }) => name))
  })

  it('matches the frozen legacy implementation across 30 deterministic random catalogs', () => {
    let state = 0x5eed1234
    const random = (): number => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
      return state / 0x1_0000_0000
    }
    const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)]!
    const descriptions = [
      ' single cell ',
      '轨迹推断\n与细胞通讯',
      'PubMed literature search',
      'x'.repeat(MAX_DESCRIPTION_BYTES - 1),
      '',
      '   '
    ]
    const queries = ['', 'single cell', '轨迹', 'PubMed', '   ', 'skill-15']

    for (let round = 0; round < 30; round += 1) {
      const length = Math.floor(random() * 301)
      const catalog: SkillSelectorCandidate[] = []
      for (let index = 0; index < length; index += 1) {
        const duplicate = catalog.length > 0 && random() < 0.12 ? pick(catalog) : undefined
        const name =
          random() < 0.05
            ? ''
            : (duplicate?.name ?? `skill-${pick([index, Math.floor(random() * 24)])}`)
        const description =
          random() < 0.03 ? 'x'.repeat(MAX_DESCRIPTION_BYTES + 1) : pick(descriptions)
        catalog.push({
          name,
          description,
          path: `/skills/${name || 'unnamed'}-${index}/SKILL.md`,
          ...(random() < 0.08 ? { source: 'connector' as const } : {})
        })
      }
      assertLegacyBytes(catalog, pick(queries))
    }
  })

  it('ranks by Chinese display name before the 128-candidate cut and keeps it renderable', () => {
    const catalog: SkillSelectorCandidate[] = [
      ...Array.from({ length: 150 }, (_, index) =>
        candidate(`skill-${String(index).padStart(3, '0')}`, 'generic capability')
      ),
      {
        name: 'bio-causal-genomics-colocalization-analysis',
        displayName: '共定位分析',
        description: 'colocalization helper',
        path: '/skills/os-bio-causal-genomics-colocalization-analysis/SKILL.md'
      }
    ]

    const ranked = boundedSkillSelectorCatalog(catalog, { text: '共定位', ranking: true })

    expect(ranked[0]).toMatchObject({
      name: 'bio-causal-genomics-colocalization-analysis',
      displayName: '共定位分析'
    })
  })

  it('renders display names without changing the invocation-name key', () => {
    const catalog: SkillSelectorCandidate[] = [
      {
        name: 'bio-causal-genomics-colocalization-analysis',
        displayName: '共定位分析',
        description: 'colocalization helper',
        path: '/skills/os-bio-causal-genomics-colocalization-analysis/SKILL.md'
      },
      {
        name: 'mcp-xt',
        description: 'connector helper',
        path: '/skills/mcp-xt/SKILL.md',
        source: 'connector'
      }
    ]

    expect(JSON.parse(renderSkillSelectorCatalog(catalog, { includeDisplayNames: true }))).toEqual([
      {
        name: 'bio-causal-genomics-colocalization-analysis',
        displayName: '共定位分析',
        description: 'colocalization helper'
      },
      { name: 'mcp-xt', description: 'connector helper' }
    ])
    expect(JSON.parse(renderSkillSelectorCatalog(catalog, { includeDisplayNames: false }))).toEqual(
      [
        {
          name: 'bio-causal-genomics-colocalization-analysis',
          description: 'colocalization helper'
        },
        { name: 'mcp-xt', description: 'connector helper' }
      ]
    )
  })
})

describe('connector Skills and the selector pool', () => {
  const connector = (name: string): SkillSelectorCandidate => ({
    name,
    description: `Use when the request needs ${name}`,
    path: `/skills/${name}/SKILL.md`,
    source: 'connector'
  })
  const skills = Array.from({ length: 200 }, (_, index) =>
    candidate(`skill-${String(index).padStart(3, '0')}`, 'generic capability')
  )
  const connectors = [connector('mcp-pubmed'), connector('mcp-chemistry')]

  it('keeps every connector out of the ranked candidate pool', () => {
    const withConnectors = boundedSkillSelectorCatalog([...skills, ...connectors], {
      text: 'pubmed literature search',
      ranking: true
    })
    const withoutConnectors = boundedSkillSelectorCatalog(skills, {
      text: 'pubmed literature search',
      ranking: true
    })

    expect(withConnectors).toHaveLength(SKILL_RANKING_MAX_CANDIDATES)
    expect(withConnectors.some(({ source }) => source === 'connector')).toBe(false)
    expect(withConnectors.map(({ name }) => name)).toEqual(
      withoutConnectors.map(({ name }) => name)
    )
  })

  it('preserves the legacy non-ranked path that still lists connectors', () => {
    expect(
      boundedSkillSelectorCatalog(connectors, { text: 'pubmed', ranking: false })
    ).toHaveLength(2)
  })

  it('selects explicitly named connectors before the pool boundary', () => {
    const catalog = [...connectors, ...skills]
    expect(selectExplicitConnectorSkills('用 pubmed 查关键词', catalog)).toEqual([
      { name: 'mcp-pubmed', path: '/skills/mcp-pubmed/SKILL.md' }
    ])
    expect(selectExplicitConnectorSkills('用 PubChem 查化合物', catalog)).toEqual([
      { name: 'mcp-chemistry', path: '/skills/mcp-chemistry/SKILL.md' }
    ])
  })

  it('ignores a source name shared by several connectors', () => {
    // Reactome fronts both the genes and pathway-commons Connectors, so it cannot disambiguate.
    expect(
      selectExplicitConnectorSkills('用 Reactome 做通路富集', [connector('mcp-genes')])
    ).toEqual([])
  })
})
