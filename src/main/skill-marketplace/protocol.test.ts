import { createHash, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  RETIRED_MARKETPLACE_TRUST,
  verifyMarketplaceRevocations,
  verifyMarketplaceRoot
} from './protocol'

const rootBytes = readFileSync(
  new URL('./__fixtures__/marketplace/marketplace.json', import.meta.url)
)

describe('marketplace signing trust', () => {
  it('verifies a root signed by a configured Soma key instead of the upstream key', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const publicSpki = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
    const signature = sign(null, rootBytes, privateKey).toString('base64')
    const envelope = Buffer.from(
      JSON.stringify({
        schema_version: 1,
        algorithm: 'ed25519',
        key_id: 'soma-skills-test-1',
        public_key: publicSpki,
        signature
      })
    )
    expect(
      verifyMarketplaceRoot(rootBytes, envelope, {
        keyId: 'soma-skills-test-1',
        publicKey: publicSpki
      })
    ).toMatchObject({ protocol: 'openscience-skill-marketplace' })
    expect(() =>
      verifyMarketplaceRoot(rootBytes, envelope, {
        keyId: 'different-key',
        publicKey: publicSpki
      })
    ).toThrow('signing key mismatch')
  })

  it('rejects a retired signing key even when the caller supplies it', () => {
    const retired = RETIRED_MARKETPLACE_TRUST[0]
    expect(() =>
      verifyMarketplaceRoot(rootBytes, Buffer.from('{}'), {
        keyId: retired.keyId,
        publicKey: retired.publicKey
      })
    ).toThrow('Revoked marketplace signing key')
  })
})

describe('Skill revocation trust', () => {
  const signedRevocations = (
    revocations: Array<{ id: string; version: string | null; reason: string }>
  ) => {
    const { privateKey } = generateKeyPairSync('ed25519')
    const publicSpki = createPublicKey(privateKey)
      .export({ format: 'der', type: 'spki' })
      .toString('base64')
    const body = {
      schema_version: 1 as const,
      protocol: 'soma-skill-revocations' as const,
      generated_at: '2026-10-23T12:00:00.000Z',
      previous_revision: null,
      revocations: revocations.map((entry) => ({
        ...entry,
        revoked_at: '2026-10-23T12:00:00.000Z'
      }))
    }
    const revision = createHash('sha256')
      .update(JSON.stringify(body, null, 2) + '\n')
      .digest('hex')
    const bytes = Buffer.from(JSON.stringify({ ...body, revision }, null, 2) + '\n')
    const signature = Buffer.from(
      JSON.stringify({
        schema_version: 1,
        algorithm: 'ed25519',
        key_id: 'soma-skills-test-1',
        public_key: publicSpki,
        signature: sign(null, bytes, privateKey).toString('base64')
      })
    )
    return {
      bytes,
      signature,
      trust: { keyId: 'soma-skills-test-1', publicKey: publicSpki },
      privateKey
    }
  }

  it('verifies a signed, version-scoped revocation document', () => {
    const feed = signedRevocations([
      { id: 'withdrawn-skill', version: '1.2.3', reason: 'security' }
    ])
    expect(verifyMarketplaceRevocations(feed.bytes, feed.signature, feed.trust)).toMatchObject({
      protocol: 'soma-skill-revocations',
      revocations: [{ id: 'withdrawn-skill', version: '1.2.3', reason: 'security' }]
    })
  })

  it('rejects a changed body, a changed signature and a wrong trust key', () => {
    const feed = signedRevocations([])
    const changed = Buffer.from(feed.bytes.toString().replace('[]', '[]\n '))
    expect(() => verifyMarketplaceRevocations(changed, feed.signature, feed.trust)).toThrow()
    const signature = JSON.parse(feed.signature.toString()) as { signature: string }
    signature.signature = `${signature.signature[0] === 'A' ? 'B' : 'A'}${signature.signature.slice(1)}`
    expect(() =>
      verifyMarketplaceRevocations(feed.bytes, Buffer.from(JSON.stringify(signature)), feed.trust)
    ).toThrow('Invalid revocation signature')
    expect(() =>
      verifyMarketplaceRevocations(feed.bytes, feed.signature, {
        ...feed.trust,
        keyId: 'another-key'
      })
    ).toThrow('signing key mismatch')
  })

  it('rejects a valid signature over a body whose revision hash is wrong', () => {
    const feed = signedRevocations([])
    const document = JSON.parse(feed.bytes.toString()) as Record<string, unknown>
    document.revision = '0'.repeat(64)
    const bytes = Buffer.from(JSON.stringify(document, null, 2) + '\n')
    const signature = Buffer.from(
      JSON.stringify({
        schema_version: 1,
        algorithm: 'ed25519',
        key_id: feed.trust.keyId,
        public_key: feed.trust.publicKey,
        signature: sign(null, bytes, feed.privateKey).toString('base64')
      })
    )
    expect(() => verifyMarketplaceRevocations(bytes, signature, feed.trust)).toThrow(
      'Revocation revision mismatch'
    )
  })

  it('rejects duplicate Skill/version entries even with a valid signature', () => {
    const feed = signedRevocations([
      { id: 'duplicate-skill', version: null, reason: 'security' },
      { id: 'duplicate-skill', version: null, reason: 'withdrawn' }
    ])
    expect(() => verifyMarketplaceRevocations(feed.bytes, feed.signature, feed.trust)).toThrow(
      'Duplicate Skill revocation'
    )
  })
})
