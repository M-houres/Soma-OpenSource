import { create } from 'zustand'

import type {
  SkillMarketplaceEntry,
  SkillMarketplaceInstallation
} from '../../../shared/skill-marketplace'

type SomaMarketplaceData = {
  entries: readonly SkillMarketplaceEntry[]
  installations: Readonly<Record<string, SkillMarketplaceInstallation>>
  loaded: boolean
  error: boolean
  // The verified catalog was served from cache after a failed refresh. The entries are still
  // usable, but the page must say so instead of presenting a stale snapshot as current.
  revalidate: boolean
  // A catalog request is in flight. A cached catalog is shown meanwhile, so the stale-cache
  // warning must wait for the refresh result instead of flashing on every TTL expiration.
  refreshing: boolean
}

type SomaMarketplaceStore = SomaMarketplaceData & {
  loadMarketplace: (force?: boolean) => Promise<void>
}

const initialSomaMarketplaceData = (): SomaMarketplaceData => ({
  entries: [],
  installations: {},
  loaded: false,
  error: false,
  revalidate: false,
  refreshing: false
})

let activeRequest: Promise<void> | undefined
let requestGeneration = 0

export const useSomaMarketplaceStore = create<SomaMarketplaceStore>((set, get) => ({
  ...initialSomaMarketplaceData(),
  loadMarketplace: async (force = false) => {
    if (!force && get().loaded) return
    if (!force && activeRequest) return activeRequest
    const generation = ++requestGeneration
    const commit = (state: Partial<SomaMarketplaceData>): void => {
      // A forced refresh may overlap the automatic revalidation. Only the newest attempt may
      // publish, otherwise a slow failure can overwrite a catalog that just loaded successfully.
      if (generation === requestGeneration) set(state)
    }
    if (force) set({ error: false, refreshing: true })
    else set({ refreshing: true })

    const listMarketplace = window.api?.settings?.listSkillMarketplace
    if (typeof listMarketplace !== 'function') {
      commit({ loaded: true, error: false, refreshing: false })
      return
    }

    const request = (async () => {
      try {
        // `force` must reach the main process. Without this flag the catalog service sees an
        // ordinary read, serves the same cached snapshot, and the Retry button can never clear a
        // stale-cache warning.
        const result = force
          ? await listMarketplace({ forceRefresh: true })
          : await listMarketplace()
        if (result.ok) {
          const revalidate = result.value.revalidate === true
          const willRevalidate = !force && revalidate
          commit({
            entries: result.value.entries,
            installations: result.value.installations ?? {},
            loaded: true,
            error: false,
            revalidate,
            // Keep the warning hidden while the follow-up refresh runs, and publish the stale
            // state only once that refresh has actually failed.
            refreshing: willRevalidate
          })
          // A cache hit is shown immediately, then reconciled once in the background. Only the
          // first (non-forced) read retries, so an offline session does not loop on the network.
          if (willRevalidate) void get().loadMarketplace(true)
        } else {
          commit({ loaded: true, error: true, revalidate: false, refreshing: false })
        }
      } catch {
        commit({ loaded: true, error: true, revalidate: false, refreshing: false })
      }
    })()

    activeRequest = request
    try {
      await request
    } finally {
      if (activeRequest === request) activeRequest = undefined
    }
  }
}))

export const resetSomaMarketplaceForTests = (): void => {
  activeRequest = undefined
  requestGeneration += 1
  useSomaMarketplaceStore.setState(initialSomaMarketplaceData())
}
