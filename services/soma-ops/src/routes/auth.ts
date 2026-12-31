import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppConfig } from '../config.js'
import type { AppServices } from '../app.js'
import { createUserAuthHook } from '../auth-hooks.js'
import { clearUserCookieOptions, userCookieOptions, USER_COOKIE_NAME } from '../lib/cookies.js'
import { AppError, parseInput } from '../lib/errors.js'
import { requestIp, requestUserAgent } from '../lib/request.js'
import { getCreditBalance } from '../db/ledger.js'
import { getUserProfile } from '../services/auth-service.js'
import type { LoginResult } from '../services/auth-service.js'
import { toSafeNumber } from '../lib/money.js'
import { publicBalance } from '../lib/serialize.js'
import { assertPlatformAllowed } from '../services/feature-gate.js'
import { finalizeDueSomaAccountDeletions } from '../services/account-lifecycle.js'
import { SOMA_PRIVACY_VERSION, recordTermsAcceptance } from '../services/terms-service.js'

const phoneCodeSchema = z.object({ phone: z.string().min(5).max(32) })
const deviceSchema = z.object({
  deviceKey: z.string().min(8).max(160),
  platform: z.enum(['windows', 'macos', 'linux', 'unknown']).default('unknown'),
  appVersion: z.string().max(64).optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
})
const verifySchema = z.object({
  phone: z.string().min(5).max(32),
  code: z.string().regex(/^\d{6}$/),
  device: deviceSchema.optional(),
  termsVersion: z.string().trim().min(1).max(64).optional(),
  privacyVersion: z.string().trim().min(1).max(64).optional()
})
const recoveryCodeSchema = z.object({
  recoveryCode: z.string().min(8).max(64),
  phone: z.string().min(5).max(32)
})
const recoveryCompleteSchema = recoveryCodeSchema.extend({
  code: z.string().regex(/^\d{6}$/),
  device: deviceSchema.optional()
})
const wechatChallengeSchema = z
  .object({
    termsVersion: z.string().trim().min(1).max(64).optional(),
    privacyVersion: z.string().trim().min(1).max(64).optional()
  })
  .strict()
const wechatCallbackSchema = z.object({
  code: z.string().trim().min(1).max(512),
  state: z.string().trim().min(32).max(512)
})
const wechatPollSchema = z.object({ device: deviceSchema.optional() }).strict()
const wechatBindingCodeSchema = z.object({ phone: z.string().min(5).max(32) }).strict()
const wechatBindingSchema = z
  .object({
    phone: z.string().min(5).max(32),
    code: z.string().regex(/^\d{6}$/),
    device: deviceSchema.optional()
  })
  .strict()

function serializedProfile(row: Record<string, unknown>, balance: bigint): Record<string, unknown> {
  return {
    id: row.id,
    phone: row.phone,
    status: row.status,
    displayName: row.display_name,
    phoneVerifiedAt: row.phone_verified_at,
    createdAt: row.created_at,
    // The released desktop client validates balance as non-negative and its
    // account schema is strict. A signed debt must not make login unusable;
    // debt is exposed through /v1/me/balance instead.
    balance: toSafeNumber(publicBalance(balance), 'balance'),
    balanceUnit: 'SOMA_POINTS'
  }
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/gu,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[character]!
  )
}

async function serializedLogin(
  pool: pg.Pool,
  services: AppServices,
  login: LoginResult
): Promise<Record<string, unknown>> {
  const profile = await getUserProfile(pool, login.user.id)
  await services.creditService.expireTrialCredit(login.user.id)
  const balance = await getCreditBalance(pool, login.user.id)
  return {
    token: login.token,
    tokenType: 'Bearer',
    expiresAt: login.expiresAt,
    user: serializedProfile(profile, balance),
    isNewUser: login.isNewUser,
    trialPointsGranted: login.trialPointsGranted
  }
}

