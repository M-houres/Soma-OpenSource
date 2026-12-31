import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppConfig } from '../config.js'
import type { AppServices } from '../app.js'
import { createUserAuthHook } from '../auth-hooks.js'
import { executeIdempotent } from '../db/idempotency.js'
import { parseInput } from '../lib/errors.js'
import { deterministicRequestHash } from '../lib/hash.js'
import { getIdempotencyKey, requestPath } from '../lib/request.js'
import { claimDailySign, getDailySignStatus } from '../services/daily-sign-service.js'
import { redeemCode } from '../services/redemption-code-service.js'
import {
  dismissAnnouncement,
  getActiveAnnouncementVersion,
  listActiveAnnouncements
} from '../services/announcement-service.js'

const redemptionSchema = z.object({ code: z.string().trim().min(4).max(64) }).strict()
const announcementParamsSchema = z.object({ id: z.string().uuid() })

export async function registerAccountGrowthRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const userAuth = createUserAuthHook(services.authService)

  app.get('/v1/me/daily-sign/status', { preHandler: userAuth }, async (request) => ({
    status: await getDailySignStatus(pool, request.auth!.userId)
  }))

  app.post('/v1/me/daily-sign', { preHandler: userAuth }, async (request, reply) => {
    const key = getIdempotencyKey(request, true)!
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: request.auth!.userId,
        key,
        requestHash: deterministicRequestHash({ userId: request.auth!.userId })
      },
      async (client) => {
        const result = await claimDailySign(client, request.auth!.userId)
        return {
          statusCode: result.alreadySigned ? 200 : 201,
          body: { ...result, replayed: false },
          resourceId: `${request.auth!.userId}:${result.status.signedAt ?? 'today'}`
        }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.post('/v1/redemption-codes/redeem', { preHandler: userAuth }, async (request, reply) => {
    const input = parseInput(redemptionSchema, request.body ?? {})
    const key = getIdempotencyKey(request, true)!
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: request.auth!.userId,
        key,
        requestHash: deterministicRequestHash({ code: input.code.toUpperCase() })
      },
      async (client) => {
        const result = await redeemCode(client, {
          userId: request.auth!.userId,
          code: input.code,
          idempotencyKey: key
        })
        return {
          statusCode: 201,
          // Keep the released client's non-negative contract even when the
          // grant does not fully cover an outstanding usage debt.
          body: { ...result, balance: Math.max(0, result.balance), replayed: false },
          resourceId: result.redemptionId
        }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.get('/v1/announcements', { preHandler: userAuth }, async (request) => ({
    items: await listActiveAnnouncements(pool, request.auth!.userId)
  }))

  app.get('/v1/announcements/version', { preHandler: userAuth }, async (request) => ({
    version: await getActiveAnnouncementVersion(pool, request.auth!.userId)
  }))

  app.post<{ Params: { id: string } }>(
    '/v1/announcements/:id/dismiss',
    { preHandler: userAuth },
    async (request) => {
      const params = parseInput(announcementParamsSchema, request.params)
      return dismissAnnouncement(pool, {
        userId: request.auth!.userId,
        announcementId: params.id
      })
    }
  )
}
