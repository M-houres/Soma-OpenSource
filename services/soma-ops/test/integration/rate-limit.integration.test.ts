import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { UnconfiguredPaymentProvider } from "../../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../../src/providers/sms.js";
import { createTestConfig } from "../support/test-app.js";

const config = createTestConfig({ rateLimitMax: 1, rateLimitWindow: "1 minute" });
const query = vi.fn(async () => ({ rows: [{ ok: 1 }] }));
const pool = { query } as unknown as pg.Pool;
let app: FastifyInstance;

beforeAll(async () => {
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
});

describe("public rate limiting", () => {
  it("does not consume the shared public quota for health probes", async () => {
    for (let index = 0; index < 4; index += 1) {
      expect((await app.inject({ method: "GET", url: "/healthz" })).statusCode).toBe(200);
      expect((await app.inject({ method: "GET", url: "/readyz" })).statusCode).toBe(200);
    }

    expect((await app.inject({ method: "GET", url: "/v1/config/public" })).statusCode).toBe(500);
    expect((await app.inject({ method: "GET", url: "/v1/config/public" })).statusCode).toBe(429);
  });
});