function wechatCallbackPage(ok: boolean, message: string): string {
  const title = ok ? 'Soma 登录成功' : 'Soma 登录未完成'
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <style>
      body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f5;color:#17211d;font:15px/1.6 system-ui,sans-serif}
      main{width:min(88vw,420px);padding:32px;border:1px solid #dde2df;border-radius:16px;background:#fff;text-align:center}
      h1{margin:0 0 8px;font-size:20px}p{margin:0;color:#65716b}
    </style>
  </head>
  <body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></main></body>
</html>`
}

async function currentProfile(
  request: FastifyRequest,
  pool: pg.Pool,
  services: AppServices
): Promise<Record<string, unknown>> {
  const userId = request.auth?.userId
  if (!userId) throw new Error('Authenticated user is missing from request context.')
  await services.creditService.expireTrialCredit(userId)
  const profile = await getUserProfile(pool, userId)
  const balance = await getCreditBalance(pool, userId)
  return serializedProfile(profile, balance)
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { config, pool, services } = dependencies
  const userAuth = createUserAuthHook(services.authService)

  app.post(
    '/v1/auth/wechat/challenge',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!services.wechatLoginService) {
        throw new AppError(
          503,
          'wechat_login_not_configured',
          'WeChat website login is not configured.'
        )
      }
      const input = parseInput(wechatChallengeSchema, request.body ?? {})
      return reply.code(201).send(await services.wechatLoginService.start(input))
    }
  )

  app.get('/v1/auth/wechat/callback', async (request, reply) => {
    const input = wechatCallbackSchema.parse(request.query)
    try {
      if (!services.wechatLoginService) {
        throw new AppError(
          503,
          'wechat_login_not_configured',
          'WeChat website login is not configured.'
        )
      }
      await services.wechatLoginService.callback(input)
      return reply
        .type('text/html; charset=utf-8')
        .send(wechatCallbackPage(true, '已完成微信授权，请返回 Soma 继续登录。'))
    } catch (error) {
      const message =
        error instanceof AppError ? error.message : '微信授权处理失败，请返回 Soma 重试。'
      return reply
        .code(error instanceof AppError ? error.statusCode : 500)
        .type('text/html; charset=utf-8')
        .send(wechatCallbackPage(false, message))
    }
  })

  app.post(
    '/v1/auth/wechat/challenge/:challengeId/poll',
    { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!services.wechatLoginService) {
        throw new AppError(
          503,
          'wechat_login_not_configured',
          'WeChat website login is not configured.'
        )
      }
      const params = z.object({ challengeId: z.string().uuid() }).parse(request.params)
      const input = parseInput(wechatPollSchema, request.body ?? {})
      const result = await services.wechatLoginService.poll(params.challengeId, {
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        deviceKey: input.device?.deviceKey ?? null
      })
      if (result.status !== 'complete') return reply.send(result)
      if (input.device) {
        await services.authService.registerDevice(result.login.user.id, input.device)
      }
      return reply.send({
        status: result.status,
        expiresAt: result.expiresAt,
        ...(await serializedLogin(pool, services, result.login))
      })
    }
  )

  app.post(
    '/v1/auth/wechat/challenge/:challengeId/phone/code',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!services.wechatLoginService) {
        throw new AppError(
          503,
          'wechat_login_not_configured',
          'WeChat website login is not configured.'
        )
      }
      const params = z.object({ challengeId: z.string().uuid() }).parse(request.params)
      const input = parseInput(wechatBindingCodeSchema, request.body)
      const result = await services.wechatLoginService.requestBindingCode(
        params.challengeId,
        input.phone,
        requestIp(request)
      )
      return reply.code(202).send({
        accepted: true,
        expiresInSeconds: result.expiresInSeconds,
        resendInSeconds: result.resendInSeconds
      })
    }
  )

  app.post(
    '/v1/auth/wechat/challenge/:challengeId/phone/verify',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!services.wechatLoginService) {
        throw new AppError(
          503,
          'wechat_login_not_configured',
          'WeChat website login is not configured.'
        )
      }
      const params = z.object({ challengeId: z.string().uuid() }).parse(request.params)
      const input = parseInput(wechatBindingSchema, request.body)
      const login = await services.wechatLoginService.completeBinding({
        challengeId: params.challengeId,
        phone: input.phone,
        code: input.code,
        metadata: {
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          deviceKey: input.device?.deviceKey ?? null
        }
      })
      if (input.device) {
        await services.authService.registerDevice(login.user.id, input.device)
      }
      reply.setCookie(
        USER_COOKIE_NAME,
        login.token,
        userCookieOptions(config)
      )
      return reply.send(await serializedLogin(pool, services, login))
    }
  )

  app.post(
    '/v1/auth/phone/code',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = parseInput(phoneCodeSchema, request.body)
      const result = await services.authService.requestCode(input.phone, requestIp(request))
      return reply.code(202).send({
        accepted: true,
        expiresInSeconds: result.expiresInSeconds,
        resendInSeconds: result.resendInSeconds
      })
    }
  )

  app.post(
    '/v1/auth/phone/verify',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = parseInput(verifySchema, request.body)
      await finalizeDueSomaAccountDeletions(pool)
      const login = await services.authService.verifyCode(input.phone, input.code, {
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        deviceKey: input.device?.deviceKey ?? null
      })
      if (input.device) {
        await services.authService.registerDevice(login.user.id, input.device)
      }
      if (input.termsVersion) {
        await recordTermsAcceptance(pool, {
          userId: login.user.id,
          termsVersion: input.termsVersion,
          privacyVersion: input.privacyVersion ?? SOMA_PRIVACY_VERSION,
          ip: requestIp(request),
          userAgent: requestUserAgent(request)
        })
      }
      const profile = await getUserProfile(pool, login.user.id)
      await services.creditService.expireTrialCredit(login.user.id)
      const balance = await getCreditBalance(pool, login.user.id)
      reply.setCookie(USER_COOKIE_NAME, login.token, userCookieOptions(config))
      return reply.send({
        token: login.token,
        tokenType: 'Bearer',
        expiresAt: login.expiresAt,
        user: serializedProfile(profile, balance),
        isNewUser: login.isNewUser,
        trialPointsGranted: login.trialPointsGranted
      })
    }
  )

  app.get('/v1/auth/session', { preHandler: userAuth }, async (request) => {
    return { user: await currentProfile(request, pool, services) }
  })

  app.post(
    '/v1/auth/recovery/code',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = parseInput(recoveryCodeSchema, request.body)
      const result = await services.authService.requestRecoveryCode(
        input.recoveryCode,
        input.phone,
        requestIp(request)
      )
      return reply.code(202).send(result)
    }
  )

  app.post(
    '/v1/auth/recovery/complete',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = parseInput(recoveryCompleteSchema, request.body)
      const login = await services.authService.recoverAccount({
        recoveryCode: input.recoveryCode,
        newPhone: input.phone,
        code: input.code,
        metadata: {
          ip: requestIp(request),
          userAgent: requestUserAgent(request),
          deviceKey: input.device?.deviceKey ?? null
        }
      })
      if (input.device) {
        await services.authService.registerDevice(login.user.id, input.device)
      }
      const profile = await getUserProfile(pool, login.user.id)
      await services.creditService.expireTrialCredit(login.user.id)
      const balance = await getCreditBalance(pool, login.user.id)
      reply.setCookie(USER_COOKIE_NAME, login.token, userCookieOptions(config))
      return reply.send({
        token: login.token,
        tokenType: 'Bearer',
        expiresAt: login.expiresAt,
        user: serializedProfile(profile, balance),
        isNewUser: false,
        trialPointsGranted: 0
      })
    }
  )

  app.post('/v1/auth/logout', { preHandler: userAuth }, async (request, reply) => {
    if (request.auth) await services.authService.revokeSession(request.auth.sessionId)
    reply.clearCookie(USER_COOKIE_NAME, clearUserCookieOptions(config))
    return reply.send({ loggedOut: true })
  })

  app.post('/v1/devices/register', { preHandler: userAuth }, async (request) => {
    const input = parseInput(deviceSchema, request.body)
    await assertPlatformAllowed(pool, input.platform)
    if (!request.auth) throw new Error('Authenticated user is missing from request context.')
    const device = await services.authService.registerDevice(request.auth.userId, input)
    return { deviceId: device.id }
  })
}
