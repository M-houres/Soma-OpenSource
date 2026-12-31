import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppConfig } from '../config.js'
import type { AppServices } from '../app.js'
import { createUserAuthHook } from '../auth-hooks.js'
import { getCreditBalance, getReservedPoints } from '../db/ledger.js'
import { getCommerceSettings } from '../db/settings.js'
import { executeIdempotent } from '../db/idempotency.js'
import { withTransaction } from '../db/transaction.js'
import { AppError, parseInput } from '../lib/errors.js'
import { userCookieOptions, USER_COOKIE_NAME } from '../lib/cookies.js'
import { deterministicRequestHash, hashPhone } from '../lib/hash.js'
import { toSafeNumber } from '../lib/money.js'
import { maskPhone, normalizePhone } from '../lib/phone.js'
import { getIdempotencyKey, requestIp, requestPath, requestUserAgent } from '../lib/request.js'
import { httpUrlStringSchema } from '../lib/safe-url.js'
import {
  parsePagination,
  publicBalance,
  serializedCaseProduct,
  serializedEntitlement,
  serializedUserLedgerRow
} from '../lib/serialize.js'
import { getUserProfile } from '../services/auth-service.js'
import {
  listSomaAccountDevices,
  revokeOtherSomaSessions,
  revokeSomaAccountDevice
} from '../services/account-device-service.js'
import {
  cancelSomaAccountDeletion,
  exportSomaAccountData,
  finalizeDueSomaAccountDeletions,
  getSomaAccountDeletion,
  requestSomaAccountDeletion,
  SOMA_ACCOUNT_DELETION_CONFIRMATION
} from '../services/account-lifecycle.js'
import {
  cancelRefundRequest,
  getRefundEligibility,
  listUserRefundRequests,
  requestRefund
} from '../services/refund-request-service.js'
import {
  cancelInvoiceRequest,
  getInvoiceEligibility,
  listUserInvoiceRequests,
  requestInvoice
} from '../services/invoice-request-service.js'
import { claimFreeCase } from '../services/entitlement-service.js'
import { issueCasePackageDownloadCapability } from '../services/case-package-capability.js'
import { getOrCreateUserInviteCode, redeemInviteCode } from '../services/invite-service.js'
import { claimCampaignReward } from '../services/campaign-service.js'
import {
  parseScreenshotDataUrl,
  serializeSubmission,
  submissionIpHash,
  submitCampaignEvidence
} from '../services/growth-service.js'
import { growthEventSchema } from '../services/growth-analytics.js'
import { expireStaleOrders, serializeUserOrder } from '../services/order-service.js'
import { assertSomaAvailable } from '../services/feature-gate.js'
import { writeAudit } from '../db/audit.js'

const inviteSchema = z.object({ code: z.string().min(4).max(64) })
const campaignClaimSchema = z.object({ orderId: z.string().uuid().optional() })
const campaignSubmissionSchema = z
  .object({
    evidenceText: z.string().trim().min(5).max(2000),
    proofUrl: httpUrlStringSchema.optional(),
    screenshotDataUrl: z.string().trim().max(4_300_000).optional()
  })
  .strict()
const emptySchema = z.object({})
const profileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(40).nullable()
  })
  .strict()
const deleteAccountSchema = z.object({
  confirmation: z.literal(SOMA_ACCOUNT_DELETION_CONFIRMATION),
  code: z.string().regex(/^\d{6}$/u)
}).strict()
const deviceParamsSchema = z.object({ id: z.string().uuid() })
const orderParamsSchema = z.object({ id: z.string().uuid() })
const refundParamsSchema = z.object({ id: z.string().uuid() })
const refundRequestSchema = z
  .object({ reason: z.string().trim().min(5).max(500) })
  .strict()
  const invoiceRequestSchema = z
    .object({
      invoiceType: z.enum(['personal', 'company']),
      title: z.string().trim().min(1).max(200),
      taxId: z.string().trim().min(1).max(64).optional(),
      email: z.string().trim().email().max(320),
      note: z.string().trim().max(500).optional()
    })
    .strict()
const phonePurposeSchema = z
  .object({
    phone: z.string().min(5).max(32),
    purpose: z.enum(['old_phone', 'new_phone'])
  })
  .strict()
