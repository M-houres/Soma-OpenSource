import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppServices } from '../app.js'
import { createAdminAuthHook } from '../auth-hooks.js'
import { executeAdminMutation } from './admin-common.js'
import { AppError, parseInput } from '../lib/errors.js'
import { skillRevocationReasons } from '../services/skill-revocation-service.js'

const stableSemver =
  /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-((?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

const revocationSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  version: z.string().trim().min(1).max(128).regex(stableSemver).nullable().default(null),
  reason: z.enum(skillRevocationReasons),
  revokedAt: z.string().datetime({ offset: true }).optional()
})
const publishSchema = z.object({
  revocations: z.array(revocationSchema).max(10_000),
  description: z.string().trim().max(1000).optional()
})
const revisionIdSchema = z.object({ id: z.string().uuid() })
const rollbackSchema = z.object({ description: z.string().trim().max(1000).optional() })
const listSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) })

function requireService(services: AppServices): NonNullable<AppServices['skillRevocationService']> {
  if (!services.skillRevocationService) {
    throw new AppError(
      503,
      'skill_revocation_signing_unavailable',
      'Skill revocation signing is not configured.'
    )
  }
  return services.skillRevocationService
}

export async function registerAdminSkillMarketplaceRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const adminAuth = createAdminAuthHook(services.adminAuthService)

  app.get(
    '/v1/admin/skill-marketplace/revocation-revisions',
    { preHandler: adminAuth },
    async (request) => {
      const query = parseInput(listSchema, request.query)
      const service = requireService(services)
      return { items: await service.list(pool, query.limit) }
    }
  )

  app.get<{ Params: { id: string } }>(
    '/v1/admin/skill-marketplace/revocation-revisions/:id',
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(revisionIdSchema, request.params)
      const service = requireService(services)
      const revision = await service.byId(pool, params.id)
      if (!revision) {
        throw new AppError(
          404,
          'skill_revocation_revision_not_found',
          'Revocation revision not found.'
        )
      }
      return { revision }
    }
  )

  app.post(
    '/v1/admin/skill-marketplace/revocation-revisions',
    { preHandler: adminAuth },
    async (request, reply) => {
      const input = parseInput(publishSchema, request.body)
      const service = requireService(services)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const revision = await service.publish(client, {
          revocations: input.revocations,
          description: input.description,
          adminId: request.adminAuth!.adminId
        })
        return {
          statusCode: 201,
          body: { revision },
          resourceId: revision.id,
          audit: {
            action: 'skill_marketplace.revocation_publish',
            resourceType: 'skill_marketplace_revocation_revision',
            resourceId: revision.id,
            after: {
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
    '/v1/admin/skill-marketplace/revocation-revisions/:id/rollback',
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
            action: 'skill_marketplace.revocation_rollback',
            resourceType: 'skill_marketplace_revocation_revision',
            resourceId: revision.id,
            after: {
              revision: revision.revision,
              previousRevision: revision.previousRevision,
              rollbackOf: revision.rollbackOf
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )
}
