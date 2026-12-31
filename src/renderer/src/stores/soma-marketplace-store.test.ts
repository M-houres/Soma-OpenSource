import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetSomaMarketplaceForTests, useSomaMarketplaceStore } from './soma-marketplace-store'

const entry = {
  id: 'example-skill',
  displayName: 'Example Skill',
  summary: 'Example',
  category: 'Data Analysis' as const,
  version: '1.0.0',
  publisher: { name: 'Soma', url: 'https://soma.restin.top' },
  source: { repository: 'soma/skills', commit: 'abc', path: 'example' },
  license: 'Apache-2.0'
}

describe('soma marketplace store', () => {
  beforeEach(() => {
    resetSomaMarketplaceForTests()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows a cached catalog immediately and reconciles it once in the background', async () => {
    const listSkillMarketplace = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: { snapshotId: 'old', revision: '1', entries: [entry], revalidate: true }
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { snapshotId: 'new', revision: '2', entries: [entry], revalidate: false }
      })
    vi.stubGlobal('window', { api: { settings: { listSkillMarketplace } } })

    await useSomaMarketplaceStore.getState().loadMarketplace()

    await vi.waitFor(() => expect(listSkillMarketplace).toHaveBeenCalledTimes(2))
    await vi.waitFor(() =>
      expect(useSomaMarketplaceStore.getState()).toMatchObject({
        entries: [entry],
        loaded: true,
        error: false,
        revalidate: false
      })
    )
  })

  it('forwards forceRefresh so Retry can leave the cached snapshot', async () => {
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { snapshotId: 'cached', revision: '1', entries: [entry], revalidate: false }
    })
    vi.stubGlobal('window', { api: { settings: { listSkillMarketplace } } })

    await useSomaMarketplaceStore.getState().loadMarketplace()
    expect(listSkillMarketplace).toHaveBeenNthCalledWith(1)

    await useSomaMarketplaceStore.getState().loadMarketplace(true)
    expect(listSkillMarketplace).toHaveBeenLastCalledWith({ forceRefresh: true })
  })

  it('keeps the stale-cache flag when the reconciling refresh also fails', async () => {
    const listSkillMarketplace = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: { snapshotId: 'old', revision: '1', entries: [entry], revalidate: true }
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { snapshotId: 'old', revision: '1', entries: [entry], revalidate: true }
      })
    vi.stubGlobal('window', { api: { settings: { listSkillMarketplace } } })

    await useSomaMarketplaceStore.getState().loadMarketplace()

    await vi.waitFor(() => expect(listSkillMarketplace).toHaveBeenCalledTimes(2))
    await vi.waitFor(() => expect(useSomaMarketplaceStore.getState().revalidate).toBe(true))
  })

  it('keeps the stale-cache warning pending until the reconciling refresh finishes', async () => {
    let resolveRefresh!: (value: unknown) => void
    const refresh = new Promise((resolve) => {
      resolveRefresh = resolve
    })
    const listSkillMarketplace = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: { snapshotId: 'old', revision: '1', entries: [entry], revalidate: true }
      })
      .mockImplementationOnce(() => refresh)
    vi.stubGlobal('window', { api: { settings: { listSkillMarketplace } } })

    const loading = useSomaMarketplaceStore.getState().loadMarketplace()

    await vi.waitFor(() => expect(listSkillMarketplace).toHaveBeenCalledTimes(2))
    expect(useSomaMarketplaceStore.getState()).toMatchObject({
      revalidate: true,
      refreshing: true,
      error: false
    })

    resolveRefresh({
      ok: true,
      value: { snapshotId: 'old', revision: '1', entries: [entry], revalidate: true }
    })
    await loading

    await vi.waitFor(() =>
      expect(useSomaMarketplaceStore.getState()).toMatchObject({
        revalidate: true,
        refreshing: false,
        error: false
      })
    )
  })

  it('does not loop when a forced refresh is still served from cache', async () => {
    const listSkillMarketplace = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        value: { snapshotId: 'old', revision: '1', entries: [entry], revalidate: true }
      })
    vi.stubGlobal('window', { api: { settings: { listSkillMarketplace } } })

    await useSomaMarketplaceStore.getState().loadMarketplace(true)

    expect(listSkillMarketplace).toHaveBeenCalledTimes(1)
    expect(useSomaMarketplaceStore.getState().revalidate).toBe(true)
  })

  it('does not let an older failed refresh overwrite a newer successful one', async () => {
    let rejectFirst!: (error: Error) => void
    let resolveSecond!: (value: unknown) => void
    const first = new Promise((_resolve, reject) => {
      rejectFirst = reject
    })
    const second = new Promise((resolve) => {
      resolveSecond = resolve
    })
    const listSkillMarketplace = vi
      .fn()
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(() => second)
    vi.stubGlobal('window', { api: { settings: { listSkillMarketplace } } })

    const older = useSomaMarketplaceStore.getState().loadMarketplace(true)
    const newer = useSomaMarketplaceStore.getState().loadMarketplace(true)

    resolveSecond({
      ok: true,
      value: { snapshotId: 'new', revision: '2', entries: [entry], revalidate: false }
    })
    await newer
    rejectFirst(new Error('stale failure'))
    await older

    expect(useSomaMarketplaceStore.getState()).toMatchObject({
      entries: [entry],
      loaded: true,
      error: false,
      revalidate: false
    })
  })
})
