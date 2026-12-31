import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { SomaResourceCatalog } from '../../shared/soma-resource-catalog'
import { somaResourceCatalogSignaturePayload } from '../../shared/soma-resource-catalog-signature'
import { SomaResourceCatalogCache } from './resource-catalog-cache'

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

describe('SomaResourceCatalogCache', () => {
  let directory: string
  let cache: SomaResourceCatalogCache

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'soma-resource-cache-'))
    cache = new SomaResourceCatalogCache(directory, { publicKey: publicKeyBase64, keyId })
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('persists and reloads a verified catalog', async () => {
    const catalog = signed({ version: '2026-11-20.1', issuedAt: '2026-11-20T00:00:00.000Z' })

    await cache.write(catalog, '1.6.9')

    await expect(cache.read('1.6.9')).resolves.toEqual(catalog)
  })

  it('refuses to persist a tampered catalog', async () => {
    const catalog = signed({ version: '2026-11-20.1' })

    await expect(cache.write({ ...catalog, version: '2026-11-20.2' }, '1.6.9')).rejects.toThrow(
      /unverified/u
    )
    await expect(stat(join(directory, 'soma-resource-catalog.cache.json'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
  })

  it('rejects and clears a cache that requires a newer host', async () => {
    const catalog = signed({ version: '2026-11-20.1', minHostVersion: '1.7.0' })
    await cache.write(catalog, '1.7.0')

    await expect(cache.read('1.6.9')).resolves.toBeUndefined()
    await expect(stat(join(directory, 'soma-resource-catalog.cache.json'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
  })

  it('ignores and clears malformed cache contents', async () => {
    const path = join(directory, 'soma-resource-catalog.cache.json')
    await writeFile(path, '{not-json')

    await expect(cache.read('1.6.9')).resolves.toBeUndefined()
    await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('writes the catalog as a private file', async () => {
    const catalog = signed({ version: '2026-11-20.1' })
    await cache.write(catalog, '1.6.9')

    const contents = JSON.parse(
      await readFile(join(directory, 'soma-resource-catalog.cache.json'), 'utf8')
    )
    expect(contents).toEqual(catalog)
  })
})
