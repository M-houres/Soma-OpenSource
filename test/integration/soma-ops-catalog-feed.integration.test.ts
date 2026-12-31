import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../services/soma-ops/src/app.js'
import { createPool } from '../../services/soma-ops/src/db/pool.js'
import { runMigrations, runSeedFiles } from '../../services/soma-ops/src/db/migrate.js'
import { UnconfiguredPaymentProvider } from '../../services/soma-ops/src/providers/payment.js'
import { UnconfiguredSmsSender } from '../../services/soma-ops/src/providers/sms.js'
import {
  bearer,
  createTestConfig,
  insertAdminSession,
  insertTestAdmin,
  resetDatabase
} from '../../services/soma-ops/test/support/test-app.js'
import {
  getConnectorCatalogManifest,
  getConnectorManifestById
} from '../../src/main/connectors/manifest'
import { ConnectorSupplyChainService } from '../../src/main/connectors/supply-chain-service'
import type { ConnectorCatalogSource } from '../../src/main/connectors/catalog-source'
import { SkillMarketplaceService } from '../../src/main/skill-marketplace/service'

const adminEmail = 'connector-feed-admin@soma.test'
const adminPassword = 'connector-feed-admin-password-123'
const keyId = 'soma-connector-feed-integration-1'
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const publicKeyBase64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')

const source: ConnectorCatalogSource = {
  baseUrl: 'https://soma.test/connector-catalog/v1/stable/',
  channel: 'stable',
  trust: { keyId, publicKey: publicKeyBase64 }
}

const adminHeaders = (token: string): Record<string, string> => ({
  ...bearer(token),
  'idempotency-key': randomUUID()
})

const connectorManifest = getConnectorCatalogManifest()
const connectorManifestById = getConnectorManifestById()

const feedConnectors = connectorManifest.connectors.map((entry) => ({
  id: entry.id,
  version: entry.version,
  adapter: entry.adapter,
  tool_schema_hash: entry.toolSchemaHash,
  authentication: {
    kind: entry.authentication.kind,
    credential_ids: [...entry.authentication.credentialIds]
  },
  default_permissions: { mode: entry.defaultPermissions.mode, tool_overrides: [] },
  compatibility: {
    host: entry.compatibility.host,
    min_version: entry.compatibility.minVersion,
    max_version: entry.compatibility.maxVersion,
    protocol_version: entry.compatibility.protocolVersion
  },
  health: entry.health,
  tool_ids: [...entry.toolIds]
}))

let app: Awaited<ReturnType<typeof buildApp>>
let pool: ReturnType<typeof createPool>
let adminToken: string

beforeAll(async () => {
  const config = createTestConfig({
    connectorCatalogSigning: {
      privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      keyId
    },
    skillMarketplaceSigning: {
      privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      keyId
    }
  })
  pool = createPool(config)
  await resetDatabase(pool)
  await runMigrations(pool, resolve(process.cwd(), 'services', 'soma-ops', 'migrations'))
  await runSeedFiles(pool, resolve(process.cwd(), 'services', 'soma-ops', 'seeds'))
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  })
  const adminId = await insertTestAdmin(pool, {
    email: adminEmail,
    password: adminPassword,
    role: 'super_admin'
  })
  adminToken = await insertAdminSession(pool, adminId)
}, 60_000)

afterAll(async () => {
  if (app) await app.close()
  if (pool) await pool.end()
})

const fetchFromOps = async (input: string | URL | Request): Promise<Response> => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input : input.url)
  const response = await app.inject({ method: 'GET', url: `${url.pathname}${url.search}` })
  return new Response(response.body, {
    status: response.statusCode,
    headers: response.headers as Record<string, string>
  })
}

