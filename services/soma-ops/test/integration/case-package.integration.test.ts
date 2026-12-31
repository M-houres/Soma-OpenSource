import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID
} from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { packSomaCaseDirectory } from '../../../../scripts/lib/soma-case-package-pack.mjs'
import { signCasePackageArtifact } from '../../../../scripts/lib/soma-case-package-signing.mjs'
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
  insertTestUser,
  insertUserSession,
  resetDatabase
} from '../support/test-app.js'

type InjectResult = Awaited<ReturnType<FastifyInstance['inject']>>

const superAdminEmail = 'package-admin@soma.test'
const superAdminPassword = 'super-secret-password-123'
const publicBaseUrl = 'https://soma.restin.top/v1/case-packages/'
const stagingPrivateKeyPath = process.env.SOMA_CASE_PACKAGE_STAGING_PRIVATE_KEY?.trim()
let signingKeyId = 'case-release-integration-1'

let pool: pg.Pool
let app: FastifyInstance
let adminToken: string
let operatorToken: string
let packageRoot: string
let privateKeyPem: string
let publicKeyBase64: string

const adminHeaders = (key: string = randomUUID()): Record<string, string> => ({
  ...bearer(adminToken),
  'idempotency-key': key
})

const signedPackage = (input: {
  caseId: string
  version: string
  bytes: Buffer
  keyId?: string
}): ReturnType<typeof signCasePackageArtifact> =>
  signCasePackageArtifact({
    caseId: input.caseId,
    version: input.version,
    zipBytes: input.bytes,
    publicBaseUrl,
    signingKeyId: input.keyId ?? signingKeyId,
    privateKeyPem
  })

async function createCaseProduct(input: {
  caseId: string
  version?: string
  accessType?: 'free' | 'paid'
  priceCents?: number
}): Promise<{ id: string; caseId: string; version: string }> {
  const suffix = randomUUID().slice(0, 8)
  const version = input.version ?? '1.0.0'
  const response = await app.inject({
    method: 'POST',
    url: '/v1/admin/case-products',
    headers: adminHeaders(),
    payload: {
      sku: `PACKAGE_CASE_${suffix.toUpperCase()}`,
      caseId: input.caseId,
      slug: input.caseId,
      title: 'Signed package integration case',
      summary: 'Signed package integration fixture',
      accessType: input.accessType ?? 'free',
      priceCents: input.priceCents ?? 0,
      version
    }
  })
  expect(response.statusCode, response.body).toBe(201)
  const product = response.json().caseProduct as { id: string; caseId: string; version: string }
  return { id: product.id, caseId: product.caseId, version: product.version }
}

async function uploadPackage(input: {
  productId: string
  bytes: Buffer
  signatureBase64: string
  keyId?: string
  idempotencyKey?: string
}): Promise<InjectResult> {
  return app.inject({
    method: 'POST',
    url: `/v1/admin/case-products/${input.productId}/package`,
    headers: {
      ...adminHeaders(input.idempotencyKey),
      'content-type': 'application/zip',
      'x-soma-package-signature': input.signatureBase64,
      'x-soma-package-key-id': input.keyId ?? signingKeyId
    },
    payload: input.bytes
  })
}

async function setListingStatus(
  productId: string,
  listingStatus: 'draft' | 'published' | 'suspended' | 'archived'
): Promise<void> {
  const response = await app.inject({
    method: 'PATCH',
    url: `/v1/admin/case-products/${productId}`,
    headers: adminHeaders(),
    payload: { listingStatus }
  })
  expect(response.statusCode, response.body).toBe(200)
}

const downloadCapabilityHeader = 'x-soma-case-download-capability'

async function issueDownloadCapability(input: {
  caseId: string
  version: string
  token: string
}): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: `/v1/me/cases/${input.caseId}/package-capability?version=${input.version}`,
    headers: bearer(input.token),
    payload: {}
  })
  expect(response.statusCode, response.body).toBe(200)
  return (response.json() as { token: string }).token
}

async function downloadPackage(input: {
  artifactUrl: string
  token: string
  capability?: string
}): Promise<InjectResult> {
  return app.inject({
    method: 'GET',
    url: new URL(input.artifactUrl).pathname,
    headers: {
      ...bearer(input.token),
      ...(input.capability ? { [downloadCapabilityHeader]: input.capability } : {})
    }
  })
}

