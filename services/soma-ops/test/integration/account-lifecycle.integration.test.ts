import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { createPool } from "../../src/db/pool.js";
import {
  finalizeDueSomaAccountDeletions,
  SOMA_ACCOUNT_DELETION_CONFIRMATION
} from "../../src/services/account-lifecycle.js";
import {
  bearer,
  CapturingSmsSender,
  createTestConfig,
  FakePaymentProvider,
  insertAdminSession,
  insertTestAdmin,
  insertTestUser,
  insertUserSession,
  resetDatabase
} from "../support/test-app.js";

const config = createTestConfig();

let pool: pg.Pool;
let app: FastifyInstance;
let sms: CapturingSmsSender;
let payment: FakePaymentProvider;
let adminToken: string;

async function insertPackage(code: string, priceCents = 100, points = 200): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO credit_packages (code, name, price_cents, points, metadata)
     VALUES ($1, $1, $2, $3, '{"paidSalesEnabled":true}'::jsonb) RETURNING id`,
    [code, priceCents, points]
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Test package insert failed.");
  return id;
}

async function insertOrder(
  userId: string,
  packageId: string,
  status = "pending_payment"
): Promise<{ id: string; orderNo: string; amountCents: number }> {
  const orderNo = `SO${randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`;
  const result = await pool.query<{ id: string }>(
    `INSERT INTO orders (
       order_no, user_id, kind, credit_package_id, status, amount_cents,
       points_to_grant, payment_provider, idempotency_key, expires_at, metadata
     ) VALUES ($1, $2, 'credit_package', $3, $4, 100, 200, 'test_payment', $5,
               now() + interval '1 hour', '{}'::jsonb)
     RETURNING id`,
    [orderNo, userId, packageId, status, `order-${randomUUID()}`]
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Test order insert failed.");
  return { id, orderNo, amountCents: 100 };
}

async function insertDevice(userId: string, deviceKey = "desktop-test-device"): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO devices (user_id, device_key, platform, app_version, metadata)
     VALUES ($1, $2, 'windows', '1.0.0', '{"test":true}'::jsonb)
     RETURNING id`,
    [userId, deviceKey]
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Test device insert failed.");
  return id;
}

async function requestDeletionCode(token: string, phone: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/v1/me/delete/code",
    headers: bearer(token)
  });
  expect(response.statusCode, response.body).toBe(202);
  return sms.latestCode(phone);
}

function adminHeaders(key = randomUUID()): Record<string, string> {
  return { ...bearer(adminToken), "idempotency-key": key };
}

beforeAll(async () => {
  pool = createPool(config);
  await resetDatabase(pool);
  await runMigrations(pool, resolve(process.cwd(), "migrations"));
  await runSeedFiles(pool, resolve(process.cwd(), "seeds"));

  sms = new CapturingSmsSender();
  payment = new FakePaymentProvider();
  app = await buildApp({
    config,
    pool,
    smsSender: sms,
    paymentProvider: payment,
    closePoolOnShutdown: false
  });

  const adminId = await insertTestAdmin(pool, {
    email: "lifecycle-admin@soma.test",
    password: "lifecycle-admin-password-123",
    role: "super_admin"
  });
  adminToken = await insertAdminSession(pool, adminId);
});

afterAll(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
});

