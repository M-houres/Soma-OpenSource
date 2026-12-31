import { createPublicKey, verify } from 'node:crypto'

import {
  somaResourceCatalogSchema,
  type SomaResourceCatalog
} from '../../shared/soma-resource-catalog'
import {
  SOMA_RESOURCE_CATALOG_KEY_ID,
  SOMA_RESOURCE_CATALOG_PUBLIC_KEY,
  somaResourceCatalogSignaturePayload
} from '../../shared/soma-resource-catalog-signature'

type ParsedVersion = {
  major: number
  minor: number
  patch: number
  prerelease: string | null
}

const parseVersion = (value: string): ParsedVersion | undefined => {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u.exec(
    value.trim()
  )
  if (!match) return undefined
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null
  }
}

// Numeric precedence is sufficient for the catalog's minimum-host gate. A prerelease sorts below
// the matching release so a beta build cannot claim a stable catalog it does not implement.
export const compareSomaHostVersions = (left: string, right: string): number => {
  const a = parseVersion(left)
  const b = parseVersion(right)
  if (!a || !b) return Number.NaN
  if (a.major !== b.major) return a.major - b.major
  if (a.minor !== b.minor) return a.minor - b.minor
  if (a.patch !== b.patch) return a.patch - b.patch
  if (a.prerelease === b.prerelease) return 0
  if (a.prerelease === null) return 1
  if (b.prerelease === null) return -1
  return a.prerelease.localeCompare(b.prerelease, 'en')
}

const publicKey = createPublicKey({
  key: Buffer.from(SOMA_RESOURCE_CATALOG_PUBLIC_KEY, 'base64'),
  format: 'der',
  type: 'spki'
})

// A remote catalog is accepted only when it is well-formed, signed by the pinned key, and does not
// require a newer desktop build. Any failure keeps the bundled catalog: a malformed overlay must
// never remove usable resources or widen what the client claims to support.
export const verifySomaResourceCatalog = (
  resources: unknown,
  hostVersion: string,
  options: { publicKey?: string; keyId?: string } = {}
): SomaResourceCatalog | undefined => {
  if (resources === undefined || resources === null) return undefined
  const parsed = somaResourceCatalogSchema.safeParse(resources)
  if (!parsed.success) return undefined
  const catalog = parsed.data
  const signature = catalog.signature
  if (!signature) return undefined

  const expectedKeyId = options.keyId ?? SOMA_RESOURCE_CATALOG_KEY_ID
  if (signature.keyId !== expectedKeyId) return undefined

  let key = publicKey
  if (options.publicKey) {
    try {
      key = createPublicKey({
        key: Buffer.from(options.publicKey, 'base64'),
        format: 'der',
        type: 'spki'
      })
    } catch {
      return undefined
    }
  }

  if (
    !verify(
      null,
      Buffer.from(somaResourceCatalogSignaturePayload(catalog), 'utf8'),
      key,
      Buffer.from(signature.value, 'base64')
    )
  ) {
    return undefined
  }

  if (catalog.minHostVersion) {
    const comparison = compareSomaHostVersions(hostVersion, catalog.minHostVersion)
    if (Number.isNaN(comparison) || comparison < 0) return undefined
  }

  return catalog
}
