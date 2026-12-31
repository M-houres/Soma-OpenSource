// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SkillMarketplaceEntry } from '../../../shared/skill-marketplace'

import {
  installSomaSkill,
  resetSomaSkillInstallStoreForTests,
  useSomaSkillInstallStore
} from './soma-skill-install-store'
import { createInitialSettingsState, useSettingsStore } from './settings-store'

const installedSkill = {
  id: 'imported-demo-skill',
  name: 'demo-skill',
  displayName: 'Demo Skill',
  description: 'Installed demo',
  source: 'imported' as const,
  updatedAt: '2026-12-08T00:00:00.000Z',
  enabled: true
}

const marketplaceEntry: SkillMarketplaceEntry = {
  id: 'demo-skill',
  displayName: 'Demo Skill',
  summary: 'Demo summary',
  category: 'Data Analysis',
  version: '1.0.0',
  publisher: { name: 'Soma', url: 'https://soma.restin.top' },
  source: {
    repository: 'https://github.com/M-houres/Soma',
    commit: 'a'.repeat(40),
    path: 'skills/demo-skill'
  },
  license: 'MIT'
}

beforeEach(() => {
  resetSomaSkillInstallStoreForTests()
  useSettingsStore.setState({
    ...createInitialSettingsState(),
    skills: [],
    skillsLoaded: true,
    connectors: [],
    connectorsLoaded: true
  })
  window.api = {
    settings: {
      listSkillMarketplace: vi.fn().mockResolvedValue({
        ok: true,
        value: {
          snapshotId: 'b'.repeat(64),
          revision: 'c'.repeat(64),
          entries: [marketplaceEntry]
        }
      }),
      installSkillMarketplace: vi.fn().mockResolvedValue({
        ok: true,
        value: {
          id: installedSkill.id,
          status: 'imported',
          version: '1.0.0'
        }
      }),
      installBundledSkill: vi.fn()
    }
  } as unknown as Window['api']
})

afterEach(() => {
  vi.useRealTimers()
  resetSomaSkillInstallStoreForTests()
  delete (window as unknown as { api?: unknown }).api
})

