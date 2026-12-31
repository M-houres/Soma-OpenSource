import { describe, expect, it } from 'vitest'

import { extendSomaSkillGroupsWithMembers } from './soma-skill-group-membership'
import {
  findSomaSkillGroupForSkillId,
  SOMA_SKILL_GROUPS,
  type SomaSkillGroupDefinition
} from './soma-skill-group-catalog'
import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { findSomaSkillUniverseEntry } from './soma-skill-universe'

const group = (id: string, skillIds: readonly string[]): SomaSkillGroupDefinition => ({
  id,
  name: id,
  description: id,
  category: '测序与组学',
  count: skillIds.length,
  local: 0,
  cloud: skillIds.length,
  preinstalled: 0,
  skillIds
})

describe('extendSomaSkillGroupsWithMembers', () => {
  it('adds a newly published Skill to the group the signed catalog assigned', () => {
    const groups = [group('genomics', ['known-skill'])]
    const extended = extendSomaSkillGroupsWithMembers(groups, [
      { id: 'new-skill', groupId: 'genomics' }
    ])

    expect(extended[0]).toMatchObject({
      id: 'genomics',
      count: 2,
      skillIds: ['known-skill', 'new-skill']
    })
  })

  it('does not duplicate a packaged Skill or file a personal Skill', () => {
    const groups = [group('genomics', ['known-skill'])]
    const extended = extendSomaSkillGroupsWithMembers(groups, [
      { id: 'known-skill', groupId: 'genomics' },
      { id: 'imported-known-skill', groupId: 'genomics' },
      { id: 'my-skill', groupId: 'genomics', personal: true }
    ])

    expect(extended).toBe(groups)
    expect(extended[0]?.skillIds).toEqual(['known-skill'])
  })

  it('ignores a group id the packaged taxonomy does not know', () => {
    const groups = [group('genomics', ['known-skill'])]
    const extended = extendSomaSkillGroupsWithMembers(groups, [
      { id: 'orphan-skill', groupId: 'unknown-group' }
    ])

    expect(extended).toBe(groups)
  })

  it('files a retired marketplace ID under its canonical packaged Skill', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill)
    if (!renamed || !('legacyId' in renamed)) throw new Error('Expected a renamed Skill fixture.')
    const packaged = SOMA_SKILL_GROUPS.find((candidate) =>
      (candidate.skillIds as readonly string[]).includes(renamed.id)
    )!
    const stripped: SomaSkillGroupDefinition = {
      ...packaged,
      count: packaged.count - 1,
      skillIds: packaged.skillIds.filter((id) => id !== renamed.id)
    }
    const extended = extendSomaSkillGroupsWithMembers([stripped], [{ id: renamed.legacyId }])

    expect(extended[0]?.skillIds).toContain(renamed.id)
    expect(extended[0]?.skillIds).not.toContain(renamed.legacyId)
  })

  it('does not re-add a Skill the signed catalog retired from its group', () => {
    const groups = [group('genomics', ['known-skill'])]
    const extended = extendSomaSkillGroupsWithMembers(
      groups,
      [{ id: 'retired-skill', groupId: 'genomics' }],
      ['retired-skill']
    )

    expect(extended).toBe(groups)
  })

  it('resolves retired IDs in packaged group and universe lookups', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId)
    if (!renamed || !('legacyId' in renamed)) throw new Error('Expected a renamed Skill fixture.')

    expect(findSomaSkillGroupForSkillId(renamed.legacyId)?.id).toBe(
      findSomaSkillGroupForSkillId(renamed.id)?.id
    )
    expect(findSomaSkillUniverseEntry(renamed.legacyId)?.id).toBe(renamed.id)
    expect(findSomaSkillUniverseEntry(`imported-${renamed.legacyId}`)?.id).toBe(renamed.id)
  })
})
