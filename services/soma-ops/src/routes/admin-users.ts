import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import type { AppConfig } from "../config.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { executeAdminMutation } from "./admin-common.js";
import { AppError, parseInput } from "../lib/errors.js";
import { hashPhone } from "../lib/hash.js";
import { serializedEntitlement, serializedLedgerRow } from "../lib/serialize.js";
import { toSafeNumber } from "../lib/money.js";
import { grantCaseEntitlement } from "../services/entitlement-service.js";
import { deleteSomaAccount } from "../services/account-lifecycle.js";

const userQuerySchema = z.object({
  q: z.string().max(100).optional(),
  status: z.enum(["active", "banned", "deleted", "deletion_pending"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});
const reasonSchema = z.object({ reason: z.string().trim().min(3).max(500) });
const adjustSchema = z.object({
  amountPoints: z
    .number()
    .int()
    .min(-1_000_000_000_000)
    .max(1_000_000_000_000)
    .refine((value) => value !== 0, { message: "amountPoints must not be zero" }),
  reason: z.string().trim().min(3).max(500)
});
const grantCaseSchema = z.object({
  caseProductId: z.string().uuid(),
  reason: z.string().trim().min(3).max(500)
});
const revokeCaseSchema = z.object({ reason: z.string().trim().min(3).max(500) });

function serializedAdminUser(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    phone: row.phone,
    displayName: row.display_name,
    status: row.status,
    phoneVerifiedAt: row.phone_verified_at,
    lastLoginAt: row.last_login_at,
    bannedAt: row.banned_at,
    banReason: row.ban_reason,
    deletedAt: row.deleted_at,
    balance: toSafeNumber((row.balance as string | undefined) ?? "0", "balance"),
    outstandingPoints: toSafeNumber(
      (row.outstanding_points as string | undefined) ?? "0",
      "outstandingPoints"
    ),
    modelAccessBlockedAt: row.model_access_blocked_at ?? null,
    modelAccessBlockReason: row.model_access_block_reason ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export interface AdminRuntimeStatus {
  smsConfigured: boolean;
  paymentConfigured: boolean;
  modelGatewayConfigured: boolean;
  alertingConfigured: boolean;
  alertRouteCount: number;
}

export function serializedAdminRuntimeStatus(
  config: Pick<AppConfig, "alerting" | "sms" | "wechat" | "modelGateway">
): AdminRuntimeStatus {
  return {
    smsConfigured: config.sms !== null,
    paymentConfigured: config.wechat !== null,
    modelGatewayConfigured: config.modelGateway !== null,
    alertingConfigured: config.alerting !== null,
    alertRouteCount: config.alerting?.routes.length ?? 0
  };
}

export async function registerAdminUserRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { config, pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/dashboard", { preHandler: adminAuth }, async () => {
    return {
      metrics: await services.adminAuthService.dashboard(),
      runtime: serializedAdminRuntimeStatus(config)
    };
  });

  app.get("/v1/admin/sms-health", { preHandler: adminAuth }, async () => {
    const [summaryResult, failureCodes, recentFailures] = await Promise.all([
      pool.query<{
        sent_24h: string;
        failed_24h: string;
        pending_24h: string;
        consumed_24h: string;
        unique_phones_24h: string;
        last_sent_at: Date | null;
      }>(
        `SELECT
           count(*) FILTER (WHERE status IN ('sent', 'consumed'))::text AS sent_24h,
           count(*) FILTER (WHERE status = 'failed')::text AS failed_24h,
           count(*) FILTER (WHERE status = 'pending')::text AS pending_24h,
           count(*) FILTER (WHERE status = 'consumed')::text AS consumed_24h,
           count(DISTINCT phone)::text AS unique_phones_24h,
           max(sent_at) FILTER (WHERE status IN ('sent', 'consumed')) AS last_sent_at
         FROM phone_verifications
         WHERE created_at >= now() - interval '24 hours'`
      ),
      pool.query<{ failure_code: string | null; count: string }>(
        `SELECT COALESCE(failure_code, 'unclassified') AS failure_code, count(*)::text AS count
         FROM phone_verifications
         WHERE created_at >= now() - interval '24 hours' AND status = 'failed'
         GROUP BY COALESCE(failure_code, 'unclassified')
         ORDER BY count(*) DESC, failure_code`
      ),
      pool.query(
        `SELECT id, phone, provider, failure_code, created_at, failure_at
         FROM phone_verifications
         WHERE status = 'failed' AND created_at >= now() - interval '24 hours'
         ORDER BY COALESCE(failure_at, created_at) DESC, id DESC
         LIMIT 20`
      )
    ]);
    const row = summaryResult.rows[0];
    if (!row) throw new Error("SMS health aggregate did not return a row.");
    return {
      generatedAt: new Date(),
      providerConfigured: config.sms !== null,
      provider: config.sms?.kind ?? null,
      summary: {
        sent24h: Number(row.sent_24h),
        failed24h: Number(row.failed_24h),
        pending24h: Number(row.pending_24h),
        consumed24h: Number(row.consumed_24h),
        uniquePhones24h: Number(row.unique_phones_24h)
      },
      lastSentAt: row.last_sent_at,
      failureCodeCounts24h: failureCodes.rows.map((failure) => ({
        failureCode: failure.failure_code,
        count: Number(failure.count)
      })),
      recentFailures: recentFailures.rows
    };
  });

  app.get("/v1/admin/users", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(userQuerySchema, request.query);
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (query.q) {
      values.push(`%${query.q}%`);
      conditions.push(`(u.phone ILIKE $${values.length} OR COALESCE(u.display_name, '') ILIKE $${values.length})`);
    }
    if (query.status) {
      values.push(query.status);
      conditions.push(`u.status = $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countValues = [...values];
    values.push(query.limit, query.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM users u ${where}`, countValues),
      pool.query(
        `SELECT u.*, COALESCE(ca.balance, 0)::text AS balance,
                COALESCE(ca.outstanding_points, 0)::text AS outstanding_points,
                ca.model_access_blocked_at, ca.model_access_block_reason
         FROM users u LEFT JOIN credit_accounts ca ON ca.user_id = u.id
         ${where}
         ORDER BY u.created_at DESC LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
        values
      )
    ]);
    return {
      items: rows.rows.map(serializedAdminUser),
      total: Number(countResult.rows[0]?.count ?? "0"),
      limit: query.limit,
      offset: query.offset
    };
  });

  app.get<{ Params: { id: string } }>("/v1/admin/users/:id", { preHandler: adminAuth }, async (request) => {
    const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
    const userResult = await pool.query(
      `SELECT u.*, COALESCE(ca.balance, 0)::text AS balance,
              COALESCE(ca.outstanding_points, 0)::text AS outstanding_points,
              ca.model_access_blocked_at, ca.model_access_block_reason
       FROM users u LEFT JOIN credit_accounts ca ON ca.user_id = u.id
       WHERE u.id = $1`,
      [params.id]
    );
    if (!userResult.rows[0]) throw new AppError(404, "user_not_found", "User not found.");
    const [ledger, orders, entitlements, usage, trial, deletion] = await Promise.all([
      pool.query(`SELECT * FROM credit_ledger WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50`, [
        params.id
      ]),
      pool.query(`SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [params.id]),
      pool.query(
        `SELECT e.*, p.sku, p.case_id, p.slug, p.title
         FROM case_entitlements e JOIN case_products p ON p.id = e.case_product_id
         WHERE e.user_id = $1 ORDER BY e.granted_at DESC`,
        [params.id]
      ),
      pool.query(`SELECT * FROM usage_records WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [params.id]),
      pool.query(
        `SELECT points_granted, points_remaining, expires_at, eligible_model_keys, expired_at
         FROM trial_grants WHERE user_id = $1`,
        [params.id]
      ),
      pool.query(
        `SELECT id, actor_type, actor_id, reason, forfeited_points, cancelled_orders,
                retained_data, deleted_at
         FROM account_deletions WHERE user_id = $1`,
        [params.id]
      )
    ]);
    return {
      user: serializedAdminUser(userResult.rows[0]),
      ledger: ledger.rows.map(serializedLedgerRow),
      orders: orders.rows,
      entitlements: entitlements.rows.map(serializedEntitlement),
      usage: usage.rows,
      trial: trial.rows[0] ?? null,
      deletion: deletion.rows[0] ?? null
    };
  });

  app.post<{ Params: { id: string } }>("/v1/admin/users/:id/ban", { preHandler: adminAuth }, async (request, reply) => {
    const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
    const input = parseInput(reasonSchema, request.body);
    const response = await executeAdminMutation(request, pool, async (client) => {
      const beforeResult = await client.query(
        `SELECT u.*, COALESCE(ca.balance, 0)::text AS balance
         FROM users u LEFT JOIN credit_accounts ca ON ca.user_id = u.id
         WHERE u.id = $1 FOR UPDATE OF u`,
        [params.id]
      );
      const before = beforeResult.rows[0];
      if (!before) throw new AppError(404, "user_not_found", "User not found.");
      if (before.status === "deleted") {
        throw new AppError(409, "account_deleted", "Deleted accounts cannot be banned.");
      }
      await client.query(
        `UPDATE account_deletion_requests SET cancelled_at = now()
         WHERE user_id = $1 AND cancelled_at IS NULL AND finalized_at IS NULL`,
        [params.id]
      );
      await client.query(
        `UPDATE credit_accounts
         SET model_access_blocked_at = NULL, model_access_block_reason = NULL
         WHERE user_id = $1 AND model_access_block_reason = 'account_deletion_pending'`,
        [params.id]
      );
      const updated = await client.query(
        `UPDATE users SET status = 'banned', banned_at = now(), ban_reason = $2
         WHERE id = $1 RETURNING *`,
        [params.id, input.reason]
      );
      await client.query(
        `UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
        [params.id]
      );
      // A banned account must not keep earning referral rewards through codes that are
      // still live for new users.
      await client.query(
        `UPDATE invite_codes SET is_active = false
         WHERE inviter_user_id = $1 AND is_active = true`,
        [params.id]
      );
      const after = updated.rows[0];
      return {
        statusCode: 200,
        body: { user: serializedAdminUser({ ...after, balance: before.balance }) },
        resourceId: params.id,
        audit: {
          action: "user.ban",
          resourceType: "user",
          resourceId: params.id,
          before: { status: before.status },
          after: { status: after.status, banReason: input.reason },
          metadata: { reason: input.reason }
        }
      };
    });
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
  });

  app.post<{ Params: { id: string } }>("/v1/admin/users/:id/unban", { preHandler: adminAuth }, async (request, reply) => {
    const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
    const input = parseInput(reasonSchema, request.body);
    const response = await executeAdminMutation(request, pool, async (client) => {
      const beforeResult = await client.query(
        `SELECT u.*, COALESCE(ca.balance, 0)::text AS balance
         FROM users u LEFT JOIN credit_accounts ca ON ca.user_id = u.id
         WHERE u.id = $1 FOR UPDATE OF u`,
        [params.id]
      );
      const before = beforeResult.rows[0];
      if (!before) throw new AppError(404, "user_not_found", "User not found.");
      if (before.status === "deleted") {
        throw new AppError(409, "account_deleted", "Deleted accounts cannot be restored.");
      }
      if (before.status === "deletion_pending") {
        // Unban restores access; it must never stand in for the user cancelling their own
        // deletion request, which would silently keep an account the user asked to remove.
        throw new AppError(
          409,
          "account_deletion_pending",
          "Users pending deletion must cancel deletion before being unbanned."
        );
      }
      await client.query(
        `UPDATE account_deletion_requests SET cancelled_at = now()
         WHERE user_id = $1 AND cancelled_at IS NULL AND finalized_at IS NULL`,
        [params.id]
      );
      await client.query(
        `UPDATE credit_accounts
         SET model_access_blocked_at = NULL, model_access_block_reason = NULL
         WHERE user_id = $1 AND model_access_block_reason = 'account_deletion_pending'`,
        [params.id]
      );
      const updated = await client.query(
        `UPDATE users SET status = 'active', banned_at = NULL, ban_reason = NULL
         WHERE id = $1 RETURNING *`,
        [params.id]
      );
      const after = updated.rows[0];
      return {
        statusCode: 200,
        body: { user: serializedAdminUser({ ...after, balance: before.balance }) },
        resourceId: params.id,
        audit: {
          action: "user.unban",
          resourceType: "user",
          resourceId: params.id,
          before: { status: before.status },
          after: { status: after.status },
          metadata: { reason: input.reason }
        }
      };
    });
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
  });

  app.post<{ Params: { id: string } }>(
    "/v1/admin/users/:id/credit-adjustments",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(adjustSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client, context) => {
        const user = await client.query<{ status: string }>(
          "SELECT status FROM users WHERE id = $1 FOR UPDATE",
          [params.id]
        );
        if (!user.rows[0]) throw new AppError(404, "user_not_found", "User not found.");
        if (user.rows[0].status === "deleted") {
          throw new AppError(409, "account_deleted", "Deleted accounts cannot receive credit adjustments.");
        }
        const result = await services.creditService.adjustManually(client, {
          adminId: request.adminAuth!.adminId,
          userId: params.id,
          amount: BigInt(input.amountPoints),
          reason: input.reason,
          idempotencyKey: context.idempotencyKey,
          ip: context.ip,
          userAgent: context.userAgent,
          requestId: context.requestId
        });
        return { statusCode: 201, body: result, resourceId: result.ledgerId };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/admin/users/:id/billing-hold/write-off",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(
        z.object({ reason: z.string().trim().min(5).max(500) }),
        request.body
      );
      const response = await executeAdminMutation(request, pool, async (client) => {
        const user = await client.query<{
          status: string;
          outstanding_points: string;
          model_access_blocked_at: Date | null;
          model_access_block_reason: string | null;
        }>(
          `SELECT u.status, COALESCE(ca.outstanding_points, 0)::text AS outstanding_points,
                  ca.model_access_blocked_at, ca.model_access_block_reason
           FROM users u LEFT JOIN credit_accounts ca ON ca.user_id = u.id
           WHERE u.id = $1 FOR UPDATE OF u`,
          [params.id]
        );
        const before = user.rows[0];
        if (!before) throw new AppError(404, "user_not_found", "User not found.");
        if (before.status === "deleted") {
          throw new AppError(409, "account_deleted", "Deleted accounts cannot be released.");
        }
        const result = await services.creditService.writeOffBillingHoldWithClient(client, {
          userId: params.id,
          reason: input.reason,
          adminId: request.adminAuth!.adminId
        });
        return {
          statusCode: 200,
          body: result,
          resourceId: params.id,
          audit: {
            action: "user.billing_hold_write_off",
            resourceType: "user",
            resourceId: params.id,
            before: {
              outstandingPoints: before.outstanding_points,
              modelAccessBlockedAt: before.model_access_blocked_at,
              modelAccessBlockReason: before.model_access_block_reason
            },
            after: {
              outstandingPoints: 0,
              modelAccessBlockedAt: null,
              modelAccessBlockReason: null
            },
            metadata: {
              reason: input.reason,
              outstandingPointsWrittenOff: result.outstandingPointsWrittenOff,
              refundsResolved: result.refundsResolved,
              alreadyClear: result.alreadyClear
            }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/admin/users/:id/case-entitlements",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(grantCaseSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const user = await client.query<{ status: string }>("SELECT id, status FROM users WHERE id = $1", [params.id]);
        if (!user.rows[0]) throw new AppError(404, "user_not_found", "User not found.");
        if (user.rows[0].status === "deleted") {
          throw new AppError(409, "account_deleted", "Deleted accounts cannot receive case entitlements.");
        }
        const product = await client.query("SELECT id FROM case_products WHERE id = $1", [input.caseProductId]);
        if (!product.rows[0]) throw new AppError(404, "case_not_found", "Case product not found.");
        const grant = await grantCaseEntitlement(client, {
          userId: params.id,
          caseProductId: input.caseProductId,
          source: "admin_grant",
          metadata: { reason: input.reason }
        });
        return {
          statusCode: grant.newlyGranted ? 201 : 200,
          body: grant,
          resourceId: grant.id,
          audit: {
            action: "user.case_grant",
            resourceType: "case_entitlement",
            resourceId: grant.id,
            after: { userId: params.id, caseProductId: input.caseProductId },
            metadata: { reason: input.reason }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string; caseProductId: string } }>(
    "/v1/admin/users/:id/case-entitlements/:caseProductId/revoke",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(
        z.object({ id: z.string().uuid(), caseProductId: z.string().uuid() }),
        request.params
      );
      const input = parseInput(revokeCaseSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const updated = await client.query<{ id: string }>(
          `UPDATE case_entitlements
           SET revoked_at = now(), revoke_reason = $3
           WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NULL
           RETURNING id`,
          [params.id, params.caseProductId, input.reason]
        );
        if (!updated.rows[0]) throw new AppError(404, "entitlement_not_found", "Active entitlement not found.");
        return {
          statusCode: 200,
          body: { entitlementId: updated.rows[0].id, revoked: true },
          resourceId: updated.rows[0].id,
          audit: {
            action: "user.case_revoke",
            resourceType: "case_entitlement",
            resourceId: updated.rows[0].id,
            after: { revokedAt: new Date().toISOString() },
            metadata: { reason: input.reason }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/admin/users/:id/delete",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(reasonSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const beforeResult = await client.query<{ status: string; phone: string }>(
          "SELECT status, phone FROM users WHERE id = $1",
          [params.id]
        );
        const before = beforeResult.rows[0];
        if (!before) throw new AppError(404, "user_not_found", "User not found.");

        const deletion = await deleteSomaAccount(client, {
          userId: params.id,
          actorType: "admin",
          actorId: request.adminAuth!.adminId,
          reason: input.reason,
          phoneHash: before.phone ? hashPhone(config.otpPepper, before.phone) : null
        });
        return {
          statusCode: 200,
          body: { deletion },
          resourceId: deletion.deletionId,
          audit: {
            action: deletion.alreadyDeleted ? "user.delete_replay" : "user.delete",
            resourceType: "user",
            resourceId: params.id,
            before: { status: before.status },
            after: { status: "deleted" },
            metadata: {
              reason: input.reason,
              deletionId: deletion.deletionId,
              forfeitedPoints: deletion.forfeitedPoints,
              cancelledOrders: deletion.cancelledOrders
            }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
