import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { createPool } from "../../src/db/pool.js";
import { generateTotpCode, totpStep } from "../../src/lib/totp.js";
import {
  bearer,
  createTestConfig,
  FakePaymentProvider,
  insertTestAdmin,
  resetDatabase
} from "../support/test-app.js";

const config = createTestConfig();
const email = "mfa-admin@soma.test";
const password = "mfa-admin-password-123";

let pool: pg.Pool;
let app: FastifyInstance;

beforeAll(async () => {
  pool = createPool(config);
  await resetDatabase(pool);
  await runMigrations(pool, resolve(process.cwd(), "migrations"));
  await runSeedFiles(pool, resolve(process.cwd(), "seeds"));
  app = await buildApp({
    config,
    pool,
    smsSender: { name: "unused", isConfigured: () => false, sendVerificationCode: async () => { throw new Error("unused"); } },
    paymentProvider: new FakePaymentProvider(),
    closePoolOnShutdown: false
  });
  await insertTestAdmin(pool, { email, password, role: "super_admin" });
});

afterAll(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
});

describe("administrator TOTP MFA", () => {
  it("enrolls, challenges login, rejects replay, and can be disabled with password and code", async () => {
    const login = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/login",
      payload: { email, password }
    });
    expect(login.statusCode, login.body).toBe(200);
    const firstSession = login.json() as {
      mfaRequired: boolean;
      mfaEnrollmentRequired: boolean;
      token: string;
    };
    expect(firstSession.mfaRequired).toBe(false);
    expect(firstSession.mfaEnrollmentRequired).toBe(true);

    const blockedBeforeEnrollment = await app.inject({
      method: "GET",
      url: "/v1/admin/dashboard",
      headers: bearer(firstSession.token)
    });
    expect(blockedBeforeEnrollment.statusCode, blockedBeforeEnrollment.body).toBe(403);
    expect(blockedBeforeEnrollment.json().error.code).toBe("mfa_enrollment_required");

    const status = await app.inject({
      method: "GET",
      url: "/v1/admin/auth/security",
      headers: bearer(firstSession.token)
    });
    expect(status.statusCode, status.body).toBe(200);
    expect(status.json()).toMatchObject({ mfaEnabled: false, enrollmentPending: false });

    const enrollment = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/mfa/enrollment/start",
      headers: bearer(firstSession.token)
    });
    expect(enrollment.statusCode, enrollment.body).toBe(200);
    const enrollmentBody = enrollment.json() as { secret: string; otpauthUri: string; expiresAt: string };
    expect(enrollmentBody.secret).toMatch(/^[A-Z2-7]{16,}$/);
    expect(enrollmentBody.otpauthUri).toContain("otpauth://totp/");

    const enrollmentCode = generateTotpCode(enrollmentBody.secret, totpStep());
    const confirm = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/mfa/enrollment/confirm",
      headers: bearer(firstSession.token),
      payload: { code: enrollmentCode }
    });
    expect(confirm.statusCode, confirm.body).toBe(200);
    expect(confirm.json()).toMatchObject({ mfaEnabled: true });

    const allowedAfterEnrollment = await app.inject({
      method: "GET",
      url: "/v1/admin/dashboard",
      headers: bearer(firstSession.token)
    });
    expect(allowedAfterEnrollment.statusCode, allowedAfterEnrollment.body).toBe(200);

    const stored = await pool.query<{
      mfa_secret_encrypted: string | null;
      mfa_pending_secret_encrypted: string | null;
    }>("SELECT mfa_secret_encrypted, mfa_pending_secret_encrypted FROM admin_users WHERE email = $1", [email]);
    expect(stored.rows[0]?.mfa_secret_encrypted).toBeTruthy();
    expect(stored.rows[0]?.mfa_secret_encrypted).not.toContain(enrollmentBody.secret);
    expect(stored.rows[0]?.mfa_pending_secret_encrypted).toBeNull();

    const logout = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/logout",
      headers: bearer(firstSession.token)
    });
    expect(logout.statusCode, logout.body).toBe(200);

    const challenged = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/login",
      payload: { email, password }
    });
    expect(challenged.statusCode, challenged.body).toBe(200);
    const challenge = challenged.json() as { mfaRequired: boolean; challengeToken: string };
    expect(challenge.mfaRequired).toBe(true);
    expect(challenge.challengeToken).toBeTruthy();

    const wrong = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/mfa/verify",
      payload: { challengeToken: challenge.challengeToken, code: "000000" }
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe("invalid_mfa_code");

    const currentStep = totpStep();
    const currentCode = generateTotpCode(enrollmentBody.secret, currentStep);
    const verified = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/mfa/verify",
      payload: { challengeToken: challenge.challengeToken, code: currentCode }
    });
    expect(verified.statusCode, verified.body).toBe(200);
    const verifiedBody = verified.json() as { token: string; admin: { email: string } };
    expect(verifiedBody.admin.email).toBe(email);

    const replayChallengeResponse = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/login",
      payload: { email, password }
    });
    const replayChallenge = replayChallengeResponse.json() as { challengeToken: string };
    const replay = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/mfa/verify",
      payload: { challengeToken: replayChallenge.challengeToken, code: currentCode }
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json().error.code).toBe("invalid_mfa_code");

    const nextStepCode = generateTotpCode(enrollmentBody.secret, currentStep + 1);
    const disabled = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/mfa/disable",
      headers: bearer(verifiedBody.token),
      payload: { password, code: nextStepCode }
    });
    expect(disabled.statusCode, disabled.body).toBe(200);
    expect(disabled.json()).toMatchObject({ mfaEnabled: false });

    const afterDisable = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/login",
      payload: { email, password }
    });
    expect(afterDisable.statusCode, afterDisable.body).toBe(200);
    expect(afterDisable.json()).toMatchObject({
      mfaRequired: false,
      mfaEnrollmentRequired: true
    });

    const afterDisableSession = afterDisable.json() as { token: string };
    const blockedAfterDisable = await app.inject({
      method: "GET",
      url: "/v1/admin/dashboard",
      headers: bearer(afterDisableSession.token)
    });
    expect(blockedAfterDisable.statusCode, blockedAfterDisable.body).toBe(403);
    expect(blockedAfterDisable.json().error.code).toBe("mfa_enrollment_required");
  });

  it("fails closed when MFA state is inconsistent or the secret cannot be opened", async () => {
    const brokenEmail = "broken-mfa-admin@soma.test";
    const brokenPassword = "broken-mfa-password-123";
    const brokenId = await insertTestAdmin(pool, {
      email: brokenEmail,
      password: brokenPassword,
      role: "super_admin"
    });

    await pool.query("UPDATE admin_users SET mfa_enabled_at = now() WHERE id = $1", [brokenId]);
    const missingSecret = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/login",
      remoteAddress: "198.51.100.11",
      payload: { email: brokenEmail, password: brokenPassword }
    });
    expect(missingSecret.statusCode, missingSecret.body).toBe(503);
    expect(missingSecret.json().error.code).toBe("mfa_unavailable");

    await pool.query(
      "UPDATE admin_users SET mfa_secret_encrypted = 'v1.invalid-envelope' WHERE id = $1",
      [brokenId]
    );
    const unreadableSecret = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/login",
      remoteAddress: "198.51.100.12",
      payload: { email: brokenEmail, password: brokenPassword }
    });
    expect(unreadableSecret.statusCode, unreadableSecret.body).toBe(503);
    expect(unreadableSecret.json().error.code).toBe("mfa_unavailable");

    await pool.query("UPDATE admin_users SET mfa_enabled_at = NULL WHERE id = $1", [brokenId]);
    const orphanedSecret = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/login",
      remoteAddress: "198.51.100.13",
      payload: { email: brokenEmail, password: brokenPassword }
    });
    expect(orphanedSecret.statusCode, orphanedSecret.body).toBe(503);
    expect(orphanedSecret.json().error.code).toBe("mfa_unavailable");

    const sessions = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM admin_sessions WHERE admin_user_id = $1 AND revoked_at IS NULL",
      [brokenId]
    );
    expect(sessions.rows[0]?.count).toBe("0");
    const audits = await pool.query<{ action: string; metadata: { reason?: string } }>(
      `SELECT action, metadata FROM audit_logs
       WHERE actor_id = $1 AND action = 'admin.login_blocked_mfa_unavailable'
       ORDER BY created_at`,
      [brokenId]
    );
    expect(audits.rows.map((row) => row.metadata.reason)).toEqual([
      "inconsistent_mfa_state",
      "mfa_secret_unreadable",
      "inconsistent_mfa_state"
    ]);
  });
});
