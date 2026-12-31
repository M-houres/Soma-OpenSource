import { createLogger } from '@aipoch/diagnostics/node'

import type { MarketplaceTrust } from '../skill-marketplace/protocol'
import type { ConnectorCatalogCache } from './catalog-cache'
import {
  verifyConnectorCatalog,
  verifyConnectorRevocations,
  type ConnectorCatalogEntry,
  type ConnectorRevocationEntry
} from './catalog-protocol'
import { OFFICIAL_CONNECTOR_CATALOG_SOURCE, type ConnectorCatalogSource } from './catalog-source'
import { getConnectorCatalogManifest, getConnectorManifestById } from './manifest'

const FEED_TTL_MS = 5 * 60 * 1000
const FEED_BYTES_LIMIT = 4 * 1024 * 1024
const log = createLogger('connector-supply-chain')

class NetworkError extends Error {}
class StorageError extends Error {}

type CatalogState = Readonly<{
  revision: string | null
  entries: readonly ConnectorCatalogEntry[]
  checkedAt: number
}>

type RevocationState = Readonly<{
  revision: string | null
  entries: readonly ConnectorRevocationEntry[]
  checkedAt: number
}>

export type ConnectorCatalogAccess =
  | Readonly<{
      kind: 'available'
      revision: string | null
      entries: readonly ConnectorCatalogEntry[]
      revalidate: boolean
      offline?: true
    }>
  | Readonly<{
      kind: 'unavailable'
      error: 'network' | 'integrity' | 'storage'
      problem?: ConnectorCatalogProblem
    }>

export type ConnectorRevocationAccess =
  | Readonly<{
      kind: 'available'
      revision: string | null
      entries: readonly ConnectorRevocationEntry[]
      revalidate: boolean
      offline?: true
    }>
  | Readonly<{ kind: 'unavailable'; error: 'network' | 'integrity' | 'storage' }>

export type ConnectorCatalogProblem =
  | Readonly<{
      code: 'catalog-incomplete'
      missingConnectorIds: readonly string[]
    }>
  | Readonly<{ code: 'unknown-connector'; connectorId: string }>
  | Readonly<{
      code: 'connector-version-missing'
      connectorId: string
      hostVersion: string
      expectedVersion: string
      catalogVersion: string
    }>
  | Readonly<{
      code: 'connector-schema-mismatch'
      connectorId: string
      expectedVersion: string
    }>
  | Readonly<{
      code: 'connector-adapter-mismatch'
      connectorId: string
      expectedVersion: string
    }>
  | Readonly<{
      code: 'connector-tool-set-mismatch'
      connectorId: string
      expectedVersion: string
    }>
  | Readonly<{
      code: 'host-too-old'
      connectorId: string
      hostVersion: string
      minVersion: string
    }>
  | Readonly<{
      code: 'host-too-new'
      connectorId: string
      hostVersion: string
      maxVersion: string
    }>

class CatalogValidationError extends Error {
  constructor(readonly problem: ConnectorCatalogProblem) {
    super(problem.code)
    this.name = 'CatalogValidationError'
  }
}

type FeedPair = Readonly<{ content: Uint8Array; signature: Uint8Array }>

const versionParts = (version: string): number[] => {
  const withoutBuild = version.split('+')[0] ?? version
  const stable = withoutBuild.split('-')[0] ?? withoutBuild
  return stable.split('.').map((part) => Number(part))
}

const compareVersion = (left: string, right: string): number => {
  const a = versionParts(left)
  const b = versionParts(right)
  for (let index = 0; index < 3; index += 1) {
    const delta = (a[index] ?? 0) - (b[index] ?? 0)
    if (delta !== 0) return delta
  }
  return 0
}

const accessFromCatalog = (state: CatalogState, revalidate: boolean): ConnectorCatalogAccess => ({
  kind: 'available',
  revision: state.revision,
  entries: state.entries,
  revalidate
})

