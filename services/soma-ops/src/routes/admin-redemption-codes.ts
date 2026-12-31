import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { executeAdminMutation } from "./admin-common.js";
import { AppError, parseInput } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";

const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(4)
  .max(64)
  .regex(/^[A-Z0-9_-]+$/u);

const redemptionCodeSchema = z
  .object({
    code: codeSchema,
    name: z.string().trim().max(200).default(""),
    isActive: z.boolean().default(true),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    maxRedemptions: z.number().int().positive().max(10_000_000).nullable().optional(),
    perUserLimit: z.number().int().positive().max(1000).default(1),
    rewardPoints: z.number().int().positive().max(1_000_000_000_000),
    metadata: z.record(z.string(), z.unknown()).default({})
  })
  .refine((value) => !value.startsAt || !value.endsAt || value.endsAt > value.startsAt, {
    message: "endsAt must be later than startsAt"
  });

const updateRedemptionCodeSchema = z
  .object({
    code: codeSchema.optional(),
    name: z.string().trim().max(200).optional(),
    isActive: z.boolean().optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    maxRedemptions: z.number().int().positive().max(10_000_000).nullable().optional(),
    perUserLimit: z.number().int().positive().max(1000).optional(),
    rewardPoints: z.number().int().positive().max(1_000_000_000_000).optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

export function serializedRedemptionCode(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isActive: row.is_active,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    maxRedemptions: row.max_redemptions,
    redeemedCount: row.redeemed_count,
    perUserLimit: row.per_user_limit,
    rewardPoints: toSafeNumber(row.reward_points as string, "rewardPoints"),
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function registerAdminRedemptionCodeRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/redemption-codes", { preHandler: adminAuth }, async () => {
    const result = await pool.query("SELECT * FROM redemption_codes ORDER BY created_at DESC");
    return { items: result.rows.map(serializedRedemptionCode) };
  });

  app.post("/v1/admin/redemption-codes", { preHandler: adminAuth }, async (request, reply) => {
    const input = parseInput(redemptionCodeSchema, request.body);
    const response = await executeAdminMutation(request, pool, async (client) => {
      const result = await client.query(
        `INSERT INTO redemption_codes (
           code, name, is_active, starts_at, ends_at, max_redemptions,
           per_user_limit, reward_points, metadata, created_by
         ) VALUES ($1, $2, $3, COALESCE($4, now()), $5, $6, $7, $8, $9::jsonb, $10)
         RETURNING *`,
        [
          input.code,
          input.name,
          input.isActive,
          input.startsAt ?? null,
          input.endsAt ?? null,
          input.maxRedemptions ?? null,
          input.perUserLimit,
          input.rewardPoints,
          JSON.stringify(input.metadata),
          request.adminAuth!.adminId
        ]
      );
      const row = result.rows[0];
      return {
        statusCode: 201,
        body: { redemptionCode: serializedRedemptionCode(row) },
        resourceId: row.id,
        audit: {
          action: "redemption_code.create",
          resourceType: "redemption_code",
          resourceId: row.id,
          after: serializedRedemptionCode(row)
        }
      };
    });
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
  });

  app.patch<{ Params: { id: string } }>(
    "/v1/admin/redemption-codes/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(updateRedemptionCodeSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const current = await client.query("SELECT * FROM redemption_codes WHERE id = $1 FOR UPDATE", [
          params.id
        ]);
        const before = current.rows[0];
        if (!before) throw new AppError(404, "redemption_code_not_found", "Redemption code not found.");
        const nextStarts = input.startsAt ?? before.starts_at;
        const nextEnds = input.endsAt === undefined ? before.ends_at : input.endsAt;
        if (nextEnds && nextEnds <= nextStarts) {
          throw new AppError(400, "invalid_redemption_window", "endsAt must be later than startsAt.");
        }
        const result = await client.query(
          `UPDATE redemption_codes SET
             code = $2, name = $3, is_active = $4, starts_at = $5, ends_at = $6,
             max_redemptions = $7, per_user_limit = $8, reward_points = $9,
             metadata = $10::jsonb
           WHERE id = $1 RETURNING *`,
          [
            params.id,
            input.code ?? before.code,
            input.name ?? before.name,
            input.isActive ?? before.is_active,
            nextStarts,
            nextEnds,
            input.maxRedemptions === undefined ? before.max_redemptions : input.maxRedemptions,
            input.perUserLimit ?? before.per_user_limit,
            input.rewardPoints ?? Number(before.reward_points),
            JSON.stringify(input.metadata ?? before.metadata)
          ]
        );
        const row = result.rows[0];
        return {
          statusCode: 200,
          body: { redemptionCode: serializedRedemptionCode(row) },
          resourceId: params.id,
          audit: {
            action: "redemption_code.update",
            resourceType: "redemption_code",
            resourceId: params.id,
            before: serializedRedemptionCode(before),
            after: serializedRedemptionCode(row)
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/v1/admin/redemption-codes/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await client.query(
          "UPDATE redemption_codes SET is_active = false WHERE id = $1 RETURNING *",
          [params.id]
        );
        const row = result.rows[0];
        if (!row) throw new AppError(404, "redemption_code_not_found", "Redemption code not found.");
        return {
          statusCode: 200,
          body: { redemptionCode: serializedRedemptionCode(row), deleted: true },
          resourceId: params.id,
          audit: {
            action: "redemption_code.delete",
            resourceType: "redemption_code",
            resourceId: params.id,
            after: { isActive: false }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
