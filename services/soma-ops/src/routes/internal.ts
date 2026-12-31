import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { AppServices } from "../app.js";
import { executeIdempotent } from "../db/idempotency.js";
import { withTransaction } from "../db/transaction.js";
import { AppError, parseInput } from "../lib/errors.js";
import { deterministicRequestHash } from "../lib/hash.js";
import { getIdempotencyKey, requestPath } from "../lib/request.js";

const attributionSchema = z.object({
  projectId: z.string().trim().min(1).max(256).nullable().optional(),
  sessionId: z.string().trim().min(1).max(256).nullable().optional(),
  caseId: z.string().trim().min(1).max(256).nullable().optional(),
  callId: z.string().trim().min(1).max(256).nullable().optional(),
  frameworkId: z.string().trim().min(1).max(256).nullable().optional()
});

const usageSchema = attributionSchema.extend({
  userId: z.string().uuid(),
  modelKey: z.string().min(1).max(128),
  inputTokens: z.number().int().min(0).max(1_000_000_000),
  cachedInputTokens: z.number().int().min(0).max(1_000_000_000),
  outputTokens: z.number().int().min(0).max(1_000_000_000),
  providerRequestId: z.string().min(1).max(256).optional()
});

const reservationSchema = attributionSchema.extend({
  userId: z.string().uuid(),
  modelKey: z.string().trim().min(1).max(128),
  maxInputTokens: z.number().int().min(0).max(1_000_000_000),
  maxCachedInputTokens: z.number().int().min(0).max(1_000_000_000),
  maxOutputTokens: z.number().int().min(0).max(1_000_000_000),
  ttlSeconds: z.number().int().min(30).max(3600).optional(),
  metadata: z.record(z.string(), z.unknown()).default({})
});

const providerCostSchema = z.object({
  provider: z.string().trim().min(1).max(128),
  providerEventId: z.string().trim().min(1).max(256).nullable().optional(),
  costMicros: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  currency: z.literal("CNY").default("CNY"),
  occurredAt: z.coerce.date().nullable().optional()
});

const settlementSchema = z.object({
  userId: z.string().uuid(),
  inputTokens: z.number().int().min(0).max(1_000_000_000),
  cachedInputTokens: z.number().int().min(0).max(1_000_000_000),
  outputTokens: z.number().int().min(0).max(1_000_000_000),
  providerRequestId: z.string().trim().min(1).max(256).nullable().optional(),
  providerCost: providerCostSchema.nullable().optional()
});

const releaseSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().trim().min(3).max(512)
});

const expireStaleSchema = z.object({
  userId: z.string().uuid().optional()
});

function secureTokenEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function requireInternalToken(config: AppConfig, request: FastifyRequest): void {
  const expectedToken = config.internalApiToken;
  if (!expectedToken) {
    throw new AppError(503, "internal_api_not_configured", "The internal model-gateway token is not configured.");
  }
  const provided = request.headers["x-internal-token"];
  if (typeof provided !== "string" || !secureTokenEqual(provided, expectedToken)) {
    throw new AppError(401, "invalid_internal_token", "The internal API token is invalid.");
  }
}

