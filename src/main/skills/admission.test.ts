import { describe, expect, it } from 'vitest'

import {
  evaluateSkillAdmission,
  type SkillAdmissionCatalogEntry,
  type SpecialistAdmission
} from './admission'

const catalog: SkillAdmissionCatalogEntry[] = [
  { id: 'enabled-skill', frameworkName: 'enabled-skill', available: true, mainEnabled: true },
  { id: 'disabled-skill', frameworkName: 'disabled-skill', available: true, mainEnabled: false },
  { id: 'broken-skill', frameworkName: 'broken-skill', available: false, mainEnabled: true }
]

const specialist: SpecialistAdmission = {
  kind: 'available',
  id: 'expert-1',
  scope: {
    specialistId: 'expert-1',
    skillIds: ['disabled-skill'],
    frameworkNames: ['disabled-skill'],
    missingSkillIds: []
  }
}

describe('evaluateSkillAdmission', () => {
  it('rejects an unknown Main-Agent Skill as not found', () => {
    expect(evaluateSkillAdmission({ selectedSkillIds: ['missing-skill'], catalog })).toMatchObject({
      ok: false,
      issue: { code: 'skill_not_found', skillIds: ['missing-skill'] }
    })
  })

  it('rejects a Main-Agent-disabled Skill instead of silently force-loading it', () => {
    expect(evaluateSkillAdmission({ selectedSkillIds: ['disabled-skill'], catalog })).toMatchObject(
      {
        ok: false,
        issue: { code: 'skill_not_available', skillIds: ['disabled-skill'] }
      }
    )
  })

  it('allows an Expert to force-load a Skill disabled for the Main Agent', () => {
    expect(
      evaluateSkillAdmission({
        selectedSkillIds: ['disabled-skill'],
        specialist,
        catalog
      })
    ).toEqual({
      ok: true,
      selectedSkillIds: ['disabled-skill'],
      forcedSkillIds: ['disabled-skill'],
      specialistId: 'expert-1'
    })
  })

  it('rejects a Skill outside the active Expert scope', () => {
    expect(
      evaluateSkillAdmission({
        selectedSkillIds: ['enabled-skill'],
        specialist,
        catalog
      })
    ).toMatchObject({
      ok: false,
      issue: { code: 'skill_not_allowed', skillIds: ['enabled-skill'], specialistId: 'expert-1' }
    })
  })

  it('reports an unavailable Expert before inspecting its Skill ids', () => {
    expect(
      evaluateSkillAdmission({
        selectedSkillIds: ['enabled-skill'],
        specialist: {
          kind: 'unavailable',
          message: 'The bound Expert is unavailable.',
          reason: 'disabled',
          specialistId: 'expert-1'
        },
        catalog
      })
    ).toMatchObject({
      ok: false,
      issue: { code: 'specialist_unavailable', reason: 'disabled', specialistId: 'expert-1' }
    })
  })

  it('resolves a current installation through a legacy Skill id alias', () => {
    expect(
      evaluateSkillAdmission({ selectedSkillIds: ['imported-enabled-skill'], catalog })
    ).toEqual({
      ok: true,
      selectedSkillIds: ['enabled-skill'],
      forcedSkillIds: []
    })
  })

  it('rejects an unprovisioned Connector Skill instead of dropping it', () => {
    expect(
      evaluateSkillAdmission({
        selectedSkillIds: ['mcp-missing-connector'],
        catalog,
        connectorSkillNames: []
      })
    ).toMatchObject({
      ok: false,
      issue: { code: 'skill_not_available', skillIds: ['mcp-missing-connector'] }
    })
  })

  it('rejects Skills for non-primary sessions', () => {
    expect(
      evaluateSkillAdmission({
        role: 'secondary',
        selectedSkillIds: ['enabled-skill'],
        catalog
      })
    ).toMatchObject({ ok: false, issue: { code: 'skill_not_allowed' } })
  })

  it('enforces an installed Skill versionRange against the host app version', () => {
    const versionedCatalog: SkillAdmissionCatalogEntry[] = [
      {
        id: 'versioned-skill',
        frameworkName: 'versioned-skill',
        available: true,
        mainEnabled: true,
        versionRange: '>=4.6.0 <5.0.0'
      }
    ]

    expect(
      evaluateSkillAdmission({
        selectedSkillIds: ['versioned-skill'],
        catalog: versionedCatalog,
        appVersion: '4.6.12'
      })
    ).toMatchObject({ ok: true, selectedSkillIds: ['versioned-skill'] })
    expect(
      evaluateSkillAdmission({
        selectedSkillIds: ['versioned-skill'],
        catalog: versionedCatalog,
        appVersion: '5.0.0'
      })
    ).toMatchObject({
      ok: false,
      issue: { code: 'skill_not_available', skillIds: ['versioned-skill'] }
    })
    expect(
      evaluateSkillAdmission({
        selectedSkillIds: ['versioned-skill'],
        catalog: versionedCatalog
      })
    ).toMatchObject({
      ok: false,
      issue: { code: 'skill_not_available', skillIds: ['versioned-skill'] }
    })
  })
})
