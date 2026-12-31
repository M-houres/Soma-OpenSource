import { createHash, generateKeyPairSync, randomInt, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createPool } from "../../src/db/pool.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { CreditService } from "../../src/services/credit-service.js";
import { AuthService } from "../../src/services/auth-service.js";
import {
  finalizeDueSomaAccountDeletions,
  SOMA_ACCOUNT_DELETION_CONFIRMATION
} from "../../src/services/account-lifecycle.js";
import { OrderService } from "../../src/services/order-service.js";
import { UnconfiguredPaymentProvider } from "../../src/providers/payment.js";
import { SmsDeliveryError, UnconfiguredSmsSender } from "../../src/providers/sms.js";
import { signCasePackageArtifact } from "../../../../scripts/lib/soma-case-package-signing.mjs";
import {
  somaCommerceBalanceSummarySchema,
  somaCommerceCampaignClaimResultSchema,
  somaCommerceCampaignSchema,
  somaCommerceCaseProductSchema,
  somaCommerceCreditPackageSchema,
  somaCommerceEntitlementSchema,
  somaCommerceInviteCodeSchema,
  somaCommerceInviteResultSchema,
  somaCommerceLedgerEntrySchema,
  somaCommerceOrderSchema,
  somaCommercePublicConfigSchema
} from "../../../../src/shared/soma-commerce.js";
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

type InjectResult = Awaited<ReturnType<FastifyInstance["inject"]>>;

const casePackageRoot = mkdtempSync(join(tmpdir(), "soma-ops-case-packages-"));
const casePackageSigningKeyId = "ops-integration-case-package-1";
const casePackagePublicBaseUrl = "https://soma.restin.top/v1/case-packages/";
const casePackageKeys = generateKeyPairSync("ed25519");
const casePackagePrivateKeyPem = casePackageKeys.privateKey
  .export({ format: "pem", type: "pkcs8" })
  .toString();
const casePackagePublicKeyBase64 = casePackageKeys.publicKey
  .export({ format: "der", type: "spki" })
  .toString("base64");

const config = createTestConfig({
  casePackageStorageDir: casePackageRoot,
  casePackagePublicBaseUrl,
  casePackageSigningPublicKey: casePackagePublicKeyBase64,
  casePackageSigningKeyId,
  modelGateway: {
    upstreamBaseUrl: "http://127.0.0.1:1",
    upstreamApiKey: "unused-test-upstream-key",
    upstreamName: "unused-test-upstream",
    upstreams: [
      {
        name: "unused-test-upstream",
        baseUrl: "http://127.0.0.1:1",
        apiKey: "unused-test-upstream-key",
        models: {},
        responseTimeoutMs: 1000,
        maxConcurrentRequests: 16,
        requestsPerMinute: 0,
        tokensPerMinute: 0,
        queueTimeoutMs: 15_000,
        providerCostRates: null
      }
    ],
    idleTimeoutMs: 1000,
    maxDurationMs: 1000,
    defaultMaxOutputTokens: 64,
    maxOutputTokens: 100,
    maxConcurrentRequests: 16,
    maxConcurrentRequestsPerUser: 8,
    maxQueuedRequests: 16,
    maxQueuedRequestsPerUser: 8,
    queueTimeoutMs: 1000,
    upstreamResponseTimeoutMs: 1000,
    circuitFailureThreshold: 3,
    circuitCooldownMs: 30_000,
    maxResponseBytes: 16 * 1024 * 1024,
    streamDrainTimeoutMs: 30_000,
    ipRateLimitMax: 6000
  }
});
const superAdminEmail = "admin@soma.test";
const superAdminPassword = "super-secret-password-123";

const readyPaidSalesSetting = {
  enabled: true,
  operatorLegalName: "Soma Integration Operator",
  operatorRegisteredAddress: "Integration Test Address",
  refundPolicyUrl: "https://soma.test/refunds.html",
  privacyRequestUrl: "https://soma.test/privacy-rights.html",
  disclosureReviewedAt: "2026-10-27T00:00:00.000Z",
  disclosureReviewedBy: "integration-reviewer"
};

let pool: pg.Pool;
let app: FastifyInstance;
let sms: CapturingSmsSender;
let payment: FakePaymentProvider;
let adminToken: string;

const uniquePhone = (prefix = "+8613"): string =>
  `${prefix}${Array.from({ length: 11 - prefix.replace(/\D/gu, "").length }, () =>
    randomInt(0, 10)
  ).join("")}`;

function adminHeaders(key = randomUUID()): Record<string, string> {
  return { ...bearer(adminToken), "idempotency-key": key };
}

async function createUserWithSession(
  phone: string,
  options: {
    status?: "active" | "banned";
    createdAt?: Date;
    balance?: bigint;
    deviceKey?: string;
  } = {}
): Promise<{ userId: string; token: string }> {
  const userId = await insertTestUser(pool, { phone, ...options });
  const token = await insertUserSession(pool, userId, options.deviceKey);
  return { userId, token };
}

async function balanceOf(userId: string): Promise<bigint> {
  const result = await pool.query<{ balance: string }>(
    "SELECT balance FROM credit_accounts WHERE user_id = $1",
    [userId]
  );
  return BigInt(result.rows[0]?.balance ?? "0");
}

