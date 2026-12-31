import type pg from "pg";
import { describe, expect, it, vi } from "vitest";

import type { SmsSender } from "../../src/providers/sms.js";
import { AuthService } from "../../src/services/auth-service.js";
import { createTestConfig } from "../support/test-app.js";

const makeHarness = (counts: { phone_count: string; ip_count: string }) => {
  const clientQuery = vi.fn(async (sql: string) => {
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 };
    if (sql.includes("ORDER BY created_at DESC LIMIT 1")) return { rows: [], rowCount: 0 };
    if (sql.includes("phone_count")) return { rows: [counts], rowCount: 1 };
    if (sql.includes("INSERT INTO phone_verifications")) return { rows: [], rowCount: 1 };
    throw new Error(`Unexpected client query: ${sql}`);
  });
  const client = {
    query: clientQuery,
    release: vi.fn()
  } as unknown as pg.PoolClient;
  const poolQuery = vi.fn(async () => ({ rows: [], rowCount: 1 }));
  const pool = {
    connect: vi.fn(async () => client),
    query: poolQuery
  } as unknown as pg.Pool;
  const sendVerificationCode = vi.fn(async () => ({}));
  const sms = {
    name: "test-sms",
    isConfigured: () => true,
    sendVerificationCode
  } as unknown as SmsSender;
  return { pool, sms, sendVerificationCode, poolQuery };
};

describe("AuthService SMS request limits", () => {
  it("blocks a phone number after its hourly request budget is exhausted", async () => {
    const { pool, sms, sendVerificationCode } = makeHarness({
      phone_count: "10",
      ip_count: "0"
    });
    const service = new AuthService(
      pool,
      createTestConfig({ otpMaxRequestsPerPhonePerHour: 10 }),
      sms
    );

    await expect(service.requestCode("13800138000", "203.0.113.8")).rejects.toMatchObject({
      statusCode: 429,
      code: "otp_phone_rate_limited"
    });
    expect(sendVerificationCode).not.toHaveBeenCalled();
  });

  it("blocks a network after its hourly request budget is exhausted", async () => {
    const { pool, sms, sendVerificationCode } = makeHarness({
      phone_count: "0",
      ip_count: "30"
    });
    const service = new AuthService(
      pool,
      createTestConfig({ otpMaxRequestsPerIpPerHour: 30 }),
      sms
    );

    await expect(service.requestCode("13800138000", "203.0.113.8")).rejects.toMatchObject({
      statusCode: 429,
      code: "otp_ip_rate_limited"
    });
    expect(sendVerificationCode).not.toHaveBeenCalled();
  });

  it("still sends a code when both budgets have remaining capacity", async () => {
    const { pool, sms, sendVerificationCode, poolQuery } = makeHarness({
      phone_count: "9",
      ip_count: "29"
    });
    const service = new AuthService(
      pool,
      createTestConfig({ otpMaxRequestsPerPhonePerHour: 10, otpMaxRequestsPerIpPerHour: 30 }),
      sms
    );

    await expect(service.requestCode("13800138000", "203.0.113.8")).resolves.toMatchObject({
      phone: "+8613800138000",
      expiresInSeconds: 300,
      resendInSeconds: 30
    });
    expect(sendVerificationCode).toHaveBeenCalledTimes(1);
    expect(poolQuery).toHaveBeenCalledTimes(1);
  });
});
