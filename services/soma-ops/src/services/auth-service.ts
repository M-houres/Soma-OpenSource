import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { AppConfig } from '../config.js'
import { applyLedgerEntry, ensureCreditAccount } from '../db/ledger.js'
import { getFeatureFlags, getTrialSettings } from '../db/settings.js'
import { withTransaction, type DatabaseClient } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'
import {
  constantTimeEqualHex,
  formatRecoveryCode,
  generateOpaqueToken,
  generateOtp,
  generateRecoveryCode,
  hashOtp,
  hashPhone,
  hashRecoveryCode,
  hashToken
} from '../lib/hash.js'
import { normalizePhone } from '../lib/phone.js'
import { SmsDeliveryError, type SmsSender } from '../providers/sms.js'
import type { UserAuthContext } from '../types.js'

interface VerificationRow {
  id: string
  attempts: number
  max_attempts: number
  code_hash: string
  expires_at: Date
}

interface LoginUserRow {
  id: string
  phone: string
  status: 'active' | 'banned' | 'deleted'
  display_name: string | null
  created_at: Date
  created: boolean
}

export type OtpPurpose = 'login' | 'old_phone' | 'new_phone' | 'recovery' | 'delete_account'

export interface SessionMetadata {
  ip: string | null
  userAgent: string | null
  deviceKey?: string | null
}

export interface IssuedSession {
  token: string
  expiresAt: Date
}

export interface LoginResult {
  token: string
  expiresAt: Date
  user: {
    id: string
    phone: string
    displayName: string | null
    createdAt: Date
  }
  trialPointsGranted: number
  isNewUser: boolean
}

type VerifyOutcome =
  | { ok: true; result: LoginResult }
  | {
      ok: false
      reason:
        'invalid_code' | 'expired_code' | 'too_many_attempts' | 'account_banned' | 'account_deleted'
    }

export class AuthService {
  constructor(
    private readonly pool: pg.Pool,
    private readonly config: AppConfig,
    private readonly smsSender: SmsSender
  ) {}

  async requestCode(
    rawPhone: string,
    ip: string | null
  ): Promise<{ phone: string; expiresInSeconds: number; resendInSeconds: number }> {
    return this.issueCode(rawPhone, 'login', ip)
  }

  async requestPurposeCode(
    rawPhone: string,
    purpose: Exclude<OtpPurpose, 'login'>,
    ip: string | null
  ): Promise<{ phone: string; expiresInSeconds: number; resendInSeconds: number }> {
    return this.issueCode(rawPhone, purpose, ip)
  }

  async requestAccountDeletionCode(
    userId: string,
    ip: string | null
  ): Promise<{ phone: string; expiresInSeconds: number; resendInSeconds: number }> {
    const result = await this.pool.query<{ phone: string; status: string }>(
      'SELECT phone, status FROM users WHERE id = $1',
      [userId]
    )
    const user = result.rows[0]
    if (!user) throw new AppError(404, 'user_not_found', 'User not found.')
    if (user.status === 'deleted') {
      throw new AppError(409, 'account_deleted', 'This account has already been deleted.')
    }
    return this.issueCode(user.phone, 'delete_account', ip)
  }

