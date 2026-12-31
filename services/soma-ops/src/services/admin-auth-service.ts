import { randomBytes } from "node:crypto";
import type pg from "pg";
import type { AppConfig } from "../config.js";
import { writeAudit } from "../db/audit.js";
import { withTransaction } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword
} from "../lib/hash.js";
import { openSecret, sealSecret } from "../lib/secret-box.js";
import { buildTotpUri, generateTotpSecret, verifyTotpCode } from "../lib/totp.js";
import type { AdminAuthContext } from "../types.js";

const dummyPasswordHash = hashPassword("invalid-login-password-not-used");
const MFA_CHALLENGE_TTL_SECONDS = 5 * 60;
const MFA_ENROLLMENT_TTL_SECONDS = 10 * 60;
const MFA_MAX_ATTEMPTS = 5;
const MFA_ISSUER = "Soma Ops";

export interface AdminLoginSessionResult {
  mfaRequired: false;
  mfaEnrollmentRequired: boolean;
  token: string;
  expiresAt: Date;
  admin: {
    id: string;
    email: string;
    displayName: string;
    role: AdminAuthContext["role"];
  };
}

export interface AdminMfaChallengeResult {
  mfaRequired: true;
  challengeToken: string;
  expiresAt: Date;
}

export type AdminLoginResult = AdminLoginSessionResult | AdminMfaChallengeResult;

export class AdminAuthService {
  constructor(
    private readonly pool: pg.Pool,
    private readonly config: AppConfig
  ) {}

