import { create } from 'zustand'
import {
  MARKETPLACE_DOCUMENT_INTEGRITY_CODE,
  type MarketplaceSnapshot
} from '../../../shared/specialist-marketplace'

// The cloud snapshot outlives individual Specialist views: the single Specialist library uses it
// for install candidates and update state, while a release detail reads its package directly.

type MarketplaceStoreData = {
  snapshot: MarketplaceSnapshot | undefined
  isRefreshing: boolean
  // A flag, not a translated string: the view renders the message with i18next so it follows the
  // interface language at render time instead of freezing the locale that was active on failure.
  lastRefreshFailed: boolean
  integrityFailed: boolean
}

type MarketplaceStoreActions = {
  refresh: (options?: { forceRefresh?: boolean }) => Promise<void>
}

type MarketplaceStore = MarketplaceStoreData & MarketplaceStoreActions

let latestRefreshRequest = 0
// Entering the Specialist library repeatedly must not re-fetch the signed snapshot each time.
// A short freshness window keeps the page instant while still picking up updates in a session.
const MARKETPLACE_FRESH_FOR_MS = 60_000
let lastRefreshAt = 0

export const useMarketplaceStore = create<MarketplaceStore>((set, get) => ({
  snapshot: undefined,
  isRefreshing: false,
  lastRefreshFailed: false,
  integrityFailed: false,

  refresh: async (options) => {
    const forceRefresh = options?.forceRefresh === true
    // Retry is an explicit recovery action after a failed automatic refresh. A successful
    // snapshot from the previous minute must not turn that action into a silent no-op and leave
    // the failure notice stuck on screen.
    if (!forceRefresh && !get().lastRefreshFailed) {
      if (
        get().snapshot !== undefined &&
        lastRefreshAt > 0 &&
        Date.now() - lastRefreshAt < MARKETPLACE_FRESH_FOR_MS
      ) {
        return
      }
    }
    // Defensive: keep the view inert if a host surface omits this capability.
    if (typeof window.api?.specialist?.listMarketplace !== 'function') {
      latestRefreshRequest += 1
      set({ isRefreshing: false, lastRefreshFailed: true, integrityFailed: false })
      return
    }
    const requestId = ++latestRefreshRequest
    set({ isRefreshing: true, lastRefreshFailed: false })
    try {
      // Explicit undefined becomes null in the Web RPC argument array.
      const snapshot = forceRefresh
        ? await window.api.specialist.listMarketplace({ forceRefresh: true })
        : await window.api.specialist.listMarketplace()
      if (requestId !== latestRefreshRequest) return
      lastRefreshAt = Date.now()
      set({ snapshot, isRefreshing: false, lastRefreshFailed: false, integrityFailed: false })
    } catch (error) {
      if (requestId !== latestRefreshRequest) return
      // Keep any existing snapshot: stale content stays on screen and the view shows a
      // could-not-refresh notice instead of dropping the user back to an empty loader.
      set({
        isRefreshing: false,
        lastRefreshFailed: true,
        integrityFailed:
          error instanceof Error && error.message.includes(MARKETPLACE_DOCUMENT_INTEGRITY_CODE)
      })
    }
  }
}))

// Exposed for tests: the store is module-level state, so each case pins it back to pristine data.
export const resetMarketplaceStoreForTests = (): void => {
  latestRefreshRequest += 1
  lastRefreshAt = 0
  useMarketplaceStore.setState({
    snapshot: undefined,
    isRefreshing: false,
    lastRefreshFailed: false,
    integrityFailed: false
  })
}
