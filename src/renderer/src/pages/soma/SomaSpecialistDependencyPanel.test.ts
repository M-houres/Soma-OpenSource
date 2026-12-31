import { describe, expect, it } from 'vitest'

import {
  buildInstalledSomaSpecialistDependencyView,
  buildSomaSpecialistDependencyView,
  findSomaSpecialistDependency,
  normalizeSomaSpecialistDependencies,
  SOMA_SPECIALIST_DEPENDENCIES
} from './SomaSpecialistDependencyPanel'

describe('Specialist dependency data', () => {
  it('reads all 38 bundled Specialists from dependencies.json', () => {
    expect(SOMA_SPECIALIST_DEPENDENCIES.specialists).toHaveLength(38)
  })

  it('reports the audited counts and missing items for a real Specialist', () => {
    const record = findSomaSpecialistDependency(
      SOMA_SPECIALIST_DEPENDENCIES,
      'auto-research-specialist'
    )
    expect(record).toBeDefined()
    expect(record?.localSkillIds).toHaveLength(21)
    const view = buildSomaSpecialistDependencyView({
      record,
      installedSkillIds: new Set(),
      connectedConnectorIds: new Set()
    })
    expect(view.skillTotal).toBe(27)
    expect(view.localSkillTotal).toBe(21)
    expect(view.connectorTotal).toBe(24)
    expect(view.missingSkillIds).toHaveLength(6)
    expect(view.requiredConnectorIds).toEqual([])
    expect(view.missingConnectorIds).toEqual([])
    expect(view.missingOptionalConnectorIds).toHaveLength(24)
  })

  it('does not list Specialist-owned Skills as missing and clears installed dependencies', () => {
    const record = findSomaSpecialistDependency(
      SOMA_SPECIALIST_DEPENDENCIES,
      'auto-research-specialist'
    )
    const allSkills = new Set((record?.skillIds ?? []).map((id) => `imported-${id}`))
    const view = buildSomaSpecialistDependencyView({
      record,
      installedSkillIds: allSkills,
      connectedConnectorIds: new Set(record?.connectorIds ?? [])
    })
    expect(view.missingSkillIds).toEqual([])
    expect(view.missingConnectorIds).toEqual([])
    for (const localSkillId of record?.localSkillIds ?? []) {
      expect(view.missingSkillIds).not.toContain(localSkillId)
    }
  })

  it('degrades gracefully when the dependency document or its fields are missing', () => {
    expect(normalizeSomaSpecialistDependencies(undefined)).toEqual({ specialists: [] })
    expect(normalizeSomaSpecialistDependencies({ specialists: 'nope' })).toEqual({
      specialists: []
    })
    expect(normalizeSomaSpecialistDependencies({ specialists: [null, { id: '' }] })).toEqual({
      specialists: []
    })
    const empty = buildSomaSpecialistDependencyView({
      installedSkillIds: new Set(),
      connectedConnectorIds: new Set()
    })
    expect(empty).toMatchObject({
      skillTotal: 0,
      connectorTotal: 0,
      missingSkillIds: [],
      missingConnectorIds: [],
      hasDependencyData: false
    })
  })

  it('falls back to the Specialist capability lists when dependency fields are absent', () => {
    const record = normalizeSomaSpecialistDependencies({
      specialists: [{ id: 'custom-experts', skillIds: ['alpha', 'beta'] }]
    }).specialists?.[0]
    const view = buildSomaSpecialistDependencyView({
      record,
      fallbackConnectorIds: ['pubmed'],
      ownedSkillIds: ['beta'],
      installedSkillIds: new Set(),
      connectedConnectorIds: new Set()
    })
    expect(view.skillTotal).toBe(2)
    expect(view.localSkillTotal).toBe(1)
    expect(view.connectorTotal).toBe(1)
    expect(view.missingSkillIds).toEqual(['alpha'])
    expect(view.missingConnectorIds).toEqual(['pubmed'])
  })

  it('only blocks readiness on required Connectors', () => {
    const record = normalizeSomaSpecialistDependencies({
      specialists: [
        {
          id: 'required-optional',
          skillIds: [],
          connectorIds: ['pubmed', 'research-browser'],
          requiredConnectorIds: ['research-browser'],
          optionalConnectorIds: ['pubmed']
        }
      ]
    }).specialists?.[0]
    const view = buildSomaSpecialistDependencyView({
      record,
      installedSkillIds: new Set(),
      connectedConnectorIds: new Set()
    })
    expect(view.missingConnectorIds).toEqual(['research-browser'])
    expect(view.missingOptionalConnectorIds).toEqual(['pubmed'])
  })

  it('checks the installed expert effective scope instead of every package Skill', () => {
    const full = buildInstalledSomaSpecialistDependencyView({
      specialist: {
        id: 'full-access',
        capabilityMode: 'full',
        ownedSkillIds: [],
        selectedCapabilities: { skillIds: [], connectorIds: [] }
      },
      installedSkillIds: new Set(),
      connectedConnectorIds: new Set()
    })
    expect(full.missingSkillIds).toEqual([])
    expect(full.missingConnectorIds).toEqual([])

    const selected = buildInstalledSomaSpecialistDependencyView({
      specialist: {
        id: 'selected-access',
        capabilityMode: 'selected',
        ownedSkillIds: ['bundled-skill'],
        selectedCapabilities: {
          skillIds: ['bundled-skill', 'missing-skill'],
          connectorIds: ['pubmed']
        }
      },
      installedSkillIds: new Set(),
      connectedConnectorIds: new Set()
    })
    expect(selected.missingSkillIds).toEqual(['missing-skill'])
    expect(selected.missingOptionalConnectorIds).toEqual(['pubmed'])
  })
})
