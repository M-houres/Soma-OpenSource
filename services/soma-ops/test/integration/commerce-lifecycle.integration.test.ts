import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { createPool } from "../../src/db/pool.js";
import {
  SOMA_PRIVACY_VERSION,
  SOMA_TERMS_VERSION,
  getLatestTermsAcceptance
} from "../../src/services/terms-service.js";
import {
  FakePaymentProvider,
  CapturingSmsSender,
  bearer,
  createTestConfig,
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

interface TestOrder {
  id: string;
  orderNo: string;
}

async function insertPackage(priceCents = 100, points = 200): Promise<string> {
  const code = `PKG_${randomUUID().slice(0, 8).toUpperCase()}`;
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
  status: "pending_payment" | "payment_created" | "paid" = "pending_payment"
): Promise<TestOrder> {
  const orderNo = `SO${randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`;
  const paid = status === "paid";
  const result = await pool.query<{ id: string }>(
    `INSERT INTO orders (
       order_no, user_id, kind, credit_package_id, status, amount_cents,
       points_to_grant, points_granted, payment_provider, idempotency_key,
       expires_at, paid_at, metadata
     ) VALUES ($1, $2, 'credit_package', $3, $4, 100, 200, $5, 'test_payment', $6,
               now() + interval '1 hour', $7, '{}'::jsonb)
     RETURNING id`,
    [orderNo, userId, packageId, status, paid ? 200 : 0, `order-${randomUUID()}`, paid ? new Date() : null]
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Test order insert failed.");
  return { id, orderNo };
}

function userHeaders(token: string): Record<string, string> {
  return { ...bearer(token), "idempotency-key": randomUUID() };
}

function adminHeaders(): Record<string, string> {
  return { ...bearer(adminToken), "idempotency-key": randomUUID() };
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
    email: "commerce-admin@soma.test",
    password: "commerce-admin-password-123",
    role: "super_admin"
  });
  adminToken = await insertAdminSession(pool, adminId);
});

afterAll(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
});

