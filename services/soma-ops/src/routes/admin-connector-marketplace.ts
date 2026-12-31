import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppServices } from '../app.js'
import { createAdminAuthHook } from '../auth-hooks.js'
import { AppError, parseInput } from '../lib/errors.js'
import {
  connectorCatalogChannels,
  connectorRevocationReasons
} from '../services/connector-catalog-service.js'
import { executeAdminMutation } from './admin-common.js'

const semver =
  /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-((?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
const sha256 = z.string().regex(/^[a-f0-9]{64}$/)
const connectorId = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const channel = z.enum(connectorCatalogChannels)

const toolOverrideSchema = z.strictObject({
  tool_id: z.string().trim().min(1).max(128),
  mode: z.enum(['allow', 'ask', 'block'])
})

const catalogEntrySchema = z.strictObject({
  id: connectorId,
  version: z.string().trim().min(1).max(128).regex(semver),
  adapter: z.literal('builtin'),
  tool_schema_hash: sha256,
  authentication: z.strictObject({
    kind: z.enum(['none', 'api-key']),
    credential_ids: z.array(z.string().trim().min(1).max(128)).max(64)
  }),
  default_permissions: z.strictObject({
    mode: z.enum(['allow', 'ask']),
    tool_overrides: z.array(toolOverrideSchema).max(512)
  }),
  compatibility: z.strictObject({
    host: z.literal('soma'),
    min_version: z.string().trim().min(1).max(128).regex(semver),
    max_version: z.string().trim().min(1).max(128).regex(semver).nullable(),
    protocol_version: z.literal(1)
  }),
  health: z.enum(['healthy', 'degraded', 'unavailable']),
  tool_ids: z.array(z.string().trim().min(1).max(128)).max(512)
})

const publishCatalogSchema = z.object({
  channel,
  connectors: z.array(catalogEntrySchema).max(512),
  description: z.string().trim().max(1000).optional()
})
const promoteCatalogSchema = z.object({
  channel,
  description: z.string().trim().max(1000).optional()
})
const rollbackSchema = z.object({ description: z.string().trim().max(1000).optional() })

const revocationSchema = z.object({
  id: connectorId,
  version: z.string().trim().min(1).max(128).regex(semver).nullable().default(null),
  reason: z.enum(connectorRevocationReasons),
  revokedAt: z.string().datetime({ offset: true }).optional()
})
const publishRevocationsSchema = z.object({
  channel,
  revocations: z.array(revocationSchema).max(10_000),
  description: z.string().trim().max(1000).optional()
})
const promoteRevocationsSchema = z.object({
  channel,
  description: z.string().trim().max(1000).optional()
})

const revisionIdSchema = z.object({ id: z.string().uuid() })
const listSchema = z.object({
  channel: channel.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
})

function requireService(
  services: AppServices
): NonNullable<AppServices['connectorCatalogService']> {
  if (!services.connectorCatalogService) {
    throw new AppError(
      503,
      'connector_catalog_signing_unavailable',
      'Connector catalog signing is not configured.'
    )
  }
  return services.connectorCatalogService
}

export async function registerAdminConnectorMarketplaceRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const adminAuth = createAdminAuthHook(services.adminAuthService)

  app.get('/v1/admin/connectors/catalog-revisions', { preHandler: adminAuth }, async (request) => {
    const query = parseInput(listSchema, request.query)
    const service = requireService(services)
    return { items: await service.list(pool, query) }
  })

  app.get<{ Params: { id: string } }>(
    '/v1/admin/connectors/catalog-revisions/:id',
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(revisionIdSchema, request.params)
      const revision = await requireService(services).byId(pool, params.id)
      if (!revision) {
        throw new AppError(
          404,
          'connector_catalog_revision_not_found',
          'Connector catalog revision not found.'
        )
      }
      return { revision }
    }
  )

  app.post(
    '/v1/admin/connectors/catalog-revisions',
    { preHandler: adminAuth },
    async (request, reply) => {
      const input = parseInput(publishCatalogSchema, request.body)
      const service = requireService(services)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const revision = await service.publish(client, {
          ...input,
          adminId: request.adminAuth!.adminId
        })
        return {
          statusCode: 201,
          body: { revision },
          resourceId: revision.id,
          audit: {
            action: 'connector_catalog.publish',
            resourceType: 'connector_catalog_revision',
            resourceId: revision.id,
            after: {
              channel: revision.channel,
              revision: revision.revision,
              previousRevision: revision.previousRevision,
              connectors: revision.document.connectors.map((entry) => ({
                id: entry.id,
                version: entry.version,
                toolSchemaHash: entry.tool_schema_hash
              }))
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.post<{ Params: { id: string } }>(
    '/v1/admin/connectors/catalog-revisions/:id/promote',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(revisionIdSchema, request.params)
      const input = parseInput(promoteCatalogSchema, request.body)
      const service = requireService(services)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const revision = await service.promote(client, {
          revisionId: params.id,
          channel: input.channel,
          description: input.description,
          adminId: request.adminAuth!.adminId
        })
        return {
          statusCode: 201,
          body: { revision },
          resourceId: revision.id,
          audit: {
            action: 'connector_catalog.promote',
            resourceType: 'connector_catalog_revision',
            resourceId: revision.id,
            after: {
              channel: revision.channel,
              revision: revision.revision,
              sourceRevision: revision.sourceRevision
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.post<{ Params: { id: string } }>(
    '/v1/admin/connectors/catalog-revisions/:id/rollback',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(revisionIdSchema, request.params)
      const input = parseInput(rollbackSchema, request.body ?? {})
      const service = requireService(services)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const revision = await service.rollback(client, {
          revisionId: params.id,
          description: input.description,
          adminId: request.adminAuth!.adminId
        })
        return {
          statusCode: 201,
          body: { revision },
          resourceId: revision.id,
          audit: {
            action: 'connector_catalog.rollback',
            resourceType: 'connector_catalog_revision',
            resourceId: revision.id,
            after: {
              channel: revision.channel,
              revision: revision.revision,
              sourceRevision: revision.sourceRevision
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.get(
    '/v1/admin/connectors/revocation-revisions',
    { preHandler: adminAuth },
    async (request) => {
      const query = parseInput(listSchema, request.query)
      const service = requireService(services)
      return { items: await service.listRevocations(pool, query) }
    }
  )

  app.get<{ Params: { id: string } }>(
    '/v1/admin/connectors/revocation-revisions/:id',
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(revisionIdSchema, request.params)
      const revision = await requireService(services).revocationById(pool, params.id)
      if (!revision) {
        throw new AppError(
          404,
          'connector_revocation_revision_not_found',
          'Connector revocation revision not found.'
        )
      }
      return { revision }
    }
  )

  app.post(
    '/v1/admin/connectors/revocation-revisions',
    { preHandler: adminAuth },
    async (request, reply) => {
      const input = parseInput(publishRevocationsSchema, request.body)
      const service = requireService(services)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const revision = await service.publishRevocations(client, {
          ...input,
          adminId: request.adminAuth!.adminId
        })
        return {
          statusCode: 201,
          body: { revision },
          resourceId: revision.id,
          audit: {
            action: 'connector_catalog.revocation_publish',
            resourceType: 'connector_revocation_revision',
            resourceId: revision.id,
            after: {
              channel: revision.channel,
              revision: revision.revision,
              previousRevision: revision.previousRevision,
              revocations: revision.document.revocations
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.post<{ Params: { id: string } }>(
    '/v1/admin/connectors/revocation-revisions/:id/promote',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(revisionIdSchema, request.params)
      const input = parseInput(promoteRevocationsSchema, request.body)
      const service = requireService(services)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const revision = await service.promoteRevocations(client, {
          revisionId: params.id,
          channel: input.channel,
          description: input.description,
          adminId: request.adminAuth!.adminId
        })
        return {
          statusCode: 201,
          body: { revision },
          resourceId: revision.id,
          audit: {
            action: 'connector_catalog.revocation_promote',
            resourceType: 'connector_revocation_revision',
            resourceId: revision.id,
            after: {
              channel: revision.channel,
              revision: revision.revision,
              sourceRevision: revision.sourceRevision
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.post<{ Params: { id: string } }>(
    '/v1/admin/connectors/revocation-revisions/:id/rollback',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(revisionIdSchema, request.params)
      const input = parseInput(rollbackSchema, request.body ?? {})
      const service = requireService(services)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const revision = await service.rollbackRevocations(client, {
          revisionId: params.id,
          description: input.description,
          adminId: request.adminAuth!.adminId
        })
        return {
          statusCode: 201,
          body: { revision },
          resourceId: revision.id,
          audit: {
            action: 'connector_catalog.revocation_rollback',
            resourceType: 'connector_revocation_revision',
            resourceId: revision.id,
            after: {
              channel: revision.channel,
              revision: revision.revision,
              sourceRevision: revision.sourceRevision
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )
}
