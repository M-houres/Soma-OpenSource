import { z } from 'zod'
import type {
  SkillMarketplaceCatalog,
  SkillMarketplaceCatalogRequest,
  SkillMarketplaceDetail,
  SkillMarketplaceDetailRequest,
  SkillMarketplaceBatchRequest,
  SkillMarketplaceResult
} from '../../shared/skill-marketplace'
import { createLogger } from '@aipoch/diagnostics/node'
import {
  marketplaceReceiptSchema,
  verifyMarketplacePackage,
  type MarketplacePackage
} from './package'
import {
  toMarketplaceEntry,
  verifyMarketplaceDetail,
  verifyMarketplaceIndex,
  verifyMarketplaceRevocations,
  verifyMarketplaceRoot,
  type MarketplaceRevocations,
  type MarketplaceRoot
} from './protocol'
import { sha256 } from './protocol'
import type { MarketplaceCatalogCache } from './catalog-cache'
import type { MarketplaceRevocationCache } from './revocation-cache'
import { isSomaQuarantinedSkill } from '../../shared/soma-skill-quarantine'
import { isSomaMarketplaceSkillExcluded } from '../../shared/soma-skill-curation'
import { resolveSkillMarketplaceSource, type SkillMarketplaceSource } from './source'

const CATALOG_TTL_MS = 5 * 60 * 1000
const REVOCATION_TTL_MS = 5 * 60 * 1000
// Discovery is a foreground operation: a stalled mirror must fail while the user is still waiting.
// Keep this below the Web RPC deadline instead of letting the signed catalog fallback run for minutes.
const CATALOG_DISCOVERY_TIMEOUT_MS = 25_000
const CATALOG_CDN_TIMEOUT_MS = 13_000
const CATALOG_FALLBACK_TIMEOUT_MS = CATALOG_DISCOVERY_TIMEOUT_MS - CATALOG_CDN_TIMEOUT_MS
const MIRROR_ATTEMPT_TIMEOUT_MS = 12_000
const LARGE_ASSET_ATTEMPT_TIMEOUT_MS = 150_000
const DETAIL_CACHE_LIMIT = 128
const ASSET_RANGE_BYTES = 64 * 1024
const ASSET_RANGE_CONCURRENCY = 3
const catalogRequest = z
  .strictObject({
    forceRefresh: z.boolean().optional(),
    snapshotId: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional()
  })
  .refine((value) => !value.snapshotId || value.forceRefresh === undefined)
const detailRequest = z.strictObject({
  snapshotId: z.string().regex(/^[a-f0-9]{64}$/),
  id: z
    .string()
    .max(128)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
})
class NetworkError extends Error {}
class StorageError extends Error {}

export type MarketplaceRevocationEntry = Readonly<{
  id: string
  version: string | null
  reason: MarketplaceRevocations['revocations'][number]['reason']
  revokedAt: string
}>

export type MarketplaceRevocationAccess =
  | {
      kind: 'available'
      revision: string | null
      entries: readonly MarketplaceRevocationEntry[]
      revalidate: boolean
    }
  | { kind: 'unavailable'; error: 'network' | 'integrity' | 'storage' }

type RevocationState = {
  revision: string | null
  entries: readonly MarketplaceRevocationEntry[]
  checkedAt: number
}

type ReadRange = Readonly<{ start: number; end: number }>

// Owns remote verification; package writes remain in the existing UserSkillRepository transaction.
export class SkillMarketplaceService {
  private readonly snapshots = new Map<string, MarketplaceRoot>()
  private readonly retainedSnapshots = new Map<string, number>()
  private readonly source: SkillMarketplaceSource
  private readonly cache?: MarketplaceCatalogCache
  private readonly revocationCache?: MarketplaceRevocationCache
  private pending?: Promise<SkillMarketplaceResult<SkillMarketplaceCatalog>>
  private current?: { catalog: SkillMarketplaceCatalog; checkedAt: number }
  private cacheLoaded = false
  private cacheLoading?: Promise<void>
  private revocationState?: RevocationState
  private revocationCacheLoaded = false
  private revocationCacheLoading?: Promise<void>
  private revocationPending?: Promise<MarketplaceRevocationAccess>
  private readonly details = new Map<string, SkillMarketplaceDetail>()
  private readonly pendingDetails = new Map<
    string,
    Promise<SkillMarketplaceResult<SkillMarketplaceDetail>>
  >()

