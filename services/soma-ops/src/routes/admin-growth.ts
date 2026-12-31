import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { AppError, parseInput } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";
import { executeAdminMutation } from "./admin-common.js";
import {
  approveCampaignSubmission,
  rejectCampaignSubmission,
  revokeCampaignSubmissionReward,
  serializeSubmission
} from "../services/growth-service.js";

const growthQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    bucket: z.enum(["day", "week", "month"]).default("day")
  })
  .refine((value) => !value.from || !value.to || value.to > value.from, {
    message: "to must be later than from",
    path: ["to"]
  });

const submissionsQuerySchema = z.object({
  status: z.enum(["pending", "approved", "rejected", "revoked"]).optional(),
  campaignId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0)
});

const submissionParamsSchema = z.object({ id: z.string().uuid() });
const reviewNoteSchema = z.object({
  note: z.string().trim().min(2).max(1000).optional(),
  acknowledgeRisk: z.boolean().optional(),
  likeCount: z.number().int().nonnegative().max(1_000_000_000).optional()
}).strict();
const rejectSchema = z.object({
  reason: z.string().trim().min(3).max(1000)
}).strict();
const revokeSchema = z.object({
  reason: z.string().trim().min(3).max(1000)
}).strict();

interface BucketRow {
  bucket: Date;
  claims: string;
  points: string;
}

function mergeSeries(
  campaignRows: BucketRow[],
  inviteRows: BucketRow[]
): Array<Record<string, unknown>> {
  const values = new Map<string, { campaignClaims: number; campaignPoints: number; inviteRedemptions: number; invitePoints: number }>();
  for (const row of campaignRows) {
    const key = row.bucket.toISOString();
    const value = values.get(key) ?? { campaignClaims: 0, campaignPoints: 0, inviteRedemptions: 0, invitePoints: 0 };
    value.campaignClaims += Number(row.claims);
    value.campaignPoints += Number(row.points);
    values.set(key, value);
  }
  for (const row of inviteRows) {
    const key = row.bucket.toISOString();
    const value = values.get(key) ?? { campaignClaims: 0, campaignPoints: 0, inviteRedemptions: 0, invitePoints: 0 };
    value.inviteRedemptions += Number(row.claims);
    value.invitePoints += Number(row.points);
    values.set(key, value);
  }
  return [...values.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([bucket, value]) => ({ bucket, ...value }));
}

