import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
  type NotebookNetworkSettings
} from '../../shared/notebook-network'
import { SETTINGS_FILE_VERSION } from '../../shared/settings'
import { NotebookNetworkSettingsOwner } from './notebook-network-settings-owner'
import { SettingsRepository } from './repository'
import type { StoredSettings } from './types'

const lookup = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup }))
beforeEach(() => {
  lookup.mockResolvedValue([{ address: '10.32.0.7', family: 4 }])
})

describe('NotebookNetworkSettingsOwner', () => {
  const harness = (
    initial: NotebookNetworkSettings = DEFAULT_NOTEBOOK_NETWORK_SETTINGS
  ): Readonly<{
    owner: NotebookNetworkSettingsOwner
    repository: {
      getSettings: ReturnType<typeof vi.fn>
      setNotebookNetwork: ReturnType<typeof vi.fn>
    }
    apply: ReturnType<typeof vi.fn>
    read: () => NotebookNetworkSettings
  }> => {
    let stored: NotebookNetworkSettings = initial
    const document = (): StoredSettings => ({
      version: SETTINGS_FILE_VERSION,
      providers: [],
      notebookNetwork: stored
    })
    const repository = {
      getSettings: vi.fn(async () => document()),
      setNotebookNetwork: vi.fn(async (next: NotebookNetworkSettings) => {
        stored = next
        return document()
      })
    }
    const apply = vi.fn().mockResolvedValue(undefined)
    return {
      owner: new NotebookNetworkSettingsOwner({ repository, apply }),
      repository,
      apply,
      read: () => stored
    }
  }

  it('rolls back persistence when the live sandbox rejects an update', async () => {
    let stored: NotebookNetworkSettings = { ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS }
    const document = (): StoredSettings => ({
      version: SETTINGS_FILE_VERSION,
      providers: [],
      notebookNetwork: stored
    })
    const repository = {
      getSettings: vi.fn(async () => document()),
      setNotebookNetwork: vi.fn(async (next: NotebookNetworkSettings) => {
        stored = next
        return document()
      })
    }
    const apply = vi.fn().mockRejectedValueOnce(new Error('sandbox update failed'))
    const owner = new NotebookNetworkSettingsOwner({ repository, apply })

    await expect(
      owner.set({
        ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
        allowedDomains: ['data.example.org']
      })
    ).rejects.toThrow('sandbox update failed')

    expect(stored).toEqual(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)
    expect(repository.setNotebookNetwork).toHaveBeenCalledTimes(2)
    expect(apply).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)
    )
  })

  it('merges a stale form delta with an always-allow write in either queue order', async () => {
    const first = harness()
    const alwaysAllowFirst = first.owner.allowDomain('approved.example.org')
    const staleFormSecond = first.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      allowedDomains: ['form.example.org'],
      baseAllowedDomains: []
    })
    await Promise.all([alwaysAllowFirst, staleFormSecond])
    expect(first.read().allowedDomains).toEqual(['approved.example.org', 'form.example.org'])

    const second = harness()
    const staleFormFirst = second.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      allowedDomains: ['form.example.org'],
      baseAllowedDomains: []
    })
    const alwaysAllowSecond = second.owner.allowDomain('approved.example.org')
    await Promise.all([staleFormFirst, alwaysAllowSecond])
    expect(second.read().allowedDomains).toEqual(['form.example.org', 'approved.example.org'])
  })

  it('persists exact destination authorizations and preserves them across stale public-only saves', async () => {
    const state = harness()
    await state.owner.allowDestination({
      hostname: 'API.Example',
      port: 8443,
      protocol: 'http',
      projectId: 'project-1',
      sessionId: 'session-1',
      approvedAddresses: ['93.184.216.34']
    })
    const first = state.read().destinationGrants?.[0]
    expect(first).toMatchObject({
      hostname: 'api.example',
      port: 8443,
      protocol: 'http',
      approvedAddresses: ['93.184.216.34'],
      scope: 'global',
      projectId: 'project-1',
      sessionId: 'session-1'
    })
    expect(state.apply).toHaveBeenLastCalledWith(
      expect.objectContaining({ destinationGrants: [first] })
    )

    await state.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      allowedDomains: ['public.example.org'],
      baseAllowedDomains: []
    })
    expect(state.read().destinationGrants).toEqual([first])

    await state.owner.allowDestination({
      hostname: 'api.example',
      port: 8443,
      protocol: 'http',
      scope: 'project',
      projectId: 'project-2',
      sessionId: 'session-2'
    })
    expect(state.read().destinationGrants).toHaveLength(1)
    expect(state.read().destinationGrants?.[0]?.id).not.toBe(first?.id)
    expect(state.read().destinationGrants?.[0]).toMatchObject({
      scope: 'project',
      projectId: 'project-2'
    })
  })

  it('rolls back a failed shared provider commit without discarding concurrent settings', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-shared-provider-rollback-'))
    try {
      const repository = new SettingsRepository(directory)
      await repository.setLocalePreference('en')
      const rule = {
        hostname: 'gateway.example',
        port: 8080,
        protocol: 'http' as const,
        sharedWithAgent: true as const,
        approvedAddresses: []
      }
      const provider = {
        id: 'gateway',
        type: 'custom' as const,
        name: 'Gateway',
        baseUrl: 'http://gateway.example:8080/v1',
        model: 'model-a'
      }
      const apply = vi
        .fn()
        .mockImplementationOnce(async () => {
          const saved = await repository.getSettings()
          expect(saved.providers).toHaveLength(1)
          expect(saved.notebookNetwork?.trustedPrivateDestinations).toEqual([rule])
          await repository.setLocalePreference('zh-Hans')
          throw new Error('sandbox update failed')
        })
        .mockResolvedValue(undefined)
      const owner = new NotebookNetworkSettingsOwner({ repository, apply })
      await expect(
        owner.commitSharedDestination(async (applySharedDestination) => {
          await repository.upsertProvider(provider, undefined, {
            networkDestination: rule,
            reconcileNetworkDestinations: true,
            applySharedDestination
          })
        })
      ).rejects.toThrow('sandbox update failed')
      const final = await repository.getSettings()
      expect(final.localePreference).toBe('zh-Hans')
      expect(final.providers).toEqual([])
      expect(final.notebookNetwork?.trustedPrivateDestinations ?? []).toEqual([])
      expect(apply).toHaveBeenLastCalledWith(final.notebookNetwork)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('restores a deleted provider and shared destination when the live refresh fails', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-shared-provider-delete-'))
    try {
      const repository = new SettingsRepository(directory)
      const rule = {
        hostname: 'gateway.example',
        port: 8080,
        protocol: 'http' as const,
        sharedWithAgent: true as const,
        approvedAddresses: []
      }
      const provider = {
        id: 'gateway',
        type: 'custom' as const,
        name: 'Gateway',
        baseUrl: 'http://gateway.example:8080/v1',
        model: 'model-a'
      }
      await repository.upsertProvider(provider, undefined, {
        networkDestination: rule,
        reconcileNetworkDestinations: true
      })
      const apply = vi
        .fn()
        .mockRejectedValueOnce(new Error('sandbox update failed'))
        .mockResolvedValue(undefined)
      const owner = new NotebookNetworkSettingsOwner({ repository, apply })
      await expect(
        owner.commitSharedDestination(async (applySharedDestination) => {
          await repository.deleteProvider(provider.id, 'preserve', {
            reconcileNetworkDestinations: true,
            applySharedDestination
          })
        })
      ).rejects.toThrow('sandbox update failed')
      const final = await repository.getSettings()
      expect(final.providers).toEqual([expect.objectContaining({ id: provider.id })])
      expect(final.notebookNetwork?.trustedPrivateDestinations).toEqual([rule])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('restores an edited provider when the live network refresh fails', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-provider-edit-rollback-'))
    try {
      const repository = new SettingsRepository(directory)
      const provider = {
        id: 'gateway',
        type: 'custom' as const,
        name: 'Gateway',
        baseUrl: 'https://gateway.example/v1',
        model: 'model-a'
      }
      await repository.upsertProvider(provider)
      const saved = (await repository.getSettings()).providers[0]!
      const apply = vi
        .fn()
        .mockRejectedValueOnce(new Error('sandbox update failed'))
        .mockResolvedValue(undefined)
      const owner = new NotebookNetworkSettingsOwner({ repository, apply })
      await expect(
        owner.commitSharedDestination(async (applySharedDestination) => {
          await repository.upsertProvider(
            { ...saved, name: 'Changed', model: 'model-b' },
            saved.id,
            {
              expectedConfigRevision: saved.configRevision,
              reconcileNetworkDestinations: true,
              applySharedDestination
            }
          )
        })
      ).rejects.toThrow('sandbox update failed')
      const final = await repository.getSettings()
      expect(final.providers).toEqual([
        expect.objectContaining({ name: 'Gateway', model: 'model-a' })
      ])
      expect(final.activeModel).toBeUndefined()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('revokes exact destination grants offline and rejects invalid grant records', async () => {
    const state = harness()
    await state.owner.allowDestination({
      hostname: 'api.example',
      port: 443,
      protocol: 'https',
      projectId: 'project-1',
      sessionId: 'session-1'
    })
    const saved = state.read().destinationGrants ?? []
    lookup.mockRejectedValue(new Error('offline'))
    await state.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      destinationGrants: [],
      baseDestinationGrants: saved
    })
    expect(state.read().destinationGrants).toEqual([])

    await expect(
      state.owner.allowDestination({
        hostname: 'https://api.example/path',
        port: 443,
        protocol: 'https',
        projectId: 'project-1',
        sessionId: 'session-1'
      })
    ).rejects.toThrow('Invalid Notebook destination authorization')
  })

  it('applies explicit form removals without deleting domains added after its baseline', async () => {
    const state = harness({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      allowedDomains: ['existing.example.org', 'approved.example.org']
    })

    await state.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      allowedDomains: ['form.example.org'],
      baseAllowedDomains: ['existing.example.org']
    })

    expect(state.read().allowedDomains).toEqual(['approved.example.org', 'form.example.org'])
  })
  const privateRule = {
    hostname: 'lab.internal.example',
    port: 8443,
    approvedAddresses: ['10.32.0.7']
  }
  it('reviews DNS and revalidates new rules before saving', async () => {
    const state = harness()
    await expect(state.owner.review(privateRule)).resolves.toEqual({
      ok: true,
      destination: privateRule
    })
    lookup.mockResolvedValue([{ address: '10.32.0.8', family: 4 }])
    await expect(
      state.owner.set({
        ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
        trustedPrivateDestinations: [privateRule],
        baseTrustedPrivateDestinations: []
      })
    ).rejects.toThrow('addresses changed')
    expect(state.repository.setNotebookNetwork).not.toHaveBeenCalled()
    lookup.mockResolvedValue([{ address: '10.32.0.7', family: 4 }])
    await state.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      trustedPrivateDestinations: [privateRule],
      baseTrustedPrivateDestinations: []
    })
    expect(state.read().trustedPrivateDestinations).toEqual([privateRule])
  })
  it('preserves private trust on public-only writes and detects stale private editors', async () => {
    const state = harness({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      trustedPrivateDestinations: [privateRule]
    })
    await state.owner.allowDomain('public.example')
    await state.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      allowedDomains: ['another.example'],
      baseAllowedDomains: []
    })
    expect(state.read().trustedPrivateDestinations).toEqual([privateRule])
    expect(state.read().allowedDomains).toEqual(['public.example', 'another.example'])
    await expect(
      state.owner.set({
        ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
        trustedPrivateDestinations: [],
        baseTrustedPrivateDestinations: []
      })
    ).rejects.toThrow('Private services changed')
    // Revocation does not need DNS or reachability; it applies to active policy immediately.
    lookup.mockRejectedValue(new Error('offline'))
    await state.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      trustedPrivateDestinations: [],
      baseTrustedPrivateDestinations: [privateRule]
    })
    expect(state.read().trustedPrivateDestinations).toEqual([])
    expect(state.apply).toHaveBeenLastCalledWith(
      expect.objectContaining({ trustedPrivateDestinations: [] })
    )
  })
  it('restores both private persistence and live policy if application fails', async () => {
    const state = harness()
    state.apply.mockRejectedValueOnce(new Error('apply failed'))
    await expect(
      state.owner.set({
        ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
        trustedPrivateDestinations: [privateRule],
        baseTrustedPrivateDestinations: []
      })
    ).rejects.toThrow('apply failed')
    expect(state.read()).toEqual(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)
    expect(state.apply).toHaveBeenLastCalledWith(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)
  })
  it('preserves sibling ports and concurrent public grants while rejecting stale private removals', async () => {
    const otherPort = { ...privateRule, port: 443 }
    const baseline = [otherPort, privateRule]
    const state = harness({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      trustedPrivateDestinations: baseline
    })
    const replacement = { ...privateRule, approvedAddresses: ['10.32.0.8'] }
    lookup.mockResolvedValue([{ address: '10.32.0.8', family: 4 }])
    await state.owner.allowDomain('concurrent.example.org')
    const updated = await state.owner.set({
      ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
      trustedPrivateDestinations: [otherPort, replacement],
      baseAllowedDomains: [],
      baseTrustedPrivateDestinations: baseline
    })
    expect(updated.trustedPrivateDestinations).toEqual([otherPort, replacement])
    expect(updated.allowedDomains).toEqual(['concurrent.example.org'])
    const writes = state.repository.setNotebookNetwork.mock.calls.length
    await expect(
      state.owner.set({
        ...updated,
        trustedPrivateDestinations: [otherPort],
        baseTrustedPrivateDestinations: baseline
      })
    ).rejects.toThrow('Private services changed')
    expect(state.repository.setNotebookNetwork).toHaveBeenCalledTimes(writes)
    expect(state.read()).toEqual(updated)
    lookup.mockClear().mockRejectedValue(new Error('offline'))
    const removed = await state.owner.set({
      ...updated,
      trustedPrivateDestinations: [otherPort],
      baseAllowedDomains: updated.allowedDomains,
      baseTrustedPrivateDestinations: updated.trustedPrivateDestinations
    })
    expect(removed.trustedPrivateDestinations).toEqual([otherPort])
    expect(removed.allowedDomains).toEqual(['concurrent.example.org'])
    expect(lookup).not.toHaveBeenCalled()
    expect(state.apply).toHaveBeenLastCalledWith(removed)
  })
  it('rejects malformed input instead of silently storing a broader or empty rule', async () => {
    const state = harness()
    await expect(
      state.owner.set({
        ...DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
        trustedPrivateDestinations: [{ ...privateRule, port: 0 }]
      })
    ).rejects.toThrow('Invalid')
    await expect(
      state.owner.review({ hostname: '*.internal.example', port: 443 })
    ).resolves.toEqual({ ok: false, reason: 'invalid' })
    expect(state.repository.setNotebookNetwork).not.toHaveBeenCalled()
  })
})