  async login(input: {
    email: string;
    password: string;
    ip: string | null;
    userAgent: string | null;
    requestId: string;
  }): Promise<AdminLoginResult> {
    const result = await this.pool.query<{
      id: string;
      email: string;
      display_name: string;
      password_hash: string;
      role: AdminAuthContext["role"];
      status: "active" | "disabled";
      mfa_enabled_at: Date | null;
      mfa_secret_encrypted: string | null;
    }>(
      `SELECT id, email, display_name, password_hash, role, status, mfa_enabled_at, mfa_secret_encrypted
       FROM admin_users WHERE lower(email) = lower($1)`,
      [input.email]
    );
    const admin = result.rows[0];
    if (!admin || admin.status !== "active") {
      await verifyPassword(input.password, await dummyPasswordHash);
      throw new AppError(401, "invalid_credentials", "Email or password is incorrect.");
    }
    if (!(await verifyPassword(input.password, admin.password_hash))) {
      throw new AppError(401, "invalid_credentials", "Email or password is incorrect.");
    }

    const mfaEnabled = admin.mfa_enabled_at !== null;
    const mfaSecret = admin.mfa_secret_encrypted;
    const rejectUnavailableMfa = async (reason: string): Promise<never> => {
      await writeAudit(this.pool, {
        actorType: "admin",
        actorId: admin.id,
        action: "admin.login_blocked_mfa_unavailable",
        resourceType: "admin_user",
        resourceId: admin.id,
        metadata: { reason },
        ip: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId
      });
      throw new AppError(
        503,
        "mfa_unavailable",
        "MFA configuration is incomplete. An administrator must reset MFA for this account."
      );
    };

    const mfaEnforced = this.config.adminMfaRequired;

    if (mfaEnforced && mfaEnabled !== (mfaSecret !== null)) {
      await rejectUnavailableMfa("inconsistent_mfa_state");
    }

    if (mfaEnforced && mfaEnabled && mfaSecret) {
      try {
        openSecret(mfaSecret, this.config.adminMfaEncryptionKey);
      } catch {
        await rejectUnavailableMfa("mfa_secret_unreadable");
      }
      const challengeToken = generateOpaqueToken();
      const challengeExpiresAt = new Date(Date.now() + MFA_CHALLENGE_TTL_SECONDS * 1000);
      await withTransaction(this.pool, async (client) => {
        await client.query(
          `INSERT INTO admin_mfa_challenges (admin_user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [admin.id, hashToken(challengeToken), challengeExpiresAt]
        );
        await writeAudit(client, {
          actorType: "admin",
          actorId: admin.id,
          action: "admin.mfa_challenge_created",
          resourceType: "admin_mfa_challenge",
          resourceId: admin.id,
          after: { email: admin.email, role: admin.role },
          ip: input.ip,
          userAgent: input.userAgent,
          requestId: input.requestId
        });
      });
      return { mfaRequired: true, challengeToken, expiresAt: challengeExpiresAt };
    }

    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.config.adminSessionTtlSeconds * 1000);
    await withTransaction(this.pool, async (client) => {
      await client.query("UPDATE admin_users SET last_login_at = now() WHERE id = $1", [admin.id]);
      await client.query(
        `INSERT INTO admin_sessions (admin_user_id, token_hash, ip, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [admin.id, hashToken(token), input.ip, input.userAgent, expiresAt]
      );
      await writeAudit(client, {
        actorType: "admin",
        actorId: admin.id,
        action: "admin.login",
        resourceType: "admin_session",
        resourceId: admin.id,
        after: { email: admin.email, role: admin.role },
        ip: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId
      });
    });

    return {
      mfaRequired: false,
      mfaEnrollmentRequired: mfaEnforced,
      token,
      expiresAt,
      admin: {
        id: admin.id,
        email: admin.email,
        displayName: admin.display_name,
        role: admin.role
      }
    };
  }

  async authenticate(token: string): Promise<AdminAuthContext> {
    const result = await this.pool.query<{
      session_id: string;
      admin_id: string;
      role: AdminAuthContext["role"];
      email: string;
      status: "active" | "disabled";
      mfa_enrollment_required: boolean;
    }>(
      `SELECT s.id AS session_id, a.id AS admin_id, a.role, a.email, a.status,
              (a.mfa_enabled_at IS NULL) AS mfa_enrollment_required
       FROM admin_sessions s
       JOIN admin_users a ON a.id = s.admin_user_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
      [hashToken(token)]
    );
    const row = result.rows[0];
    if (!row) throw new AppError(401, "invalid_admin_session", "The administrator session is missing or expired.");
    if (row.status !== "active") throw new AppError(403, "admin_disabled", "The administrator is disabled.");
    await this.pool.query(
      `UPDATE admin_sessions SET last_seen_at = now()
       WHERE id = $1 AND last_seen_at < now() - interval '5 minutes'`,
      [row.session_id]
    );
    return {
      adminId: row.admin_id,
      sessionId: row.session_id,
      role: row.role,
      email: row.email,
      mfaEnrollmentRequired: this.config.adminMfaRequired && row.mfa_enrollment_required
    };
  }

  async verifyMfaChallenge(input: {
    challengeToken: string;
    code: string;
    ip: string | null;
    userAgent: string | null;
    requestId: string;
  }): Promise<AdminLoginSessionResult> {
    type VerificationOutcome =
      | { kind: "session"; result: AdminLoginSessionResult }
      | { kind: "reject"; statusCode: number; code: string; message: string };

    const outcome = await withTransaction(this.pool, async (client): Promise<VerificationOutcome> => {
      const result = await client.query<{
        challenge_id: string;
        attempts: number;
        expires_at: Date;
        consumed_at: Date | null;
        id: string;
        email: string;
        display_name: string;
        role: AdminAuthContext["role"];
        status: "active" | "disabled";
        mfa_enabled_at: Date | null;
        mfa_secret_encrypted: string | null;
        mfa_last_used_step: string;
      }>(
        `SELECT c.id AS challenge_id, c.attempts, c.expires_at, c.consumed_at,
                a.id, a.email, a.display_name, a.role, a.status, a.mfa_enabled_at,
                a.mfa_secret_encrypted,
                COALESCE(a.mfa_last_used_step, 0)::text AS mfa_last_used_step
         FROM admin_mfa_challenges c
         JOIN admin_users a ON a.id = c.admin_user_id
         WHERE c.token_hash = $1
         FOR UPDATE OF c, a`,
        [hashToken(input.challengeToken)]
      );
      const admin = result.rows[0];
      if (
        !admin ||
        admin.consumed_at ||
        admin.expires_at.getTime() <= Date.now() ||
        admin.status !== "active"
      ) {
        return {
          kind: "reject",
          statusCode: 401,
          code: "invalid_mfa_challenge",
          message: "The MFA challenge is missing, expired, or already used."
        };
      }
      if (admin.attempts >= MFA_MAX_ATTEMPTS) {
        return {
          kind: "reject",
          statusCode: 429,
          code: "mfa_challenge_locked",
          message: "Too many MFA attempts. Sign in again to obtain a new challenge."
        };
      }
      if (!admin.mfa_enabled_at || !admin.mfa_secret_encrypted) {
        return {
          kind: "reject",
          statusCode: 409,
          code: "mfa_not_configured",
          message: "This administrator does not have MFA configured."
        };
      }

      let secret: string;
      try {
        secret = openSecret(admin.mfa_secret_encrypted, this.config.adminMfaEncryptionKey);
      } catch {
        return {
          kind: "reject",
          statusCode: 409,
          code: "mfa_secret_unavailable",
          message: "The MFA secret cannot be opened with the configured key."
        };
      }
      const verification = verifyTotpCode({
        secret,
        code: input.code,
        lastUsedStep: Number(admin.mfa_last_used_step)
      });
      if (!verification.valid || verification.step === null) {
        const attempts = admin.attempts + 1;
        await client.query(
          "UPDATE admin_mfa_challenges SET attempts = attempts + 1 WHERE id = $1",
          [admin.challenge_id]
        );
        if (attempts >= MFA_MAX_ATTEMPTS) {
          await writeAudit(client, {
            actorType: "admin",
            actorId: admin.id,
            action: "admin.mfa_challenge_locked",
            resourceType: "admin_mfa_challenge",
            resourceId: admin.challenge_id,
            metadata: { attempts },
            ip: input.ip,
            userAgent: input.userAgent,
            requestId: input.requestId
          });
        }
        return {
          kind: "reject",
          statusCode: 401,
          code: "invalid_mfa_code",
          message: "The verification code is incorrect or has already been used."
        };
      }

      const token = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + this.config.adminSessionTtlSeconds * 1000);
      await client.query(
        "UPDATE admin_mfa_challenges SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL",
        [admin.challenge_id]
      );
      await client.query(
        `UPDATE admin_users
         SET last_login_at = now(), mfa_last_used_step = $1
         WHERE id = $2`,
        [verification.step, admin.id]
      );
      await client.query(
        `INSERT INTO admin_sessions (admin_user_id, token_hash, ip, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [admin.id, hashToken(token), input.ip, input.userAgent, expiresAt]
      );
      await writeAudit(client, {
        actorType: "admin",
        actorId: admin.id,
        action: "admin.login_mfa",
        resourceType: "admin_session",
        resourceId: admin.id,
        after: { email: admin.email, role: admin.role, mfa: true },
        ip: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId
      });
      return {
        kind: "session",
        result: {
          mfaRequired: false,
          mfaEnrollmentRequired: false,
          token,
          expiresAt,
          admin: {
            id: admin.id,
            email: admin.email,
            displayName: admin.display_name,
            role: admin.role
          }
        }
      };
    });

    if (outcome.kind === "reject") {
      throw new AppError(outcome.statusCode, outcome.code, outcome.message);
    }
    return outcome.result;
  }

  async securityStatus(context: AdminAuthContext): Promise<{
    mfaEnabled: boolean;
    mfaEnrollmentRequired: boolean;
    mfaEnabledAt: Date | null;
    enrollmentPending: boolean;
    enrollmentExpiresAt: Date | null;
  }> {
    const result = await this.pool.query<{
      mfa_enabled_at: Date | null;
      mfa_pending_created_at: Date | null;
    }>(
      `SELECT mfa_enabled_at, mfa_pending_created_at
       FROM admin_users WHERE id = $1 AND status = 'active'`,
      [context.adminId]
    );
    const admin = result.rows[0];
    if (!admin) throw new AppError(401, "admin_not_found", "The administrator no longer exists.");
    const pendingExpiresAt = admin.mfa_pending_created_at
      ? new Date(admin.mfa_pending_created_at.getTime() + MFA_ENROLLMENT_TTL_SECONDS * 1000)
      : null;
    return {
      mfaEnabled: Boolean(admin.mfa_enabled_at),
      mfaEnrollmentRequired: !admin.mfa_enabled_at,
      mfaEnabledAt: admin.mfa_enabled_at,
      enrollmentPending: Boolean(pendingExpiresAt && pendingExpiresAt.getTime() > Date.now()),
      enrollmentExpiresAt: pendingExpiresAt
    };
  }

  async startMfaEnrollment(
    context: AdminAuthContext,
    meta: { ip: string | null; userAgent: string | null; requestId: string }
  ): Promise<{ secret: string; otpauthUri: string; expiresAt: Date }> {
    const result = await this.pool.query<{
      email: string;
      mfa_enabled_at: Date | null;
    }>(
      "SELECT email, mfa_enabled_at FROM admin_users WHERE id = $1 AND status = 'active'",
      [context.adminId]
    );
    const admin = result.rows[0];
    if (!admin) throw new AppError(401, "admin_not_found", "The administrator no longer exists.");
    if (admin.mfa_enabled_at) {
      throw new AppError(409, "mfa_already_enabled", "MFA is already enabled for this administrator.");
    }
    const secret = generateTotpSecret();
    const sealed = sealSecret(secret, this.config.adminMfaEncryptionKey);
    const expiresAt = new Date(Date.now() + MFA_ENROLLMENT_TTL_SECONDS * 1000);
    await withTransaction(this.pool, async (client) => {
      await client.query(
        `UPDATE admin_users
         SET mfa_pending_secret_encrypted = $1, mfa_pending_created_at = now()
         WHERE id = $2`,
        [sealed, context.adminId]
      );
      await writeAudit(client, {
        actorType: "admin",
        actorId: context.adminId,
        action: "admin.mfa_enrollment_started",
        resourceType: "admin_user",
        resourceId: context.adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        requestId: meta.requestId
      });
    });
    return {
      secret,
      otpauthUri: buildTotpUri({ issuer: MFA_ISSUER, accountName: admin.email, secret }),
      expiresAt
    };
  }

  async confirmMfaEnrollment(
    context: AdminAuthContext,
    input: { code: string },
    meta: { ip: string | null; userAgent: string | null; requestId: string }
  ): Promise<{ mfaEnabled: true; mfaEnabledAt: Date }> {
    const result = await this.pool.query<{
      mfa_pending_secret_encrypted: string | null;
      mfa_pending_created_at: Date | null;
    }>(
      `SELECT mfa_pending_secret_encrypted, mfa_pending_created_at
       FROM admin_users WHERE id = $1 AND status = 'active'`,
      [context.adminId]
    );
    const admin = result.rows[0];
    if (!admin) throw new AppError(401, "admin_not_found", "The administrator no longer exists.");
    if (
      !admin.mfa_pending_secret_encrypted ||
      !admin.mfa_pending_created_at ||
      admin.mfa_pending_created_at.getTime() + MFA_ENROLLMENT_TTL_SECONDS * 1000 <= Date.now()
    ) {
      throw new AppError(409, "mfa_enrollment_expired", "Start MFA enrollment again before confirming.");
    }
    let secret: string;
    try {
      secret = openSecret(admin.mfa_pending_secret_encrypted, this.config.adminMfaEncryptionKey);
    } catch {
      throw new AppError(409, "mfa_secret_unavailable", "The pending MFA secret cannot be opened.");
    }
    const verification = verifyTotpCode({ secret, code: input.code });
    if (!verification.valid || verification.step === null) {
      throw new AppError(400, "invalid_mfa_code", "The authenticator code is incorrect.");
    }
    const enabledAt = await withTransaction(this.pool, async (client) => {
      const updated = await client.query<{ mfa_enabled_at: Date }>(
        `UPDATE admin_users
         SET mfa_secret_encrypted = mfa_pending_secret_encrypted,
             mfa_enabled_at = now(),
             mfa_last_used_step = NULL,
             mfa_pending_secret_encrypted = NULL,
             mfa_pending_created_at = NULL
         WHERE id = $1
         RETURNING mfa_enabled_at`,
        [context.adminId]
      );
      await client.query(
        `UPDATE admin_sessions SET revoked_at = now()
         WHERE admin_user_id = $1 AND id <> $2 AND revoked_at IS NULL`,
        [context.adminId, context.sessionId]
      );
      await writeAudit(client, {
        actorType: "admin",
        actorId: context.adminId,
        action: "admin.mfa_enabled",
        resourceType: "admin_user",
        resourceId: context.adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        requestId: meta.requestId
      });
      const value = updated.rows[0]?.mfa_enabled_at;
      if (!value) throw new AppError(500, "mfa_enable_failed", "MFA could not be enabled.");
      return value;
    });
    return { mfaEnabled: true, mfaEnabledAt: enabledAt };
  }

  async disableMfa(
    context: AdminAuthContext,
    input: { password: string; code: string },
    meta: { ip: string | null; userAgent: string | null; requestId: string }
  ): Promise<{ mfaEnabled: false }> {
    const result = await this.pool.query<{
      password_hash: string;
      mfa_secret_encrypted: string | null;
      mfa_enabled_at: Date | null;
      mfa_last_used_step: string | null;
    }>(
      `SELECT password_hash, mfa_secret_encrypted, mfa_enabled_at, mfa_last_used_step::text
       FROM admin_users WHERE id = $1 AND status = 'active'`,
      [context.adminId]
    );
    const admin = result.rows[0];
    if (!admin) throw new AppError(401, "admin_not_found", "The administrator no longer exists.");
    if (!admin.mfa_enabled_at || !admin.mfa_secret_encrypted) {
      throw new AppError(409, "mfa_not_enabled", "MFA is not enabled for this administrator.");
    }
    if (!(await verifyPassword(input.password, admin.password_hash))) {
      throw new AppError(401, "invalid_credentials", "The administrator password is incorrect.");
    }
    let secret: string;
    try {
      secret = openSecret(admin.mfa_secret_encrypted, this.config.adminMfaEncryptionKey);
    } catch {
      throw new AppError(409, "mfa_secret_unavailable", "The MFA secret cannot be opened.");
    }
    const verification = verifyTotpCode({
      secret,
      code: input.code,
      lastUsedStep: admin.mfa_last_used_step ? Number(admin.mfa_last_used_step) : null
    });
    if (!verification.valid) {
      throw new AppError(400, "invalid_mfa_code", "The authenticator code is incorrect or already used.");
    }
    await withTransaction(this.pool, async (client) => {
      await client.query(
        `UPDATE admin_users
         SET mfa_secret_encrypted = NULL, mfa_enabled_at = NULL, mfa_last_used_step = NULL
         WHERE id = $1`,
        [context.adminId]
      );
      await client.query(
        `UPDATE admin_sessions SET revoked_at = now()
         WHERE admin_user_id = $1 AND id <> $2 AND revoked_at IS NULL`,
        [context.adminId, context.sessionId]
      );
      await writeAudit(client, {
        actorType: "admin",
        actorId: context.adminId,
        action: "admin.mfa_disabled",
        resourceType: "admin_user",
        resourceId: context.adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        requestId: meta.requestId
      });
    });
    return { mfaEnabled: false };
  }

  async logout(context: AdminAuthContext, meta: { ip: string | null; userAgent: string | null; requestId: string }): Promise<void> {
    await withTransaction(this.pool, async (client) => {
      await client.query(
        "UPDATE admin_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL",
        [context.sessionId]
      );
      await writeAudit(client, {
        actorType: "admin",
        actorId: context.adminId,
        action: "admin.logout",
        resourceType: "admin_session",
        resourceId: context.sessionId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        requestId: meta.requestId
      });
    });
  }

  async dashboard(): Promise<Record<string, number>> {
    const reconciliationOverdueSeconds = Math.max(
      900,
      Math.ceil(this.config.orderReconcileIntervalMs / 1000) * 10
    );
    const result = await this.pool.query<Record<string, string>>(
      `
      SELECT
        (SELECT count(*) FROM users)::text AS users_total,
        (SELECT count(*) FROM users WHERE status = 'active')::text AS users_active,
        (SELECT count(*) FROM users WHERE status = 'banned')::text AS users_banned,
        (SELECT count(*) FROM users WHERE created_at >= now() - interval '7 days')::text AS users_new_7d,
        (SELECT count(*) FROM users WHERE created_at >= now() - interval '30 days')::text AS users_new_30d,
        (SELECT count(*) FROM orders)::text AS orders_total,
        (SELECT count(*) FROM orders WHERE status = 'paid')::text AS orders_paid,
        (SELECT count(*) FROM orders WHERE status IN ('pending_payment', 'payment_created'))::text AS orders_pending,
        (SELECT count(*) FROM orders WHERE status = 'refund_review')::text AS orders_refund_review,
        (SELECT COALESCE(sum(amount_cents), 0) FROM orders
          WHERE status IN ('paid', 'refund_review', 'refunded')
            AND paid_at >= now() - interval '30 days')::text AS revenue_cents_30d,
        ((SELECT COALESCE(sum(refund_amount_cents), 0) FROM order_refunds
          WHERE created_at >= now() - interval '30 days')
        + (SELECT COALESCE(sum(COALESCE(NULLIF(o.refunded_amount_cents, 0), o.amount_cents)), 0)
           FROM orders o
           WHERE o.status = 'refunded'
             AND COALESCE(o.refunded_at, o.paid_at) >= now() - interval '30 days'
             AND NOT EXISTS (
               SELECT 1 FROM order_refunds refund WHERE refund.order_id = o.id
             )))::text AS refunded_cents_30d,
        (SELECT count(*) FROM orders o
          WHERE o.status = 'refunded'
            AND COALESCE(o.refunded_at, o.paid_at) >= now() - interval '30 days'
            AND NOT EXISTS (
              SELECT 1 FROM order_refunds refund WHERE refund.order_id = o.id
            ))::text AS legacy_refund_orders_30d,
        (SELECT COALESCE(sum(balance), 0) FROM credit_accounts)::text AS points_outstanding,
        (SELECT COALESCE(sum(amount), 0) FROM credit_ledger
          WHERE amount > 0 AND created_at >= now() - interval '30 days')::text AS points_granted_30d,
        (SELECT COALESCE(sum(-amount), 0) FROM credit_ledger
          WHERE entry_type = 'usage_charge'
            AND created_at >= now() - interval '30 days')::text AS points_spent_30d,
        (SELECT count(*) FROM case_entitlements WHERE revoked_at IS NULL)::text AS active_case_entitlements,
        (SELECT count(*) FROM orders
          WHERE kind = 'case_product' AND status IN ('paid', 'refund_review')
            AND paid_at >= now() - interval '30 days')::text AS cases_sold_30d,
        (SELECT count(*) FROM payment_events WHERE received_at >= now() - interval '24 hours')::text AS payment_events_24h,
        (SELECT count(*) FROM payment_events
          WHERE received_at >= now() - interval '24 hours'
            AND processing_status IN ('unknown_order', 'amount_mismatch', 'review_required', 'error'))::text AS payment_events_attention_24h,
        (SELECT count(*) FROM payment_events
          WHERE received_at >= now() - interval '24 hours'
            AND signature_verified = false)::text AS unverified_payment_events_24h,
        (SELECT count(*) FROM orders
          WHERE status IN ('payment_created', 'expired', 'cancelled')
            AND paid_at IS NULL
            AND payment_closed_at IS NULL
            AND created_at > now() - ($1::text || ' hours')::interval
            AND created_at <= now() - ($2::text || ' seconds')::interval)::text AS orders_reconcile_due,
        (SELECT count(*) FROM orders
          WHERE status IN ('payment_created', 'expired', 'cancelled')
            AND paid_at IS NULL
            AND payment_closed_at IS NULL
            AND created_at > now() - ($1::text || ' hours')::interval
            AND created_at <= now() - ($3::text || ' seconds')::interval)::text AS orders_reconcile_overdue,
        (SELECT count(*) FROM orders
          WHERE status = 'payment_failed'
            AND created_at >= now() - interval '24 hours')::text AS payment_failed_orders_24h,
        (SELECT count(*) FROM phone_verifications
          WHERE created_at >= now() - interval '24 hours'
            AND status IN ('sent', 'consumed'))::text AS sms_sent_24h,
        (SELECT count(*) FROM phone_verifications
          WHERE created_at >= now() - interval '24 hours'
            AND status = 'failed')::text AS sms_failed_24h,
        (SELECT count(*) FROM audit_logs WHERE created_at >= now() - interval '24 hours')::text AS audit_events_24h
    `,
      [
        String(this.config.orderReconcileMaxAgeHours),
        String(this.config.orderReconcileMinAgeSeconds),
        String(reconciliationOverdueSeconds)
      ]
    );
    const row = result.rows[0] ?? {};
    return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)]));
  }
}

export function generateAdminPasswordSalt(): string {
  return randomBytes(16).toString("base64url");
}
