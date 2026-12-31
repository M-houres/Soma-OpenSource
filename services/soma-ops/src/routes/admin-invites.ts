import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { executeAdminMutation } from "./admin-common.js";
import { AppError, parseInput } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";

const inviteBaseSchema = z.object({
  code: z.string().trim().toUpperCase().min(4).max(32).regex(/^[A-Z0-9_-]+$/),
  inviterUserId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().default(true),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().nullable().optional(),
  maxRedemptions: z.number().int().positive().max(1_000_000).nullable().optional(),
  newUserOnly: z.boolean().default(false),
  minAccountAgeDays: z.number().int().min(0).max(3650).default(0),
  maxRedemptionsPerInviter: z.number().int().positive().max(1_000_000).nullable().optional(),
  stackableWithCampaigns: z.boolean().default(true),
  inviteeRewardPoints: z.number().int().min(0).max(1_000_000_000_000),
  inviterRewardPoints: z.number().int().min(0).max(1_000_000_000_000),
  metadata: z.record(z.string(), z.unknown()).default({})
});
const inviteSchema = inviteBaseSchema
  .refine((value) => value.inviteeRewardPoints + value.inviterRewardPoints > 0, {
    message: "At least one reward must be positive"
  })
  .refine((value) => !value.startsAt || !value.endsAt || value.endsAt > value.startsAt, {
    message: "endsAt must be later than startsAt"
  });
