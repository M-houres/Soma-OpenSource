import { generateKeyPairSync } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  createSomaCasePackageTrustResolver,
  loadSomaCasePackageTrustAnchors
} from './case-package-delivery'

const roots: string[] = []

const makeTrustRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-trust-'))
  roots.push(root)
  return root
}

const publicKey = (): string => {
  const keys = generateKeyPairSync('ed25519')
  return keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Soma case package trust anchors', () => {
  it('loads the development override without falling back to another key', () => {
    const key = publicKey()
    const anchors = loadSomaCasePackageTrustAnchors({
      environment: {
        SOMA_CASE_PACKAGE_KEY_ID: 'development-key',
        SOMA_CASE_PACKAGE_PUBLIC_KEY: key
      }
    })
    const resolveTrust = createSomaCasePackageTrustResolver(anchors)

    expect(resolveTrust('development-key')).toEqual({
      keyId: 'development-key',
      publicKey: key
    })
    expect(resolveTrust('other-key')).toBeUndefined()
  })

  it('loads active bundled keys and ignores retired keys', async () => {
    const root = await makeTrustRoot()
    const file = join(root, 'case-package-trust.json')
    const activeOne = publicKey()
    const activeTwo = publicKey()
    const retired = publicKey()
    await writeFile(
      file,
      JSON.stringify({
        schemaVersion: 1,
        keys: [
          { keyId: 'release-2026-a', publicKey: activeOne, status: 'active' },
          { keyId: 'release-2025-retired', publicKey: retired, status: 'retired' },
          { keyId: 'release-2027-b', publicKey: activeTwo, status: 'active' }
        ]
      })
    )

    const anchors = loadSomaCasePackageTrustAnchors({
      environment: {},
      builtinTrustFile: file
    })
    const resolveTrust = createSomaCasePackageTrustResolver(anchors)

    expect(anchors.map((anchor) => anchor.keyId)).toEqual(['release-2026-a', 'release-2027-b'])
    expect(resolveTrust('release-2027-b')?.publicKey).toBe(activeTwo)
    expect(resolveTrust('release-2025-retired')).toBeUndefined()
  })

  it('resolves the trust store actually shipped with this source tree', () => {
    const anchors = loadSomaCasePackageTrustAnchors({
      environment: {},
      builtinTrustFile: resolve(process.cwd(), 'resources', 'case-package-trust.json')
    })
    expect(anchors).toEqual([
      {
        keyId: 'soma-cases-production-2026-10',
        publicKey: 'MCowBQYDK2VwAyEAo0Nl+sRAMOoMnFYGJ/XofSqD+NYvrY/LkNwPGbAICl0='
      },
      {
        keyId: 'soma-cases-production-2026-10-r1',
        publicKey: 'MCowBQYDK2VwAyEAm31f3ztoRdXqKMu7rjstRSsKlMAu0ISlh/gihoDw+Aw='
      }
    ])
  })

  it('does not trust the staging case signing key in the production trust store', () => {
    const anchors = loadSomaCasePackageTrustAnchors({
      environment: {},
      builtinTrustFile: resolve(process.cwd(), 'resources', 'case-package-trust.json')
    })

    expect(anchors.map(({ keyId }) => keyId)).not.toContain('soma-cases-staging-2026-10')
  })

  it('fails closed for missing, malformed, oversized, or cryptographically invalid trust data', async () => {
    const root = await makeTrustRoot()
    expect(
      loadSomaCasePackageTrustAnchors({
        environment: {},
        builtinTrustFile: join(root, 'missing.json')
      })
    ).toEqual([])

    const malformed = join(root, 'malformed.json')
    await writeFile(malformed, '{not-json')
    expect(() =>
      loadSomaCasePackageTrustAnchors({ environment: {}, builtinTrustFile: malformed })
    ).toThrow(/valid JSON/u)

    const oversized = join(root, 'oversized.json')
    await writeFile(oversized, 'x'.repeat(65 * 1024))
    expect(() =>
      loadSomaCasePackageTrustAnchors({ environment: {}, builtinTrustFile: oversized })
    ).toThrow(/too large/u)

    const invalidKey = join(root, 'invalid-key.json')
    await writeFile(
      invalidKey,
      JSON.stringify({
        schemaVersion: 1,
        keys: [{ keyId: 'release-invalid', publicKey: 'not-a-key', status: 'active' }]
      })
    )
    expect(() =>
      loadSomaCasePackageTrustAnchors({ environment: {}, builtinTrustFile: invalidKey })
    ).toThrow(/public key is invalid/u)

    expect(() =>
      loadSomaCasePackageTrustAnchors({
        environment: { SOMA_CASE_PACKAGE_KEY_ID: 'incomplete' }
      })
    ).toThrow(/configuration is incomplete/u)
  })
})
