import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createPool } from "../../src/db/pool.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { applyLedgerEntry } from "../../src/db/ledger.js";
import { withTransaction } from "../../src/db/transaction.js";
import { UnconfiguredPaymentProvider } from "../../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../../src/providers/sms.js";
import { CreditService } from "../../src/services/credit-service.js";
import { ModelUsageService } from "../../src/services/model-usage-service.js";
import {
  bearer,
  createTestConfig,
  insertTestUser,
  insertUserSession,
  resetDatabase
} from "../support/test-app.js";

const config = createTestConfig();
type Uuid = `${string}-${string}-${string}-${string}-${string}`;
let pool: pg.Pool;
let app: FastifyInstance;

const uniquePhone = (): string =>
  `+8614${Array.from({ length: 9 }, () => randomInt(0, 10)).join("")}`;

function internalHeaders(key: string = randomUUID()): Record<string, string> {
  return {
    "x-internal-token": config.internalApiToken!,
    "idempotency-key": key
  };
}

async function createFundedUser(balance: bigint): Promise<{ userId: string; token: string }> {
  const userId = await insertTestUser(pool, { phone: uniquePhone(), balance });
  const token = await insertUserSession(pool, userId);
  return { userId, token };
}

async function insertPrice(
  input: {
    modelKey: string;
    inputPointsPerMillion: number;
    cachedInputPointsPerMillion?: number;
    outputPointsPerMillion?: number;
  }
): Promise<void> {
  await pool.query(
    `INSERT INTO model_prices (
       model_key, display_name, input_points_per_million,
       cached_input_points_per_million, output_points_per_million, effective_at
     ) VALUES ($1, $1, $2, $3, $4, now() - interval '1 minute')`,
    [
      input.modelKey,
      input.inputPointsPerMillion,
      input.cachedInputPointsPerMillion ?? 0,
      input.outputPointsPerMillion ?? 0
    ]
  );
}

async function reserve(
  userId: string,
  modelKey: string,
  inputTokens: number,
  outputTokens: number,
  key = randomUUID(),
  cachedInputTokens = 0
) {
  return app.inject({
    method: "POST",
    url: "/v1/internal/usage-reservations",
    headers: internalHeaders(key),
    payload: {
      userId,
      modelKey,
      maxInputTokens: inputTokens,
      maxCachedInputTokens: cachedInputTokens,
      maxOutputTokens: outputTokens,
      projectId: "project-alpha",
      sessionId: "session-alpha",
      caseId: "case-alpha",
      callId: `call-${randomUUID()}`,
      frameworkId: "codex"
    }
  });
}

interface ReserveAttribution {
  projectId?: string | null;
  sessionId?: string | null;
  caseId?: string | null;
}

async function reserveWithAttribution(
  userId: string,
  modelKey: string,
  inputTokens: number,
  outputTokens: number,
  attribution: ReserveAttribution,
  cachedInputTokens = 0
) {
  return app.inject({
    method: "POST",
    url: "/v1/internal/usage-reservations",
    headers: internalHeaders(),
    payload: {
      userId,
      modelKey,
      maxInputTokens: inputTokens,
      maxCachedInputTokens: cachedInputTokens,
      maxOutputTokens: outputTokens,
      projectId: attribution.projectId ?? null,
      sessionId: attribution.sessionId ?? null,
      caseId: attribution.caseId ?? null,
      callId: `call-${randomUUID()}`,
      frameworkId: "codex"
    }
  });
}

const disabledModelBudget = {
  enabled: false,
  projectPointsLimit: 0,
  sessionPointsLimit: 0,
  casePointsLimit: 0,
  projectTokensLimit: 0,
  sessionTokensLimit: 0,
  caseTokensLimit: 0
};

async function setModelBudget(value: typeof disabledModelBudget): Promise<void> {
  await pool.query("UPDATE system_settings SET value = $1::jsonb WHERE key = 'model_budget'", [
    JSON.stringify(value)
  ]);
}