const accessFromRevocations = (
  state: RevocationState,
  revalidate: boolean
): ConnectorRevocationAccess => ({
  kind: 'available',
  revision: state.revision,
  entries: state.entries,
  revalidate
})

const sameSet = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((value) => right.includes(value))

const connectorId = (id: string): string => `mcp-${id}`

export const connectorCatalogProblemMessage = (problem: ConnectorCatalogProblem): string => {
  switch (problem.code) {
    case 'catalog-incomplete':
      return `The signed Connector catalog does not include the Connector${problem.missingConnectorIds.length === 1 ? '' : 's'} required by this Soma build: ${problem.missingConnectorIds.map(connectorId).join(', ')}. The catalog may be incomplete or out of date; update Soma or retry later. The task was not sent.`
    case 'unknown-connector':
      return `The signed Connector catalog contains "${connectorId(problem.connectorId)}", which this Soma build cannot execute. Update Soma or remove the affected Connector. The task was not sent.`
    case 'connector-version-missing':
      return `Connector "${connectorId(problem.connectorId)}" version ${problem.expectedVersion} is not present in the signed Soma Connector catalog; the catalog publishes ${problem.catalogVersion}. Update Soma or remove this Connector from the message. The task was not sent.`
    case 'connector-schema-mismatch':
      return `Connector "${connectorId(problem.connectorId)}" has a tool schema that this Soma build cannot execute. Update Soma or remove the Connector from the message. The task was not sent.`
    case 'connector-adapter-mismatch':
      return `Connector "${connectorId(problem.connectorId)}" uses an adapter that this Soma build cannot execute. Update Soma or remove the Connector from the message. The task was not sent.`
    case 'connector-tool-set-mismatch':
      return `Connector "${connectorId(problem.connectorId)}" exposes a different tool set from the one compiled into this Soma build. Update Soma or remove the Connector from the message. The task was not sent.`
    case 'host-too-old':
      return `Connector "${connectorId(problem.connectorId)}" requires Soma ${problem.minVersion} or newer, but this build is ${problem.hostVersion}. Update Soma, or remove the Connector from the message. The task was not sent.`
    case 'host-too-new':
      return `Connector "${connectorId(problem.connectorId)}" supports Soma only through ${problem.maxVersion}, but this build is ${problem.hostVersion}. Wait for an updated Connector catalog, use a compatible Soma build, or remove the Connector from the message. The task was not sent.`
  }
}