describe("Soma account lifecycle", () => {
  it("exports the authenticated account without another user's data or session secrets", async () => {
    const userId = await insertTestUser(pool, { phone: "+8613800000101", balance: 1_234n });
    const token = await insertUserSession(pool, userId);
    await insertDevice(userId, "export-device");

    const packageId = await insertPackage(`EXPORT_${randomUUID().slice(0, 8).toUpperCase()}`);
    const ownOrder = await insertOrder(userId, packageId);

    const otherUserId = await insertTestUser(pool, { phone: "+8613800000102" });
    const otherOrder = await insertOrder(otherUserId, packageId);

    const response = await app.inject({
      method: "GET",
      url: "/v1/me/export",
      headers: bearer(token)
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(String(response.headers["content-disposition"])).toContain("attachment; filename=");
    const exported = response.json() as {
      schemaVersion: string;
      account: { id: string; phone: string };
      credit: { balance: number; unit: string };
      orders: Array<{ id: string }>;
      devices: Array<Record<string, unknown>>;
      retention: { anonymizedImmediately: string[] };
    };
    expect(exported.schemaVersion).toBe("soma.account-export.v1");
    expect(exported.account).toMatchObject({ id: userId, phone: "+8613800000101" });
    expect(exported.credit).toEqual({ balance: 1_234, unit: "SOMA_POINTS" });
    expect(exported.orders.map((order) => order.id)).toEqual([ownOrder.id]);
    expect(exported.orders.map((order) => order.id)).not.toContain(otherOrder.id);
    expect(exported.devices).toHaveLength(1);
    expect(exported.devices[0]).toMatchObject({ platform: "windows", appVersion: "1.0.0" });
    expect(exported.devices[0]).not.toHaveProperty("deviceKey");
    expect(exported.retention.anonymizedImmediately).toContain("phone");

    const serialized = JSON.stringify(exported);
    expect(serialized).not.toContain(token);
    expect(serialized).not.toContain("code_hash");
    expect(serialized).not.toContain("token_hash");
    expect(serialized).not.toContain("password_hash");
  });

  it("updates the display name, can clear it, and rejects invalid names", async () => {
    const userId = await insertTestUser(pool, { phone: "+8613800000109" });
    const token = await insertUserSession(pool, userId);

    const updated = await app.inject({
      method: "PATCH",
      url: "/v1/me/profile",
      headers: bearer(token),
      payload: { displayName: "  Ada Lovelace  " }
    });
    expect(updated.statusCode, updated.body).toBe(200);
    expect(updated.json().user).toMatchObject({
      id: userId,
      displayName: "Ada Lovelace"
    });

    const me = await app.inject({ method: "GET", url: "/v1/me", headers: bearer(token) });
    expect(me.statusCode, me.body).toBe(200);
    expect(me.json().user).toMatchObject({ displayName: "Ada Lovelace" });

    const cleared = await app.inject({
      method: "PATCH",
      url: "/v1/me/profile",
      headers: bearer(token),
      payload: { displayName: null }
    });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(cleared.json().user.displayName).toBeNull();

    const tooLong = await app.inject({
      method: "PATCH",
      url: "/v1/me/profile",
      headers: bearer(token),
      payload: { displayName: "x".repeat(41) }
    });
    expect(tooLong.statusCode, tooLong.body).toBe(400);

    const blank = await app.inject({
      method: "PATCH",
      url: "/v1/me/profile",
      headers: bearer(token),
      payload: { displayName: "   " }
    });
    expect(blank.statusCode, blank.body).toBe(400);

    const anonymous = await app.inject({
      method: "PATCH",
      url: "/v1/me/profile",
      payload: { displayName: "Nobody" }
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it("schedules deletion after SMS re-authentication, anonymizes at the deadline, and keeps an auditable ledger", async () => {
    const phone = "+8613800000103";
    const userId = await insertTestUser(pool, { phone, balance: 500n });
    const token = await insertUserSession(pool, userId);
    await insertDevice(userId, "delete-device");
    const packageId = await insertPackage(`DELETE_${randomUUID().slice(0, 8).toUpperCase()}`);
    const order = await insertOrder(userId, packageId);
    const deletionCode = await requestDeletionCode(token, phone);

    const wrongConfirmation = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: "delete", code: deletionCode }
    });
    expect(wrongConfirmation.statusCode).toBe(400);

    const response = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: {
        ...bearer(token),
        "idempotency-key": randomUUID(),
        "user-agent": "Soma deletion integration test"
      },
      remoteAddress: "203.0.113.10",
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code: deletionCode }
    });
    expect(response.statusCode, response.body).toBe(202);
    const deletion = (response.json() as {
      deletion: {
        requestId: string;
        status: string;
        finalizeAt: string;
        forfeitedPoints: number;
        deletionId: string | null;
      };
    }).deletion;
    expect(deletion).toMatchObject({
      status: "pending",
      forfeitedPoints: 500,
      deletionId: null
    });
    expect(new Date(deletion.finalizeAt).getTime()).toBeGreaterThan(Date.now());

    // The requesting session survives the grace window so the user can see the
    // schedule and cancel. Model access is blocked separately by the server.
    const currentSession = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: bearer(token)
    });
    expect(currentSession.statusCode, currentSession.body).toBe(200);

    const stored = await pool.query<{
      phone: string;
      status: string;
      display_name: string | null;
      phone_verified_at: Date | null;
      deleted_at: Date | null;
    }>(
      `SELECT phone, status, display_name, phone_verified_at, deleted_at
       FROM users WHERE id = $1`,
      [userId]
    );
    expect(stored.rows[0]).toMatchObject({
      phone,
      status: "deletion_pending"
    });
    expect(stored.rows[0]?.deleted_at).toBeNull();

    const cancelledOrder = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(cancelledOrder.rows[0]?.status).toBe("cancelled");

    const requestMetadata = await pool.query<{
      requested_ip: string | null;
      requested_user_agent: string | null;
    }>(
      `SELECT requested_ip, requested_user_agent
       FROM account_deletion_requests WHERE user_id = $1`,
      [userId]
    );
    expect(requestMetadata.rows[0]).toMatchObject({
      requested_ip: "203.0.113.10",
      requested_user_agent: "Soma deletion integration test"
    });

    await pool.query(
      `UPDATE account_deletion_requests SET finalize_at = now() - interval '1 second'
       WHERE user_id = $1`,
      [userId]
    );
    await finalizeDueSomaAccountDeletions(pool);

    const finalized = await pool.query<{
      phone: string;
      status: string;
      display_name: string | null;
      phone_verified_at: Date | null;
      deleted_at: Date | null;
    }>(
      `SELECT phone, status, display_name, phone_verified_at, deleted_at
       FROM users WHERE id = $1`,
      [userId]
    );
    expect(finalized.rows[0]).toMatchObject({
      phone: `deleted:${userId}`,
      status: "deleted",
      display_name: null,
      phone_verified_at: null
    });
    expect(finalized.rows[0]?.deleted_at).toBeInstanceOf(Date);

    const clearedRequestMetadata = await pool.query<{
      requested_ip: string | null;
      requested_user_agent: string | null;
    }>(
      `SELECT requested_ip, requested_user_agent
       FROM account_deletion_requests WHERE user_id = $1`,
      [userId]
    );
    expect(clearedRequestMetadata.rows[0]).toEqual({
      requested_ip: null,
      requested_user_agent: null
    });

    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(balance.rows[0]?.balance).toBe("0");

    const sessions = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM auth_sessions WHERE user_id = $1",
      [userId]
    );
    const devices = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM devices WHERE user_id = $1",
      [userId]
    );
    const verifications = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM phone_verifications WHERE phone = $1",
      [phone]
    );
    expect(sessions.rows[0]?.count).toBe("0");
    expect(devices.rows[0]?.count).toBe("0");
    expect(verifications.rows[0]?.count).toBe("0");

    const ledger = await pool.query<{ entry_type: string; amount: string; balance_after: string }>(
      `SELECT entry_type, amount, balance_after FROM credit_ledger
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    expect(ledger.rows[0]).toEqual({
      entry_type: "account_deletion_forfeiture",
      amount: "-500",
      balance_after: "0"
    });

    const deletionReceipt = await pool.query<{ id: string | null; finalized_at: Date | null }>(
      `SELECT r.deletion_id AS id, r.finalized_at
       FROM account_deletion_requests r WHERE r.user_id = $1`,
      [userId]
    );
    expect(deletionReceipt.rows[0]?.id).toEqual(expect.any(String));
    expect(deletionReceipt.rows[0]?.finalized_at).toBeInstanceOf(Date);

    const codeRequest = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/code",
      payload: { phone }
    });
    expect(codeRequest.statusCode, codeRequest.body).toBe(202);
    const code = sms.latestCode(phone);
    const reRegister = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/verify",
      payload: {
        phone,
        code,
        device: { deviceKey: "new-device", platform: "windows" }
      }
    });
    expect(reRegister.statusCode, reRegister.body).toBe(200);
    const newAccount = reRegister.json() as {
      user: { id: string };
      isNewUser: boolean;
      trialPointsGranted: number;
    };
    expect(newAccount.isNewUser).toBe(true);
    expect(newAccount.user.id).not.toBe(userId);
    expect(newAccount.trialPointsGranted).toBe(0);
    const newTrial = await pool.query(
      "SELECT id FROM trial_grants WHERE user_id = $1",
      [newAccount.user.id]
    );
    expect(newTrial.rows).toHaveLength(0);
  });

  it("does not advance last_login_at or consume the code when a banned account signs in", async () => {
    const phone = "+8613800000117";
    const userId = await insertTestUser(pool, { phone, status: "banned" });

    const codeRequest = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/code",
      payload: { phone }
    });
    expect(codeRequest.statusCode, codeRequest.body).toBe(202);

    const verify = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/verify",
      payload: {
        phone,
        code: sms.latestCode(phone),
        device: { deviceKey: "banned-device", platform: "windows" }
      }
    });
    expect(verify.statusCode, verify.body).toBe(403);
    expect((verify.json() as { error: { code: string } }).error.code).toBe("account_banned");

    const user = await pool.query<{ last_login_at: Date | null }>(
      "SELECT last_login_at FROM users WHERE id = $1",
      [userId]
    );
    expect(user.rows[0]?.last_login_at).toBeNull();

    const verification = await pool.query<{ consumed_at: Date | null }>(
      `SELECT consumed_at FROM phone_verifications
       WHERE phone = $1 ORDER BY created_at DESC LIMIT 1`,
      [phone]
    );
    expect(verification.rows[0]?.consumed_at).toBeNull();
  });

  it("does not let a re-registered phone redeem the same invite again", async () => {
    const inviterId = await insertTestUser(pool, { phone: "+8613800000118" });
    const inviteCode = `REUSE${randomUUID().slice(0, 8).toUpperCase()}`;
    const invite = await pool.query<{ id: string }>(
      `INSERT INTO invite_codes (code, inviter_user_id, invitee_reward_points, inviter_reward_points)
       VALUES ($1, $2, 300, 700) RETURNING id`,
      [inviteCode, inviterId]
    );

    const phone = "+8613800000119";
    const userId = await insertTestUser(pool, { phone });
    const token = await insertUserSession(pool, userId);
    const first = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { code: inviteCode }
    });
    expect(first.statusCode, first.body).toBe(201);
    const redemption = await pool.query<{ invitee_phone_hash: string | null }>(
      "SELECT invitee_phone_hash FROM invite_redemptions WHERE invitee_user_id = $1",
      [userId]
    );
    expect(redemption.rows[0]?.invitee_phone_hash).toEqual(expect.any(String));

    const deletionCode = await requestDeletionCode(token, phone);
    const requested = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code: deletionCode }
    });
    expect(requested.statusCode, requested.body).toBe(202);
    await pool.query(
      `UPDATE account_deletion_requests SET finalize_at = now() - interval '1 second'
       WHERE user_id = $1`,
      [userId]
    );
    await finalizeDueSomaAccountDeletions(pool);

    const codeRequest = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/code",
      payload: { phone }
    });
    expect(codeRequest.statusCode, codeRequest.body).toBe(202);
    const reRegister = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/verify",
      payload: {
        phone,
        code: sms.latestCode(phone),
        device: { deviceKey: "invite-reuse-device", platform: "windows" }
      }
    });
    expect(reRegister.statusCode, reRegister.body).toBe(200);
    const newAccount = reRegister.json() as {
      token: string;
      user: { id: string };
      trialPointsGranted: number;
    };
    expect(newAccount.user.id).not.toBe(userId);
    expect(newAccount.trialPointsGranted).toBe(0);

    const reRedeem = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(newAccount.token), "idempotency-key": randomUUID() },
      payload: { code: inviteCode }
    });
    expect(reRedeem.statusCode, reRedeem.body).toBe(409);
    expect((reRedeem.json() as { error: { code: string } }).error.code).toBe(
      "invite_already_redeemed"
    );
    const redemptions = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM invite_redemptions WHERE invite_code_id = $1",
      [invite.rows[0]?.id]
    );
    expect(redemptions.rows[0]?.count).toBe("1");
  });

  it("enforces one trial grant and one invite redemption per phone hash", async () => {
    const phoneHash = `phone-hash-${randomUUID()}`;
    const firstTrialUser = await insertTestUser(pool, { phone: "+8613800000120" });
    const secondTrialUser = await insertTestUser(pool, { phone: "+8613800000121" });

    await pool.query(
      `INSERT INTO trial_grants (user_id, points_granted, points_remaining, expires_at, phone_hash)
       VALUES ($1, 100, 100, now() + interval '1 day', $2)`,
      [firstTrialUser, phoneHash]
    );
    await expect(
      pool.query(
        `INSERT INTO trial_grants (user_id, points_granted, points_remaining, expires_at, phone_hash)
         VALUES ($1, 100, 100, now() + interval '1 day', $2)`,
        [secondTrialUser, phoneHash]
      )
    ).rejects.toMatchObject({ code: "23505" });

    const inviter = await insertTestUser(pool, { phone: "+8613800000122" });
    const firstInvitee = await insertTestUser(pool, { phone: "+8613800000123" });
    const secondInvitee = await insertTestUser(pool, { phone: "+8613800000124" });
    const invite = await pool.query<{ id: string }>(
      `INSERT INTO invite_codes (code, inviter_user_id)
       VALUES ($1, $2) RETURNING id`,
      [`UNIQUE${randomUUID().slice(0, 8).toUpperCase()}`, inviter]
    );

    await pool.query(
      `INSERT INTO invite_redemptions (invite_code_id, invitee_user_id, invitee_phone_hash)
       VALUES ($1, $2, $3)`,
      [invite.rows[0]?.id, firstInvitee, phoneHash]
    );
    await expect(
      pool.query(
        `INSERT INTO invite_redemptions (invite_code_id, invitee_user_id, invitee_phone_hash)
         VALUES ($1, $2, $3)`,
        [invite.rows[0]?.id, secondInvitee, phoneHash]
      )
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("lets a signed-in user cancel a pending deletion during the grace window", async () => {
    const phone = "+8613800000110";
    const userId = await insertTestUser(pool, { phone, balance: 300n });
    const token = await insertUserSession(pool, userId);
    const code = await requestDeletionCode(token, phone);

    const requested = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code }
    });
    expect(requested.statusCode, requested.body).toBe(202);

    const pending = await app.inject({
      method: "GET",
      url: "/v1/me/delete",
      headers: bearer(token)
    });
    expect(pending.statusCode, pending.body).toBe(200);
    expect(pending.json()).toMatchObject({ deletion: { status: "pending" } });

    const cancelled = await app.inject({
      method: "POST",
      url: "/v1/me/delete/cancel",
      headers: { ...bearer(token), "idempotency-key": randomUUID() }
    });
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect(cancelled.json()).toMatchObject({ deletion: { status: "cancelled" } });

    const user = await pool.query<{ status: string }>("SELECT status FROM users WHERE id = $1", [
      userId
    ]);
    expect(user.rows[0]?.status).toBe("active");
    const account = await pool.query<{
      balance: string;
      model_access_blocked_at: Date | null;
      model_access_block_reason: string | null;
    }>(
      `SELECT balance, model_access_blocked_at, model_access_block_reason
       FROM credit_accounts WHERE user_id = $1`,
      [userId]
    );
    expect(account.rows[0]).toMatchObject({
      balance: "300",
      model_access_blocked_at: null,
      model_access_block_reason: null
    });

    const session = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: bearer(token)
    });
    expect(session.statusCode, session.body).toBe(200);
  });

  it("does not let an admin unban cancel a pending account deletion", async () => {
    const phone = "+8613800000111";
    const userId = await insertTestUser(pool, { phone });
    const token = await insertUserSession(pool, userId);
    const code = await requestDeletionCode(token, phone);

    const requested = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code }
    });
    expect(requested.statusCode, requested.body).toBe(202);

    const unban = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/unban`,
      headers: adminHeaders(),
      payload: { reason: "support attempted to unban a deletion-pending user" }
    });
    expect(unban.statusCode, unban.body).toBe(409);
    expect((unban.json() as { error: { code: string } }).error.code).toBe(
      "account_deletion_pending"
    );

    const user = await pool.query<{ status: string }>("SELECT status FROM users WHERE id = $1", [
      userId
    ]);
    expect(user.rows[0]?.status).toBe("deletion_pending");
    const deletion = await pool.query<{ cancelled_at: Date | null }>(
      "SELECT cancelled_at FROM account_deletion_requests WHERE user_id = $1",
      [userId]
    );
    expect(deletion.rows[0]?.cancelled_at).toBeNull();
  });

  it("does not grant credit or case access when payment arrives after deletion", async () => {
    const phone = "+8613800000104";
    const userId = await insertTestUser(pool, { phone, balance: 0n });
    const token = await insertUserSession(pool, userId);
    const packageId = await insertPackage(`LATE_${randomUUID().slice(0, 8).toUpperCase()}`);
    const order = await insertOrder(userId, packageId);
    const code = await requestDeletionCode(token, phone);

    const deletion = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code }
    });
    expect(deletion.statusCode, deletion.body).toBe(202);

    const callback = await app.inject({
      method: "POST",
      url: "/v1/webhooks/wechat/pay",
      payload: {
        providerEventId: randomUUID(),
        kind: "payment_succeeded",
        orderNo: order.orderNo,
        amountCents: order.amountCents,
        providerTransactionId: `late-${randomUUID()}`
      }
    });
    expect(callback.statusCode, callback.body).toBe(200);

    const event = await pool.query<{ processing_status: string }>(
      "SELECT processing_status FROM payment_events WHERE order_id = $1 ORDER BY received_at DESC LIMIT 1",
      [order.id]
    );
    expect(event.rows[0]?.processing_status).toBe("review_required");

    const storedOrder = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(storedOrder.rows[0]?.status).toBe("refund_review");

    const refund = await app.inject({
      method: "POST",
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(),
      payload: {
        reason: "Payment arrived after the account was deleted.",
        externalRefundReference: `wx-refund-${randomUUID()}`,
        externalRefundConfirmed: true,
        refundAmountCents: order.amountCents,
        reversePoints: false,
        revokeEntitlement: false
      }
    });
    expect(refund.statusCode, refund.body).toBe(200);
    const refundedOrder = await pool.query<{ status: string; refunded_amount_cents: string }>(
      "SELECT status, refunded_amount_cents FROM orders WHERE id = $1",
      [order.id]
    );
    expect(refundedOrder.rows[0]).toEqual({ status: "refunded", refunded_amount_cents: "100" });

    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(balance.rows[0]?.balance).toBe("0");

    const recharges = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM credit_ledger WHERE user_id = $1 AND entry_type = 'recharge'",
      [userId]
    );
    expect(recharges.rows[0]?.count).toBe("0");
  });

  it("refuses account deletion while a model call is in flight", async () => {
    const phone = "+8613800000105";
    const userId = await insertTestUser(pool, { phone, balance: 500n });
    const token = await insertUserSession(pool, userId);
    const code = await requestDeletionCode(token, phone);
    const modelKey = `deletion-in-flight-${randomUUID()}`;
    const price = await pool.query<{ id: string }>(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million
       ) VALUES ($1, $1, 1000, 0, 0) RETURNING id`,
      [modelKey]
    );
    const modelPriceId = price.rows[0]?.id;
    if (!modelPriceId) throw new Error("Model price insert failed.");
    await pool.query(
      `INSERT INTO usage_reservations (
         user_id, model_price_id, model_key, reserved_points, price_snapshot,
         status, idempotency_key, expires_at
       ) VALUES ($1, $2, $3, 200, '{}'::jsonb, 'in_flight', $4, now() + interval '1 hour')`,
      [userId, modelPriceId, modelKey, `deletion-in-flight-${randomUUID()}`]
    );

    const deletion = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code }
    });
    expect(deletion.statusCode, deletion.body).toBe(409);
    expect((deletion.json() as { error: { code: string } }).error.code).toBe(
      "account_has_active_model_call"
    );

    const reservation = await pool.query<{ status: string }>(
      "SELECT status FROM usage_reservations WHERE user_id = $1",
      [userId]
    );
    expect(reservation.rows[0]?.status).toBe("in_flight");

    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(balance.rows[0]?.balance).toBe("500");
    const user = await pool.query<{ status: string }>("SELECT status FROM users WHERE id = $1", [
      userId
    ]);
    expect(user.rows[0]?.status).toBe("active");
  });

  it("keeps an expired in-flight call pending so account deletion cannot discard it", async () => {
    const phone = "+8613800000116";
    const userId = await insertTestUser(pool, { phone, balance: 500n });
    const token = await insertUserSession(pool, userId);
    const code = await requestDeletionCode(token, phone);
    const modelKey = `deletion-in-flight-expired-${randomUUID()}`;
    const price = await pool.query<{ id: string }>(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million
       ) VALUES ($1, $1, 1000, 0, 0) RETURNING id`,
      [modelKey]
    );
    const modelPriceId = price.rows[0]?.id;
    if (!modelPriceId) throw new Error("Model price insert failed.");
    await pool.query(
      `INSERT INTO usage_reservations (
         user_id, model_price_id, model_key, reserved_points, price_snapshot,
         status, idempotency_key, expires_at
       ) VALUES ($1, $2, $3, 200, '{}'::jsonb, 'in_flight', $4,
                 now() - interval '1 second')`,
      [userId, modelPriceId, modelKey, `deletion-in-flight-expired-${randomUUID()}`]
    );

    const sweep = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-reservations/expire-stale",
      headers: {
        "x-internal-token": config.internalApiToken!,
        "idempotency-key": randomUUID()
      },
      payload: { userId }
    });
    expect(sweep.statusCode, sweep.body).toBe(200);
    expect(sweep.json().expired).toMatchObject({
      expiredCount: 0,
      reviewRequiredCount: 1,
      reviewRequiredPoints: 200
    });

    const deletion = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code }
    });
    expect(deletion.statusCode, deletion.body).toBe(409);
    expect((deletion.json() as { error: { code: string } }).error.code).toBe(
      "account_has_pending_settlement"
    );

    const reservation = await pool.query<{ status: string; settlement_error: string | null }>(
      "SELECT status, settlement_error FROM usage_reservations WHERE user_id = $1",
      [userId]
    );
    expect(reservation.rows[0]).toEqual({
      status: "pending_settlement",
      settlement_error: "in_flight_expired_without_usage"
    });
    const user = await pool.query<{ status: string }>("SELECT status FROM users WHERE id = $1", [
      userId
    ]);
    expect(user.rows[0]?.status).toBe("active");
  });

  it("releases unused reservations before forfeiting points on account deletion", async () => {
    const phone = "+8613800000108";
    const userId = await insertTestUser(pool, { phone, balance: 500n });
    const token = await insertUserSession(pool, userId);
    const code = await requestDeletionCode(token, phone);
    const modelKey = `deletion-reserved-${randomUUID()}`;
    const price = await pool.query<{ id: string }>(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million
       ) VALUES ($1, $1, 1000, 0, 0) RETURNING id`,
      [modelKey]
    );
    const modelPriceId = price.rows[0]?.id;
    if (!modelPriceId) throw new Error("Model price insert failed.");
    await pool.query(
      `INSERT INTO usage_reservations (
         user_id, model_price_id, model_key, reserved_points, price_snapshot,
         status, idempotency_key, expires_at
       ) VALUES ($1, $2, $3, 200, '{}'::jsonb, 'reserved', $4, now() + interval '1 hour')`,
      [userId, modelPriceId, modelKey, `deletion-reserved-${randomUUID()}`]
    );

    const deletion = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code }
    });
    expect(deletion.statusCode, deletion.body).toBe(202);
    expect(
      (deletion.json() as { deletion: { forfeitedPoints: number } }).deletion.forfeitedPoints
    ).toBe(500);

    await pool.query(
      `UPDATE account_deletion_requests SET finalize_at = now() - interval '1 second'
       WHERE user_id = $1`,
      [userId]
    );
    await finalizeDueSomaAccountDeletions(pool);

    const reservation = await pool.query<{
      status: string;
      release_reason: string | null;
      released_at: Date | null;
    }>("SELECT status, release_reason, released_at FROM usage_reservations WHERE user_id = $1", [
      userId
    ]);
    expect(reservation.rows[0]).toMatchObject({
      status: "released",
      release_reason: "account_deletion"
    });
    expect(reservation.rows[0]?.released_at).toBeInstanceOf(Date);
    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(balance.rows[0]?.balance).toBe("0");
  });

  it("refuses account deletion while a completed model call awaits settlement", async () => {
    const phone = "+8613800000107";
    const userId = await insertTestUser(pool, { phone, balance: 500n });
    const token = await insertUserSession(pool, userId);
    const code = await requestDeletionCode(token, phone);
    const modelKey = `deletion-pending-${randomUUID()}`;
    const price = await pool.query<{ id: string }>(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million
       ) VALUES ($1, $1, 1000, 0, 0) RETURNING id`,
      [modelKey]
    );
    const modelPriceId = price.rows[0]?.id;
    if (!modelPriceId) throw new Error("Model price insert failed.");
    await pool.query(
      `INSERT INTO usage_reservations (
         user_id, model_price_id, model_key, reserved_points, price_snapshot,
         status, idempotency_key, expires_at
       ) VALUES ($1, $2, $3, 200, '{}'::jsonb, 'pending_settlement', $4,
                 now() + interval '1 hour')`,
      [userId, modelPriceId, modelKey, `deletion-pending-${randomUUID()}`]
    );

    const deletion = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(token), "idempotency-key": randomUUID() },
      payload: { confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION, code }
    });

    expect(deletion.statusCode, deletion.body).toBe(409);
    expect((deletion.json() as { error: { code: string } }).error.code).toBe(
      "account_has_pending_settlement"
    );
    const user = await pool.query<{ status: string }>("SELECT status FROM users WHERE id = $1", [
      userId
    ]);
    expect(user.rows[0]?.status).toBe("active");
    const reservation = await pool.query<{ status: string }>(
      "SELECT status FROM usage_reservations WHERE user_id = $1",
      [userId]
    );
    expect(reservation.rows[0]?.status).toBe("pending_settlement");
    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(balance.rows[0]?.balance).toBe("500");
  });

  it("lists devices without keys, revokes one device's sessions, and revokes other sessions", async () => {
    const userId = await insertTestUser(pool, { phone: "+8613800000106", balance: 0n });
    const lostDeviceId = await insertDevice(userId, "lost-device-a");
    const lostToken = await insertUserSession(pool, userId, "lost-device-a");
    const currentDeviceId = await insertDevice(userId, "current-device-b");
    const currentToken = await insertUserSession(pool, userId, "current-device-b");
    const extraToken = await insertUserSession(pool, userId, "current-device-b");

    const listed = await app.inject({
      method: "GET",
      url: "/v1/me/devices",
      headers: bearer(currentToken)
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const devices = (listed.json() as {
      items: Array<{ id: string; activeSessionCount: number; deviceKey?: string }>;
    }).items;
    expect(devices).toHaveLength(2);
    expect(devices.every((device) => !("deviceKey" in device))).toBe(true);
    expect(devices.find((device) => device.id === lostDeviceId)?.activeSessionCount).toBe(1);
    expect(devices.find((device) => device.id === currentDeviceId)?.activeSessionCount).toBe(2);

    const revoked = await app.inject({
      method: "POST",
      url: `/v1/me/devices/${lostDeviceId}/revoke`,
      headers: { ...bearer(currentToken), "idempotency-key": randomUUID() }
    });
    expect(revoked.statusCode, revoked.body).toBe(200);
    expect(revoked.json()).toMatchObject({
      revocation: { deviceId: lostDeviceId, revokedSessions: 1, alreadyRevoked: false }
    });

    const lostSession = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: bearer(lostToken)
    });
    expect(lostSession.statusCode).toBe(401);

    const remaining = await app.inject({
      method: "GET",
      url: "/v1/me/devices",
      headers: bearer(currentToken)
    });
    expect(remaining.statusCode, remaining.body).toBe(200);
    expect(
      (remaining.json() as { items: Array<{ id: string; activeSessionCount: number }> }).items.find(
        (device) => device.id === lostDeviceId
      )?.activeSessionCount
    ).toBe(0);

    const revokeOthers = await app.inject({
      method: "POST",
      url: "/v1/me/sessions/revoke-others",
      headers: { ...bearer(currentToken), "idempotency-key": randomUUID() }
    });
    expect(revokeOthers.statusCode, revokeOthers.body).toBe(200);
    expect(revokeOthers.json()).toMatchObject({ revokedSessions: 1 });

    const extraSession = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: bearer(extraToken)
    });
    expect(extraSession.statusCode).toBe(401);
    const currentSession = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: bearer(currentToken)
    });
    expect(currentSession.statusCode, currentSession.body).toBe(200);
  });

  it("lets administrators delete once, replay the receipt safely, and blocks restoring a deleted account", async () => {
    const phone = "+8613800000115";
    const userId = await insertTestUser(pool, { phone, balance: 0n });

    const first = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/delete`,
      headers: adminHeaders(),
      payload: { reason: "user requested deletion through support" }
    });
    expect(first.statusCode, first.body).toBe(200);
    const firstDeletion = (first.json() as { deletion: { deletionId: string; alreadyDeleted: boolean } }).deletion;
    expect(firstDeletion.alreadyDeleted).toBe(false);

    const replay = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/delete`,
      headers: adminHeaders(),
      payload: { reason: "user requested deletion through support" }
    });
    expect(replay.statusCode, replay.body).toBe(200);
    const replayedDeletion = (replay.json() as { deletion: { deletionId: string; alreadyDeleted: boolean } }).deletion;
    expect(replayedDeletion.deletionId).toBe(firstDeletion.deletionId);
    expect(replayedDeletion.alreadyDeleted).toBe(true);

    const restore = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/unban`,
      headers: adminHeaders(),
      payload: { reason: "attempt to restore" }
    });
    expect(restore.statusCode).toBe(409);
    expect(restore.json().error.code).toBe("account_deleted");

    const detail = await app.inject({
      method: "GET",
      url: `/v1/admin/users/${userId}`,
      headers: bearer(adminToken)
    });
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json()).toMatchObject({
      user: { id: userId, status: "deleted", phone: `deleted:${userId}` },
      deletion: { id: firstDeletion.deletionId }
    });

    const audit = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs
       WHERE resource_type = 'user' AND resource_id = $1 AND action IN ('user.delete', 'user.delete_replay')
       ORDER BY created_at ASC`,
      [userId]
    );
    expect(audit.rows.map((row) => row.action)).toEqual(["user.delete", "user.delete_replay"]);
  });
});
