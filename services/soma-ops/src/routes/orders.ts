import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createUserAuthHook } from "../auth-hooks.js";
import { parseInput } from "../lib/errors.js";
import { getIdempotencyKey } from "../lib/request.js";
import { assertSomaAvailable } from "../services/feature-gate.js";

const createOrderSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("credit_package"), packageId: z.string().uuid() }),
  z.object({ kind: z.literal("case_product"), caseProductId: z.string().uuid() })
]);

export async function registerOrderRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool } = dependencies;
  const userAuth = createUserAuthHook(dependencies.services.authService);

  app.post("/v1/orders", { preHandler: userAuth }, async (request, reply) => {
    const input = parseInput(createOrderSchema, request.body);
    await assertSomaAvailable(pool, input.kind === "case_product" ? "caseStore" : undefined);
    const key = getIdempotencyKey(request, true)!;
    const result = await dependencies.services.orderService.createOrder(
      request.auth!.userId,
      input.kind === "credit_package"
        ? { kind: input.kind, productId: input.packageId }
        : { kind: input.kind, productId: input.caseProductId },
      key
    );
    return reply.code(result.replayed ? 200 : 201).send({ order: result.order, replayed: result.replayed });
  });
}
