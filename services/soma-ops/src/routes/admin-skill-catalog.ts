import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppServices } from '../app.js'
import { createAdminAuthHook } from '../auth-hooks.js'
import { AppError, parseInput } from '../lib/errors.js'
import { skillCatalogChannels } from '../services/skill-catalog-service.js'
import { executeAdminMutation } from './admin-common.js'

const channel = z.enum(skillCatalogChannels)
const publishSchema = z.object({
  channel,
  document: z
    .string()
    .min(1)
    .max(4 * 1024 * 1024),
  signature: z.string().min(1).max(16_384),
  description: z.string().trim().max(1000).optional()
})
const promoteSchema = z.object({
  channel,
  description: z.string().trim().max(1000).optional()
})
const rollbackSchema = z.object({ description: z.string().trim().max(1000).optional() })
const revisionIdSchema = z.object({ id: z.string().uuid() })
const listSchema = z.object({
  channel: channel.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
})

function requireService(services: AppServices): NonNullable<AppServices['skillCatalogService']> {
  if (!services.skillCatalogService) {
    throw new AppError(
      503,
      'skill_catalog_signing_unavailable',
      'Skill catalog verification is not configured.'
    )
  }
  return services.skillCatalogService
}

export async function registerAdminSkillCatalogRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const adminAuth = createAdminAuthHook(services.adminAuthService)

  app.get(
    '/v1/admin/skill-marketplace/catalog-revisions',
    { preHandler: adminAuth },
    async (request) => {
      const query = parseInput(listSchema, request.query)
      return { items: await requireService(services).list(pool, query) }
    }
  )

  app.get<{ Params: { id: string } }>(
    '/v1/admin/skill-marketplace/catalog-revisions/:id',
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(revisionIdSchema, request.params)
      const revision = await requireService(services).byId(pool, params.id)
      if (!revision) {
        throw new AppError(
          404,
          'skill_catalog_revision_not_found',
          'Skill catalog revision not found.'
        )
      }
      return { revision }
    }
  )

  app.post(
    '/v1/admin/skill-marketplace/catalog-revisions',
    { preHandler: adminAuth },
    async (request, reply) => {
      const input = parseInput(publishSchema, request.body)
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
            action: 'skill_marketplace.catalog_publish',
            resourceType: 'skill_marketplace_catalog_revision',
            resourceId: revision.id,
            after: {
              channel: revision.channel,
              revision: revision.revision,
              previousRevision: revision.previousRevision
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.post<{ Params: { id: string } }>(
    '/v1/admin/skill-marketplace/catalog-revisions/:id/promote',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(revisionIdSchema, request.params)
      const input = parseInput(promoteSchema, request.body)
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
            action: 'skill_marketplace.catalog_promote',
            resourceType: 'skill_marketplace_catalog_revision',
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
    '/v1/admin/skill-marketplace/catalog-revisions/:id/rollback',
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
            action: 'skill_marketplace.catalog_rollback',
            resourceType: 'skill_marketplace_catalog_revision',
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
