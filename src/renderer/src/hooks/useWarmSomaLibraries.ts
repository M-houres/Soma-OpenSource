import { useEffect } from 'react'

import { useMarketplaceStore } from '@/stores/marketplace-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSomaMarketplaceStore } from '@/stores/soma-marketplace-store'
import { useSpecialistStore } from '@/stores/specialist-store'

// Warm the library chunks after first paint. Without this the first click on Skills or
// Specialists also pays for loading and parsing the page chunk, which reads as a frozen click.
// This lives outside the presentation host so that component stays a pure projection of state.
export const useWarmSomaLibraries = (): void => {
  useEffect(() => {
    let cancelled = false
    let warmTimer: number | undefined
    const warmSkillCatalog = (): void => {
      if (cancelled) return
      void import('@/pages/soma/soma-skill-catalog-cache').then(({ warmSomaSkillCatalog }) => {
        if (!cancelled) warmSomaSkillCatalog()
      })
    }
    const scheduleWarm = (): void => {
      if (cancelled) return
      // Local cache and signed snapshots can land in several waves during the first seconds.
      // Wait for a quiet window so startup pays for one catalog build, not one per snapshot.
      if (warmTimer !== undefined) window.clearTimeout(warmTimer)
      warmTimer = window.setTimeout(() => {
        warmTimer = undefined
        warmSkillCatalog()
      }, 1_200)
    }
    // Installed Skills, enablement state, and the signed snapshot all feed the same catalog.
    // Rebuild after those settle so the first library visit never waits for a cold catalog.
    const unsubscribeSkills = useSettingsStore.subscribe((state, previous) => {
      if (state.skills !== previous.skills || state.skillsLoaded !== previous.skillsLoaded)
        scheduleWarm()
    })
    const unsubscribeSomaMarketplace = useSomaMarketplaceStore.subscribe((state, previous) => {
      if (state.entries !== previous.entries || state.loaded !== previous.loaded) scheduleWarm()
    })
    const prefetch = (): void => {
      if (cancelled) return
      // Start the route chunks and the two large libraries together. The Skills page also needs
      // its local catalog and signed marketplace snapshot before it can build anything useful.
      void import('@/pages/soma/SomaResourcePage')
      void import('@/pages/soma/SomaSpecialistsPage')
      void import('@/pages/soma/SomaProjectsPage')
      const settings = useSettingsStore.getState()
      const skillsReady = settings.loadSkills().catch(() => undefined)
      const specialistMarketplaceReady = useMarketplaceStore
        .getState()
        .refresh()
        .catch(() => undefined)
      const skillMarketplaceReady = useSomaMarketplaceStore
        .getState()
        .loadMarketplace()
        .catch(() => undefined)
      void settings.loadConnectors().catch(() => undefined)
      void useSpecialistStore
        .getState()
        .load()
        .catch(() => undefined)
      // Give the signed snapshot a short head start, but never hold the local catalog hostage to
      // a slow network. A later store change will schedule the rebuild if the snapshot arrives.
      const marketplaceWithinBudget = Promise.race([
        Promise.all([specialistMarketplaceReady, skillMarketplaceReady]),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1_500))
      ])
      void Promise.all([skillsReady, marketplaceWithinBudget]).then(() => scheduleWarm())
    }
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    let idleHandle: number | undefined
    let timer: number | undefined
    if (typeof idleWindow.requestIdleCallback === 'function') {
      idleHandle = idleWindow.requestIdleCallback(prefetch, { timeout: 900 })
    } else {
      timer = window.setTimeout(prefetch, 600)
    }
    return () => {
      cancelled = true
      unsubscribeSkills()
      unsubscribeSomaMarketplace()
      if (warmTimer !== undefined) window.clearTimeout(warmTimer)
      if (idleHandle !== undefined) idleWindow.cancelIdleCallback?.(idleHandle)
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [])
}