export class ConnectorSupplyChainService {
  private readonly source: ConnectorCatalogSource
  private readonly cache?: ConnectorCatalogCache
  private catalogState?: CatalogState
  private revocationState?: RevocationState
  private cacheLoading?: Promise<void>
  private catalogPending?: Promise<ConnectorCatalogAccess>
  private revocationPending?: Promise<ConnectorRevocationAccess>
  private catalogRejectedProblem?: ConnectorCatalogProblem

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    options: {
      source?: ConnectorCatalogSource
      cache?: ConnectorCatalogCache
      hostVersion?: string
    } = {}
  ) {
    this.source = options.source ?? OFFICIAL_CONNECTOR_CATALOG_SOURCE
    this.cache = options.cache
    this.hostVersion = options.hostVersion ?? '1.0.0'
  }

  private readonly hostVersion: string

  private async loadCache(): Promise<void> {
    if (!this.cache) return
    if (!this.cacheLoading) {
      this.cacheLoading = Promise.all([
        this.cache.readCatalog(this.source.trust),
        this.cache.readRevocations(this.source.trust)
      ])
        .then(([catalog, revocations]) => {
          if (catalog && catalog.document.channel === this.source.channel) {
            try {
              this.validateCatalog(catalog.document)
              this.catalogState = {
                revision: catalog.document.revision,
                entries: catalog.document.connectors,
                checkedAt: 0
              }
            } catch (error) {
              this.catalogRejectedProblem =
                error instanceof CatalogValidationError ? error.problem : undefined
            }
          }
          if (revocations && revocations.document.channel === this.source.channel) {
            this.revocationState = {
              revision: revocations.document.revision,
              entries: revocations.document.revocations,
              checkedAt: 0
            }
          }
        })
        .catch(() => undefined)
        .finally(() => {
          this.cacheLoading = undefined
        })
    }
    await this.cacheLoading
  }

  private async readFeed(path: 'catalog.json' | 'revocations.json'): Promise<FeedPair | null> {
    let content: Response
    let signature: Response
    try {
      ;[content, signature] = await Promise.all([
        this.fetchImpl(`${this.source.baseUrl}${path}`, {
          signal: AbortSignal.timeout(8_000),
          redirect: 'manual'
        }),
        this.fetchImpl(`${this.source.baseUrl}${path}.sig`, {
          signal: AbortSignal.timeout(8_000),
          redirect: 'manual'
        })
      ])
    } catch (error) {
      throw new NetworkError(error instanceof Error ? error.message : 'Connector feed unavailable')
    }
    if (content.status === 404 && signature.status === 404) return null
    if (!content.ok || !signature.ok) {
      if (content.status >= 500 || signature.status >= 500)
        throw new NetworkError('Connector feed temporarily unavailable')
      throw new Error('Incomplete Connector feed')
    }
    const length = Number(content.headers.get('content-length') ?? 0)
    if (Number.isFinite(length) && length > FEED_BYTES_LIMIT)
      throw new Error('Connector feed exceeds the size limit')
    const [contentBytes, signatureBytes] = await Promise.all([
      content.arrayBuffer().then((value) => new Uint8Array(value)),
      signature.arrayBuffer().then((value) => new Uint8Array(value))
    ])
    if (contentBytes.byteLength > FEED_BYTES_LIMIT || signatureBytes.byteLength > FEED_BYTES_LIMIT)
      throw new Error('Connector feed exceeds the size limit')
    return { content: contentBytes, signature: signatureBytes }
  }

  private validateCatalog(document: ReturnType<typeof verifyConnectorCatalog>): void {
    if (document.channel !== this.source.channel)
      throw new Error('Connector catalog channel mismatch')
    const catalogIds = new Set(document.connectors.map((entry) => entry.id))
    const missingConnectorIds = getConnectorCatalogManifest()
      .connectors.map((entry) => entry.id)
      .filter((id) => !catalogIds.has(id))
    if (missingConnectorIds.length > 0)
      throw new CatalogValidationError({ code: 'catalog-incomplete', missingConnectorIds })
    for (const entry of document.connectors) {
      const local = getConnectorManifestById().get(entry.id)
      if (!local)
        throw new CatalogValidationError({ code: 'unknown-connector', connectorId: entry.id })
      if (entry.version !== local.version)
        throw new CatalogValidationError({
          code: 'connector-version-missing',
          connectorId: entry.id,
          hostVersion: this.hostVersion,
          expectedVersion: local.version,
          catalogVersion: entry.version
        })
      if (entry.tool_schema_hash !== local.toolSchemaHash)
        throw new CatalogValidationError({
          code: 'connector-schema-mismatch',
          connectorId: entry.id,
          expectedVersion: local.version
        })
      if (entry.adapter !== local.adapter)
        throw new CatalogValidationError({
          code: 'connector-adapter-mismatch',
          connectorId: entry.id,
          expectedVersion: local.version
        })
      if (!sameSet(entry.tool_ids, local.toolIds))
        throw new CatalogValidationError({
          code: 'connector-tool-set-mismatch',
          connectorId: entry.id,
          expectedVersion: local.version
        })
      if (compareVersion(this.hostVersion, entry.compatibility.min_version) < 0)
        throw new CatalogValidationError({
          code: 'host-too-old',
          connectorId: entry.id,
          hostVersion: this.hostVersion,
          minVersion: entry.compatibility.min_version
        })
      if (
        entry.compatibility.max_version &&
        compareVersion(this.hostVersion, entry.compatibility.max_version) > 0
      )
        throw new CatalogValidationError({
          code: 'host-too-new',
          connectorId: entry.id,
          hostVersion: this.hostVersion,
          maxVersion: entry.compatibility.max_version
        })
    }
  }

  async catalog(forceRefresh = false): Promise<ConnectorCatalogAccess> {
    await this.loadCache()
    if (
      !forceRefresh &&
      this.catalogState &&
      Date.now() - this.catalogState.checkedAt < FEED_TTL_MS
    )
      return accessFromCatalog(this.catalogState, false)
    if (!this.catalogPending) {
      this.catalogPending = this.refreshCatalog().finally(() => {
        this.catalogPending = undefined
      })
    }
    return this.catalogPending
  }

  private async refreshCatalog(): Promise<ConnectorCatalogAccess> {
    try {
      const pair = await this.readFeed('catalog.json')
      if (!pair) {
        this.catalogState = { revision: null, entries: [], checkedAt: Date.now() }
        return accessFromCatalog(this.catalogState, false)
      }
      const document = verifyConnectorCatalog(pair.content, pair.signature, this.source.trust)
      this.validateCatalog(document)
      this.catalogRejectedProblem = undefined
      if (this.cache) {
        try {
          await this.cache.writeCatalog(this.source.trust, pair.content, pair.signature)
        } catch (error) {
          throw new StorageError(
            error instanceof Error ? error.message : 'Connector catalog cache write failed'
          )
        }
      }
      this.catalogState = {
        revision: document.revision,
        entries: document.connectors,
        checkedAt: Date.now()
      }
      log.info('Connector catalog feed verified', {
        revision: document.revision,
        connectors: document.connectors.length
      })
      return accessFromCatalog(this.catalogState, false)
    } catch (error) {
      const kind =
        error instanceof NetworkError
          ? 'network'
          : error instanceof StorageError
            ? 'storage'
            : 'integrity'
      const problem = error instanceof CatalogValidationError ? error.problem : undefined
      if (kind !== 'network') this.catalogRejectedProblem = problem
      log.warn('Connector catalog feed rejected', {
        kind,
        problem: problem?.code,
        reason: error instanceof Error ? error.message : 'Unknown catalog failure'
      })
      if (kind !== 'network') {
        if (this.catalogState) this.catalogState = { ...this.catalogState, checkedAt: -Infinity }
        return { kind: 'unavailable', error: kind, ...(problem ? { problem } : {}) }
      }
      if (this.catalogRejectedProblem) {
        if (this.catalogState) this.catalogState = { ...this.catalogState, checkedAt: -Infinity }
        return {
          kind: 'unavailable',
          error: 'integrity',
          problem: this.catalogRejectedProblem
        }
      }
      if (this.catalogState) {
        this.catalogState = { ...this.catalogState, checkedAt: -Infinity }
        return accessFromCatalog(this.catalogState, true)
      }
      return {
        kind: 'available',
        revision: null,
        entries: [],
        revalidate: true,
        offline: true
      }
    }
  }

  async revocations(forceRefresh = false): Promise<ConnectorRevocationAccess> {
    await this.loadCache()
    if (
      !forceRefresh &&
      this.revocationState &&
      Date.now() - this.revocationState.checkedAt < FEED_TTL_MS
    )
      return accessFromRevocations(this.revocationState, false)
    if (!this.revocationPending) {
      this.revocationPending = this.refreshRevocations().finally(() => {
        this.revocationPending = undefined
      })
    }
    return this.revocationPending
  }

  private async refreshRevocations(): Promise<ConnectorRevocationAccess> {
    try {
      const pair = await this.readFeed('revocations.json')
      if (!pair) {
        this.revocationState = { revision: null, entries: [], checkedAt: Date.now() }
        return accessFromRevocations(this.revocationState, false)
      }
      const document = verifyConnectorRevocations(pair.content, pair.signature, this.source.trust)
      if (this.cache) {
        try {
          await this.cache.writeRevocations(this.source.trust, pair.content, pair.signature)
        } catch (error) {
          throw new StorageError(
            error instanceof Error ? error.message : 'Connector revocation cache write failed'
          )
        }
      }
      this.revocationState = {
        revision: document.revision,
        entries: document.revocations,
        checkedAt: Date.now()
      }
      log.info('Connector revocation feed verified', {
        revision: document.revision,
        entries: document.revocations.length
      })
      return accessFromRevocations(this.revocationState, false)
    } catch (error) {
      const kind =
        error instanceof NetworkError
          ? 'network'
          : error instanceof StorageError
            ? 'storage'
            : 'integrity'
      log.warn('Connector revocation feed rejected', {
        kind,
        reason: error instanceof Error ? error.message : 'Unknown revocation failure'
      })
      if (kind !== 'network') {
        if (this.revocationState)
          this.revocationState = { ...this.revocationState, checkedAt: -Infinity }
        return { kind: 'unavailable', error: kind }
      }
      if (this.revocationState) {
        this.revocationState = { ...this.revocationState, checkedAt: -Infinity }
        return accessFromRevocations(this.revocationState, true)
      }
      return {
        kind: 'available',
        revision: null,
        entries: [],
        revalidate: true,
        offline: true
      }
    }
  }

  async assertConnectorsAllowedForTurn(ids: readonly string[]): Promise<void> {
    const connectorIds = [
      ...new Set(
        ids
          .filter((id) => id.startsWith('mcp-'))
          .map((id) => id.slice('mcp-'.length))
          .filter((id) => getConnectorManifestById().has(id))
      )
    ]
    if (connectorIds.length === 0) return
    const [catalog, revocations] = await Promise.all([this.catalog(), this.revocations()])
    if (catalog.kind === 'unavailable' || revocations.kind === 'unavailable') {
      if (catalog.kind === 'unavailable' && catalog.problem)
        throw new Error(connectorCatalogProblemMessage(catalog.problem))
      const failures = [catalog, revocations].flatMap((access) =>
        access.kind === 'unavailable' ? [access.error] : []
      )
      if (failures.includes('integrity')) {
        throw new Error(
          'Soma rejected the signed Connector catalog or withdrawal feed because its signature, revision, or tool schema could not be verified. Update Soma or remove the affected Connector, then retry. The task was not sent.'
        )
      }
      if (failures.includes('storage')) {
        throw new Error(
          'Soma verified the Connector catalog or withdrawal feed but could not save its offline copy because local storage is full or unavailable. Free disk space or fix storage permissions, then retry. The task was not sent.'
        )
      }
      throw new Error(
        'Soma could not reach the Connector catalog to verify withdrawals. Check your network connection, then retry. The task was not sent.'
      )
    }
    const catalogById = new Map(catalog.entries.map((entry) => [entry.id, entry]))
    const revoked = connectorIds.find((id) => {
      const local = getConnectorManifestById().get(id)!
      return revocations.entries.some(
        (entry) => entry.id === id && (entry.version === null || entry.version === local.version)
      )
    })
    if (revoked) {
      const local = getConnectorManifestById().get(revoked)!
      throw new Error(
        `Connector "mcp-${revoked}" version ${local.version} has been withdrawn by Soma and cannot be used in a new task. Update Soma or remove it from this message.`
      )
    }
    const unavailable = connectorIds.find((id) => catalogById.get(id)?.health === 'unavailable')
    if (unavailable) {
      throw new Error(
        `Connector "mcp-${unavailable}" is temporarily unavailable in the signed Soma catalog. Retry later or remove it from this message.`
      )
    }
  }
}

export const resolveConnectorCatalogTrust = (source: ConnectorCatalogSource): MarketplaceTrust =>
  source.trust
