import type { SomaResourceCatalog } from './soma-resource-catalog'

// Independently pinned trust anchor for operator-published resource catalogs. The private key is
// never part of the repository or the desktop bundle; it lives only on the release workstation and
// the operator signing script. Publisher metadata cannot choose this key.
export const SOMA_RESOURCE_CATALOG_KEY_ID = 'soma-resources-2026-11'
export const SOMA_RESOURCE_CATALOG_PUBLIC_KEY =
  'MCowBQYDK2VwAyEAyhXms8nXYDh2u7ntmjA62DnLQMpyvW4gK5xcmmWTg4A='

const canonicalValue = (value: unknown): unknown => {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(canonicalValue)
  const source = value as Record<string, unknown>
  const result: Record<string, unknown> = {}
  for (const key of Object.keys(source).sort()) {
    const entry = source[key]
    if (entry !== undefined) result[key] = canonicalValue(entry)
  }
  return result
}

// JSON object key order is not stable across PostgreSQL JSONB, caches or transports. Sign and
// verify the same canonical projection instead of the serialized response bytes.
export const canonicalSomaResourceCatalogJson = (value: unknown): string =>
  JSON.stringify(canonicalValue(value))

export const somaResourceCatalogSignaturePayload = (catalog: SomaResourceCatalog): string => {
  const payload: Record<string, unknown> = { ...catalog }
  delete payload.signature
  return canonicalSomaResourceCatalogJson(payload)
}
