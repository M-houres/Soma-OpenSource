import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppServices } from '../app.js'
import { AppError, parseInput } from '../lib/errors.js'
import { connectorCatalogChannels } from '../services/connector-catalog-service.js'

const paramsSchema = z.object({ channel: z.enum(connectorCatalogChannels) })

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

export async function registerConnectorCatalogFeedRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies

  for (const prefix of ['/v1/connector-catalog/v1', '/connector-catalog/v1']) {
    app.get<{ Params: { channel: string } }>(
      `${prefix}/:channel/catalog.json`,
      async (request, reply) => {
        const { channel } = parseInput(paramsSchema, request.params)
        const revision = await requireService(services).latest(pool, channel)
        if (!revision) {
          throw new AppError(
            404,
            'connector_catalog_unpublished',
            'No Connector catalog revision is published for this channel.'
          )
        }
        const body = JSON.stringify(revision.document, null, 2) + '\n'
        const etag = `"${channel}.${revision.revision}"`
        if (request.headers['if-none-match'] === etag) return reply.code(304).send()
        return reply
          .header('content-type', 'application/json; charset=utf-8')
          .header('cache-control', 'public, max-age=60, must-revalidate')
          .header('etag', etag)
          .send(body)
      }
    )

    app.get<{ Params: { channel: string } }>(
      `${prefix}/:channel/catalog.json.sig`,
      async (request, reply) => {
        const { channel } = parseInput(paramsSchema, request.params)
        const service = requireService(services)
        const revision = await service.latest(pool, channel)
        if (!revision) {
          throw new AppError(
            404,
            'connector_catalog_unpublished',
            'No Connector catalog revision is published for this channel.'
          )
        }
        const etag = `"${channel}.${revision.revision}.sig"`
        if (request.headers['if-none-match'] === etag) return reply.code(304).send()
        return reply
          .header('content-type', 'application/json; charset=utf-8')
          .header('cache-control', 'public, max-age=60, must-revalidate')
          .header('etag', etag)
          .send(service.signatureFor(revision))
      }
    )

    app.get<{ Params: { channel: string } }>(
      `${prefix}/:channel/revocations.json`,
      async (request, reply) => {
        const { channel } = parseInput(paramsSchema, request.params)
        const revision = await requireService(services).latestRevocations(pool, channel)
        if (!revision) {
          throw new AppError(
            404,
            'connector_revocations_unpublished',
            'No Connector revocation revision is published for this channel.'
          )
        }
        const body = JSON.stringify(revision.document, null, 2) + '\n'
        const etag = `"${channel}.${revision.revision}"`
        if (request.headers['if-none-match'] === etag) return reply.code(304).send()
        return reply
          .header('content-type', 'application/json; charset=utf-8')
          .header('cache-control', 'public, max-age=60, must-revalidate')
          .header('etag', etag)
          .send(body)
      }
    )

    app.get<{ Params: { channel: string } }>(
      `${prefix}/:channel/revocations.json.sig`,
      async (request, reply) => {
        const { channel } = parseInput(paramsSchema, request.params)
        const service = requireService(services)
        const revision = await service.latestRevocations(pool, channel)
        if (!revision) {
          throw new AppError(
            404,
            'connector_revocations_unpublished',
            'No Connector revocation revision is published for this channel.'
          )
        }
        const etag = `"${channel}.${revision.revision}.sig"`
        if (request.headers['if-none-match'] === etag) return reply.code(304).send()
        return reply
          .header('content-type', 'application/json; charset=utf-8')
          .header('cache-control', 'public, max-age=60, must-revalidate')
          .header('etag', etag)
          .send(service.signatureFor(revision))
      }
    )
  }
}
