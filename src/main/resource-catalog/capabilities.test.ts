import { describe, expect, it } from 'vitest'
import type { SpecialistView } from '@aipoch/specialists'
import { OLD_TO_NEW } from '../../shared/soma-skill-id-aliases.generated'
import type { StoredConnectors, StoredCustomMcpServer } from '../settings/types'
import {
  projectSpecialistCapabilityCatalog,
  resolveSpecialistRuntimeCapabilities,
  type SpecialistResourceSettings
} from './capabilities'

const customServer = (id: string, name: string): StoredCustomMcpServer => ({
  id,
  name,
  displayName: name,
  transport: 'stdio',
  command: 'node',
  enabled: true
})

const settings = (options: {
  skills?: Array<{ id: string; frameworkName: string }>
  customServers?: StoredCustomMcpServer[]
  disabledConnectorIds?: string[]
  provisioned?: string[]
}): SpecialistResourceSettings => ({
  listSpecialistSkillCatalog: async () =>
    (options.skills ?? []).map((skill) => ({
      ...skill,
      displayName: skill.frameworkName,
      source: 'featured',
      mainEnabled: true,
      available: true
    })),
  getConnectors: async (): Promise<StoredConnectors> => ({
    enabledIds: [],
    autoAllowIds: [],
    disabledConnectorIds: options.disabledConnectorIds ?? [],
    customMcpServers: options.customServers ?? []
  }),
  provisionedConnectorSkillNames: async () => options.provisioned ?? []
})

const profile = (overrides: Partial<SpecialistView> = {}): SpecialistView =>
  ({
    id: 'example',
    name: 'EXAMPLE',
    description: '',
    systemPrompt: '',
    enabled: true,
    capabilityMode: 'selected',
    fullAccess: { excludedSkillIds: [], excludedConnectorIds: [], connectorTools: [] },
    selectedCapabilities: { skillIds: [], connectorIds: [], connectorTools: [] },
    revision: 1,
    ...overrides
  }) as SpecialistView

describe('projectSpecialistCapabilityCatalog', () => {
  it('projects skills, bundled Connectors, custom Connectors, and curated sources together', async () => {
    const projection = await projectSpecialistCapabilityCatalog(
      settings({
        skills: [{ id: 'depmap', frameworkName: 'depmap' }],
        customServers: [customServer('local-uuid', 'my-lab-server')]
      })
    )
    expect(projection.catalog.skills.map((skill) => skill.id)).toEqual(['depmap'])
    expect(projection.catalog.connectors?.map((entry) => entry.name)).toEqual(
      expect.arrayContaining(['gdc', 'my-lab-server'])
    )
    expect(projection.catalog.databases?.length).toBeGreaterThan(100)
    expect(projection.publicConnectorNameByLocalId.get('local-uuid')).toBe('my-lab-server')
  })

  it('marks disabled bundled Connectors and disabled custom Connectors unavailable', async () => {
    const projection = await projectSpecialistCapabilityCatalog(
      settings({
        disabledConnectorIds: ['gdc'],
        customServers: [{ ...customServer('local-uuid', 'my-lab-server'), enabled: false }]
      })
    )
    expect(
      projection.catalog.connectors?.find((connector) => connector.id === 'gdc')?.available
    ).toBe(false)
    expect(
      projection.catalog.connectors?.find((connector) => connector.id === 'local-uuid')?.available
    ).toBe(false)
  })

  it('degrades to profile-only Connector filtering when the Connector store is unavailable', async () => {
    const broken: SpecialistResourceSettings = {
      ...settings({}),
      getConnectors: async () => Promise.reject(new Error('damaged')),
      provisionedConnectorSkillNames: async () => ['mcp-gdc', 'mcp-literature']
    }
    const projection = await projectSpecialistCapabilityCatalog(broken)
    expect(projection.catalog.connectors).toBeUndefined()
    const resolved = await resolveSpecialistRuntimeCapabilities(
      broken,
      profile({
        selectedCapabilities: { skillIds: [], connectorIds: ['gdc'], connectorTools: [] }
      })
    )
    expect(resolved.connectorSkillNames).toEqual(['mcp-gdc'])
  })
})

describe('resolveSpecialistRuntimeCapabilities', () => {
  const base = settings({
    skills: [
      { id: 'depmap', frameworkName: 'depmap' },
      { id: 'imported-boltz', frameworkName: 'boltz' }
    ],
    customServers: [customServer('local-uuid', 'my-lab-server')],
    provisioned: ['mcp-gdc', 'mcp-literature', 'mcp-my-lab-server']
  })

  it('resolves installed-copy aliases and keeps only granted Connector Skills', async () => {
    const resolved = await resolveSpecialistRuntimeCapabilities(
      base,
      profile({
        selectedCapabilities: {
          skillIds: ['boltz'],
          connectorIds: ['local-uuid'],
          connectorTools: []
        }
      })
    )
    expect(resolved.resolution.skillIds).toEqual(['imported-boltz'])
    expect(resolved.resolution.connectorIds).toEqual(['local-uuid'])
    expect(resolved.connectorSkillNames).toEqual(['mcp-my-lab-server'])
  })

  it('reports unavailable Connectors instead of granting them to the runtime', async () => {
    const resolved = await resolveSpecialistRuntimeCapabilities(
      settings({
        disabledConnectorIds: ['gdc'],
        provisioned: ['mcp-gdc', 'mcp-literature']
      }),
      profile({
        selectedCapabilities: {
          skillIds: [],
          connectorIds: ['gdc'],
          connectorTools: []
        }
      })
    )
    expect(resolved.resolution.connectorIds).toEqual([])
    expect(resolved.connectorSkillNames).toEqual([])
    expect(resolved.resolution.issues).toContainEqual({
      code: 'connector-unavailable',
      resource: 'connector',
      id: 'gdc'
    })
  })

  it('applies Full-mode Connector exclusions by public name and local id', async () => {
    const resolved = await resolveSpecialistRuntimeCapabilities(
      base,
      profile({
        capabilityMode: 'full',
        fullAccess: {
          excludedSkillIds: [],
          excludedConnectorIds: ['my-lab-server'],
          connectorTools: []
        }
      })
    )
    expect(resolved.connectorSkillNames).toEqual(['mcp-gdc', 'mcp-literature'])
  })

  it('resolves a persisted retired Skill ID against the currently installed copy', async () => {
    const [legacyId, currentId] = Object.entries(OLD_TO_NEW)[0]!
    const resolved = await resolveSpecialistRuntimeCapabilities(
      settings({ skills: [{ id: currentId, frameworkName: currentId }] }),
      profile({
        selectedCapabilities: { skillIds: [legacyId], connectorIds: [], connectorTools: [] }
      })
    )

    expect(resolved.resolution.skillIds).toEqual([currentId])
    expect(resolved.resolution.missingSkillIds).toEqual([])
  })
})
