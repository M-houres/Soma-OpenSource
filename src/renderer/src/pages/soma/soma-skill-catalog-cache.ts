import { useSettingsStore } from '@/stores/settings-store'
import { useSomaMarketplaceStore } from '@/stores/soma-marketplace-store'
import type { SkillView } from '../../../../shared/settings'

import { buildSomaSkillCatalog, type SomaSkillCatalogItem } from './resource-catalog'
import { mergeSomaMarketplaceSkills, type SomaMarketplaceSkill } from './soma-marketplace-catalog'

export const measureCatalogStage = <T>(name: string, work: () => T): T => {
  const startedAt = performance.now()
  try {
    return work()
  } finally {
    performance.measure(name, { start: startedAt })
  }
}

// The Skills page is unmounted and remounted on every navigation between libraries. The store
// keeps the same array instances until data actually changes, so reuse the built catalog across
// mounts instead of allocating 1,000+ items again for a page switch.
let cachedBaseSkillCatalog:
  | {
      skills: readonly SkillView[]
      marketplaceSkills: readonly SomaMarketplaceSkill[]
      items: SomaSkillCatalogItem[]
    }
  | undefined

export const buildCachedSomaSkillCatalog = (
  skills: readonly SkillView[],
  marketplaceSkills: readonly SomaMarketplaceSkill[]
): SomaSkillCatalogItem[] => {
  if (
    cachedBaseSkillCatalog &&
    cachedBaseSkillCatalog.skills === skills &&
    cachedBaseSkillCatalog.marketplaceSkills === marketplaceSkills
  ) {
    return cachedBaseSkillCatalog.items
  }
  const items = measureCatalogStage('open-science:soma-skill-catalog-build', () =>
    buildSomaSkillCatalog(skills as SkillView[], { marketplaceSkills })
  )
  cachedBaseSkillCatalog = { skills, marketplaceSkills, items }
  return items
}

// Called once after startup so the first visit to the Skills library renders from a warm cache.
export const warmSomaSkillCatalog = (): void => {
  const { skills, skillsLoaded } = useSettingsStore.getState()
  if (!skillsLoaded) return
  const { entries, loaded, revalidate } = useSomaMarketplaceStore.getState()
  // Building against an empty or cached-but-stale marketplace snapshot wastes a full catalog
  // pass, then throws it away when the network revalidation lands. Wait for the settled snapshot.
  if (!loaded || revalidate) return
  measureCatalogStage('open-science:soma-skill-catalog-warm', () =>
    buildCachedSomaSkillCatalog(skills, mergeSomaMarketplaceSkills(entries))
  )
}
