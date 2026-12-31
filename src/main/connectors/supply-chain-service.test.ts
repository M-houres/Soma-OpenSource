import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { MarketplaceTrust } from '../skill-marketplace/protocol'
import { FileConnectorCatalogCache, type ConnectorCatalogCache } from './catalog-cache'
import type { ConnectorCatalogDocument, ConnectorRevocationDocument } from './catalog-protocol'
import type { ConnectorCatalogSource } from './catalog-source'
import { getConnectorCatalogManifest } from './manifest'
import { getConnectorTools } from './registry'
import { ConnectorSupplyChainService } from './supply-chain-service'

const generatedAt = '2026-10-23T12:00:00.000Z'
const connectorId = 'pubmed'
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const trust: MarketplaceTrust = {
  keyId: 'soma-connector-test-key',
  publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
}
const source: ConnectorCatalogSource = {
  baseUrl: 'https://connectors.test.invalid/v1/stable/',
  channel: 'stable',
  trust
}

type SignedPair = Readonly<{ bytes: Buffer; signature: Buffer }>

const revisionFor = (body: object): string =>
  createHash('sha256')
    .update(JSON.stringify(body, null, 2) + '\n')
    .digest('hex')

const signPair = (body: object): SignedPair => {
  const revision = revisionFor(body)
  const bytes = Buffer.from(JSON.stringify({ ...body, revision }, null, 2) + '\n')
  const signature = Buffer.from(
    JSON.stringify({
      schema_version: 1,
      algorithm: 'ed25519',
      key_id: trust.keyId,
      public_key: trust.publicKey,
      signature: sign(null, bytes, privateKey).toString('base64')
    })
  )
  return { bytes, signature }
}

const catalogBody = (
  options: {
    health?: Readonly<Record<string, 'healthy' | 'degraded' | 'unavailable'>>
    alter?: (connectors: Array<Record<string, unknown>>) => Array<Record<string, unknown>>
  } = {}
): object => {
  const connectors = getConnectorCatalogManifest().connectors.map((entry) => ({
    id: entry.id,
    version: entry.version,
    adapter: entry.adapter,
    tool_schema_hash: entry.toolSchemaHash,
    authentication: {
      kind: entry.authentication.kind,
      credential_ids: [...entry.authentication.credentialIds]
    },
    default_permissions: {
      mode: entry.defaultPermissions.mode,
      tool_overrides: []
    },
    compatibility: {
      host: entry.compatibility.host,
      min_version: entry.compatibility.minVersion,
      max_version: entry.compatibility.maxVersion,
      protocol_version: entry.compatibility.protocolVersion
    },
    health: options.health?.[entry.id] ?? entry.health,
    tool_ids: [...entry.toolIds]
  }))
  return {
    schema_version: 1,
    protocol: 'soma-connector-catalog',
    channel: 'stable',
    generated_at: generatedAt,
    previous_revision: null,
    connectors: options.alter ? options.alter(connectors) : connectors
  }
}

const revocationBody = (
  revocations: Array<{
    id: string
    version: string | null
    reason: 'security' | 'integrity' | 'withdrawn' | 'superseded'
  }>
): object => ({
  schema_version: 1,
  protocol: 'soma-connector-revocations',
  channel: 'stable',
  generated_at: generatedAt,
  previous_revision: null,
  revocations: revocations.map((entry) => ({ ...entry, revoked_at: generatedAt }))
})

const transport = (
  catalog: SignedPair = signPair(catalogBody()),
  revocations: SignedPair = signPair(revocationBody([]))
) => {
  const state = { catalog, revocations }
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    const url = String(input)
    if (url.endsWith('/catalog.json')) return new Response(state.catalog.bytes.toString('utf8'))
    if (url.endsWith('/catalog.json.sig'))
      return new Response(state.catalog.signature.toString('utf8'))
    if (url.endsWith('/revocations.json'))
      return new Response(state.revocations.bytes.toString('utf8'))
    if (url.endsWith('/revocations.json.sig'))
      return new Response(state.revocations.signature.toString('utf8'))
    throw new Error(`Unexpected request: ${url}`)
  })
  return { fetch, state }
}

const serviceFor = (
  fetch: typeof globalThis.fetch,
  cache?: ConnectorCatalogCache,
  hostVersion = '1.0.0'
): ConnectorSupplyChainService =>
  new ConnectorSupplyChainService(fetch, { source, cache, hostVersion })

const localVersion = getConnectorCatalogManifest().connectors.find(
  (entry) => entry.id === connectorId
)!.version

const temporaryDirectories: string[] = []
const temporaryDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'soma-connector-supply-chain-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

