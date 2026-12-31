import { describe, expect, it } from 'vitest'

import { canonicalSomaSkillId, somaSkillIdAliases, somaSkillIdsMatch } from './soma-skill-aliases'

describe('Soma Skill id aliases', () => {
  it('canonicalizes a retired codar id to its current public id', () => {
    expect(canonicalSomaSkillId('codar-single-cell-virtual-cell-skill-34489bc511b1')).toBe(
      'single-cell-metabolite-communication'
    )
  })

  it('canonicalizes imported and differently-cased spellings', () => {
    expect(canonicalSomaSkillId('imported-codar-single-cell-virtual-cell-skill-34489bc511b1')).toBe(
      'single-cell-metabolite-communication'
    )
    expect(canonicalSomaSkillId('CODAR-SINGLE-CELL-VIRTUAL-CELL-SKILL-34489BC511B1')).toBe(
      'single-cell-metabolite-communication'
    )
  })

  it('leaves current ids untouched', () => {
    expect(canonicalSomaSkillId('single-cell-metabolite-communication')).toBe(
      'single-cell-metabolite-communication'
    )
    expect(canonicalSomaSkillId('imported-route-skill')).toBe('imported-route-skill')
    expect(somaSkillIdAliases('single-cell-metabolite-communication')).toContain(
      'codar-single-cell-virtual-cell-skill-34489bc511b1'
    )
  })

  it('matches every spelling that resolves to the same installed Skill', () => {
    expect(somaSkillIdsMatch('personal-gsea', 'imported-personal-gsea')).toBe(true)
    expect(somaSkillIdsMatch('PERSONAL-GSEA', 'personal-gsea')).toBe(true)
    expect(
      somaSkillIdsMatch(
        'imported-codar-single-cell-virtual-cell-skill-34489bc511b1',
        'single-cell-metabolite-communication'
      )
    ).toBe(true)
    expect(somaSkillIdsMatch('personal-gsea', 'personal-other')).toBe(false)
    expect(somaSkillIdsMatch('', 'personal-gsea')).toBe(false)
  })
})