beforeAll(async () => {
  pool = createPool(config);
  await resetDatabase(pool);
  await runMigrations(pool, resolve(process.cwd(), "migrations"));
  await runSeedFiles(pool, resolve(process.cwd(), "seeds"));
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("model-gateway preauthorization and settlement", () => {
  it("admits a positive balance without holding an estimate, then settles actual usage once", async () => {
    const { userId, token } = await createFundedUser(1_001n);
    const modelKey = `gateway-basic-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000, outputPointsPerMillion: 2_000_000 });

    const reservationResponse = await reserve(userId, modelKey, 100, 50);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;
    expect(reservation).toMatchObject({
      modelKey,
      reservedPoints: 0,
      balance: 1001,
      reservedPointsTotal: 0,
      availableBalance: 1001,
      status: "reserved",
      attribution: {
        projectId: "project-alpha",
        sessionId: "session-alpha",
        caseId: "case-alpha",
        frameworkId: "codex"
      }
    });

    // A positive balance admits the next call even when its worst-case
    // estimate exceeds the wallet: the charge is settled from actual usage and
    // capped at what is left, then admission stops the following call.
    const concurrent = await reserve(userId, modelKey, 900, 0);
    expect(concurrent.statusCode, concurrent.body).toBe(201);
    expect(concurrent.json().reservation).toMatchObject({
      reservedPoints: 0,
      reservedPointsTotal: 0,
      availableBalance: 1001
    });
    const reservationCount = await pool.query("SELECT id FROM usage_reservations WHERE user_id = $1", [userId]);
    expect(reservationCount.rows).toHaveLength(2);

    const balanceBefore = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(token)
    });
    expect(balanceBefore.statusCode).toBe(200);
    expect(balanceBefore.json()).toMatchObject({
      balance: 1001,
      reservedPoints: 0,
      availableBalance: 1001
    });

    const settleKey = `settle-${randomUUID()}`;
    const settlementResponse = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(settleKey),
      payload: {
        userId,
        inputTokens: 40,
        cachedInputTokens: 0,
        outputTokens: 10,
        providerRequestId: "provider-request-1",
        providerCost: {
          provider: "deepseek",
          providerEventId: "provider-cost-1",
          costMicros: 1234,
          currency: "CNY"
        }
      }
    });
    expect(settlementResponse.statusCode, settlementResponse.body).toBe(200);
    expect(settlementResponse.json().settlement).toMatchObject({
      reservationId: reservation.reservationId,
      status: "settled",
      reservedPoints: 0,
      releasedPoints: 0,
      alreadySettled: false,
      usage: { chargedPoints: 60, balanceAfter: 941, modelKey }
    });

    const settledRecord = await pool.query<{
      status: string;
      project_id: string;
      session_id: string;
      case_id: string;
      framework_id: string;
    }>(
      `SELECT ur.status, u.project_id, u.session_id, u.case_id, u.framework_id
       FROM usage_reservations ur JOIN usage_records u ON u.reservation_id = ur.id
       WHERE ur.id = $1`,
      [reservation.reservationId]
    );
    expect(settledRecord.rows[0]).toMatchObject({
      status: "settled",
      project_id: "project-alpha",
      session_id: "session-alpha",
      case_id: "case-alpha",
      framework_id: "codex"
    });

    const ledger = await pool.query<{ amount: string }>(
      "SELECT amount FROM credit_ledger WHERE user_id = $1 AND entry_type = 'usage_charge'",
      [userId]
    );
    expect(ledger.rows).toEqual([{ amount: "-60" }]);

    const costs = await pool.query("SELECT cost_micros FROM cost_events WHERE reservation_id = $1", [
      reservation.reservationId
    ]);
    expect(costs.rows).toEqual([{ cost_micros: "1234" }]);
    await expect(
      pool.query("UPDATE cost_events SET cost_micros = 0 WHERE reservation_id = $1", [reservation.reservationId])
    ).rejects.toThrow(/append-only/);

    const retry = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(`settle-retry-${randomUUID()}`),
      payload: {
        userId,
        inputTokens: 40,
        cachedInputTokens: 0,
        outputTokens: 10,
        providerRequestId: "provider-request-1"
      }
    });
    expect(retry.statusCode, retry.body).toBe(200);
    expect(retry.json().settlement).toMatchObject({
      reservationId: reservation.reservationId,
      alreadySettled: true,
      usage: { chargedPoints: 60, balanceAfter: 941 }
    });
    const usageCount = await pool.query("SELECT id FROM usage_records WHERE user_id = $1", [userId]);
    expect(usageCount.rows).toHaveLength(1);

    const usageResponse = await app.inject({
      method: "GET",
      url: "/v1/me/usage",
      headers: bearer(token)
    });
    expect(usageResponse.statusCode).toBe(200);
    expect(usageResponse.json().items[0]).toMatchObject({
      modelKey,
      chargedPoints: 60,
      reservationId: reservation.reservationId,
      projectId: "project-alpha",
      sessionId: "session-alpha",
      caseId: "case-alpha",
      frameworkId: "codex"
    });
  });

  it("releases failed calls without charging and keeps the full balance available", async () => {
    const { userId } = await createFundedUser(1000n);
    const modelKey = `gateway-release-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const reservationResponse = await reserve(userId, modelKey, 80, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;

    const release = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/release`,
      headers: internalHeaders(),
      payload: { userId, reason: "upstream_timeout" }
    });
    expect(release.statusCode, release.body).toBe(200);
    expect(release.json().release).toMatchObject({
      reservationId: reservation.reservationId,
      status: "released",
      releasedPoints: 0,
      alreadyReleased: false
    });

    const balance = await pool.query<{ balance: string }>("SELECT balance FROM credit_accounts WHERE user_id = $1", [
      userId
    ]);
    expect(balance.rows[0]?.balance).toBe("1000");
    const usage = await pool.query("SELECT id FROM usage_records WHERE user_id = $1", [userId]);
    expect(usage.rows).toHaveLength(0);

    const retryRelease = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/release`,
      headers: internalHeaders(),
      payload: { userId, reason: "upstream_timeout" }
    });
    expect(retryRelease.statusCode, retryRelease.body).toBe(200);
    expect(retryRelease.json().release.alreadyReleased).toBe(true);

    const settlementAfterRelease = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 20, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(settlementAfterRelease.statusCode).toBe(409);
    expect(settlementAfterRelease.json().error.code).toBe("reservation_released");

    const nextReservation = await reserve(userId, modelKey, 100, 0);
    expect(nextReservation.statusCode, nextReservation.body).toBe(201);
    // No estimate is withheld, so the whole balance remains spendable.
    expect(nextReservation.json().reservation.reservedPointsTotal).toBe(0);
    expect(nextReservation.json().reservation.availableBalance).toBe(1000);
  });

  it("admits concurrent calls and caps settlement at the remaining balance", async () => {
    const { userId } = await createFundedUser(20_000n);
    const modelKey = `gateway-trusted-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const first = await reserve(userId, modelKey, 12_000, 0);
    expect(first.statusCode, first.body).toBe(201);

    // Both estimates exceed the balance; admission only requires balance > 0.
    const second = await reserve(userId, modelKey, 9_000, 0);
    expect(second.statusCode, second.body).toBe(201);
    expect(second.json().reservation).toMatchObject({
      reservedPoints: 0,
      reservedPointsTotal: 0,
      availableBalance: 20_000
    });

    for (const [reservationId, tokens] of [
      [first.json().reservation.reservationId, 12_000],
      [second.json().reservation.reservationId, 9_000]
    ] as const) {
      const settlement = await app.inject({
        method: "POST",
        url: `/v1/internal/usage-reservations/${reservationId as Uuid}/settle`,
        headers: internalHeaders(),
        payload: { userId, inputTokens: tokens, cachedInputTokens: 0, outputTokens: 0 }
      });
      expect(settlement.statusCode, settlement.body).toBe(200);
    }

    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    // Two delivered calls cost 21,000 against a 20,000 wallet: the last
    // 1,000 points are written off and the balance stops at zero.
    expect(balance.rows[0]?.balance).toBe("0");
    const writtenOff = await pool.query<{ charged_points: string; price_snapshot: { meteredPoints?: string; unbilledPoints?: string } }>(
      "SELECT charged_points, price_snapshot FROM usage_records WHERE user_id = $1 ORDER BY created_at",
      [userId]
    );
    expect(writtenOff.rows.map((row) => row.charged_points)).toEqual(["12000", "8000"]);
    expect(writtenOff.rows[1]?.price_snapshot).toMatchObject({
      meteredPoints: "9000",
      unbilledPoints: "1000"
    });
  });

  it("fails closed when actual usage exceeds the preauthorized token limit", async () => {
    const { userId } = await createFundedUser(500n);
    const modelKey = `gateway-limit-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    const reservationResponse = await reserve(userId, modelKey, 50, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;

    const overLimit = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 51, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(overLimit.statusCode).toBe(409);
    expect(overLimit.json().error.code).toBe("reservation_limit_exceeded");

    const state = await pool.query<{ status: string }>("SELECT status FROM usage_reservations WHERE id = $1", [
      reservation.reservationId
    ]);
    expect(state.rows[0]?.status).toBe("reserved");
    const balance = await pool.query<{ balance: string }>("SELECT balance FROM credit_accounts WHERE user_id = $1", [
      userId
    ]);
    expect(balance.rows[0]?.balance).toBe("500");
    const usage = await pool.query("SELECT id FROM usage_records WHERE user_id = $1", [userId]);
    expect(usage.rows).toHaveLength(0);
  });

  it("prices cached input separately without reserving the same prompt tokens twice", async () => {
    const { userId } = await createFundedUser(500n);
    const modelKey = `gateway-cache-${randomUUID()}`;
    await insertPrice({
      modelKey,
      inputPointsPerMillion: 1_000_000,
      cachedInputPointsPerMillion: 200_000
    });

    const reservationResponse = await reserve(userId, modelKey, 100, 0, randomUUID(), 100);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;
    expect(reservation.reservedPoints).toBe(0);

    const settlementResponse = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: {
        userId,
        inputTokens: 40,
        cachedInputTokens: 60,
        outputTokens: 0
      }
    });
    expect(settlementResponse.statusCode, settlementResponse.body).toBe(200);
    expect(settlementResponse.json().settlement).toMatchObject({
      reservedPoints: 0,
      releasedPoints: 0,
      usage: {
        chargedPoints: 52,
        balanceAfter: 448,
        breakdown: { inputPoints: 40, cachedInputPoints: 12, outputPoints: 0 }
      }
    });
    const usage = await pool.query<{ input_tokens: string; cached_input_tokens: string }>(
      "SELECT input_tokens, cached_input_tokens FROM usage_records WHERE user_id = $1",
      [userId]
    );
    expect(usage.rows[0]).toEqual({ input_tokens: "40", cached_input_tokens: "60" });
  });

  it("releases an expired hold, restores available balance, and rejects late settlement", async () => {
    const { userId, token } = await createFundedUser(500n);
    const modelKey = `gateway-expired-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    const reservationResponse = await reserve(userId, modelKey, 80, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;

    await pool.query(
      "UPDATE usage_reservations SET expires_at = now() - interval '1 second' WHERE id = $1",
      [reservation.reservationId]
    );
    const balanceBeforeSweep = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(token)
    });
    expect(balanceBeforeSweep.statusCode, balanceBeforeSweep.body).toBe(200);
    expect(balanceBeforeSweep.json()).toMatchObject({
      balance: 500,
      reservedPoints: 0,
      availableBalance: 500
    });

    const sweep = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-reservations/expire-stale",
      headers: internalHeaders(),
      payload: { userId }
    });
    expect(sweep.statusCode, sweep.body).toBe(200);
    expect(sweep.json().expired).toEqual({
      expiredCount: 1,
      expiredPoints: 0,
      reviewRequiredCount: 0,
      reviewRequiredPoints: 0
    });
    const released = await pool.query<{ status: string; release_reason: string }>(
      "SELECT status, release_reason FROM usage_reservations WHERE id = $1",
      [reservation.reservationId]
    );
    expect(released.rows[0]).toEqual({ status: "released", release_reason: "reservation_expired" });

    const lateSettlement = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 20, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(lateSettlement.statusCode).toBe(409);
    expect(lateSettlement.json().error.code).toBe("reservation_released");
  });

  it("keeps an expired in-flight call for review and still settles reported usage", async () => {
    const { userId, token } = await createFundedUser(500n);
    const modelKey = `gateway-expired-in-flight-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    const reservationResponse = await reserve(userId, modelKey, 80, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;

    await pool.query(
      `UPDATE usage_reservations
       SET status = 'in_flight', expires_at = now() - interval '1 second'
       WHERE id = $1`,
      [reservation.reservationId]
    );

    const balanceBeforeSweep = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(token)
    });
    expect(balanceBeforeSweep.statusCode, balanceBeforeSweep.body).toBe(200);
    expect(balanceBeforeSweep.json()).toMatchObject({
      balance: 500,
      reservedPoints: 0,
      availableBalance: 500
    });

    const sweep = await app.inject({
      method: "POST",
      url: "/v1/internal/usage-reservations/expire-stale",
      headers: internalHeaders(),
      payload: { userId }
    });
    expect(sweep.statusCode, sweep.body).toBe(200);
    expect(sweep.json().expired).toEqual({
      expiredCount: 0,
      expiredPoints: 0,
      reviewRequiredCount: 1,
      reviewRequiredPoints: 0
    });

    const pending = await pool.query<{
      status: string;
      settlement_error: string | null;
      settlement_next_attempt_at: Date | null;
      reserved_points: string;
    }>(
      `SELECT status, settlement_error, settlement_next_attempt_at, reserved_points
       FROM usage_reservations WHERE id = $1`,
      [reservation.reservationId]
    );
    expect(pending.rows[0]).toMatchObject({
      status: "pending_settlement",
      settlement_error: "in_flight_expired_without_usage"
    });
    expect(pending.rows[0]?.settlement_next_attempt_at).toBeNull();
    expect(pending.rows[0]?.reserved_points).toBe("0");

    const lateSettlement = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 40, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(lateSettlement.statusCode, lateSettlement.body).toBe(200);
    expect(lateSettlement.json().settlement.usage.chargedPoints).toBe(40);

    const settled = await pool.query<{ status: string; charged_points: string }>(
      `SELECT r.status, u.charged_points
       FROM usage_reservations r JOIN usage_records u ON u.reservation_id = r.id
       WHERE r.id = $1`,
      [reservation.reservationId]
    );
    expect(settled.rows[0]).toEqual({ status: "settled", charged_points: "40" });
  });
});

