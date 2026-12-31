import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { executeAdminMutation } from "./admin-common.js";
import { AppError, parseInput } from "../lib/errors.js";
import { serializedPackage } from "../lib/serialize.js";

const packageSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(64).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(128),
  description: z.string().max(2000).nullable().optional(),
  priceCents: z.number().int().positive().max(1_000_000_000),
  points: z.number().int().positive().max(1_000_000_000_000),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(-100_000).max(100_000).default(0),
  metadata: z.record(z.string(), z.unknown()).default({})
});
const updatePackageSchema = z
  .object({
    code: z.string().trim().toUpperCase().min(2).max(64).regex(/^[A-Z0-9_-]+$/).optional(),
    name: z.string().trim().min(1).max(128).optional(),
    description: z.string().max(2000).nullable().optional(),
    priceCents: z.number().int().positive().max(1_000_000_000).optional(),
    points: z.number().int().positive().max(1_000_000_000_000).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(-100_000).max(100_000).optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

export async function registerAdminPackageRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/credit-packages", { preHandler: adminAuth }, async () => {
    const result = await pool.query(`SELECT * FROM credit_packages ORDER BY sort_order ASC, price_cents ASC`);
    return { items: result.rows.map(serializedPackage) };
  });

  app.post("/v1/admin/credit-packages", { preHandler: adminAuth }, async (request, reply) => {
    const input = parseInput(packageSchema, request.body);
    const response = await executeAdminMutation(request, pool, async (client) => {
      const result = await client.query(
        `INSERT INTO credit_packages (code, name, description, price_cents, points, is_active, sort_order, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         RETURNING *`,
        [
          input.code,
          input.name,
          input.description ?? null,
          input.priceCents,
          input.points,
          input.isActive,
          input.sortOrder,
          JSON.stringify(input.metadata)
        ]
      );
      const row = result.rows[0];
      return {
        statusCode: 201,
        body: { package: serializedPackage(row) },
        resourceId: row.id,
        audit: {
          action: "credit_package.create",
          resourceType: "credit_package",
          resourceId: row.id,
          after: serializedPackage(row)
        }
      };
    });
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
  });

  app.patch<{ Params: { id: string } }>(
    "/v1/admin/credit-packages/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(updatePackageSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const current = await client.query(`SELECT * FROM credit_packages WHERE id = $1 FOR UPDATE`, [params.id]);
        const before = current.rows[0];
        if (!before) throw new AppError(404, "credit_package_not_found", "Recharge package not found.");
        const result = await client.query(
          `UPDATE credit_packages SET
             code = $2, name = $3, description = $4, price_cents = $5, points = $6,
             is_active = $7, sort_order = $8, metadata = $9::jsonb
           WHERE id = $1 RETURNING *`,
          [
            params.id,
            input.code ?? before.code,
            input.name ?? before.name,
            input.description === undefined ? before.description : input.description,
            input.priceCents ?? Number(before.price_cents),
            input.points ?? Number(before.points),
            input.isActive ?? before.is_active,
            input.sortOrder ?? before.sort_order,
            JSON.stringify(input.metadata ?? before.metadata)
          ]
        );
        return {
          statusCode: 200,
          body: { package: serializedPackage(result.rows[0]) },
          resourceId: params.id,
          audit: {
            action: "credit_package.update",
            resourceType: "credit_package",
            resourceId: params.id,
            before: serializedPackage(before),
            after: serializedPackage(result.rows[0])
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/v1/admin/credit-packages/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await client.query(
          `UPDATE credit_packages SET is_active = false WHERE id = $1 RETURNING *`,
          [params.id]
        );
        const row = result.rows[0];
        if (!row) throw new AppError(404, "credit_package_not_found", "Recharge package not found.");
        return {
          statusCode: 200,
          body: { package: serializedPackage(row), deleted: true },
          resourceId: params.id,
          audit: {
            action: "credit_package.delete",
            resourceType: "credit_package",
            resourceId: params.id,
            after: { isActive: false }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
