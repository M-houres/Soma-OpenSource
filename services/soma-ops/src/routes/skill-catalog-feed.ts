import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { AppServices } from '../app.js'
import { AppError } from '../lib/errors.js'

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

export async function registerSkillCatalogFeedRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const routes = [
    { channel: 'stable' as const, prefix: '/skill-marketplace/v1' },
    { channel: 'stable' as const, prefix: '/v1/skill-marketplace' },
    { channel: 'canary' as const, prefix: '/skill-marketplace/v1/canary' },
    { channel: 'canary' as const, prefix: '/v1/skill-marketplace/canary' }
  ]

  for (const route of routes) {
    app.get(`${route.prefix}/marketplace.json`, async (request, reply) => {
      const revision = await requireService(services).latest(pool, route.channel)
      if (!revision) {
        throw new AppError(
          404,
          'skill_catalog_unpublished',
          `No Skill catalog revision is published on ${route.channel}.`
        )
      }
      const etag = `"${route.channel}.${revision.revision}"`
      if (request.headers['if-none-match'] === etag) return reply.code(304).send()
      return reply
        .header('content-type', 'application/json; charset=utf-8')
        .header('cache-control', 'public, max-age=60, must-revalidate')
        .header('etag', etag)
        .send(revision.document)
    })

    app.get(`${route.prefix}/marketplace.json.sig`, async (request, reply) => {
      const revision = await requireService(services).latest(pool, route.channel)
      if (!revision) {
        throw new AppError(
          404,
          'skill_catalog_unpublished',
          `No Skill catalog revision is published on ${route.channel}.`
        )
      }
      const etag = `"${route.channel}.${revision.revision}.sig"`
      if (request.headers['if-none-match'] === etag) return reply.code(304).send()
      return reply
        .header('content-type', 'application/json; charset=utf-8')
        .header('cache-control', 'public, max-age=60, must-revalidate')
        .header('etag', etag)
        .send(revision.signature)
    })
  }
}
