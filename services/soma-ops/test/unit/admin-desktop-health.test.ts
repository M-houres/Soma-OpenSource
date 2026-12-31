import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import type { AppServices } from "../../src/app.js";
import type { AdminAuthService } from "../../src/services/admin-auth-service.js";
import type { DesktopHealthService } from "../../src/services/desktop-health-service.js";
import { registerAdminDesktopHealthRoutes } from "../../src/routes/admin-desktop-health.js";

const metrics = {
  generatedAt: "2026-11-28T15:00:00.000Z",
  windowStart: "2026-11-27T15:00:00.000Z",
  windowEnd: "2026-11-28T15:00:00.000Z",
  update: {
    attempts: 40,
    confirmed: 39,
    failed: 1,
    pending: 0,
    successRatePercent: 97.5,
    minAttempts: 20,
    thresholdPercent: 95
  },
  startup: {
    attempts: 50,
    ready: 49,
    failed: 1,
    failureRatePercent: 2,
    minAttempts: 20,
    thresholdPercent: 5
  }
};

let app: FastifyInstance | undefined;

afterEach(async () => {
  if (app) await app.close();
  app = undefined;
});

async function buildRoute(): Promise<FastifyInstance> {
  const instance = Fastify();
  await instance.register(cookie);
  const adminAuthService = {
    authenticate: async (token: string) => {
      if (token === "super-token") {
        return { adminId: "super-id", role: "super_admin", mfaEnrollmentRequired: false };
      }
      if (token === "operator-token") {
        return { adminId: "operator-id", role: "operator", mfaEnrollmentRequired: false };
      }
      throw new Error(`Unexpected administrator token: ${token}`);
    }
  } as unknown as AdminAuthService;
  const desktopHealthService = {
    metrics: async () => metrics
  } as unknown as DesktopHealthService;
  await registerAdminDesktopHealthRoutes(instance, {
    services: { adminAuthService, desktopHealthService } as unknown as AppServices
  });
  app = instance;
  return instance;
}

describe("desktop health admin route", () => {
  it("requires an authenticated administrator", async () => {
    const instance = await buildRoute();
    const response = await instance.inject({ method: "GET", url: "/v1/admin/desktop-health" });
    expect(response.statusCode, response.body).toBe(401);
  });

  it("rejects administrators without the super administrator role", async () => {
    const instance = await buildRoute();
    const response = await instance.inject({
      method: "GET",
      url: "/v1/admin/desktop-health",
      headers: { authorization: "Bearer operator-token" }
    });
    expect(response.statusCode, response.body).toBe(403);
    expect(response.json().message).toContain("Super administrator permission is required");
  });

  it("returns current desktop health metrics to a super administrator", async () => {
    const instance = await buildRoute();
    const response = await instance.inject({
      method: "GET",
      url: "/v1/admin/desktop-health",
      headers: { authorization: "Bearer super-token" }
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(metrics);
  });
});
