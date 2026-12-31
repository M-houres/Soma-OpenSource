import { describe, expect, it } from 'vitest'

import {
  SOMA_CLOUD_SKILLS,
  SOMA_SKILL_GROUPS,
  SOMA_SKILL_NAVIGATION
} from './soma-cloud-skills.generated'

describe('Soma cloud Skill presentation', () => {
  it('keeps every cloud Skill identifiable and described for users', () => {
    expect(SOMA_CLOUD_SKILLS).toHaveLength(482)
    expect(new Set(SOMA_CLOUD_SKILLS.map((skill) => skill.name)).size).toBe(482)
    expect(new Set(SOMA_CLOUD_SKILLS.map((skill) => skill.description)).size).toBe(482)

    for (const skill of SOMA_CLOUD_SKILLS) {
      expect(skill.name).toMatch(/[\u3400-\u9fff]/u)
      expect(skill.name).not.toBe(skill.id)
      expect(skill.description).toMatch(/[\u3400-\u9fff]/u)
      expect(skill.description.trim().length).toBeGreaterThanOrEqual(40)
      expect(skill.description.trim().length).toBeLessThanOrEqual(240)
      expect(skill.description).not.toMatch(
        /^(?:当|如果|在用户|用于|适用于|帮助用户|该技能用于|本技能用于)/u
      )
      expect(skill.useWhen.trim().length).toBeGreaterThan(0)
      expect(skill.useWhen.trim()).not.toBe('>-')
      expect(skill.scope.trim().length).toBeGreaterThan(0)
      expect(skill.requirements.length).toBeGreaterThan(0)
    }
  })

  it('keeps the 37 research groups and the preinstalled filter consistent', () => {
    expect(SOMA_SKILL_GROUPS).toHaveLength(37)
    expect(SOMA_SKILL_NAVIGATION).toHaveLength(38)
    // Four internal runtime Skills are not browsable, so the visible groups sum to 1068 of 1072.
    expect(SOMA_SKILL_GROUPS.reduce((total, group) => total + group.count, 0)).toBe(1068)
    expect(SOMA_SKILL_NAVIGATION.find((entry) => entry.id === 'preinstalled')).toMatchObject({
      type: 'filter',
      count: 21
    })
  })
})
