import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createPool } from "../../src/db/pool.js";
import { UnconfiguredPaymentProvider } from "../../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../../src/providers/sms.js";
import { createTestConfig } from "../support/test-app.js";

const config = createTestConfig();
let pool: pg.Pool;
let app: FastifyInstance;

beforeAll(async () => {
  pool = createPool(config);
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  });
});

afterAll(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
});

describe("operator console security headers", () => {
  it("serves the admin UI with a same-origin CSP that forbids inline script and style", async () => {
    const response = await app.inject({ method: "GET", url: "/admin/" });

    expect(response.statusCode, response.body).toBe(200);
    const csp = response.headers["content-security-policy"];
    expect(typeof csp).toBe("string");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("script-src-attr 'none'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("style-src-attr 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-inline");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
  });
});
