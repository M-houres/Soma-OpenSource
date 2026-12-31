// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SkillMarketplaceEntry } from '../../../../shared/skill-marketplace'
import {
  connectSuggestedConnector,
  installSuggestedSkill,
  isSuggestedConnectorConnected,
  isSuggestedSkillInstalled
} from './soma-resource-suggestion-actions'
import { resetSomaSkillInstallStoreForTests } from '@/stores/soma-skill-install-store'

const { store } = vi.hoisted(() => ({
  store: {
    skills: [] as unknown[],
    skillsLoaded: true,
    connectors: [] as unknown[],
    connectorsLoaded: true,
    ncbi: {} as { contactEmail?: string; hasApiKey?: boolean },
    loadSkills: vi.fn(async () => undefined),
    loadConnectors: vi.fn(async () => undefined),
    setSkillEnabled: vi.fn(async () => undefined),
    setConnectorEnabled: vi.fn(async () => undefined),
    setState: vi.fn((patch: unknown) => {
      const update =
        typeof patch === 'function'
          ? (patch as (state: typeof store) => Partial<typeof store>)(store)
          : (patch as Partial<typeof store>)
      Object.assign(store, update)
    })
  }
}))

vi.mock('@/stores/settings-store', () => ({
  useSettingsStore: {
    getState: () => store,
    setState: (patch: unknown) => store.setState(patch)
  }
}))

const marketplaceEntry = (id: string): SkillMarketplaceEntry => ({
  id,
  displayName: id,
  summary: '',
  category: 'Academic Writing',
  version: '1.0.0',
  publisher: { name: 'Soma', url: 'https://example.com' },
  source: { repository: 'soma/skills', commit: 'a'.repeat(40), path: id },
  license: 'MIT'
})

const settingsApi = () => ({
  listSkillMarketplace: vi.fn(async () => ({
    ok: true as const,
    value: { snapshotId: 'b'.repeat(64), entries: [marketplaceEntry('demo-skill')] }
  })),
  installSkillMarketplace: vi.fn(async () => ({
    ok: true as const,
    value: { id: 'demo-skill', status: 'imported' as const, version: '1.0.0' }
  })),
  installBundledSkill: vi.fn(async () => ({ status: 'imported' as const, id: 'demo', skills: [] }))
})

beforeEach(() => {
  store.skills = []
  store.connectors = []
  store.ncbi = {}
  store.loadSkills.mockReset()
  store.loadSkills.mockResolvedValue(undefined)
  store.loadConnectors.mockReset()
  store.loadConnectors.mockResolvedValue(undefined)
  store.setSkillEnabled.mockReset()
  store.setConnectorEnabled.mockReset()
  window.api = { settings: settingsApi() } as unknown as Window['api']
})

afterEach(() => {
  resetSomaSkillInstallStoreForTests()
  vi.clearAllMocks()
})

describe('installSuggestedSkill', () => {
  it('keeps a completed install successful when the catalog refresh fails', async () => {
    store.loadSkills.mockRejectedValue(new Error('refresh failed'))

    await expect(installSuggestedSkill('demo-skill')).resolves.toEqual({ ok: true })
  })

  it('reports that a Skill disappeared from the reachable catalog', async () => {
    const settings = window.api.settings
    settings.listSkillMarketplace = vi.fn(async () => ({
      ok: true as const,
      value: { snapshotId: 'b'.repeat(64), revision: 'c', entries: [] }
    }))

    await expect(installSuggestedSkill('demo-skill')).resolves.toEqual({
      ok: false,
      reason: 'not-listed'
    })
  })

  it('surfaces a network failure instead of a generic install failure', async () => {
    const settings = window.api.settings
    settings.installSkillMarketplace = vi.fn(async () => ({
      ok: false as const,
      error: 'network' as const
    }))

    await expect(installSuggestedSkill('demo-skill')).resolves.toEqual({
      ok: false,
      reason: 'network'
    })
  })
})

describe('suggestion state helpers', () => {
  it('treats a present, available Skill as installed regardless of its enabled flag', () => {
    const skills = [
      {
        id: 'demo-skill',
        name: 'demo-skill',
        displayName: 'Demo',
        description: '',
        source: 'imported' as const,
        updatedAt: '',
        enabled: false
      }
    ]

    expect(isSuggestedSkillInstalled(skills, 'demo-skill')).toBe(true)
    expect(isSuggestedSkillInstalled([{ ...skills[0], available: false }], 'demo-skill')).toBe(
      false
    )
  })

  it('only treats an enabled Connector as connected', () => {
    const connector = {
      id: 'genomes',
      name: 'genomes',
      displayName: 'Genomes',
      description: '',
      sources: [],
      requiresNcbi: true,
      enabled: false,
      autoAllow: false,
      group: 'featured' as const
    }

    expect(isSuggestedConnectorConnected([connector], 'genomes')).toBe(false)
    expect(isSuggestedConnectorConnected([{ ...connector, enabled: true }], 'genomes')).toBe(true)
  })

  it('enables the Connector and flags missing NCBI credentials', async () => {
    const connector = {
      id: 'genomes',
      name: 'genomes',
      displayName: 'Genomes',
      description: '',
      sources: [],
      requiresNcbi: true,
      enabled: false,
      autoAllow: false,
      group: 'featured' as const
    }
    store.connectors = [connector]
    store.setConnectorEnabled.mockImplementation(async () => {
      store.connectors = [{ ...connector, enabled: true }]
    })

    await expect(connectSuggestedConnector('genomes')).resolves.toEqual({
      ok: true,
      needsCredentials: true
    })
    expect(store.setConnectorEnabled).toHaveBeenCalledWith('genomes', true)
  })
})
