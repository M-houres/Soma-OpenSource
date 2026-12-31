import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { FileMarketplaceRevocationCache, type MarketplaceRevocationCache } from './revocation-cache'
import { SkillMarketplaceService } from './service'

const rootBytes = readFileSync(
  new URL('./__fixtures__/marketplace/marketplace.json', import.meta.url)
)
const indexPath = 'indexes/5156d4017c34a7cc4736da0e5cbc46dcc7a24937fb0d40f1d937385493df203f.json'
const indexBytes = readFileSync(
  new URL('./__fixtures__/marketplace/release-index.json', import.meta.url)
)
const skillId = 'abstract-trimmer'
const skillVersion = '1.0.0'
const snapshotId = (JSON.parse(rootBytes.toString()) as { revision: string }).revision
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const publicKeyBase64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
const trust = { keyId: 'soma-skills-test-revocations', publicKey: publicKeyBase64 }
const source = {
  repository: 'test/marketplace',
  ref: 'published',
  cdnBaseUrl: 'https://test.invalid/skill-marketplace/v1/',
  trust,
  githubFallback: false
}

const envelope = (bytes: Uint8Array): Buffer =>
  Buffer.from(
    JSON.stringify({
      schema_version: 1,
      algorithm: 'ed25519',
      key_id: trust.keyId,
      public_key: trust.publicKey,
      signature: sign(null, bytes, privateKey).toString('base64')
    })
  )

const catalogSignature = envelope(rootBytes)

type Revocation = { id: string; version: string | null; reason: string }
const signedRevocations = (revocations: Revocation[]): { bytes: Buffer; signature: Buffer } => {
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
  return { bytes, signature: envelope(bytes) }
}

const transport = (initialRevocations = signedRevocations([])) => {
  let revocations = initialRevocations
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    const url = String(input)
    if (url.endsWith('/marketplace.json')) return new Response(rootBytes.toString())
    if (url.endsWith('/marketplace.json.sig')) return new Response(catalogSignature.toString())
    if (url.endsWith(`/${indexPath}`)) return new Response(indexBytes.toString())
    if (url.endsWith('/revocations.json')) return new Response(revocations.bytes.toString())
    if (url.endsWith('/revocations.json.sig')) return new Response(revocations.signature.toString())
    throw new Error(`Unexpected request: ${url}`)
  })
  return {
    fetch,
    setRevocations: (next: { bytes: Buffer; signature: Buffer }) => {
      revocations = next
    }
  }
}

const serviceFor = (fetch: typeof globalThis.fetch, revocationCache?: MarketplaceRevocationCache) =>
  new SkillMarketplaceService(fetch, { source, revocationCache })