beforeAll(async () => {
  packageRoot = await mkdtemp(join(tmpdir(), 'soma-case-package-integration-'))
  if (stagingPrivateKeyPath) {
    privateKeyPem = await readFile(stagingPrivateKeyPath, 'utf8')
    publicKeyBase64 = createPublicKey(createPrivateKey(privateKeyPem))
      .export({ format: 'der', type: 'spki' })
      .toString('base64')
    signingKeyId = 'soma-cases-staging-2026-10'
  } else {
    const keys = generateKeyPairSync('ed25519')
    privateKeyPem = keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
    publicKeyBase64 = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
  }
  const config = createTestConfig({
    casePackageStorageDir: packageRoot,
    casePackagePublicBaseUrl: publicBaseUrl,
    casePackageSigningPublicKey: publicKeyBase64,
    casePackageSigningKeyId: signingKeyId
  })

  pool = createPool(config)
  await resetDatabase(pool)
  await runMigrations(pool, resolve(process.cwd(), 'migrations'))
  await runSeedFiles(pool, resolve(process.cwd(), 'seeds'))
  // Migration 030 hides the case store for the public launch profile. This suite exercises the
  // enabled case-package path, so opt the isolated test database in explicitly.
  await pool.query(
    `UPDATE system_settings
        SET value = jsonb_set(value, '{caseStore}', 'true'::jsonb)
      WHERE key = 'feature_flags'`
  )
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  })

  const adminId = await insertTestAdmin(pool, {
    email: superAdminEmail,
    password: superAdminPassword,
    role: 'super_admin'
  })
  const operatorId = await insertTestAdmin(pool, {
    email: `package-operator-${randomUUID().slice(0, 8)}@soma.test`,
    password: 'operator-password-123',
    role: 'operator'
  })
  operatorToken = await insertAdminSession(pool, operatorId)
  adminToken = await insertAdminSession(pool, adminId)
})

afterAll(async () => {
  if (app) await app.close()
  if (pool) await pool.end()
  if (packageRoot) await rm(packageRoot, { recursive: true, force: true })
})