describe("model attribution budgets", () => {
  afterEach(async () => {
    await setModelBudget(disabledModelBudget);
  });

  it("rejects an estimated reservation at the exhausted project, session, or case scope", async () => {
    const { userId } = await createFundedUser(1_000n);
    const modelKey = `gateway-budget-scope-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const scenarios = [
      {
        scope: "project",
        attribution: { projectId: `project-budget-${randomUUID()}` },
        budget: { ...disabledModelBudget, enabled: true, projectPointsLimit: 4 }
      },
      {
        scope: "session",
        attribution: { sessionId: `session-budget-${randomUUID()}` },
        budget: { ...disabledModelBudget, enabled: true, sessionPointsLimit: 4 }
      },
      {
        scope: "case",
        attribution: { caseId: `case-budget-${randomUUID()}` },
        budget: { ...disabledModelBudget, enabled: true, casePointsLimit: 4 }
      }
    ] as const;

    for (const scenario of scenarios) {
      await setModelBudget(scenario.budget);
      const response = await reserveWithAttribution(userId, modelKey, 5, 0, scenario.attribution);
      expect(response.statusCode, response.body).toBe(429);
      expect(response.json().error).toMatchObject({
        code: "budget_exhausted",
        details: {
          scope: scenario.scope,
          limitPoints: 4,
          usedPoints: 0,
          reservedPoints: 0,
          requestedPoints: 5,
          remainingPoints: 4
        }
      });
    }

    const reservations = await pool.query("SELECT id FROM usage_reservations WHERE user_id = $1", [userId]);
    expect(reservations.rows).toHaveLength(0);
    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(balance.rows[0]?.balance).toBe("1000");
  });

  it("counts active reservations against the budget", async () => {
    const { userId } = await createFundedUser(2_000n);
    const modelKey = `gateway-budget-held-${randomUUID()}`;
    const sessionId = `session-budget-held-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    await setModelBudget({ ...disabledModelBudget, enabled: true, sessionPointsLimit: 15 });

    const first = await reserveWithAttribution(userId, modelKey, 10, 0, { sessionId });
    expect(first.statusCode, first.body).toBe(201);

    const blocked = await reserveWithAttribution(userId, modelKey, 6, 0, { sessionId });
    expect(blocked.statusCode, blocked.body).toBe(429);
    expect(blocked.json().error).toMatchObject({
      code: "budget_exhausted",
      details: {
        scope: "session",
        scopeId: sessionId,
        limitPoints: 15,
        usedPoints: 0,
        reservedPoints: 10,
        requestedPoints: 6,
        remainingPoints: 5
      }
    });

    const reservations = await pool.query(
      "SELECT id FROM usage_reservations WHERE user_id = $1 AND session_id = $2",
      [userId, sessionId]
    );
    expect(reservations.rows).toHaveLength(1);
  });

  it("rejects project, session, and case token budgets before creating a reservation", async () => {
    const { userId } = await createFundedUser(1_000n);
    const modelKey = `gateway-token-budget-scope-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const scenarios = [
      {
        scope: "project",
        attribution: { projectId: `project-token-budget-${randomUUID()}` },
        budget: { ...disabledModelBudget, enabled: true, projectTokensLimit: 4 }
      },
      {
        scope: "session",
        attribution: { sessionId: `session-token-budget-${randomUUID()}` },
        budget: { ...disabledModelBudget, enabled: true, sessionTokensLimit: 4 }
      },
      {
        scope: "case",
        attribution: { caseId: `case-token-budget-${randomUUID()}` },
        budget: { ...disabledModelBudget, enabled: true, caseTokensLimit: 4 }
      }
    ] as const;

    for (const scenario of scenarios) {
      await setModelBudget(scenario.budget);
      const response = await reserveWithAttribution(userId, modelKey, 5, 0, scenario.attribution);
      expect(response.statusCode, response.body).toBe(429);
      expect(response.json().error).toMatchObject({
        code: "budget_exhausted",
        details: {
          scope: scenario.scope,
          resource: "tokens",
          limitTokens: 4,
          usedTokens: 0,
          reservedTokens: 0,
          requestedTokens: 5,
          remainingTokens: 4
        }
      });
    }

    const reservations = await pool.query("SELECT id FROM usage_reservations WHERE user_id = $1", [userId]);
    expect(reservations.rows).toHaveLength(0);
  });

  it("counts active and settled token usage against the token budget", async () => {
    const { userId } = await createFundedUser(2_000n);
    const modelKey = `gateway-token-budget-hold-${randomUUID()}`;
    const sessionId = `session-token-budget-hold-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    await setModelBudget({ ...disabledModelBudget, enabled: true, sessionTokensLimit: 25 });

    const active = await reserveWithAttribution(userId, modelKey, 10, 2, { sessionId }, 2);
    expect(active.statusCode, active.body).toBe(201);
    const blockedByHold = await reserveWithAttribution(userId, modelKey, 14, 0, { sessionId });
    expect(blockedByHold.statusCode, blockedByHold.body).toBe(429);
    expect(blockedByHold.json().error).toMatchObject({
      code: "budget_exhausted",
      details: {
        scope: "session",
        resource: "tokens",
        usedTokens: 0,
        reservedTokens: 12,
        requestedTokens: 14,
        remainingTokens: 13
      }
    });

    const reservation = active.json().reservation;
    const settlement = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 8, cachedInputTokens: 2, outputTokens: 2 }
    });
    expect(settlement.statusCode, settlement.body).toBe(200);

    const blockedByHistory = await reserveWithAttribution(userId, modelKey, 14, 0, { sessionId });
    expect(blockedByHistory.statusCode, blockedByHistory.body).toBe(429);
    expect(blockedByHistory.json().error).toMatchObject({
      code: "budget_exhausted",
      details: {
        scope: "session",
        resource: "tokens",
        usedTokens: 12,
        reservedTokens: 0,
        requestedTokens: 14,
        remainingTokens: 13
      }
    });
  });

  it("counts settled historical usage against the budget", async () => {
    const { userId } = await createFundedUser(500n);
    const modelKey = `gateway-budget-history-${randomUUID()}`;
    const projectId = `project-budget-history-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const first = await reserveWithAttribution(userId, modelKey, 12, 0, { projectId });
    expect(first.statusCode, first.body).toBe(201);
    const reservation = first.json().reservation;
    const settlement = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 12, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(settlement.statusCode, settlement.body).toBe(200);

    await setModelBudget({ ...disabledModelBudget, enabled: true, projectPointsLimit: 20 });
    const blocked = await reserveWithAttribution(userId, modelKey, 9, 0, { projectId });
    expect(blocked.statusCode, blocked.body).toBe(429);
    expect(blocked.json().error).toMatchObject({
      code: "budget_exhausted",
      details: {
        scope: "project",
        scopeId: projectId,
        limitPoints: 20,
        usedPoints: 12,
        reservedPoints: 0,
        requestedPoints: 9,
        remainingPoints: 8
      }
    });
  });

  it("does not enforce configured limits while the budget feature is disabled", async () => {
    const { userId } = await createFundedUser(500n);
    const modelKey = `gateway-budget-disabled-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    await setModelBudget({ ...disabledModelBudget, projectPointsLimit: 1, projectTokensLimit: 1 });

    const response = await reserveWithAttribution(userId, modelKey, 10, 0, {
      projectId: `project-budget-disabled-${randomUUID()}`
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json().reservation.reservedPoints).toBe(0);
  });

  it("settles a completed call at the price captured by its reservation", async () => {
    const { userId } = await createFundedUser(500n);
    const modelKey = `gateway-price-snapshot-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const reservationResponse = await reserve(userId, modelKey, 100, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;

    await pool.query(
      "UPDATE model_prices SET input_points_per_million = 2000000 WHERE model_key = $1",
      [modelKey]
    );

    const settlement = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 50, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(settlement.statusCode, settlement.body).toBe(200);
    expect(settlement.json().settlement.usage.chargedPoints).toBe(50);
  });

  it("caps a completed charge at the remaining balance and blocks the next call", async () => {
    const { userId } = await createFundedUser(500n);
    const modelKey = `gateway-pending-settlement-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    const reservationResponse = await reserve(userId, modelKey, 80, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;

    const usageService = new ModelUsageService(config, new CreditService(pool), pool);
    await withTransaction(pool, (client) =>
      usageService.markPendingSettlementWithClient(client, {
        userId,
        reservationId: reservation.reservationId,
        inputTokens: 40n,
        cachedInputTokens: 0n,
        outputTokens: 0n,
        providerRequestId: "provider-pending-1",
        reason: "settlement_pending"
      })
    );

    await pool.query("UPDATE credit_accounts SET balance = 10 WHERE user_id = $1", [userId]);
    const settlement = await withTransaction(pool, (client) =>
      usageService.settleWithClient(client, {
        userId,
        reservationId: reservation.reservationId,
        inputTokens: 40n,
        cachedInputTokens: 0n,
        outputTokens: 0n,
        idempotencyKey: `pending-settle-${randomUUID()}`
      })
    );
    expect(settlement.usage.chargedPoints).toBe(10);

    const settled = await pool.query<{ status: string; charged_points: string }>(
      `SELECT r.status, u.charged_points
       FROM usage_reservations r JOIN usage_records u ON u.reservation_id = r.id
       WHERE r.id = $1`,
      [reservation.reservationId]
    );
    expect(settled.rows[0]).toEqual({ status: "settled", charged_points: "10" });

    const balance = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(balance.rows[0]?.balance).toBe("0");

    const blocked = await reserve(userId, modelKey, 10, 0);
    expect(blocked.statusCode).toBe(402);
    expect(blocked.json().error.code).toBe("insufficient_balance");

    // A top-up restores admission without an admin step.
    await withTransaction(pool, (client) =>
      applyLedgerEntry(client, {
        userId,
        entryType: "recharge",
        amount: 1000n,
        referenceType: "order",
        referenceId: randomUUID(),
        description: "Test top-up",
        actorType: "payment"
      })
    );
    const unblocked = await reserve(userId, modelKey, 10, 0);
    expect(unblocked.statusCode, unblocked.body).toBe(201);
  });

  it("allows only one in-flight model call while the balance is low", async () => {
    const { userId } = await createFundedUser(1_000n);
    const modelKey = `gateway-low-balance-concurrency-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const first = await reserve(userId, modelKey, 100, 0);
    expect(first.statusCode, first.body).toBe(201);

    const blocked = await reserve(userId, modelKey, 100, 0);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe("low_balance_concurrency_limit");

    const settlement = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${first.json().reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 10, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(settlement.statusCode, settlement.body).toBe(200);

    const afterSettlement = await reserve(userId, modelKey, 100, 0);
    expect(afterSettlement.statusCode, afterSettlement.body).toBe(201);
  });

  it("does not throttle concurrent calls above the low-balance threshold", async () => {
    const { userId } = await createFundedUser(1_001n);
    const modelKey = `gateway-normal-balance-concurrency-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });

    const first = await reserve(userId, modelKey, 100, 0);
    expect(first.statusCode, first.body).toBe(201);
    const second = await reserve(userId, modelKey, 100, 0);
    expect(second.statusCode, second.body).toBe(201);
  });

  it("expires a lapsed trial while a call is in flight", async () => {
    const { userId, token } = await createFundedUser(1_000n);
    const modelKey = `gateway-trial-expiry-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    await pool.query(
      `INSERT INTO trial_grants (user_id, points_granted, points_remaining, expires_at, eligible_model_keys)
       VALUES ($1, 1000, 1000, now() + interval '1 hour', ARRAY[]::text[])`,
      [userId]
    );

    const reservationResponse = await reserve(userId, modelKey, 800, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;
    await pool.query(
      "UPDATE trial_grants SET expires_at = now() - interval '1 minute' WHERE user_id = $1",
      [userId]
    );

    // Expiry must not wait for an in-flight call to settle; otherwise every
    // later settlement retries against the same expired grant and never ends.
    const balance = await app.inject({
      method: "GET",
      url: "/v1/me/balance",
      headers: bearer(token)
    });
    expect(balance.statusCode, balance.body).toBe(200);
    expect(balance.json()).toMatchObject({
      balance: 0,
      reservedPoints: 0,
      availableBalance: 0,
      trial: { pointsRemaining: 0, active: false }
    });

    const settlement = await app.inject({
      method: "POST",
      url: `/v1/internal/usage-reservations/${reservation.reservationId as Uuid}/settle`,
      headers: internalHeaders(),
      payload: { userId, inputTokens: 100, cachedInputTokens: 0, outputTokens: 0 }
    });
    expect(settlement.statusCode, settlement.body).toBe(200);
    expect(settlement.json().settlement.usage.chargedPoints).toBe(0);

    const account = await pool.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1",
      [userId]
    );
    expect(account.rows[0]?.balance).toBe("0");
    const pending = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM usage_reservations
       WHERE user_id = $1 AND status = 'pending_settlement'`,
      [userId]
    );
    expect(pending.rows[0]?.count).toBe(0);
  });

  it("releases an orphaned pending settlement instead of holding its points forever", async () => {
    const { userId } = await createFundedUser(500n);
    const modelKey = `gateway-orphaned-settlement-${randomUUID()}`;
    await insertPrice({ modelKey, inputPointsPerMillion: 1_000_000 });
    const reservationResponse = await reserve(userId, modelKey, 80, 0);
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json().reservation;

    const usageService = new ModelUsageService(config, new CreditService(pool), pool);
    await withTransaction(pool, (client) =>
      usageService.markPendingSettlementWithClient(client, {
        userId,
        reservationId: reservation.reservationId,
        providerRequestId: null,
        reason: "upstream_usage_missing"
      })
    );

    const immediate = new ModelUsageService(
      { ...config, modelGatewayOrphanedSettlementGraceSeconds: 0 },
      new CreditService(pool),
      pool
    );
    await expect(immediate.releaseOrphanedPendingSettlements()).resolves.toMatchObject({
      released: 1,
      releasedPoints: 0
    });

    const released = await pool.query<{ status: string; release_reason: string }>(
      "SELECT status, release_reason FROM usage_reservations WHERE id = $1",
      [reservation.reservationId]
    );
    expect(released.rows[0]).toEqual({
      status: "released",
      release_reason: "orphaned_pending_settlement_without_usage"
    });

    const retry = await usageService.retryPendingSettlements();
    expect(retry.checked).toBe(0);
  });
});