  constructor(
    private readonly fetch: typeof globalThis.fetch = globalThis.fetch,
    options: {
      source?: SkillMarketplaceSource
      cache?: MarketplaceCatalogCache
      revocationCache?: MarketplaceRevocationCache
    } = {}
  ) {
    this.source = options.source ?? resolveSkillMarketplaceSource()
    this.cache = options.cache
    this.revocationCache = options.revocationCache
  }

  retainSnapshot(request: SkillMarketplaceBatchRequest): (() => void) | undefined {
    const root = this.snapshots.get(request.snapshotId)
    if (!root) return
    const versions = new Map(root.skills.map(({ id, version }) => [id, version]))
    if (request.items.some(({ id, version }) => versions.get(id) !== version)) return
    const { snapshotId } = request
    this.retainedSnapshots.set(snapshotId, (this.retainedSnapshots.get(snapshotId) ?? 0) + 1)
    let released = false
    return () => {
      if (released) return
      released = true
      const count = (this.retainedSnapshots.get(snapshotId) ?? 1) - 1
      if (count) this.retainedSnapshots.set(snapshotId, count)
      else this.retainedSnapshots.delete(snapshotId)
      this.pruneSnapshots()
    }
  }

  private pruneSnapshots(): void {
    for (const id of this.snapshots.keys()) {
      if (this.snapshots.size <= 4) break
      if (!this.retainedSnapshots.has(id)) {
        this.snapshots.delete(id)
        for (const key of this.details.keys())
          if (key.startsWith(`${id}/`)) this.details.delete(key)
      }
    }
  }

