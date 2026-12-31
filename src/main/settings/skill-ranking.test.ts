import { describe, expect, it } from 'vitest'

import {
  SKILL_RANKING_MAX_CANDIDATES,
  SKILL_RANKING_SCORE,
  normalizeSkillRankingText,
  rankSkillCandidates,
  scoreSkillCandidate,
  skillRankingTerms,
  type SkillRankingCandidate
} from './skill-ranking'

const candidate = (
  name: string,
  description = 'unrelated description',
  path = `/skills/${name}`
): SkillRankingCandidate => ({ name, description, path })

describe('skill-ranking', () => {
  it('normalizes like the selector: NFKC, lower case, hyphens to spaces', () => {
    expect(normalizeSkillRankingText('  ＳＣＲＮＡ-Seq_Tool  ')).toBe('scrna seq tool')
  })

  it('adds Han bigrams while keeping whole words as terms', () => {
    const terms = skillRankingTerms('单细胞轨迹推断')
    expect(terms).toContain('单细胞轨迹推断')
    expect(terms).toEqual(expect.arrayContaining(['单细', '细胞', '胞轨', '轨迹', '迹推', '推断']))
    expect(terms.every((term) => term.length >= 2)).toBe(true)
  })

  it('ranks a name hit ahead of a description hit', () => {
    const nameHit = candidate('trajectory inference', 'generic skill')
    const descriptionHit = candidate('misc tool', 'trajectory inference helper')
    const ranked = rankSkillCandidates([descriptionHit, nameHit], 'trajectory inference', {
      limit: 1
    })
    expect(ranked.map((entry) => entry.name)).toEqual([nameHit.name])
  })

  it('orders equal scores by name so results are stable', () => {
    const beta = candidate('beta-skill')
    const alpha = candidate('alpha-skill')
    const ranked = rankSkillCandidates([beta, alpha], 'no matching term', { limit: 1 })
    expect(ranked.map((entry) => entry.name)).toEqual(['alpha-skill'])
    expect(scoreSkillCandidate(beta, 'no matching term')).toBe(
      scoreSkillCandidate(alpha, 'no matching term')
    )
  })

  it('truncates to 128 candidates after sorting', () => {
    const catalog = Array.from({ length: 200 }, (_, index) =>
      candidate(`skill-${String(index).padStart(3, '0')}`)
    )
    const ranked = rankSkillCandidates(catalog, 'anything')
    expect(ranked).toHaveLength(SKILL_RANKING_MAX_CANDIDATES)
    expect(ranked[0]?.name).toBe('skill-000')
    expect(ranked.at(-1)?.name).toBe('skill-127')
  })

  it('returns the original order for empty text', () => {
    const catalog = [candidate('zeta'), candidate('alpha'), candidate('mu')]
    expect(rankSkillCandidates(catalog, '   ').map((entry) => entry.name)).toEqual([
      'zeta',
      'alpha',
      'mu'
    ])
  })

  it('returns the original order when the catalog already fits the limit', () => {
    const catalog = [candidate('zeta'), candidate('alpha'), candidate('mu')]
    expect(rankSkillCandidates(catalog, 'alpha').map((entry) => entry.name)).toEqual([
      'zeta',
      'alpha',
      'mu'
    ])
  })

  it('adds a group name bonus that outranks a description hit', () => {
    const grouped = candidate('unrelated-name')
    const described = candidate('alpha', 'single cell helper')
    const ranked = rankSkillCandidates([described, grouped], 'single cell', {
      limit: 1,
      context: {
        groupFor: (entry) =>
          entry.name === grouped.name ? { name: 'single cell', keywords: [] } : undefined
      }
    })
    expect(ranked.map((entry) => entry.name)).toEqual([grouped.name])
  })

  it('adds one bonus per matching group keyword and keeps curated priority', () => {
    const entry = candidate('unrelated-name', 'nothing')
    const withContext = scoreSkillCandidate(entry, 'scrna trajectory', {
      groupFor: () => ({ keywords: ['scrna', 'trajectory', 'unused'] }),
      priorityFor: () => 300
    })
    const withoutContext = scoreSkillCandidate(entry, 'scrna trajectory')
    expect(withContext - withoutContext).toBe(40 * 2 + 30)
  })

  it('scores a Chinese display-name hit when the invocation name is English', () => {
    const localized: SkillRankingCandidate = {
      ...candidate('bio-causal-genomics-colocalization-analysis'),
      displayName: '共定位分析'
    }
    const englishOnly = candidate('bio-causal-genomics-colocalization-analysis')
    expect(scoreSkillCandidate(localized, '共定位')).toBe(SKILL_RANKING_SCORE.namePrefix)
    expect(scoreSkillCandidate(englishOnly, '共定位')).toBe(0)
  })

  it('takes the max of invocation and display names without double counting', () => {
    const both: SkillRankingCandidate = { ...candidate('tool-gwas'), displayName: '分析 GWAS' }
    const nameOnly = candidate('tool-gwas')
    const displayOnly: SkillRankingCandidate = {
      ...candidate('untitled'),
      displayName: '分析 GWAS'
    }
    const score = scoreSkillCandidate(both, 'GWAS')
    expect(score).toBe(SKILL_RANKING_SCORE.nameContains)
    expect(score).toBe(scoreSkillCandidate(nameOnly, 'GWAS'))
    expect(score).toBe(scoreSkillCandidate(displayOnly, 'GWAS'))
    expect(score).not.toBe(SKILL_RANKING_SCORE.nameContains * 2)
  })

  it('orders a localized display-name hit ahead of a description-only hit', () => {
    const localized: SkillRankingCandidate = {
      ...candidate('bio-causal-genomics-colocalization-analysis'),
      displayName: '共定位分析'
    }
    const described = candidate('alpha-skill', '共定位分析 helper')
    const ranked = rankSkillCandidates([described, localized], '共定位', { limit: 1 })
    expect(ranked.map((entry) => entry.name)).toEqual([localized.name])
  })

  it('rewards broader description coverage over a single incidental term', () => {
    const broad = candidate('misc-tool', 'coverage depth interval statistics bed vcf bam')
    const incidental = candidate('other-tool', 'coverage only')
    const ranked = rankSkillCandidates(
      [incidental, broad],
      'coverage depth interval statistics bed',
      { limit: 1 }
    )
    expect(ranked.map((entry) => entry.name)).toEqual([broad.name])
  })

  it('keeps description-only coverage below any name hit', () => {
    const described = candidate('misc-tool', 'coverage depth interval statistics bed vcf bam gff')
    expect(scoreSkillCandidate(described, 'coverage depth interval statistics bed')).toBeLessThan(
      SKILL_RANKING_SCORE.nameContains
    )
  })
})
