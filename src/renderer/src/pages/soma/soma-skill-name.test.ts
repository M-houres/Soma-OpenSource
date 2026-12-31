import { describe, expect, it } from 'vitest'

import type { SkillView } from '../../../../shared/settings'

import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { presentSomaSkillName } from './soma-skill-name'

const skill = (id: string, displayName: string): SkillView => ({
  id,
  name: id,
  displayName,
  description: 'fixture',
  source: 'imported',
  updatedAt: '2026-01-01T00:00:00.000Z',
  enabled: true
})

describe('presentSomaSkillName', () => {
  it('uses the Cloud catalog Chinese name for an imported Skill', () => {
    const cloudSkill = SOMA_CLOUD_SKILLS[0]!
    expect(presentSomaSkillName(skill(`imported-${cloudSkill.id}`, 'Internal English name'))).toBe(
      cloudSkill.name
    )
  })

  it('keeps the native display name when no generated name exists', () => {
    expect(presentSomaSkillName(skill('custom-skill', '自定义技能'))).toBe('自定义技能')
  })

  it('resolves a retired cloud ID to the renamed Skill name', () => {
    const renamed = SOMA_CLOUD_SKILLS.find(
      (candidate) => 'legacyId' in candidate && candidate.legacyId
    )!
    const legacyId = (renamed as { legacyId: string }).legacyId

    expect(presentSomaSkillName(skill(`imported-${legacyId}`, 'Retired English name'))).toBe(
      renamed.name
    )
  })
})
