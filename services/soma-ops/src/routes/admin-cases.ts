import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppServices } from '../app.js'
import { createAdminAuthHook, createUserAuthHook } from '../auth-hooks.js'
import { executeAdminMutation } from './admin-common.js'
import { withTransaction } from '../db/transaction.js'
import { AppError, parseInput } from '../lib/errors.js'
import { requestIp, requestUserAgent } from '../lib/request.js'
import { httpUrlStringSchema } from '../lib/safe-url.js'
import { serializedCaseProduct } from '../lib/serialize.js'
import { assertSomaAvailable } from '../services/feature-gate.js'
import {
  CASE_PACKAGE_DOWNLOAD_CAPABILITY_HEADER,
  consumeCasePackageDownloadCapability
} from '../services/case-package-capability.js'
import { assertCasePackageDeliverable } from '../services/case-package-delivery.js'
import {
  SOMA_CASE_PACKAGE_MAX_BYTES,
  type StoredCasePackageArtifact
} from '../services/case-package-storage.js'

const caseProductMetadataSchema = z
  .record(z.string(), z.unknown())
  .superRefine((metadata, context) => {
    if (!Object.prototype.hasOwnProperty.call(metadata, 'casePackageArtifact')) return
    context.addIssue({
      code: 'custom',
      path: ['casePackageArtifact'],
      message: 'Signed case package artifacts can only be written by the package upload endpoint.'
    })
  })

const caseProductSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
  caseId: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9][a-z0-9-]+$/),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(128)
    .regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(1).max(200),
  summary: z.string().max(1000).default(''),
  description: z.string().max(20_000).default(''),
  accessType: z.enum(['free', 'paid']).default('free'),
  priceCents: z.number().int().min(0).max(1_000_000_000).default(0),
  version: z.string().trim().min(1).max(64).default('1.0.0'),
  coverUrl: httpUrlStringSchema.nullable().optional(),
  isActive: z.boolean().default(true),
  listingStatus: z.enum(['draft', 'published', 'suspended', 'archived']).default('draft'),
  sortOrder: z.number().int().min(-100_000).max(100_000).default(0),
  metadata: caseProductMetadataSchema.default({})
})
const updateCaseProductSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    caseId: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9-]+$/)
      .optional(),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(128)
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().max(1000).optional(),
    description: z.string().max(20_000).optional(),
    accessType: z.enum(['free', 'paid']).optional(),
    priceCents: z.number().int().min(0).max(1_000_000_000).optional(),
    version: z.string().trim().min(1).max(64).optional(),
    coverUrl: httpUrlStringSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    listingStatus: z.enum(['draft', 'published', 'suspended', 'archived']).optional(),
    sortOrder: z.number().int().min(-100_000).max(100_000).optional(),
    metadata: caseProductMetadataSchema.optional()
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' })

function assertAccessPrice(accessType: 'free' | 'paid', priceCents: number): void {
  if ((accessType === 'free' && priceCents !== 0) || (accessType === 'paid' && priceCents <= 0)) {
    throw new AppError(
      400,
      'invalid_case_price',
      'Free cases must have priceCents 0; paid cases must have a positive price.'
    )
  }
}

function requestHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function serializedCasePackageArtifact(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    caseId: row.case_id,
    version: row.version,
    artifact: {
      url: row.url,
      sha256: row.sha256,
      bytes: Number(row.bytes),
      signatureBase64: row.signature_base64,
      signingKeyId: row.signing_key_id
    },
    createdAt: row.created_at
  }
}

