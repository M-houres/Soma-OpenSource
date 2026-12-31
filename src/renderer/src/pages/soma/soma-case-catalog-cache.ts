import type { SomaCaseCatalogEntry } from '../../../../shared/soma-cases'

const CATALOG_FRESH_MS = 30_000

let cachedEntries: SomaCaseCatalogEntry[] | undefined
let cachedAt = 0
let inFlight: Promise<SomaCaseCatalogEntry[]> | undefined

export const getSomaCaseCatalogSnapshot = (): SomaCaseCatalogEntry[] | undefined => cachedEntries

export const loadSomaCaseCatalog = async ({
  force = false
}: {
  force?: boolean
} = {}): Promise<SomaCaseCatalogEntry[]> => {
  if (!force && cachedEntries && Date.now() - cachedAt < CATALOG_FRESH_MS) return cachedEntries
  if (inFlight) return inFlight

  const listCatalog = window.api?.somaCases?.listCatalog
  if (typeof listCatalog !== 'function') return cachedEntries ?? []

  const request: Promise<SomaCaseCatalogEntry[]> = listCatalog()
    .then((entries) => {
      cachedEntries = entries
      cachedAt = Date.now()
      return entries
    })
    .finally(() => {
      if (inFlight === request) inFlight = undefined
    })
  inFlight = request
  return request
}

export const resetSomaCaseCatalogCacheForTests = (): void => {
  cachedEntries = undefined
  cachedAt = 0
  inFlight = undefined
}
