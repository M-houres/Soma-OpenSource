import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { AppConfig } from "../config.js";

export async function registerHealthRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool }
): Promise<void> {
  app.get("/healthz", { config: { rateLimit: false } }, async (_request, reply) => {
    const startedAt = Date.now();
    try {
      await dependencies.pool.query("SELECT 1");
      return {
        status: "ok",
        service: "soma-ops",
        version: "0.1.0",
        database: "ok",
        latencyMs: Date.now() - startedAt,
        time: new Date().toISOString()
      };
    } catch {
      return reply.code(503).send({
        status: "degraded",
        service: "soma-ops",
        version: "0.1.0",
        database: "unavailable",
        latencyMs: Date.now() - startedAt,
        time: new Date().toISOString()
      });
    }
  });

  app.get("/readyz", { config: { rateLimit: false } }, async (_request, reply) => {
    try {
      await dependencies.pool.query("SELECT 1");
      return { status: "ready" };
    } catch {
      return reply.code(503).send({ status: "not_ready" });
    }
  });
}