  /**
   * Consumes a deletion-purpose SMS code inside the caller's transaction. The
   * code cannot be replayed for login, phone changes, or a second deletion.
   */
  async assertAccountDeletionCode(
    client: DatabaseClient,
    userId: string,
    code: string
  ): Promise<{ phone: string }> {
    const result = await client.query<{ phone: string; status: string }>(
      'SELECT phone, status FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    )
    const user = result.rows[0]
    if (!user) throw new AppError(404, 'user_not_found', 'User not found.')
    if (user.status === 'deleted') {
      throw new AppError(409, 'account_deleted', 'This account has already been deleted.')
    }
    const check = await this.checkCode(client, user.phone, code, 'delete_account')
    if (!check.ok) {
      if (check.reason === 'too_many_attempts') {
        throw new AppError(
          429,
          'otp_too_many_attempts',
          'Too many verification attempts. Request a new code later.'
        )
      }
      throw new AppError(
        400,
        `otp_${check.reason}`,
        check.reason === 'expired_code'
          ? 'The verification code has expired. Request a new one.'
          : 'The verification code is incorrect.'
      )
    }
    await this.consumeVerifications(client, [check.verificationId])
    return { phone: user.phone }
  }

  private async issueCode(
    rawPhone: string,
    purpose: OtpPurpose,
    ip: string | null
  ): Promise<{ phone: string; expiresInSeconds: number; resendInSeconds: number }> {
    if (!this.smsSender.isConfigured()) {
      throw new AppError(
        503,
        'sms_not_configured',
        'SMS delivery is not configured. Production codes are never exposed by the API.'
      )
    }

    const phone = normalizePhone(rawPhone)
    const verificationId = randomUUID()
    const code = generateOtp()
    const expiresAt = new Date(Date.now() + this.config.otpTtlSeconds * 1000)

    await withTransaction(this.pool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`otp:${phone}`])
      const recent = await client.query<{ created_at: Date }>(
        `SELECT created_at FROM phone_verifications
         WHERE phone = $1 AND created_at > now() - ($2::text || ' seconds')::interval
         ORDER BY created_at DESC LIMIT 1`,
        [phone, String(this.config.otpResendSeconds)]
      )
      if (recent.rowCount === 1) {
        throw new AppError(
          429,
          'otp_resend_too_soon',
          'Wait before requesting another verification code.'
        )
      }

      const counts = await client.query<{ phone_count: string; ip_count: string }>(
        `SELECT
           (SELECT count(*) FROM phone_verifications
            WHERE phone = $1 AND created_at > now() - interval '1 hour')::text AS phone_count,
           (SELECT count(*) FROM phone_verifications
            WHERE request_ip = $2 AND created_at > now() - interval '1 hour')::text AS ip_count`,
        [phone, ip]
      )
      if (Number(counts.rows[0]?.phone_count ?? 0) >= this.config.otpMaxRequestsPerPhonePerHour) {
        throw new AppError(
          429,
          'otp_phone_rate_limited',
          'Too many verification codes were requested for this phone number. Try again later.'
        )
      }
      if (Number(counts.rows[0]?.ip_count ?? 0) >= this.config.otpMaxRequestsPerIpPerHour) {
        throw new AppError(
          429,
          'otp_ip_rate_limited',
          'Too many verification codes were requested from this network. Try again later.'
        )
      }

      await client.query(
        `INSERT INTO phone_verifications (
           id, phone, purpose, code_hash, status, max_attempts, provider, request_ip, expires_at
         ) VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, $8)`,
        [
          verificationId,
          phone,
          purpose,
          hashOtp(this.config.otpPepper, verificationId, phone, code),
          this.config.otpMaxAttempts,
          this.smsSender.name,
          ip,
          expiresAt
        ]
      )
    })

    try {
      const sendResult = await this.smsSender.sendVerificationCode({
        phone,
        code,
        ttlSeconds: this.config.otpTtlSeconds
      })
      await this.pool.query(
        `UPDATE phone_verifications
         SET status = 'sent', sent_at = now(), provider_message_id = $2
         WHERE id = $1 AND status = 'pending'`,
        [verificationId, sendResult.providerMessageId ?? null]
      )
    } catch (error) {
      const failureCode =
        error instanceof SmsDeliveryError
          ? error.failureCode
          : error instanceof AppError
            ? error.code
            : 'unknown_error'
      await this.pool.query(
        `UPDATE phone_verifications
         SET status = 'failed', failure_code = $2, failure_at = now()
         WHERE id = $1 AND status = 'pending'`,
        [verificationId, failureCode]
      )
      throw error
    }

    return {
      phone,
      expiresInSeconds: this.config.otpTtlSeconds,
      resendInSeconds: this.config.otpResendSeconds
    }
  }

  async verifyCode(
    rawPhone: string,
    code: string,
    metadata: { ip: string | null; userAgent: string | null; deviceKey?: string | null }
  ): Promise<LoginResult> {
    const phone = normalizePhone(rawPhone)
    const outcome = await withTransaction(this.pool, async (client): Promise<VerifyOutcome> => {
      const verification = await client.query<VerificationRow>(
        `SELECT id, attempts, max_attempts, code_hash, expires_at
         FROM phone_verifications
         WHERE phone = $1 AND purpose = 'login' AND status = 'sent' AND consumed_at IS NULL
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [phone]
      )
      const row = verification.rows[0]
      if (!row) return { ok: false, reason: 'invalid_code' }
      if (row.expires_at.getTime() <= Date.now()) {
        await client.query('UPDATE phone_verifications SET consumed_at = now() WHERE id = $1', [
          row.id
        ])
        return { ok: false, reason: 'expired_code' }
      }
      if (row.attempts >= row.max_attempts) {
        return { ok: false, reason: 'too_many_attempts' }
      }

      const expectedHash = hashOtp(this.config.otpPepper, row.id, phone, code)
      if (!constantTimeEqualHex(expectedHash, row.code_hash)) {
        const nextAttempts = row.attempts + 1
        await client.query(
          `UPDATE phone_verifications
           SET attempts = $2,
               consumed_at = CASE WHEN $2 >= max_attempts THEN now() ELSE consumed_at END,
               status = CASE WHEN $2 >= max_attempts THEN 'consumed' ELSE status END
           WHERE id = $1`,
          [row.id, nextAttempts]
        )
        return {
          ok: false,
          reason: nextAttempts >= row.max_attempts ? 'too_many_attempts' : 'invalid_code'
        }
      }

      const userResult = await client.query<LoginUserRow>(
        `INSERT INTO users (phone, phone_verified_at, last_login_at)
         VALUES ($1, now(), now())
         ON CONFLICT (phone) DO UPDATE
           SET phone_verified_at = COALESCE(users.phone_verified_at, EXCLUDED.phone_verified_at)
         RETURNING id, phone, status, display_name, created_at, (xmax = 0) AS created`,
        [phone]
      )
      const user = userResult.rows[0]
      if (!user) throw new Error('User upsert failed.')
      if (user.status === 'deleted') return { ok: false, reason: 'account_deleted' }
      if (user.status === 'banned') return { ok: false, reason: 'account_banned' }

      // A blocked account must not look active in the login audit trail, and its code is not
      // consumed so a later appeal can use the same SMS within its TTL. Only a successful login
      // spends the code and advances last_login_at.
      await client.query(
        "UPDATE phone_verifications SET consumed_at = now(), status = 'consumed' WHERE id = $1",
        [row.id]
      )
      await client.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])

      await ensureCreditAccount(client, user.id)

      let trialPointsGranted = 0n
      if (user.created) {
        const trial = await getTrialSettings(client)
        const features = await getFeatureFlags(client)
        if (trial?.enabled && features?.trial === true && trial.points > 0) {
          // Deleting an account or changing its phone number frees the old number for a
          // new registration. Track the phone hash on the grant itself so the same
          // verified number can never mint a second trial, and keep deletion receipts as
          // a fallback for grants made before this identity check existed.
          const phoneHash = hashPhone(this.config.otpPepper, phone)
          const priorGrant = await client.query(
            `SELECT 1 FROM trial_grants WHERE phone_hash = $1
             UNION ALL
             SELECT 1 FROM account_deletions WHERE phone_hash = $1
             LIMIT 1`,
            [phoneHash]
          )
          if ((priorGrant.rowCount ?? 0) === 0) {
            const trialExpiresAt = new Date(Date.now() + trial.durationDays * 24 * 60 * 60 * 1000)
            // Insert the grant before touching the ledger. The phone-hash unique index is
            // the authoritative race guard; a concurrent signup that loses it must not
            // credit points first and then fail the whole login with a unique violation.
            const grant = await client.query(
              `INSERT INTO trial_grants (
                 user_id, points_granted, points_remaining, expires_at, eligible_model_keys,
                 phone_hash
               ) VALUES ($1, $2, $2, $3, $4::text[], $5)
               ON CONFLICT DO NOTHING
               RETURNING id`,
              [user.id, trial.points, trialExpiresAt, trial.eligibleModelKeys, phoneHash]
            )
            if ((grant.rowCount ?? 0) === 1) {
              await applyLedgerEntry(client, {
                userId: user.id,
                entryType: 'trial_grant',
                amount: BigInt(trial.points),
                referenceType: 'trial',
                referenceId: user.id,
                description: 'New-user trial credit',
                actorType: 'system',
                metadata: {
                  durationDays: trial.durationDays,
                  expiresAt: trialExpiresAt.toISOString(),
                  eligibleModelKeys: trial.eligibleModelKeys
                }
              })
              trialPointsGranted = BigInt(trial.points)
            }
          }
        }
      }

      const session = await this.startSession(client, user.id, metadata)

      return {
        ok: true,
        result: {
          token: session.token,
          expiresAt: session.expiresAt,
          user: {
            id: user.id,
            phone: user.phone,
            displayName: user.display_name,
            createdAt: user.created_at
          },
          trialPointsGranted: Number(trialPointsGranted),
          isNewUser: user.created
        }
      }
    })

    if (!outcome.ok) {
      if (outcome.reason === 'account_deleted') {
        throw new AppError(403, 'account_deleted', 'This account has been deleted.')
      }
      if (outcome.reason === 'account_banned') {
        throw new AppError(403, 'account_banned', 'This account has been banned.')
      }
      if (outcome.reason === 'too_many_attempts') {
        throw new AppError(429, 'otp_too_many_attempts', 'Too many verification attempts.')
      }
      throw new AppError(400, outcome.reason, 'The verification code is invalid or expired.')
    }
    return outcome.result
  }

  /**
   * Issues a session only after another verified authentication factor has
   * resolved the exact user identity. Callers must perform that verification
   * before invoking this method.
   */
  async issueSessionForVerifiedUser(
    userId: string,
    metadata: SessionMetadata
  ): Promise<LoginResult> {
    return withTransaction(this.pool, async (client) => {
      const result = await client.query<{
        id: string
        phone: string
        status: 'active' | 'banned' | 'deleted'
        display_name: string | null
        created_at: Date
      }>(
        `SELECT id, phone, status, display_name, created_at
         FROM users
         WHERE id = $1
         FOR UPDATE`,
        [userId]
      )
      const user = result.rows[0]
      if (!user) throw new AppError(404, 'user_not_found', 'User not found.')
      if (user.status === 'deleted') {
        throw new AppError(403, 'account_deleted', 'This account has been deleted.')
      }
      if (user.status === 'banned') {
        throw new AppError(403, 'account_banned', 'This account has been banned.')
      }

      await client.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])
      await ensureCreditAccount(client, user.id)
      const session = await this.startSession(client, user.id, metadata)
      return {
        token: session.token,
        expiresAt: session.expiresAt,
        user: {
          id: user.id,
          phone: user.phone,
          displayName: user.display_name,
          createdAt: user.created_at
        },
        trialPointsGranted: 0,
        isNewUser: false
      }
    })
  }

  private async startSession(
    client: DatabaseClient,
    userId: string,
    metadata: SessionMetadata
  ): Promise<IssuedSession> {
    const token = generateOpaqueToken()
    const expiresAt = new Date(Date.now() + this.config.userSessionTtlSeconds * 1000)
    await client.query(
      `INSERT INTO auth_sessions (user_id, token_hash, user_agent, ip, expires_at, device_key)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        userId,
        hashToken(token),
        metadata.userAgent,
        metadata.ip,
        expiresAt,
        metadata.deviceKey ?? null
      ]
    )
    return { token, expiresAt }
  }

  private async revokeSessionsAndDevices(client: DatabaseClient, userId: string): Promise<void> {
    await client.query(
      'UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId]
    )
    await client.query(
      'UPDATE devices SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId]
    )
  }

  private async checkCode(
    client: DatabaseClient,
    phone: string,
    code: string,
    purpose: OtpPurpose
  ): Promise<
    | { ok: true; verificationId: string }
    | { ok: false; reason: 'invalid_code' | 'expired_code' | 'too_many_attempts' }
  > {
    const verification = await client.query<VerificationRow>(
      `SELECT id, attempts, max_attempts, code_hash, expires_at
       FROM phone_verifications
       WHERE phone = $1 AND purpose = $2 AND status = 'sent' AND consumed_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [phone, purpose]
    )
    const row = verification.rows[0]
    if (!row) return { ok: false, reason: 'invalid_code' }
    if (row.expires_at.getTime() <= Date.now()) {
      await client.query('UPDATE phone_verifications SET consumed_at = now() WHERE id = $1', [
        row.id
      ])
      return { ok: false, reason: 'expired_code' }
    }
    if (row.attempts >= row.max_attempts) return { ok: false, reason: 'too_many_attempts' }

    const expectedHash = hashOtp(this.config.otpPepper, row.id, phone, code)
    if (!constantTimeEqualHex(expectedHash, row.code_hash)) {
      const nextAttempts = row.attempts + 1
      await client.query(
        `UPDATE phone_verifications
         SET attempts = $2,
             consumed_at = CASE WHEN $2 >= max_attempts THEN now() ELSE consumed_at END,
             status = CASE WHEN $2 >= max_attempts THEN 'consumed' ELSE status END
         WHERE id = $1`,
        [row.id, nextAttempts]
      )
      return {
        ok: false,
        reason: nextAttempts >= row.max_attempts ? 'too_many_attempts' : 'invalid_code'
      }
    }
    return { ok: true, verificationId: row.id }
  }

  private async consumeVerifications(
    client: DatabaseClient,
    verificationIds: string[]
  ): Promise<void> {
    if (verificationIds.length === 0) return
    await client.query(
      `UPDATE phone_verifications
       SET consumed_at = now(), status = 'consumed'
       WHERE id = ANY($1::uuid[]) AND consumed_at IS NULL`,
      [verificationIds]
    )
  }

  async changePhone(input: {
    userId: string
    currentPhoneCode: string
    newPhone: string
    newPhoneCode: string
    metadata: SessionMetadata
  }): Promise<{ session: IssuedSession; phone: string }> {
    const newPhone = normalizePhone(input.newPhone)
    const outcome = await withTransaction(this.pool, async (client) => {
      const userResult = await client.query<{
        phone: string
        status: 'active' | 'banned' | 'deleted'
      }>('SELECT phone, status FROM users WHERE id = $1 FOR UPDATE', [input.userId])
      const user = userResult.rows[0]
      if (!user) throw new AppError(404, 'user_not_found', 'User not found.')
      if (user.status !== 'active') {
        throw new AppError(
          403,
          'account_not_active',
          'This account cannot change its phone number.'
        )
      }
      const currentPhone = normalizePhone(user.phone)
      if (currentPhone === newPhone) {
        throw new AppError(400, 'phone_unchanged', 'The new phone number matches the current one.')
      }

      const taken = await client.query(
        "SELECT 1 FROM users WHERE phone = $1 AND id <> $2 AND status <> 'deleted'",
        [newPhone, input.userId]
      )
      if (taken.rowCount && taken.rowCount > 0) {
        throw new AppError(
          409,
          'phone_in_use',
          'This phone number is already bound to another account.'
        )
      }

      const newCheck = await this.checkCode(client, newPhone, input.newPhoneCode, 'new_phone')
      if (!newCheck.ok) return { ok: false as const, reason: newCheck.reason }
      const oldCheck = await this.checkCode(
        client,
        currentPhone,
        input.currentPhoneCode,
        'old_phone'
      )
      if (!oldCheck.ok) return { ok: false as const, reason: oldCheck.reason }

      await this.consumeVerifications(client, [newCheck.verificationId, oldCheck.verificationId])
      await client.query(
        `UPDATE users
         SET phone = $2, phone_verified_at = now(), updated_at = now()
         WHERE id = $1`,
        [input.userId, newPhone]
      )
      await this.revokeSessionsAndDevices(client, input.userId)
      const session = await this.startSession(client, input.userId, input.metadata)
      return { ok: true as const, session, phone: newPhone }
    })

    if (!outcome.ok) {
      throw new AppError(
        outcome.reason === 'too_many_attempts' ? 429 : 400,
        outcome.reason === 'too_many_attempts' ? 'otp_too_many_attempts' : outcome.reason,
        'The verification code is invalid or expired.'
      )
    }
    return { session: outcome.session, phone: outcome.phone }
  }

  async issueRecoveryCode(userId: string): Promise<{ code: string; createdAt: Date }> {
    const code = generateRecoveryCode()
    const createdAt = new Date()
    await withTransaction(this.pool, async (client) => {
      await client.query(
        `UPDATE account_recovery_codes
         SET revoked_at = now()
         WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [userId]
      )
      await client.query(
        `INSERT INTO account_recovery_codes (user_id, code_hash, created_at)
         VALUES ($1, $2, $3)`,
        [userId, hashRecoveryCode(this.config.otpPepper, code), createdAt]
      )
    })
    return { code: formatRecoveryCode(code), createdAt }
  }

  async getRecoveryCodeStatus(
    userId: string
  ): Promise<{ active: boolean; createdAt: Date | null }> {
    const result = await this.pool.query<{ created_at: Date }>(
      `SELECT created_at FROM account_recovery_codes
       WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    )
    const row = result.rows[0]
    return { active: Boolean(row), createdAt: row?.created_at ?? null }
  }

  async requestRecoveryCode(
    recoveryCode: string,
    rawNewPhone: string,
    ip: string | null
  ): Promise<{ accepted: true; expiresInSeconds: number; resendInSeconds: number }> {
    const newPhone = normalizePhone(rawNewPhone)
    const result = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM account_recovery_codes
       WHERE code_hash = $1 AND used_at IS NULL AND revoked_at IS NULL`,
      [hashRecoveryCode(this.config.otpPepper, recoveryCode)]
    )
    if (!result.rows[0]) {
      throw new AppError(400, 'recovery_code_invalid', 'The recovery code is invalid.')
    }
    const issued = await this.issueCode(newPhone, 'recovery', ip)
    return {
      accepted: true,
      expiresInSeconds: issued.expiresInSeconds,
      resendInSeconds: issued.resendInSeconds
    }
  }

  async recoverAccount(input: {
    recoveryCode: string
    newPhone: string
    code: string
    metadata: SessionMetadata
  }): Promise<LoginResult> {
    const newPhone = normalizePhone(input.newPhone)
    const outcome = await withTransaction(this.pool, async (client) => {
      const recovery = await client.query<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM account_recovery_codes
         WHERE code_hash = $1 AND used_at IS NULL AND revoked_at IS NULL
         FOR UPDATE`,
        [hashRecoveryCode(this.config.otpPepper, input.recoveryCode)]
      )
      const recoveryRow = recovery.rows[0]
      if (!recoveryRow) return { ok: false as const, reason: 'recovery_code_invalid' }

      const userResult = await client.query<{
        id: string
        phone: string
        status: 'active' | 'banned' | 'deleted'
        display_name: string | null
        created_at: Date
      }>('SELECT id, phone, status, display_name, created_at FROM users WHERE id = $1 FOR UPDATE', [
        recoveryRow.user_id
      ])
      const user = userResult.rows[0]
      if (!user) return { ok: false as const, reason: 'recovery_code_invalid' }
      if (user.status === 'deleted') return { ok: false as const, reason: 'account_deleted' }
      if (user.status === 'banned') return { ok: false as const, reason: 'account_banned' }

      const taken = await client.query(
        "SELECT 1 FROM users WHERE phone = $1 AND id <> $2 AND status <> 'deleted'",
        [newPhone, user.id]
      )
      if (taken.rowCount && taken.rowCount > 0)
        return { ok: false as const, reason: 'phone_in_use' }

      const check = await this.checkCode(client, newPhone, input.code, 'recovery')
      if (!check.ok) return { ok: false as const, reason: check.reason }

      await this.consumeVerifications(client, [check.verificationId])
      await client.query(
        `UPDATE users
         SET phone = $2, phone_verified_at = now(), last_login_at = now(), updated_at = now()
         WHERE id = $1`,
        [user.id, newPhone]
      )
      await client.query(
        `UPDATE account_recovery_codes
         SET used_at = now()
         WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [user.id]
      )
      await this.revokeSessionsAndDevices(client, user.id)
      const session = await this.startSession(client, user.id, input.metadata)

      return {
        ok: true as const,
        result: {
          token: session.token,
          expiresAt: session.expiresAt,
          user: {
            id: user.id,
            phone: newPhone,
            displayName: user.display_name,
            createdAt: user.created_at
          },
          trialPointsGranted: 0,
          isNewUser: false
        }
      }
    })

    if (!outcome.ok) {
      const statusCodes: Record<string, number> = {
        recovery_code_invalid: 400,
        phone_in_use: 409,
        too_many_attempts: 429,
        account_deleted: 403,
        account_banned: 403
      }
      throw new AppError(
        statusCodes[outcome.reason] ?? 400,
        outcome.reason,
        'Account recovery could not be completed.'
      )
    }
    return outcome.result
  }

  async authenticate(token: string): Promise<UserAuthContext> {
    const result = await this.pool.query<{
      session_id: string
      user_id: string
      status: 'active' | 'banned' | 'deleted' | 'deletion_pending'
    }>(
      `SELECT s.id AS session_id, s.user_id, u.status
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
      [hashToken(token)]
    )
    const row = result.rows[0]
    if (!row) throw new AppError(401, 'invalid_session', 'The session is missing or expired.')
    if (row.status === 'deleted') {
      await this.pool.query('DELETE FROM auth_sessions WHERE id = $1', [row.session_id])
      throw new AppError(403, 'account_deleted', 'This account has been deleted.')
    }
    if (row.status === 'banned') {
      await this.pool.query('UPDATE auth_sessions SET revoked_at = now() WHERE id = $1', [
        row.session_id
      ])
      throw new AppError(403, 'account_banned', 'This account has been banned.')
    }
    await this.pool.query(
      `UPDATE auth_sessions SET last_seen_at = now()
       WHERE id = $1 AND last_seen_at < now() - interval '5 minutes'`,
      [row.session_id]
    )
    return { userId: row.user_id, sessionId: row.session_id }
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.pool.query(
      'UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL',
      [sessionId]
    )
  }

  async registerDevice(
    userId: string,
    input: {
      deviceKey: string
      platform: 'windows' | 'macos' | 'linux' | 'unknown'
      appVersion?: string
      metadata?: Record<string, unknown>
    }
  ): Promise<{ id: string }> {
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO devices (user_id, device_key, platform, app_version, metadata)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (user_id, device_key) DO UPDATE
         SET platform = EXCLUDED.platform,
             app_version = EXCLUDED.app_version,
             metadata = EXCLUDED.metadata,
             last_seen_at = now(),
             revoked_at = NULL
       RETURNING id`,
      [
        userId,
        input.deviceKey,
        input.platform,
        input.appVersion ?? null,
        JSON.stringify(input.metadata ?? {})
      ]
    )
    const row = result.rows[0]
    if (!row) throw new Error('Device upsert failed.')
    return row
  }
}

export async function getUserProfile(
  db: DatabaseClient,
  userId: string
): Promise<Record<string, unknown>> {
  const result = await db.query<{
    id: string
    phone: string
    status: string
    display_name: string | null
    phone_verified_at: Date | null
    created_at: Date
  }>(
    `SELECT id, phone, status, display_name, phone_verified_at, created_at
     FROM users WHERE id = $1`,
    [userId]
  )
  const user = result.rows[0]
  if (!user) throw new AppError(404, 'user_not_found', 'User not found.')
  return user
}