export async function registerAdminCaseRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const adminAuth = createAdminAuthHook(services.adminAuthService)
  const userAuth = createUserAuthHook(services.authService)

  app.get<{ Params: { file: string } }>(
    '/v1/case-packages/:file',
    { preHandler: userAuth },
    async (request, reply) => {
      await assertSomaAvailable(pool, 'caseStore')
      if (!services.casePackageStorage) {
        throw new AppError(
          503,
          'case_package_storage_not_configured',
          'Case package delivery is not configured on this operations service.'
        )
      }
      const file = await services.casePackageStorage.resolvePublicFile(request.params.file)
      if (!file) throw new AppError(404, 'case_package_not_found', 'Case package not found.')
      const capability = request.headers[CASE_PACKAGE_DOWNLOAD_CAPABILITY_HEADER]
      if (typeof capability !== 'string') {
        throw new AppError(404, 'case_package_not_found', 'Case package not found.')
      }
      await withTransaction(pool, (client) =>
        consumeCasePackageDownloadCapability(client, {
          token: capability,
          userId: request.auth!.userId,
          sessionId: request.auth!.sessionId,
          fileName: request.params.file,
          audit: {
            ip: requestIp(request),
            userAgent: requestUserAgent(request),
            requestId: request.id
          }
        })
      )
      reply.header('Cache-Control', 'private, no-store')
      reply.header('Content-Length', String(file.bytes))
      reply.header('Content-Disposition', `attachment; filename="${request.params.file}"`)
      reply.type('application/zip')
      return reply.send(createReadStream(file.path))
    }
  )

  app.get('/v1/admin/case-products', { preHandler: adminAuth }, async () => {
    const result = await pool.query(
      `SELECT * FROM case_products ORDER BY sort_order ASC, created_at DESC`
    )
    return { items: result.rows.map(serializedCaseProduct) }
  })

  app.post('/v1/admin/case-products', { preHandler: adminAuth }, async (request, reply) => {
    const input = parseInput(caseProductSchema, request.body)
    assertAccessPrice(input.accessType, input.priceCents)
    if (input.listingStatus === 'published') {
      throw new AppError(
        409,
        'case_package_required_for_publish',
        'Create the case as a draft, upload its signed package, then publish it.'
      )
    }
    const response = await executeAdminMutation(request, pool, async (client) => {
      const result = await client.query(
        `INSERT INTO case_products (
           sku, case_id, slug, title, summary, description, access_type, price_cents,
           version, cover_url, is_active, listing_status, published_at, sort_order, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                   CASE WHEN $12 = 'published' THEN now() ELSE NULL END, $13, $14::jsonb)
         RETURNING *`,
        [
          input.sku,
          input.caseId,
          input.slug,
          input.title,
          input.summary,
          input.description,
          input.accessType,
          input.priceCents,
          input.version,
          input.coverUrl ?? null,
          input.isActive,
          input.listingStatus,
          input.sortOrder,
          JSON.stringify(input.metadata)
        ]
      )
      const row = result.rows[0]
      return {
        statusCode: 201,
        body: { caseProduct: serializedCaseProduct(row) },
        resourceId: row.id,
        audit: {
          action: 'case_product.create',
          resourceType: 'case_product',
          resourceId: row.id,
          after: serializedCaseProduct(row)
        }
      }
    })
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.patch<{ Params: { id: string } }>(
    '/v1/admin/case-products/:id',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const input = parseInput(updateCaseProductSchema, request.body)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const current = await client.query(`SELECT * FROM case_products WHERE id = $1 FOR UPDATE`, [
          params.id
        ])
        const before = current.rows[0]
        if (!before) throw new AppError(404, 'case_not_found', 'Case product not found.')
        const nextCaseId = input.caseId ?? before.case_id
        const nextVersion = input.version ?? before.version
        const nextAccessType = input.accessType ?? before.access_type
        const nextPrice = input.priceCents ?? Number(before.price_cents)
        let nextListingStatus = input.listingStatus ?? before.listing_status
        assertAccessPrice(nextAccessType, nextPrice)
        const currentMetadata =
          before.metadata && typeof before.metadata === 'object' && !Array.isArray(before.metadata)
            ? (before.metadata as Record<string, unknown>)
            : {}
        // Metadata patches are additive. The signed package descriptor is an
        // immutable delivery artifact and must never be accepted from a normal
        // create/update request, nor silently dropped by an unrelated edit.
        const nextMetadata = { ...currentMetadata, ...(input.metadata ?? {}) }
        const identityChanged = nextCaseId !== before.case_id || nextVersion !== before.version
        if (nextCaseId !== before.case_id) {
          const references = await client.query<{ has_references: boolean }>(
            `SELECT EXISTS (
               SELECT 1 FROM case_entitlements WHERE case_product_id = $1
               UNION ALL
               SELECT 1 FROM orders WHERE case_product_id = $1
             ) AS has_references`,
            [params.id]
          )
          if (references.rows[0]?.has_references) {
            throw new AppError(
              409,
              'case_identity_immutable',
              'A case ID cannot change after orders or entitlements reference this product.'
            )
          }
        }
        if (identityChanged) {
          delete nextMetadata.casePackageArtifact
          nextListingStatus = 'draft'
        }
        if (nextListingStatus === 'published') {
          await assertCasePackageDeliverable(
            client,
            {
              id: params.id,
              case_id: nextCaseId,
              version: nextVersion,
              metadata: nextMetadata
            },
            services.casePackageStorage,
            {
              missingArtifactCode: 'case_package_required_for_publish',
              missingArtifactMessage: 'Upload a signed case package before publishing this case.',
              mismatchedHistoryCode: 'case_package_artifact_history_missing',
              mismatchedHistoryMessage:
                'The live package descriptor does not match an immutable signed artifact for this case identity.'
            }
          )
        }
        const result = await client.query(
          `UPDATE case_products SET
             sku = $2, case_id = $3, slug = $4, title = $5, summary = $6, description = $7,
             access_type = $8, price_cents = $9, version = $10, cover_url = $11,
             is_active = $12, listing_status = $13,
             published_at = CASE
               WHEN $13 = 'published' AND published_at IS NULL THEN now()
               ELSE published_at
             END,
             archived_at = CASE WHEN $13 = 'archived' THEN COALESCE(archived_at, now()) ELSE NULL END,
             sort_order = $14, metadata = $15::jsonb
           WHERE id = $1 RETURNING *`,
          [
            params.id,
            input.sku ?? before.sku,
            nextCaseId,
            input.slug ?? before.slug,
            input.title ?? before.title,
            input.summary ?? before.summary,
            input.description ?? before.description,
            nextAccessType,
            nextPrice,
            nextVersion,
            input.coverUrl === undefined ? before.cover_url : input.coverUrl,
            input.isActive ?? before.is_active,
            nextListingStatus,
            input.sortOrder ?? before.sort_order,
            JSON.stringify(nextMetadata)
          ]
        )
        return {
          statusCode: 200,
          body: { caseProduct: serializedCaseProduct(result.rows[0]) },
          resourceId: params.id,
          audit: {
            action: 'case_product.update',
            resourceType: 'case_product',
            resourceId: params.id,
            before: serializedCaseProduct(before),
            after: serializedCaseProduct(result.rows[0])
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.delete<{ Params: { id: string } }>(
    '/v1/admin/case-products/:id',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await client.query(
          `UPDATE case_products
           SET is_active = false, listing_status = 'archived', archived_at = COALESCE(archived_at, now())
           WHERE id = $1 RETURNING *`,
          [params.id]
        )
        const row = result.rows[0]
        if (!row) throw new AppError(404, 'case_not_found', 'Case product not found.')
        return {
          statusCode: 200,
          body: { caseProduct: serializedCaseProduct(row), deleted: true },
          resourceId: params.id,
          audit: {
            action: 'case_product.delete',
            resourceType: 'case_product',
            resourceId: params.id,
            after: { isActive: false }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.get<{ Params: { id: string } }>(
    '/v1/admin/case-products/:id/packages',
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const product = await pool.query('SELECT * FROM case_products WHERE id = $1', [params.id])
      const row = product.rows[0]
      if (!row) throw new AppError(404, 'case_not_found', 'Case product not found.')
      const history = await pool.query(
        `SELECT * FROM case_package_artifacts
         WHERE case_product_id = $1
         ORDER BY created_at DESC, id DESC`,
        [params.id]
      )
      const metadata =
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : {}
      const liveArtifact =
        metadata.casePackageArtifact &&
        typeof metadata.casePackageArtifact === 'object' &&
        !Array.isArray(metadata.casePackageArtifact)
          ? (metadata.casePackageArtifact as Record<string, unknown>)
          : null
      return {
        caseProductId: params.id,
        packages: history.rows.map((record) => ({
          ...serializedCasePackageArtifact(record),
          active:
            liveArtifact !== null &&
            record.sha256 === liveArtifact.sha256 &&
            record.url === liveArtifact.url
        }))
      }
    }
  )

  app.post<{ Params: { id: string; artifactId: string } }>(
    '/v1/admin/case-products/:id/packages/:artifactId/restore',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(
        z.object({ id: z.string().uuid(), artifactId: z.string().uuid() }),
        request.params
      )
      if (!services.casePackageStorage) {
        throw new AppError(
          503,
          'case_package_storage_not_configured',
          'Case package delivery is not configured on this operations service.'
        )
      }
      const response = await executeAdminMutation(
        request,
        pool,
        async (client) => {
          const current = await client.query(
            'SELECT * FROM case_products WHERE id = $1 FOR UPDATE',
            [params.id]
          )
          const before = current.rows[0]
          if (!before) throw new AppError(404, 'case_not_found', 'Case product not found.')
          const artifactResult = await client.query(
            `SELECT * FROM case_package_artifacts
             WHERE id = $1 AND case_product_id = $2`,
            [params.artifactId, params.id]
          )
          const record = artifactResult.rows[0]
          if (!record) {
            throw new AppError(
              404,
              'case_package_artifact_not_found',
              'The requested package artifact does not belong to this case product.'
            )
          }
          if (record.case_id !== before.case_id || record.version !== before.version) {
            throw new AppError(
              409,
              'case_package_artifact_identity_mismatch',
              'A package can only be restored when its case ID and version match the current product.'
            )
          }
          const artifact: StoredCasePackageArtifact = {
            url: String(record.url),
            sha256: String(record.sha256),
            bytes: Number(record.bytes),
            signatureBase64: String(record.signature_base64),
            signingKeyId: String(record.signing_key_id)
          }
          await services.casePackageStorage!.verifyArtifact({
            caseId: String(before.case_id),
            version: String(before.version),
            artifact
          })
          const existingMetadata =
            before.metadata &&
            typeof before.metadata === 'object' &&
            !Array.isArray(before.metadata)
              ? (before.metadata as Record<string, unknown>)
              : {}
          const metadata = { ...existingMetadata, casePackageArtifact: artifact }
          const updated = await client.query(
            'UPDATE case_products SET metadata = $2::jsonb WHERE id = $1 RETURNING *',
            [params.id, JSON.stringify(metadata)]
          )
          return {
            statusCode: 200,
            body: {
              caseProduct: serializedCaseProduct(updated.rows[0]),
              artifact,
              artifactHistoryId: record.id
            },
            resourceId: params.id,
            audit: {
              action: 'case_product.package.restore',
              resourceType: 'case_product',
              resourceId: params.id,
              before: serializedCaseProduct(before),
              after: serializedCaseProduct(updated.rows[0]),
              metadata: {
                artifactHistoryId: record.id,
                caseId: before.case_id,
                version: before.version,
                bytes: artifact.bytes,
                sha256: artifact.sha256,
                signingKeyId: artifact.signingKeyId
              }
            }
          }
        },
        { requestHashBody: { caseProductId: params.id, artifactId: params.artifactId } }
      )
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.post<{ Params: { id: string } }>(
    '/v1/admin/case-products/:id/package',
    { preHandler: adminAuth, bodyLimit: SOMA_CASE_PACKAGE_MAX_BYTES },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      if (!services.casePackageStorage) {
        throw new AppError(
          503,
          'case_package_storage_not_configured',
          'Case package upload is not configured on this operations service.'
        )
      }
      if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
        throw new AppError(
          400,
          'case_package_body_invalid',
          'Upload the ZIP package as application/zip or application/octet-stream.'
        )
      }
      const signatureBase64 = requestHeader(request.headers['x-soma-package-signature'])
      const signingKeyId = requestHeader(request.headers['x-soma-package-key-id'])
      if (!signatureBase64 || !signingKeyId) {
        throw new AppError(
          400,
          'case_package_signature_required',
          'X-Soma-Package-Signature and X-Soma-Package-Key-Id headers are required.'
        )
      }
      const packageBytes = request.body
      const packageSha256 = createHash('sha256').update(packageBytes).digest('hex')
      const response = await executeAdminMutation(
        request,
        pool,
        async (client) => {
          const current = await client.query(
            `SELECT * FROM case_products WHERE id = $1 FOR UPDATE`,
            [params.id]
          )
          const before = current.rows[0]
          if (!before) throw new AppError(404, 'case_not_found', 'Case product not found.')
          const artifact = await services.casePackageStorage!.store({
            caseId: String(before.case_id),
            version: String(before.version),
            bytes: packageBytes,
            signatureBase64,
            signingKeyId
          })
          const existingArtifact = await client.query<{ id: string }>(
            `SELECT id FROM case_package_artifacts
             WHERE case_product_id = $1 AND url = $2`,
            [params.id, artifact.url]
          )
          let artifactHistoryId = existingArtifact.rows[0]?.id
          if (!artifactHistoryId) {
            const insertedArtifact = await client.query<{ id: string }>(
              `INSERT INTO case_package_artifacts (
                 case_product_id, case_id, version, url, sha256, bytes,
                 signature_base64, signing_key_id
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
               RETURNING id`,
              [
                params.id,
                before.case_id,
                before.version,
                artifact.url,
                artifact.sha256,
                artifact.bytes,
                artifact.signatureBase64,
                artifact.signingKeyId
              ]
            )
            artifactHistoryId = insertedArtifact.rows[0]?.id
            if (!artifactHistoryId) {
              throw new AppError(
                500,
                'case_package_artifact_history_failed',
                'The package was stored but its immutable history record could not be created.'
              )
            }
          }
          const existingMetadata =
            before.metadata &&
            typeof before.metadata === 'object' &&
            !Array.isArray(before.metadata)
              ? (before.metadata as Record<string, unknown>)
              : {}
          const metadata = { ...existingMetadata, casePackageArtifact: artifact }
          const updated = await client.query(
            `UPDATE case_products SET metadata = $2::jsonb WHERE id = $1 RETURNING *`,
            [params.id, JSON.stringify(metadata)]
          )
          return {
            statusCode: 200,
            body: {
              caseProduct: serializedCaseProduct(updated.rows[0]),
              artifact,
              artifactHistoryId
            },
            resourceId: params.id,
            audit: {
              action: 'case_product.package.upload',
              resourceType: 'case_product',
              resourceId: params.id,
              before: serializedCaseProduct(before),
              after: serializedCaseProduct(updated.rows[0]),
              metadata: {
                caseId: before.case_id,
                version: before.version,
                bytes: artifact.bytes,
                sha256: artifact.sha256,
                signingKeyId: artifact.signingKeyId
              }
            }
          }
        },
        {
          requestHashBody: {
            caseProductId: params.id,
            sha256: packageSha256,
            bytes: packageBytes.length,
            signatureBase64,
            signingKeyId
          }
        }
      )
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )
}
