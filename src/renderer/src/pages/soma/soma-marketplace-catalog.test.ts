import { describe, expect, it } from 'vitest'

import type { SkillMarketplaceEntry } from '../../../../shared/skill-marketplace'
import {
  mergeSomaMarketplaceSkills,
  SOMA_DISCOVERABLE_MARKETPLACE_SKILLS,
  type SomaMarketplaceSkill
} from './soma-marketplace-catalog'
import { SOMA_GROUP_HINTS, SOMA_SKILL_GROUPS } from './soma-skill-group-catalog'
import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { isSomaQuarantinedSkill } from '../../../../shared/soma-skill-quarantine'
import { isSomaMarketplaceSkillExcluded } from '../../../../shared/soma-skill-curation'

const marketplaceEntry = (
  skill: SomaMarketplaceSkill,
  overrides: Partial<SkillMarketplaceEntry> = {}
): SkillMarketplaceEntry => ({
  id: skill.id,
  displayName: skill.englishName,
  summary: skill.description,
  category: 'Data Analysis',
  version: '1.0.0',
  publisher: { name: 'Soma', url: 'https://soma.restin.top' },
  source: {
    repository: 'https://github.com/a-houres/Soma',
    commit: 'a'.repeat(40),
    path: `skills/${skill.id}`
  },
  license: 'MIT',
  ...overrides
})

describe('Soma marketplace projection', () => {
  it('can infer every published group from newly published Skill text', () => {
    const inferable = new Set(SOMA_GROUP_HINTS.map(([, groupId]) => groupId))
    for (const group of SOMA_SKILL_GROUPS) {
      expect(inferable.has(group.id), `missing hint for ${group.id}`).toBe(true)
    }
  })

  it('projects the Cloud catalog and drops quarantined or excluded Skills', () => {
    expect(SOMA_DISCOVERABLE_MARKETPLACE_SKILLS).toHaveLength(SOMA_CLOUD_SKILLS.length)
    expect(
      SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.some((skill) => isSomaQuarantinedSkill(skill.id))
    ).toBe(false)
    expect(
      SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.some((skill) => isSomaMarketplaceSkillExcluded(skill.id))
    ).toBe(false)
  })

  it('uses signed remote versions and exposes newly published Skills before an app release', () => {
    const curated = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS[0]!
    const entry = {
      id: curated.id,
      displayName: curated.englishName,
      summary: curated.description,
      category: 'Data Analysis' as const,
      version: '9.8.7',
      publisher: { name: 'Soma', url: 'https://soma.restin.top' },
      source: {
        repository: 'https://github.com/a-houres/Soma',
        commit: 'a'.repeat(40),
        path: `skills/${curated.id}`
      },
      license: 'MIT'
    }
    const merged = mergeSomaMarketplaceSkills([
      entry,
      {
        ...entry,
        id: 'newly-published-skill',
        displayName: '新发布科研技能',
        summary: '无需更新桌面版本即可发现的已验证技能。',
        version: '1.2.3'
      }
    ])

    expect(merged.find((skill) => skill.id === curated.id)?.version).toBe('9.8.7')
    expect(merged.find((skill) => skill.id === 'newly-published-skill')).toMatchObject({
      name: '新发布科研技能',
      description: '无需更新桌面版本即可发现的已验证技能。',
      version: '1.2.3',
      domainId: 'methods'
    })
    expect(merged.find((skill) => skill.id === 'newly-published-skill')).toMatchObject({
      subjectId: 'compute-environment-reproducibility',
      groupId: 'compute-environment-reproducibility'
    })
    expect(merged.some((skill) => skill.subjectId === 'other')).toBe(false)
    expect(merged.some((skill) => skill.directionId === 'pending')).toBe(false)
  })

  it('refreshes the Soma presentation of a known Skill without changing its taxonomy', () => {
    const curated = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS[0]!
    const merged = mergeSomaMarketplaceSkills([
      {
        id: curated.id,
        displayName: '更新后的技能名',
        summary: '更新后的技能说明。',
        category: 'Data Analysis',
        version: '2.0.0',
        publisher: { name: 'Soma', url: 'https://soma.restin.top' },
        source: {
          repository: 'https://github.com/a-houres/Soma',
          commit: 'b'.repeat(40),
          path: `skills/${curated.id}`
        },
        license: 'Apache-2.0'
      }
    ])

    expect(merged.find((skill) => skill.id === curated.id)).toMatchObject({
      name: '更新后的技能名',
      description: '更新后的技能说明。',
      version: '2.0.0',
      license: 'Apache-2.0',
      subjectId: curated.subjectId,
      directionId: curated.directionId
    })
  })

  it('resolves a signed catalog that still publishes a retired Skill ID', () => {
    const renamed = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.find((skill) => skill.legacyId)!
    const legacyEntry = marketplaceEntry(renamed, {
      id: renamed.legacyId!,
      displayName: '旧 ID 发布名',
      summary: '云端仍用旧 ID 发布这个技能。',
      version: '4.4.4'
    })
    const merged = mergeSomaMarketplaceSkills([legacyEntry])

    expect(merged.find((skill) => skill.id === renamed.id)).toMatchObject({
      name: '旧 ID 发布名',
      version: '4.4.4',
      marketplaceId: renamed.legacyId
    })
    expect(merged.some((skill) => skill.id === renamed.legacyId)).toBe(false)
    expect(merged.filter((skill) => skill.legacyId === renamed.legacyId)).toHaveLength(1)
  })

  it('marks packaged Skills that a complete signed catalog no longer publishes', () => {
    const base = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.slice(0, 4)
    const merged = mergeSomaMarketplaceSkills(
      base.slice(0, 2).map((skill) => marketplaceEntry(skill)),
      base
    )

    expect(merged.find((skill) => skill.id === base[0]!.id)?.available).toBe(true)
    expect(merged.find((skill) => skill.id === base[1]!.id)?.available).toBe(true)
    expect(merged.find((skill) => skill.id === base[2]!.id)?.available).toBe(false)
    expect(merged.find((skill) => skill.id === base[3]!.id)?.available).toBe(false)
  })

  it('does not treat unrelated catalog entries as coverage of the packaged set', () => {
    const base = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.slice(0, 4)
    const unrelated = Array.from({ length: 8 }, (_, index) => {
      const id = `unrelated-catalog-entry-${index}`
      return marketplaceEntry({ ...base[0]!, id, englishName: id })
    })
    const merged = mergeSomaMarketplaceSkills(unrelated, base)

    const packaged = merged.filter((skill) => base.some((entry) => entry.id === skill.id))
    expect(packaged).toHaveLength(base.length)
    expect(packaged.every((skill) => skill.available !== false)).toBe(true)
  })
})
