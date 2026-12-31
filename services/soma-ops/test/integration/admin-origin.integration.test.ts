import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createPool } from "../../src/db/pool.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { UnconfiguredPaymentProvider } from "../../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../../src/providers/sms.js";
import {
  createTestConfig,
  insertAdminSession,
  insertTestAdmin,
  resetDatabase
} from "../support/test-app.js";

const config = createTestConfig();

let pool: pg.Pool;
let app: FastifyInstance;
let adminId: string;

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
  adminId = await insertTestAdmin(pool, {
    email: "origin-admin@soma.test",
    password: "origin-admin-password-123",
    role: "super_admin"
  });
});

afterAll(async () => {
  await app?.close();
  await pool?.end();
});

async function cookieSession(): Promise<string> {
  return `soma_admin_session=${await insertAdminSession(pool, adminId)}`;
}

describe("admin cookie source guard", () => {
  it("rejects a cross-site cookie write before authentication", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/logout",
      headers: {
        host: "soma.restin.top",
        cookie: await cookieSession(),
        "sec-fetch-site": "cross-site"
      }
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: { code: "admin_origin_rejected" } });
  });

  it("accepts a same-origin cookie write", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/logout",
      headers: {
        host: "soma.restin.top",
        cookie: await cookieSession(),
        "sec-fetch-site": "same-origin"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ loggedOut: true });
  });

  it("keeps Bearer callers working without browser metadata", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/admin/auth/logout",
      headers: {
        host: "soma.restin.top",
        authorization: `Bearer ${await insertAdminSession(pool, adminId)}`
      }
    });

    expect(response.statusCode).toBe(200);
  });
});
