import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { adminCookieOptions, ADMIN_COOKIE_NAME, clearAdminCookieOptions } from "../lib/cookies.js";
import { parseInput } from "../lib/errors.js";
import { requestIp, requestUserAgent } from "../lib/request.js";

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(256)
});

const mfaVerifySchema = z.object({
  challengeToken: z.string().min(20).max(512),
  code: z.string().regex(/^\d{6}$/)
});

const mfaConfirmSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
const mfaDisableSchema = z.object({
  password: z.string().min(1).max(256),
  code: z.string().regex(/^\d{6}$/)
});

export async function registerAdminAuthRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; services: AppServices }
): Promise<void> {
  const { config, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.post(
    "/v1/admin/auth/login",
    { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } },
    async (request, reply) => {
      const input = parseInput(loginSchema, request.body);
      const result = await services.adminAuthService.login({
        email: input.email,
        password: input.password,
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        requestId: request.id
      });
      if (result.mfaRequired) {
        return reply.send({
          mfaRequired: true,
          challengeToken: result.challengeToken,
          expiresAt: result.expiresAt
        });
      }
      reply.setCookie(ADMIN_COOKIE_NAME, result.token, adminCookieOptions(config));
      return reply.send({
        mfaRequired: false,
        mfaEnrollmentRequired: result.mfaEnrollmentRequired,
        token: result.token,
        tokenType: "Bearer",
        expiresAt: result.expiresAt,
        admin: result.admin
      });
    }
  );

  app.post(
    "/v1/admin/auth/mfa/verify",
    { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } },
    async (request, reply) => {
      const input = parseInput(mfaVerifySchema, request.body);
      const result = await services.adminAuthService.verifyMfaChallenge({
        challengeToken: input.challengeToken,
        code: input.code,
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        requestId: request.id
      });
      reply.setCookie(ADMIN_COOKIE_NAME, result.token, adminCookieOptions(config));
      return reply.send({
        mfaRequired: false,
        mfaEnrollmentRequired: result.mfaEnrollmentRequired,
        token: result.token,
        tokenType: "Bearer",
        expiresAt: result.expiresAt,
        admin: result.admin
      });
    }
  );

  app.get("/v1/admin/auth/session", { preHandler: adminAuth }, async (request) => {
    const admin = request.adminAuth!;
    return {
      admin: { id: admin.adminId, email: admin.email, role: admin.role },
      mfaEnrollmentRequired: admin.mfaEnrollmentRequired
    };
  });

  app.get("/v1/admin/auth/security", { preHandler: adminAuth }, async (request) => {
    return services.adminAuthService.securityStatus(request.adminAuth!);
  });

  app.post(
    "/v1/admin/auth/mfa/enrollment/start",
    { preHandler: adminAuth, config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } },
    async (request) => {
      return services.adminAuthService.startMfaEnrollment(request.adminAuth!, {
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        requestId: request.id
      });
    }
  );

  app.post(
    "/v1/admin/auth/mfa/enrollment/confirm",
    { preHandler: adminAuth, config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } },
    async (request) => {
      const input = parseInput(mfaConfirmSchema, request.body);
      return services.adminAuthService.confirmMfaEnrollment(request.adminAuth!, input, {
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        requestId: request.id
      });
    }
  );

  app.post(
    "/v1/admin/auth/mfa/disable",
    { preHandler: adminAuth, config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } },
    async (request) => {
      const input = parseInput(mfaDisableSchema, request.body);
      return services.adminAuthService.disableMfa(request.adminAuth!, input, {
        ip: requestIp(request),
        userAgent: requestUserAgent(request),
        requestId: request.id
      });
    }
  );

  app.post("/v1/admin/auth/logout", { preHandler: adminAuth }, async (request, reply) => {
    await services.adminAuthService.logout(request.adminAuth!, {
      ip: requestIp(request),
      userAgent: requestUserAgent(request),
      requestId: request.id
    });
    reply.clearCookie(ADMIN_COOKIE_NAME, clearAdminCookieOptions(config));
    return reply.send({ loggedOut: true });
  });
}