async function insertPackage(input: {
  code: string;
  priceCents: number;
  points: number;
  paidSalesEnabled?: boolean;
}): Promise<{ id: string; priceCents: number; points: number }> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO credit_packages (code, name, price_cents, points, metadata)
     VALUES ($1, $1, $2, $3, $4::jsonb) RETURNING id`,
    [
      input.code,
      input.priceCents,
      input.points,
      JSON.stringify({ paidSalesEnabled: input.paidSalesEnabled ?? true })
    ]
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Package insert failed.");
  return { id, priceCents: input.priceCents, points: input.points };
}

async function insertPendingReservation(input: {
  userId: string;
  modelKey: string;
  reservedPoints: number;
  settlementError?: string;
}): Promise<{ id: string; modelPriceId: string }> {
  const price = await pool.query<{ id: string }>(
    `INSERT INTO model_prices (
       model_key, display_name, input_points_per_million,
       cached_input_points_per_million, output_points_per_million
     ) VALUES ($1, $1, 1000000, 0, 1000000) RETURNING id`,
    [input.modelKey]
  );
  const modelPriceId = price.rows[0]?.id;
  if (!modelPriceId) throw new Error("Model price insert failed.");
  const reservation = await pool.query<{ id: string }>(
    `INSERT INTO usage_reservations (
       user_id, model_price_id, model_key, max_input_tokens, max_cached_input_tokens,
       max_output_tokens, reserved_points, price_snapshot, status, metadata,
       idempotency_key, expires_at, settlement_error, settlement_next_attempt_at
     ) VALUES (
       $1, $2, $3, 1000, 0, 1000, $4,
       $5::jsonb, 'pending_settlement', '{}'::jsonb, $6,
       now() + interval '1 hour', $7, NULL
     ) RETURNING id`,
    [
      input.userId,
      modelPriceId,
      input.modelKey,
      input.reservedPoints,
      JSON.stringify({
        inputPointsPerMillion: 1000000,
        cachedInputPointsPerMillion: 0,
        outputPointsPerMillion: 1000000,
        costMultiplierBps: 10000,
        providerCostRates: null,
        rounding: "ceil_per_request"
      }),
      `pending:${randomUUID()}`,
      input.settlementError ?? "upstream_usage_missing"
    ]
  );
  const id = reservation.rows[0]?.id;
  if (!id) throw new Error("Usage reservation insert failed.");
  return { id, modelPriceId };
}

async function insertCaseProduct(input: {
  sku: string;
  slug: string;
  accessType: "free" | "paid";
  priceCents: number;
  withPackage?: boolean;
}): Promise<{
  id: string;
  title: string;
  slug: string;
  caseId: string;
  version: string;
  packageArtifact: {
    url: string;
    sha256: string;
    bytes: number;
    signatureBase64: string;
    signingKeyId: string;
  } | null;
}> {
  const title = `Test case ${input.sku}`;
  const result = await pool.query<{ id: string; case_id: string; version: string }>(
    `INSERT INTO case_products (sku, case_id, slug, title, access_type, price_cents, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id, case_id, version`,
    [input.sku, input.slug, input.slug, title, input.accessType, input.priceCents]
  );
  const product = result.rows[0];
  if (!product) throw new Error("Case product insert failed.");

  const packageArtifact =
    input.withPackage === false
      ? null
      : await attachSignedCasePackage({
          productId: product.id,
          caseId: product.case_id,
          version: product.version
        });

  return {
    id: product.id,
    title,
    slug: input.slug,
    caseId: product.case_id,
    version: product.version,
    packageArtifact
  };
}

async function attachSignedCasePackage(input: {
  productId: string;
  caseId: string;
  version: string;
  bytes?: Buffer;
}): Promise<{
  url: string;
  sha256: string;
  bytes: number;
  signatureBase64: string;
  signingKeyId: string;
}> {
  const bytes = input.bytes ?? Buffer.from("PK\u0003\u0004soma-ops-integration-case");
  const signed = signCasePackageArtifact({
    caseId: input.caseId,
    version: input.version,
    zipBytes: bytes,
    publicBaseUrl: casePackagePublicBaseUrl,
    signingKeyId: casePackageSigningKeyId,
    privateKeyPem: casePackagePrivateKeyPem
  });
  const artifact = signed.metadata.casePackageArtifact;
  const response = await app.inject({
    method: "POST",
    url: `/v1/admin/case-products/${input.productId}/package`,
    headers: {
      ...adminHeaders(),
      "content-type": "application/zip",
      "x-soma-package-signature": artifact.signatureBase64,
      "x-soma-package-key-id": casePackageSigningKeyId
    },
    payload: bytes
  });
  expect(response.statusCode, response.body).toBe(200);
  return artifact;
}

async function postPaymentCallback(body: Record<string, unknown>): Promise<InjectResult> {
  return app.inject({
    method: "POST",
    url: "/v1/webhooks/wechat/pay",
    payload: body
  });
}

beforeAll(async () => {
  pool = createPool(config);
  await resetDatabase(pool);
  await runMigrations(pool, resolve(process.cwd(), "migrations"));
  await runSeedFiles(pool, resolve(process.cwd(), "seeds"));
  // Migration 030 hides the case store for the public launch profile. These tests exercise the
  // enabled case-package path, so opt the isolated test database in explicitly.
  await pool.query(
    `UPDATE system_settings
     SET value = jsonb_set(value, '{caseStore}', 'true'::jsonb)
     WHERE key = 'feature_flags'`
  );
  await pool.query(
    `UPDATE system_settings
     SET value = CASE key
       WHEN 'support' THEN value || '{"email":"support@soma.test"}'::jsonb
       WHEN 'customer_service' THEN value || '{"email":"support@soma.test"}'::jsonb
       WHEN 'site' THEN value || '{"termsUrl":"https://soma.test/terms.html","privacyUrl":"https://soma.test/privacy.html"}'::jsonb
       WHEN 'paid_sales' THEN value || $1::jsonb
       ELSE value
     END
     WHERE key IN ('support', 'customer_service', 'site', 'paid_sales')`,
    [JSON.stringify(readyPaidSalesSetting)]
  );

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
    email: superAdminEmail,
    password: superAdminPassword,
    role: "super_admin"
  });
  adminToken = await insertAdminSession(pool, adminId);
});

afterAll(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
  rmSync(casePackageRoot, { recursive: true, force: true });
});

describe("Soma ops PostgreSQL integration", () => {
  it("reports real health and zero-valued dashboard aggregates", async () => {
    const health = await app.inject({ method: "GET", url: "/healthz" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: "ok", database: "ok" });

    const dashboard = await app.inject({
      method: "GET",
      url: "/v1/admin/dashboard",
      headers: bearer(adminToken)
    });
    expect(dashboard.statusCode).toBe(200);
    expect(dashboard.json().metrics).toMatchObject({
      users_total: 0,
      orders_total: 0,
      orders_paid: 0,
      revenue_cents_30d: 0,
      refunded_cents_30d: 0,
      points_outstanding: 0,
      active_case_entitlements: 0,
      payment_events_24h: 0,
      payment_events_attention_24h: 0,
      unverified_payment_events_24h: 0,
      orders_reconcile_due: 0,
      orders_reconcile_overdue: 0,
      payment_failed_orders_24h: 0,
      sms_sent_24h: 0,
      sms_failed_24h: 0
    });
  });

  it("includes legacy refunded orders in dashboard and economics refund totals", async () => {
    const user = await createUserWithSession(uniquePhone("+86135"));
    const pkg = await insertPackage({
      code: `LEGACY_REFUND_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 2_900,
      points: 29_000
    });
    const order = await pool.query<{ id: string }>(
      `INSERT INTO orders (
         order_no, user_id, kind, credit_package_id, status, amount_cents,
         currency, points_to_grant, payment_provider, idempotency_key, expires_at,
         paid_at, refunded_at
       ) VALUES ($1, $2, 'credit_package', $3, 'refunded', 2900, 'CNY', 29000,
                 'test_payment', $4, now() + interval '1 hour', now(), now())
       RETURNING id`,
      [
        `SO${randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`,
        user.userId,
        pkg.id,
        `legacy-refund-${randomUUID()}`
      ]
    );
    const orderId = order.rows[0]?.id;
    if (!orderId) throw new Error("Legacy refund order insert failed.");

    try {
      const dashboard = await app.inject({
        method: "GET",
        url: "/v1/admin/dashboard",
        headers: bearer(adminToken)
      });
      expect(dashboard.statusCode, dashboard.body).toBe(200);
      expect(dashboard.json().metrics).toMatchObject({
        orders_paid: 0,
        revenue_cents_30d: 2_900,
        refunded_cents_30d: 2_900,
        legacy_refund_orders_30d: 1
      });

      const economics = await app.inject({
        method: "GET",
        url: "/v1/admin/model-economics",
        headers: bearer(adminToken)
      });
      expect(economics.statusCode, economics.body).toBe(200);
      expect(economics.json().cash).toMatchObject({
        grossRevenueCents: 2_900,
        refundedCents: 2_900,
        netRevenueCents: 0
      });
    } finally {
      await pool.query("DELETE FROM orders WHERE id = $1", [orderId]);
      await pool.query("DELETE FROM credit_accounts WHERE user_id = $1", [user.userId]);
      await pool.query("DELETE FROM users WHERE id = $1", [user.userId]);
      await pool.query("DELETE FROM credit_packages WHERE id = $1", [pkg.id]);
    }
  });

  it("reports model economics with explicit cost coverage and no trial-point revenue", async () => {
    const modelKey = `economics-${randomUUID()}`;
    const user = await createUserWithSession(uniquePhone("+86135"), { balance: 1_000n });
    const price = await pool.query<{ id: string }>(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million
       ) VALUES ($1, $1, 1000, 0, 0) RETURNING id`,
      [modelKey]
    );
    const modelPriceId = price.rows[0]?.id;
    if (!modelPriceId) throw new Error("Model price insert failed.");
    const usage = await pool.query<{ id: string }>(
      `INSERT INTO usage_records (
         user_id, model_price_id, model_key, input_tokens, cached_input_tokens,
         output_tokens, charged_points, trial_points_charged, price_snapshot, idempotency_key
       ) VALUES ($1, $2, $3, 0, 0, 0, $4, $5, '{}'::jsonb, $6)
       RETURNING id`,
      [user.userId, modelPriceId, modelKey, 100, 60, `economics-trial-${randomUUID()}`]
    );
    const usageId = usage.rows[0]?.id;
    if (!usageId) throw new Error("Usage insert failed.");
    await pool.query(
      `INSERT INTO usage_records (
         user_id, model_price_id, model_key, input_tokens, cached_input_tokens,
         output_tokens, charged_points, trial_points_charged, price_snapshot, idempotency_key
       ) VALUES ($1, $2, $3, 0, 0, 0, 50, 0, '{}'::jsonb, $4)`,
      [user.userId, modelPriceId, modelKey, `economics-missing-cost-${randomUUID()}`]
    );
    await pool.query(
      `INSERT INTO cost_events (
         provider, provider_event_id, event_type, cost_micros, user_id, usage_id, model_key
       ) VALUES ('deepseek', $1, 'provider_usage', 500, $2, $3, $4)`,
      [`economics-cost-${randomUUID()}`, user.userId, usageId, modelKey]
    );

    const response = await app.inject({
      method: "GET",
      url: "/v1/admin/model-economics",
      headers: bearer(adminToken)
    });
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as {
      cash: { grossRevenueCents: number; netRevenueCents: number };
      points: { chargedPoints: number; trialPointsCharged: number; nonTrialPointsCharged: number };
      coverage: { usageCallsWithoutCost: number; status: string };
      settlements: {
        pending: number;
        pendingWithoutUsage: number;
        oldestPendingAgeSeconds: number | null;
      };
      runtime: {
        configured: boolean;
        processLocal: boolean;
        admission: {
          active: number;
          queued: number;
          maxConcurrent: number;
          maxQueued: number;
          maxActivePerUser: number;
          maxQueuedPerUser: number;
        } | null;
        upstreams: Array<{
          id: string;
          routeOrder: number;
          state: string;
          maxConcurrentRequests: number;
        }>;
      };
      models: Array<Record<string, number | string>>;
    };
    expect(body.cash).toMatchObject({ grossRevenueCents: 0, netRevenueCents: 0 });
    expect(body.points).toMatchObject({
      chargedPoints: 150,
      trialPointsCharged: 60,
      nonTrialPointsCharged: 90
    });
    expect(body.coverage.status).toBe("partial");
    expect(body.coverage.usageCallsWithoutCost).toBeGreaterThanOrEqual(1);
    expect(body.settlements).toMatchObject({
      pending: 0,
      pendingWithoutUsage: 0,
      oldestPendingAgeSeconds: null
    });
    expect(body.runtime).toMatchObject({
      configured: true,
      processLocal: true,
      admission: {
        active: 0,
        queued: 0,
        maxConcurrent: 16,
        maxQueued: 16,
        maxActivePerUser: 8,
        maxQueuedPerUser: 8
      },
      upstreams: [
        {
          id: "primary",
          routeOrder: 1,
          state: "closed",
          maxConcurrentRequests: 16
        }
      ]
    });
    expect(response.body).not.toContain("unused-test-upstream-key");
    expect(response.body).not.toContain("127.0.0.1");
    expect(body.models.find((row) => row.modelKey === modelKey)).toMatchObject({
      usageCalls: 2,
      chargedPoints: 150,
      trialPointsCharged: 60,
      nonTrialPointsCharged: 90,
      providerCostMicros: 500,
      usageCallsWithoutCost: 1
    });
  });

  it("delivers OTP only through the injected sender and creates a hashed session", async () => {
    const request = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/code",
      payload: { phone: "13800138000" }
    });
    expect(request.statusCode).toBe(202);

    const code = sms.latestCode("+8613800138000");
    const verification = await pool.query<{ code_hash: string; status: string }>(
      `SELECT code_hash, status FROM phone_verifications
       WHERE phone = $1 ORDER BY created_at DESC LIMIT 1`,
      ["+8613800138000"]
    );
    expect(verification.rows[0]?.status).toBe("sent");
    expect(verification.rows[0]?.code_hash).not.toBe(code);
    expect(verification.rows[0]?.code_hash).not.toContain(code);

    const verify = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/verify",
      payload: {
        phone: "13800138000",
        code,
        device: { deviceKey: "integration-test-device", platform: "windows" }
      }
    });
    expect(verify.statusCode).toBe(200);
    const login = verify.json() as {
      token: string;
      trialPointsGranted: number;
      user: { id: string };
    };
    const trialSetting = await pool.query<{ points: number }>(
      "SELECT (value->>'points')::int AS points FROM system_settings WHERE key = 'trial'"
    );
    const trialPoints = trialSetting.rows[0]?.points ?? 0;
    expect(trialPoints).toBeGreaterThan(0);
    expect(login.trialPointsGranted).toBe(trialPoints);
    expect(String(verify.headers["set-cookie"] ?? "")).toContain("HttpOnly");

    const session = await app.inject({
      method: "GET",
      url: "/v1/auth/session",
      headers: bearer(login.token)
    });
    expect(session.statusCode).toBe(200);
    expect(session.json().user).toMatchObject({ id: login.user.id, balance: trialPoints });

    const storedToken = await pool.query<{ token_hash: string }>(
      "SELECT token_hash FROM auth_sessions WHERE user_id = $1",
      [login.user.id]
    );
    expect(storedToken.rows[0]?.token_hash).not.toBe(login.token);

    const unsupportedPlatform = await app.inject({
      method: "POST",
      url: "/v1/devices/register",
      headers: bearer(login.token),
      payload: { deviceKey: "macos-test-device", platform: "macos" }
    });
    expect(unsupportedPlatform.statusCode, unsupportedPlatform.body).toBe(409);
    expect(unsupportedPlatform.json().error.code).toBe("platform_not_allowed");

    const replayCode = await app.inject({
      method: "POST",
      url: "/v1/auth/phone/verify",
      payload: { phone: "13800138000", code }
    });
    expect(replayCode.statusCode).toBe(400);
    expect(replayCode.json().error.code).toBe("invalid_code");
  });

  it("rejects unauthenticated, operator, and read-only admin writes", async () => {
    const target = await insertTestUser(pool, { phone: "+8613900000001" });
    const unauthorized = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${target}/ban`,
      headers: { "idempotency-key": randomUUID() },
      payload: { reason: "unauthorized test" }
    });
    expect(unauthorized.statusCode).toBe(401);
    expect(unauthorized.json().error.code).toBe("admin_authentication_required");

    const operatorId = await insertTestAdmin(pool, {
      email: "operator@soma.test",
      password: "operator-password-123",
      role: "operator"
    });
    const operatorToken = await insertAdminSession(pool, operatorId);
    const forbidden = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${target}/ban`,
      headers: { ...bearer(operatorToken), "idempotency-key": randomUUID() },
      payload: { reason: "operator cannot write" }
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().error.code).toBe("admin_permission_denied");

    const read = await app.inject({
      method: "GET",
      url: "/v1/admin/users",
      headers: bearer(operatorToken)
    });
    expect(read.statusCode).toBe(200);

    const unchanged = await pool.query<{ status: string }>(
      "SELECT status FROM users WHERE id = $1",
      [target]
    );
    expect(unchanged.rows[0]?.status).toBe("active");
  });

  it("adjusts credit with mandatory reason, idempotency, and an audit trail", async () => {
    const { userId } = await createUserWithSession("+8613900000002");
    const key = randomUUID();
    const adjustment = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/credit-adjustments`,
      headers: adminHeaders(key),
      payload: { amountPoints: 250, reason: "customer support correction" }
    });
    expect(adjustment.statusCode).toBe(201);
    expect(adjustment.json()).toMatchObject({ amount: 250, balanceAfter: 250, replayed: false });

    const replay = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/credit-adjustments`,
      headers: adminHeaders(key),
      payload: { amountPoints: 250, reason: "customer support correction" }
    });
    expect(replay.statusCode, replay.body).toBe(201);
    expect(replay.json().replayed).toBe(true);
    expect(await balanceOf(userId)).toBe(250n);

    const ledger = await pool.query(
      `SELECT entry_type, amount, balance_after, reference_id FROM credit_ledger
       WHERE user_id = $1 AND entry_type = 'admin_adjustment'`,
      [userId]
    );
    expect(ledger.rows).toHaveLength(1);
    expect(ledger.rows[0]).toMatchObject({
      entry_type: "admin_adjustment",
      amount: "250",
      balance_after: "250"
    });

    const audit = await pool.query(
      `SELECT action, actor_type, metadata FROM audit_logs
       WHERE action = 'user.credit_adjust' AND resource_id = $1`,
      [userId]
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({ action: "user.credit_adjust", actor_type: "admin" });
    expect(audit.rows[0]?.metadata.reason).toBe("customer support correction");

    const missingReason = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/credit-adjustments`,
      headers: adminHeaders(),
      payload: { amountPoints: 1 }
    });
    expect(missingReason.statusCode).toBe(400);
  });

  it("keeps the credit ledger append-only at the database layer", async () => {
    const { userId } = await createUserWithSession("+8613900000013");
    const adjustment = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${userId}/credit-adjustments`,
      headers: adminHeaders(),
      payload: { amountPoints: 25, reason: "append-only trigger verification" }
    });
    expect(adjustment.statusCode, adjustment.body).toBe(201);
    const ledgerId = adjustment.json().ledgerId as string;

    await expect(
      pool.query("UPDATE credit_ledger SET amount = amount + 1 WHERE id = $1", [ledgerId])
    ).rejects.toThrow(/append-only/);
    await expect(pool.query("DELETE FROM credit_ledger WHERE id = $1", [ledgerId])).rejects.toThrow(
      /append-only/
    );
    // Account-growth tables reference the ledger, so PostgreSQL rejects TRUNCATE
    // at the foreign-key layer before the append-only trigger can run.
    await expect(pool.query("TRUNCATE credit_ledger")).rejects.toThrow(
      /append-only|cannot truncate a table referenced in a foreign key constraint/
    );

    const stored = await pool.query<{ amount: string; balance_after: string }>(
      "SELECT amount, balance_after FROM credit_ledger WHERE id = $1",
      [ledgerId]
    );
    expect(stored.rows[0]).toMatchObject({ amount: "25", balance_after: "25" });
    expect(await balanceOf(userId)).toBe(25n);
  });

  it("caps a completed usage at the available balance and replays it idempotently", async () => {
    const { userId, token } = await createUserWithSession("+8613900000003", { balance: 100n });
    await pool.query(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million, effective_at
       ) VALUES ('test-insufficient', 'Test', 1000000000, 0, 0, now() - interval '1 minute')`
    );

    const settled = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-charges",
      headers: {
        "x-internal-token": config.internalApiToken!,
        "idempotency-key": randomUUID()
      },
      payload: {
        userId,
        modelKey: "test-insufficient",
        inputTokens: 1_000_000,
        cachedInputTokens: 0,
        outputTokens: 0
      }
    });
    expect(settled.statusCode, settled.body).toBe(201);
    expect(settled.json().usage.chargedPoints).toBe(100);
    const charged = await pool.query<{ charged_points: string; price_snapshot: Record<string, unknown> }>(
      "SELECT charged_points, price_snapshot FROM usage_records WHERE user_id = $1",
      [userId]
    );
    expect(charged.rows[0]?.charged_points).toBe("100");
    expect(charged.rows[0]?.price_snapshot).toMatchObject({
      meteredPoints: "1000000000",
      unbilledPoints: "999999900"
    });
    expect(await balanceOf(userId)).toBe(0n);

    const publicBalance = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(token)
    });
    expect(publicBalance.statusCode, publicBalance.body).toBe(200);
    expect(publicBalance.json()).toMatchObject({
      balance: 0,
      reservedPoints: 0,
      availableBalance: 0
    });

    const session = await app.inject({
      method: "GET",
      url: "/v1/auth/session",
      headers: bearer(token)
    });
    expect(session.statusCode, session.body).toBe(200);
    expect(session.json().user).toMatchObject({ balance: 0 });

    // Reset to a known balance so the replay half proves idempotency, not arithmetic.
    await pool.query("UPDATE credit_accounts SET balance = 100 WHERE user_id = $1", [userId]);

    await pool.query(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million, effective_at
       ) VALUES ('test-usage-replay', 'Test replay', 1000000, 0, 0, now() - interval '1 minute')`
    );
    const creditService = new CreditService(pool);
    const usageKey = `usage-replay-${randomUUID()}`;
    const first = await creditService.chargeUsage({
      userId,
      modelKey: "test-usage-replay",
      inputTokens: 10n,
      cachedInputTokens: 0n,
      outputTokens: 0n,
      idempotencyKey: usageKey
    });
    expect(first.chargedPoints).toBe(10);
    expect(first.balanceAfter).toBe(90);

    await pool.query("UPDATE credit_accounts SET balance = 0 WHERE user_id = $1", [userId]);
    const replay = await creditService.chargeUsage({
      userId,
      modelKey: "test-usage-replay",
      inputTokens: 10n,
      cachedInputTokens: 0n,
      outputTokens: 0n,
      idempotencyKey: usageKey
    });
    expect(replay).toMatchObject({ usageId: first.usageId, chargedPoints: 10, balanceAfter: 90 });
    const usageCount = await pool.query(
      "SELECT id FROM usage_records WHERE user_id = $1 AND idempotency_key = $2",
      [userId, usageKey]
    );
    expect(usageCount.rows).toHaveLength(1);
  });

  it("grants a free case exactly once through the natural unique key", async () => {
    const { userId, token } = await createUserWithSession("+8613900000004");
    const suffix = randomUUID().slice(0, 8);
    const freeCase = await insertCaseProduct({
      sku: `FREE_${suffix}`,
      slug: `free-${suffix}`,
      accessType: "free",
      priceCents: 0
    });

    const first = await app.inject({
      method: "POST",
      url: `/v1/cases/${freeCase.id}/claim-free`,
      headers: bearer(token),
      payload: {}
    });
    expect(first.statusCode, first.body).toBe(201);
    expect(first.json()).toMatchObject({ alreadyClaimed: false, case: { id: freeCase.id } });

    const second = await app.inject({
      method: "POST",
      url: `/v1/cases/${freeCase.id}/claim-free`,
      headers: bearer(token),
      payload: {}
    });
    expect(second.statusCode).toBe(200);
    expect(second.json().alreadyClaimed).toBe(true);

    const count = await pool.query(
      "SELECT id FROM case_entitlements WHERE user_id = $1 AND case_product_id = $2",
      [userId, freeCase.id]
    );
    expect(count.rows).toHaveLength(1);

    const paidCase = await insertCaseProduct({
      sku: `PAID_${suffix}`,
      slug: `paid-${suffix}`,
      accessType: "paid",
      priceCents: 999
    });
    const paidClaim = await app.inject({
      method: "POST",
      url: `/v1/cases/${paidCase.id}/claim-free`,
      headers: bearer(token),
      payload: {}
    });
    expect(paidClaim.statusCode).toBe(409);
    expect(paidClaim.json().error.code).toBe("case_requires_purchase");
  });

  it("rejects a free claim when the published signed package is not deliverable", async () => {
    const user = await createUserWithSession(uniquePhone("+86137"));
    const suffix = randomUUID().slice(0, 8);
    const freeCase = await insertCaseProduct({
      sku: `NO_PACKAGE_${suffix.toUpperCase()}`,
      slug: `no-package-${suffix}`,
      accessType: "free",
      priceCents: 0,
      withPackage: false
    });

    const claim = await app.inject({
      method: "POST",
      url: `/v1/cases/${freeCase.id}/claim-free`,
      headers: bearer(user.token),
      payload: {}
    });
    expect(claim.statusCode, claim.body).toBe(409);
    expect(claim.json().error.code).toBe("case_package_unavailable");
    const entitlements = await pool.query(
      "SELECT id FROM case_entitlements WHERE user_id = $1 AND case_product_id = $2",
      [user.userId, freeCase.id]
    );
    expect(entitlements.rows).toHaveLength(0);
  });

  it("reconciles stale unpaid orders before user and admin order reads", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86136"));
    const credits = await insertPackage({
      code: `EXPIRY_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 500,
      points: 800
    });
    const created = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(created.statusCode, created.body).toBe(201);
    const order = created.json().order as { id: string };

    await pool.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1", [
      order.id
    ]);

    const userOrders = await app.inject({
      method: "GET",
      url: "/v1/me/orders",
      headers: bearer(buyer.token)
    });
    expect(userOrders.statusCode, userOrders.body).toBe(200);
    expect(
      (userOrders.json().items as Array<{ id: string; status: string }>).find(
        (item) => item.id === order.id
      )?.status
    ).toBe("expired");

    const adminOrders = await app.inject({
      method: "GET",
      url: `/v1/admin/orders?userId=${encodeURIComponent(buyer.userId)}`,
      headers: bearer(adminToken)
    });
    expect(adminOrders.statusCode, adminOrders.body).toBe(200);
    expect(
      (adminOrders.json().items as Array<{ id: string; status: string }>).find(
        (item) => item.id === order.id
      )?.status
    ).toBe("expired");
  });

  it("enforces invite redemption limits and pays both parties from DB configuration", async () => {
    const inviterId = await insertTestUser(pool, { phone: "+8613900000005" });
    const invitee = await createUserWithSession("+8613900000006");
    const secondInvitee = await createUserWithSession("+8613900000007");
    const code = `FRIEND${randomUUID().slice(0, 8).toUpperCase()}`;
    const invite = await pool.query<{ id: string }>(
      `INSERT INTO invite_codes (
         code, inviter_user_id, max_redemptions, invitee_reward_points, inviter_reward_points
       ) VALUES ($1, $2, 1, 300, 700) RETURNING id`,
      [code, inviterId]
    );
    const inviteId = invite.rows[0]?.id;

    const redeemKey = randomUUID();
    const first = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(invitee.token), "idempotency-key": redeemKey },
      payload: { code: code.toLowerCase() }
    });
    expect(first.statusCode, first.body).toBe(201);
    expect(first.json()).toMatchObject({ inviteeRewardPoints: 300, inviterRewardPoints: 700 });
    expect(await balanceOf(invitee.userId)).toBe(300n);
    expect(await balanceOf(inviterId)).toBe(700n);

    const replay = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(invitee.token), "idempotency-key": redeemKey },
      payload: { code: code.toLowerCase() }
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json().replayed).toBe(true);
    expect(await balanceOf(invitee.userId)).toBe(300n);

    const limited = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(secondInvitee.token), "idempotency-key": randomUUID() },
      payload: { code }
    });
    expect(limited.statusCode).toBe(409);
    expect(limited.json().error.code).toBe("invite_redemption_limit_reached");

    const redemptions = await pool.query(
      "SELECT id FROM invite_redemptions WHERE invite_code_id = $1",
      [inviteId]
    );
    expect(redemptions.rows).toHaveLength(1);
    const rewardEntries = await pool.query(
      `SELECT entry_type FROM credit_ledger
       WHERE reference_type = 'invite_redemption' AND reference_id = $1
       ORDER BY entry_type`,
      [redemptions.rows[0]?.id]
    );
    expect(rewardEntries.rows.map((row) => row.entry_type)).toEqual([
      "invitee_reward",
      "inviter_reward"
    ]);
  });

  it("blocks invite redemption when the inviter and invitee share a device", async () => {
    const deviceKey = `shared-invite-device-${randomUUID()}`;
    const inviterId = await insertTestUser(pool, { phone: uniquePhone("+86132") });
    await insertUserSession(pool, inviterId, deviceKey);
    const invitee = await createUserWithSession(uniquePhone("+86133"), { deviceKey });
    const code = `DEVICE${randomUUID().slice(0, 8).toUpperCase()}`;
    await pool.query(
      `INSERT INTO invite_codes (
         code, inviter_user_id, invitee_reward_points, inviter_reward_points
       ) VALUES ($1, $2, 300, 700)`,
      [code, inviterId]
    );

    const response = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(invitee.token), "idempotency-key": randomUUID() },
      payload: { code }
    });

    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error.code).toBe("invite_device_conflict");
    expect(await balanceOf(invitee.userId)).toBe(0n);
    expect(await balanceOf(inviterId)).toBe(0n);
    const redemptions = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM invite_redemptions WHERE invitee_user_id = $1",
      [invitee.userId]
    );
    expect(redemptions.rows[0]?.count).toBe("0");
  });

  it("serves active campaigns through the public catalog without leaking admin-only fields", async () => {
    const code = `PUBLIC${randomUUID().slice(0, 8).toUpperCase()}`;
    await pool.query(
      `INSERT INTO campaigns (
         code, name, description, status, starts_at, ends_at, rules, reward_points,
         per_user_limit, total_budget_points, priority, claimed_points, claimed_count
       ) VALUES ($1, 'Public integration campaign', 'Visible campaign', 'active',
                 now() - interval '1 hour', now() + interval '1 hour', '{}'::jsonb,
                 250, 1, 1000, 5, 125, 1)`,
      [code]
    );

    const response = await app.inject({ method: "GET", url: "/v1/catalog/campaigns" });
    expect(response.statusCode, response.body).toBe(200);
    const item = (response.json() as { items: Array<Record<string, unknown>> }).items.find(
      (candidate) => candidate.code === code
    );
    expect(item).toMatchObject({
      code,
      name: "Public integration campaign",
      rewardPoints: 250,
      perUserLimit: 1
    });
    expect(item).not.toHaveProperty("claimedPoints");
    expect(item).not.toHaveProperty("claimedCount");
  });

  it("enforces campaign claim limits and configured eligibility rules", async () => {
    const oldUser = await createUserWithSession("+8613900000008", {
      createdAt: new Date(Date.now() - 10 * 86_400_000)
    });
    const code = `CAMPAIGN${randomUUID().slice(0, 8).toUpperCase()}`;
    const campaign = await pool.query<{ id: string }>(
      `INSERT INTO campaigns (
         code, name, status, starts_at, ends_at, rules, reward_points,
         per_user_limit, total_budget_points
       ) VALUES ($1, 'Integration campaign', 'active', now() - interval '1 hour',
                 now() + interval '1 hour', '{}'::jsonb, 500, 1, 1000)
       RETURNING id`,
      [code]
    );
    const campaignId = campaign.rows[0]?.id;

    const first = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(oldUser.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({ pointsGranted: 500, claimSequence: 1 });
    expect(await balanceOf(oldUser.userId)).toBe(500n);

    const second = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(oldUser.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("campaign_claim_limit_reached");

    const state = await pool.query<{ claimed_points: string; claimed_count: number }>(
      "SELECT claimed_points, claimed_count FROM campaigns WHERE id = $1",
      [campaignId]
    );
    expect(state.rows[0]).toMatchObject({ claimed_points: "500", claimed_count: 1 });

    const newUserCode = `NEWONLY${randomUUID().slice(0, 8).toUpperCase()}`;
    const newUserCampaign = await pool.query<{ id: string }>(
      `INSERT INTO campaigns (
         code, name, status, starts_at, ends_at, rules, reward_points, per_user_limit
       ) VALUES ($1, 'New users only', 'active', now() - interval '1 hour',
                 now() + interval '1 hour', '{"newUserOnly": true}'::jsonb, 100, 1)
       RETURNING id`,
      [newUserCode]
    );
    const ineligible = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${newUserCampaign.rows[0]?.id}/claim`,
      headers: { ...bearer(oldUser.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(ineligible.statusCode).toBe(409);
    expect(ineligible.json().error.code).toBe("campaign_not_eligible");
  });

  it("supports audited admin CRUD for prices, packages, cases, invites, campaigns, and settings", async () => {
    const suffix = randomUUID().slice(0, 8).toUpperCase();

    const priceCreate = await app.inject({
      method: "POST",
      url: "/v1/admin/model-prices",
      headers: adminHeaders(),
      payload: {
        modelKey: `crud-model-${suffix.toLowerCase()}`,
        displayName: "CRUD model",
        inputPointsPerMillion: 1000,
        cachedInputPointsPerMillion: 100,
        outputPointsPerMillion: 2000,
        providerInputCostMicrosPerMillion: 800_000,
        providerCachedInputCostMicrosPerMillion: 80_000,
        providerOutputCostMicrosPerMillion: 1_600_000
      }
    });
    expect(priceCreate.statusCode, priceCreate.body).toBe(201);
    expect(priceCreate.json().modelPrice.priceVersionRevision).toBe(1);
    expect(priceCreate.json().modelPrice.providerCostRates).toEqual({
      inputMicrosPerMillion: 800_000,
      cachedInputMicrosPerMillion: 80_000,
      outputMicrosPerMillion: 1_600_000
    });
    const priceId = priceCreate.json().modelPrice.id as string;
    const priceUpdate = await app.inject({
      method: "PATCH",
      url: `/v1/admin/model-prices/${priceId}`,
      headers: adminHeaders(),
      payload: {
        displayName: "CRUD model updated",
        costMultiplierBps: 12000,
        changeReason: "integration pricing correction"
      }
    });
    expect(priceUpdate.statusCode, priceUpdate.body).toBe(200);
    expect(priceUpdate.json().modelPrice.costMultiplierBps).toBe(12000);
    expect(priceUpdate.json().modelPrice.priceVersionRevision).toBe(2);
    const priceVersions = await app.inject({
      method: "GET",
      url: `/v1/admin/model-prices/${priceId}/versions`,
      headers: bearer(adminToken)
    });
    expect(priceVersions.statusCode, priceVersions.body).toBe(200);
    expect(priceVersions.json().items).toHaveLength(2);
    expect(priceVersions.json().items[0]).toMatchObject({
      revision: 2,
      changeReason: "integration pricing correction"
    });
    expect(priceVersions.json().items[1].revision).toBe(1);
    const priceDelete = await app.inject({
      method: "DELETE",
      url: `/v1/admin/model-prices/${priceId}`,
      headers: adminHeaders()
    });
    expect(priceDelete.statusCode, priceDelete.body).toBe(200);
    expect(priceDelete.json().modelPrice.isActive).toBe(false);

    const packageCreate = await app.inject({
      method: "POST",
      url: "/v1/admin/credit-packages",
      headers: adminHeaders(),
      payload: { code: `CRUD_PACK_${suffix}`, name: "CRUD package", priceCents: 100, points: 100 }
    });
    expect(packageCreate.statusCode, packageCreate.body).toBe(201);
    const packageId = packageCreate.json().package.id as string;
    const packageUpdate = await app.inject({
      method: "PATCH",
      url: `/v1/admin/credit-packages/${packageId}`,
      headers: adminHeaders(),
      payload: { points: 120 }
    });
    expect(packageUpdate.statusCode, packageUpdate.body).toBe(200);
    const packageDelete = await app.inject({
      method: "DELETE",
      url: `/v1/admin/credit-packages/${packageId}`,
      headers: adminHeaders()
    });
    expect(packageDelete.statusCode, packageDelete.body).toBe(200);

    const caseCreate = await app.inject({
      method: "POST",
      url: "/v1/admin/case-products",
      headers: adminHeaders(),
      payload: {
        sku: `CRUD_CASE_${suffix}`,
        caseId: `crud-case-${suffix.toLowerCase()}`,
        slug: `crud-case-${suffix.toLowerCase()}`,
        title: "CRUD case",
        accessType: "free",
        priceCents: 0
      }
    });
    expect(caseCreate.statusCode, caseCreate.body).toBe(201);
    const caseId = caseCreate.json().caseProduct.id as string;
    const caseUpdate = await app.inject({
      method: "PATCH",
      url: `/v1/admin/case-products/${caseId}`,
      headers: adminHeaders(),
      payload: { summary: "Updated summary" }
    });
    expect(caseUpdate.statusCode, caseUpdate.body).toBe(200);
    const caseDelete = await app.inject({
      method: "DELETE",
      url: `/v1/admin/case-products/${caseId}`,
      headers: adminHeaders()
    });
    expect(caseDelete.statusCode, caseDelete.body).toBe(200);

    const inviteCreate = await app.inject({
      method: "POST",
      url: "/v1/admin/invite-codes",
      headers: adminHeaders(),
      payload: {
        code: `CRUD_INV_${suffix}`,
        inviteeRewardPoints: 100,
        inviterRewardPoints: 0,
        maxRedemptions: 10,
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 86_400_000).toISOString()
      }
    });
    expect(inviteCreate.statusCode, inviteCreate.body).toBe(201);
    const inviteId = inviteCreate.json().invite.id as string;
    const inviteUpdate = await app.inject({
      method: "PATCH",
      url: `/v1/admin/invite-codes/${inviteId}`,
      headers: adminHeaders(),
      payload: { maxRedemptions: 20 }
    });
    expect(inviteUpdate.statusCode, inviteUpdate.body).toBe(200);
    const inviteDelete = await app.inject({
      method: "DELETE",
      url: `/v1/admin/invite-codes/${inviteId}`,
      headers: adminHeaders()
    });
    expect(inviteDelete.statusCode, inviteDelete.body).toBe(200);

    const campaignCreate = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: `CRUD_CAMP_${suffix}`,
        name: "CRUD campaign",
        status: "draft",
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 100,
        perUserLimit: 1,
        rules: {}
      }
    });
    expect(campaignCreate.statusCode, campaignCreate.body).toBe(201);
    const campaignId = campaignCreate.json().campaign.id as string;
    const campaignUpdate = await app.inject({
      method: "PATCH",
      url: `/v1/admin/campaigns/${campaignId}`,
      headers: adminHeaders(),
      payload: { name: "CRUD campaign updated", metadata: { channel: "test" } }
    });
    expect(campaignUpdate.statusCode, campaignUpdate.body).toBe(200);
    expect(campaignUpdate.json().campaign.name).toBe("CRUD campaign updated");
    expect(campaignUpdate.json().campaign.metadata).toEqual({ channel: "test" });
    const campaignDelete = await app.inject({
      method: "DELETE",
      url: `/v1/admin/campaigns/${campaignId}`,
      headers: adminHeaders()
    });
    expect(campaignDelete.statusCode, campaignDelete.body).toBe(200);

    const invalidCommerce = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/commerce",
      headers: adminHeaders(),
      payload: { value: { pointsPerYuan: 0 } }
    });
    expect(invalidCommerce.statusCode, invalidCommerce.body).toBe(400);
    expect(invalidCommerce.json().error.code).toBe("invalid_setting");
    const commerce = await pool.query<{ value: { pointsPerYuan: number } }>(
      "SELECT value FROM system_settings WHERE key = 'commerce'"
    );
    expect(commerce.rows[0]?.value.pointsPerYuan).toBe(1000);

    const settingKey = "customer_service";
    const settingCreate = await app.inject({
      method: "PUT",
      url: `/v1/admin/settings/${settingKey}`,
      headers: adminHeaders(),
      payload: {
        value: {
          email: "support@soma.test",
          wechat: "soma-support",
          qq: null,
          phone: null,
          workingHours: "工作日 09:00-18:00",
          responseWindowHours: 24,
          helpUrl: null
        },
        description: "Integration setting"
      }
    });
    expect(settingCreate.statusCode, settingCreate.body).toBe(200);
    const settingGet = await app.inject({
      method: "GET",
      url: `/v1/admin/settings/${settingKey}`,
      headers: bearer(adminToken)
    });
    expect(settingGet.statusCode, settingGet.body).toBe(200);
    const settingUpdate = await app.inject({
      method: "PUT",
      url: `/v1/admin/settings/${settingKey}`,
      headers: adminHeaders(),
      payload: {
        value: {
          email: "support@soma.test",
          wechat: "soma-support",
          qq: null,
          phone: null,
          workingHours: "每天 09:00-21:00",
          responseWindowHours: 12,
          helpUrl: null
        },
        description: "Integration setting updated"
      }
    });
    expect(settingUpdate.statusCode, settingUpdate.body).toBe(200);
    const settingDelete = await app.inject({
      method: "DELETE",
      url: `/v1/admin/settings/${settingKey}`,
      headers: adminHeaders()
    });
    expect(settingDelete.statusCode, settingDelete.body).toBe(409);
    expect(settingDelete.json().error.code).toBe("core_setting_delete_forbidden");
    const retainedSetting = await pool.query("SELECT key FROM system_settings WHERE key = $1", [
      settingKey
    ]);
    expect(retainedSetting.rows).toHaveLength(1);

    const unknownSetting = await app.inject({
      method: "PUT",
      url: `/v1/admin/settings/crud_setting_${suffix.toLowerCase()}`,
      headers: adminHeaders(),
      payload: { value: { enabled: true } }
    });
    expect(unknownSetting.statusCode, unknownSetting.body).toBe(400);
    expect(unknownSetting.json().error.code).toBe("unknown_setting");

    const writeAuditCount = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_logs
       WHERE action IN (
         'model_price.create', 'model_price.update', 'model_price.delete',
         'credit_package.create', 'credit_package.update', 'credit_package.delete',
         'case_product.create', 'case_product.update', 'case_product.delete',
         'invite_code.create', 'invite_code.update', 'invite_code.delete',
         'campaign.create', 'campaign.update', 'campaign.delete',
         'system_setting.create', 'system_setting.update', 'system_setting.delete'
       )`
    );
    expect(Number(writeAuditCount.rows[0]?.count ?? 0)).toBeGreaterThanOrEqual(17);
  }, 60_000);

  it("runs billing reconciliation manually and exposes the persisted run to operators", async () => {
    const manualRun = await app.inject({
      method: "POST",
      url: "/v1/admin/billing-reconciliation/run",
      headers: adminHeaders(),
      payload: {}
    });
    expect(manualRun.statusCode, manualRun.body).toBe(200);
    const reconciliation = manualRun.json().reconciliation as {
      id: string;
      reconciliationDate: string;
      timezone: string;
      trigger: string;
      status: string;
      summary: Record<string, unknown>;
      findings: unknown[];
    };
    expect(reconciliation).toMatchObject({
      trigger: "manual",
      timezone: "Asia/Shanghai"
    });
    expect(reconciliation.reconciliationDate).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(["healthy", "warning", "critical"]).toContain(reconciliation.status);
    expect(Array.isArray(reconciliation.findings)).toBe(true);

    const persisted = await pool.query(
      "SELECT status, trigger FROM billing_reconciliation_runs WHERE id = $1",
      [reconciliation.id]
    );
    expect(persisted.rows).toEqual([{ status: reconciliation.status, trigger: "manual" }]);

    const economics = await app.inject({
      method: "GET",
      url: "/v1/admin/model-economics",
      headers: bearer(adminToken)
    });
    expect(economics.statusCode, economics.body).toBe(200);
    const latest = economics.json().reconciliation.latest as { id: string };
    expect(latest.id).toBe(reconciliation.id);
  }, 60_000);

  it("fulfils concurrent verified payment callbacks only once and records replay", async () => {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const packageResult = await app.inject({
      method: "POST",
      url: "/v1/admin/credit-packages",
      headers: adminHeaders(),
      payload: {
        code: `PACK_${suffix}`,
        name: "Integration package",
        priceCents: 1299,
        points: 2000,
        metadata: { paidSalesEnabled: true }
      }
    });
    expect(packageResult.statusCode).toBe(201);
    const createdPackage = packageResult.json().package as {
      id: string;
      priceCents: number;
      points: number;
    };

    const packageAudit = await pool.query(
      "SELECT action FROM audit_logs WHERE action = 'credit_package.create' AND resource_id = $1",
      [createdPackage.id]
    );
    expect(packageAudit.rows).toHaveLength(1);

    const buyer = await createUserWithSession(`+8613900${Date.now().toString().slice(-6)}`);
    const orderKey = randomUUID();
    const orderRequest = {
      method: "POST" as const,
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": orderKey },
      payload: { kind: "credit_package", packageId: createdPackage.id }
    };
    const paymentCountBefore = payment.createdPayments.length;
    const orderResponse = await app.inject(orderRequest);
    expect(orderResponse.statusCode).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    expect(payment.createdPayments).toHaveLength(paymentCountBefore + 1);

    const orderReplay = await app.inject(orderRequest);
    expect(orderReplay.statusCode).toBe(200);
    expect(orderReplay.json().replayed).toBe(true);
    expect(orderReplay.json().order.id).toBe(order.id);
    expect(payment.createdPayments).toHaveLength(paymentCountBefore + 1);

    const eventOne = {
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: createdPackage.priceCents,
      providerTransactionId: `tx-${randomUUID()}`
    };
    const eventTwo = {
      ...eventOne,
      providerEventId: randomUUID(),
      providerTransactionId: `tx-${randomUUID()}`
    };
    const [callbackOne, callbackTwo] = await Promise.all([
      postPaymentCallback(eventOne),
      postPaymentCallback(eventTwo)
    ]);
    expect(callbackOne.statusCode).toBe(200);
    expect(callbackTwo.statusCode).toBe(200);

    expect(await balanceOf(buyer.userId)).toBe(BigInt(createdPackage.points));
    const paidOrder = await pool.query<{ status: string; points_granted: string }>(
      "SELECT status, points_granted FROM orders WHERE id = $1",
      [order.id]
    );
    expect(paidOrder.rows[0]).toMatchObject({
      status: "paid",
      points_granted: String(createdPackage.points)
    });

    const rechargeCount = await pool.query(
      "SELECT id FROM credit_ledger WHERE reference_type = 'order' AND reference_id = $1 AND entry_type = 'recharge'",
      [order.id]
    );
    expect(rechargeCount.rows).toHaveLength(1);

    const eventReplay = await postPaymentCallback(eventOne);
    expect(eventReplay.statusCode).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(BigInt(createdPackage.points));

    const events = await pool.query("SELECT id FROM payment_events WHERE order_id = $1", [
      order.id
    ]);
    expect(events.rows).toHaveLength(2);
    const rechargeAfterReplay = await pool.query(
      "SELECT id FROM credit_ledger WHERE reference_type = 'order' AND reference_id = $1 AND entry_type = 'recharge'",
      [order.id]
    );
    expect(rechargeAfterReplay.rows).toHaveLength(1);
  });

  it("reuses one live unpaid order for the same product even when the client retries with a new idempotency key", async () => {
    const buyer = await createUserWithSession(`+8613901${Date.now().toString().slice(-6)}`);
    const credits = await insertPackage({
      code: `REUSE_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 2333,
      points: 3000
    });
    const paymentCountBefore = payment.createdPayments.length;
    const first = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(first.statusCode, first.body).toBe(201);
    const second = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json().replayed).toBe(true);
    expect(second.json().order.id).toBe(first.json().order.id);
    expect(payment.createdPayments).toHaveLength(paymentCountBefore + 1);
  });

  it("recovers the same order after payment creation fails without creating an orphan order", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86136"));
    const credits = await insertPackage({
      code: `CREATE_RETRY_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 1888,
      points: 2500
    });
    const idempotencyKey = randomUUID();
    const request = {
      method: "POST" as const,
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": idempotencyKey },
      payload: { kind: "credit_package", packageId: credits.id }
    };
    const createdPaymentsBefore = payment.createdPayments.length;
    payment.failNextCreatePayments = 1;

    const failed = await app.inject(request);
    expect(failed.statusCode, failed.body).toBe(502);
    const failedState = await pool.query<{
      id: string;
      status: string;
      metadata: Record<string, unknown>;
    }>("SELECT id, status, metadata FROM orders WHERE user_id = $1", [buyer.userId]);
    expect(failedState.rows).toHaveLength(1);
    expect(failedState.rows[0]).toMatchObject({
      status: "payment_failed",
      metadata: { paymentErrorCode: "payment_provider_unreachable" }
    });

    const retried = await app.inject(request);
    expect(retried.statusCode, retried.body).toBe(201);
    const retriedOrder = retried.json().order as { id: string; status: string };
    expect(retriedOrder).toMatchObject({ status: "payment_created" });
    expect(retriedOrder.id).toBe(failedState.rows[0]?.id);
    expect(payment.createdPayments).toHaveLength(createdPaymentsBefore + 1);
    const allOrders = await pool.query("SELECT id FROM orders WHERE user_id = $1", [buyer.userId]);
    expect(allOrders.rows).toHaveLength(1);
  });

  it("closes expired provider orders and queries compensation when the provider says already paid", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86137"));
    const credits = await insertPackage({
      code: `CLOSE_EXPIRED_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 901,
      points: 1100
    });
    const closedOrderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(closedOrderResponse.statusCode, closedOrderResponse.body).toBe(201);
    const closedOrder = closedOrderResponse.json().order as { id: string; orderNo: string };
    await pool.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1", [
      closedOrder.id
    ]);
    payment.closeResults.set(closedOrder.orderNo, "closed");

    const paidBuyer = await createUserWithSession(uniquePhone("+86138"));
    const paidOrderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(paidBuyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(paidOrderResponse.statusCode, paidOrderResponse.body).toBe(201);
    const paidOrder = paidOrderResponse.json().order as { id: string; orderNo: string };
    await pool.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1", [
      paidOrder.id
    ]);
    const providerEventId = `query:compensated-${randomUUID()}`;
    payment.closeResults.set(paidOrder.orderNo, "already_paid");
    payment.queryEvents.set(paidOrder.orderNo, {
      providerEventId,
      kind: "payment_succeeded",
      eventType: "QUERY.SUCCESS",
      orderNo: paidOrder.orderNo,
      amountCents: 901n,
      providerTransactionId: `compensated-${randomUUID()}`,
      eventCreatedAt: new Date(),
      payload: { source: "test" }
    });

    const orderService = new OrderService(pool, config, payment, null);
    const sweep = await orderService.closeExpiredPaymentOrders(200);
    expect(sweep.alreadyPaid).toBeGreaterThanOrEqual(1);
    const closedState = await pool.query<{ status: string; payment_closed_at: Date | null }>(
      "SELECT status, payment_closed_at FROM orders WHERE id = $1",
      [closedOrder.id]
    );
    expect(closedState.rows[0]?.status).toBe("expired");
    expect(closedState.rows[0]?.payment_closed_at).not.toBeNull();
    const paidState = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [paidOrder.id]
    );
    expect(paidState.rows[0]?.status).toBe("paid");
    expect(await balanceOf(paidBuyer.userId)).toBe(1100n);
    const compensatedEvent = await pool.query<{ processing_status: string }>(
      "SELECT processing_status FROM payment_events WHERE provider_event_id = $1",
      [providerEventId]
    );
    expect(compensatedEvent.rows[0]?.processing_status).toBe("accepted");
  });

  it("holds a payment for review when funds arrive for a banned account", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86135"));
    const credits = await insertPackage({
      code: `BANNED_PAY_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 733,
      points: 900
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    await pool.query(
      "UPDATE users SET status = 'banned', banned_at = now(), ban_reason = 'test ban' WHERE id = $1",
      [buyer.userId]
    );
    const providerEventId = randomUUID();

    const callback = await postPaymentCallback({
      providerEventId,
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents
    });
    expect(callback.statusCode, callback.body).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(0n);
    const orderState = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(orderState.rows[0]?.status).toBe("refund_review");
    const event = await pool.query<{ processing_status: string }>(
      "SELECT processing_status FROM payment_events WHERE provider_event_id = $1",
      [providerEventId]
    );
    expect(event.rows[0]?.processing_status).toBe("review_required");
    const audit = await pool.query(
      "SELECT id FROM audit_logs WHERE action = 'payment.account_review' AND resource_id = $1",
      [order.id]
    );
    expect(audit.rows).toHaveLength(1);
  });

  it("records an amount mismatch without fulfilling the order", async () => {
    const buyer = await createUserWithSession("+8613900000020");
    const credits = await insertPackage({
      code: `MISMATCH_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 777,
      points: 1000
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const providerEventId = randomUUID();

    const callback = await postPaymentCallback({
      providerEventId,
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents + 1
    });
    expect(callback.statusCode).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(0n);

    const orderState = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(orderState.rows[0]?.status).toBe("payment_created");
    const event = await pool.query<{ processing_status: string; amount_cents: string }>(
      "SELECT processing_status, amount_cents FROM payment_events WHERE provider_event_id = $1",
      [providerEventId]
    );
    expect(event.rows[0]).toMatchObject({
      processing_status: "amount_mismatch",
      amount_cents: String(credits.priceCents + 1)
    });
    const audit = await pool.query(
      "SELECT id FROM audit_logs WHERE action = 'payment.amount_mismatch' AND resource_id = $1",
      [order.id]
    );
    expect(audit.rows).toHaveLength(1);
  });

  it("surfaces payment reconciliation backlog and attention events to operations", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86132"));
    const credits = await insertPackage({
      code: `HEALTH_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 611,
      points: 700
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const providerEventId = randomUUID();
    const callback = await postPaymentCallback({
      providerEventId,
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents + 10
    });
    expect(callback.statusCode, callback.body).toBe(200);
    await pool.query(
      `UPDATE orders
       SET created_at = now() - interval '20 minutes',
           expires_at = now() - interval '5 minutes'
       WHERE id = $1`,
      [order.id]
    );

    const response = await app.inject({
      method: "GET",
      url: "/v1/admin/payment-health",
      headers: bearer(adminToken)
    });
    expect(response.statusCode, response.body).toBe(200);
    const health = response.json() as {
      generatedAt: string;
      providerConfigured: boolean;
      reconciliationEnabled: boolean;
      window: { minAgeSeconds: number; maxAgeHours: number; batchSize: number };
      summary: {
        ordersAwaitingReconciliation: number;
        ordersOverdueForReconciliation: number;
        staleUnpaidOrders: number;
        paymentEventsAttention24h: number;
      };
      eventStatusCounts24h: Array<{ processingStatus: string; count: number }>;
      reconciliationCandidates: Array<{ id: string; order_no: string }>;
      attentionEvents: Array<{ provider_event_id: string; order_no: string }>;
    };
    expect(health.generatedAt).toBeTruthy();
    expect(health.providerConfigured).toBe(false);
    expect(health.reconciliationEnabled).toBe(false);
    expect(health.window).toMatchObject({ minAgeSeconds: 120, maxAgeHours: 24, batchSize: 20 });
    expect(health.summary.ordersAwaitingReconciliation).toBeGreaterThanOrEqual(1);
    expect(health.summary.ordersOverdueForReconciliation).toBeGreaterThanOrEqual(1);
    expect(health.summary.staleUnpaidOrders).toBeGreaterThanOrEqual(1);
    expect(health.summary.paymentEventsAttention24h).toBeGreaterThanOrEqual(1);
    expect(health.eventStatusCounts24h).toContainEqual({
      processingStatus: "amount_mismatch",
      count: expect.any(Number)
    });
    expect(health.reconciliationCandidates).toContainEqual(
      expect.objectContaining({ id: order.id, order_no: order.orderNo })
    );
    expect(health.attentionEvents).toContainEqual(
      expect.objectContaining({ provider_event_id: providerEventId, order_no: order.orderNo })
    );

    const unauthorized = await app.inject({ method: "GET", url: "/v1/admin/payment-health" });
    expect(unauthorized.statusCode).toBe(401);
  });

  it("excludes provider-closed orders from payment reconciliation backlog", async () => {
    const readState = async (): Promise<{
      health: {
        summary: {
          ordersAwaitingReconciliation: number;
          ordersOverdueForReconciliation: number;
        };
        reconciliationCandidates: Array<{ id: string }>;
      };
      dashboard: {
        metrics: { orders_reconcile_due: number; orders_reconcile_overdue: number };
      };
    }> => {
      const [healthResponse, dashboardResponse] = await Promise.all([
        app.inject({
          method: "GET",
          url: "/v1/admin/payment-health",
          headers: bearer(adminToken)
        }),
        app.inject({
          method: "GET",
          url: "/v1/admin/dashboard",
          headers: bearer(adminToken)
        })
      ]);
      expect(healthResponse.statusCode, healthResponse.body).toBe(200);
      expect(dashboardResponse.statusCode, dashboardResponse.body).toBe(200);
      return {
        health: healthResponse.json(),
        dashboard: dashboardResponse.json()
      };
    };

    const before = await readState();
    const buyer = await createUserWithSession(uniquePhone("+86131"));
    const credits = await insertPackage({
      code: `CLOSED_HEALTH_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 601,
      points: 700
    });
    let orderId: string | null = null;

    try {
      const orderResponse = await app.inject({
        method: "POST",
        url: "/v1/orders",
        headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
        payload: { kind: "credit_package", packageId: credits.id }
      });
      expect(orderResponse.statusCode, orderResponse.body).toBe(201);
      const order = orderResponse.json().order as { id: string; orderNo: string };
      orderId = order.id;

      await pool.query(
        `UPDATE orders
         SET status = 'expired',
             created_at = now() - interval '20 minutes',
             expires_at = now() - interval '5 minutes',
             payment_closed_at = now()
         WHERE id = $1`,
        [order.id]
      );

      const closed = await readState();
      expect(closed.health.summary).toMatchObject(before.health.summary);
      expect(closed.dashboard.metrics).toMatchObject({
        orders_reconcile_due: before.dashboard.metrics.orders_reconcile_due,
        orders_reconcile_overdue: before.dashboard.metrics.orders_reconcile_overdue
      });
      expect(closed.health.reconciliationCandidates).not.toContainEqual(
        expect.objectContaining({ id: order.id })
      );

      await pool.query("UPDATE orders SET payment_closed_at = NULL WHERE id = $1", [order.id]);
      const unreconciled = await readState();
      expect(unreconciled.health.summary.ordersAwaitingReconciliation).toBe(
        before.health.summary.ordersAwaitingReconciliation + 1
      );
      expect(unreconciled.health.summary.ordersOverdueForReconciliation).toBe(
        before.health.summary.ordersOverdueForReconciliation + 1
      );
      expect(unreconciled.dashboard.metrics.orders_reconcile_due).toBe(
        before.dashboard.metrics.orders_reconcile_due + 1
      );
      expect(unreconciled.dashboard.metrics.orders_reconcile_overdue).toBe(
        before.dashboard.metrics.orders_reconcile_overdue + 1
      );
      expect(unreconciled.health.reconciliationCandidates).toContainEqual(
        expect.objectContaining({ id: order.id })
      );
    } finally {
      if (orderId) await pool.query("DELETE FROM orders WHERE id = $1", [orderId]);
      await pool.query("DELETE FROM credit_accounts WHERE user_id = $1", [buyer.userId]);
      await pool.query("DELETE FROM users WHERE id = $1", [buyer.userId]);
      await pool.query("DELETE FROM credit_packages WHERE id = $1", [credits.id]);
    }
  });

  it("records sanitized SMS delivery failures and exposes them to operations", async () => {
    const failingSms = {
      name: "aliyun",
      isConfigured: () => true,
      sendVerificationCode: async () => {
        throw new SmsDeliveryError(
          "The SMS provider rejected the message.",
          "isv.BUSINESS_LIMIT_CONTROL",
          "provider-request-1"
        );
      }
    };
    const authService = new AuthService(pool, config, failingSms);
    const phone = uniquePhone("+86130");

    await expect(authService.requestCode(phone, "127.0.0.1")).rejects.toMatchObject({
      code: "sms_send_failed"
    });
    const stored = await pool.query<{
      status: string;
      failure_code: string | null;
      failure_at: Date | null;
    }>(
      `SELECT status, failure_code, failure_at
       FROM phone_verifications
       WHERE phone = $1
       ORDER BY created_at DESC LIMIT 1`,
      [phone]
    );
    expect(stored.rows[0]).toMatchObject({
      status: "failed",
      failure_code: "isv.BUSINESS_LIMIT_CONTROL"
    });
    expect(stored.rows[0]?.failure_at).toBeTruthy();

    const response = await app.inject({
      method: "GET",
      url: "/v1/admin/sms-health",
      headers: bearer(adminToken)
    });
    expect(response.statusCode, response.body).toBe(200);
    const health = response.json() as {
      providerConfigured: boolean;
      summary: { failed24h: number };
      failureCodeCounts24h: Array<{ failureCode: string; count: number }>;
      recentFailures: Array<Record<string, unknown>>;
    };
    expect(health.providerConfigured).toBe(false);
    expect(health.summary.failed24h).toBeGreaterThanOrEqual(1);
    expect(health.failureCodeCounts24h).toContainEqual(
      expect.objectContaining({ failureCode: "isv.BUSINESS_LIMIT_CONTROL" })
    );
    const failure = health.recentFailures.find((item) => item.phone === phone);
    expect(failure).toMatchObject({ failure_code: "isv.BUSINESS_LIMIT_CONTROL" });
    expect(failure).not.toHaveProperty("code_hash");

    const unauthorized = await app.inject({ method: "GET", url: "/v1/admin/sms-health" });
    expect(unauthorized.statusCode).toBe(401);
  });

  it("grants a paid case entitlement exactly once under concurrent callbacks", async () => {
    const buyer = await createUserWithSession("+8613900000021");
    const product = await insertCaseProduct({
      sku: `PAID_CASE_${randomUUID().slice(0, 8).toUpperCase()}`,
      slug: `paid-case-${randomUUID().slice(0, 8)}`,
      accessType: "paid",
      priceCents: 1888
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "case_product", caseProductId: product.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };

    const shared = {
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: 1888
    };
    const [first, second] = await Promise.all([
      postPaymentCallback({ ...shared, providerEventId: randomUUID() }),
      postPaymentCallback({ ...shared, providerEventId: randomUUID() })
    ]);
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);

    const entitlements = await pool.query<{ id: string; source: string; order_id: string }>(
      `SELECT id, source, order_id FROM case_entitlements
       WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NULL`,
      [buyer.userId, product.id]
    );
    expect(entitlements.rows).toHaveLength(1);
    expect(entitlements.rows[0]).toMatchObject({ source: "purchase", order_id: order.id });
    const orderState = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(orderState.rows[0]?.status).toBe("paid");
    const events = await pool.query("SELECT id FROM payment_events WHERE order_id = $1", [
      order.id
    ]);
    expect(events.rows).toHaveLength(2);
  });

  it("credits a package once when the same provider event arrives concurrently", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86135"));
    const credits = await insertPackage({
      code: `SAME_EVENT_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 500,
      points: 800
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };

    const providerEventId = `same-${randomUUID()}`;
    const callback = {
      providerEventId,
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents
    };
    const responses = await Promise.all([
      postPaymentCallback(callback),
      postPaymentCallback(callback),
      postPaymentCallback(callback)
    ]);
    for (const response of responses) {
      expect(response.statusCode, response.body).toBe(200);
    }

    expect(await balanceOf(buyer.userId)).toBe(800n);
    const events = await pool.query("SELECT id FROM payment_events WHERE provider_event_id = $1", [
      providerEventId
    ]);
    expect(events.rows).toHaveLength(1);
    const orderState = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(orderState.rows[0]?.status).toBe("paid");
  });

  it("does not fulfil an order when a verified refund arrives before payment", async () => {
    const buyer = await createUserWithSession("+8613900000010");
    const credits = await insertPackage({
      code: `REFUND_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 500,
      points: 800
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };

    const refund = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "refund_succeeded",
      eventType: "REFUND.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents
    });
    expect(refund.statusCode).toBe(200);

    const earlyRefundState = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(earlyRefundState.rows[0]?.status).toBe("refund_review");

    const paymentAfterRefund = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents
    });
    expect(paymentAfterRefund.statusCode).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(0n);
    expect(
      (
        await pool.query(
          "SELECT id FROM credit_ledger WHERE reference_type = 'order' AND reference_id = $1",
          [order.id]
        )
      ).rows
    ).toHaveLength(0);

    const finalState = await pool.query<{ status: string }>(
      "SELECT status FROM orders WHERE id = $1",
      [order.id]
    );
    expect(finalState.rows[0]?.status).toBe("refund_review");
  });

  it("reconciles a refund manually with audit and idempotent point reversal", async () => {
    const buyer = await createUserWithSession("+8613900000022");
    const credits = await insertPackage({
      code: `REFUND_MANUAL_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 666,
      points: 900
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const paid = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents
    });
    expect(paid.statusCode).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(900n);

    const unconfirmed = await app.inject({
      method: "POST",
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(),
      payload: {
        reason: "refund not yet completed externally",
        externalRefundReference: `WX-UNCONFIRMED-${randomUUID()}`,
        externalRefundConfirmed: false,
        reversePoints: true,
        revokeEntitlement: false
      }
    });
    expect(unconfirmed.statusCode, unconfirmed.body).toBe(400);
    expect(await balanceOf(buyer.userId)).toBe(900n);

    const refundKey = randomUUID();
    const refundRequest = {
      method: "POST" as const,
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(refundKey),
      payload: {
        reason: "verified external refund",
        externalRefundReference: `WX-REFUND-${randomUUID()}`,
        externalRefundConfirmed: true,
        reversePoints: true,
        revokeEntitlement: false
      }
    };
    const refund = await app.inject(refundRequest);
    expect(refund.statusCode, refund.body).toBe(200);
    expect(refund.json()).toMatchObject({
      status: "refunded",
      reversedPoints: 900,
      outstandingPoints: 0
    });
    expect(await balanceOf(buyer.userId)).toBe(0n);

    const replay = await app.inject(refundRequest);
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json().replayed).toBe(true);

    const orderState = await pool.query<{
      status: string;
      amount_cents: string;
      metadata: Record<string, unknown>;
    }>("SELECT status, amount_cents, metadata FROM orders WHERE id = $1", [order.id]);
    expect(orderState.rows[0]?.status).toBe("refunded");
    expect(orderState.rows[0]?.amount_cents).toBe(String(credits.priceCents));
    expect(orderState.rows[0]?.metadata.manualRefund).toMatchObject({
      reason: "verified external refund",
      reversedPoints: "900"
    });
    const reversals = await pool.query<{ amount: string }>(
      `SELECT ledger.amount FROM credit_ledger ledger
       JOIN order_refunds refund ON refund.id::text = ledger.reference_id
       WHERE ledger.reference_type = 'order_refund'
         AND refund.order_id = $1
         AND ledger.entry_type = 'refund_reversal'`,
      [order.id]
    );
    expect(reversals.rows).toHaveLength(1);
    expect(reversals.rows[0]?.amount).toBe("-900");
    const audit = await pool.query(
      "SELECT id FROM audit_logs WHERE action = 'order.manual_refund' AND resource_id = $1",
      [order.id]
    );
    expect(audit.rows).toHaveLength(1);
  });

  it("applies provider partial refunds cumulatively and deduplicates across callback ids", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86131"));
    const credits = await insertPackage({
      code: `REFUND_PARTIAL_PROVIDER_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 1000,
      points: 1000
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const paid = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: 1000
    });
    expect(paid.statusCode, paid.body).toBe(200);

    const firstRefund = {
      providerEventId: randomUUID(),
      kind: "refund_succeeded",
      eventType: "REFUND.SUCCESS",
      orderNo: order.orderNo,
      amountCents: 1000,
      refundAmountCents: 400,
      providerRefundId: `wx-refund-${randomUUID()}`,
      providerRefundNo: `out-refund-${randomUUID()}`
    };
    const first = await postPaymentCallback(firstRefund);
    expect(first.statusCode, first.body).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(600n);
    const afterFirst = await pool.query<{
      status: string;
      refunded_amount_cents: string;
      reversed_points: string;
    }>("SELECT status, refunded_amount_cents, reversed_points FROM orders WHERE id = $1", [
      order.id
    ]);
    expect(afterFirst.rows[0]).toEqual({
      status: "refund_review",
      refunded_amount_cents: "400",
      reversed_points: "400"
    });

    const second = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "refund_succeeded",
      eventType: "REFUND.SUCCESS",
      orderNo: order.orderNo,
      amountCents: 1000,
      refundAmountCents: 600,
      providerRefundId: `wx-refund-${randomUUID()}`,
      providerRefundNo: `out-refund-${randomUUID()}`
    });
    expect(second.statusCode, second.body).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(0n);
    const afterSecond = await pool.query<{
      status: string;
      refunded_amount_cents: string;
      reversed_points: string;
      refunded_at: Date | null;
    }>(
      "SELECT status, refunded_amount_cents, reversed_points, refunded_at FROM orders WHERE id = $1",
      [order.id]
    );
    expect(afterSecond.rows[0]).toMatchObject({
      status: "refunded",
      refunded_amount_cents: "1000",
      reversed_points: "1000"
    });
    expect(afterSecond.rows[0]?.refunded_at).not.toBeNull();

    const duplicate = await postPaymentCallback({
      ...firstRefund,
      providerEventId: randomUUID()
    });
    expect(duplicate.statusCode, duplicate.body).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(0n);
    const refundRows = await pool.query<{ count: string; reversed: string }>(
      `SELECT count(*)::text AS count, COALESCE(sum(reversed_points), 0)::text AS reversed
       FROM order_refunds WHERE order_id = $1`,
      [order.id]
    );
    expect(refundRows.rows[0]).toEqual({ count: "2", reversed: "1000" });
    const reversalRows = await pool.query<{ amount: string }>(
      `SELECT ledger.amount FROM credit_ledger ledger
       JOIN order_refunds refund ON refund.id::text = ledger.reference_id
       WHERE refund.order_id = $1 AND ledger.entry_type = 'refund_reversal'
       ORDER BY ledger.created_at`,
      [order.id]
    );
    expect(reversalRows.rows.map((row) => row.amount)).toEqual(["-400", "-600"]);
  });

  it("reconciles manual partial refunds exactly once across new idempotency keys", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86130"));
    const credits = await insertPackage({
      code: `REFUND_PARTIAL_MANUAL_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 900,
      points: 900
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const paid = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: 900
    });
    expect(paid.statusCode, paid.body).toBe(200);

    const externalReference = `WX-REFUND-PARTIAL-${randomUUID()}`;
    const firstRequest = {
      method: "POST" as const,
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(),
      payload: {
        reason: "first verified partial refund",
        externalRefundReference: externalReference,
        refundAmountCents: 300,
        externalRefundConfirmed: true,
        reversePoints: true,
        revokeEntitlement: false
      }
    };
    const first = await app.inject(firstRequest);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({
      status: "refund_review",
      refundAmountCents: 300,
      refundedAmountCents: 300,
      reversedPoints: 300,
      totalReversedPoints: 300
    });
    expect(await balanceOf(buyer.userId)).toBe(600n);

    const replayWithNewKey = await app.inject({
      ...firstRequest,
      headers: adminHeaders()
    });
    expect(replayWithNewKey.statusCode, replayWithNewKey.body).toBe(200);
    expect(replayWithNewKey.json()).toMatchObject({
      replayed: true,
      status: "refund_review",
      refundAmountCents: 300,
      refundedAmountCents: 300,
      reversedPoints: 300,
      totalReversedPoints: 300
    });
    expect(await balanceOf(buyer.userId)).toBe(600n);

    const conflictingAmount = await app.inject({
      ...firstRequest,
      headers: adminHeaders(),
      payload: { ...firstRequest.payload, refundAmountCents: 301 }
    });
    expect(conflictingAmount.statusCode, conflictingAmount.body).toBe(409);
    expect(conflictingAmount.json().error.code).toBe("refund_reference_conflict");

    const second = await app.inject({
      method: "POST",
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(),
      payload: {
        reason: "second verified partial refund",
        externalRefundReference: `WX-REFUND-PARTIAL-${randomUUID()}`,
        refundAmountCents: 600,
        externalRefundConfirmed: true,
        reversePoints: true,
        revokeEntitlement: false
      }
    });
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json()).toMatchObject({
      status: "refunded",
      refundAmountCents: 600,
      refundedAmountCents: 900,
      reversedPoints: 600,
      totalReversedPoints: 900
    });
    expect(await balanceOf(buyer.userId)).toBe(0n);

    const orderState = await pool.query<{
      status: string;
      refunded_amount_cents: string;
      reversed_points: string;
    }>("SELECT status, refunded_amount_cents, reversed_points FROM orders WHERE id = $1", [
      order.id
    ]);
    expect(orderState.rows[0]).toEqual({
      status: "refunded",
      refunded_amount_cents: "900",
      reversed_points: "900"
    });

    const fullRefundReplayWithNewKey = await app.inject({
      ...firstRequest,
      headers: adminHeaders()
    });
    expect(fullRefundReplayWithNewKey.statusCode, fullRefundReplayWithNewKey.body).toBe(200);
    expect(fullRefundReplayWithNewKey.json()).toMatchObject({
      replayed: true,
      status: "refunded",
      refundAmountCents: 300,
      refundedAmountCents: 900,
      reversedPoints: 300,
      totalReversedPoints: 900
    });
    expect(await balanceOf(buyer.userId)).toBe(0n);

    const reversals = await pool.query<{ amount: string }>(
      `SELECT ledger.amount FROM credit_ledger ledger
       JOIN order_refunds refund ON refund.id::text = ledger.reference_id
       WHERE refund.order_id = $1 AND ledger.entry_type = 'refund_reversal'
       ORDER BY ledger.created_at`,
      [order.id]
    );
    expect(reversals.rows.map((row) => row.amount)).toEqual(["-300", "-600"]);
    const audits = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_logs
       WHERE action = 'order.manual_refund' AND resource_id = $1`,
      [order.id]
    );
    expect(audits.rows[0]?.count).toBe("2");
  });

  it("records the configured payment provider fee exactly once per paid order", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86132"));
    const credits = await insertPackage({
      code: `PAYMENT_FEE_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 1299,
      points: 2000
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const event = {
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: 1299
    };
    expect((await postPaymentCallback(event)).statusCode).toBe(200);
    expect((await postPaymentCallback(event)).statusCode).toBe(200);

    const costs = await pool.query<{
      provider: string;
      provider_event_id: string;
      cost_micros: string;
      metadata: Record<string, unknown>;
    }>(
      `SELECT provider, provider_event_id, cost_micros, metadata
       FROM cost_events
       WHERE event_type = 'payment_fee' AND metadata->>'orderId' = $1`,
      [order.id]
    );
    expect(costs.rows).toHaveLength(1);
    expect(costs.rows[0]).toMatchObject({
      provider: "test_payment",
      provider_event_id: `payment_fee:${event.providerEventId}`,
      cost_micros: "77940",
      metadata: {
        orderNo: order.orderNo,
        amountCents: "1299",
        paymentFeeBps: 60
      }
    });
  });

  it("reverses only the available balance when a refund outruns already-consumed points", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86139"));
    const credits = await insertPackage({
      code: `REFUND_RESERVED_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 667,
      points: 900
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const paid = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents
    });
    expect(paid.statusCode).toBe(200);
    expect(await balanceOf(buyer.userId)).toBe(900n);

    // Spend 300 points first. The active reservation below then holds another
    // 300, so the refund can only claw back the remaining 300.
    const consumedKey = `refund-consumed-${randomUUID()}`;
    await pool.query(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million, effective_at
       ) VALUES ($1, $1, 300, 0, 0, now() - interval '1 minute')`,
      [consumedKey]
    );
    await new CreditService(pool).chargeUsage({
      userId: buyer.userId,
      modelKey: consumedKey,
      inputTokens: 1_000_000n,
      cachedInputTokens: 0n,
      outputTokens: 0n,
      idempotencyKey: `refund-consumed-charge-${randomUUID()}`
    });
    expect(await balanceOf(buyer.userId)).toBe(600n);

    const modelKey = `refund-reserved-${randomUUID()}`;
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
       ) VALUES ($1, $2, $3, 300, '{}'::jsonb, 'reserved', $4, now() + interval '1 hour')`,
      [buyer.userId, modelPriceId, modelKey, `refund-reserved-${randomUUID()}`]
    );

    const refund = await app.inject({
      method: "POST",
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(),
      payload: {
        reason: "verified external refund with active reservation",
        externalRefundReference: `WX-REFUND-RESERVED-${randomUUID()}`,
        externalRefundConfirmed: true,
        reversePoints: true,
        revokeEntitlement: false
      }
    });
    expect(refund.statusCode, refund.body).toBe(200);
    expect(refund.json()).toMatchObject({
      status: "refunded",
      reversedPoints: 300,
      outstandingPoints: 0
    });
    expect(await balanceOf(buyer.userId)).toBe(300n);

    const orderState = await pool.query<{ metadata: Record<string, unknown> }>(
      "SELECT metadata FROM orders WHERE id = $1",
      [order.id]
    );
    expect(orderState.rows[0]?.metadata.manualRefund).toMatchObject({
      reversedPoints: "300",
      outstandingPoints: "0"
    });
    const accountHold = await pool.query<{
      outstanding_points: string;
      model_access_blocked_at: Date | null;
    }>(
      "SELECT outstanding_points, model_access_blocked_at FROM credit_accounts WHERE user_id = $1",
      [buyer.userId]
    );
    expect(accountHold.rows[0]).toMatchObject({
      outstanding_points: "0",
      model_access_blocked_at: null
    });
    // The legacy reservation still owns its 300 points, which is why the refund
    // could only reverse the other 300. It creates no debt for the buyer.
    const reservation = await pool.query<{ status: string; reserved_points: string }>(
      "SELECT status, reserved_points FROM usage_reservations WHERE user_id = $1",
      [buyer.userId]
    );
    expect(reservation.rows[0]).toMatchObject({ status: "reserved", reserved_points: "300" });

    const afterRefund = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(buyer.token)
    });
    expect(afterRefund.statusCode, afterRefund.body).toBe(200);
    expect(afterRefund.json()).toMatchObject({
      balance: 300,
      reservedPoints: 300,
      availableBalance: 0
    });
  });

  it("lists pending model settlements and lets an operator settle or write them off idempotently", async () => {
    const user = await createUserWithSession(uniquePhone("+86135"), { balance: 1_000n });
    const settleTarget = await insertPendingReservation({
      userId: user.userId,
      modelKey: `admin-settle-${randomUUID()}`,
      reservedPoints: 100
    });
    const writeOffTarget = await insertPendingReservation({
      userId: user.userId,
      modelKey: `admin-write-off-${randomUUID()}`,
      reservedPoints: 200
    });

    const queue = await app.inject({
      method: "GET",
      url: "/v1/admin/settlements?limit=200&offset=0",
      headers: bearer(adminToken)
    });
    expect(queue.statusCode, queue.body).toBe(200);
    const queueBody = queue.json() as {
      items: Array<{ id: string; userId: string; settlementError: string | null }>;
    };
    expect(queueBody.items.find((item) => item.id === settleTarget.id)).toMatchObject({
      userId: user.userId,
      settlementError: "upstream_usage_missing"
    });
    expect(queueBody.items.find((item) => item.id === writeOffTarget.id)).toMatchObject({
      userId: user.userId,
      settlementError: "upstream_usage_missing"
    });

    const settleKey = randomUUID();
    const settleRequest = {
      method: "POST" as const,
      url: `/v1/admin/settlements/${settleTarget.id}/settle`,
      headers: adminHeaders(settleKey),
      payload: {
        inputTokens: 10,
        cachedInputTokens: 0,
        outputTokens: 5,
        providerRequestId: `manual-${randomUUID()}`,
        reason: "manual reconciliation after provider usage review"
      }
    };
    const settled = await app.inject(settleRequest);
    expect(settled.statusCode, settled.body).toBe(200);
    expect(settled.json()).toMatchObject({
      reservationId: settleTarget.id,
      status: "settled",
      reservedPoints: 100,
      releasedPoints: 85,
      usage: { chargedPoints: 15 }
    });
    const settledReplay = await app.inject(settleRequest);
    expect(settledReplay.statusCode, settledReplay.body).toBe(200);
    expect(settledReplay.json().replayed).toBe(true);
    expect(await balanceOf(user.userId)).toBe(985n);
    const settledRows = await pool.query<{ status: string; settled_at: Date | null }>(
      "SELECT status, settled_at FROM usage_reservations WHERE id = $1",
      [settleTarget.id]
    );
    expect(settledRows.rows[0]?.status).toBe("settled");
    expect(settledRows.rows[0]?.settled_at).not.toBeNull();
    const usageRows = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM usage_records WHERE reservation_id = $1",
      [settleTarget.id]
    );
    expect(usageRows.rows[0]?.count).toBe("1");

    const writeOffKey = randomUUID();
    const writeOffRequest = {
      method: "POST" as const,
      url: `/v1/admin/settlements/${writeOffTarget.id}/write-off`,
      headers: adminHeaders(writeOffKey),
      payload: { reason: "upstream usage unavailable after manual investigation" }
    };
    const writtenOff = await app.inject(writeOffRequest);
    expect(writtenOff.statusCode, writtenOff.body).toBe(200);
    expect(writtenOff.json()).toMatchObject({
      reservationId: writeOffTarget.id,
      status: "released",
      releasedPoints: 200,
      alreadyReleased: false
    });
    const writtenOffReplay = await app.inject(writeOffRequest);
    expect(writtenOffReplay.statusCode, writtenOffReplay.body).toBe(200);
    expect(writtenOffReplay.json().replayed).toBe(true);
    expect(await balanceOf(user.userId)).toBe(985n);
    const releasedRows = await pool.query<{
      status: string;
      release_reason: string | null;
      released_at: Date | null;
    }>(
      "SELECT status, release_reason, released_at FROM usage_reservations WHERE id = $1",
      [writeOffTarget.id]
    );
    expect(releasedRows.rows[0]?.status).toBe("released");
    expect(releasedRows.rows[0]?.released_at).not.toBeNull();
    expect(releasedRows.rows[0]?.release_reason).toContain(
      "upstream usage unavailable after manual investigation"
    );

    const audits = await pool.query<{ action: string; count: string }>(
      `SELECT action, count(*)::text AS count FROM audit_logs
       WHERE resource_id IN ($1, $2)
       GROUP BY action
       ORDER BY action`,
      [settleTarget.id, writeOffTarget.id]
    );
    expect(audits.rows).toEqual([
      { action: "usage_reservation.manual_settle", count: "1" },
      { action: "usage_reservation.write_off", count: "1" }
    ]);

    const queueAfter = await app.inject({
      method: "GET",
      url: "/v1/admin/settlements?limit=200&offset=0",
      headers: bearer(adminToken)
    });
    expect(queueAfter.statusCode, queueAfter.body).toBe(200);
    const queueAfterBody = queueAfter.json() as { items: Array<{ id: string }> };
    expect(queueAfterBody.items.some((item) => item.id === settleTarget.id)).toBe(false);
    expect(queueAfterBody.items.some((item) => item.id === writeOffTarget.id)).toBe(false);
  });

  it("reconciles a paid case refund with amount, entitlement revocation, audit, and idempotency", async () => {
    const buyer = await createUserWithSession("+8613900000023");
    const product = await insertCaseProduct({
      sku: `REFUND_CASE_${randomUUID().slice(0, 8).toUpperCase()}`,
      slug: `refund-case-${randomUUID().slice(0, 8)}`,
      accessType: "paid",
      priceCents: 4321
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "case_product", caseProductId: product.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as {
      id: string;
      orderNo: string;
      amountCents: number;
    };
    expect(order.amountCents).toBe(4321);

    const paid = await postPaymentCallback({
      providerEventId: randomUUID(),
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: 4321
    });
    expect(paid.statusCode, paid.body).toBe(200);
    const entitlementBefore = await pool.query<{ id: string }>(
      `SELECT id FROM case_entitlements
       WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NULL`,
      [buyer.userId, product.id]
    );
    expect(entitlementBefore.rows).toHaveLength(1);

    const refundKey = randomUUID();
    const refundRequest = {
      method: "POST" as const,
      url: `/v1/admin/orders/${order.id}/manual-refund`,
      headers: adminHeaders(refundKey),
      payload: {
        reason: "verified external refund for paid case",
        externalRefundReference: `WX-REFUND-CASE-${randomUUID()}`,
        externalRefundConfirmed: true,
        reversePoints: true,
        revokeEntitlement: true
      }
    };
    const refund = await app.inject(refundRequest);
    expect(refund.statusCode, refund.body).toBe(200);
    expect(refund.json()).toMatchObject({
      status: "refunded",
      reversedPoints: 0,
      outstandingPoints: 0,
      revokedEntitlementId: entitlementBefore.rows[0]?.id
    });

    const replay = await app.inject(refundRequest);
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json().replayed).toBe(true);

    const duplicateReconciliation = await app.inject({
      ...refundRequest,
      headers: adminHeaders()
    });
    expect(duplicateReconciliation.statusCode, duplicateReconciliation.body).toBe(200);
    expect(duplicateReconciliation.json()).toMatchObject({
      replayed: true,
      status: "refunded",
      refundAmountCents: 4321,
      refundedAmountCents: 4321,
      revokedEntitlementId: entitlementBefore.rows[0]?.id
    });

    const newRefundOnFullyRefundedOrder = await app.inject({
      ...refundRequest,
      headers: adminHeaders(),
      payload: {
        ...refundRequest.payload,
        externalRefundReference: `WX-REFUND-CASE-${randomUUID()}`
      }
    });
    expect(newRefundOnFullyRefundedOrder.statusCode, newRefundOnFullyRefundedOrder.body).toBe(409);
    expect(newRefundOnFullyRefundedOrder.json().error.code).toBe("order_not_refundable");

    const orderState = await pool.query<{
      status: string;
      amount_cents: string;
      refunded_at: Date | null;
    }>("SELECT status, amount_cents, refunded_at FROM orders WHERE id = $1", [order.id]);
    expect(orderState.rows[0]).toMatchObject({ status: "refunded", amount_cents: "4321" });
    expect(orderState.rows[0]?.refunded_at).not.toBeNull();

    const entitlementAfter = await pool.query<{
      revoked_at: Date | null;
      revoke_reason: string | null;
    }>("SELECT revoked_at, revoke_reason FROM case_entitlements WHERE id = $1", [
      entitlementBefore.rows[0]?.id
    ]);
    expect(entitlementAfter.rows[0]?.revoked_at).not.toBeNull();
    expect(entitlementAfter.rows[0]?.revoke_reason).toBe("verified external refund for paid case");

    const audit = await pool.query(
      "SELECT id FROM audit_logs WHERE action = 'order.manual_refund' AND resource_id = $1",
      [order.id]
    );
    expect(audit.rows).toHaveLength(1);
  });

  it("enforces case product pricing, shelf state, and admin entitlement grant/revoke idempotency", async () => {
    const user = await createUserWithSession("+8613900000024");
    const suffix = randomUUID().slice(0, 8).toUpperCase();

    const invalidFree = await app.inject({
      method: "POST",
      url: "/v1/admin/case-products",
      headers: adminHeaders(),
      payload: {
        sku: `INVALID_FREE_${suffix}`,
        caseId: `invalid-free-${suffix.toLowerCase()}`,
        slug: `invalid-free-${suffix.toLowerCase()}`,
        title: "Invalid free case",
        accessType: "free",
        priceCents: 1
      }
    });
    expect(invalidFree.statusCode, invalidFree.body).toBe(400);
    expect(invalidFree.json().error.code).toBe("invalid_case_price");

    const invalidPaid = await app.inject({
      method: "POST",
      url: "/v1/admin/case-products",
      headers: adminHeaders(),
      payload: {
        sku: `INVALID_PAID_${suffix}`,
        caseId: `invalid-paid-${suffix.toLowerCase()}`,
        slug: `invalid-paid-${suffix.toLowerCase()}`,
        title: "Invalid paid case",
        accessType: "paid",
        priceCents: 0
      }
    });
    expect(invalidPaid.statusCode, invalidPaid.body).toBe(400);
    expect(invalidPaid.json().error.code).toBe("invalid_case_price");

    const create = await app.inject({
      method: "POST",
      url: "/v1/admin/case-products",
      headers: adminHeaders(),
      payload: {
        sku: `CASE_ENTITLEMENT_${suffix}`,
        caseId: `case-entitlement-${suffix.toLowerCase()}`,
        slug: `case-entitlement-${suffix.toLowerCase()}`,
        title: "Entitlement integration case",
        accessType: "paid",
        priceCents: 2999,
        isActive: true
      }
    });
    expect(create.statusCode, create.body).toBe(201);
    const product = create.json().caseProduct as { id: string; isActive: boolean };

    const shelfOff = await app.inject({
      method: "PATCH",
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { isActive: false }
    });
    expect(shelfOff.statusCode, shelfOff.body).toBe(200);
    expect(shelfOff.json().caseProduct.isActive).toBe(false);

    const grantKey = randomUUID();
    const grantRequest = {
      method: "POST" as const,
      url: `/v1/admin/users/${user.userId}/case-entitlements`,
      headers: adminHeaders(grantKey),
      payload: { caseProductId: product.id, reason: "integration grant" }
    };
    const grant = await app.inject(grantRequest);
    expect(grant.statusCode, grant.body).toBe(201);
    expect(grant.json()).toMatchObject({ newlyGranted: true });
    const entitlementId = grant.json().id as string;
    const grantAuditAfterFirst = await pool.query(
      "SELECT id FROM audit_logs WHERE action = 'user.case_grant' AND resource_id = $1",
      [entitlementId]
    );
    expect(grantAuditAfterFirst.rows).toHaveLength(1);

    const grantReplay = await app.inject(grantRequest);
    expect(grantReplay.statusCode, grantReplay.body).toBe(201);
    expect(grantReplay.json().replayed).toBe(true);
    const grantAuditAfterReplay = await pool.query(
      "SELECT id FROM audit_logs WHERE action = 'user.case_grant' AND resource_id = $1",
      [entitlementId]
    );
    expect(grantAuditAfterReplay.rows).toHaveLength(1);

    const grantAgain = await app.inject({
      ...grantRequest,
      headers: adminHeaders()
    });
    expect(grantAgain.statusCode, grantAgain.body).toBe(200);
    expect(grantAgain.json().newlyGranted).toBe(false);

    const revokeKey = randomUUID();
    const revokeRequest = {
      method: "POST" as const,
      url: `/v1/admin/users/${user.userId}/case-entitlements/${product.id}/revoke`,
      headers: adminHeaders(revokeKey),
      payload: { reason: "integration revoke" }
    };
    const revoke = await app.inject(revokeRequest);
    expect(revoke.statusCode, revoke.body).toBe(200);
    expect(revoke.json().revoked).toBe(true);

    const revokeReplay = await app.inject(revokeRequest);
    expect(revokeReplay.statusCode, revokeReplay.body).toBe(200);
    expect(revokeReplay.json().replayed).toBe(true);

    const entitlement = await pool.query<{ revoked_at: Date | null; revoke_reason: string | null }>(
      "SELECT revoked_at, revoke_reason FROM case_entitlements WHERE user_id = $1 AND case_product_id = $2",
      [user.userId, product.id]
    );
    expect(entitlement.rows).toHaveLength(1);
    expect(entitlement.rows[0]?.revoked_at).not.toBeNull();
    expect(entitlement.rows[0]?.revoke_reason).toBe("integration revoke");

    const audits = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs
       WHERE (action = 'user.case_grant' OR action = 'user.case_revoke')
         AND resource_id = $1`,
      [entitlementId]
    );
    expect(audits.rows.filter((row) => row.action === "user.case_grant")).toHaveLength(2);
    expect(audits.rows.filter((row) => row.action === "user.case_revoke")).toHaveLength(1);
  });

  it("reads and writes structured trial, commerce, and support settings with schema enforcement", async () => {
    const validUpdates = [
      {
        key: "trial",
        value: {
          enabled: false,
          durationDays: 5,
          points: 1234,
          eligibleModelKeys: ["deepseek-chat"]
        }
      },
      {
        key: "commerce",
        value: {
          pointsPerYuan: 1200,
          currency: "CNY",
          orderExpiryMinutes: 45,
          paymentFeeBps: 60
        }
      },
      {
        key: "support",
        value: {
          email: "support@soma.test",
          responseWindowHours: 48,
          refundPolicy: "manual_review"
        }
      }
    ];

    for (const update of validUpdates) {
      const saved = await app.inject({
        method: "PUT",
        url: `/v1/admin/settings/${update.key}`,
        headers: adminHeaders(),
        payload: { value: update.value, description: `Integration ${update.key} settings` }
      });
      expect(saved.statusCode, saved.body).toBe(200);
      expect(saved.json().setting.value).toEqual(update.value);

      const read = await app.inject({
        method: "GET",
        url: `/v1/admin/settings/${update.key}`,
        headers: bearer(adminToken)
      });
      expect(read.statusCode, read.body).toBe(200);
      expect(read.json().setting.value).toEqual(update.value);
    }

    const invalidSettings = [
      { key: "trial", value: { enabled: true, durationDays: 0, points: 1, eligibleModelKeys: [] } },
      { key: "commerce", value: { pointsPerYuan: 10, currency: "USD", orderExpiryMinutes: 30 } },
      { key: "support", value: { email: null, responseWindowHours: 24, refundPolicy: "automatic" } }
    ];
    for (const invalid of invalidSettings) {
      const rejected = await app.inject({
        method: "PUT",
        url: `/v1/admin/settings/${invalid.key}`,
        headers: adminHeaders(),
        payload: { value: invalid.value }
      });
      expect(rejected.statusCode, rejected.body).toBe(400);
      expect(rejected.json().error.code).toBe("invalid_setting");
    }
  });

  it("fails closed for paid sales until operator, support, refund, and privacy disclosures are complete", async () => {
    const user = await createUserWithSession(uniquePhone("+86136"));
    const credits = await insertPackage({
      code: `GATE_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 900,
      points: 1200
    });
    const unactivated = await insertPackage({
      code: `GATE_OFF_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 1000,
      points: 1300,
      paidSalesEnabled: false
    });

    try {
      await pool.query(`UPDATE system_settings SET value = $1::jsonb WHERE key = 'paid_sales'`, [
        JSON.stringify({
          enabled: false,
          operatorLegalName: null,
          operatorRegisteredAddress: null,
          refundPolicyUrl: null,
          privacyRequestUrl: null,
          disclosureReviewedAt: null,
          disclosureReviewedBy: null
        })
      ]);
      await pool.query(
        `UPDATE system_settings SET value = value || '{"email":null}'::jsonb WHERE key = 'support'`
      );
      await pool.query(
        `UPDATE system_settings SET value = value ||
          '{"email":null,"wechat":null,"qq":null,"phone":null}'::jsonb
         WHERE key = 'customer_service'`
      );
      await pool.query(
        `UPDATE system_settings SET value = value || '{"termsUrl":null,"privacyUrl":null}'::jsonb
         WHERE key = 'site'`
      );

      const hidden = await app.inject({ method: "GET", url: "/v1/catalog/packages" });
      expect(hidden.statusCode, hidden.body).toBe(200);
      expect(hidden.json().items).toEqual([]);

      const blocked = await app.inject({
        method: "POST",
        url: "/v1/orders",
        headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
        payload: { kind: "credit_package", packageId: credits.id }
      });
      expect(blocked.statusCode, blocked.body).toBe(503);
      expect(blocked.json().error.code).toBe("paid_sales_not_ready");
      expect(blocked.json().error.details.blockers).toEqual(
        expect.arrayContaining([
          "paid_sales_disabled",
          "operator_legal_name_missing",
          "support_email_missing",
          "customer_service_channel_missing",
          "terms_url_missing",
          "privacy_url_missing"
        ])
      );
      const orders = await pool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM orders WHERE user_id = $1",
        [user.userId]
      );
      expect(orders.rows[0]?.count).toBe("0");

      const unconfiguredApp = await buildApp({
        config,
        pool,
        smsSender: sms,
        paymentProvider: new UnconfiguredPaymentProvider(),
        closePoolOnShutdown: false
      });
      try {
        const blockedBeforePaymentConfiguration = await unconfiguredApp.inject({
          method: "POST",
          url: "/v1/orders",
          headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
          payload: { kind: "credit_package", packageId: credits.id }
        });
        expect(blockedBeforePaymentConfiguration.statusCode).toBe(503);
        expect(blockedBeforePaymentConfiguration.json().error.code).toBe("paid_sales_not_ready");
      } finally {
        await unconfiguredApp.close();
      }
    } finally {
      await pool.query(
        `UPDATE system_settings SET value = value || '{"email":"support@soma.test"}'::jsonb WHERE key = 'support'`
      );
      await pool.query(
        `UPDATE system_settings SET value = value || '{"email":"support@soma.test"}'::jsonb
         WHERE key = 'customer_service'`
      );
      await pool.query(
        `UPDATE system_settings SET value = value ||
          '{"termsUrl":"https://soma.test/terms.html","privacyUrl":"https://soma.test/privacy.html"}'::jsonb
         WHERE key = 'site'`
      );
      await pool.query(`UPDATE system_settings SET value = $1::jsonb WHERE key = 'paid_sales'`, [
        JSON.stringify(readyPaidSalesSetting)
      ]);
    }

    const visible = await app.inject({ method: "GET", url: "/v1/catalog/packages" });
    expect(visible.statusCode, visible.body).toBe(200);
    expect(visible.json().items.some((item: { id: string }) => item.id === credits.id)).toBe(true);
    expect(visible.json().items.some((item: { id: string }) => item.id === unactivated.id)).toBe(
      false
    );
    const allowed = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(allowed.statusCode, allowed.body).toBe(201);

    const blockedByProduct = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: unactivated.id }
    });
    expect(blockedByProduct.statusCode, blockedByProduct.body).toBe(404);
    expect(blockedByProduct.json().error.code).toBe("credit_package_not_found");
  });

  it("moves campaigns through active, paused, active, and ended without isActive fields", async () => {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const create = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: `STATUS_CAMP_${suffix}`,
        name: "Campaign status integration",
        status: "active",
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 10,
        perUserLimit: 1
      }
    });
    expect(create.statusCode, create.body).toBe(201);
    const campaignId = create.json().campaign.id as string;

    const pause = await app.inject({
      method: "PATCH",
      url: `/v1/admin/campaigns/${campaignId}`,
      headers: adminHeaders(),
      payload: { status: "paused" }
    });
    expect(pause.statusCode, pause.body).toBe(200);
    expect(pause.json().campaign.status).toBe("paused");

    const resume = await app.inject({
      method: "PATCH",
      url: `/v1/admin/campaigns/${campaignId}`,
      headers: adminHeaders(),
      payload: { status: "active" }
    });
    expect(resume.statusCode, resume.body).toBe(200);
    expect(resume.json().campaign.status).toBe("active");

    const end = await app.inject({
      method: "DELETE",
      url: `/v1/admin/campaigns/${campaignId}`,
      headers: adminHeaders()
    });
    expect(end.statusCode, end.body).toBe(200);
    expect(end.json().campaign.status).toBe("ended");
  });

  it("bans a user, revokes existing sessions, and denies further access", async () => {
    const user = await createUserWithSession("+8613900000011");
    const ban = await app.inject({
      method: "POST",
      url: `/v1/admin/users/${user.userId}/ban`,
      headers: adminHeaders(),
      payload: { reason: "fraudulent activity confirmed" }
    });
    expect(ban.statusCode).toBe(200);
    expect(ban.json().user.status).toBe("banned");

    const denied = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: bearer(user.token)
    });
    expect(denied.statusCode, denied.body).toBe(401);
    expect(denied.json().error.code).toBe("invalid_session");

    const sessions = await pool.query<{ revoked_at: Date | null }>(
      "SELECT revoked_at FROM auth_sessions WHERE user_id = $1",
      [user.userId]
    );
    expect(sessions.rows.every((row) => row.revoked_at !== null)).toBe(true);
  });

  it("returns explicit 503 errors when production SMS and payment are unconfigured", async () => {
    const fallbackApp = await buildApp({
      config,
      pool,
      smsSender: new UnconfiguredSmsSender(),
      paymentProvider: new UnconfiguredPaymentProvider(),
      closePoolOnShutdown: false
    });
    try {
      const smsResponse = await fallbackApp.inject({
        method: "POST",
        url: "/v1/auth/phone/code",
        payload: { phone: "13800138009" }
      });
      expect(smsResponse.statusCode).toBe(503);
      expect(smsResponse.json().error.code).toBe("sms_not_configured");

      const user = await createUserWithSession("+8613900000012");
      const credits = await insertPackage({
        code: `NOPAY_${randomUUID().slice(0, 8).toUpperCase()}`,
        priceCents: 100,
        points: 100
      });
      const paymentResponse = await fallbackApp.inject({
        method: "POST",
        url: "/v1/orders",
        headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
        payload: { kind: "credit_package", packageId: credits.id }
      });
      expect(paymentResponse.statusCode).toBe(503);
      expect(paymentResponse.json().error.code).toBe("payment_not_configured");
    } finally {
      await fallbackApp.close();
    }
  });

  it("serves only the safe public operational config and enforces new setting schemas", async () => {
    const initial = await app.inject({ method: "GET", url: "/v1/config/public" });
    expect(initial.statusCode, initial.body).toBe(200);
    expect(initial.json()).toMatchObject({
      announcement: null,
      features: { caseStore: true, skillMarketplace: true },
      site: { siteName: "Soma", allowedPlatforms: ["windows"] }
    });

    const invalid = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/feature_flags",
      headers: adminHeaders(),
      payload: { value: { caseStore: "yes" } }
    });
    expect(invalid.statusCode, invalid.body).toBe(400);
    expect(invalid.json().error.code).toBe("invalid_setting");

    const now = Date.now();
    const saved = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/announcement",
      headers: adminHeaders(),
      payload: {
        value: {
          enabled: true,
          level: "warning",
          title: "维护通知",
          message: "今晚 22:00 进行短时维护。",
          startsAt: new Date(now - 60_000).toISOString(),
          endsAt: new Date(now + 3_600_000).toISOString(),
          dismissible: true,
          linkUrl: null,
          audience: "all"
        }
      }
    });
    expect(saved.statusCode, saved.body).toBe(200);

    const flags = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/feature_flags",
      headers: adminHeaders(),
      payload: {
        value: {
          caseStore: false,
          skillMarketplace: true,
          invitations: true,
          campaigns: true,
          notifications: false,
          scheduledTasks: false,
          remoteSkillUpdates: true,
          computerUse: false,
          trial: true
        }
      }
    });
    expect(flags.statusCode, flags.body).toBe(200);

    const customerService = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/customer_service",
      headers: adminHeaders(),
      payload: {
        value: {
          email: "support@soma.test",
          wechat: "soma-support",
          qq: null,
          phone: null,
          workingHours: "工作日 09:00-18:00",
          responseWindowHours: 24,
          helpUrl: null,
          wechatGroupQrUrl: "https://cdn.soma.test/wechat-group.png",
          wechatGroupName: "Soma 用户交流群",
          wechatGroupNote: "扫码加入微信群。"
        }
      }
    });
    expect(customerService.statusCode, customerService.body).toBe(200);

    const publicConfig = await app.inject({ method: "GET", url: "/v1/config/public" });
    expect(publicConfig.statusCode, publicConfig.body).toBe(200);
    expect(publicConfig.json()).toMatchObject({
      announcement: { level: "warning", title: "维护通知" },
      features: { caseStore: false, notifications: false },
      customerService: {
        wechatGroupQrUrl: "https://cdn.soma.test/wechat-group.png",
        wechatGroupName: "Soma 用户交流群"
      }
    });
    expect(JSON.stringify(publicConfig.json())).not.toContain("pointsPerYuan");
    expect(JSON.stringify(publicConfig.json())).not.toContain("OTP");

    const blockedCatalog = await app.inject({ method: "GET", url: "/v1/catalog/cases" });
    expect(blockedCatalog.statusCode, blockedCatalog.body).toBe(503);
    expect(blockedCatalog.json().error.code).toBe("feature_disabled");
    const restoreFlags = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/feature_flags",
      headers: adminHeaders(),
      payload: {
        value: {
          caseStore: true,
          skillMarketplace: true,
          invitations: true,
          campaigns: true,
          notifications: true,
          scheduledTasks: false,
          remoteSkillUpdates: true,
          computerUse: false,
          trial: true
        }
      }
    });
    expect(restoreFlags.statusCode, restoreFlags.body).toBe(200);

    const audit = await pool.query(
      `SELECT action FROM audit_logs WHERE action = 'system_setting.update' ORDER BY created_at DESC LIMIT 2`
    );
    expect(audit.rows).toHaveLength(2);
  });

  it("applies the trial model whitelist and expires unused trial points before paid balance", async () => {
    const suffix = randomUUID().slice(0, 8);
    const user = await createUserWithSession(uniquePhone("+861399"), { balance: 1_000n });
    const allowedModel = `trial-allowed-${suffix}`;
    const blockedModel = `trial-blocked-${suffix}`;
    await pool.query(
      `INSERT INTO model_prices (
         model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million, effective_at
       ) VALUES ($1, $1, 1000000, 0, 0, now() - interval '1 minute'),
                ($2, $2, 1000000, 0, 0, now() - interval '1 minute')`,
      [allowedModel, blockedModel]
    );
    await pool.query(
      `INSERT INTO trial_grants (user_id, points_granted, points_remaining, expires_at, eligible_model_keys)
       VALUES ($1, 1000, 1000, now() + interval '1 hour', ARRAY[$2]::text[])`,
      [user.userId, allowedModel]
    );

    const blocked = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-charges",
      headers: {
        "x-internal-token": config.internalApiToken!,
        "idempotency-key": randomUUID()
      },
      payload: {
        userId: user.userId,
        modelKey: blockedModel,
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 0
      }
    });
    expect(blocked.statusCode, blocked.body).toBe(403);
    expect(blocked.json().error.code).toBe("trial_model_not_eligible");

    const allowedKey = randomUUID();
    const allowed = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-charges",
      headers: {
        "x-internal-token": config.internalApiToken!,
        "idempotency-key": allowedKey
      },
      payload: {
        userId: user.userId,
        modelKey: allowedModel,
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 0
      }
    });
    expect(allowed.statusCode, allowed.body).toBe(201);
    expect(allowed.json().usage).toMatchObject({
      chargedPoints: 1,
      trialPointsCharged: 1,
      trialPointsRemaining: 999
    });

    const replay = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-charges",
      headers: {
        "x-internal-token": config.internalApiToken!,
        "idempotency-key": allowedKey
      },
      payload: {
        userId: user.userId,
        modelKey: allowedModel,
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 0
      }
    });
    expect(replay.statusCode, replay.body).toBe(201);
    expect(replay.json()).toMatchObject({
      replayed: true,
      usage: { trialPointsRemaining: 999 }
    });

    const balance = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(user.token)
    });
    expect(balance.json().trial).toMatchObject({ pointsRemaining: 999, active: true });

    await pool.query(
      "UPDATE trial_grants SET expires_at = now() - interval '1 minute' WHERE user_id = $1",
      [user.userId]
    );
    const expired = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-charges",
      headers: {
        "x-internal-token": config.internalApiToken!,
        "idempotency-key": randomUUID()
      },
      payload: {
        userId: user.userId,
        modelKey: allowedModel,
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 0
      }
    });
    // The work was already delivered, but the wallet is empty after expiry:
    // the charge is written off instead of creating a debt, and further
    // reservations are blocked.
    expect(expired.statusCode, expired.body).toBe(201);
    expect(expired.json().usage.chargedPoints).toBe(0);
    const settledBalance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [user.userId]
    );
    expect(settledBalance.rows[0]?.balance).toBe("0");

    const expiration = await pool.query(
      `SELECT amount FROM credit_ledger
       WHERE user_id = $1 AND entry_type = 'expiration'
       ORDER BY created_at DESC LIMIT 1`,
      [user.userId]
    );
    expect(expiration.rows[0]?.amount).toBe("-999");
  });

  it("expires a lapsed trial before reporting an account balance", async () => {
    const user = await createUserWithSession(uniquePhone("+86134"), { balance: 0n });
    await pool.query(
      `INSERT INTO trial_grants (user_id, points_granted, points_remaining, expires_at, eligible_model_keys)
       VALUES ($1, 1000, 1000, now() - interval '1 minute', ARRAY[]::text[])`,
      [user.userId]
    );

    const balance = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(user.token)
    });
    expect(balance.statusCode, balance.body).toBe(200);
    expect(balance.json()).toMatchObject({
      balance: 0,
      reservedPoints: 0,
      availableBalance: 0,
      trial: { pointsRemaining: 0, active: false }
    });
    const expired = await pool.query<{ expired_at: Date | null }>(
      "SELECT expired_at FROM trial_grants WHERE user_id = $1",
      [user.userId]
    );
    expect(expired.rows[0]?.expired_at).not.toBeNull();

    await pool.query(
      `UPDATE trial_grants
       SET points_remaining = 1000, expired_at = NULL, expires_at = now() - interval '1 minute'
       WHERE user_id = $1`,
      [user.userId]
    );
    const session = await app.inject({
      method: "GET",
      url: "/v1/auth/session",
      headers: bearer(user.token)
    });
    expect(session.statusCode, session.body).toBe(200);
    expect(session.json().user).toMatchObject({ balance: 0 });
    const expiredAfterSession = await pool.query<{ expired_at: Date | null }>(
      "SELECT expired_at FROM trial_grants WHERE user_id = $1",
      [user.userId]
    );
    expect(expiredAfterSession.rows[0]?.expired_at).not.toBeNull();
  });

  it("enforces new-user invite rules and per-inviter limits", async () => {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const inviter = await insertTestUser(pool, { phone: uniquePhone("+86139") });
    const oldUser = await createUserWithSession(uniquePhone("+86138"), {
      createdAt: new Date(Date.now() - 60_000)
    });
    const code = `NEWONLY${suffix}`;
    await pool.query(
      `INSERT INTO invite_codes (
         code, inviter_user_id, max_redemptions_per_inviter, new_user_only,
         invitee_reward_points, inviter_reward_points
       ) VALUES ($1, $2, 1, true, 10, 20)`,
      [code, inviter]
    );
    const newUser = await createUserWithSession(uniquePhone("+86137"), {
      createdAt: new Date(Date.now() + 2_000)
    });

    const denied = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(oldUser.token), "idempotency-key": randomUUID() },
      payload: { code }
    });
    expect(denied.statusCode, denied.body).toBe(409);
    expect(denied.json().error.code).toBe("invite_new_user_only");

    const first = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(newUser.token), "idempotency-key": randomUUID() },
      payload: { code }
    });
    expect(first.statusCode, first.body).toBe(201);

    const secondUser = await createUserWithSession(uniquePhone("+86136"), {
      createdAt: new Date(Date.now() + 3_000)
    });
    const limited = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(secondUser.token), "idempotency-key": randomUUID() },
      payload: { code }
    });
    expect(limited.statusCode, limited.body).toBe(409);
    expect(limited.json().error.code).toBe("invite_inviter_limit_reached");
  });

  it("does not publish a case without a verified signed package", async () => {
    const user = await createUserWithSession("+8613900000009");
    const product = await insertCaseProduct({
      sku: `LISTING_${randomUUID().slice(0, 8).toUpperCase()}`,
      slug: `listing-${randomUUID()}`,
      accessType: "free",
      priceCents: 0,
      withPackage: false
    });
    const draft = await app.inject({
      method: "PATCH",
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { listingStatus: "draft", isActive: true }
    });
    expect(draft.statusCode, draft.body).toBe(200);

    const hiddenCatalog = await app.inject({ method: "GET", url: "/v1/catalog/cases" });
    expect(hiddenCatalog.json().items.some((item: { id: string }) => item.id === product.id)).toBe(
      false
    );
    const hiddenClaim = await app.inject({
      method: "POST",
      url: `/v1/cases/${product.id}/claim-free`,
      headers: bearer(user.token),
      payload: {}
    });
    expect(hiddenClaim.statusCode).toBe(404);

    const published = await app.inject({
      method: "PATCH",
      url: `/v1/admin/case-products/${product.id}`,
      headers: adminHeaders(),
      payload: { listingStatus: "published" }
    });
    expect(published.statusCode, published.body).toBe(409);
    expect(published.json().error.code).toBe("case_package_required_for_publish");
    const stillHidden = await app.inject({ method: "GET", url: "/v1/catalog/cases" });
    expect(stillHidden.json().items.some((item: { id: string }) => item.id === product.id)).toBe(
      false
    );
  });

  it("blocks a paid case order before creation when the published package file is missing", async () => {
    const buyer = await createUserWithSession(uniquePhone("+86138"));
    const product = await insertCaseProduct({
      sku: `MISSING_PACKAGE_${randomUUID().slice(0, 8).toUpperCase()}`,
      slug: `missing-package-${randomUUID()}`,
      accessType: "paid",
      priceCents: 2600
    });
    expect(product.packageArtifact).not.toBeNull();

    const ordersBefore = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM orders WHERE user_id = $1",
      [buyer.userId]
    );
    const packagePath = join(
      casePackageRoot,
      basename(new URL(product.packageArtifact!.url).pathname)
    );
    rmSync(packagePath, { force: true });

    const response = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "case_product", caseProductId: product.id }
    });
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error.code).toBe("case_package_unavailable");

    const ordersAfter = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM orders WHERE user_id = $1",
      [buyer.userId]
    );
    expect(ordersAfter.rows[0]?.count).toBe(ordersBefore.rows[0]?.count);
  });

  it("keeps the purchase version as an entitlement audit snapshot", async () => {
    const user = await createUserWithSession(`+861394${randomUUID().slice(0, 8)}`);
    const product = await insertCaseProduct({
      sku: `VERSION_${randomUUID().slice(0, 8).toUpperCase()}`,
      slug: `version-${randomUUID()}`,
      accessType: "free",
      priceCents: 0
    });

    const claim = await app.inject({
      method: "POST",
      url: `/v1/cases/${product.id}/claim-free`,
      headers: bearer(user.token),
      payload: {}
    });
    expect(claim.statusCode, claim.body).toBe(201);

    await pool.query("UPDATE case_products SET version = '9.9.9' WHERE id = $1", [product.id]);
    const owned = await app.inject({
      method: "GET",
      url: "/v1/me/cases",
      headers: bearer(user.token)
    });
    expect(owned.statusCode, owned.body).toBe(200);
    expect(owned.json().items).toEqual([
      expect.objectContaining({ caseProductId: product.id, caseVersion: "1.0.0" })
    ]);

    const stored = await pool.query<{ case_version: string }>(
      "SELECT case_version FROM case_entitlements WHERE user_id = $1 AND case_product_id = $2",
      [user.userId, product.id]
    );
    expect(stored.rows[0]?.case_version).toBe("1.0.0");
  });

  it("rejects a campaign budget that does not cover the multiplied reward", async () => {
    const code = `BUDGET${randomUUID().slice(0, 8).toUpperCase()}`;
    const rejected = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code,
        name: "Budget multiplier guard",
        status: "draft",
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 100,
        totalBudgetPoints: 100,
        rules: { rewardMultiplierBps: 20_000 }
      }
    });
    expect(rejected.statusCode, rejected.body).toBe(400);
    expect(rejected.json().error.code).toBe("campaign_budget_too_low");

    const accepted = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: `${code.slice(0, 12)}A`,
        name: "Budget multiplier guard accepted",
        status: "draft",
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 100,
        totalBudgetPoints: 200,
        rules: { rewardMultiplierBps: 20_000 }
      }
    });
    expect(accepted.statusCode, accepted.body).toBe(201);
  });

  it("enforces invite and campaign exclusion in both directions", async () => {
    const inviter = await insertTestUser(pool, { phone: uniquePhone("+861395") });
    const inviteUser = await createUserWithSession(uniquePhone("+861396"));
    const campaignUser = await createUserWithSession(uniquePhone("+861397"));
    const suffix = randomUUID().slice(0, 8).toUpperCase();

    const campaign = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: `EXCL_CAMP_${suffix}`,
        name: "Exclusion campaign",
        status: "active",
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 10,
        stackableWithInvites: false
      }
    });
    expect(campaign.statusCode, campaign.body).toBe(201);

    const invite = await pool.query<{ id: string }>(
      `INSERT INTO invite_codes (
         code, inviter_user_id, max_redemptions, invitee_reward_points,
         inviter_reward_points, stackable_with_campaigns
       ) VALUES ($1, $2, 10, 10, 0, false) RETURNING id`,
      [`EXCL_INV_${suffix}`, inviter]
    );
    expect(invite.rows[0]?.id).toBeTruthy();

    const inviteFirst = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(inviteUser.token), "idempotency-key": randomUUID() },
      payload: { code: `EXCL_INV_${suffix}` }
    });
    expect(inviteFirst.statusCode, inviteFirst.body).toBe(201);

    const campaignAfterInvite = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaign.json().campaign.id}/claim`,
      headers: { ...bearer(inviteUser.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(campaignAfterInvite.statusCode, campaignAfterInvite.body).toBe(409);
    expect(campaignAfterInvite.json().error.code).toBe("campaign_invite_conflict");

    const campaignFirst = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaign.json().campaign.id}/claim`,
      headers: { ...bearer(campaignUser.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(campaignFirst.statusCode, campaignFirst.body).toBe(201);

    const inviteAfterCampaign = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(campaignUser.token), "idempotency-key": randomUUID() },
      payload: { code: `EXCL_INV_${suffix}` }
    });
    expect(inviteAfterCampaign.statusCode, inviteAfterCampaign.body).toBe(409);
    expect(inviteAfterCampaign.json().error.code).toBe("invite_campaign_conflict");
  });

  it("requires a qualifying paid order and applies the campaign reward multiplier", async () => {
    const user = await createUserWithSession(`+861398${randomUUID().slice(0, 8)}`);
    const pkg = await insertPackage({
      code: `CAMPAIGN_PKG_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 1_000,
      points: 1_000
    });
    const orderNo = `SO${randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`;
    const order = await pool.query<{ id: string }>(
      `INSERT INTO orders (
         order_no, user_id, kind, credit_package_id, status, amount_cents,
         currency, points_to_grant, payment_provider, idempotency_key, expires_at, paid_at
       ) VALUES ($1, $2, 'credit_package', $3, 'paid', 1000, 'CNY', 1000,
                 'test_payment', $4, now() + interval '1 hour', now())
       RETURNING id`,
      [orderNo, user.userId, pkg.id, `paid-${randomUUID()}`]
    );
    const code = `MULTI${randomUUID().slice(0, 8).toUpperCase()}`;
    const create = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code,
        name: "Paid order multiplier",
        status: "active",
        endsAt: new Date(Date.now() + 3_600_000).toISOString(),
        rewardPoints: 100,
        perUserLimit: 1,
        maxTotalClaims: 1,
        stackableWithInvites: false,
        rules: {
          requirePaidOrder: true,
          eligiblePackageIds: [pkg.id],
          rewardMultiplierBps: 20_000
        }
      }
    });
    expect(create.statusCode, create.body).toBe(201);
    const campaignId = create.json().campaign.id as string;

    const claim = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: { orderId: order.rows[0]?.id }
    });
    expect(claim.statusCode, claim.body).toBe(201);
    expect(claim.json()).toMatchObject({ pointsGranted: 200, orderId: order.rows[0]?.id });

    const replay = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: { orderId: order.rows[0]?.id }
    });
    expect(replay.statusCode, replay.body).toBe(409);
    expect(replay.json().error.code).toBe("campaign_claim_limit_reached");
  });

  it("does not let one paid order fund multiple rewards in the same campaign", async () => {
    const user = await createUserWithSession(`+861397${randomUUID().slice(0, 8)}`);
    const pkg = await insertPackage({
      code: `ORDER_REUSE_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 1_000,
      points: 1_000
    });
    const order = await pool.query<{ id: string }>(
      `INSERT INTO orders (
         order_no, user_id, kind, credit_package_id, status, amount_cents,
         currency, points_to_grant, payment_provider, idempotency_key, expires_at, paid_at
       ) VALUES ($1, $2, 'credit_package', $3, 'paid', 1000, 'CNY', 1000,
                 'test_payment', $4, now() + interval '1 hour', now())
       RETURNING id`,
      [
        `SO${randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`,
        user.userId,
        pkg.id,
        `paid-${randomUUID()}`
      ]
    );
    const code = `ORDERONCE${randomUUID().slice(0, 8).toUpperCase()}`;
    const create = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code,
        name: "One order per campaign reward",
        status: "active",
        endsAt: new Date(Date.now() + 3_600_000).toISOString(),
        rewardPoints: 10,
        perUserLimit: 2,
        maxTotalClaims: 2,
        rules: {
          requirePaidOrder: true,
          eligiblePackageIds: [pkg.id]
        }
      }
    });
    expect(create.statusCode, create.body).toBe(201);
    const campaignId = create.json().campaign.id as string;

    const first = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: { orderId: order.rows[0]?.id }
    });
    expect(first.statusCode, first.body).toBe(201);

    const reused = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: { orderId: order.rows[0]?.id }
    });
    expect(reused.statusCode, reused.body).toBe(409);
    expect(reused.json().error.code).toBe("campaign_order_already_claimed");

    const rewards = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM campaign_rewards WHERE campaign_id = $1 AND order_id = $2",
      [campaignId, order.rows[0]?.id]
    );
    expect(rewards.rows[0]?.count).toBe("1");
  });

  it("filters announcements by anonymous, authenticated, and new-user audience", async () => {
    const newUser = await createUserWithSession(`+861391${randomUUID().slice(0, 8)}`);
    const oldUser = await createUserWithSession(`+861392${randomUUID().slice(0, 8)}`, {
      createdAt: new Date(Date.now() - 30 * 86_400_000)
    });
    const announcement = (
      audience: "all" | "authenticated" | "new_users",
      title: string
    ): Record<string, unknown> => ({
      enabled: true,
      level: "info" as const,
      title,
      message: "Audience integration test",
      startsAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 3_600_000).toISOString(),
      dismissible: true,
      linkUrl: null,
      audience
    });
    const save = async (
      audience: "all" | "authenticated" | "new_users",
      title: string
    ): Promise<void> => {
      const response = await app.inject({
        method: "PUT",
        url: "/v1/admin/settings/announcement",
        headers: adminHeaders(),
        payload: { value: announcement(audience, title) }
      });
      expect(response.statusCode, response.body).toBe(200);
    };
    const publicConfig = async (token?: string): Promise<{ title: string } | null> => {
      const response = await app.inject({
        method: "GET",
        url: "/v1/config/public",
        headers: token ? bearer(token) : undefined
      });
      expect(response.statusCode, response.body).toBe(200);
      return response.json().announcement as { title: string } | null;
    };

    await save("authenticated", "登录用户公告");
    expect(await publicConfig()).toBeNull();
    expect((await publicConfig(newUser.token))?.title).toBe("登录用户公告");
    expect((await publicConfig(oldUser.token))?.title).toBe("登录用户公告");

    await save("new_users", "新用户公告");
    expect(await publicConfig()).toBeNull();
    expect((await publicConfig(newUser.token))?.title).toBe("新用户公告");
    expect(await publicConfig(oldUser.token)).toBeNull();

    await save("all", "全体公告");
    expect((await publicConfig())?.title).toBe("全体公告");
    expect((await publicConfig(newUser.token))?.title).toBe("全体公告");

    const disabled = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/announcement",
      headers: adminHeaders(),
      payload: {
        value: {
          ...announcement("all", ""),
          enabled: false
        }
      }
    });
    expect(disabled.statusCode, disabled.body).toBe(200);
  });

  it("versions every system setting write and rolls back only from real history with audit", async () => {
    const base = {
      siteName: "Soma version test",
      baseUrl: null,
      downloadUrl: null,
      docsUrl: null,
      termsUrl: "https://soma.test/terms.html",
      privacyUrl: "https://soma.test/privacy.html",
      maintenanceMode: false,
      maintenanceMessage: "",
      allowedPlatforms: ["windows"]
    };
    const rollbackWithoutHistory = await app.inject({
      method: "POST",
      url: "/v1/admin/settings/site/rollback",
      headers: adminHeaders(),
      payload: { versionId: randomUUID() }
    });
    expect(rollbackWithoutHistory.statusCode, rollbackWithoutHistory.body).toBe(404);
    expect(rollbackWithoutHistory.json().error.code).toBe("setting_version_not_found");
    const untouched = await app.inject({
      method: "GET",
      url: "/v1/admin/settings/site",
      headers: bearer(adminToken)
    });
    expect(untouched.statusCode, untouched.body).toBe(200);
    expect(untouched.json().setting.value.siteName).toBe("Soma");

    const first = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/site",
      headers: adminHeaders(),
      payload: { value: base, description: "version one" }
    });
    expect(first.statusCode, first.body).toBe(200);
    const firstVersion = first.json().version as { id: string; versionNo: number };
    expect(firstVersion.versionNo).toBeGreaterThanOrEqual(2);

    const second = await app.inject({
      method: "PUT",
      url: "/v1/admin/settings/site",
      headers: adminHeaders(),
      payload: {
        value: { ...base, siteName: "Soma version two", maintenanceMode: true },
        description: "version two"
      }
    });
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json().version.versionNo).toBe(firstVersion.versionNo + 1);

    const versions = await app.inject({
      method: "GET",
      url: "/v1/admin/settings/site/versions?limit=50&offset=0",
      headers: bearer(adminToken)
    });
    expect(versions.statusCode, versions.body).toBe(200);
    expect(versions.json().total).toBeGreaterThanOrEqual(2);
    expect(versions.json().items[0].changedByEmail).toBe(superAdminEmail);
    const baseline = (
      versions.json().items as Array<{
        id: string;
        versionNo: number;
        changeType: string;
        value: { siteName?: string };
      }>
    ).find((version) => version.versionNo === 1 && version.changeType === "create");
    expect(baseline?.value.siteName).toBe("Soma");

    await expect(
      pool.query("UPDATE system_setting_versions SET description = 'tampered' WHERE id = $1", [
        firstVersion.id
      ])
    ).rejects.toThrow(/append-only/);
    await expect(
      pool.query("DELETE FROM system_setting_versions WHERE id = $1", [firstVersion.id])
    ).rejects.toThrow(/append-only/);
    await expect(pool.query("TRUNCATE system_setting_versions")).rejects.toThrow(/append-only/);

    const rollback = await app.inject({
      method: "POST",
      url: "/v1/admin/settings/site/rollback",
      headers: adminHeaders(),
      payload: { versionId: firstVersion.id }
    });
    expect(rollback.statusCode, rollback.body).toBe(200);
    expect(rollback.json().setting.value.siteName).toBe("Soma version test");
    expect(rollback.json().version.changeType).toBe("rollback");

    const audit = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs
       WHERE action = 'system_setting.rollback' AND resource_id = 'site'
       ORDER BY created_at DESC`
    );
    expect(audit.rows.length).toBeGreaterThanOrEqual(1);

    const deleteAttempt = await app.inject({
      method: "DELETE",
      url: "/v1/admin/settings/site",
      headers: adminHeaders()
    });
    expect(deleteAttempt.statusCode, deleteAttempt.body).toBe(409);
    expect(deleteAttempt.json().error.code).toBe("core_setting_delete_forbidden");
    const retained = await app.inject({
      method: "GET",
      url: "/v1/admin/settings/site",
      headers: bearer(adminToken)
    });
    expect(retained.statusCode, retained.body).toBe(200);
    expect(retained.json().setting.value.siteName).toBe("Soma version test");
  });

  it("aggregates campaign and invite rewards from real rows by time bucket", async () => {
    const campaignUser = await createUserWithSession(uniquePhone("+861393"));
    const inviter = await insertTestUser(pool, { phone: uniquePhone("+861394") });
    const invitee = await createUserWithSession(uniquePhone("+861395"));
    const campaignCode = `GROWTH_${randomUUID().slice(0, 8).toUpperCase()}`;
    const inviteCode = `INV_${randomUUID().slice(0, 8).toUpperCase()}`;

    const campaign = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: campaignCode,
        name: "Growth stats campaign",
        status: "active",
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 123,
        perUserLimit: 1,
        rules: {}
      }
    });
    expect(campaign.statusCode, campaign.body).toBe(201);
    const claim = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaign.json().campaign.id}/claim`,
      headers: { ...bearer(campaignUser.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(claim.statusCode, claim.body).toBe(201);

    await pool.query(
      `INSERT INTO invite_codes (
         code, inviter_user_id, max_redemptions,
         invitee_reward_points, inviter_reward_points
       ) VALUES ($1, $2, 10, 50, 70)`,
      [inviteCode, inviter]
    );
    const redeem = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(invitee.token), "idempotency-key": randomUUID() },
      payload: { code: inviteCode }
    });
    expect(redeem.statusCode, redeem.body).toBe(201);

    const params = new URLSearchParams({
      from: new Date(Date.now() - 3_600_000).toISOString(),
      to: new Date(Date.now() + 3_600_000).toISOString(),
      bucket: "day"
    });
    const response = await app.inject({
      method: "GET",
      url: `/v1/admin/growth-stats?${params}`,
      headers: bearer(adminToken)
    });
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as {
      summary: Record<string, number>;
      series: Array<Record<string, number | string>>;
      campaigns: Array<{ code: string; claims: number; points: number }>;
      invites: Array<{ code: string; redemptions: number; points: number }>;
    };
    expect(body.summary.campaignClaims).toBeGreaterThanOrEqual(1);
    expect(body.summary.inviteRedemptions).toBeGreaterThanOrEqual(1);
    expect(body.campaigns.find((row) => row.code === campaignCode)).toMatchObject({
      claims: 1,
      points: 123
    });
    expect(body.invites.find((row) => row.code === inviteCode)).toMatchObject({
      redemptions: 1,
      points: 120
    });
    expect(body.series.length).toBeGreaterThanOrEqual(1);

    const invalidRange = await app.inject({
      method: "GET",
      url: "/v1/admin/growth-stats?from=2030-01-02T00:00:00.000Z&to=2030-01-01T00:00:00.000Z",
      headers: bearer(adminToken)
    });
    expect(invalidRange.statusCode).toBe(400);
  });

  it("deduplicates invite landing visits by visitor key", async () => {
    const inviter = await insertTestUser(pool, { phone: uniquePhone("+861397") });
    const code = `VISIT_${randomUUID().slice(0, 8).toUpperCase()}`;
    await pool.query(
      `INSERT INTO invite_codes (code, inviter_user_id, invitee_reward_points, inviter_reward_points)
       VALUES ($1, $2, 10, 20)`,
      [code, inviter]
    );
    const visitorKey = `visitor-${randomUUID()}`;
    const payload = {
      code,
      visitorKey,
      channel: "campaign",
      referrer: "https://soma.restin.top/invite.html?code=test"
    };
    const first = await app.inject({ method: "POST", url: "/v1/growth/invite-visits", payload });
    const duplicate = await app.inject({
      method: "POST",
      url: "/v1/growth/invite-visits",
      payload
    });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().recorded).toBe(true);
    expect(duplicate.statusCode, duplicate.body).toBe(200);
    expect(duplicate.json().recorded).toBe(false);
    const visits = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM invite_visits visit
       JOIN invite_codes invite ON invite.id = visit.invite_code_id
       WHERE invite.code = $1`,
      [code]
    );
    expect(visits.rows[0]?.count).toBe("1");
  });

  it("enforces one pending review, pays once, rejects without reward, and reverses rewards", async () => {
    const deviceKey = `campaign-review-device-${randomUUID()}`;
    const user = await createUserWithSession(uniquePhone("+861398"), { deviceKey });
    const rewardCase = await insertCaseProduct({
      sku: `REVIEW_CASE_${randomUUID().slice(0, 8).toUpperCase()}`,
      slug: `review-case-${randomUUID().slice(0, 8)}`,
      accessType: "free",
      priceCents: 0
    });
    const campaignCode = `REVIEW_${randomUUID().slice(0, 8).toUpperCase()}`;
    const campaignResponse = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: campaignCode,
        name: "Reviewed growth task",
        status: "active",
        participationMode: "manual_review",
        evidenceRequired: true,
        taskInstructions: "Publish a post and submit the public link.",
        maxSubmissionsPerUser: 2,
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 250,
        rewardCaseProductId: rewardCase.id,
        perUserLimit: 1,
        rules: {}
      }
    });
    expect(campaignResponse.statusCode, campaignResponse.body).toBe(201);
    const campaignId = campaignResponse.json().campaign.id as string;
    const screenshotDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const submit = (evidenceText: string): Promise<InjectResult> =>
      app.inject({
        method: "POST",
        url: `/v1/campaigns/${campaignId}/submissions`,
        headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
        payload: {
          evidenceText,
          proofUrl: `https://example.org/posts/${randomUUID()}`,
          screenshotDataUrl
        }
      });

    const [firstSubmit, concurrentSubmit] = await Promise.all([
      submit("Published the campaign post and linked the public result."),
      submit("Published the campaign post and linked the public result.")
    ]);
    expect([firstSubmit.statusCode, concurrentSubmit.statusCode].sort()).toEqual([201, 409]);
    const accepted = firstSubmit.statusCode === 201 ? firstSubmit : concurrentSubmit;
    const rejectedConcurrent = firstSubmit.statusCode === 409 ? firstSubmit : concurrentSubmit;
    expect(rejectedConcurrent.json().error.code).toBe("campaign_submission_pending");
    const submission = accepted.json().submission as {
      id: string;
      status: string;
      hasScreenshot: boolean;
      riskScore: number;
    };
    expect(submission.status).toBe("pending");
    expect(submission.hasScreenshot).toBe(true);
    expect(submission.riskScore).toBeGreaterThan(0);

    const screenshot = await app.inject({
      method: "GET",
      url: `/v1/admin/growth/submissions/${submission.id}/screenshot`,
      headers: bearer(adminToken)
    });
    expect(screenshot.statusCode, screenshot.body).toBe(200);
    expect(screenshot.headers["content-type"]).toContain("image/png");
    expect(screenshot.rawPayload.length).toBeGreaterThan(8);

    const directClaim = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(directClaim.statusCode).toBe(409);
    expect(directClaim.json().error.code).toBe("campaign_requires_review");
    expect(await balanceOf(user.userId)).toBe(0n);

    const approve = await app.inject({
      method: "POST",
      url: `/v1/admin/growth/submissions/${submission.id}/approve`,
      headers: adminHeaders(),
      payload: { note: "Evidence verified by operator." }
    });
    expect(approve.statusCode, approve.body).toBe(200);
    expect(approve.json()).toMatchObject({
      pointsGranted: 250,
      submission: { id: submission.id, status: "approved", hasScreenshot: true }
    });
    expect(await balanceOf(user.userId)).toBe(250n);
    const rewardCount = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM campaign_rewards WHERE submission_id = $1",
      [submission.id]
    );
    expect(rewardCount.rows[0]?.count).toBe("1");
    const entitlement = await pool.query<{ id: string; revoked_at: Date | null }>(
      `SELECT id, revoked_at FROM case_entitlements
       WHERE user_id = $1 AND case_product_id = $2 AND source = 'campaign_reward'`,
      [user.userId, rewardCase.id]
    );
    expect(entitlement.rows[0]?.revoked_at).toBeNull();

    const sameDeviceUser = await createUserWithSession(uniquePhone("+86134"), { deviceKey });
    const sameDeviceSubmit = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/submissions`,
      headers: { ...bearer(sameDeviceUser.token), "idempotency-key": randomUUID() },
      payload: {
        evidenceText: "Another account submitted evidence from the same device.",
        proofUrl: `https://example.org/posts/${randomUUID()}`
      }
    });
    expect(sameDeviceSubmit.statusCode, sameDeviceSubmit.body).toBe(201);
    expect(sameDeviceSubmit.json().submission.riskReasons).toEqual(
      expect.arrayContaining([{ code: "rewarded_device_reuse", weight: 45 }])
    );
    const storedDevice = await pool.query<{ device_key_hash: string | null }>(
      "SELECT device_key_hash FROM campaign_submissions WHERE id = $1",
      [sameDeviceSubmit.json().submission.id]
    );
    expect(storedDevice.rows[0]?.device_key_hash).toBe(
      createHash("sha256").update(deviceKey).digest("hex")
    );
    const unacknowledgedRiskApproval = await app.inject({
      method: "POST",
      url: `/v1/admin/growth/submissions/${sameDeviceSubmit.json().submission.id}/approve`,
      headers: adminHeaders(),
      payload: { note: "Attempting to approve without a risk acknowledgement." }
    });
    expect(unacknowledgedRiskApproval.statusCode).toBe(409);
    expect(unacknowledgedRiskApproval.json().error.code).toBe(
      "campaign_risk_acknowledgement_required"
    );
    const acknowledgedRiskApproval = await app.inject({
      method: "POST",
      url: `/v1/admin/growth/submissions/${sameDeviceSubmit.json().submission.id}/approve`,
      headers: adminHeaders(),
      payload: {
        note: "Operator verified the evidence despite the shared-device signal.",
        acknowledgeRisk: true
      }
    });
    expect(acknowledgedRiskApproval.statusCode, acknowledgedRiskApproval.body).toBe(200);

    const duplicateApprove = await app.inject({
      method: "POST",
      url: `/v1/admin/growth/submissions/${submission.id}/approve`,
      headers: adminHeaders(),
      payload: {}
    });
    expect(duplicateApprove.statusCode).toBe(409);
    expect(duplicateApprove.json().error.code).toBe("campaign_submission_not_pending");
    expect(await balanceOf(user.userId)).toBe(250n);

    const revoke = await app.inject({
      method: "POST",
      url: `/v1/admin/growth/submissions/${submission.id}/revoke`,
      headers: adminHeaders(),
      payload: { reason: "Campaign evidence was withdrawn after review." }
    });
    expect(revoke.statusCode, revoke.body).toBe(200);
    expect(revoke.json()).toMatchObject({ recoveredPoints: 250, entitlementRevoked: true });
    expect(await balanceOf(user.userId)).toBe(0n);
    const revokedEntitlement = await pool.query<{ revoked_at: Date | null }>(
      `SELECT revoked_at FROM case_entitlements
       WHERE user_id = $1 AND case_product_id = $2 AND source = 'campaign_reward'`,
      [user.userId, rewardCase.id]
    );
    expect(revokedEntitlement.rows[0]?.revoked_at).not.toBeNull();

    const duplicateRevoke = await app.inject({
      method: "POST",
      url: `/v1/admin/growth/submissions/${submission.id}/revoke`,
      headers: adminHeaders(),
      payload: { reason: "Attempting a duplicate reversal." }
    });
    expect(duplicateRevoke.statusCode).toBe(409);
    expect(duplicateRevoke.json().error.code).toBe("campaign_reward_already_revoked");

    const secondSubmit = await submit("Second task submission for rejection coverage.");
    expect(secondSubmit.statusCode, secondSubmit.body).toBe(201);
    const secondId = secondSubmit.json().submission.id as string;
    const reject = await app.inject({
      method: "POST",
      url: `/v1/admin/growth/submissions/${secondId}/reject`,
      headers: adminHeaders(),
      payload: { reason: "The public evidence does not match the task." }
    });
    expect(reject.statusCode, reject.body).toBe(200);
    expect(reject.json().submission.status).toBe("rejected");
    expect(await balanceOf(user.userId)).toBe(0n);
    const rejectedReward = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM campaign_rewards WHERE submission_id = $1",
      [secondId]
    );
    expect(rejectedReward.rows[0]?.count).toBe("0");
  });

  it("erases submission evidence and screenshot content when an account is deleted", async () => {
    const phone = uniquePhone("+861399");
    const user = await createUserWithSession(phone);
    const campaignCode = `ERASE_${randomUUID().slice(0, 8).toUpperCase()}`;
    const campaignResponse = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: campaignCode,
        name: "Evidence erasure campaign",
        status: "active",
        participationMode: "manual_review",
        evidenceRequired: true,
        maxSubmissionsPerUser: 1,
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rewardPoints: 50,
        perUserLimit: 1,
        rules: {}
      }
    });
    expect(campaignResponse.statusCode, campaignResponse.body).toBe(201);
    const campaignId = campaignResponse.json().campaign.id as string;
    const submit = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/submissions`,
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: {
        evidenceText: "Private evidence text that must be erased.",
        proofUrl: `https://example.org/private/${randomUUID()}`,
        screenshotDataUrl:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
      }
    });
    expect(submit.statusCode, submit.body).toBe(201);
    const submissionId = submit.json().submission.id as string;

    const codeResponse = await app.inject({
      method: "POST",
      url: "/v1/me/delete/code",
      headers: bearer(user.token)
    });
    expect(codeResponse.statusCode, codeResponse.body).toBe(202);
    const deletion = await app.inject({
      method: "POST",
      url: "/v1/me/delete",
      headers: { ...bearer(user.token), "idempotency-key": randomUUID() },
      payload: {
        confirmation: SOMA_ACCOUNT_DELETION_CONFIRMATION,
        code: sms.latestCode(phone)
      }
    });
    expect(deletion.statusCode, deletion.body).toBe(202);
    await pool.query(
      `UPDATE account_deletion_requests SET finalize_at = now() - interval '1 second'
       WHERE user_id = $1`,
      [user.userId]
    );
    await finalizeDueSomaAccountDeletions(pool);
    const stored = await pool.query<{
      status: string;
      evidence_text: string;
      proof_url: string | null;
      proof_url_hash: string | null;
      ip_hash: string | null;
      risk_reasons: unknown;
    }>(
      `SELECT status, evidence_text, proof_url, proof_url_hash, ip_hash, risk_reasons
       FROM campaign_submissions WHERE id = $1`,
      [submissionId]
    );
    expect(stored.rows[0]).toMatchObject({
      status: "rejected",
      evidence_text: "",
      proof_url: null,
      proof_url_hash: null,
      ip_hash: null,
      risk_reasons: []
    });
    const assets = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM campaign_submission_assets WHERE submission_id = $1",
      [submissionId]
    );
    expect(assets.rows[0]?.count).toBe("0");
    const screenshot = await app.inject({
      method: "GET",
      url: `/v1/admin/growth/submissions/${submissionId}/screenshot`,
      headers: bearer(adminToken)
    });
    expect(screenshot.statusCode).toBe(404);
  });

  it("exposes payment events as filtered read-only records with order detail", async () => {
    const buyer = await createUserWithSession(`+861396${randomUUID().slice(0, 8)}`);
    const credits = await insertPackage({
      code: `PAYFILTER_${randomUUID().slice(0, 8).toUpperCase()}`,
      priceCents: 399,
      points: 500
    });
    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: credits.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = orderResponse.json().order as { id: string; orderNo: string };
    const providerEventId = randomUUID();
    const callback = await postPaymentCallback({
      providerEventId,
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: order.orderNo,
      amountCents: credits.priceCents
    });
    expect(callback.statusCode, callback.body).toBe(200);

    const eventRow = await pool.query<{ id: string; processing_status: string }>(
      "SELECT id, processing_status FROM payment_events WHERE provider_event_id = $1",
      [providerEventId]
    );
    const event = eventRow.rows[0];
    expect(event?.id).toBeTruthy();

    const byOrder = await app.inject({
      method: "GET",
      url: `/v1/admin/payment-events?orderId=${order.id}`,
      headers: bearer(adminToken)
    });
    expect(byOrder.statusCode, byOrder.body).toBe(200);
    expect(byOrder.json().items).toHaveLength(1);

    const byOrderNo = await app.inject({
      method: "GET",
      url: `/v1/admin/payment-events?orderNo=${encodeURIComponent(order.orderNo)}`,
      headers: bearer(adminToken)
    });
    expect(byOrderNo.statusCode, byOrderNo.body).toBe(200);
    expect(byOrderNo.json().items[0].id).toBe(event?.id);

    const byStatusAndTime = await app.inject({
      method: "GET",
      url: `/v1/admin/payment-events?status=${encodeURIComponent(event?.processing_status ?? "")}&from=${encodeURIComponent(new Date(Date.now() - 3_600_000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 3_600_000).toISOString())}`,
      headers: bearer(adminToken)
    });
    expect(byStatusAndTime.statusCode, byStatusAndTime.body).toBe(200);
    expect(byStatusAndTime.json().items.some((row: { id: string }) => row.id === event?.id)).toBe(
      true
    );

    const detail = await app.inject({
      method: "GET",
      url: `/v1/admin/payment-events/${event?.id}`,
      headers: bearer(adminToken)
    });
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json()).toMatchObject({
      event: { id: event?.id, provider_event_id: providerEventId },
      order: { id: order.id, order_no: order.orderNo }
    });

    const mutationAttempt = await app.inject({
      method: "POST",
      url: "/v1/admin/payment-events",
      headers: adminHeaders(),
      payload: { fake: true }
    });
    expect(mutationAttempt.statusCode).toBe(404);
  });

  it("keeps real operations responses parseable by the desktop commerce contract", async () => {
    const suffix = randomUUID().slice(0, 8);
    const buyer = await createUserWithSession(uniquePhone("+86137"));

    const creditPackage = await insertPackage({
      code: `CONTRACT_CREDIT_${suffix.toUpperCase()}`,
      priceCents: 600,
      points: 900
    });
    const packagesResponse = await app.inject({ method: "GET", url: "/v1/catalog/packages" });
    expect(packagesResponse.statusCode, packagesResponse.body).toBe(200);
    const packageItem = (
      packagesResponse.json() as { items: Array<Record<string, unknown>> }
    ).items.find((item) => item.id === creditPackage.id);
    expect(packageItem).toBeTruthy();
    expect(() => somaCommerceCreditPackageSchema.parse(packageItem)).not.toThrow();

    const caseProduct = await insertCaseProduct({
      sku: `CONTRACT_CASE_${suffix.toUpperCase()}`,
      slug: `contract-case-${suffix}`,
      accessType: "free",
      priceCents: 0
    });
    const casesResponse = await app.inject({ method: "GET", url: "/v1/catalog/cases" });
    expect(casesResponse.statusCode, casesResponse.body).toBe(200);
    const caseItem = (casesResponse.json() as { items: Array<Record<string, unknown>> }).items.find(
      (item) => item.id === caseProduct.id
    );
    expect(caseItem).toBeTruthy();
    expect(() => somaCommerceCaseProductSchema.parse(caseItem)).not.toThrow();

    const caseDetail = await app.inject({
      method: "GET",
      url: `/v1/catalog/cases/${encodeURIComponent(caseProduct.slug)}`
    });
    expect(caseDetail.statusCode, caseDetail.body).toBe(200);
    expect(() =>
      somaCommerceCaseProductSchema.parse((caseDetail.json() as { case: unknown }).case)
    ).not.toThrow();

    const claim = await app.inject({
      method: "POST",
      url: `/v1/cases/${caseProduct.id}/claim-free`,
      headers: bearer(buyer.token),
      payload: {}
    });
    expect(claim.statusCode, claim.body).toBe(201);
    const entitlementsResponse = await app.inject({
      method: "GET",
      url: "/v1/me/cases",
      headers: bearer(buyer.token)
    });
    expect(entitlementsResponse.statusCode, entitlementsResponse.body).toBe(200);
    const entitlementItem = (
      entitlementsResponse.json() as { items: Array<Record<string, unknown>> }
    ).items.find((item) => item.caseProductId === caseProduct.id);
    expect(entitlementItem).toBeTruthy();
    expect(() => somaCommerceEntitlementSchema.parse(entitlementItem)).not.toThrow();

    const inviterId = await insertTestUser(pool, { phone: uniquePhone("+86136") });
    const inviteCode = `CONTRACT${suffix.toUpperCase()}`;
    await pool.query(
      `INSERT INTO invite_codes (
         code, inviter_user_id, is_active, starts_at, new_user_only,
         invitee_reward_points, inviter_reward_points
       ) VALUES ($1, $2, true, now() - interval '1 hour', false, 120, 180)`,
      [inviteCode, inviterId]
    );
    const inviteRedeem = await app.inject({
      method: "POST",
      url: "/v1/invites/redeem",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { code: inviteCode }
    });
    expect(inviteRedeem.statusCode, inviteRedeem.body).toBe(201);
    expect(() => somaCommerceInviteResultSchema.parse(inviteRedeem.json())).not.toThrow();

    const inviteCodeResponse = await app.inject({
      method: "POST",
      url: "/v1/me/invite-code",
      headers: bearer(buyer.token),
      payload: {}
    });
    expect(inviteCodeResponse.statusCode, inviteCodeResponse.body).toBe(200);
    expect(() =>
      somaCommerceInviteCodeSchema.parse((inviteCodeResponse.json() as { invite: unknown }).invite)
    ).not.toThrow();

    const campaignCode = `CONTRACT_CAMPAIGN_${suffix.toUpperCase()}`;
    const campaignResult = await pool.query<{ id: string }>(
      `INSERT INTO campaigns (
         code, name, description, status, starts_at, ends_at, rules, reward_points,
         per_user_limit, total_budget_points, priority
       ) VALUES ($1, 'Desktop contract campaign', 'Contract-only campaign', 'active',
                 now() - interval '1 hour', now() + interval '1 hour', '{}'::jsonb,
                 75, 1, 750, 1)
       RETURNING id`,
      [campaignCode]
    );
    const campaignId = campaignResult.rows[0]?.id;
    expect(campaignId).toBeTruthy();

    const campaignsResponse = await app.inject({ method: "GET", url: "/v1/catalog/campaigns" });
    expect(campaignsResponse.statusCode, campaignsResponse.body).toBe(200);
    const campaignItem = (
      campaignsResponse.json() as { items: Array<Record<string, unknown>> }
    ).items.find((item) => item.id === campaignId);
    expect(campaignItem).toBeTruthy();
    expect(() => somaCommerceCampaignSchema.parse(campaignItem)).not.toThrow();

    const campaignClaim = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/claim`,
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: {}
    });
    expect(campaignClaim.statusCode, campaignClaim.body).toBe(201);
    expect(() => somaCommerceCampaignClaimResultSchema.parse(campaignClaim.json())).not.toThrow();

    const balanceResponse = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(buyer.token)
    });
    expect(balanceResponse.statusCode, balanceResponse.body).toBe(200);
    expect(() => somaCommerceBalanceSummarySchema.parse(balanceResponse.json())).not.toThrow();

    const ledgerResponse = await app.inject({
      method: "GET",
      url: "/v1/me/ledger",
      headers: bearer(buyer.token)
    });
    expect(ledgerResponse.statusCode, ledgerResponse.body).toBe(200);
    for (const entry of (ledgerResponse.json() as { items: Array<Record<string, unknown>> })
      .items) {
      expect(() => somaCommerceLedgerEntrySchema.parse(entry)).not.toThrow();
    }

    const orderResponse = await app.inject({
      method: "POST",
      url: "/v1/orders",
      headers: { ...bearer(buyer.token), "idempotency-key": randomUUID() },
      payload: { kind: "credit_package", packageId: creditPackage.id }
    });
    expect(orderResponse.statusCode, orderResponse.body).toBe(201);
    const order = (orderResponse.json() as { order: Record<string, unknown> }).order;
    expect(() => somaCommerceOrderSchema.parse(order)).not.toThrow();

    const ordersResponse = await app.inject({
      method: "GET",
      url: "/v1/me/orders",
      headers: bearer(buyer.token)
    });
    expect(ordersResponse.statusCode, ordersResponse.body).toBe(200);
    const listedOrder = (
      ordersResponse.json() as { items: Array<Record<string, unknown>> }
    ).items.find((item) => item.id === order.id);
    expect(listedOrder).toBeTruthy();
    expect(() => somaCommerceOrderSchema.parse(listedOrder)).not.toThrow();

    const publicConfigResponse = await app.inject({ method: "GET", url: "/v1/config/public" });
    expect(publicConfigResponse.statusCode, publicConfigResponse.body).toBe(200);
    expect(() => somaCommercePublicConfigSchema.parse(publicConfigResponse.json())).not.toThrow();
  });

  it("publishes only currently effective, non-economic model catalog fields", async () => {
    const suffix = randomUUID().slice(0, 8);
    const visibleModelKey = `catalog-visible-${suffix}`;
    const defaultCapModelKey = `catalog-default-cap-${suffix}`;
    const disabledModelKey = `catalog-disabled-${suffix}`;
    const futureModelKey = `catalog-future-${suffix}`;

    const insertPrice = async (input: {
      modelKey: string;
      isActive: boolean;
      effectiveAt: string;
      metadata: Record<string, unknown>;
    }): Promise<void> => {
      await pool.query(
        `INSERT INTO model_prices (
           model_key, display_name, input_points_per_million,
           cached_input_points_per_million, output_points_per_million,
           provider_input_cost_micros_per_million,
           provider_cached_input_cost_micros_per_million,
           provider_output_cost_micros_per_million,
           cost_multiplier_bps, is_active, effective_at, metadata
         ) VALUES ($1, $2, 1200, 400, 2400, 900, 300, 1800, 30000, $3, $4, $5::jsonb)`,
        [input.modelKey, input.modelKey, input.isActive, input.effectiveAt, input.metadata]
      );
    };

    await insertPrice({
      modelKey: visibleModelKey,
      isActive: true,
      effectiveAt: new Date(Date.now() - 60_000).toISOString(),
      metadata: {
        contextWindow: 128000,
        maxOutputTokens: 8192,
        supportsImageInput: false,
        supportsToolCalls: true,
        supportsStreaming: true,
        providerSecret: "must-not-leak",
        upstreamBaseUrl: "https://internal.example.invalid"
      }
    });
    await insertPrice({
      modelKey: defaultCapModelKey,
      isActive: true,
      effectiveAt: new Date(Date.now() - 60_000).toISOString(),
      metadata: {}
    });
    await insertPrice({
      modelKey: disabledModelKey,
      isActive: false,
      effectiveAt: new Date(Date.now() - 60_000).toISOString(),
      metadata: {}
    });
    await insertPrice({
      modelKey: futureModelKey,
      isActive: true,
      effectiveAt: new Date(Date.now() + 86_400_000).toISOString(),
      metadata: {}
    });

    const response = await app.inject({ method: "GET", url: "/v1/catalog/models" });
    expect(response.statusCode, response.body).toBe(200);
    const items = (response.json() as { items: Array<Record<string, unknown>> }).items;
    const visible = items.find((item) => item.modelKey === visibleModelKey);
    expect(visible).toEqual(
      expect.objectContaining({
        modelKey: visibleModelKey,
        displayName: visibleModelKey,
        inputPointsPerMillion: 3600,
        cachedInputPointsPerMillion: 1200,
        outputPointsPerMillion: 7200,
        contextWindow: 128000,
        maxOutputTokens: 100,
        supportsImageInput: false,
        supportsToolCalls: true,
        supportsStreaming: true
      })
    );
    const defaultCap = items.find((item) => item.modelKey === defaultCapModelKey);
    expect(defaultCap).toMatchObject({ maxOutputTokens: 64 });
    expect(visible).not.toHaveProperty("id");
    expect(visible).not.toHaveProperty("providerCostRates");
    expect(visible).not.toHaveProperty("costMultiplierBps");
    expect(visible).not.toHaveProperty("metadata");
    expect(JSON.stringify(visible)).not.toContain("must-not-leak");
    expect(JSON.stringify(visible)).not.toContain("internal.example.invalid");
    expect(items.some((item) => item.modelKey === disabledModelKey)).toBe(false);
    expect(items.some((item) => item.modelKey === futureModelKey)).toBe(false);
  });
});
