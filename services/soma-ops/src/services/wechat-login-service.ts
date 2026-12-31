import { randomUUID } from 'node:crypto'
import type pg from 'pg'

import type { AppConfig, WechatLoginConfig } from '../config.js'
import { withTransaction } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'
import { generateOpaqueToken, hashToken } from '../lib/hash.js'
import { SOMA_PRIVACY_VERSION, recordTermsAcceptance } from './terms-service.js'
import type { AuthService, LoginResult, SessionMetadata } from './auth-service.js'

type WechatLoginStatus = 'pending' | 'needs_phone' | 'ready' | 'consumed' | 'expired'

interface ChallengeRow {
  id: string
  status: WechatLoginStatus
  open_id: string | null
  union_id: string | null
  user_id: string | null
  terms_version: string | null
  privacy_version: string | null
  expires_at: Date
}

export interface StartedWechatLogin {
  challengeId: string
  authUrl: string
  expiresAt: string
}

export type WechatLoginPoll =
  | { status: 'pending' | 'needs_phone'; expiresAt: string }
  | { status: 'complete'; expiresAt: string; login: LoginResult }
  | { status: 'expired' }

type FetchLike = typeof fetch

interface WechatTokenResponse {
  access_token?: string
  expires_in?: number
  refresh_token?: string
  openid?: string
  scope?: string
  unionid?: string
  errcode?: number
  errmsg?: string
}

export class WechatLoginService {
  private readonly config: WechatLoginConfig

  constructor(
    private readonly pool: pg.Pool,
    appConfig: AppConfig,
    private readonly authService: AuthService,
    private readonly fetchImpl: FetchLike = globalThis.fetch
  ) {
    if (!appConfig.wechatLogin) {
      throw new AppError(
        503,
        'wechat_login_not_configured',
        'WeChat website login is not configured.'
      )
    }
    this.config = appConfig.wechatLogin
  }

  static configured(appConfig: AppConfig): boolean {
    return appConfig.wechatLogin !== null
  }

