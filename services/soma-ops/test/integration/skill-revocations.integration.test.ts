import { createHash, generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto'
import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { createPool } from '../../src/db/pool.js'
import { runMigrations, runSeedFiles } from '../../src/db/migrate.js'
import { UnconfiguredPaymentProvider } from '../../src/providers/payment.js'
import { UnconfiguredSmsSender } from '../../src/providers/sms.js'
import {
  bearer,
  createTestConfig,
  insertAdminSession,
  insertTestAdmin,
  resetDatabase
} from '../support/test-app.js'

const adminEmail = 'revocations-admin@soma.test'
const adminPassword = 'revocations-admin-password-123'

let pool: pg.Pool
let app: FastifyInstance
let adminToken: string
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const privateKeyPem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
const publicKeyBase64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')

const adminHeaders = (): Record<string, string> => ({
  ...bearer(adminToken),
  'idempotency-key': randomUUID()
})

function verifyFeed(body: string, signatureBody: string): Record<string, unknown> {
  const signature = JSON.parse(signatureBody) as {
    algorithm: string
    key_id: string
    public_key: string
    signature: string
  }
  expect(signature.algorithm).toBe('ed25519')
  expect(signature.key_id).toBe('soma-skills-revocations-test-1')
  expect(signature.public_key).toBe(publicKeyBase64)
  expect(
    verify(null, Buffer.from(body, 'utf8'), publicKey, Buffer.from(signature.signature, 'base64'))
  ).toBe(true)
  const document = JSON.parse(body) as Record<string, unknown> & {
    revision: string
    revocations: Array<{ id: string; version: string | null }>
  }
  const { revision, ...unsigned } = document
  expect(
    createHash('sha256')
      .update(JSON.stringify(unsigned, null, 2) + '\n')
      .digest('hex')
  ).toBe(revision)
  return document
}

function signedCatalog(
  input: {
    name?: string
    previousRevision?: string | null
  } = {}
): { document: string; signature: string; revision: string } {
  const body = {
    schema_version: 1,
    protocol: 'openscience-skill-marketplace',
    marketplace: { id: 'openscience-skills', name: input.name ?? 'Soma Research Skills' },
    skills: [{ id: 'paper-reading', version: '1.0.0' }],
    release_index: {
      path: `indexes/${'a'.repeat(64)}.json`,
      sha256: 'a'.repeat(64)
    },
    previous_revision: input.previousRevision ?? null
  }
  const revision = createHash('sha256')
    .update(JSON.stringify(body, null, 2) + '\n')
    .digest('hex')
  const document = JSON.stringify({ ...body, revision }, null, 2) + '\n'
  const signature = JSON.stringify({
    schema_version: 1,
    algorithm: 'ed25519',
    key_id: 'soma-skills-revocations-test-1',
    public_key: publicKeyBase64,
    signature: sign(null, Buffer.from(document), privateKey).toString('base64')
  })
  return { document, signature, revision }
}

function verifyCatalogFeed(body: string, signatureBody: string): Record<string, unknown> {
  const signature = JSON.parse(signatureBody) as {
    algorithm: string
    key_id: string
    public_key: string
    signature: string
  }
  expect(signature.algorithm).toBe('ed25519')
  expect(signature.key_id).toBe('soma-skills-revocations-test-1')
  expect(
    verify(null, Buffer.from(body, 'utf8'), publicKey, Buffer.from(signature.signature, 'base64'))
  ).toBe(true)
  const document = JSON.parse(body) as Record<string, unknown> & { revision: string }
  const { revision, ...unsigned } = document
  expect(
    createHash('sha256')
      .update(JSON.stringify(unsigned, null, 2) + '\n')
      .digest('hex')
  ).toBe(revision)
  return document
}

beforeAll(async () => {
  pool = createPool(
    createTestConfig({
      skillMarketplaceSigning: {
        privateKeyPem,
        keyId: 'soma-skills-revocations-test-1'
      }
    })
  )
  await resetDatabase(pool)
  await runMigrations(pool, resolve(process.cwd(), 'migrations'))
  await runSeedFiles(pool, resolve(process.cwd(), 'seeds'))
  app = await buildApp({
    config: createTestConfig({
      skillMarketplaceSigning: {
        privateKeyPem,
        keyId: 'soma-skills-revocations-test-1'
      }
    }),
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
})

afterAll(async () => {
  if (app) await app.close()
  if (pool) await pool.end()
})

describe('Skill revocation control plane', () => {
  it('publishes signed revocations, rejects stale cache clients, and rolls back by revision', async () => {
    const unpublished = await app.inject({
      method: 'GET',
      url: '/v1/skill-marketplace/revocations.json'
    })
    expect(unpublished.statusCode).toBe(404)

    const empty = await app.inject({
      method: 'POST',
      url: '/v1/admin/skill-marketplace/revocation-revisions',
      headers: adminHeaders(),
      payload: { revocations: [], description: 'Initial empty revocation state' }
    })
    expect(empty.statusCode, empty.body).toBe(201)
    const emptyRevision = empty.json().revision as { id: string; revision: string }

    const published = await app.inject({
      method: 'POST',
      url: '/v1/admin/skill-marketplace/revocation-revisions',
      headers: adminHeaders(),
      payload: {
        description: 'Security withdrawal',
        revocations: [
          {
            id: 'unsafe-demo-skill',
            version: null,
            reason: 'security',
            revokedAt: '2026-10-23T12:00:00.000Z'
          }
        ]
      }
    })
    expect(published.statusCode, published.body).toBe(201)
    const publishedRevision = published.json().revision as {
      id: string
      revision: string
      previousRevision: string
    }
    expect(publishedRevision.previousRevision).toBe(emptyRevision.revision)

    const feed = await app.inject({
      method: 'GET',
      url: '/v1/skill-marketplace/revocations.json'
    })
    const signature = await app.inject({
      method: 'GET',
      url: '/v1/skill-marketplace/revocations.json.sig'
    })
    expect(feed.statusCode, feed.body).toBe(200)
    expect(signature.statusCode, signature.body).toBe(200)
    const document = verifyFeed(feed.body, signature.body)
    expect(document).toMatchObject({
      schema_version: 1,
      protocol: 'soma-skill-revocations',
      revocations: [
        {
          id: 'unsafe-demo-skill',
          version: null,
          reason: 'security',
          revoked_at: '2026-10-23T12:00:00.000Z'
        }
      ]
    })

    const cached = await app.inject({
      method: 'GET',
      url: '/v1/skill-marketplace/revocations.json',
      headers: { 'if-none-match': feed.headers.etag as string }
    })
    expect(cached.statusCode).toBe(304)

    const aliasFeed = await app.inject({
      method: 'GET',
      url: '/skill-marketplace/v1/revocations.json'
    })
    const aliasSignature = await app.inject({
      method: 'GET',
      url: '/skill-marketplace/v1/revocations.json.sig'
    })
    expect(aliasFeed.statusCode, aliasFeed.body).toBe(200)
    expect(aliasSignature.statusCode, aliasSignature.body).toBe(200)
    expect(aliasFeed.body).toBe(feed.body)
    expect(aliasSignature.body).toBe(signature.body)

    const invalidVersion = await app.inject({
      method: 'POST',
      url: '/v1/admin/skill-marketplace/revocation-revisions',
      headers: adminHeaders(),
      payload: {
        revocations: [{ id: 'unsafe-demo-skill', version: '1.2', reason: 'security' }]
      }
    })
    expect(invalidVersion.statusCode).toBe(400)

    const rolledBack = await app.inject({
      method: 'POST',
      url: `/v1/admin/skill-marketplace/revocation-revisions/${emptyRevision.id}/rollback`,
      headers: adminHeaders(),
      payload: { description: 'False positive rollback' }
    })
    expect(rolledBack.statusCode, rolledBack.body).toBe(201)
    expect(rolledBack.json().revision).toMatchObject({
      changeType: 'rollback',
      rollbackOf: emptyRevision.id,
      previousRevision: publishedRevision.revision
    })

    const restoredFeed = await app.inject({
      method: 'GET',
      url: '/v1/skill-marketplace/revocations.json'
    })
    const restoredSignature = await app.inject({
      method: 'GET',
      url: '/v1/skill-marketplace/revocations.json.sig'
    })
    const restored = verifyFeed(restoredFeed.body, restoredSignature.body)
    expect(restored.revocations).toEqual([])

    const history = await app.inject({
      method: 'GET',
      url: '/v1/admin/skill-marketplace/revocation-revisions?limit=10',
      headers: bearer(adminToken)
    })
    expect(history.statusCode, history.body).toBe(200)
    expect(history.json().items).toHaveLength(3)
    expect(history.json().items.map((item: { changeType: string }) => item.changeType)).toEqual([
      'rollback',
      'publish',
      'publish'
    ])

    const audit = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_logs
       WHERE action IN ('skill_marketplace.revocation_publish', 'skill_marketplace.revocation_rollback')`
    )
    expect(audit.rows[0]?.count).toBe('3')
  })

  it('publishes a pre-signed Skill catalog, promotes canary, serves signed feeds, and rolls back', async () => {
    expect(
      (await app.inject({ method: 'GET', url: '/skill-marketplace/v1/marketplace.json' }))
        .statusCode
    ).toBe(404)

    const canary = signedCatalog()
    const published = await app.inject({
      method: 'POST',
      url: '/v1/admin/skill-marketplace/catalog-revisions',
      headers: adminHeaders(),
      payload: {
        channel: 'canary',
        document: canary.document,
        signature: canary.signature,
        description: 'Canary Skill catalog'
      }
    })
    expect(published.statusCode, published.body).toBe(201)
    const canaryRevision = published.json().revision as {
      id: string
      revision: string
      channel: string
    }
    expect(canaryRevision).toMatchObject({ channel: 'canary', revision: canary.revision })

    const canaryFeed = await app.inject({
      method: 'GET',
      url: '/skill-marketplace/v1/canary/marketplace.json'
    })
    const canarySignature = await app.inject({
      method: 'GET',
      url: '/skill-marketplace/v1/canary/marketplace.json.sig'
    })
    expect(canaryFeed.statusCode, canaryFeed.body).toBe(200)
    expect(verifyCatalogFeed(canaryFeed.body, canarySignature.body)).toMatchObject({
      protocol: 'openscience-skill-marketplace',
      marketplace: { name: 'Soma Research Skills' }
    })

    const promoted = await app.inject({
      method: 'POST',
      url: `/v1/admin/skill-marketplace/catalog-revisions/${canaryRevision.id}/promote`,
      headers: adminHeaders(),
      payload: { channel: 'stable', description: 'Promote canary Skill catalog' }
    })
    expect(promoted.statusCode, promoted.body).toBe(201)
    const stableV1 = promoted.json().revision as { id: string; revision: string }

    const stableV2Catalog = signedCatalog({
      name: 'Soma Research Skills v2',
      previousRevision: stableV1.revision
    })
    const stableV2 = await app.inject({
      method: 'POST',
      url: '/v1/admin/skill-marketplace/catalog-revisions',
      headers: adminHeaders(),
      payload: {
        channel: 'stable',
        document: stableV2Catalog.document,
        signature: stableV2Catalog.signature,
        description: 'Stable v2'
      }
    })
    expect(stableV2.statusCode, stableV2.body).toBe(201)

    const rolledBack = await app.inject({
      method: 'POST',
      url: `/v1/admin/skill-marketplace/catalog-revisions/${stableV1.id}/rollback`,
      headers: adminHeaders(),
      payload: { description: 'Rollback Skill catalog' }
    })
    expect(rolledBack.statusCode, rolledBack.body).toBe(201)
    expect(rolledBack.json().revision).toMatchObject({
      changeType: 'rollback',
      sourceRevision: stableV1.id,
      previousRevision: stableV2Catalog.revision
    })

    const stableFeed = await app.inject({
      method: 'GET',
      url: '/skill-marketplace/v1/marketplace.json'
    })
    const stableSignature = await app.inject({
      method: 'GET',
      url: '/skill-marketplace/v1/marketplace.json.sig'
    })
    expect(stableFeed.statusCode, stableFeed.body).toBe(200)
    expect(verifyCatalogFeed(stableFeed.body, stableSignature.body)).toMatchObject({
      marketplace: { name: 'Soma Research Skills' },
      revision: canary.revision
    })

    const history = await app.inject({
      method: 'GET',
      url: '/v1/admin/skill-marketplace/catalog-revisions?channel=stable&limit=10',
      headers: bearer(adminToken)
    })
    expect(history.statusCode, history.body).toBe(200)
    expect(history.json().items.map((item: { changeType: string }) => item.changeType)).toEqual([
      'rollback',
      'publish',
      'promote'
    ])

    const audit = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_logs
       WHERE action IN (
         'skill_marketplace.catalog_publish',
         'skill_marketplace.catalog_promote',
         'skill_marketplace.catalog_rollback'
       )`
    )
    expect(audit.rows[0]?.count).toBe('4')
  })
})