export async function registerInternalRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  app.post(
    "/v1/internal/usage-reservations",
    { config: { rateLimit: { max: 300, timeWindow: "1 minute" } } },
    async (request, reply) => {
      requireInternalToken(dependencies.config, request);
      const input = parseInput(reservationSchema, request.body);
      if (input.maxInputTokens + input.maxCachedInputTokens + input.maxOutputTokens === 0) {
        throw new AppError(400, "empty_reservation", "At least one reservation token limit must be greater than zero.");
      }
      await dependencies.services.creditService.expireTrialCredit(input.userId);
      const key = getIdempotencyKey(request, true)!;
      const response = await executeIdempotent(
        dependencies.pool,
        {
          scope: request.method + " " + requestPath(request),
          actorType: "internal",
          actorId: "model-gateway",
          key,
          requestHash: deterministicRequestHash(input)
        },
        async (client) => {
          const reservation = await dependencies.services.modelUsageService.reserveWithClient(client, {
            userId: input.userId,
            modelKey: input.modelKey,
            maxInputTokens: BigInt(input.maxInputTokens),
            maxCachedInputTokens: BigInt(input.maxCachedInputTokens),
            maxOutputTokens: BigInt(input.maxOutputTokens),
            idempotencyKey: key,
            ttlSeconds: input.ttlSeconds,
            metadata: input.metadata,
            projectId: input.projectId ?? null,
            sessionId: input.sessionId ?? null,
            caseId: input.caseId ?? null,
            callId: input.callId ?? null,
            frameworkId: input.frameworkId ?? null
          });
          return { statusCode: 201, body: { reservation }, resourceId: reservation.reservationId };
        }
      );
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/internal/usage-reservations/:id/settle",
    { config: { rateLimit: { max: 300, timeWindow: "1 minute" } } },
    async (request, reply) => {
      requireInternalToken(dependencies.config, request);
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(settlementSchema, request.body);
      const key = getIdempotencyKey(request, true)!;
      const response = await executeIdempotent(
        dependencies.pool,
        {
          scope: request.method + " " + requestPath(request),
          actorType: "internal",
          actorId: "model-gateway",
          key,
          requestHash: deterministicRequestHash({ reservationId: params.id, ...input })
        },
        async (client) => {
          const settlement = await dependencies.services.modelUsageService.settleWithClient(client, {
            userId: input.userId,
            reservationId: params.id,
            inputTokens: BigInt(input.inputTokens),
            cachedInputTokens: BigInt(input.cachedInputTokens),
            outputTokens: BigInt(input.outputTokens),
            providerRequestId: input.providerRequestId ?? null,
            providerCost: input.providerCost
              ? {
                  provider: input.providerCost.provider,
                  providerEventId: input.providerCost.providerEventId ?? null,
                  costMicros: BigInt(input.providerCost.costMicros),
                  currency: input.providerCost.currency,
                  occurredAt: input.providerCost.occurredAt ?? null
                }
              : null,
            idempotencyKey: key
          });
          return {
            statusCode: 200,
            body: { settlement },
            resourceId: settlement.usage.usageId
          };
        }
      );
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/internal/usage-reservations/:id/release",
    { config: { rateLimit: { max: 300, timeWindow: "1 minute" } } },
    async (request, reply) => {
      requireInternalToken(dependencies.config, request);
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(releaseSchema, request.body);
      const key = getIdempotencyKey(request, true)!;
      const response = await executeIdempotent(
        dependencies.pool,
        {
          scope: request.method + " " + requestPath(request),
          actorType: "internal",
          actorId: "model-gateway",
          key,
          requestHash: deterministicRequestHash({ reservationId: params.id, ...input })
        },
        async (client) => {
          const release = await dependencies.services.modelUsageService.releaseWithClient(client, {
            userId: input.userId,
            reservationId: params.id,
            reason: input.reason,
            idempotencyKey: key
          });
          return { statusCode: 200, body: { release }, resourceId: release.reservationId };
        }
      );
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post(
    "/v1/internal/usage-reservations/expire-stale",
    { config: { rateLimit: { max: 300, timeWindow: "1 minute" } } },
    async (request) => {
      requireInternalToken(dependencies.config, request);
      const input = parseInput(expireStaleSchema, request.body ?? {});
      const expired = await withTransaction(dependencies.pool, (client) =>
        dependencies.services.modelUsageService.expireStaleReservationsWithClient(client, input)
      );
      return { expired };
    }
  );

  app.post(
    "/v1/internal/usage-charges",
    { config: { rateLimit: { max: 300, timeWindow: "1 minute" } } },
    async (request, reply) => {
      requireInternalToken(dependencies.config, request);
      const input = parseInput(usageSchema, request.body);
      await dependencies.services.creditService.expireTrialCredit(input.userId);
      const key = getIdempotencyKey(request, true)!;
      const response = await executeIdempotent(
        dependencies.pool,
        {
          scope: request.method + " " + requestPath(request),
          actorType: "internal",
          actorId: "model-gateway",
          key,
          requestHash: deterministicRequestHash(input)
        },
        async (client) => {
          const result = await dependencies.services.creditService.chargeUsageWithClient(client, {
            userId: input.userId,
            modelKey: input.modelKey,
            inputTokens: BigInt(input.inputTokens),
            cachedInputTokens: BigInt(input.cachedInputTokens),
            outputTokens: BigInt(input.outputTokens),
            idempotencyKey: key,
            providerRequestId: input.providerRequestId ?? null,
            attribution: {
              projectId: input.projectId ?? null,
              sessionId: input.sessionId ?? null,
              caseId: input.caseId ?? null,
              callId: input.callId ?? null,
              frameworkId: input.frameworkId ?? null
            }
          });
          return { statusCode: 201, body: { usage: result, replayed: false }, resourceId: result.usageId };
        }
      );
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