  async start(input: {
    termsVersion?: string
    privacyVersion?: string
  }): Promise<StartedWechatLogin> {
    const challengeId = randomUUID()
    const state = generateOpaqueToken()
    const expiresAt = new Date(Date.now() + this.config.challengeTtlSeconds * 1000)

    await this.pool.query(
      `INSERT INTO wechat_login_challenges (
         id, state_hash, app_id, terms_version, privacy_version, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        challengeId,
        hashToken(state),
        this.config.appId,
        input.termsVersion ?? null,
        input.privacyVersion ?? null,
        expiresAt
      ]
    )

    const url = new URL(this.config.authorizeUrl)
    url.searchParams.set('appid', this.config.appId)
    url.searchParams.set('redirect_uri', this.config.redirectUri)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', 'snsapi_login')
    url.searchParams.set('state', state)
    url.hash = 'wechat_redirect'

    return { challengeId, authUrl: url.toString(), expiresAt: expiresAt.toISOString() }
  }

  async callback(input: { code: string; state: string }): Promise<void> {
    const challenge = await this.pool.query<ChallengeRow>(
      `SELECT id, status, open_id, union_id, user_id, terms_version, privacy_version, expires_at
       FROM wechat_login_challenges
       WHERE state_hash = $1`,
      [hashToken(input.state)]
    )
    const row = challenge.rows[0]
    if (!row) throw new AppError(400, 'wechat_state_invalid', 'This login request is invalid.')

    if (row.status === 'consumed') {
      throw new AppError(409, 'wechat_challenge_consumed', 'This login request has been used.')
    }
    if (row.status === 'expired' || row.expires_at.getTime() <= Date.now()) {
      await this.markExpired(row.id)
      throw new AppError(400, 'wechat_challenge_expired', 'This login request has expired.')
    }
    if (row.status !== 'pending') {
      throw new AppError(409, 'wechat_challenge_already_authorized', 'This login request is ready.')
    }

    let token: WechatTokenResponse
    try {
      const url = new URL('/sns/oauth2/access_token', this.config.apiBaseUrl)
      url.searchParams.set('appid', this.config.appId)
      url.searchParams.set('secret', this.config.appSecret)
      url.searchParams.set('code', input.code)
      url.searchParams.set('grant_type', 'authorization_code')
      const response = await this.fetchImpl(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(10_000)
      })
      token = (await response.json()) as WechatTokenResponse
    } catch {
      throw new AppError(
        502,
        'wechat_token_exchange_failed',
        'WeChat did not complete the authorization exchange.'
      )
    }

    if (!token.openid || token.errcode) {
      throw new AppError(
        502,
        'wechat_authorization_rejected',
        token.errmsg || 'WeChat rejected the authorization request.'
      )
    }

    const identity = await this.pool.query<{ user_id: string }>(
      `SELECT user_id
       FROM user_wechat_identities
       WHERE app_id = $1 AND open_id = $2`,
      [this.config.appId, token.openid]
    )
    const userId = identity.rows[0]?.user_id ?? null

    await this.pool.query(
      `UPDATE wechat_login_challenges
       SET open_id = $2,
           union_id = $3,
           user_id = $4,
           status = $5,
           authorized_at = now(),
           updated_at = now()
       WHERE id = $1 AND status = 'pending'`,
      [row.id, token.openid, token.unionid ?? null, userId, userId ? 'ready' : 'needs_phone']
    )
  }

  async poll(challengeId: string, metadata: SessionMetadata): Promise<WechatLoginPoll> {
    const resolved = await withTransaction(this.pool, async (client) => {
      const result = await client.query<ChallengeRow>(
        `SELECT id, status, open_id, union_id, user_id, terms_version, privacy_version, expires_at
         FROM wechat_login_challenges
         WHERE id = $1
         FOR UPDATE`,
        [challengeId]
      )
      const row = result.rows[0]
      if (!row) throw new AppError(404, 'wechat_challenge_not_found', 'Login request not found.')
      if (row.status === 'consumed') {
        throw new AppError(409, 'wechat_challenge_consumed', 'This login request has been used.')
      }
      if (row.status === 'expired' || row.expires_at.getTime() <= Date.now()) {
        await client.query(
          `UPDATE wechat_login_challenges
           SET status = 'expired', updated_at = now()
           WHERE id = $1`,
          [row.id]
        )
        return { kind: 'expired' as const }
      }
      if (row.status === 'pending' || row.status === 'needs_phone') {
        return {
          kind: row.status,
          expiresAt: row.expires_at.toISOString()
        } as const
      }
      if (!row.user_id) {
        throw new AppError(409, 'wechat_identity_unlinked', 'WeChat identity is not linked.')
      }
      if (row.terms_version) {
        await recordTermsAcceptance(client, {
          userId: row.user_id,
          termsVersion: row.terms_version,
          privacyVersion: row.privacy_version ?? SOMA_PRIVACY_VERSION,
          ip: metadata.ip,
          userAgent: metadata.userAgent,
          source: 'wechat_login'
        })
      }
      await client.query(
        `UPDATE wechat_login_challenges
         SET status = 'consumed', consumed_at = now(), updated_at = now()
         WHERE id = $1`,
        [row.id]
      )
      return {
        kind: 'ready' as const,
        expiresAt: row.expires_at.toISOString(),
        userId: row.user_id,
        termsVersion: row.terms_version,
        privacyVersion: row.privacy_version
      }
    })

    if (resolved.kind === 'expired') return { status: 'expired' }
    if (resolved.kind === 'pending' || resolved.kind === 'needs_phone') {
      return { status: resolved.kind, expiresAt: resolved.expiresAt }
    }
    if (resolved.kind !== 'ready') {
      throw new Error('Unexpected WeChat login result.')
    }

    const login = await this.authService.issueSessionForVerifiedUser(resolved.userId, metadata)
    return { status: 'complete', expiresAt: resolved.expiresAt, login }
  }

  async requestBindingCode(
    challengeId: string,
    rawPhone: string,
    ip: string | null
  ): Promise<{ phone: string; expiresInSeconds: number; resendInSeconds: number }> {
    const challenge = await this.pool.query<ChallengeRow>(
      `SELECT id, status, open_id, union_id, user_id, terms_version, privacy_version, expires_at
       FROM wechat_login_challenges
       WHERE id = $1`,
      [challengeId]
    )
    const row = challenge.rows[0]
    if (!row || row.status !== 'needs_phone') {
      throw new AppError(409, 'wechat_phone_binding_unavailable', 'Phone binding is unavailable.')
    }
    if (row.expires_at.getTime() <= Date.now()) {
      await this.markExpired(row.id)
      throw new AppError(400, 'wechat_challenge_expired', 'This login request has expired.')
    }
    return this.authService.requestCode(rawPhone, ip)
  }

  async completeBinding(input: {
    challengeId: string
    phone: string
    code: string
    metadata: SessionMetadata
  }): Promise<LoginResult> {
    const login = await this.authService.verifyCode(input.phone, input.code, input.metadata)
    try {
      await withTransaction(this.pool, async (client) => {
        const challenge = await client.query<ChallengeRow>(
          `SELECT id, status, open_id, union_id, user_id, terms_version, privacy_version, expires_at
           FROM wechat_login_challenges
           WHERE id = $1
           FOR UPDATE`,
          [input.challengeId]
        )
        const row = challenge.rows[0]
        if (!row || row.status !== 'needs_phone' || !row.open_id) {
          throw new AppError(
            409,
            'wechat_phone_binding_unavailable',
            'Phone binding is unavailable.'
          )
        }
        if (row.expires_at.getTime() <= Date.now()) {
          throw new AppError(400, 'wechat_challenge_expired', 'This login request has expired.')
        }

        const linked = await client.query<{ user_id: string }>(
          `SELECT user_id
           FROM user_wechat_identities
           WHERE app_id = $1 AND open_id = $2`,
          [this.config.appId, row.open_id]
        )
        if (linked.rows[0] && linked.rows[0].user_id !== login.user.id) {
          throw new AppError(
            409,
            'wechat_identity_in_use',
            'This WeChat account is already linked to another Soma account.'
          )
        }

        const linkedIdentity = await client.query(
          `INSERT INTO user_wechat_identities (
             user_id, app_id, open_id, union_id
           ) VALUES ($1, $2, $3, $4)
           ON CONFLICT (app_id, open_id) DO UPDATE
             SET union_id = COALESCE(EXCLUDED.union_id, user_wechat_identities.union_id),
                 last_login_at = now()
           WHERE user_wechat_identities.user_id = EXCLUDED.user_id`,
          [login.user.id, this.config.appId, row.open_id, row.union_id]
        )
        if ((linkedIdentity.rowCount ?? 0) !== 1) {
          throw new AppError(
            409,
            'wechat_identity_in_use',
            'This WeChat account is already linked to another Soma account.'
          )
        }
        if (row.terms_version) {
          await recordTermsAcceptance(client, {
            userId: login.user.id,
            termsVersion: row.terms_version,
            privacyVersion: row.privacy_version ?? SOMA_PRIVACY_VERSION,
            ip: input.metadata.ip,
            userAgent: input.metadata.userAgent,
            source: 'wechat_login'
          })
        }
        await client.query(
          `UPDATE wechat_login_challenges
           SET user_id = $2, status = 'consumed', consumed_at = now(), updated_at = now()
           WHERE id = $1`,
          [row.id, login.user.id]
        )
      })
      return login
    } catch (error) {
      await this.pool.query(
        `UPDATE auth_sessions SET revoked_at = now()
         WHERE token_hash = $1 AND revoked_at IS NULL`,
        [hashToken(login.token)]
      )
      if (error instanceof Error && 'code' in error && error.code === '23505') {
        throw new AppError(
          409,
          'wechat_identity_in_use',
          'This WeChat account is already linked to another Soma account.'
        )
      }
      throw error
    }
  }

  private async markExpired(challengeId: string): Promise<void> {
    await this.pool.query(
      `UPDATE wechat_login_challenges
       SET status = 'expired', updated_at = now()
       WHERE id = $1 AND status <> 'consumed'`,
      [challengeId]
    )
  }
}
