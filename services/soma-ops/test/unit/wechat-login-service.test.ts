import { describe, expect, it, vi } from 'vitest'

import { createTestConfig } from '../support/test-app.js'
import { hashToken } from '../../src/lib/hash.js'
import { WechatLoginService } from '../../src/services/wechat-login-service.js'
import type { AuthService, LoginResult } from '../../src/services/auth-service.js'

const wechatLogin = {
  appId: 'wx1234567890abcdef',
  appSecret: 'open-platform-secret',
  redirectUri: 'https://soma.restful.test/v1/auth/wechat/callback',
  apiBaseUrl: 'https://api.weixin.qq.com',
  authorizeUrl: 'https://open.weixin.qq.com/connect/qrconnect',
  challengeTtlSeconds: 300
}

const login: LoginResult = {
  token: 'issued-token',
  expiresAt: new Date('2026-12-06T12:00:00.000Z'),
  user: {
    id: '4f7f478f-db72-4378-a5fa-a9d7df5265dd',
    phone: '13800138000',
    displayName: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z')
  },
  trialPointsGranted: 0,
  isNewUser: false
}

const createService = (pool: { query: ReturnType<typeof vi.fn> }, fetchImpl = vi.fn()) => {
  const authService = {
    requestCode: vi.fn(),
    verifyCode: vi.fn(),
    issueSessionForVerifiedUser: vi.fn().mockResolvedValue(login)
  } as unknown as AuthService
  const service = new WechatLoginService(
    pool as never,
    createTestConfig({ wechatLogin }),
    authService,
    fetchImpl as typeof fetch
  )
  return { authService, service }
}

describe('WechatLoginService', () => {
  it('creates a one-time challenge and returns an official QR authorization URL', async () => {
    const pool = {
      query: vi.fn().mockResolvedValue({ rowCount: 1, rows: [] })
    }
    const { service } = createService(pool)

    const result = await service.start({
      termsVersion: '2026-11-17',
      privacyVersion: '2026-11-17'
    })

    expect(result.challengeId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
    )
    const authUrl = new URL(result.authUrl)
    const state = authUrl.searchParams.get('state')
    expect(state).toBeTruthy()
    expect(authUrl.searchParams.get('appid')).toBe(wechatLogin.appId)
    expect(authUrl.searchParams.get('scope')).toBe('snsapi_login')
    expect(authUrl.searchParams.get('redirect_uri')).toBe(wechatLogin.redirectUri)

    const insertValues = pool.query.mock.calls[0]![1] as unknown[]
    expect(insertValues[1]).toBe(hashToken(state!))
    expect(insertValues[1]).not.toBe(state)
  })

  it('exchanges a callback once and marks an unlinked WeChat identity for phone binding', async () => {
    const pool = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: '7b47c139-050f-4cb0-8b79-64d94a248f6e',
              status: 'pending',
              open_id: null,
              union_id: null,
              user_id: null,
              terms_version: null,
              privacy_version: null,
              expires_at: new Date(Date.now() + 60_000)
            }
          ]
        })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rowCount: 1, rows: [] })
    }
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'wechat-access-token',
          openid: 'wechat-open-id',
          unionid: 'wechat-union-id'
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )
    const { service } = createService(pool, fetchImpl)

    await service.callback({
      code: 'one-time-code',
      state: 'x'.repeat(43)
    })

    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(pool.query.mock.calls[2]![1]).toEqual([
      '7b47c139-050f-4cb0-8b79-64d94a248f6e',
      'wechat-open-id',
      'wechat-union-id',
      null,
      'needs_phone'
    ])
  })

  it('issues the Soma session only when the desktop polls a ready challenge', async () => {
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rowCount: 0, rows: [] }
      }
      if (sql.includes('FROM wechat_login_challenges')) {
        return {
          rowCount: 1,
          rows: [
            {
              id: '7b47c139-050f-4cb0-8b79-64d94a248f6e',
              status: 'ready',
              open_id: 'wechat-open-id',
              union_id: 'wechat-union-id',
              user_id: login.user.id,
              terms_version: null,
              privacy_version: null,
              expires_at: new Date(Date.now() + 60_000)
            }
          ]
        }
      }
      return { rowCount: 1, rows: [] }
    })
    const pool = {
      query: vi.fn(),
      connect: vi.fn().mockResolvedValue({
        query: clientQuery,
        release: vi.fn()
      })
    }
    const { authService, service } = createService(pool)

    const result = await service.poll('7b47c139-050f-4cb0-8b79-64d94a248f6e', {
      ip: '127.0.0.1',
      userAgent: 'Soma test'
    })

    expect(result).toMatchObject({ status: 'complete', login })
    expect(authService.issueSessionForVerifiedUser).toHaveBeenCalledOnce()
    expect(clientQuery).toHaveBeenCalledWith(expect.stringContaining("SET status = 'consumed'"), [
      '7b47c139-050f-4cb0-8b79-64d94a248f6e'
    ])
  })
})
