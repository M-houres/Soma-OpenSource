import { describe, expect, it } from 'vitest'

import { SOMA_SKILL_GROUPS } from './soma-skill-group-catalog'
import {
  buildSomaSkillUniverse,
  SOMA_SKILL_CANONICAL_TOTAL,
  SOMA_SKILL_GROUPS_BY_CATEGORY,
  SOMA_SKILL_UNIVERSE,
  SOMA_SKILL_UNIVERSE_BY_ID,
  SOMA_SKILL_VISIBLE_TOTAL
} from './soma-skill-universe'

describe('Soma Skill universe', () => {
  it('contains every canonical Skill exactly once', () => {
    expect(SOMA_SKILL_UNIVERSE).toHaveLength(SOMA_SKILL_VISIBLE_TOTAL)
    expect(SOMA_SKILL_UNIVERSE_BY_ID.size).toBe(SOMA_SKILL_VISIBLE_TOTAL)
    expect(SOMA_SKILL_CANONICAL_TOTAL - SOMA_SKILL_VISIBLE_TOTAL).toBe(4)
    expect(SOMA_SKILL_GROUPS.reduce((total, group) => total + group.skillIds.length, 0)).toBe(
      SOMA_SKILL_VISIBLE_TOTAL
    )
  })

  it('resolves every Skill to one of the five categories and 37 groups', () => {
    expect(SOMA_SKILL_GROUPS).toHaveLength(37)
    expect(SOMA_SKILL_GROUPS_BY_CATEGORY.size).toBe(5)
    for (const skill of SOMA_SKILL_UNIVERSE) {
      expect(skill.groupId).toBeTruthy()
      expect(skill.groupName).toBeTruthy()
      expect(skill.categoryId).toBeTruthy()
      expect(skill.name).not.toMatch(/^(?:other|pending)$/iu)
      expect(skill.groupName).not.toMatch(/其他|待复核/iu)
      expect(skill.description).not.toMatch(/待复核/iu)
    }
  })

  it('keeps source totals aligned with the published install model', () => {
    const counts = SOMA_SKILL_UNIVERSE.reduce<Record<string, number>>((result, skill) => {
      result[skill.source] = (result[skill.source] ?? 0) + 1
      return result
    }, {})
    expect(counts).toEqual({ preinstalled: 21, local: 565, cloud: 482 })
  })

  it('consumes published names and descriptions without changing group membership', () => {
    const group = SOMA_SKILL_GROUPS[0]!
    const skillId = group.skillIds[0]!
    const universe = buildSomaSkillUniverse(
      [group],
      new Map([
        [
          skillId.replace(/^imported-/iu, '').toLocaleLowerCase(),
          { name: 'Published Skill', description: 'Published description.' }
        ]
      ])
    )

    expect(universe).toHaveLength(group.skillIds.length)
    expect(
      universe.find((skill) => skill.id === skillId.replace(/^imported-/iu, ''))
    ).toMatchObject({
      name: 'Published Skill',
      description: 'Published description.',
      groupId: group.id
    })
  })

  it('turns legacy codar ids into readable fallback names that never leak the brand', () => {
    const universe = buildSomaSkillUniverse([
      {
        id: 'methods',
        name: 'Methods',
        category: '通用与方法',
        skillIds: ['codar-single-cell-virtual-cell-skill-deadbeef']
      }
    ])

    expect(universe[0]?.name).toBe('single cell virtual cell')
    expect(universe[0]?.name).not.toMatch(/codar/iu)
    expect(universe[0]?.name).not.toMatch(/[\u3400-\u9fff]/u)
  })
})
