import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { AppServices } from "../app.js";
import { createUserAuthHook } from "../auth-hooks.js";
import { AppError, parseInput } from "../lib/errors.js";
import type { ModelGatewayStreamSink } from "../services/model-gateway-service.js";

const chatCompletionSchema = z
  .object({
    model: z.string().trim().min(1).max(128),
    messages: z.array(z.record(z.string(), z.unknown())).min(1).max(1000),
    max_tokens: z.number().int().min(1).max(1_000_000).optional(),
    max_completion_tokens: z.number().int().min(1).max(1_000_000).optional(),
    stream: z.boolean().default(false)
  })
  .passthrough();

const modelProbeSchema = z
  .object({
    model: z.string().trim().min(1).max(128)
  })
  .strict();

const callIdSchema = z.string().min(8).max(100).regex(/^[A-Za-z0-9._:-]+$/u);

const UNMETERED_SERVER_TOOL_FIELDS = new Set([
  "enable_search",
  "search_options",
  "web_search",
  "web_search_options"
]);

const recordValue = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export function assertNoUnmeteredServerTools(body: Record<string, unknown>): void {
  for (const field of UNMETERED_SERVER_TOOL_FIELDS) {
    if (field in body) {
      throw new AppError(
        400,
        "unsupported_server_side_tool",
        "Server-side search and fetch tools are not enabled for the Soma model gateway.",
        { field }
      );
    }
  }

  const tools = body.tools;
  if (tools !== undefined) {
    if (!Array.isArray(tools)) {
      throw new AppError(400, "invalid_tools", "tools must be an array.");
    }
    for (const tool of tools) {
      const definition = recordValue(tool);
      if (!definition || definition.type !== "function") {
        throw new AppError(
          400,
          "unsupported_server_side_tool",
          "Only function tools are supported by the Soma model gateway.",
          { toolType: definition?.type ?? null }
        );
      }
    }
  }

  const toolChoice = recordValue(body.tool_choice);
  if (toolChoice && toolChoice.type !== "function") {
    throw new AppError(
      400,
      "unsupported_server_side_tool",
      "Only function tool choices are supported by the Soma model gateway.",
      { toolType: toolChoice.type ?? null }
    );
  }
}

function attributionHeader(request: FastifyRequest, name: string): string | null {
  const value = request.headers[name];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 256);
}

function createStreamSink(reply: FastifyReply): ModelGatewayStreamSink {
  let started = false;
  return {
    start(headers) {
      if (started) throw new Error("The model gateway stream was started twice.");
      started = true;
      reply.hijack();
      reply.raw.writeHead(200, headers);
    },
    write(chunk) {
      if (reply.raw.destroyed || reply.raw.writableEnded) return false;
      return reply.raw.write(chunk);
    },
    async waitForDrain(timeoutMs) {
      if (reply.raw.destroyed || reply.raw.writableEnded) return false;
      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (writable: boolean): void => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reply.raw.off("drain", onDrain);
          reply.raw.off("close", onClose);
          reply.raw.off("error", onError);
          resolve(writable);
        };
        const onDrain = (): void => finish(true);
        const onClose = (): void => finish(false);
        const onError = (): void => finish(false);
        const timer = setTimeout(() => finish(false), Math.max(1, timeoutMs));
        timer.unref();
        reply.raw.once("drain", onDrain);
        reply.raw.once("close", onClose);
        reply.raw.once("error", onError);
        if (reply.raw.destroyed || reply.raw.writableEnded) finish(false);
      });
    },
    end() {
      if (!reply.raw.writableEnded) reply.raw.end();
    },
    isConnected() {
      return !reply.raw.destroyed && !reply.raw.writableEnded;
    },
    onDisconnect(listener) {
      reply.raw.once("close", listener);
      return () => reply.raw.off("close", listener);
    }
  };
}