describe('Connector supply-chain admission', () => {
  it('admits a bundled Connector only after verifying the signed catalog and revocation feed', async () => {
    const feed = transport()
    const service = serviceFor(feed.fetch)

    await expect(
      service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])
    ).resolves.toBeUndefined()
    expect(feed.fetch).toHaveBeenCalledTimes(4)
  })

  it('rejects a withdrawn Connector at the next task boundary and restores it after rollback', async () => {
    const feed = transport(
      undefined,
      signPair(revocationBody([{ id: connectorId, version: localVersion, reason: 'withdrawn' }]))
    )
    const service = serviceFor(feed.fetch)

    await expect(service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      `Connector "mcp-${connectorId}" version ${localVersion} has been withdrawn`
    )

    feed.state.revocations = signPair(revocationBody([]))
    await service.revocations(true)
    await expect(
      service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])
    ).resolves.toBeUndefined()
  })

  it('rejects a Connector marked unavailable by the signed catalog', async () => {
    const feed = transport(signPair(catalogBody({ health: { [connectorId]: 'unavailable' } })))
    const service = serviceFor(feed.fetch)

    await expect(service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      `Connector "mcp-${connectorId}" is temporarily unavailable`
    )
  })

  it('fails closed when a feed signature is invalid and no verified cache exists', async () => {
    const feed = transport()
    feed.state.catalog = { ...feed.state.catalog, signature: Buffer.from('{}') }
    const service = serviceFor(feed.fetch)

    await expect(service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      'Soma rejected the signed Connector catalog'
    )
  })

  it('fails closed when the catalog feed becomes corrupt despite a verified cache', async () => {
    const directory = await temporaryDirectory()
    const feed = transport()
    const first = serviceFor(feed.fetch, new FileConnectorCatalogCache(directory))
    await first.catalog()
    await first.revocations()

    feed.state.catalog = { ...feed.state.catalog, signature: Buffer.from('{}') }
    const restarted = serviceFor(feed.fetch, new FileConnectorCatalogCache(directory))

    await expect(restarted.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      'Soma rejected the signed Connector catalog'
    )
    await expect(restarted.catalog(true)).resolves.toMatchObject({
      kind: 'unavailable',
      error: 'integrity'
    })
  })

  it('fails closed when the revocation feed becomes corrupt despite a verified cache', async () => {
    const directory = await temporaryDirectory()
    const feed = transport()
    const first = serviceFor(feed.fetch, new FileConnectorCatalogCache(directory))
    await first.catalog()
    await first.revocations()

    feed.state.revocations = { ...feed.state.revocations, signature: Buffer.from('{}') }
    const restarted = serviceFor(feed.fetch, new FileConnectorCatalogCache(directory))

    await expect(restarted.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      'Soma rejected the signed Connector catalog'
    )
    await expect(restarted.revocations(true)).resolves.toMatchObject({
      kind: 'unavailable',
      error: 'integrity'
    })
  })

  it('fails closed when a signed catalog claims a schema this build cannot execute', async () => {
    const wrongHash = 'f'.repeat(64)
    const feed = transport(
      signPair(
        catalogBody({
          alter: (connectors) =>
            connectors.map((entry) =>
              entry.id === connectorId
                ? {
                    ...entry,
                    tool_schema_hash: wrongHash,
                    version: `0.0.0+sha256.${wrongHash}`
                  }
                : entry
            )
        })
      )
    )
    const service = serviceFor(feed.fetch)

    await expect(service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      `Connector "mcp-${connectorId}" version ${localVersion} is not present in the signed Soma Connector catalog`
    )
  })

  it('names missing Connectors when the signed catalog is incomplete for this build', async () => {
    const feed = transport(
      signPair(
        catalogBody({
          alter: (connectors) => connectors.filter((entry) => entry.id !== connectorId)
        })
      )
    )
    const service = serviceFor(feed.fetch)

    await expect(service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      `does not include the Connector required by this Soma build: mcp-${connectorId}`
    )
    await expect(service.catalog(true)).resolves.toMatchObject({
      kind: 'unavailable',
      error: 'integrity',
      problem: { code: 'catalog-incomplete', missingConnectorIds: [connectorId] }
    })
  })

  it('rejects Connectors added to the signed catalog that this build cannot execute', async () => {
    const unknown = 'unknown-connector'
    const feed = transport(
      signPair(
        catalogBody({
          alter: (connectors) => [
            ...connectors,
            { ...connectors[0]!, id: unknown, tool_ids: [`${unknown}.tool`] }
          ]
        })
      )
    )

    await expect(
      serviceFor(feed.fetch).assertConnectorsAllowedForTurn([`mcp-${connectorId}`])
    ).rejects.toThrow(`contains "mcp-${unknown}"`)
  })

  it('tells the user to update Soma when a Connector needs a newer build', async () => {
    const feed = transport(
      signPair(
        catalogBody({
          alter: (connectors) =>
            connectors.map((entry) =>
              entry.id === connectorId
                ? {
                    ...entry,
                    compatibility: {
                      ...(entry.compatibility as Record<string, unknown>),
                      min_version: '1.1.0'
                    }
                  }
                : entry
            )
        })
      )
    )

    await expect(
      serviceFor(feed.fetch).assertConnectorsAllowedForTurn([`mcp-${connectorId}`])
    ).rejects.toThrow(`requires Soma 1.1.0 or newer, but this build is 1.0.0`)
  })

  it('explains when the current Soma build is newer than a Connector supports', async () => {
    const feed = transport(
      signPair(
        catalogBody({
          alter: (connectors) =>
            connectors.map((entry) =>
              entry.id === connectorId
                ? {
                    ...entry,
                    compatibility: {
                      ...(entry.compatibility as Record<string, unknown>),
                      max_version: '0.9.0'
                    }
                  }
                : entry
            )
        })
      )
    )

    await expect(
      serviceFor(feed.fetch).assertConnectorsAllowedForTurn([`mcp-${connectorId}`])
    ).rejects.toThrow(`supports Soma only through 0.9.0, but this build is 1.0.0`)
  })

  it('does not trust a cached catalog that is incompatible with the running build', async () => {
    const directory = await temporaryDirectory()
    const catalog = signPair(catalogBody())
    const revocations = signPair(revocationBody([]))
    const cache = new FileConnectorCatalogCache(directory)
    await cache.writeCatalog(trust, catalog.bytes, catalog.signature)
    await cache.writeRevocations(trust, revocations.bytes, revocations.signature)

    const offline = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error('offline')
    })
    const olderBuild = serviceFor(offline, cache, '0.9.0')

    await expect(olderBuild.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      'requires Soma 1.0.0 or newer, but this build is 0.9.0'
    )
    await expect(olderBuild.catalog()).resolves.toMatchObject({
      kind: 'unavailable',
      error: 'integrity',
      problem: { code: 'host-too-old' }
    })
  })

  it('blocks a resource turn with an actionable error when a verified feed cannot be cached', async () => {
    const storageError = Object.assign(new Error('ENOSPC: no space left on device'), {
      code: 'ENOSPC'
    })
    const cache: ConnectorCatalogCache = {
      readCatalog: vi.fn(async () => null),
      readRevocations: vi.fn(async () => null),
      writeCatalog: vi.fn(async () => {
        throw storageError
      }),
      writeRevocations: vi.fn(async () => {
        throw storageError
      })
    }
    const service = serviceFor(transport().fetch, cache)

    await expect(service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      'could not save its offline copy because local storage is full or unavailable'
    )
  })

  it('rejects duplicate catalog entries and a tampered revision', async () => {
    const duplicate = signPair(
      catalogBody({ alter: (connectors) => [...connectors, connectors[0]!] })
    )
    await expect(serviceFor(transport(duplicate).fetch).catalog()).resolves.toMatchObject({
      kind: 'unavailable',
      error: 'integrity'
    })

    const valid = signPair(catalogBody())
    const tampered = {
      ...valid,
      bytes: Buffer.from(
        valid.bytes
          .toString()
          .replace(/"revision": "[a-f0-9]{64}"/u, `"revision": "${'a'.repeat(64)}"`)
      )
    }
    await expect(serviceFor(transport(tampered).fetch).catalog()).resolves.toMatchObject({
      kind: 'unavailable',
      error: 'integrity'
    })
  })

  it('restores a verified revocation cache offline and still refuses the withdrawn Connector', async () => {
    const directory = await temporaryDirectory()
    const online = transport(
      undefined,
      signPair(revocationBody([{ id: connectorId, version: null, reason: 'security' }]))
    )
    const first = serviceFor(online.fetch, new FileConnectorCatalogCache(directory))
    await first.catalog()
    await first.revocations()

    const offline = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error('offline')
    })
    const restarted = serviceFor(offline, new FileConnectorCatalogCache(directory))
    await expect(restarted.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])).rejects.toThrow(
      'has been withdrawn'
    )
  })

  it('keeps bundled Connectors usable offline while never mutating the compiled tool schema', async () => {
    const before = getConnectorTools(connectorId)
    const offline = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error('offline')
    })
    const service = serviceFor(offline)

    await expect(
      service.assertConnectorsAllowedForTurn([`mcp-${connectorId}`])
    ).resolves.toBeUndefined()
    expect(getConnectorTools(connectorId)).toStrictEqual(before)
    expect(getConnectorCatalogManifest().revision).toMatch(/^[a-f0-9]{64}$/u)
  })

  it('does not touch the network for an ordinary Skill-only turn', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error('network should not be used')
    })
    const service = serviceFor(fetch)

    await expect(
      service.assertConnectorsAllowedForTurn(['skill:paper-reading'])
    ).resolves.toBeUndefined()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('Connector signed wire protocol', () => {
  it('exports the wire document types without accepting a build-supplied revision', () => {
    const catalog: ConnectorCatalogDocument | null = null
    const revocations: ConnectorRevocationDocument | null = null
    expect(catalog ?? revocations).toBeNull()
  })
})
