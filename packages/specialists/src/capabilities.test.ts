import { describe, expect, it } from 'vitest'
import { emptyFullAccessConfig, emptySelectedConfig } from './contracts'
import {
  resolveEffectiveSpecialistSkills,
  resolveSpecialistCapabilities,
  specialistResourceAliases
} from './capabilities'

const base = {
  capabilityMode: 'full' as const,
  fullAccess: emptyFullAccessConfig(),
  selectedCapabilities: emptySelectedConfig()
}

const catalog = {
  skills: [
    { id: 'depmap', frameworkName: 'depmap', available: true },
    { id: 'imported-boltz', frameworkName: 'boltz', available: true },
    { id: 'orphaned', frameworkName: 'orphaned', available: false }
  ],
  connectors: [
    { id: 'gdc', name: 'gdc', available: true },
    { id: 'local-uuid', name: 'my-lab-server', available: true },
    { id: 'offline', name: 'offline', available: false }
  ],
  databases: [
    { id: 'SOMA-DB-0001', connectorId: 'gdc' },
    { id: 'SOMA-DB-0002', connectorId: 'literature' }
  ]
}

describe('specialistResourceAliases', () => {
  it('treats an installed copy and its bundle name as one identity', () => {
    expect(specialistResourceAliases('imported-depmap')).toEqual(['imported-depmap', 'depmap'])
    expect(specialistResourceAliases('depmap')).toEqual(['depmap'])
    expect(specialistResourceAliases('  ')).toEqual([])
  })
})

describe('resolveSpecialistCapabilities', () => {
  it('returns an empty Main scope', () => {
    expect(resolveSpecialistCapabilities(undefined, catalog)).toMatchObject({
      kind: 'main',
      skillIds: [],
      issues: []
    })
  })

  it('resolves selected references through the installed-copy alias', () => {
    const resolved = resolveSpecialistCapabilities(
      {
        ...base,
        capabilityMode: 'selected',
        selectedCapabilities: {
          ...emptySelectedConfig(),
          skillIds: ['depmap', 'boltz'],
          connectorIds: ['my-lab-server']
        }
      },
      catalog
    )
    expect(resolved.skillIds).toEqual(['depmap', 'imported-boltz'])
    expect(resolved.frameworkNames).toEqual(['depmap', 'boltz'])
    expect(resolved.connectorIds).toEqual(['local-uuid'])
    expect(resolved.missingSkillIds).toEqual([])
  })

  it('applies Full-mode exclusions through aliases', () => {
    const resolved = resolveSpecialistCapabilities(
      {
        ...base,
        fullAccess: {
          ...emptyFullAccessConfig(),
          excludedSkillIds: ['boltz'],
          excludedConnectorIds: ['local-uuid']
        }
      },
      catalog
    )
    expect(resolved.skillIds).toEqual(['depmap'])
    expect(resolved.connectorIds).toEqual(['gdc'])
    expect(resolved.issues.map((issue) => issue.code)).toEqual([
      'skill-unavailable',
      'connector-unavailable'
    ])
  })

  it('reports missing and unavailable resources as issues without silently dropping them', () => {
    const resolved = resolveSpecialistCapabilities(
      {
        ...base,
        capabilityMode: 'selected',
        selectedCapabilities: {
          ...emptySelectedConfig(),
          skillIds: ['gone', 'orphaned'],
          connectorIds: ['missing-connector', 'offline']
        },
        databaseIds: ['SOMA-DB-0002', 'SOMA-DB-9999']
      },
      catalog
    )
    expect(resolved.missingSkillIds).toEqual(['gone'])
    expect(resolved.skillIds).toEqual([])
    expect(resolved.missingConnectorIds).toEqual(['missing-connector'])
    expect(resolved.missingDatabaseIds).toEqual(['SOMA-DB-9999'])
    expect(resolved.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'skill-missing',
        'skill-unavailable',
        'connector-missing',
        'connector-unavailable',
        'database-missing',
        'database-connector-missing'
      ])
    )
  })

  it('does not report a database connector that the profile grants', () => {
    const resolved = resolveSpecialistCapabilities(
      {
        ...base,
        capabilityMode: 'selected',
        selectedCapabilities: {
          ...emptySelectedConfig(),
          skillIds: [],
          connectorIds: ['gdc']
        },
        databaseIds: ['SOMA-DB-0001']
      },
      catalog
    )
    expect(resolved.issues).toEqual([])
    expect(resolved.databaseConnectorIds).toEqual(['gdc'])
  })
})

describe('resolveEffectiveSpecialistSkills', () => {
  it('remains a projection over the shared resolver', () => {
    expect(
      resolveEffectiveSpecialistSkills(
        {
          ...base,
          capabilityMode: 'selected',
          selectedCapabilities: { ...emptySelectedConfig(), skillIds: ['depmap', 'gone'] }
        },
        catalog.skills
      )
    ).toEqual({
      kind: 'specialist',
      skillIds: ['depmap'],
      frameworkNames: ['depmap'],
      missingSkillIds: ['gone']
    })
  })
})
