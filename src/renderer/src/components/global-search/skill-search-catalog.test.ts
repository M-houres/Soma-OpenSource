import { describe, expect, it } from 'vitest'

import { SOMA_BUNDLED_SKILLS } from '@/pages/soma/resource-catalog'
import { SOMA_PREINSTALLED_SKILL_ID_SET } from '@/pages/soma/soma-skill-group-catalog'

import { searchSomaSkills } from './skill-search-catalog'

// Global search must describe the same installable surface as the Skills library. The 553
// on-demand library Skills are published to Soma Cloud, so their rows and deep links belong to the
// Marketplace; only the preinstalled Skills are shipped inside the app.
describe('skill search catalog', () => {
  it('routes an on-demand library Skill to its Marketplace card', () => {
    const onDemand = SOMA_BUNDLED_SKILLS[0]!
    expect(SOMA_PREINSTALLED_SKILL_ID_SET.has(onDemand.id.toLowerCase())).toBe(false)

    const result = searchSomaSkills(onDemand.id).find((item) => item.id === onDemand.id)

    expect(result?.origin).toBe('marketplace')
    expect(result?.detailKey).toBe(`marketplace:${onDemand.id}`)
  })

  it('keeps a preinstalled Skill inside the bundled catalog', () => {
    const preinstalledId = [...SOMA_PREINSTALLED_SKILL_ID_SET][0]!

    const result = searchSomaSkills(preinstalledId).find((item) => item.id === preinstalledId)

    expect(result?.origin).toBe('bundled')
    expect(result?.detailKey).toBe(`bundled:${preinstalledId}`)
  })
})