describe('Skill revocation enforcement', () => {
  it('hides an exact withdrawn version while retaining other versions', async () => {
    const other = transport(
      signedRevocations([{ id: skillId, version: '0.9.0', reason: 'security' }])
    )
    const service = serviceFor(other.fetch)
    expect(await service.revocationAccess()).toMatchObject({ kind: 'available' })
    expect(await service.list()).toMatchObject({ ok: true })
    const visible = await service.list()
    expect(visible.ok ? visible.value.entries.map((entry) => entry.id) : []).toContain(skillId)

    const exact = transport(
      signedRevocations([{ id: skillId, version: skillVersion, reason: 'security' }])
    )
    const withdrawn = serviceFor(exact.fetch)
    await withdrawn.revocationAccess()
    const catalog = await withdrawn.list()
    expect(catalog.ok ? catalog.value.entries.map((entry) => entry.id) : []).not.toContain(skillId)
    expect(await withdrawn.detail({ snapshotId, id: skillId })).toEqual({
      ok: false,
      error: 'revoked'
    })
    expect(await withdrawn.download({ snapshotId, id: skillId })).toEqual({
      ok: false,
      error: 'revoked'
    })
  })

  it('treats an unpublished feed as empty and never lets a later 404 erase prior revocations', async () => {
    const unpublished = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = String(input)
      if (url.endsWith('/revocations.json') || url.endsWith('/revocations.json.sig'))
        return new Response(null, { status: 404 })
      throw new Error(`Unexpected request: ${url}`)
    })
    const empty = serviceFor(unpublished)
    expect(await empty.revocationAccess()).toEqual({
      kind: 'available',
      revision: null,
      entries: [],
      revalidate: false
    })

    const published = transport(
      signedRevocations([{ id: skillId, version: null, reason: 'withdrawn' }])
    )
    const service = serviceFor(published.fetch)
    await service.revocationAccess()
    published.fetch.mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/revocations.json') || url.endsWith('/revocations.json.sig'))
        return new Response(null, { status: 404 })
      if (url.endsWith('/marketplace.json')) return new Response(rootBytes.toString())
      if (url.endsWith('/marketplace.json.sig')) return new Response(catalogSignature.toString())
      if (url.endsWith(`/${indexPath}`)) return new Response(indexBytes.toString())
      throw new Error(`Unexpected request: ${url}`)
    })
    expect(await service.revocationAccess(true)).toMatchObject({
      kind: 'available',
      entries: [{ id: skillId, version: null }],
      revalidate: false
    })
  })

  it('restores a verified revocation cache offline and discards a corrupt cache', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-skill-revocations-'))
    try {
      const online = serviceFor(
        transport(signedRevocations([{ id: skillId, version: null, reason: 'security' }])).fetch,
        new FileMarketplaceRevocationCache(directory)
      )
      expect(await online.revocationAccess()).toMatchObject({ kind: 'available' })

      const offline = vi.fn<typeof fetch>(async () => {
        throw new Error('offline')
      })
      const restarted = serviceFor(offline, new FileMarketplaceRevocationCache(directory))
      expect(await restarted.revocationAccess()).toMatchObject({
        kind: 'available',
        entries: [{ id: skillId, version: null, reason: 'security' }],
        revalidate: true
      })

      await writeFile(join(directory, 'revocations.json'), '{}')
      const corrupted = serviceFor(offline, new FileMarketplaceRevocationCache(directory))
      expect(await corrupted.revocationAccess()).toEqual({
        kind: 'unavailable',
        error: 'network'
      })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('fails closed when the signed revocation feed becomes corrupt despite a verified cache', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-skill-revocations-corrupt-'))
    try {
      const feed = transport(
        signedRevocations([{ id: skillId, version: null, reason: 'security' }])
      )
      const first = serviceFor(feed.fetch, new FileMarketplaceRevocationCache(directory))
      expect(await first.revocationAccess()).toMatchObject({
        kind: 'available',
        entries: [{ id: skillId, version: null }]
      })

      const valid = signedRevocations([{ id: skillId, version: null, reason: 'security' }])
      feed.setRevocations({ ...valid, signature: Buffer.from('{}') })
      const restarted = serviceFor(feed.fetch, new FileMarketplaceRevocationCache(directory))

      expect(await restarted.revocationAccess(true)).toEqual({
        kind: 'unavailable',
        error: 'integrity'
      })
      expect(await restarted.list({ forceRefresh: true })).toEqual({
        ok: false,
        error: 'revocation-unavailable'
      })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('makes a withdrawn Skill visible again after a signed rollback', async () => {
    const feed = transport(signedRevocations([{ id: skillId, version: null, reason: 'withdrawn' }]))
    const service = serviceFor(feed.fetch)
    await service.revocationAccess()
    const hidden = await service.list()
    expect(hidden.ok ? hidden.value.entries.map((entry) => entry.id) : []).not.toContain(skillId)

    feed.setRevocations(signedRevocations([]))
    expect(await service.revocationAccess(true)).toMatchObject({ kind: 'available', entries: [] })
    const restored = await service.list({ forceRefresh: true })
    expect(restored.ok ? restored.value.entries.map((entry) => entry.id) : []).toContain(skillId)
  })

  it('refreshes the signed revocation feed when the catalog is force-refreshed inside the TTL', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-skill-revocations-refresh-'))
    try {
      const feed = transport(signedRevocations([]))
      const service = serviceFor(feed.fetch, new FileMarketplaceRevocationCache(directory))

      await service.list()
      const before = await service.list()
      expect(before.ok ? before.value.entries.map((entry) => entry.id) : []).toContain(skillId)

      feed.setRevocations(
        signedRevocations([{ id: skillId, version: skillVersion, reason: 'security' }])
      )
      const after = await service.list({ forceRefresh: true })
      expect(after.ok ? after.value.entries.map((entry) => entry.id) : []).not.toContain(skillId)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('fails the catalog closed when no revocation state can be verified', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-skill-revocations-unavailable-'))
    try {
      const fetch = vi.fn<typeof globalThis.fetch>(async () => {
        throw new Error('offline')
      })
      const service = serviceFor(fetch, new FileMarketplaceRevocationCache(directory))
      expect(await service.list({ forceRefresh: true })).toEqual({
        ok: false,
        error: 'revocation-unavailable'
      })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('fails closed with an actionable storage error when a verified feed cannot be cached', async () => {
    const storageError = Object.assign(new Error('ENOSPC: no space left on device'), {
      code: 'ENOSPC'
    })
    const revocationCache: MarketplaceRevocationCache = {
      read: vi.fn(async () => null),
      write: vi.fn(async () => {
        throw storageError
      })
    }
    const service = serviceFor(transport(signedRevocations([])).fetch, revocationCache)

    expect(await service.revocationAccess(true)).toEqual({
      kind: 'unavailable',
      error: 'storage'
    })
    expect(await service.list({ forceRefresh: true })).toEqual({
      ok: false,
      error: 'revocation-unavailable'
    })
  })

  it('fails closed for installation when no revocation state can be verified', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error('offline')
    })
    const service = serviceFor(fetch)
    expect(await service.revocationAccess()).toEqual({ kind: 'unavailable', error: 'network' })
  })
})
