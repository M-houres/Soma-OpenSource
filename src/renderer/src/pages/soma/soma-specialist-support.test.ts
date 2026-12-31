import { describe, expect, it } from 'vitest'

import { SOMA_SPECIALIST_DEPENDENCIES } from './SomaSpecialistDependencyPanel'
import { somaSpecialistSupportLabel, somaSpecialistSupportProfile } from './soma-specialist-support'

describe('Specialist support profiles', () => {
  it('accounts for every declared capability without hiding unverified support', () => {
    let declaredSkills = 0
    let evaluatedSkills = 0
    let executedProfiles = 0

    for (const specialist of SOMA_SPECIALIST_DEPENDENCIES.specialists ?? []) {
      if (!specialist.id) continue
      const profile = somaSpecialistSupportProfile(specialist.id)
      expect(profile, specialist.id).toBeDefined()
      declaredSkills += (specialist.skillIds?.length ?? 0) + (specialist.localSkillIds?.length ?? 0)
      evaluatedSkills += profile!.total
      expect(
        profile!.executed +
          profile!.staticChecked +
          profile!.referenceOnly +
          profile!.dependencyBlocked +
          profile!.unverified
      ).toBe(profile!.total)
      if (somaSpecialistSupportLabel(profile!) === 'executed') executedProfiles += 1
    }

    expect(evaluatedSkills).toBe(declaredSkills)
    expect(executedProfiles).toBeGreaterThan(0)
  })

  it('does not label blocked or unverified capabilities as reference-led', () => {
    expect(
      somaSpecialistSupportLabel({
        total: 2,
        executed: 0,
        staticChecked: 0,
        referenceOnly: 0,
        dependencyBlocked: 1,
        unverified: 1
      })
    ).toBe('unverified')
  })
})