  private async read(
    url: string,
    limit: number,
    signal = AbortSignal.timeout(15000),
    githubAsset = false,
    range?: ReadRange
  ): Promise<Uint8Array> {
    try {
      const binary = githubAsset || url.endsWith('.zip')
      // Soma's signed origin can be slow from some regions. Keep every request bounded, but do
      // not fail a valid signed catalog or package solely because transfer time exceeds 5 seconds.
      signal = AbortSignal.any([signal, AbortSignal.timeout(binary ? 120000 : 60000)])
      const headers: Record<string, string> = {
        Accept: binary ? 'application/octet-stream' : 'application/json',
        ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {})
      }
      let response = await this.fetch(url, {
        signal,
        credentials: 'omit',
        redirect: githubAsset ? 'manual' : 'error',
        headers
      })
      // GitHub Release downloads redirect to its asset host. Never forward credentials or follow
      // publisher-controlled hosts, local addresses, or a redirect chain beyond this single hop.
      if (githubAsset && [301, 302, 303, 307, 308].includes(response.status)) {
        const location = new URL(response.headers.get('location') ?? '', url)
        await response.body?.cancel()
        if (
          location.protocol !== 'https:' ||
          location.hostname !== 'release-assets.githubusercontent.com' ||
          location.port ||
          location.username ||
          location.password
        )
          throw new NetworkError('Invalid asset redirect')
        response = await this.fetch(location.href, {
          signal,
          redirect: 'error',
          credentials: 'omit',
          headers
        })
      }
      if (!response.ok || !response.body) throw new NetworkError('Metadata unavailable')
      return await this.consume(response, limit, range)
    } catch (error) {
      if (error instanceof Error && error.message === 'Metadata exceeds limit') throw error
      createLogger('skill-marketplace').warn('Marketplace request failed', {
        origin: new URL(url).origin,
        reason: error instanceof Error ? error.message : 'Unknown network failure'
      })
      throw new NetworkError('Metadata request failed')
    }
  }

  private async consume(response: Response, limit: number, range?: ReadRange): Promise<Uint8Array> {
    if (!response.body) throw new NetworkError('Metadata unavailable')
    const reader = response.body.getReader()
    let done = false
    try {
      if (Number(response.headers.get('content-length')) > limit)
        throw new Error('Metadata exceeds limit')
      const chunks: Uint8Array[] = []
      let size = 0
      while (true) {
        const next = await reader.read()
        if (next.done) {
          done = true
          break
        }
        size += next.value.byteLength
        if (size > limit) throw new Error('Metadata exceeds limit')
        chunks.push(next.value)
      }
      const bytes = Buffer.concat(chunks, size)
      if (range && bytes.byteLength !== range.end - range.start + 1) {
        throw new NetworkError('Range response length mismatch')
      }
      return bytes
    } finally {
      if (!done) await reader.cancel().catch(() => undefined)
      reader.releaseLock()
    }
  }

  // Revocation discovery distinguishes an unpublished feed (404) from an unreachable or invalid
  // feed. Only 404 may mean "no revocation revision exists"; a half-present pair is an integrity
  // failure and never advances local safety state.
  private async readOptional(
    url: string,
    limit: number,
    signal: AbortSignal
  ): Promise<Uint8Array | null> {
    try {
      const response = await this.fetch(url, {
        signal,
        credentials: 'omit',
        redirect: 'error',
        headers: { Accept: 'application/json' }
      })
      if (response.status === 404) {
        await response.body?.cancel()
        return null
      }
      if (!response.ok || !response.body) throw new NetworkError('Revocation metadata unavailable')
      return await this.consume(response, limit)
    } catch (error) {
      if (error instanceof Error && error.message === 'Metadata exceeds limit') throw error
      createLogger('skill-marketplace').warn('Skill revocation request failed', {
        origin: new URL(url).origin,
        reason: error instanceof Error ? error.message : 'Unknown network failure'
      })
      throw new NetworkError('Revocation metadata request failed')
    }
  }

  private assetUrl(revision: string, path: string): string {
    const extension = path.endsWith('.zip') ? '.zip' : '.json'
    return `https://github.com/${this.source.repository}/releases/download/catalog-${revision}/${sha256(Buffer.from(path))}${extension}`
  }

  private async readObject<T>(
    root: MarketplaceRoot,
    path: string,
    limit: number,
    verify: (bytes: Uint8Array) => T,
    signal = AbortSignal.timeout(25000),
    options: { expectedBytes?: number; attemptTimeoutMs?: number } = {},
    baseUrl = this.source.cdnBaseUrl
  ): Promise<T> {
    let failure: unknown
    const urls = [new URL(path, baseUrl).href]
    if (this.source.githubFallback) urls.push(this.assetUrl(root.revision, path))
    for (const [index, url] of urls.entries()) {
      // Bound each mirror separately so a stalled first mirror cannot consume the fallback's
      // budget while the overall operation deadline is still live.
      const attemptSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(options.attemptTimeoutMs ?? MIRROR_ATTEMPT_TIMEOUT_MS)
      ])
      try {
        // GitHub metadata assets redirect too; CDN requests never follow redirects.
        const bytes =
          options.expectedBytes !== undefined && path.endsWith('.zip')
            ? await this.readRanges(url, limit, attemptSignal, options.expectedBytes, index === 1)
            : await this.read(url, limit, attemptSignal, index === 1)
        return verify(bytes)
      } catch (error) {
        // Preserve an integrity failure when the other mirror is merely unavailable.
        if (!failure || !(error instanceof NetworkError)) failure = error
        if (signal.aborted) break
      }
    }
    throw failure
  }

  private async readRanges(
    url: string,
    limit: number,
    signal: AbortSignal,
    expectedBytes: number,
    githubAsset = false
  ): Promise<Uint8Array> {
    if (!Number.isSafeInteger(expectedBytes) || expectedBytes <= 0 || expectedBytes > limit) {
      throw new Error('Artifact exceeds the download limit')
    }
    const parts = new Array<Uint8Array>(Math.ceil(expectedBytes / ASSET_RANGE_BYTES))
    let next = 0
    const worker = async (): Promise<void> => {
      while (next < parts.length) {
        const index = next++
        const start = index * ASSET_RANGE_BYTES
        const end = Math.min(start + ASSET_RANGE_BYTES, expectedBytes) - 1
        let lastError: unknown
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            parts[index] = await this.read(url, end - start + 1, signal, githubAsset, {
              start,
              end
            })
            lastError = undefined
            break
          } catch (error) {
            lastError = error
            if (signal.aborted) break
          }
        }
        if (lastError) throw lastError
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(ASSET_RANGE_CONCURRENCY, parts.length) }, worker)
    )
    const bytes = Buffer.concat(parts, expectedBytes)
    if (bytes.byteLength !== expectedBytes) {
      throw new NetworkError('Artifact download was incomplete')
    }
    return bytes
  }

  private async readRoot(baseUrl: string, signal: AbortSignal): Promise<MarketplaceRoot> {
    // Keep each root/signature pair on one mirror. Never mix independently promoted pairs.
    const [bytes, signature] = await Promise.all([
      this.read(new URL('marketplace.json', baseUrl).href, 4 * 1024 * 1024, signal),
      this.read(new URL('marketplace.json.sig', baseUrl).href, 4096, signal)
    ])
    const root = verifyMarketplaceRoot(bytes, signature, this.source.trust)
    if (!this.snapshots.has(root.revision)) {
      await this.readObject(
        root,
        root.release_index.path,
        8 * 1024 * 1024,
        (bytes) => verifyMarketplaceIndex(bytes, root),
        signal,
        {},
        baseUrl
      )
    }
    if (this.cache) {
      try {
        await this.cache.write(this.source.trust, bytes, signature)
      } catch (error) {
        throw new StorageError(
          error instanceof Error ? error.message : 'Marketplace catalog cache write failed'
        )
      }
    }
    return root
  }

  private loadCache(): Promise<void> | undefined {
    if (this.cacheLoaded || !this.cache) return undefined
    if (!this.cacheLoading) {
      this.cacheLoading = this.cache
        .read(this.source.trust)
        .then((cached) => {
          if (cached && !this.current) this.remember(cached.root, -Infinity)
        })
        .catch(() => undefined)
        .finally(() => {
          this.cacheLoaded = true
          this.cacheLoading = undefined
        })
    }
    return this.cacheLoading
  }

  private loadRevocationCache(): Promise<void> | undefined {
    if (this.revocationCacheLoaded || !this.revocationCache) return undefined
    if (!this.revocationCacheLoading) {
      this.revocationCacheLoading = this.revocationCache
        .read(this.source.trust)
        .then((cached) => {
          if (cached && !this.revocationState) {
            this.revocationState = {
              revision: cached.document.revision,
              entries: cached.document.revocations.map((entry) => ({
                id: entry.id,
                version: entry.version,
                reason: entry.reason,
                revokedAt: entry.revoked_at
              })),
              // Cached safety state is usable offline but never advertised as fresh.
              checkedAt: -Infinity
            }
          }
        })
        .catch(() => undefined)
        .finally(() => {
          this.revocationCacheLoaded = true
          this.revocationCacheLoading = undefined
        })
    }
    return this.revocationCacheLoading
  }

  private revocationAccessFromState(revalidate: boolean): MarketplaceRevocationAccess {
    return {
      kind: 'available',
      revision: this.revocationState?.revision ?? null,
      entries: this.revocationState?.entries ?? [],
      revalidate
    }
  }

  async revocationAccess(forceRefresh = false): Promise<MarketplaceRevocationAccess> {
    return this.refreshRevocations(forceRefresh)
  }

  private async refreshRevocations(force: boolean): Promise<MarketplaceRevocationAccess> {
    const cacheLoading = this.loadRevocationCache()
    if (cacheLoading) await cacheLoading
    if (
      !force &&
      this.revocationState &&
      Date.now() - this.revocationState.checkedAt < REVOCATION_TTL_MS
    ) {
      return this.revocationAccessFromState(false)
    }
    if (!this.revocationPending) {
      this.revocationPending = this.loadRevocations().finally(() => {
        this.revocationPending = undefined
      })
    }
    return this.revocationPending
  }

  private async loadRevocations(): Promise<MarketplaceRevocationAccess> {
    try {
      const signal = AbortSignal.timeout(15000)
      const [feed, signature] = await Promise.all([
        this.readOptional(
          new URL('revocations.json', this.source.cdnBaseUrl).href,
          4 * 1024 * 1024,
          signal
        ),
        this.readOptional(
          new URL('revocations.json.sig', this.source.cdnBaseUrl).href,
          4096,
          signal
        )
      ])
      if (feed === null && signature === null) {
        // A server with no published revision is equivalent to an empty first revision. Never let
        // an accidental 404 roll back a revocation that was already verified and cached.
        if (!this.revocationState) {
          this.revocationState = { revision: null, entries: [], checkedAt: Date.now() }
        } else {
          this.revocationState = { ...this.revocationState, checkedAt: Date.now() }
        }
        createLogger('skill-marketplace').info('Skill revocation feed unpublished', {
          revision: this.revocationState.revision,
          entries: this.revocationState.entries.length
        })
        return this.revocationAccessFromState(false)
      }
      if (!feed || !signature) throw new Error('Incomplete Skill revocation feed')
      const document = verifyMarketplaceRevocations(feed, signature, this.source.trust)
      if (this.revocationCache) {
        try {
          await this.revocationCache.write(this.source.trust, feed, signature)
        } catch (error) {
          throw new StorageError(
            error instanceof Error ? error.message : 'Skill revocation cache write failed'
          )
        }
      }
      this.revocationState = {
        revision: document.revision,
        entries: document.revocations.map((entry) => ({
          id: entry.id,
          version: entry.version,
          reason: entry.reason,
          revokedAt: entry.revoked_at
        })),
        checkedAt: Date.now()
      }
      createLogger('skill-marketplace').info('Skill revocation feed verified', {
        revision: document.revision,
        entries: document.revocations.length
      })
      return this.revocationAccessFromState(false)
    } catch (error) {
      const kind =
        error instanceof NetworkError
          ? 'network'
          : error instanceof StorageError
            ? 'storage'
            : 'integrity'
      createLogger('skill-marketplace').warn('Skill revocation feed rejected', {
        kind,
        reason: error instanceof Error ? error.message : 'Unknown revocation failure'
      })
      if (kind !== 'network') {
        if (this.revocationState)
          this.revocationState = { ...this.revocationState, checkedAt: -Infinity }
        return { kind: 'unavailable', error: kind }
      }
      if (this.revocationState) {
        // Last verified state remains authoritative. Force another remote attempt on the next
        // boundary instead of presenting the stale cache as freshly checked.
        this.revocationState = { ...this.revocationState, checkedAt: -Infinity }
        return this.revocationAccessFromState(true)
      }
      return { kind: 'unavailable', error: kind }
    }
  }

  private isRevoked(id: string, version: string | null): boolean {
    return (
      this.revocationState?.entries.some(
        (entry) => entry.id === id && (entry.version === null || entry.version === version)
      ) ?? false
    )
  }

  private withoutRevoked<T extends { id: string; version: string }>(entries: readonly T[]): T[] {
    return entries.filter((entry) => !this.isRevoked(entry.id, entry.version))
  }

  list(
    request?: SkillMarketplaceCatalogRequest
  ): Promise<SkillMarketplaceResult<SkillMarketplaceCatalog>> {
    const parsed = catalogRequest.safeParse(request ?? {})
    if (!parsed.success) return Promise.resolve({ ok: false, error: 'integrity' })
    const cacheLoading = this.loadCache()
    const revocationLoading = this.loadRevocationCache()
    if (!cacheLoading && !revocationLoading && !this.revocationCache)
      return this.listFromState(parsed.data)
    return Promise.all([cacheLoading, revocationLoading]).then(async () => {
      if (this.revocationCache) {
        // A forced catalog refresh must also force the safety feed. Otherwise a five-minute TTL can
        // keep a newly withdrawn release visible and admit it into the next task.
        const access = await this.refreshRevocations(parsed.data.forceRefresh === true)
        if (access.kind === 'unavailable')
          return { ok: false, error: 'revocation-unavailable' } as const
      }
      return this.listFromState(parsed.data)
    })
  }

  private listFromState(
    request?: SkillMarketplaceCatalogRequest
  ): Promise<SkillMarketplaceResult<SkillMarketplaceCatalog>> {
    const parsed = catalogRequest.safeParse(request ?? {})
    if (!parsed.success) return Promise.resolve({ ok: false, error: 'integrity' })
    if (parsed.data.snapshotId) {
      const root = this.snapshots.get(parsed.data.snapshotId)
      return Promise.resolve(
        root
          ? {
              ok: true,
              value: {
                snapshotId: parsed.data.snapshotId,
                revision: root.revision,
                entries: this.withoutRevoked(root.skills)
                  .filter(
                    (entry) =>
                      !isSomaQuarantinedSkill(entry.id) && !isSomaMarketplaceSkillExcluded(entry.id)
                  )
                  .map(toMarketplaceEntry)
              }
            }
          : { ok: false, error: 'snapshot-unavailable' }
      )
    }
    if (!parsed.data.forceRefresh && this.current) {
      return Promise.resolve({
        ok: true,
        value: {
          ...structuredClone(this.current.catalog),
          entries: this.withoutRevoked(this.current.catalog.entries),
          revalidate: Date.now() - this.current.checkedAt >= CATALOG_TTL_MS
        }
      })
    }
    // Only remote discovery is coalesced; local installation state is projected by Settings.
    if (!this.pending) {
      this.pending = this.load().finally(() => {
        this.pending = undefined
      })
    }
    return this.pending
  }

  private async load(): Promise<SkillMarketplaceResult<SkillMarketplaceCatalog>> {
    try {
      // Keep discovery below the Web RPC's 30s deadline. The CDN attempt gets its own budget so a
      // stalled mirror cannot consume the GitHub fallback's deadline.
      const cdnSignal = AbortSignal.timeout(CATALOG_CDN_TIMEOUT_MS)
      let cdnFailure: unknown
      try {
        return this.remember(await this.readRoot(this.source.cdnBaseUrl, cdnSignal))
      } catch (error) {
        cdnFailure = error
      }
      if (!this.source.githubFallback) throw cdnFailure
      const fallbackSignal = AbortSignal.timeout(CATALOG_FALLBACK_TIMEOUT_MS)
      try {
        const refBytes = await this.read(
          `https://api.github.com/repos/${this.source.repository}/git/ref/heads/${this.source.ref}`,
          16384,
          fallbackSignal
        )
        const ref = z
          .object({
            object: z.object({ type: z.literal('commit'), sha: z.string().regex(/^[a-f0-9]{40}$/) })
          })
          .parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(refBytes)))
        const commit = ref.object.sha
        return this.remember(
          await this.readRoot(
            `https://raw.githubusercontent.com/${this.source.repository}/${commit}/`,
            fallbackSignal
          )
        )
      } catch (error) {
        throw cdnFailure instanceof NetworkError ? error : cdnFailure
      }
    } catch (error) {
      if (error instanceof NetworkError && this.current) {
        // Keep only previously verified bytes. Expire the cache so the next visit retries;
        // installation still re-fetches and verifies the descriptor and package independently.
        this.current.checkedAt = -Infinity
        return {
          ok: true,
          value: {
            ...structuredClone(this.current.catalog),
            entries: this.withoutRevoked(this.current.catalog.entries),
            revalidate: true
          }
        }
      }
      this.current = undefined
      const kind =
        error instanceof NetworkError
          ? 'network'
          : error instanceof StorageError
            ? 'storage'
            : 'integrity'
      createLogger('skill-marketplace').warn('Skill Marketplace catalog rejected', {
        kind,
        reason: error instanceof Error ? error.message : 'Unknown catalog failure'
      })
      return { ok: false, error: kind }
    }
  }

  private remember(
    root: MarketplaceRoot,
    checkedAt = Date.now()
  ): SkillMarketplaceResult<SkillMarketplaceCatalog> {
    const snapshotId = root.revision
    this.snapshots.delete(snapshotId)
    this.snapshots.set(snapshotId, root)
    // Bounded, memory-only history lets an open detail survive a catalog refresh.
    this.pruneSnapshots()
    const catalog = {
      snapshotId,
      revision: root.revision,
      entries: this.withoutRevoked(root.skills)
        .filter(
          (entry) => !isSomaQuarantinedSkill(entry.id) && !isSomaMarketplaceSkillExcluded(entry.id)
        )
        .map(toMarketplaceEntry)
    }
    this.current = { catalog, checkedAt }
    return { ok: true, value: structuredClone(catalog) }
  }

  async detail(
    request: SkillMarketplaceDetailRequest
  ): Promise<SkillMarketplaceResult<SkillMarketplaceDetail>> {
    if (this.revocationCache) await this.refreshRevocations(false)
    const parsed = detailRequest.safeParse(request)
    if (!parsed.success) return { ok: false, error: 'snapshot-unavailable' }
    const { snapshotId, id } = parsed.data
    if (isSomaQuarantinedSkill(id) || isSomaMarketplaceSkillExcluded(id))
      return { ok: false, error: 'snapshot-unavailable' }
    const listing = this.snapshots.get(snapshotId)?.skills.find((entry) => entry.id === id)
    if (!listing) return { ok: false, error: 'snapshot-unavailable' }
    if (this.isRevoked(id, listing.version)) return { ok: false, error: 'revoked' }
    const key = `${snapshotId}/${id}`
    const cached = this.details.get(key)
    if (cached) {
      this.details.delete(key)
      this.details.set(key, cached)
      return { ok: true, value: structuredClone(cached) }
    }
    let pending = this.pendingDetails.get(key)
    if (!pending) {
      pending = this.loadDetail(snapshotId, listing).finally(() => this.pendingDetails.delete(key))
      this.pendingDetails.set(key, pending)
    }
    return structuredClone(await pending)
  }

  private async loadDetail(
    snapshotId: string,
    listing: MarketplaceRoot['skills'][number]
  ): Promise<SkillMarketplaceResult<SkillMarketplaceDetail>> {
    try {
      const root = this.snapshots.get(snapshotId)!
      const value = await this.readObject(root, listing.release.path, 1024 * 1024, (bytes) =>
        verifyMarketplaceDetail(bytes, listing)
      )
      if (this.snapshots.has(snapshotId)) {
        this.details.set(`${snapshotId}/${listing.id}`, value)
        while (this.details.size > DETAIL_CACHE_LIMIT)
          this.details.delete(this.details.keys().next().value!)
      }
      return { ok: true, value }
    } catch (error) {
      return { ok: false, error: error instanceof NetworkError ? 'network' : 'integrity' }
    }
  }

  async download(
    request: SkillMarketplaceDetailRequest,
    cancellation?: AbortSignal
  ): Promise<SkillMarketplaceResult<MarketplacePackage>> {
    if (this.revocationCache) await this.refreshRevocations(false)
    const parsed = detailRequest.safeParse(request)
    if (!parsed.success) return { ok: false, error: 'snapshot-unavailable' }
    const { snapshotId, id } = parsed.data
    if (isSomaQuarantinedSkill(id) || isSomaMarketplaceSkillExcluded(id))
      return { ok: false, error: 'snapshot-unavailable' }
    const root = this.snapshots.get(snapshotId)
    const listing = root?.skills.find((entry) => entry.id === id)
    if (!root || !listing) return { ok: false, error: 'snapshot-unavailable' }
    if (this.isRevoked(id, listing.version)) return { ok: false, error: 'revoked' }
    if (this.revocationCache) {
      const access = await this.revocationAccess()
      if (access.kind === 'unavailable') {
        return { ok: false, error: 'revocation-unavailable' }
      }
    }
    try {
      // Reject unsupported versions before any descriptor or package download.
      marketplaceReceiptSchema.shape.version.parse(listing.version)
      const deadline = AbortSignal.timeout(300000)
      const signal = cancellation ? AbortSignal.any([deadline, cancellation]) : deadline
      signal.throwIfAborted()
      const descriptor = await this.readObject(
        root,
        listing.release.path,
        1024 * 1024,
        (bytes) => verifyMarketplaceDetail(bytes, listing),
        signal
      )
      const receipt = marketplaceReceiptSchema.omit({ installedContentSha256: true }).parse({
        marketplace: 'openscience-skills',
        id,
        version: listing.version,
        snapshotId,
        revision: root.revision,
        descriptorSha256: listing.release.sha256,
        artifactSha256: listing.artifact.sha256,
        contentSha256: listing.content_sha256
      })
      const files = await this.readObject(
        root,
        listing.artifact.path,
        Math.min(listing.artifact.bytes, 64 * 1024 * 1024),
        (bytes) =>
          verifyMarketplacePackage(Buffer.from(bytes), id, listing.artifact, descriptor.package),
        signal,
        {
          expectedBytes: listing.artifact.bytes,
          attemptTimeoutMs: LARGE_ASSET_ATTEMPT_TIMEOUT_MS
        }
      )
      return {
        ok: true,
        value: {
          receipt,
          files
        }
      }
    } catch (error) {
      return { ok: false, error: error instanceof NetworkError ? 'network' : 'integrity' }
    }
  }
}
