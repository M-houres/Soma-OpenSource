import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { AppError, parseInput } from "./errors.js";

const idempotencyKeySchema = z.string().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/);

export function getIdempotencyKey(request: FastifyRequest, required = false): string | null {
  const value = request.headers["idempotency-key"];
  if (value === undefined) {
    if (required) {
      throw new AppError(400, "idempotency_key_required", "Idempotency-Key is required.");
    }
    return null;
  }
  if (Array.isArray(value)) {
    throw new AppError(400, "invalid_idempotency_key", "Only one Idempotency-Key header is allowed.");
  }
  return parseInput(idempotencyKeySchema, value);
}

export function requestIp(request: FastifyRequest): string | null {
  return request.ip || null;
}

export function requestUserAgent(request: FastifyRequest): string | null {
  const value = request.headers["user-agent"];
  return typeof value === "string" ? value.slice(0, 512) : null;
}

export function requestPath(request: FastifyRequest): string {
  return request.routeOptions.url ?? request.url;
}