export async function registerModelGatewayRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  const userAuth = createUserAuthHook(dependencies.services.authService);
  const ipRateLimitMax = dependencies.config.modelGateway?.ipRateLimitMax ?? 6_000;
  const ipRateLimitCheck = app.createRateLimit({
    max: ipRateLimitMax,
    timeWindow: "1 minute",
    keyGenerator: (request) => `model-gateway:ip:${request.ip}`
  });
  const probeUserRateLimitCheck = app.createRateLimit({
    max: Math.max(1, Math.min(dependencies.config.modelGatewayRateLimitMax, 12)),
    timeWindow: "1 minute",
    keyGenerator: (request) => `model-gateway:probe:user:${request.auth?.userId ?? request.ip}`
  });
  const statusUserRateLimitCheck = app.createRateLimit({
    max: 60,
    timeWindow: "1 minute",
    keyGenerator: (request) => `model-gateway:status:user:${request.auth?.userId ?? request.ip}`
  });
  const chatUserRateLimitCheck = app.createRateLimit({
    max: dependencies.config.modelGatewayRateLimitMax,
    timeWindow: "1 minute",
    keyGenerator: (request) => `model-gateway:chat:user:${request.auth?.userId ?? request.ip}`
  });
  const guard = (
    check: ReturnType<FastifyInstance["createRateLimit"]>,
    scope: string
  ) => async (request: FastifyRequest): Promise<void> => {
    const result = await check(request);
    if (result.isAllowed || !result.isExceeded) return;
    throw new AppError(429, "rate_limit_exceeded", "Too many requests. Retry shortly.", {
      reason: `${scope}_rate_limit`,
      retryAfterSeconds: result.ttlInSeconds,
      limit: result.max,
      timeWindowSeconds: Math.ceil(result.timeWindow / 1000),
      remaining: result.remaining
    });
  };
  const gatewayIpRateLimit = guard(ipRateLimitCheck, "model_gateway_ip");
  const probeUserRateLimit = guard(probeUserRateLimitCheck, "model_gateway_probe");
  const statusUserRateLimit = guard(statusUserRateLimitCheck, "model_gateway_status");
  const chatUserRateLimit = guard(chatUserRateLimitCheck, "model_gateway_chat");

  app.post(
    "/v1/model-gateway/probe",
    {
      preHandler: [gatewayIpRateLimit, userAuth, probeUserRateLimit],
      config: { rateLimit: false }
    },
    async (request) => {
      const input = parseInput(modelProbeSchema, request.body);
      return dependencies.services.modelGatewayService.probeModel(input, request.auth!.userId);
    }
  );

  app.get(
    "/v1/model-gateway/status",
    {
      preHandler: [gatewayIpRateLimit, userAuth, statusUserRateLimit],
      config: { rateLimit: false }
    },
    async () => dependencies.services.modelGatewayService.status()
  );

  app.post(
    "/v1/model-gateway/chat/completions",
    {
      preHandler: [gatewayIpRateLimit, userAuth, chatUserRateLimit],
      bodyLimit: dependencies.config.modelGatewayBodyLimitBytes,
      config: { rateLimit: false }
    },
    async (request, reply) => {
      if (!dependencies.config.modelGateway) {
        throw new AppError(503, "model_gateway_not_configured", "The Soma model gateway is not configured.");
      }
      const input = parseInput(chatCompletionSchema, request.body);
      assertNoUnmeteredServerTools(input as Record<string, unknown>);
      const callIdHeader = request.headers["x-soma-call-id"];
      if (typeof callIdHeader !== "string") {
        throw new AppError(400, "call_id_required", "The x-soma-call-id header is required.");
      }
      const callId = parseInput(callIdSchema, callIdHeader);
      const clientAbort = new AbortController();
      // IncomingMessage also emits "close" after a keep-alive request body is fully consumed.
      // Only treat an unfinished response as a client disconnect.
      const abortOnClose = (): void => {
        if (!reply.raw.writableEnded) clientAbort.abort();
      };
      reply.raw.once("close", abortOnClose);

      const inputForGateway = {
        userId: request.auth!.userId,
        callId,
        signal: clientAbort.signal,
        attribution: {
          projectId: attributionHeader(request, "x-soma-project-id"),
          sessionId: attributionHeader(request, "x-soma-session-id"),
          caseId: attributionHeader(request, "x-soma-case-id"),
          callId,
          frameworkId: attributionHeader(request, "x-soma-framework-id")
        },
        body: input
      };

      try {
        if (input.stream) {
          const result = await dependencies.services.modelGatewayService.streamChatCompletion(
            inputForGateway,
            createStreamSink(reply)
          );
          if (!result.completed) {
            request.log.warn(
              {
                reservationId: result.reservationId,
                reason: result.reason,
                settlementStatus: result.settlementStatus
              },
              "Soma model gateway stream ended without a completed settlement"
            );
          }
          return reply;
        }

        const result = await dependencies.services.modelGatewayService.chatCompletion(inputForGateway);

        reply.header("x-soma-reservation-id", result.reservationId);
        reply.header("x-soma-settlement-status", result.settlementStatus);
        if (result.usageId) reply.header("x-soma-usage-id", result.usageId);
        if (result.chargedPoints !== undefined) {
          reply.header("x-soma-charged-points", String(result.chargedPoints));
        }
        if (result.balanceAfter !== undefined) {
          reply.header("x-soma-balance-after", String(result.balanceAfter));
        }
        return reply.send(result.body);
      } finally {
        reply.raw.off("close", abortOnClose);
      }
    }
  );
}
