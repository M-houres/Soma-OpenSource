import type { SpecialistView } from '@aipoch/specialists'
import { SpecialistReferenceError } from '@aipoch/specialists'
import { describe, expect, it, vi } from 'vitest'

import { resolveSpecialistAdmission } from './run-admission'
import type { SpecialistService } from './service'
import type { StoredConnectors, StoredCustomMcpServer } from '../settings/types'

const profile = (overrides: Partial<SpecialistView> = {}): SpecialistView =>
  ({
    id: 'expert-1',
    name: 'EXPERT_ONE',
    displayName: 'Expert One',
    description: '',
    enabled: true,
    setupPending: false,
    capabilityMode: 'selected',
    fullAccess: { excludedSkillIds: [], excludedConnectorIds: [], excludedDatabaseIds: [] },
    selectedCapabilities: { skillIds: ['installed-skill'], connectorIds: [], connectorTools: [] },
    ownedSkillIds: [],
    revision: 1,
    packageVersion: '1.0.0',
    origin: 'local',
    ...overrides
  }) as SpecialistView

const settings = (
  skills: Array<{ id: string; frameworkName: string }>,
  connectors: {
    disabledConnectorIds?: string[]
    customMcpServers?: StoredCustomMcpServer[]
    provisioned?: string[]
  } = {}
) => ({
  listSpecialistSkillCatalog: vi.fn(async () =>
    skills.map((skill) => ({
      ...skill,
      displayName: skill.frameworkName,
      source: 'bundled',
      mainEnabled: false,
      available: true
    }))
  ),
  getConnectors: vi.fn(async (): Promise<StoredConnectors> => ({
    enabledIds: [],
    autoAllowIds: [],
    disabledConnectorIds: connectors.disabledConnectorIds ?? [],
    customMcpServers: connectors.customMcpServers ?? []
  })),
  provisionedConnectorSkillNames: vi.fn(async () => connectors.provisioned ?? [])
})

describe('resolveSpecialistAdmission', () => {
  it('turns a disabled Expert into a structured unavailable result', async () => {
    const disabled = profile({ enabled: false })
    const service = {
      resolveRunnableByReference: vi.fn(async () => {
        throw new SpecialistReferenceError('unavailable', 'Requested Specialist is unavailable.')
      }),
      listCatalog: vi.fn(async () => [disabled])
    } as unknown as SpecialistService

    await expect(
      resolveSpecialistAdmission(service, settings([]), 'expert-1')
    ).resolves.toMatchObject({ kind: 'unavailable', reason: 'disabled', specialistId: 'expert-1' })
  })

  it('classifies a corrupt Expert by its catalog entry instead of reporting not found', async () => {
    const corrupt = profile()
    const service = {
      resolveRunnableByReference: vi.fn(async () => {
        throw new SpecialistReferenceError('unknown', 'Requested Specialist is unknown.')
      }),
      listCatalog: vi.fn(async () => [corrupt])
    } as unknown as SpecialistService

    await expect(
      resolveSpecialistAdmission(service, settings([]), 'expert-1')
    ).resolves.toMatchObject({ kind: 'unavailable', reason: 'corrupt', specialistId: 'expert-1' })
  })

  it('returns the installed subset when only some assigned Skills are missing', async () => {
    const selected = profile({
      selectedCapabilities: {
        skillIds: ['installed-skill', 'missing-skill'],
        connectorIds: [],
        connectorTools: []
      }
    })
    const service = {
      resolveRunnableByReference: vi.fn(async () => selected),
      listCatalog: vi.fn(async () => [selected])
    } as unknown as SpecialistService

    await expect(
      resolveSpecialistAdmission(
        service,
        settings([{ id: 'installed-skill', frameworkName: 'installed-skill' }]),
        'expert-1'
      )
    ).resolves.toMatchObject({
      kind: 'available',
      scope: {
        skillIds: ['installed-skill'],
        missingSkillIds: ['missing-skill']
      }
    })
  })

  it('refuses to run an Expert when none of its assigned Skills are installed', async () => {
    const selected = profile({
      selectedCapabilities: {
        skillIds: ['missing-skill'],
        connectorIds: [],
        connectorTools: []
      }
    })
    const service = {
      resolveRunnableByReference: vi.fn(async () => selected),
      listCatalog: vi.fn(async () => [selected])
    } as unknown as SpecialistService

    await expect(
      resolveSpecialistAdmission(service, settings([]), 'expert-1')
    ).resolves.toMatchObject({
      kind: 'unavailable',
      reason: 'missing-skills',
      specialistId: 'expert-1',
      missingSkillIds: ['missing-skill']
    })
  })

  it('refuses to run an Expert when none of its selected Connectors are enabled', async () => {
    const selected = profile({
      selectedCapabilities: {
        skillIds: [],
        connectorIds: ['gdc'],
        connectorTools: []
      }
    })
    const service = {
      resolveRunnableByReference: vi.fn(async () => selected),
      listCatalog: vi.fn(async () => [selected])
    } as unknown as SpecialistService

    await expect(
      resolveSpecialistAdmission(
        service,
        settings([], {
          disabledConnectorIds: ['gdc'],
          provisioned: ['mcp-gdc']
        }),
        'expert-1'
      )
    ).resolves.toMatchObject({
      kind: 'unavailable',
      reason: 'missing-connectors',
      specialistId: 'expert-1',
      unavailableConnectorIds: ['gdc']
    })
  })

  it('runs with enabled Connectors and records missing ones for partial grants', async () => {
    const selected = profile({
      selectedCapabilities: {
        skillIds: [],
        connectorIds: ['gdc', 'literature'],
        connectorTools: []
      }
    })
    const service = {
      resolveRunnableByReference: vi.fn(async () => selected),
      listCatalog: vi.fn(async () => [selected])
    } as unknown as SpecialistService

    await expect(
      resolveSpecialistAdmission(
        service,
        settings([], {
          disabledConnectorIds: ['literature'],
          provisioned: ['mcp-gdc', 'mcp-literature']
        }),
        'expert-1'
      )
    ).resolves.toMatchObject({
      kind: 'available',
      scope: {
        missingConnectorIds: ['literature']
      }
    })
  })
})