const phoneChangeSchema = z
  .object({
    currentPhoneCode: z.string().regex(/^\d{6}$/u),
    newPhone: z.string().min(5).max(32),
    newPhoneCode: z.string().regex(/^\d{6}$/u),
    deviceKey: z.string().min(8).max(160).optional()
  })
  .strict()
const casePackageParamsSchema = z.object({
  caseId: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9][a-z0-9-]+$/u)
})
const casePackageQuerySchema = z.object({
  version: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u
    )
})

export async function registerUserRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { config, pool, services } = dependencies
  const userAuth = createUserAuthHook(services.authService)

  app.get('/v1/me', { preHandler: userAuth }, async (request) => {
    const userId = request.auth!.userId
    await services.creditService.expireTrialCredit(userId)
    const profile = await getUserProfile(pool, userId)
    const balance = await getCreditBalance(pool, userId)
    return {
      user: {
        id: profile.id,
        phone: profile.phone,
        status: profile.status,
        displayName: profile.display_name,
        phoneVerifiedAt: profile.phone_verified_at,
        createdAt: profile.created_at
      },
      // Public payloads stay non-negative: the shipped desktop client validates
      // these fields as `nonnegative()` and would fail to parse a debt balance.
      // The negative truth remains in the ledger and the admin views.
      credit: {
        balance: toSafeNumber(publicBalance(balance), 'balance'),
        unit: 'SOMA_POINTS'
      }
    }
  })

  app.patch('/v1/me/profile', { preHandler: userAuth }, async (request) => {
    const input = parseInput(profileUpdateSchema, request.body ?? {})
    const userId = request.auth!.userId
    const profile = await withTransaction(pool, async (client) => {
      const before = await getUserProfile(client, userId)
      await client.query('UPDATE users SET display_name = $2 WHERE id = $1', [
        userId,
        input.displayName
      ])
      const after = await getUserProfile(client, userId)
      await writeAudit(client, {
        actorType: 'user',
        actorId: userId,
        action: 'user.profile.update',
        resourceType: 'user',
        resourceId: userId,
        before: { displayName: before.display_name },
        after: { displayName: after.display_name },
        ip: requestIp(request),
        userAgent: requestUserAgent(request)
      })
      return after
    })
    await services.creditService.expireTrialCredit(userId)
    const balance = await getCreditBalance(pool, userId)
    return {
      user: {
        id: profile.id,
        phone: profile.phone,
        status: profile.status,
        displayName: profile.display_name,
        phoneVerifiedAt: profile.phone_verified_at,
        createdAt: profile.created_at,
        balance: toSafeNumber(publicBalance(balance), 'balance'),
        balanceUnit: 'SOMA_POINTS'
      }
    }
  })

  app.get('/v1/me/export', { preHandler: userAuth }, async (request, reply) => {
    const userId = request.auth!.userId
    const exportData = await withTransaction(pool, (client) =>
      exportSomaAccountData(client, userId)
    )
    const fileName = `soma-account-${userId}-${new Date().toISOString().slice(0, 10)}.json`
    return reply
      .header('Cache-Control', 'no-store')
      .header('Content-Disposition', `attachment; filename="${fileName}"`)
      .send(exportData)
  })

  app.get('/v1/me/devices', { preHandler: userAuth }, async (request) => {
    const items = await listSomaAccountDevices(pool, request.auth!.userId)
    return { items }
  })

  app.post<{ Params: { id: string } }>(
    '/v1/me/devices/:id/revoke',
    { preHandler: userAuth },
    async (request, reply) => {
      const params = parseInput(deviceParamsSchema, request.params)
      const key = getIdempotencyKey(request, true)!
      const userId = request.auth!.userId
      const response = await executeIdempotent(
        pool,
        {
          scope: `${request.method} ${requestPath(request)}`,
          actorType: 'user',
          actorId: userId,
          key,
          requestHash: deterministicRequestHash({ userId, deviceId: params.id })
        },
        async (client) => {
          const revocation = await revokeSomaAccountDevice(client, userId, params.id)
          await writeAudit(client, {
            actorType: 'user',
            actorId: userId,
            action: 'account.device_revoke',
            resourceType: 'device',
            resourceId: params.id,
            metadata: {
              revokedSessions: revocation.revokedSessions,
              alreadyRevoked: revocation.alreadyRevoked
            },
            ip: requestIp(request),
            userAgent: requestUserAgent(request),
            requestId: request.id
          })
          return {
            statusCode: 200,
            body: { revocation },
            resourceId: params.id
          }
        }
      )
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.post('/v1/me/sessions/revoke-others', { preHandler: userAuth }, async (request, reply) => {
    const key = getIdempotencyKey(request, true)!
    const userId = request.auth!.userId
    const currentSessionId = request.auth!.sessionId
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: userId,
        key,
        requestHash: deterministicRequestHash({ userId, currentSessionId })
      },
      async (client) => {
        const revocation = await revokeOtherSomaSessions(client, userId, currentSessionId)
        await writeAudit(client, {
          actorType: 'user',
          actorId: userId,
          action: 'account.other_sessions_revoke',
          resourceType: 'user',
          resourceId: userId,
          metadata: { revokedSessions: revocation.revokedSessions },
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          requestId: request.id
        })
        return {
          statusCode: 200,
          body: revocation,
          resourceId: currentSessionId
        }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.post('/v1/me/phone/code', { preHandler: userAuth }, async (request, reply) => {
    const input = parseInput(phonePurposeSchema, request.body)
    const userId = request.auth!.userId
    if (input.purpose === 'old_phone') {
      const profile = await getUserProfile(pool, userId)
      if (normalizePhone(profile.phone as string) !== normalizePhone(input.phone)) {
        throw new AppError(400, 'phone_mismatch', 'The current phone number does not match.')
      }
    }
    const result = await services.authService.requestPurposeCode(
      input.phone,
      input.purpose,
      requestIp(request)
    )
    return reply.code(202).send({
      accepted: true,
      expiresInSeconds: result.expiresInSeconds,
      resendInSeconds: result.resendInSeconds
    })
  })

  app.post('/v1/me/phone/change', { preHandler: userAuth }, async (request, reply) => {
    const input = parseInput(phoneChangeSchema, request.body)
    const userId = request.auth!.userId
    const result = await services.authService.changePhone({
      userId,
      currentPhoneCode: input.currentPhoneCode,
      newPhone: input.newPhone,
      newPhoneCode: input.newPhoneCode,
      metadata: {
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        deviceKey: input.deviceKey ?? null
      }
    })
    if (input.deviceKey) {
      await services.authService.registerDevice(userId, {
        deviceKey: input.deviceKey,
        platform: 'unknown'
      })
    }
    await writeAudit(pool, {
      actorType: 'user',
      actorId: userId,
      action: 'account.phone_change',
      resourceType: 'user',
      resourceId: userId,
      metadata: { phone: maskPhone(result.phone) },
      ip: requestIp(request),
      userAgent: requestUserAgent(request),
      requestId: request.id
    })
    reply.setCookie(USER_COOKIE_NAME, result.session.token, userCookieOptions(config))
    return reply.send({
      token: result.session.token,
      expiresAt: result.session.expiresAt,
      phone: result.phone
    })
  })

  app.get('/v1/me/recovery-code', { preHandler: userAuth }, async (request) => {
    return services.authService.getRecoveryCodeStatus(request.auth!.userId)
  })

  app.post(
    '/v1/me/recovery-code',
    { preHandler: userAuth, config: { rateLimit: { max: 3, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const userId = request.auth!.userId
      const issued = await services.authService.issueRecoveryCode(userId)
      await writeAudit(pool, {
        actorType: 'user',
        actorId: userId,
        action: 'account.recovery_code_issue',
        resourceType: 'user',
        resourceId: userId,
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        requestId: request.id
      })
      return reply.code(201).send({ code: issued.code, createdAt: issued.createdAt })
    }
  )

  app.post(
    '/v1/me/delete/code',
    { preHandler: userAuth, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const userId = request.auth!.userId
      const issued = await services.authService.requestAccountDeletionCode(
        userId,
        requestIp(request)
      )
      await writeAudit(pool, {
        actorType: 'user',
        actorId: userId,
        action: 'account.deletion_code_issue',
        resourceType: 'user',
        resourceId: userId,
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        requestId: request.id
      })
      return reply.code(202).send({
        accepted: true,
        maskedPhone: maskPhone(issued.phone),
        expiresInSeconds: issued.expiresInSeconds,
        resendInSeconds: issued.resendInSeconds
      })
    }
  )

  app.get('/v1/me/delete', { preHandler: userAuth }, async (request) => {
    await finalizeDueSomaAccountDeletions(pool)
    return { deletion: await getSomaAccountDeletion(pool, request.auth!.userId) }
  })

  app.post('/v1/me/delete', { preHandler: userAuth }, async (request, reply) => {
    const input = parseInput(deleteAccountSchema, request.body)
    const key = getIdempotencyKey(request, true)!
    const userId = request.auth!.userId
    await finalizeDueSomaAccountDeletions(pool)
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: userId,
        key,
        requestHash: deterministicRequestHash({ userId })
      },
      async (client) => {
        const { phone } = await services.authService.assertAccountDeletionCode(
          client,
          userId,
          input.code
        )
        await services.orderService.closeOutstandingOrdersForUser(userId)
        const deletion = await requestSomaAccountDeletion(client, {
          userId,
          phoneHash: hashPhone(config.otpPepper, phone),
          requestedIp: requestIp(request),
          requestedUserAgent: requestUserAgent(request),
          keepSessionId: request.auth!.sessionId
        })
        await writeAudit(client, {
          actorType: 'user',
          actorId: userId,
          action: 'account.delete_request',
          resourceType: 'user',
          resourceId: userId,
          after: { status: 'deletion_pending', finalizeAt: deletion.finalizeAt },
          metadata: {
            requestId: deletion.requestId,
            forfeitedPoints: deletion.forfeitedPoints
          },
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          requestId: request.id
        })
        return { statusCode: 202, body: { deletion }, resourceId: deletion.requestId }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.post('/v1/me/delete/cancel', { preHandler: userAuth }, async (request, reply) => {
    const userId = request.auth!.userId
    await finalizeDueSomaAccountDeletions(pool)
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: userId,
        key: getIdempotencyKey(request, true)!,
        requestHash: deterministicRequestHash({ userId })
      },
      async (client) => {
        const deletion = await cancelSomaAccountDeletion(client, userId)
        await writeAudit(client, {
          actorType: 'user',
          actorId: userId,
          action: 'account.delete_cancel',
          resourceType: 'user',
          resourceId: userId,
          after: { status: 'active' },
          metadata: { requestId: deletion.requestId },
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          requestId: request.id
        })
        return { statusCode: 200, body: { deletion }, resourceId: deletion.requestId }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.get('/v1/me/balance', { preHandler: userAuth }, async (request) => {
    const userId = request.auth!.userId
    await services.creditService.expireTrialCredit(userId)
    const commerce = await getCommerceSettings(pool)
    const balance = await getCreditBalance(pool, userId)
    const reservedPoints = await getReservedPoints(pool, userId)
    const trial = await pool.query<{
      points_granted: string
      points_remaining: string
      expires_at: Date
      eligible_model_keys: string[]
      expired_at: Date | null
    }>(
      `SELECT points_granted, points_remaining, expires_at, eligible_model_keys, expired_at
       FROM trial_grants WHERE user_id = $1`,
      [userId]
    )
    const trialRow = trial.rows[0]
    return {
      balance: toSafeNumber(publicBalance(balance), 'balance'),
      // Legacy in-flight calls may still hold points; new calls hold nothing.
      reservedPoints: toSafeNumber(reservedPoints, 'reservedPoints'),
      availableBalance: toSafeNumber(
        publicBalance(balance > reservedPoints ? balance - reservedPoints : 0n),
        'availableBalance'
      ),
      unit: 'SOMA_POINTS',
      pointsPerYuan: commerce.pointsPerYuan,
      currency: commerce.currency,
      trial: trialRow
        ? {
            pointsGranted: toSafeNumber(trialRow.points_granted, 'trialPointsGranted'),
            pointsRemaining: toSafeNumber(trialRow.points_remaining, 'trialPointsRemaining'),
            expiresAt: trialRow.expires_at,
            eligibleModelKeys: trialRow.eligible_model_keys,
            active:
              trialRow.expired_at === null &&
              trialRow.expires_at.getTime() > Date.now() &&
              BigInt(trialRow.points_remaining) > 0n
          }
        : null
    }
  })

  app.get('/v1/me/ledger', { preHandler: userAuth }, async (request) => {
    const pagination = parsePagination(request.query)
    const userId = request.auth!.userId
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM credit_ledger WHERE user_id = $1',
        [userId]
      ),
      pool.query(
        `SELECT * FROM credit_ledger WHERE user_id = $1
         ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
        [userId, pagination.limit, pagination.offset]
      )
    ])
    return {
      items: rows.rows.map(serializedUserLedgerRow),
      total: Number(countResult.rows[0]?.count ?? '0'),
      ...pagination
    }
  })

  app.get('/v1/me/orders', { preHandler: userAuth }, async (request) => {
    const pagination = parsePagination(request.query)
    const userId = request.auth!.userId
    await expireStaleOrders(pool, { userId })
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM orders WHERE user_id = $1',
        [userId]
      ),
      pool.query(
        `SELECT * FROM orders WHERE user_id = $1
         ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [userId, pagination.limit, pagination.offset]
      )
    ])
    return {
      items: rows.rows.map((row) => serializeUserOrder(row as never)),
      total: Number(countResult.rows[0]?.count ?? '0'),
      ...pagination
    }
  })

  app.get('/v1/me/refunds', { preHandler: userAuth }, async (request) => {
    return { items: await listUserRefundRequests(pool, request.auth!.userId) }
  })

  app.get('/v1/me/orders/:id/refund', { preHandler: userAuth }, async (request) => {
    const params = parseInput(orderParamsSchema, request.params)
    return {
      eligibility: await getRefundEligibility(pool, request.auth!.userId, params.id)
    }
  })

  app.post('/v1/me/orders/:id/refund', { preHandler: userAuth }, async (request, reply) => {
    const params = parseInput(orderParamsSchema, request.params)
    const input = parseInput(refundRequestSchema, request.body)
    const userId = request.auth!.userId
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: userId,
        key: getIdempotencyKey(request, true)!,
        requestHash: deterministicRequestHash({ userId, orderId: params.id, reason: input.reason })
      },
      async (client) => {
        const refund = await requestRefund(client, {
          userId,
          orderId: params.id,
          reason: input.reason
        })
        await writeAudit(client, {
          actorType: 'user',
          actorId: userId,
          action: 'refund.request',
          resourceType: 'order',
          resourceId: params.id,
          metadata: {
            refundId: refund.id,
            requestedAmountCents: refund.requestedAmountCents
          },
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          requestId: request.id
        })
        return { statusCode: 201, body: { refund }, resourceId: refund.id }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.post('/v1/me/refunds/:id/cancel', { preHandler: userAuth }, async (request, reply) => {
    const params = parseInput(refundParamsSchema, request.params)
    const userId = request.auth!.userId
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: userId,
        key: getIdempotencyKey(request, true)!,
        requestHash: deterministicRequestHash({ userId, refundId: params.id })
      },
      async (client) => {
        const refund = await cancelRefundRequest(client, {
          userId,
          refundId: params.id
        })
        await writeAudit(client, {
          actorType: 'user',
          actorId: userId,
          action: 'refund.cancel',
          resourceType: 'order',
          resourceId: refund.orderId,
          metadata: { refundId: refund.id },
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          requestId: request.id
        })
        return { statusCode: 200, body: { refund }, resourceId: refund.id }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.get('/v1/me/invoices', { preHandler: userAuth }, async (request) => {
    return { items: await listUserInvoiceRequests(pool, request.auth!.userId) }
  })

  app.get('/v1/me/orders/:id/invoice', { preHandler: userAuth }, async (request) => {
    const params = parseInput(orderParamsSchema, request.params)
    return {
      eligibility: await getInvoiceEligibility(pool, request.auth!.userId, params.id)
    }
  })

  app.post('/v1/me/orders/:id/invoice', { preHandler: userAuth }, async (request, reply) => {
    const params = parseInput(orderParamsSchema, request.params)
    const input = parseInput(invoiceRequestSchema, request.body)
    const userId = request.auth!.userId
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: userId,
        key: getIdempotencyKey(request, true)!,
        requestHash: deterministicRequestHash({ userId, orderId: params.id, ...input })
      },
      async (client) => {
        const invoice = await requestInvoice(client, {
          userId,
          orderId: params.id,
          invoiceType: input.invoiceType,
          title: input.title,
          taxId: input.taxId ?? null,
          email: input.email,
          note: input.note ?? null
        })
        await writeAudit(client, {
          actorType: 'user',
          actorId: userId,
          action: 'invoice.request',
          resourceType: 'order',
          resourceId: params.id,
          metadata: { invoiceId: invoice.id, amountCents: invoice.amountCents },
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          requestId: request.id
        })
        return { statusCode: 201, body: { invoice }, resourceId: invoice.id }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.post('/v1/me/invoices/:id/cancel', { preHandler: userAuth }, async (request, reply) => {
    const params = parseInput(refundParamsSchema, request.params)
    const userId = request.auth!.userId
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: userId,
        key: getIdempotencyKey(request, true)!,
        requestHash: deterministicRequestHash({ userId, invoiceId: params.id })
      },
      async (client) => {
        const invoice = await cancelInvoiceRequest(client, {
          userId,
          invoiceId: params.id
        })
        await writeAudit(client, {
          actorType: 'user',
          actorId: userId,
          action: 'invoice.cancel',
          resourceType: 'order',
          resourceId: invoice.orderId,
          metadata: { invoiceId: invoice.id },
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          requestId: request.id
        })
        return { statusCode: 200, body: { invoice }, resourceId: invoice.id }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.get('/v1/me/cases', { preHandler: userAuth }, async (request) => {
    await assertSomaAvailable(pool, 'caseStore')
    const result = await pool.query(
      `SELECT e.*, p.sku, p.case_id, p.slug, p.title, p.listing_status,
              p.is_active, p.archived_at, p.updated_at
       FROM case_entitlements e
       JOIN case_products p ON p.id = e.case_product_id
       WHERE e.user_id = $1 AND e.revoked_at IS NULL
       ORDER BY e.granted_at DESC`,
      [request.auth!.userId]
    )
    return { items: result.rows.map(serializedEntitlement) }
  })

  app.get<{ Params: { caseId: string }; Querystring: { version: string } }>(
    '/v1/me/cases/:caseId/package',
    { preHandler: userAuth },
    async (request, reply) => {
      await assertSomaAvailable(pool, 'caseStore')
      const params = parseInput(casePackageParamsSchema, request.params)
      const query = parseInput(casePackageQuerySchema, request.query)
      const result = await pool.query(
        `SELECT p.*
         FROM case_products p
         JOIN case_entitlements e ON e.case_product_id = p.id
         WHERE p.case_id = $1
           AND p.version = $2
           AND p.is_active = true
           AND p.listing_status = 'published'
           AND e.user_id = $3
           AND e.revoked_at IS NULL
         LIMIT 1`,
        [params.caseId, query.version, request.auth!.userId]
      )
      const product = result.rows[0]
      if (!product) {
        throw new AppError(
          404,
          'case_package_unavailable',
          'No live entitlement grants access to this case package version.'
        )
      }
      reply.header('Cache-Control', 'private, no-store')
      return { case: serializedCaseProduct(product) }
    }
  )

  app.post<{ Params: { caseId: string }; Querystring: { version: string } }>(
    '/v1/me/cases/:caseId/package-capability',
    { preHandler: userAuth },
    async (request, reply) => {
      await assertSomaAvailable(pool, 'caseStore')
      const params = parseInput(casePackageParamsSchema, request.params)
      const query = parseInput(casePackageQuerySchema, request.query)
      parseInput(emptySchema, request.body ?? {})
      const capability = await withTransaction(pool, (client) =>
        issueCasePackageDownloadCapability(client, {
          userId: request.auth!.userId,
          sessionId: request.auth!.sessionId,
          caseId: params.caseId,
          version: query.version,
          audit: {
            ip: requestIp(request),
            userAgent: requestUserAgent(request),
            requestId: request.id
          }
        })
      )
      reply.header('Cache-Control', 'private, no-store')
      return capability
    }
  )

  app.get('/v1/me/usage', { preHandler: userAuth }, async (request) => {
    const pagination = parsePagination(request.query)
    const result = await pool.query(
      `SELECT id, model_key, input_tokens, cached_input_tokens, output_tokens,
              charged_points, trial_points_charged, price_snapshot, provider_request_id,
              reservation_id, project_id, session_id, case_id, call_id, framework_id, created_at
       FROM usage_records WHERE user_id = $1
       ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [request.auth!.userId, pagination.limit, pagination.offset]
    )
    return {
      items: result.rows.map((row) => ({
        id: row.id,
        modelKey: row.model_key,
        inputTokens: toSafeNumber(row.input_tokens, 'inputTokens'),
        cachedInputTokens: toSafeNumber(row.cached_input_tokens, 'cachedInputTokens'),
        outputTokens: toSafeNumber(row.output_tokens, 'outputTokens'),
        chargedPoints: toSafeNumber(row.charged_points, 'chargedPoints'),
        trialPointsCharged: toSafeNumber(row.trial_points_charged, 'trialPointsCharged'),
        priceSnapshot: row.price_snapshot,
        providerRequestId: row.provider_request_id,
        reservationId: row.reservation_id,
        projectId: row.project_id,
        sessionId: row.session_id,
        caseId: row.case_id,
        callId: row.call_id,
        frameworkId: row.framework_id,
        createdAt: row.created_at
      })),
      ...pagination
    }
  })

  app.post<{ Params: { id: string } }>(
    '/v1/cases/:id/claim-free',
    { preHandler: userAuth },
    async (request, reply) => {
      await assertSomaAvailable(pool, 'caseStore')
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      parseInput(emptySchema, request.body ?? {})
      const result = await withTransaction(pool, (client) =>
        claimFreeCase(client, request.auth!.userId, params.id, services.casePackageStorage)
      )
      return reply.code(result.alreadyClaimed ? 200 : 201).send({
        entitlementId: result.entitlementId,
        alreadyClaimed: result.alreadyClaimed,
        case: { id: result.product.id, title: result.product.title, slug: result.product.slug }
      })
    }
  )

  app.post('/v1/invites/redeem', { preHandler: userAuth }, async (request, reply) => {
    await assertSomaAvailable(pool, 'invitations')
    const input = parseInput(inviteSchema, request.body)
    const key = getIdempotencyKey(request, true)!
    const response = await executeIdempotent(
      pool,
      {
        scope: `${request.method} ${requestPath(request)}`,
        actorType: 'user',
        actorId: request.auth!.userId,
        key,
        requestHash: deterministicRequestHash(input)
      },
      async (client) => {
        const result = await redeemInviteCode(client, {
          userId: request.auth!.userId,
          sessionId: request.auth!.sessionId,
          code: input.code,
          pepper: config.otpPepper
        })
        return {
          statusCode: 201,
          body: { ...result, replayed: false },
          resourceId: result.redemptionId
        }
      }
    )
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.post(
    '/v1/growth/events',
    { preHandler: userAuth, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = parseInput(growthEventSchema, request.body ?? {})
      await pool.query(
        `INSERT INTO growth_events (user_id, event_name, channel, metadata)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [request.auth!.userId, input.eventName, input.channel, JSON.stringify(input.metadata)]
      )
      return reply.code(202).send({ recorded: true })
    }
  )

  app.post('/v1/me/invite-code', { preHandler: userAuth }, async (request) => {
    await assertSomaAvailable(pool, 'invitations')
    parseInput(emptySchema, request.body ?? {})
    const invite = await withTransaction(pool, (client) =>
      getOrCreateUserInviteCode(client, request.auth!.userId)
    )
    return { invite }
  })

  app.post<{ Params: { id: string } }>(
    '/v1/campaigns/:id/claim',
    { preHandler: userAuth },
    async (request, reply) => {
      await assertSomaAvailable(pool, 'campaigns')
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const input = parseInput(campaignClaimSchema, request.body ?? {})
      const key = getIdempotencyKey(request, true)!
      const response = await executeIdempotent(
        pool,
        {
          scope: `${request.method} ${requestPath(request)}`,
          actorType: 'user',
          actorId: request.auth!.userId,
          key,
          requestHash: deterministicRequestHash({ campaignId: params.id, ...input })
        },
        async (client) => {
          const result = await claimCampaignReward(client, {
            userId: request.auth!.userId,
            campaignId: params.id,
            orderId: input.orderId ?? null
          })
          return {
            statusCode: 201,
            body: { ...result, replayed: false },
            resourceId: result.campaignRewardId
          }
        }
      )
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.get('/v1/me/campaign-submissions', { preHandler: userAuth }, async (request) => {
    const pagination = parsePagination(request.query)
    const userId = request.auth!.userId
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM campaign_submissions WHERE user_id = $1',
        [userId]
      ),
      pool.query(
        `SELECT submission.*, campaign.code AS campaign_code, campaign.name AS campaign_name,
                asset.sha256 AS screenshot_sha256, reward.id AS reward_id,
                reward.points_granted AS reward_points,
                reward.case_product_id AS reward_case_product_id
         FROM campaign_submissions submission
         JOIN campaigns campaign ON campaign.id = submission.campaign_id
         LEFT JOIN campaign_submission_assets asset ON asset.submission_id = submission.id
         LEFT JOIN campaign_rewards reward ON reward.submission_id = submission.id
         WHERE submission.user_id = $1
         ORDER BY submission.created_at DESC
         LIMIT $2 OFFSET $3`,
        [userId, pagination.limit, pagination.offset]
      )
    ])
    return {
      items: rows.rows.map((row) => serializeSubmission(row as never)),
      total: Number(countResult.rows[0]?.count ?? '0'),
      ...pagination
    }
  })

  app.post<{ Params: { id: string } }>(
    '/v1/campaigns/:id/submissions',
    { preHandler: userAuth, bodyLimit: 5 * 1024 * 1024 },
    async (request, reply) => {
      await assertSomaAvailable(pool, 'campaigns')
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const input = parseInput(campaignSubmissionSchema, request.body ?? {})
      const screenshot = parseScreenshotDataUrl(input.screenshotDataUrl)
      const key = getIdempotencyKey(request, true)!
      const response = await executeIdempotent(
        pool,
        {
          scope: `${request.method} ${requestPath(request)}`,
          actorType: 'user',
          actorId: request.auth!.userId,
          key,
          requestHash: deterministicRequestHash({
            campaignId: params.id,
            evidenceText: input.evidenceText,
            proofUrl: input.proofUrl ?? null,
            screenshotSha256: screenshot?.sha256 ?? null
          })
        },
        async (client) => {
          const result = await submitCampaignEvidence(client, {
            userId: request.auth!.userId,
            sessionId: request.auth!.sessionId,
            campaignId: params.id,
            evidenceText: input.evidenceText,
            proofUrl: input.proofUrl ?? null,
            screenshot,
            ipHash: submissionIpHash(requestIp(request))
          })
          return {
            statusCode: 201,
            body: { submission: result, replayed: false },
            resourceId: result.id
          }
        }
      )
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.get<{ Params: { id: string } }>(
    '/v1/orders/:id',
    { preHandler: userAuth },
    async (request) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const result = await pool.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [
        params.id,
        request.auth!.userId
      ])
      if (!result.rows[0]) throw new AppError(404, 'order_not_found', 'Order not found.')
      return { order: serializeUserOrder(result.rows[0] as never) }
    }
  )

  app.post<{ Params: { id: string } }>(
    '/v1/me/orders/:id/cancel',
    { preHandler: userAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const key = getIdempotencyKey(request, true)!
      const userId = request.auth!.userId
      const response = await executeIdempotent(
        pool,
        {
          scope: `${request.method} ${requestPath(request)}`,
          actorType: 'user',
          actorId: userId,
          key,
          requestHash: deterministicRequestHash({ userId, orderId: params.id })
        },
        async (client) => {
          const order = await services.orderService.cancelOrder(userId, params.id, client)
          await writeAudit(client, {
            actorType: 'user',
            actorId: userId,
            action: 'order.cancel',
            resourceType: 'order',
            resourceId: params.id,
            after: { status: order.status },
            ip: requestIp(request),
            userAgent: requestUserAgent(request),
            requestId: request.id
          })
          return { statusCode: 200, body: { order }, resourceId: params.id }
        }
      )
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )
}