describe('signed case package operations integration', () => {
  it('stores, exposes, downloads, and replays a signed immutable package', async () => {
    const product = await createCaseProduct({
      caseId: `signed-case-package-filename-boundary-${randomUUID().slice(0, 8)}`
    })
    const bytes = Buffer.from('PK\u0003\u0004signed-case-package-integration')
    const signed = signedPackage({
      caseId: product.caseId,
      version: product.version,
      bytes
    })
    const artifact = signed.metadata.casePackageArtifact
    expect(new URL(artifact.url).pathname.split('/').at(-1)!.length).toBeGreaterThan(100)
    const idempotencyKey = randomUUID()

    const upload = await uploadPackage({
      productId: product.id,
      bytes,
      signatureBase64: artifact.signatureBase64,
      idempotencyKey
    })
    expect(upload.statusCode, upload.body).toBe(200)
    expect(upload.json()).toMatchObject({
      replayed: false,
      artifact: {
        sha256: artifact.sha256,
        bytes: bytes.length,
        signingKeyId
      }
    })
    await setListingStatus(product.id, 'published')

    const list = await app.inject({
      method: 'GET',
      url: '/v1/admin/case-products',
      headers: bearer(adminToken)
    })
    expect(list.statusCode, list.body).toBe(200)
    const listed = (list.json().items as Array<Record<string, unknown>>).find(
      (item) => item.id === product.id
    )
    expect(listed?.metadata).toMatchObject({ casePackageArtifact: artifact })

    const catalog = await app.inject({
      method: 'GET',
      url: `/v1/catalog/cases/${product.caseId}`
    })
    expect(catalog.statusCode, catalog.body).toBe(200)
    const publicMetadata = (catalog.json().case as { metadata?: Record<string, unknown> }).metadata
    expect(publicMetadata).not.toHaveProperty('casePackageArtifact')

    const anonymousDescriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${product.caseId}/package?version=${product.version}`
    })
    expect(anonymousDescriptor.statusCode, anonymousDescriptor.body).toBe(401)

    const userId = await insertTestUser(pool, {
      phone: `+8613${randomUUID().replace(/\D/gu, '').slice(0, 9)}`
    })
    const userToken = await insertUserSession(pool, userId)
    const withoutEntitlement = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${product.caseId}/package?version=${product.version}`,
      headers: bearer(userToken)
    })
    expect(withoutEntitlement.statusCode, withoutEntitlement.body).toBe(404)
    expect(withoutEntitlement.json().error.code).toBe('case_package_unavailable')
    const withoutEntitlementCapability = await app.inject({
      method: 'POST',
      url: `/v1/me/cases/${product.caseId}/package-capability?version=${product.version}`,
      headers: bearer(userToken),
      payload: {}
    })
    expect(withoutEntitlementCapability.statusCode, withoutEntitlementCapability.body).toBe(404)

    const claim = await app.inject({
      method: 'POST',
      url: `/v1/cases/${product.id}/claim-free`,
      headers: bearer(userToken),
      payload: {}
    })
    expect(claim.statusCode, claim.body).toBe(201)
    const descriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${product.caseId}/package?version=${product.version}`,
      headers: bearer(userToken)
    })
    expect(descriptor.statusCode, descriptor.body).toBe(200)
    expect(descriptor.headers['cache-control']).toBe('private, no-store')
    expect(
      (descriptor.json().case as { metadata?: Record<string, unknown> }).metadata
    ).toMatchObject({
      casePackageArtifact: artifact
    })

    const artifactPath = new URL(artifact.url).pathname
    const anonymousDownload = await app.inject({ method: 'GET', url: artifactPath })
    expect(anonymousDownload.statusCode, anonymousDownload.body).toBe(401)

    const capability = await issueDownloadCapability({
      caseId: product.caseId,
      version: product.version,
      token: userToken
    })

    const otherUserId = await insertTestUser(pool, {
      phone: `+8617${randomUUID().replace(/\D/gu, '').slice(0, 9)}`
    })
    const otherUserToken = await insertUserSession(pool, otherUserId)
    const otherUserDownload = await downloadPackage({
      artifactUrl: artifact.url,
      token: otherUserToken,
      capability
    })
    expect(otherUserDownload.statusCode, otherUserDownload.body).toBe(404)

    const sameUserOtherSession = await insertUserSession(pool, userId)
    const otherSessionDownload = await downloadPackage({
      artifactUrl: artifact.url,
      token: sameUserOtherSession,
      capability
    })
    expect(otherSessionDownload.statusCode, otherSessionDownload.body).toBe(404)

    const bearerOnlyDownload = await downloadPackage({
      artifactUrl: artifact.url,
      token: userToken
    })
    expect(bearerOnlyDownload.statusCode, bearerOnlyDownload.body).toBe(404)

    const download = await downloadPackage({
      artifactUrl: artifact.url,
      token: userToken,
      capability
    })
    expect(download.statusCode, download.body).toBe(200)
    expect(download.headers['content-type']).toBe('application/zip')
    expect(download.headers['cache-control']).toBe('private, no-store')
    expect(download.rawPayload).toEqual(bytes)
    expect(createHash('sha256').update(download.rawPayload).digest('hex')).toBe(artifact.sha256)

    const replayedDownload = await downloadPackage({
      artifactUrl: artifact.url,
      token: userToken,
      capability
    })
    expect(replayedDownload.statusCode, replayedDownload.body).toBe(404)

    const downloadAudit = await pool.query<{ action: string }>(
      `SELECT action
         FROM audit_logs
        WHERE resource_type = 'case_package'
          AND resource_id = $1
          AND action LIKE 'case_package.download.%'
        ORDER BY id`,
      [product.id]
    )
    expect(downloadAudit.rows.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'case_package.download.capability_issued',
        'case_package.download.consumed'
      ])
    )

    const replay = await uploadPackage({
      productId: product.id,
      bytes,
      signatureBase64: artifact.signatureBase64,
      idempotencyKey
    })
    expect(replay.statusCode, replay.body).toBe(200)
    expect(replay.json()).toMatchObject({ replayed: true, artifact })
  })

  it('rejects tampered bytes, wrong identities, and untrusted keys without changing metadata', async () => {
    const product = await createCaseProduct({ caseId: `reject-case-${randomUUID().slice(0, 8)}` })
    const original = Buffer.from('PK\u0003\u0004original-package')
    const signed = signedPackage({
      caseId: product.caseId,
      version: product.version,
      bytes: original
    })
    const artifact = signed.metadata.casePackageArtifact

    const initial = await uploadPackage({
      productId: product.id,
      bytes: original,
      signatureBase64: artifact.signatureBase64
    })
    expect(initial.statusCode, initial.body).toBe(200)

    const tampered = Buffer.from('PK\u0003\u0004tampered-package')
    const tamperedResponse = await uploadPackage({
      productId: product.id,
      bytes: tampered,
      signatureBase64: artifact.signatureBase64
    })
    expect(tamperedResponse.statusCode, tamperedResponse.body).toBe(400)
    expect(tamperedResponse.json().error.code).toBe('case_package_signature_invalid')

    const wrongIdentity = signedPackage({
      caseId: `${product.caseId}-other`,
      version: product.version,
      bytes: tampered
    }).metadata.casePackageArtifact
    const identityResponse = await uploadPackage({
      productId: product.id,
      bytes: tampered,
      signatureBase64: wrongIdentity.signatureBase64
    })
    expect(identityResponse.statusCode, identityResponse.body).toBe(400)
    expect(identityResponse.json().error.code).toBe('case_package_signature_invalid')

    const unknownKeyResponse = await uploadPackage({
      productId: product.id,
      bytes: tampered,
      signatureBase64: artifact.signatureBase64,
      keyId: 'untrusted-release-key'
    })
    expect(unknownKeyResponse.statusCode, unknownKeyResponse.body).toBe(400)
    expect(unknownKeyResponse.json().error.code).toBe('case_package_key_unknown')

    const persisted = await pool.query<{ metadata: Record<string, unknown> }>(
      'SELECT metadata FROM case_products WHERE id = $1',
      [product.id]
    )
    expect(persisted.rows[0]?.metadata).toMatchObject({
      casePackageArtifact: artifact
    })
  })

  it('clears the signed descriptor when a product identity changes', async () => {
    const product = await createCaseProduct({ caseId: `identity-case-${randomUUID().slice(0, 8)}` })
    const bytes = Buffer.from('PK\u0003\u0004version-one')
    const signed = signedPackage({
      caseId: product.caseId,
      version: product.version,
      bytes
    })
    const artifact = signed.metadata.casePackageArtifact
    const initial = await uploadPackage({
      productId: product.id,
      bytes,
      signatureBase64: artifact.signatureBase64
    })
    expect(initial.statusCode, initial.body).toBe(200)

    const versionChange = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { version: '2.0.0' }
    })
    expect(versionChange.statusCode, versionChange.body).toBe(200)
    expect(versionChange.json().caseProduct).toMatchObject({
      version: '2.0.0',
      listingStatus: 'draft',
      metadata: {}
    })

    const nextBytes = Buffer.from('PK\u0003\u0004version-two')
    const nextSigned = signedPackage({
      caseId: product.caseId,
      version: '2.0.0',
      bytes: nextBytes
    })
    const nextUpload = await uploadPackage({
      productId: product.id,
      bytes: nextBytes,
      signatureBase64: nextSigned.metadata.casePackageArtifact.signatureBase64
    })
    expect(nextUpload.statusCode, nextUpload.body).toBe(200)
    expect(nextUpload.json().artifact).toMatchObject({
      sha256: nextSigned.metadata.casePackageArtifact.sha256
    })
  })

  it('keeps product access and download rights across a published version upgrade', async () => {
    const product = await createCaseProduct({
      caseId: `entitlement-upgrade-${randomUUID().slice(0, 8)}`
    })
    const firstBytes = Buffer.from('PK\u0003\u0004entitlement-upgrade-v1')
    const firstSigned = signedPackage({
      caseId: product.caseId,
      version: product.version,
      bytes: firstBytes
    })
    const firstUpload = await uploadPackage({
      productId: product.id,
      bytes: firstBytes,
      signatureBase64: firstSigned.metadata.casePackageArtifact.signatureBase64
    })
    expect(firstUpload.statusCode, firstUpload.body).toBe(200)
    await setListingStatus(product.id, 'published')

    const userId = await insertTestUser(pool, {
      phone: `+8613${randomUUID().replace(/\D/gu, '').slice(0, 9)}`
    })
    const userToken = await insertUserSession(pool, userId)
    const claim = await app.inject({
      method: 'POST',
      url: `/v1/cases/${product.id}/claim-free`,
      headers: bearer(userToken),
      payload: {}
    })
    expect(claim.statusCode, claim.body).toBe(201)

    const versionChange = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { version: '2.0.0' }
    })
    expect(versionChange.statusCode, versionChange.body).toBe(200)
    expect(versionChange.json().caseProduct).toMatchObject({
      version: '2.0.0',
      listingStatus: 'draft',
      metadata: {}
    })

    const secondBytes = Buffer.from('PK\u0003\u0004entitlement-upgrade-v2')
    const secondSigned = signedPackage({
      caseId: product.caseId,
      version: '2.0.0',
      bytes: secondBytes
    })
    const secondUpload = await uploadPackage({
      productId: product.id,
      bytes: secondBytes,
      signatureBase64: secondSigned.metadata.casePackageArtifact.signatureBase64
    })
    expect(secondUpload.statusCode, secondUpload.body).toBe(200)
    await setListingStatus(product.id, 'published')

    const owned = await app.inject({
      method: 'GET',
      url: '/v1/me/cases',
      headers: bearer(userToken)
    })
    expect(owned.statusCode, owned.body).toBe(200)
    expect(
      (owned.json().items as Array<Record<string, unknown>>).find(
        (item) => item.caseProductId === product.id
      )
    ).toMatchObject({ caseVersion: '1.0.0' })

    const descriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${product.caseId}/package?version=2.0.0`,
      headers: bearer(userToken)
    })
    expect(descriptor.statusCode, descriptor.body).toBe(200)
    expect(
      (descriptor.json().case as { metadata: Record<string, unknown> }).metadata
    ).toMatchObject({ casePackageArtifact: secondSigned.metadata.casePackageArtifact })

    const capability = await issueDownloadCapability({
      caseId: product.caseId,
      version: '2.0.0',
      token: userToken
    })
    const download = await downloadPackage({
      artifactUrl: secondSigned.metadata.casePackageArtifact.url,
      token: userToken,
      capability
    })
    expect(download.statusCode, download.body).toBe(200)
    expect(download.rawPayload).toEqual(secondBytes)
  })

  it('refuses to publish when the signed package file is no longer available', async () => {
    const product = await createCaseProduct({
      caseId: `missing-package-${randomUUID().slice(0, 8)}`
    })
    const bytes = Buffer.from('PK\u0003\u0004missing-package')
    const signed = signedPackage({
      caseId: product.caseId,
      version: product.version,
      bytes
    })
    const artifact = signed.metadata.casePackageArtifact
    const upload = await uploadPackage({
      productId: product.id,
      bytes,
      signatureBase64: artifact.signatureBase64
    })
    expect(upload.statusCode, upload.body).toBe(200)
    await rm(join(packageRoot, new URL(artifact.url).pathname.split('/').at(-1)!))

    const publish = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { listingStatus: 'published' }
    })
    expect(publish.statusCode, publish.body).toBe(409)
    expect(publish.json().error.code).toBe('case_package_artifact_unavailable')
    const persisted = await pool.query<{ listing_status: string }>(
      'SELECT listing_status FROM case_products WHERE id = $1',
      [product.id]
    )
    expect(persisted.rows[0]?.listing_status).toBe('draft')
  })

  it('rejects metadata writes to the signed artifact and preserves it across ordinary edits', async () => {
    const caseId = `metadata-guard-${randomUUID().slice(0, 8)}`
    const forgedArtifact = signedPackage({
      caseId,
      version: '1.0.0',
      bytes: Buffer.from('PK\u0003\u0004forged')
    }).metadata.casePackageArtifact
    const forgedSku = `FORGED_${randomUUID().slice(0, 8).toUpperCase()}`

    const createWithArtifact = await app.inject({
      method: 'POST',
      url: '/v1/admin/case-products',
      headers: adminHeaders(),
      payload: {
        sku: forgedSku,
        caseId,
        slug: caseId,
        title: 'Forged package metadata',
        accessType: 'free',
        priceCents: 0,
        version: '1.0.0',
        metadata: { casePackageArtifact: forgedArtifact }
      }
    })
    expect(createWithArtifact.statusCode, createWithArtifact.body).toBe(400)
    expect(createWithArtifact.json()).toMatchObject({
      error: {
        code: 'validation_error',
        details: {
          issues: expect.arrayContaining([
            expect.objectContaining({ path: 'metadata.casePackageArtifact' })
          ])
        }
      }
    })
    const forgedRows = await pool.query('SELECT id FROM case_products WHERE sku = $1', [forgedSku])
    expect(forgedRows.rowCount).toBe(0)

    const product = await createCaseProduct({ caseId: `metadata-edit-${randomUUID().slice(0, 8)}` })
    const bytes = Buffer.from('PK\u0003\u0004original-artifact')
    const signed = signedPackage({ caseId: product.caseId, version: product.version, bytes })
    const artifact = signed.metadata.casePackageArtifact
    const upload = await uploadPackage({
      productId: product.id,
      bytes,
      signatureBase64: artifact.signatureBase64
    })
    expect(upload.statusCode, upload.body).toBe(200)

    const forgedPatch = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { metadata: { casePackageArtifact: forgedArtifact } }
    })
    expect(forgedPatch.statusCode, forgedPatch.body).toBe(400)

    const ordinaryPatch = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { metadata: { category: 'protein-evidence' } }
    })
    expect(ordinaryPatch.statusCode, ordinaryPatch.body).toBe(200)
    expect(ordinaryPatch.json().caseProduct.metadata).toMatchObject({
      category: 'protein-evidence',
      casePackageArtifact: artifact
    })
  })

  it('retains immutable package history and restores only verified same-identity artifacts', async () => {
    const product = await createCaseProduct({
      caseId: `artifact-history-${randomUUID().slice(0, 8)}`
    })
    const firstBytes = Buffer.from('PK\u0003\u0004artifact-history-first')
    const firstSigned = signedPackage({
      caseId: product.caseId,
      version: product.version,
      bytes: firstBytes
    })
    const firstArtifact = firstSigned.metadata.casePackageArtifact
    const firstUpload = await uploadPackage({
      productId: product.id,
      bytes: firstBytes,
      signatureBase64: firstArtifact.signatureBase64
    })
    expect(firstUpload.statusCode, firstUpload.body).toBe(200)
    const firstHistoryId = (firstUpload.json() as { artifactHistoryId: string }).artifactHistoryId
    expect(firstHistoryId).toBeTruthy()

    const secondBytes = Buffer.from('PK\u0003\u0004artifact-history-second')
    const secondSigned = signedPackage({
      caseId: product.caseId,
      version: product.version,
      bytes: secondBytes
    })
    const secondArtifact = secondSigned.metadata.casePackageArtifact
    const secondUpload = await uploadPackage({
      productId: product.id,
      bytes: secondBytes,
      signatureBase64: secondArtifact.signatureBase64
    })
    expect(secondUpload.statusCode, secondUpload.body).toBe(200)
    const secondHistoryId = (secondUpload.json() as { artifactHistoryId: string }).artifactHistoryId

    const history = await app.inject({
      method: 'GET',
      url: `/v1/admin/case-products/${product.id}/packages`,
      headers: bearer(adminToken)
    })
    expect(history.statusCode, history.body).toBe(200)
    const packages = (
      history.json() as {
        packages: Array<{
          id: string
          active: boolean
          artifact: { url: string; sha256: string }
        }>
      }
    ).packages
    expect(packages).toHaveLength(2)
    expect(packages.find((item) => item.id === firstHistoryId)).toMatchObject({
      active: false,
      artifact: { sha256: firstArtifact.sha256, url: firstArtifact.url }
    })
    expect(packages.find((item) => item.id === secondHistoryId)).toMatchObject({
      active: true,
      artifact: { sha256: secondArtifact.sha256, url: secondArtifact.url }
    })

    await expect(
      pool.query('UPDATE case_package_artifacts SET bytes = 1 WHERE id = $1', [firstHistoryId])
    ).rejects.toThrow(/append-only/u)

    const operatorRestore = await app.inject({
      method: 'POST',
      url: `/v1/admin/case-products/${product.id}/packages/${firstHistoryId}/restore`,
      headers: { ...bearer(operatorToken), 'idempotency-key': randomUUID() }
    })
    expect(operatorRestore.statusCode, operatorRestore.body).toBe(403)

    const otherProduct = await createCaseProduct({
      caseId: `artifact-history-other-${randomUUID().slice(0, 8)}`
    })
    const crossProductRestore = await app.inject({
      method: 'POST',
      url: `/v1/admin/case-products/${otherProduct.id}/packages/${firstHistoryId}/restore`,
      headers: adminHeaders()
    })
    expect(crossProductRestore.statusCode, crossProductRestore.body).toBe(404)

    const idempotencyKey = randomUUID()
    const restore = await app.inject({
      method: 'POST',
      url: `/v1/admin/case-products/${product.id}/packages/${firstHistoryId}/restore`,
      headers: adminHeaders(idempotencyKey)
    })
    expect(restore.statusCode, restore.body).toBe(200)
    expect(restore.json()).toMatchObject({
      replayed: false,
      artifactHistoryId: firstHistoryId,
      artifact: firstArtifact
    })

    const replay = await app.inject({
      method: 'POST',
      url: `/v1/admin/case-products/${product.id}/packages/${firstHistoryId}/restore`,
      headers: adminHeaders(idempotencyKey)
    })
    expect(replay.statusCode, replay.body).toBe(200)
    expect(replay.json()).toMatchObject({
      replayed: true,
      artifactHistoryId: firstHistoryId,
      artifact: firstArtifact
    })
    await setListingStatus(product.id, 'published')

    const userId = await insertTestUser(pool, {
      phone: `+8613${randomUUID().replace(/\D/gu, '').slice(0, 9)}`
    })
    const userToken = await insertUserSession(pool, userId)
    const claim = await app.inject({
      method: 'POST',
      url: `/v1/cases/${product.id}/claim-free`,
      headers: bearer(userToken),
      payload: {}
    })
    expect(claim.statusCode, claim.body).toBe(201)
    const descriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${product.caseId}/package?version=${product.version}`,
      headers: bearer(userToken)
    })
    expect(descriptor.statusCode, descriptor.body).toBe(200)
    expect(
      (descriptor.json().case as { metadata: { casePackageArtifact: unknown } }).metadata
        .casePackageArtifact
    ).toEqual(firstArtifact)
    const supersededCapability = await issueDownloadCapability({
      caseId: product.caseId,
      version: product.version,
      token: userToken
    })
    const activeCapability = await issueDownloadCapability({
      caseId: product.caseId,
      version: product.version,
      token: userToken
    })
    const supersededDownload = await downloadPackage({
      artifactUrl: firstArtifact.url,
      token: userToken,
      capability: supersededCapability
    })
    expect(supersededDownload.statusCode, supersededDownload.body).toBe(404)
    const restoredDownload = await downloadPackage({
      artifactUrl: firstArtifact.url,
      token: userToken,
      capability: activeCapability
    })
    expect(restoredDownload.statusCode, restoredDownload.body).toBe(200)
    expect(restoredDownload.rawPayload).toEqual(firstBytes)
    const expiredCapability = await issueDownloadCapability({
      caseId: product.caseId,
      version: product.version,
      token: userToken
    })
    await pool.query(
      `UPDATE case_package_download_capabilities
          SET created_at = now() - interval '2 minutes',
              expires_at = now() - interval '1 minute'
        WHERE token_hash = $1`,
      [createHash('sha256').update(expiredCapability).digest('hex')]
    )
    const expiredDownload = await downloadPackage({
      artifactUrl: firstArtifact.url,
      token: userToken,
      capability: expiredCapability
    })
    expect(expiredDownload.statusCode, expiredDownload.body).toBe(404)

    await pool.query(
      `UPDATE system_settings
          SET value = jsonb_set(value, '{caseStore}', 'false'::jsonb)
        WHERE key = 'feature_flags'`
    )
    try {
      const disabledCapability = await app.inject({
        method: 'POST',
        url: `/v1/me/cases/${product.caseId}/package-capability?version=${product.version}`,
        headers: bearer(userToken),
        payload: {}
      })
      expect(disabledCapability.statusCode, disabledCapability.body).toBe(503)
      expect(disabledCapability.json()).toMatchObject({ error: { code: 'feature_disabled' } })
    } finally {
      await pool.query(
        `UPDATE system_settings
            SET value = jsonb_set(value, '{caseStore}', 'true'::jsonb)
          WHERE key = 'feature_flags'`
      )
    }

    const versionChange = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { version: '2.0.0' }
    })
    expect(versionChange.statusCode, versionChange.body).toBe(200)
    const mismatch = await app.inject({
      method: 'POST',
      url: `/v1/admin/case-products/${product.id}/packages/${firstHistoryId}/restore`,
      headers: adminHeaders()
    })
    expect(mismatch.statusCode, mismatch.body).toBe(409)
    expect(mismatch.json()).toMatchObject({
      error: { code: 'case_package_artifact_identity_mismatch' }
    })
  })

  it('backfills package history without aborting on malformed legacy byte counts', async () => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const suffix = randomUUID().slice(0, 8)
      const insertProduct = async (caseId: string, artifactBytes: unknown): Promise<string> => {
        const result = await client.query<{ id: string }>(
          `INSERT INTO case_products (
             sku, case_id, slug, title, access_type, price_cents, version, metadata
           ) VALUES ($1, $2, $3, $4, 'free', 0, '1.0.0', $5::jsonb)
           RETURNING id`,
          [
            `BACKFILL_${suffix}_${caseId}`.toUpperCase(),
            caseId,
            caseId,
            'Package history migration fixture',
            JSON.stringify({
              casePackageArtifact: {
                url: `https://soma.restin.top/v1/case-packages/${suffix}/${caseId}.zip`,
                sha256: 'a'.repeat(64),
                bytes: artifactBytes,
                signatureBase64: 'c2lnbmF0dXJl',
                signingKeyId: 'migration-test-key'
              }
            })
          ]
        )
        return result.rows[0]!.id
      }

      const validId = await insertProduct(`backfill-valid-${suffix}`, '1024')
      const malformedId = await insertProduct(`backfill-malformed-${suffix}`, 'not-a-number')
      const migration = await readFile(
        resolve(process.cwd(), 'migrations/012_case_package_artifact_history.sql'),
        'utf8'
      )
      const backfillStart = migration.indexOf('INSERT INTO case_package_artifacts')
      expect(backfillStart).toBeGreaterThan(-1)
      await client.query(migration.slice(backfillStart))

      const history = await client.query<{ case_product_id: string; bytes: string }>(
        `SELECT case_product_id, bytes
           FROM case_package_artifacts
          WHERE case_product_id = ANY($1::uuid[])`,
        [[validId, malformedId]]
      )
      expect(history.rows).toEqual([{ case_product_id: validId, bytes: '1024' }])
    } finally {
      await client.query('ROLLBACK')
      client.release()
    }
  })

  it('publishes the real EGFR case package and serves it only after entitlement', async () => {
    const packed = await packSomaCaseDirectory({
      caseRoot: resolve(process.cwd(), '../../test/fixtures/cases/egfr-protein-evidence-001/1.0.0')
    })
    const product = await createCaseProduct({
      caseId: packed.caseId,
      version: packed.version
    })
    const signed = signedPackage({
      caseId: packed.caseId,
      version: packed.version,
      bytes: packed.zipBytes
    })
    const artifact = signed.metadata.casePackageArtifact
    const upload = await uploadPackage({
      productId: product.id,
      bytes: packed.zipBytes,
      signatureBase64: artifact.signatureBase64
    })
    expect(upload.statusCode, upload.body).toBe(200)
    expect(upload.json().artifact).toMatchObject({
      sha256: packed.sha256,
      bytes: packed.bytes,
      signingKeyId
    })
    await setListingStatus(product.id, 'published')

    const userId = await insertTestUser(pool, {
      phone: `+8615${randomUUID().replace(/\D/gu, '').slice(0, 9)}`
    })
    const userToken = await insertUserSession(pool, userId)
    const claim = await app.inject({
      method: 'POST',
      url: `/v1/cases/${product.id}/claim-free`,
      headers: bearer(userToken),
      payload: {}
    })
    expect(claim.statusCode, claim.body).toBe(201)

    const descriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${packed.caseId}/package?version=${packed.version}`,
      headers: bearer(userToken)
    })
    expect(descriptor.statusCode, descriptor.body).toBe(200)
    expect(
      (descriptor.json().case as { metadata: Record<string, unknown> }).metadata
    ).toMatchObject({ casePackageArtifact: artifact })

    const capability = await issueDownloadCapability({
      caseId: packed.caseId,
      version: packed.version,
      token: userToken
    })
    const download = await downloadPackage({
      artifactUrl: artifact.url,
      token: userToken,
      capability
    })
    expect(download.statusCode, download.body).toBe(200)
    expect(download.headers['cache-control']).toBe('private, no-store')
    expect(download.rawPayload).toEqual(packed.zipBytes)
    expect(createHash('sha256').update(download.rawPayload).digest('hex')).toBe(packed.sha256)

    const suspendedCapability = await issueDownloadCapability({
      caseId: packed.caseId,
      version: packed.version,
      token: userToken
    })

    const suspend = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { listingStatus: 'suspended' }
    })
    expect(suspend.statusCode, suspend.body).toBe(200)
    const suspendedEntitlements = await app.inject({
      method: 'GET',
      url: '/v1/me/cases',
      headers: bearer(userToken)
    })
    expect(suspendedEntitlements.statusCode, suspendedEntitlements.body).toBe(200)
    expect(
      (suspendedEntitlements.json().items as Array<Record<string, unknown>>).find(
        (item) => item.caseId === packed.caseId
      )
    ).toMatchObject({
      caseListingStatus: 'suspended',
      caseIsActive: true
    })
    const suspendedDescriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${packed.caseId}/package?version=${packed.version}`,
      headers: bearer(userToken)
    })
    expect(suspendedDescriptor.statusCode, suspendedDescriptor.body).toBe(404)
    const suspendedDownload = await downloadPackage({
      artifactUrl: artifact.url,
      token: userToken,
      capability: suspendedCapability
    })
    expect(suspendedDownload.statusCode, suspendedDownload.body).toBe(404)

    const republish = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { listingStatus: 'published' }
    })
    expect(republish.statusCode, republish.body).toBe(200)
    const restoredDescriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${packed.caseId}/package?version=${packed.version}`,
      headers: bearer(userToken)
    })
    expect(restoredDescriptor.statusCode, restoredDescriptor.body).toBe(200)
    const restoredCapability = await issueDownloadCapability({
      caseId: packed.caseId,
      version: packed.version,
      token: userToken
    })
    const restoredDownload = await downloadPackage({
      artifactUrl: artifact.url,
      token: userToken,
      capability: restoredCapability
    })
    expect(restoredDownload.statusCode, restoredDownload.body).toBe(200)

    const archivedCapability = await issueDownloadCapability({
      caseId: packed.caseId,
      version: packed.version,
      token: userToken
    })

    const archive = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { listingStatus: 'archived' }
    })
    expect(archive.statusCode, archive.body).toBe(200)
    const archivedDescriptor = await app.inject({
      method: 'GET',
      url: `/v1/me/cases/${packed.caseId}/package?version=${packed.version}`,
      headers: bearer(userToken)
    })
    expect(archivedDescriptor.statusCode, archivedDescriptor.body).toBe(404)
    const archivedDownload = await downloadPackage({
      artifactUrl: artifact.url,
      token: userToken,
      capability: archivedCapability
    })
    expect(archivedDownload.statusCode, archivedDownload.body).toBe(404)

    if (stagingPrivateKeyPath) {
      const trust = JSON.parse(
        await readFile(resolve(process.cwd(), '../../resources/case-package-trust.json'), 'utf8')
      ) as { keys: Array<{ keyId: string; publicKey: string; status: string }> }
      expect(trust.keys).not.toContainEqual({
        keyId: signingKeyId,
        publicKey: publicKeyBase64,
        status: 'active'
      })
    }
  })
})