export async function registerAdminGrowthRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/growth-stats", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(growthQuerySchema, request.query);
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 30 * 86_400_000);

    const [
      campaignSummary,
      inviteSummary,
      campaignSeries,
      inviteSeries,
      campaignRows,
      inviteRows,
      submissionSummary,
      inviteVisitSummary
    ] =
      await Promise.all([
        pool.query<{ claims: string; points: string; campaigns: string }>(
          `SELECT count(*)::text AS claims,
                  COALESCE(sum(points_granted), 0)::text AS points,
                  count(DISTINCT campaign_id)::text AS campaigns
           FROM campaign_rewards
           WHERE created_at >= $1 AND created_at < $2 AND revoked_at IS NULL`,
          [from, to]
        ),
        pool.query<{ redemptions: string; points: string; invitee_points: string; inviter_points: string; codes: string }>(
          `SELECT count(*)::text AS redemptions,
                  COALESCE(sum(invitee_reward_points + inviter_reward_points), 0)::text AS points,
                  COALESCE(sum(invitee_reward_points), 0)::text AS invitee_points,
                  COALESCE(sum(inviter_reward_points), 0)::text AS inviter_points,
                  count(DISTINCT invite_code_id)::text AS codes
           FROM invite_redemptions
           WHERE created_at >= $1 AND created_at < $2`,
          [from, to]
        ),
        pool.query<BucketRow>(
          `SELECT date_trunc($3, created_at) AS bucket,
                  count(*)::text AS claims,
                  COALESCE(sum(points_granted), 0)::text AS points
           FROM campaign_rewards
           WHERE created_at >= $1 AND created_at < $2 AND revoked_at IS NULL
           GROUP BY 1 ORDER BY 1`,
          [from, to, query.bucket]
        ),
        pool.query<BucketRow>(
          `SELECT date_trunc($3, created_at) AS bucket,
                  count(*)::text AS claims,
                  COALESCE(sum(invitee_reward_points + inviter_reward_points), 0)::text AS points
           FROM invite_redemptions
           WHERE created_at >= $1 AND created_at < $2
           GROUP BY 1 ORDER BY 1`,
          [from, to, query.bucket]
        ),
        pool.query<{ id: string; code: string; name: string; claims: string; points: string }>(
          `SELECT c.id, c.code, c.name,
                  count(cr.id)::text AS claims,
                  COALESCE(sum(cr.points_granted), 0)::text AS points
           FROM campaigns c
           LEFT JOIN campaign_rewards cr
             ON cr.campaign_id = c.id AND cr.created_at >= $1 AND cr.created_at < $2
                AND cr.revoked_at IS NULL
           GROUP BY c.id, c.code, c.name
           ORDER BY points DESC, claims DESC, c.code ASC`,
          [from, to]
        ),
        pool.query<{ id: string; code: string; inviter_user_id: string | null; redemptions: string; points: string }>(
          `SELECT i.id, i.code, i.inviter_user_id,
                  count(r.id)::text AS redemptions,
                  COALESCE(sum(CASE WHEN r.id IS NULL THEN 0
                                    ELSE r.invitee_reward_points + r.inviter_reward_points END), 0)::text AS points
           FROM invite_codes i
           LEFT JOIN invite_redemptions r
             ON r.invite_code_id = i.id AND r.created_at >= $1 AND r.created_at < $2
           GROUP BY i.id, i.code, i.inviter_user_id
           ORDER BY points DESC, redemptions DESC, i.code ASC`,
          [from, to]
        ),
        pool.query<{
          pending: string;
          approved: string;
          rejected: string;
          revoked: string;
        }>(
          `SELECT count(*) FILTER (WHERE status = 'pending')::text AS pending,
                  count(*) FILTER (WHERE status = 'approved')::text AS approved,
                  count(*) FILTER (WHERE status = 'rejected')::text AS rejected,
                  count(*) FILTER (WHERE status = 'revoked')::text AS revoked
           FROM campaign_submissions
           WHERE created_at >= $1 AND created_at < $2`,
          [from, to]
        ),
        pool.query<{ visits: string }>(
          `SELECT count(*)::text AS visits FROM invite_visits
           WHERE created_at >= $1 AND created_at < $2`,
          [from, to]
        )
      ]);

    const campaign = campaignSummary.rows[0];
    const invite = inviteSummary.rows[0];
    const submissions = submissionSummary.rows[0];
    return {
      from,
      to,
      bucket: query.bucket,
      summary: {
        campaignClaims: Number(campaign?.claims ?? "0"),
        campaignPoints: toSafeNumber(campaign?.points ?? "0", "campaignPoints"),
        campaignsWithClaims: Number(campaign?.campaigns ?? "0"),
        inviteRedemptions: Number(invite?.redemptions ?? "0"),
        invitePoints: toSafeNumber(invite?.points ?? "0", "invitePoints"),
        inviteePoints: toSafeNumber(invite?.invitee_points ?? "0", "inviteePoints"),
        inviterPoints: toSafeNumber(invite?.inviter_points ?? "0", "inviterPoints"),
        inviteCodesWithRedemptions: Number(invite?.codes ?? "0"),
        pendingSubmissions: Number(submissions?.pending ?? "0"),
        approvedSubmissions: Number(submissions?.approved ?? "0"),
        rejectedSubmissions: Number(submissions?.rejected ?? "0"),
        revokedSubmissions: Number(submissions?.revoked ?? "0"),
        inviteVisits: Number(inviteVisitSummary.rows[0]?.visits ?? "0")
      },
      series: mergeSeries(campaignSeries.rows, inviteSeries.rows),
      campaigns: campaignRows.rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        claims: Number(row.claims),
        points: toSafeNumber(row.points, "campaignPoints")
      })),
      invites: inviteRows.rows.map((row) => ({
        id: row.id,
        code: row.code,
        inviterUserId: row.inviter_user_id,
        redemptions: Number(row.redemptions),
        points: toSafeNumber(row.points, "invitePoints")
      }))
    };
  });

  app.get("/v1/admin/growth/submissions", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(submissionsQuerySchema, request.query);
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(
        `SELECT count(*)::text AS count
         FROM campaign_submissions submission
         WHERE ($1::text IS NULL OR submission.status = $1)
           AND ($2::uuid IS NULL OR submission.campaign_id = $2)`,
        [query.status ?? null, query.campaignId ?? null]
      ),
      pool.query(
        `SELECT submission.*, campaign.code AS campaign_code, campaign.name AS campaign_name,
                campaign.reward_points, campaign.reward_case_product_id,
                campaign.category, campaign.rules AS campaign_rules,
                asset.sha256 AS screenshot_sha256, reward.id AS reward_id,
                reward.points_granted AS reward_points_granted, user_row.phone,
                user_row.display_name
         FROM campaign_submissions submission
         JOIN campaigns campaign ON campaign.id = submission.campaign_id
         JOIN users user_row ON user_row.id = submission.user_id
         LEFT JOIN campaign_submission_assets asset ON asset.submission_id = submission.id
         LEFT JOIN campaign_rewards reward ON reward.submission_id = submission.id
         WHERE ($1::text IS NULL OR submission.status = $1)
           AND ($2::uuid IS NULL OR submission.campaign_id = $2)
         ORDER BY
           CASE submission.status WHEN 'pending' THEN 0 ELSE 1 END,
           submission.created_at ASC
         LIMIT $3 OFFSET $4`,
        [query.status ?? null, query.campaignId ?? null, query.limit, query.offset]
      )
    ]);
    return {
      items: rows.rows.map((row) => ({
        ...serializeSubmission(row as never, { includeAutoReview: true }),
        userPhone: row.phone,
        userDisplayName: row.display_name,
        campaignCategory: row.category,
        rewardTiers:
          row.campaign_rules &&
          typeof row.campaign_rules === "object" &&
          Array.isArray((row.campaign_rules as { rewardTiers?: unknown }).rewardTiers)
            ? (row.campaign_rules as { rewardTiers: unknown[] }).rewardTiers
            : [],
        pointsGranted: row.reward_points_granted
          ? toSafeNumber(row.reward_points_granted, "pointsGranted")
          : 0
      })),
      total: Number(countResult.rows[0]?.count ?? "0"),
      limit: query.limit,
      offset: query.offset
    };
  });

  app.get<{ Params: { id: string } }>(
    "/v1/admin/growth/submissions/:id/screenshot",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(submissionParamsSchema, request.params);
      const result = await pool.query<{ mime_type: string; content: Buffer }>(
        `SELECT asset.mime_type, asset.content
         FROM campaign_submission_assets asset
         WHERE asset.submission_id = $1`,
        [params.id]
      );
      const asset = result.rows[0];
      if (!asset) throw new AppError(404, "screenshot_not_found", "Screenshot not found.");
      return reply
        .type(asset.mime_type)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .send(asset.content);
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/admin/growth/submissions/:id/approve",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(submissionParamsSchema, request.params);
      const input = parseInput(reviewNoteSchema, request.body ?? {});
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await approveCampaignSubmission(client, {
          submissionId: params.id,
          adminId: request.adminAuth!.adminId,
          note: input.note ?? null,
          acknowledgeRisk: input.acknowledgeRisk === true,
          likeCount: input.likeCount ?? null
        });
        return {
          statusCode: 200,
          body: result,
          resourceId: params.id,
          audit: {
            action: "campaign_submission.approve",
            resourceType: "campaign_submission",
            resourceId: params.id,
            before: { status: "pending" },
            after: {
              status: "approved",
              rewardId: result.rewardId,
              pointsGranted: result.pointsGranted,
              likeCount: input.likeCount ?? null,
              tierMinLikes: result.submission.tierMinLikes
            },
            metadata: {
              note: input.note ?? null,
              acknowledgeRisk: input.acknowledgeRisk === true,
              likeCount: input.likeCount ?? null
            }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/admin/growth/submissions/:id/reject",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(submissionParamsSchema, request.params);
      const input = parseInput(rejectSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const submission = await rejectCampaignSubmission(client, {
          submissionId: params.id,
          adminId: request.adminAuth!.adminId,
          reason: input.reason
        });
        return {
          statusCode: 200,
          body: { submission },
          resourceId: params.id,
          audit: {
            action: "campaign_submission.reject",
            resourceType: "campaign_submission",
            resourceId: params.id,
            before: { status: "pending" },
            after: { status: "rejected" },
            metadata: { reason: input.reason }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/admin/growth/submissions/:id/revoke",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(submissionParamsSchema, request.params);
      const input = parseInput(revokeSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await revokeCampaignSubmissionReward(client, {
          submissionId: params.id,
          adminId: request.adminAuth!.adminId,
          reason: input.reason
        });
        return {
          statusCode: 200,
          body: result,
          resourceId: params.id,
          audit: {
            action: "campaign_submission.revoke",
            resourceType: "campaign_submission",
            resourceId: params.id,
            before: { status: "approved" },
            after: {
              status: "revoked",
              recoveredPoints: result.recoveredPoints,
              entitlementRevoked: result.entitlementRevoked
            },
            metadata: { reason: input.reason, rewardId: result.submission.rewardId }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