describe('Connector catalog published by soma-ops', () => {
  it('is consumed by the desktop client through publish, withdrawal, and rollback', async () => {
    expect(connectorManifest.connectors).toHaveLength(37)

    const catalogRevision = await app.inject({
      method: 'POST',
      url: '/v1/admin/connectors/catalog-revisions',
      headers: adminHeaders(adminToken),
      payload: {
        channel: 'canary',
        connectors: feedConnectors,
        description: 'Current desktop Connector manifest'
      }
    })
    expect(catalogRevision.statusCode, catalogRevision.body).toBe(201)
    expect(catalogRevision.json().revision).toMatchObject({
      channel: 'canary',
      changeType: 'publish'
    })
    const catalogPromotion = await app.inject({
      method: 'POST',
      url: `/v1/admin/connectors/catalog-revisions/${catalogRevision.json().revision.id}/promote`,
      headers: adminHeaders(adminToken),
      payload: { channel: 'stable', description: 'Promote current desktop manifest' }
    })
    expect(catalogPromotion.statusCode, catalogPromotion.body).toBe(201)

    const emptyRevocations = await app.inject({
      method: 'POST',
      url: '/v1/admin/connectors/revocation-revisions',
      headers: adminHeaders(adminToken),
      payload: { channel: 'stable', revocations: [], description: 'No withdrawals' }
    })
    expect(emptyRevocations.statusCode, emptyRevocations.body).toBe(201)

    const service = new ConnectorSupplyChainService(fetchFromOps, {
      source,
      hostVersion: '1.0.0'
    })
    await expect(service.catalog()).resolves.toMatchObject({
      kind: 'available',
      entries: expect.arrayContaining([expect.objectContaining({ id: 'pubmed' })])
    })
    await expect(
      service.assertConnectorsAllowedForTurn(['mcp-pubmed', 'mcp-geo'])
    ).resolves.toBeUndefined()

    const pubmed = connectorManifestById.get('pubmed')!
    const withdrawn = await app.inject({
      method: 'POST',
      url: '/v1/admin/connectors/revocation-revisions',
      headers: adminHeaders(adminToken),
      payload: {
        channel: 'canary',
        revocations: [
          {
            id: 'pubmed',
            version: pubmed.version,
            reason: 'security',
            revokedAt: new Date().toISOString()
          }
        ],
        description: 'Withdraw PubMed for client admission test'
      }
    })
    expect(withdrawn.statusCode, withdrawn.body).toBe(201)
    await app.inject({
      method: 'POST',
      url: `/v1/admin/connectors/revocation-revisions/${withdrawn.json().revision.id}/promote`,
      headers: adminHeaders(adminToken),
      payload: { channel: 'stable', description: 'Publish PubMed withdrawal' }
    })

    await service.revocations(true)
    await expect(service.assertConnectorsAllowedForTurn(['mcp-pubmed'])).rejects.toThrow(
      `Connector "mcp-pubmed" version ${pubmed.version} has been withdrawn`
    )
    await expect(service.assertConnectorsAllowedForTurn(['mcp-geo'])).resolves.toBeUndefined()

    const rollback = await app.inject({
      method: 'POST',
      url: `/v1/admin/connectors/revocation-revisions/${emptyRevocations.json().revision.id}/rollback`,
      headers: adminHeaders(adminToken),
      payload: { description: 'Restore PubMed after withdrawal test' }
    })
    expect(rollback.statusCode, rollback.body).toBe(201)

    await service.revocations(true)
    await expect(service.assertConnectorsAllowedForTurn(['mcp-pubmed'])).resolves.toBeUndefined()

    const skillSource = {
      repository: 'M-houres/Soma',
      ref: 'skill-marketplace',
      cdnBaseUrl: 'https://soma.test/skill-marketplace/v1/',
      trust: source.trust,
      githubFallback: false
    }
    const emptySkillRevocations = await app.inject({
      method: 'POST',
      url: '/v1/admin/skill-marketplace/revocation-revisions',
      headers: adminHeaders(adminToken),
      payload: { revocations: [], description: 'No Skill withdrawals' }
    })
    expect(emptySkillRevocations.statusCode, emptySkillRevocations.body).toBe(201)
    const skillMarketplace = new SkillMarketplaceService(fetchFromOps, { source: skillSource })
    expect(await skillMarketplace.revocationAccess(true)).toMatchObject({
      kind: 'available',
      entries: []
    })

    const skillWithdrawal = await app.inject({
      method: 'POST',
      url: '/v1/admin/skill-marketplace/revocation-revisions',
      headers: adminHeaders(adminToken),
      payload: {
        revocations: [
          {
            id: 'paper-reading',
            version: '1.0.0',
            reason: 'security',
            revokedAt: new Date().toISOString()
          }
        ],
        description: 'Withdraw paper-reading for client admission test'
      }
    })
    expect(skillWithdrawal.statusCode, skillWithdrawal.body).toBe(201)
    expect(await skillMarketplace.revocationAccess(true)).toMatchObject({
      kind: 'available',
      entries: [{ id: 'paper-reading', version: '1.0.0', reason: 'security' }]
    })

    const skillRollback = await app.inject({
      method: 'POST',
      url: `/v1/admin/skill-marketplace/revocation-revisions/${emptySkillRevocations.json().revision.id}/rollback`,
      headers: adminHeaders(adminToken),
      payload: { description: 'Restore paper-reading after withdrawal test' }
    })
    expect(skillRollback.statusCode, skillRollback.body).toBe(201)
    expect(await skillMarketplace.revocationAccess(true)).toMatchObject({
      kind: 'available',
      entries: []
    })
  }, 60_000)
})