const updateInviteSchema = z
  .object({
    code: z.string().trim().toUpperCase().min(4).max(32).regex(/^[A-Z0-9_-]+$/).optional(),
    inviterUserId: z.string().uuid().nullable().optional(),
    isActive: z.boolean().optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    maxRedemptions: z.number().int().positive().max(1_000_000).nullable().optional(),
    newUserOnly: z.boolean().optional(),
    minAccountAgeDays: z.number().int().min(0).max(3650).optional(),
    maxRedemptionsPerInviter: z.number().int().positive().max(1_000_000).nullable().optional(),
    stackableWithCampaigns: z.boolean().optional(),
    inviteeRewardPoints: z.number().int().min(0).max(1_000_000_000_000).optional(),
    inviterRewardPoints: z.number().int().min(0).max(1_000_000_000_000).optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

function serializedInvite(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    code: row.code,
    inviterUserId: row.inviter_user_id,
    isActive: row.is_active,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    maxRedemptions: row.max_redemptions,
    newUserOnly: row.new_user_only,
    minAccountAgeDays: row.min_account_age_days,
    maxRedemptionsPerInviter: row.max_redemptions_per_inviter,
    stackableWithCampaigns: row.stackable_with_campaigns,
    redeemedCount: row.redeemed_count,
    inviteeRewardPoints: toSafeNumber(row.invitee_reward_points as string, "inviteeRewardPoints"),
    inviterRewardPoints: toSafeNumber(row.inviter_reward_points as string, "inviterRewardPoints"),
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function registerAdminInviteRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/invite-codes", { preHandler: adminAuth }, async () => {
    const result = await pool.query(`SELECT * FROM invite_codes ORDER BY created_at DESC`);
    return { items: result.rows.map(serializedInvite) };
  });

  app.post("/v1/admin/invite-codes", { preHandler: adminAuth }, async (request, reply) => {
    const input = parseInput(inviteSchema, request.body);
    const response = await executeAdminMutation(request, pool, async (client) => {
      if (input.inviterUserId) {
        const inviter = await client.query("SELECT id FROM users WHERE id = $1", [input.inviterUserId]);
        if (!inviter.rows[0]) throw new AppError(404, "inviter_not_found", "Inviter user not found.");
      }
      const result = await client.query(
        `INSERT INTO invite_codes (
           code, inviter_user_id, is_active, starts_at, ends_at, max_redemptions,
           new_user_only, min_account_age_days, max_redemptions_per_inviter,
           stackable_with_campaigns, invitee_reward_points, inviter_reward_points,
           metadata, created_by
         ) VALUES ($1, $2, $3, COALESCE($4, now()), $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14)
         RETURNING *`,
        [
          input.code,
          input.inviterUserId ?? null,
          input.isActive,
          input.startsAt ?? null,
          input.endsAt ?? null,
          input.maxRedemptions ?? null,
          input.newUserOnly,
          input.minAccountAgeDays,
          input.maxRedemptionsPerInviter ?? null,
          input.stackableWithCampaigns,
          input.inviteeRewardPoints,
          input.inviterRewardPoints,
          JSON.stringify(input.metadata),
          request.adminAuth!.adminId
        ]
      );
      const row = result.rows[0];
      return {
        statusCode: 201,
        body: { invite: serializedInvite(row) },
        resourceId: row.id,
        audit: {
          action: "invite_code.create",
          resourceType: "invite_code",
          resourceId: row.id,
          after: serializedInvite(row)
        }
      };
    });
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
  });

  app.patch<{ Params: { id: string } }>(
    "/v1/admin/invite-codes/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(updateInviteSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const current = await client.query(`SELECT * FROM invite_codes WHERE id = $1 FOR UPDATE`, [params.id]);
        const before = current.rows[0];
        if (!before) throw new AppError(404, "invite_not_found", "Invite code not found.");
        const nextInviter = input.inviterUserId === undefined ? before.inviter_user_id : input.inviterUserId;
        if (nextInviter) {
          const inviter = await client.query("SELECT id FROM users WHERE id = $1", [nextInviter]);
          if (!inviter.rows[0]) throw new AppError(404, "inviter_not_found", "Inviter user not found.");
        }
        const nextStarts = input.startsAt ?? before.starts_at;
        const nextEnds = input.endsAt === undefined ? before.ends_at : input.endsAt;
        if (nextEnds && nextEnds <= nextStarts) {
          throw new AppError(400, "invalid_invite_window", "endsAt must be later than startsAt.");
        }
        const nextInvitee = input.inviteeRewardPoints ?? Number(before.invitee_reward_points);
        const nextInviterReward = input.inviterRewardPoints ?? Number(before.inviter_reward_points);
        if (nextInvitee + nextInviterReward <= 0) {
          throw new AppError(400, "invalid_invite_reward", "At least one reward must be positive.");
        }
        const result = await client.query(
          `UPDATE invite_codes SET
             code = $2, inviter_user_id = $3, is_active = $4, starts_at = $5, ends_at = $6,
             max_redemptions = $7, new_user_only = $8, min_account_age_days = $9,
             max_redemptions_per_inviter = $10, stackable_with_campaigns = $11,
             invitee_reward_points = $12, inviter_reward_points = $13, metadata = $14::jsonb
           WHERE id = $1 RETURNING *`,
          [
            params.id,
            input.code ?? before.code,
            nextInviter,
            input.isActive ?? before.is_active,
            nextStarts,
            nextEnds,
            input.maxRedemptions === undefined ? before.max_redemptions : input.maxRedemptions,
            input.newUserOnly ?? before.new_user_only,
            input.minAccountAgeDays ?? before.min_account_age_days,
            input.maxRedemptionsPerInviter === undefined
              ? before.max_redemptions_per_inviter
              : input.maxRedemptionsPerInviter,
            input.stackableWithCampaigns ?? before.stackable_with_campaigns,
            nextInvitee,
            nextInviterReward,
            JSON.stringify(input.metadata ?? before.metadata)
          ]
        );
        return {
          statusCode: 200,
          body: { invite: serializedInvite(result.rows[0]) },
          resourceId: params.id,
          audit: {
            action: "invite_code.update",
            resourceType: "invite_code",
            resourceId: params.id,
            before: serializedInvite(before),
            after: serializedInvite(result.rows[0])
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/v1/admin/invite-codes/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await client.query(
          `UPDATE invite_codes SET is_active = false WHERE id = $1 RETURNING *`,
          [params.id]
        );
        const row = result.rows[0];
        if (!row) throw new AppError(404, "invite_not_found", "Invite code not found.");
        return {
          statusCode: 200,
          body: { invite: serializedInvite(row), deleted: true },
          resourceId: params.id,
          audit: {
            action: "invite_code.delete",
            resourceType: "invite_code",
            resourceId: params.id,
            after: { isActive: false }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
