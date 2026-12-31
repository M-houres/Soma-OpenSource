import { generateKeyPairSync, sign } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import type { SomaResourceCatalog } from '../../shared/soma-resource-catalog'
import { somaResourceCatalogSignaturePayload } from '../../shared/soma-resource-catalog-signature'
import {
  compareSomaHostVersions,
  verifySomaResourceCatalog
} from './resource-catalog-verification'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const publicKeyBase64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
const keyId = 'test-resource-key'

const signed = (value: Omit<SomaResourceCatalog, 'signature'>): SomaResourceCatalog => ({
  ...value,
  signature: {
    keyId,
    value: sign(
      null,
      Buffer.from(somaResourceCatalogSignaturePayload(value), 'utf8'),
      privateKey
    ).toString('base64')
  }
})

describe('verifySomaResourceCatalog', () => {
  it('accepts a signed catalog from the pinned key', () => {
    const catalog = signed({ version: '2026-11-20.1', issuedAt: '2026-11-20T00:00:00.000Z' })
    expect(
      verifySomaResourceCatalog(catalog, '1.6.9', { publicKey: publicKeyBase64, keyId })
    ).toEqual(catalog)
  })

  it('rejects unsigned, tampered and unknown-key catalogs', () => {
    const catalog = signed({ version: '2026-11-20.1' })
    expect(verifySomaResourceCatalog({ version: 'x' }, '1.6.9')).toBeUndefined()
    expect(
      verifySomaResourceCatalog(
        { ...catalog, version: '2026-11-20.2' },
        '1.6.9',
        { publicKey: publicKeyBase64, keyId }
      )
    ).toBeUndefined()
    expect(
      verifySomaResourceCatalog(
        catalog,
        '1.6.9',
        { publicKey: publicKeyBase64, keyId: 'another-key' }
      )
    ).toBeUndefined()
  })

  it('keeps the bundled catalog when the manifest requires a newer host', () => {
    const catalog = signed({ version: '2026-11-20.1', minHostVersion: '1.7.0' })
    expect(
      verifySomaResourceCatalog(catalog, '1.6.9', { publicKey: publicKeyBase64, keyId })
    ).toBeUndefined()
    expect(
      verifySomaResourceCatalog(catalog, '1.7.0', { publicKey: publicKeyBase64, keyId })
    ).toEqual(catalog)
    expect(compareSomaHostVersions('1.6.9', '1.7.0')).toBeLessThan(0)
    expect(compareSomaHostVersions('1.6.9', '1.6.9')).toBe(0)
    expect(compareSomaHostVersions('1.7.0', '1.7.0-beta')).toBeGreaterThan(0)
  })
})
