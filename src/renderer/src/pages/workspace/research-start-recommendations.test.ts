import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { somaSpecialistDetail } from '@/pages/soma/soma-specialist-detail'

import {
  PREINSTALLED_RESEARCH_START_SPECIALIST_IDS,
  rankResearchStartRecommendations,
  relatedResearchStartSpecialists,
  RESEARCH_START_RECOMMENDATIONS
} from './research-start-recommendations'

describe('research start recommendations', () => {
  it('derives the preinstalled launch set from the bundled Specialist catalog', () => {
    const catalog = JSON.parse(
      readFileSync(path.resolve('resources/specialists/seed-catalog.json'), 'utf8')
    ) as { specialists: Array<{ id: string; preinstall?: boolean }> }
    const expected = catalog.specialists
      .filter((specialist) => specialist.preinstall === true)
      .map((specialist) => specialist.id)
      .sort()

    expect([...PREINSTALLED_RESEARCH_START_SPECIALIST_IDS].sort()).toEqual(expected)
    expect(RESEARCH_START_RECOMMENDATIONS.map((item) => item.specialistId)).toEqual(
      expect.arrayContaining(expected)
    )
  })

  it('ranks Chinese task language by suitability and examples', () => {
    const ranked = rankResearchStartRecommendations(
      RESEARCH_START_RECOMMENDATIONS,
      [],
      '审稿并检查证据'
    )

    expect(ranked[0]?.specialistId).toBe('evidence-synthesis-meta-analysis-specialist')
  })

  it('matches an example-only abbreviation', () => {
    const ranked = rankResearchStartRecommendations(RESEARCH_START_RECOMMENDATIONS, [], 'MR')

    expect(ranked[0]?.specialistId).toBe('human-genetics-mendelian-randomization-specialist')
  })

  it('routes every published example to its own Specialist', () => {
    for (const recommendation of RESEARCH_START_RECOMMENDATIONS) {
      for (const example of somaSpecialistDetail(recommendation.specialistId).examples) {
        const ranked = rankResearchStartRecommendations(RESEARCH_START_RECOMMENDATIONS, [], example)
        expect(ranked[0]?.specialistId, example).toBe(recommendation.specialistId)
      }
    }
  })

  it('derives a bounded cross-Specialist review scope', () => {
    const ranked = rankResearchStartRecommendations(
      RESEARCH_START_RECOMMENDATIONS,
      [],
      'MIMIC sepsis genetic MR immune evidence'
    )
    const related = relatedResearchStartSpecialists(ranked, ranked[0]!.specialistId, 2)

    expect(ranked.length).toBeGreaterThan(2)
    expect(related).toHaveLength(2)
    expect(
      new Set([ranked[0]!.specialistId, ...related.map((item) => item.specialistId)]).size
    ).toBe(3)
  })
})