describe("Soma commerce lifecycle", () => {
  it("records the accepted terms and privacy versions during phone sign-in", async () => {
    const phone = "+8613900000201";
    const codeResponse = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/code",
      payload: { phone }
    });
    expect(codeResponse.statusCode, codeResponse.body).toBe(202);

    const verifyResponse = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/verify",
      payload: {
        phone,
        code: sms.latestCode(phone),
        termsVersion: SOMA_TERMS_VERSION,
        privacyVersion: SOMA_PRIVACY_VERSION
      }
    });
    expect(verifyResponse.statusCode, verifyResponse.body).toBe(200);
    const userId = (verifyResponse.json() as { user: { id: string } }).user.id;

    await expect(getLatestTermsAcceptance(pool, userId)).resolves.toMatchObject({
      termsVersion: SOMA_TERMS_VERSION,
      privacyVersion: SOMA_PRIVACY_VERSION
    });
    const evidence = await pool.query<{ source: string; user_agent: string | null }>(
      "SELECT source, user_agent FROM terms_acceptances WHERE user_id = $1",
      [userId]
    );
    expect(evidence.rows[0]?.source).toBe("desktop_sign_in");
  });

  it("lets a user cancel an unpaid order and refuses to cancel it twice", async () => {
    const userId = await insertTestUser(pool, { phone: "+8613900000202" });
    const token = await insertUserSession(pool, userId);
    const packageId = await insertPackage();
    const order = await insertOrder(userId, packageId, "payment_created");

    const cancelled = await app.inject({
      method: "POST",
      url: `/v1/me/orders/${order.id}/cancel`,
      headers: userHeaders(token)
    });
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect(cancelled.json().order.status).toBe("cancelled");
    expect(payment.closedPayments).toContain(order.orderNo);

    const again = await app.inject({
      method: "POST",
      url: `/v1/me/orders/${order.id}/cancel`,
      headers: userHeaders(token)
    });
    expect(again.statusCode, again.body).toBe(409);
  });

  it("carries a user refund request through admin approval and the channel refund", async () => {
    const userId = await insertTestUser(pool, { phone: "+8613900000203" });
    const token = await insertUserSession(pool, userId);
    const packageId = await insertPackage();
    const order = await insertOrder(userId, packageId, "paid");

    const eligibility = await app.inject({
      method: "GET",
      url: `/v1/me/orders/${order.id}/refund`,
      headers: bearer(token)
    });
    expect(eligibility.statusCode, eligibility.body).toBe(200);
    expect(eligibility.json().eligibility).toMatchObject({ eligible: true, amountCents: 100 });

    const requested = await app.inject({
      method: "POST",
      url: `/v1/me/orders/${order.id}/refund`,
      headers: userHeaders(token),
      payload: { reason: "The plan changed and the credits are unused." }
    });
    expect(requested.statusCode, requested.body).toBe(201);
    const refundId = requested.json().refund.id as string;
    expect(requested.json().refund.status).toBe("pending");

    const duplicate = await app.inject({
      method: "POST",
      url: `/v1/me/orders/${order.id}/refund`,
      headers: userHeaders(token),
      payload: { reason: "The plan changed and the credits are unused." }
    });
    expect(duplicate.statusCode, duplicate.body).toBe(409);

    const queue = await app.inject({
      method: "GET",
      url: "/v1/admin/refunds?status=pending",
      headers: bearer(adminToken)
    });
    expect(queue.statusCode, queue.body).toBe(200);
    expect((queue.json().items as Array<{ id: string }>).map((item) => item.id)).toContain(refundId);

    const approved = await app.inject({
      method: "POST",
      url: `/v1/admin/refunds/${refundId}/decision`,
      headers: adminHeaders(),
      payload: { decision: "approved", note: "Approved within the 7-day window." }
    });
    expect(approved.statusCode, approved.body).toBe(200);
    expect(approved.json().refund.status).toBe("approved");

    const refunded = await app.inject({
      method: "POST",
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(),
      payload: {
        reason: "Refund completed in the payment console.",
        externalRefundReference: `wx-refund-${randomUUID()}`,
        externalRefundConfirmed: true,
        reversePoints: false,
        revokeEntitlement: false
      }
    });
    expect(refunded.statusCode, refunded.body).toBe(200);
    expect(refunded.json().status).toBe("refunded");

    const mine = await app.inject({
      method: "GET",
      url: "/v1/me/refunds",
      headers: bearer(token)
    });
    expect(mine.statusCode, mine.body).toBe(200);
    const completed = (mine.json().items as Array<{ id: string; status: string; refundId: string | null }>).find(
      (item) => item.id === refundId
    );
    expect(completed?.status).toBe("completed");
    expect(completed?.refundId).toBeTruthy();
  });

  it("records an invoice request and exposes the issued invoice number", async () => {
    const userId = await insertTestUser(pool, { phone: "+8613900000204" });
    const token = await insertUserSession(pool, userId);
    const packageId = await insertPackage();
    const order = await insertOrder(userId, packageId, "paid");

    const requested = await app.inject({
      method: "POST",
      url: `/v1/me/orders/${order.id}/invoice`,
      headers: userHeaders(token),
      payload: {
        invoiceType: "company",
        title: "Shanghai Example Research Co., Ltd.",
        taxId: "91310000MA1FL0XXXX",
        email: "finance@example.com",
        note: "Please send the PDF invoice."
      }
    });
    expect(requested.statusCode, requested.body).toBe(201);
    const invoiceId = requested.json().invoice.id as string;
    expect(requested.json().invoice.status).toBe("pending");

    const withoutNumber = await app.inject({
      method: "POST",
      url: `/v1/admin/invoices/${invoiceId}/decision`,
      headers: adminHeaders(),
      payload: { decision: "issued" }
    });
    expect(withoutNumber.statusCode, withoutNumber.body).toBe(400);

    const issued = await app.inject({
      method: "POST",
      url: `/v1/admin/invoices/${invoiceId}/decision`,
      headers: adminHeaders(),
      payload: { decision: "issued", invoiceNumber: "INV-2026-000123" }
    });
    expect(issued.statusCode, issued.body).toBe(200);
    expect(issued.json().invoice.status).toBe("issued");

    const mine = await app.inject({
      method: "GET",
      url: "/v1/me/invoices",
      headers: bearer(token)
    });
    expect(mine.statusCode, mine.body).toBe(200);
    expect(
      (mine.json().items as Array<{ id: string; invoiceNumber: string | null }>).find(
        (item) => item.id === invoiceId
      )?.invoiceNumber
    ).toBe("INV-2026-000123");
  });
});
