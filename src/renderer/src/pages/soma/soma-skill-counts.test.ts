import { describe, expect, it } from 'vitest'

import coreSkillIds from '../../../../shared/soma-skill-core-ids.json'
import { buildSomaSkillCounts, countMissingInstallableGroupSkills } from './soma-skill-counts'
import {
  SOMA_GROUPED_SKILL_ID_SET,
  SOMA_PREINSTALLED_SKILL_ID_SET,
  SOMA_SKILL_GROUPS
} from './soma-skill-group-catalog'

const total = SOMA_GROUPED_SKILL_ID_SET.size
const preinstalled = SOMA_PREINSTALLED_SKILL_ID_SET.size
const packages = SOMA_SKILL_GROUPS.length

describe('buildSomaSkillCounts', () => {
  it('reports the official catalog and keeps the legacy community market separate', () => {
    expect(buildSomaSkillCounts([])).toEqual({
      total,
      preinstalled,
      packages,
      installed: 0,
      available: total,
      personal: 0,
      discoverable: total,
      community: 0
    })

    expect(
      buildSomaSkillCounts([], [{ id: 'community-one' }, { id: 'community-two' }])
    ).toMatchObject({ total, discoverable: total, community: 2 })
  })

  it('reports preinstalled Skills that are visible in the library', () => {
    const counts = buildSomaSkillCounts(coreSkillIds.map((id) => ({ id, name: id })))

    expect(counts).toEqual({
      total,
      preinstalled,
      packages,
      installed: preinstalled,
      available: total - preinstalled,
      personal: 0,
      discoverable: total,
      community: 0
    })
  })

  it('moves on-demand Skills from available to installed without changing the official total', () => {
    const onDemand = ['alphagenome', 'arboreto']
    const counts = buildSomaSkillCounts([
      { id: onDemand[0], name: 'Display name only' },
      { id: `imported-${onDemand[1]}`, name: 'Imported display name' }
    ])

    expect(counts).toEqual({
      total,
      preinstalled,
      packages,
      installed: 2,
      available: total - 2,
      personal: 0,
      discoverable: total,
      community: 0
    })
  })

  it('keeps personally installed Skills visible without inflating the official catalog', () => {
    const counts = buildSomaSkillCounts([{ id: 'personal-skill', name: 'Personal Skill' }])

    expect(counts).toMatchObject({
      total,
      installed: 0,
      available: total,
      personal: 1,
      discoverable: total + 1
    })
  })

  it('recomputes totals from a hot-updated Skill grouping', () => {
    expect(buildSomaSkillCounts([], [], [{ skillIds: ['new-skill'] }])).toMatchObject({
      total: 1,
      packages: 1,
      available: 1,
      discoverable: 1
    })
  })

  it('counts only installable catalog entries as missing from a package', () => {
    expect(
      countMissingInstallableGroupSkills(
        ['installed-skill', 'missing-skill', 'preinstalled-only'],
        ['installed-skill', 'missing-skill'],
        ['installed-skill']
      )
    ).toBe(1)
    expect(
      countMissingInstallableGroupSkills(
        ['installed-skill', 'preinstalled-only'],
        ['installed-skill'],
        ['imported-installed-skill']
      )
    ).toBe(0)
  })
})