describe('Soma Skill install coordinator', () => {
  it('keeps a committed Marketplace install successful when catalog refresh fails', async () => {
    useSettingsStore.setState({
      loadSkills: vi.fn().mockRejectedValue(new Error('catalog unavailable'))
    })

    const outcome = await installSomaSkill('demo-skill', {
      preferredSource: 'marketplace',
      ensureEnabled: true,
      refreshTimeoutMs: 50
    })

    expect(outcome).toMatchObject({
      ok: true,
      refresh: 'failed',
      installedId: installedSkill.id,
      skill: expect.objectContaining({
        id: installedSkill.id
      })
    })
    expect(useSomaSkillInstallStore.getState().operations['demo-skill']).toMatchObject({
      phase: 'installed',
      refresh: 'failed'
    })
  })

  it('clears a failed operation when another entry publishes the installed Skill', () => {
    useSomaSkillInstallStore.getState().fail('demo-skill', {
      code: 'failed',
      stage: 'commit',
      retryable: true,
      pending: false
    })

    useSettingsStore.setState({
      skills: [installedSkill],
      skillsLoaded: true
    })

    expect(useSomaSkillInstallStore.getState().operations['demo-skill']).toMatchObject({
      phase: 'installed',
      refresh: 'complete',
      enabled: true
    })
    expect(useSomaSkillInstallStore.getState().operations['demo-skill']?.failure).toBeUndefined()
  })

  it('reports an installed Skill as disabled when Main-Agent enablement fails', async () => {
    useSettingsStore.setState({
      loadSkills: vi.fn(async () => {
        useSettingsStore.setState((state) => ({
          skills: state.skills.map((skill) => ({ ...skill, enabled: false }))
        }))
      }),
      setSkillEnabled: vi.fn().mockRejectedValue(new Error('enablement failed'))
    })

    const outcome = await installSomaSkill('demo-skill', {
      preferredSource: 'marketplace',
      ensureEnabled: true
    })

    expect(outcome).toMatchObject({
      ok: true,
      enabled: false,
      skill: expect.objectContaining({ enabled: false })
    })
    expect(
      useSettingsStore.getState().skills.find((skill) => skill.id === installedSkill.id)
    ).toMatchObject({ enabled: false })
  })

  it('forgets a completed operation after the Skill is removed elsewhere', () => {
    useSomaSkillInstallStore.getState().fail('demo-skill', {
      code: 'failed',
      stage: 'commit',
      retryable: true,
      pending: false
    })
    useSettingsStore.setState({ skills: [installedSkill], skillsLoaded: true })
    expect(useSomaSkillInstallStore.getState().operations['demo-skill']).toMatchObject({
      phase: 'installed',
      refresh: 'complete'
    })

    useSettingsStore.setState({ skills: [], skillsLoaded: true })

    expect(useSomaSkillInstallStore.getState().operations['demo-skill']).toBeUndefined()
  })

  it('records a late Marketplace success after the UI deadline expires', async () => {
    let settle!: (value: {
      ok: true
      value: {
        id: string
        status: 'imported'
        version: string
      }
    }) => void
    const installSkillMarketplace = vi.fn(
      () =>
        new Promise<{
          ok: true
          value: {
            id: string
            status: 'imported'
            version: string
          }
        }>((resolve) => {
          settle = resolve
        })
    )
    const loadSkills = vi.fn(async () => {
      useSettingsStore.setState({
        skills: [installedSkill],
        skillsLoaded: true
      })
    })
    window.api = {
      settings: {
        listSkillMarketplace: window.api.settings.listSkillMarketplace,
        installSkillMarketplace,
        installBundledSkill: vi.fn()
      }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })

    const outcome = await installSomaSkill('demo-skill', {
      preferredSource: 'marketplace',
      ensureEnabled: true,
      installTimeoutMs: 1,
      refreshTimeoutMs: 50
    })
    expect(outcome).toMatchObject({
      ok: false,
      failure: { code: 'pending', pending: true }
    })
    expect(installSkillMarketplace).toHaveBeenCalledOnce()

    settle({
      ok: true,
      value: {
        id: installedSkill.id,
        status: 'imported',
        version: '1.0.0'
      }
    })

    await vi.waitFor(() =>
      expect(useSomaSkillInstallStore.getState().operations['demo-skill']).toMatchObject({
        phase: 'installed',
        refresh: 'complete',
        enabled: true
      })
    )
  })

  it('uses the local archive only when automatic resolution falls back offline', async () => {
    const bundledSkill = {
      ...installedSkill,
      id: 'imported-alphafold2',
      name: 'alphafold2',
      displayName: 'AlphaFold2'
    }
    const installBundledSkill = vi.fn().mockResolvedValue({
      id: bundledSkill.id,
      status: 'imported',
      skills: [bundledSkill]
    })
    window.api = {
      settings: {
        listSkillMarketplace: vi.fn().mockResolvedValue({
          ok: false,
          error: 'network'
        }),
        installSkillMarketplace: vi.fn(),
        installBundledSkill
      }
    } as unknown as Window['api']

    const outcome = await installSomaSkill('alphafold2', {
      preferredSource: 'auto',
      ensureEnabled: false
    })

    expect(outcome).toMatchObject({
      ok: true,
      source: 'bundled',
      installedId: bundledSkill.id
    })
    expect(installBundledSkill).toHaveBeenCalledWith('alphafold2')
  })

  it('keeps an explicit Marketplace update on the signed catalog path', async () => {
    const installBundledSkill = vi.fn()
    window.api = {
      settings: {
        listSkillMarketplace: vi.fn().mockResolvedValue({
          ok: false,
          error: 'network'
        }),
        installSkillMarketplace: vi.fn(),
        installBundledSkill
      }
    } as unknown as Window['api']

    const outcome = await installSomaSkill('alphafold2', {
      preferredSource: 'marketplace',
      ensureEnabled: false,
      forceInstall: true,
      expectedVersion: '1.0.0'
    })

    expect(outcome).toMatchObject({
      ok: false,
      failure: { code: 'network', stage: 'resolve' }
    })
    expect(installBundledSkill).not.toHaveBeenCalled()
  })

  it('deduplicates concurrent requests for the same canonical Skill', async () => {
    let settle!: (value: {
      ok: true
      value: {
        id: string
        status: 'imported'
        version: string
      }
    }) => void
    const installSkillMarketplace = vi.fn(
      () =>
        new Promise<{
          ok: true
          value: {
            id: string
            status: 'imported'
            version: string
          }
        }>((resolve) => {
          settle = resolve
        })
    )
    window.api = {
      settings: {
        listSkillMarketplace: vi.fn().mockResolvedValue({
          ok: true,
          value: {
            snapshotId: 'b'.repeat(64),
            revision: 'c'.repeat(64),
            entries: [marketplaceEntry]
          }
        }),
        installSkillMarketplace,
        installBundledSkill: vi.fn()
      }
    } as unknown as Window['api']

    const first = installSomaSkill('demo-skill', { ensureEnabled: false })
    const second = installSomaSkill('imported-demo-skill', { ensureEnabled: false })

    expect(second).toBe(first)
    await vi.waitFor(() => expect(installSkillMarketplace).toHaveBeenCalledOnce())
    settle({
      ok: true,
      value: {
        id: installedSkill.id,
        status: 'imported',
        version: '1.0.0'
      }
    })
    await expect(first).resolves.toMatchObject({ ok: true })
  })

  it('ignores a stale late failure after a newer retry has settled', async () => {
    let rejectFirst!: (error: Error) => void
    const installSkillMarketplace = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject
          })
      )
      .mockResolvedValueOnce({ ok: false, error: 'integrity' })
    window.api = {
      settings: {
        listSkillMarketplace: vi.fn().mockResolvedValue({
          ok: true,
          value: {
            snapshotId: 'b'.repeat(64),
            revision: 'c'.repeat(64),
            entries: [marketplaceEntry]
          }
        }),
        installSkillMarketplace,
        installBundledSkill: vi.fn()
      }
    } as unknown as Window['api']

    await expect(
      installSomaSkill('demo-skill', {
        ensureEnabled: false,
        installTimeoutMs: 1
      })
    ).resolves.toMatchObject({
      ok: false,
      failure: { pending: true }
    })
    await expect(
      installSomaSkill('demo-skill', {
        ensureEnabled: false,
        forceInstall: true
      })
    ).resolves.toMatchObject({
      ok: false,
      failure: { code: 'integrity' }
    })

    rejectFirst(new Error('late transport failure'))

    await vi.waitFor(() =>
      expect(useSomaSkillInstallStore.getState().operations['demo-skill']?.failure).toMatchObject({
        code: 'integrity'
      })
    )
  })

  it('allows different canonical Skills to install concurrently', async () => {
    const otherEntry = {
      ...marketplaceEntry,
      id: 'other-skill',
      displayName: 'Other Skill'
    }
    const resolvers = new Map<
      string,
      (value: {
        ok: true
        value: {
          id: string
          status: 'imported'
          version: string
        }
      }) => void
    >()
    const installSkillMarketplace = vi.fn(
      ({ id }: { id: string }) =>
        new Promise<{
          ok: true
          value: {
            id: string
            status: 'imported'
            version: string
          }
        }>((resolve) => {
          resolvers.set(id, resolve)
        })
    )
    window.api = {
      settings: {
        listSkillMarketplace: vi.fn().mockResolvedValue({
          ok: true,
          value: {
            snapshotId: 'b'.repeat(64),
            revision: 'c'.repeat(64),
            entries: [marketplaceEntry, otherEntry]
          }
        }),
        installSkillMarketplace,
        installBundledSkill: vi.fn()
      }
    } as unknown as Window['api']

    const first = installSomaSkill('demo-skill', { ensureEnabled: false })
    await vi.waitFor(() => expect(installSkillMarketplace).toHaveBeenCalledTimes(1))
    const second = installSomaSkill('other-skill', { ensureEnabled: false })
    await vi.waitFor(() => expect(installSkillMarketplace).toHaveBeenCalledTimes(2))

    expect(second).not.toBe(first)
    resolvers.get('demo-skill')?.({
      ok: true,
      value: { id: installedSkill.id, status: 'imported', version: '1.0.0' }
    })
    resolvers.get('other-skill')?.({
      ok: true,
      value: { id: 'imported-other-skill', status: 'imported', version: '1.0.0' }
    })
    await expect(first).resolves.toMatchObject({ ok: true })
    await expect(second).resolves.toMatchObject({ ok: true })
  })
})
