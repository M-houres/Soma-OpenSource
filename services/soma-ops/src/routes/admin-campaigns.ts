import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import type { DatabaseClient } from "../db/transaction.js";
import { executeAdminMutation } from "./admin-common.js";
import { AppError, parseInput } from "../lib/errors.js";
import { serializedCampaign } from "../lib/serialize.js";
import { campaignRulesSchema } from "../services/campaign-service.js";

function rewardAfterMultiplier(points: number, multiplierBps: number | undefined): bigint {
  return (BigInt(points) * BigInt(multiplierBps ?? 10_000) + 9_999n) / 10_000n;
}

function pointsRewardBudgetCeiling(
  points: number,
  rules: { rewardMultiplierBps?: number; rewardTiers?: Array<{ points: number }> } | undefined
): bigint {
  if (rules?.rewardTiers && rules.rewardTiers.length > 0) {
    return BigInt(Math.max(...rules.rewardTiers.map((tier) => tier.points)));
  }
  return rewardAfterMultiplier(points, rules?.rewardMultiplierBps);
}

interface CampaignCaseReward {
  id: string;
  title: string;
  priceCents: string;
}

interface CampaignAdminRow {
  [key: string]: unknown;
  id: string;
  code: string;
  name: string;
  description: string;
  status: "draft" | "active" | "paused" | "ended";
  category: "general" | "likes" | "share" | "free_model" | "invite";
  participation_mode: "instant" | "manual_review";
  evidence_required: boolean;
  auto_review_mode: "off" | "shadow" | "enforce";
  auto_approve_max_points: string;
  task_instructions: string;
  max_submissions_per_user: number;
  starts_at: Date;
  ends_at: Date;
  rules: unknown;
  reward_points: string;
  reward_case_product_id: string | null;
  reward_case_budget_points: string;
  per_user_limit: number;
  priority: number;
  max_total_claims: number | null;
  stackable_with_invites: boolean;
  total_budget_points: string | null;
  claimed_points: string;
  claimed_budget_points: string;
  claimed_count: number;
  created_at: Date;
  updated_at: Date;
  metadata: unknown;
  reward_case_title: string | null;
}

async function loadCampaignCaseReward(
  client: DatabaseClient,
  caseProductId: string
): Promise<CampaignCaseReward> {
  const product = await client.query<CampaignCaseReward>(
    `SELECT id, title, price_cents::text AS "priceCents"
     FROM case_products WHERE id = $1`,
    [caseProductId]
  );
  const row = product.rows[0];
  if (!row) throw new AppError(404, "case_not_found", "Reward case product not found.");
  return row;
}

async function loadPointsPerYuan(client: DatabaseClient): Promise<bigint> {
  const result = await client.query<{ points_per_yuan: string | null }>(
    `SELECT value ->> 'pointsPerYuan' AS points_per_yuan
     FROM system_settings WHERE key = 'commerce'`
  );
  const value = result.rows[0]?.points_per_yuan;
  if (!value) {
    throw new AppError(500, "commerce_settings_missing", "Commerce points configuration is missing.");
  }
  return BigInt(value);
}

async function caseRewardBudgetPoints(
  client: DatabaseClient,
  rewardCase: CampaignCaseReward | undefined
): Promise<bigint> {
  if (!rewardCase) return 0n;
  const pointsPerYuan = await loadPointsPerYuan(client);
  return (BigInt(rewardCase.priceCents) * pointsPerYuan + 99n) / 100n;
}

async function selectCampaign(client: DatabaseClient, id: string): Promise<CampaignAdminRow> {
  const result = await client.query<CampaignAdminRow>(
    `SELECT c.*, p.title AS reward_case_title
     FROM campaigns c
     LEFT JOIN case_products p ON p.id = c.reward_case_product_id
     WHERE c.id = $1`,
    [id]
  );
  const row = result.rows[0];
  if (!row) throw new AppError(404, "campaign_not_found", "Campaign not found.");
  return row;
}

const campaignBaseSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(64).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(5000).default(""),
  status: z.enum(["draft", "active", "paused", "ended"]).default("draft"),
  category: z.enum(["general", "likes", "share", "free_model", "invite"]).default("general"),
  participationMode: z.enum(["instant", "manual_review"]).default("instant"),
  evidenceRequired: z.boolean().default(false),
  autoReviewMode: z.enum(["off", "shadow", "enforce"]).default("off"),
  autoApproveMaxPoints: z.number().int().min(0).max(1_000_000_000_000).default(5000),
  taskInstructions: z.string().max(5000).default(""),
  maxSubmissionsPerUser: z.number().int().positive().max(20).default(3),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date(),
  rules: campaignRulesSchema.optional(),
  rewardPoints: z.number().int().min(0).max(1_000_000_000_000).default(0),
  rewardCaseProductId: z.string().uuid().nullable().optional(),
  perUserLimit: z.number().int().positive().max(1000).default(1),
  priority: z.number().int().min(-100_000).max(100_000).default(0),
  maxTotalClaims: z.number().int().positive().max(1_000_000).nullable().optional(),
  stackableWithInvites: z.boolean().default(true),
  totalBudgetPoints: z.number().int().min(0).max(1_000_000_000_000).nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).default({})
});
const campaignSchema = campaignBaseSchema
  .refine((value) => value.rewardPoints > 0 || Boolean(value.rewardCaseProductId), {
    message: "rewardPoints or rewardCaseProductId is required"
  })
  .refine((value) => !value.startsAt || value.endsAt > value.startsAt, {
    message: "endsAt must be later than startsAt"
  })
  ;
const updateCampaignSchema = z
  .object({
    code: z.string().trim().toUpperCase().min(2).max(64).regex(/^[A-Z0-9_-]+$/).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(5000).optional(),
    status: z.enum(["draft", "active", "paused", "ended"]).optional(),
    category: z.enum(["general", "likes", "share", "free_model", "invite"]).optional(),
    participationMode: z.enum(["instant", "manual_review"]).optional(),
    evidenceRequired: z.boolean().optional(),
    autoReviewMode: z.enum(["off", "shadow", "enforce"]).optional(),
    autoApproveMaxPoints: z.number().int().min(0).max(1_000_000_000_000).optional(),
    taskInstructions: z.string().max(5000).optional(),
    maxSubmissionsPerUser: z.number().int().positive().max(20).optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    rules: campaignRulesSchema.optional(),
    rewardPoints: z.number().int().min(0).max(1_000_000_000_000).optional(),
    rewardCaseProductId: z.string().uuid().nullable().optional(),
    perUserLimit: z.number().int().positive().max(1000).optional(),
    priority: z.number().int().min(-100_000).max(100_000).optional(),
    maxTotalClaims: z.number().int().positive().max(1_000_000).nullable().optional(),
    stackableWithInvites: z.boolean().optional(),
    totalBudgetPoints: z.number().int().min(0).max(1_000_000_000_000).nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

function assertAutoReviewConfiguration(
  participationMode: "instant" | "manual_review",
  evidenceRequired: boolean,
  autoReviewMode: "off" | "shadow" | "enforce"
): void {
  if (autoReviewMode === "off") return;
  if (participationMode !== "manual_review") {
    throw new AppError(
      400,
      "campaign_auto_review_requires_manual_review",
      "Automatic review requires manual-review participation."
    );
  }
  if (!evidenceRequired) {
    throw new AppError(
      400,
      "campaign_auto_review_requires_evidence",
      "Automatic review requires evidence submission."
    );
  }
}

export async function registerAdminCampaignRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/campaigns", { preHandler: adminAuth }, async () => {
    const result = await pool.query(
      `SELECT c.*, p.title AS reward_case_title
       FROM campaigns c
       LEFT JOIN case_products p ON p.id = c.reward_case_product_id
       ORDER BY c.starts_at DESC`
    );
    return {
      items: result.rows.map((row) => serializedCampaign(row, { includeOperations: true }))
    };
  });

  app.post("/v1/admin/campaigns", { preHandler: adminAuth }, async (request, reply) => {
    const input = parseInput(campaignSchema, request.body);
    const response = await executeAdminMutation(request, pool, async (client) => {
      const rewardCase = input.rewardCaseProductId
        ? await loadCampaignCaseReward(client, input.rewardCaseProductId)
        : undefined;
      const caseBudgetPoints = await caseRewardBudgetPoints(client, rewardCase);
      const firstClaimBudgetPoints =
        pointsRewardBudgetCeiling(input.rewardPoints, input.rules) + caseBudgetPoints;
      if (
        input.totalBudgetPoints !== undefined &&
        input.totalBudgetPoints !== null &&
        BigInt(input.totalBudgetPoints) < firstClaimBudgetPoints
      ) {
        throw new AppError(
          400,
          "campaign_budget_too_low",
          "Budget must cover the points reward and the case entitlement budget."
        );
      }
      assertAutoReviewConfiguration(
        input.participationMode,
        input.participationMode === "manual_review" ? true : input.evidenceRequired,
        input.autoReviewMode
      );
      const result = await client.query(
        `INSERT INTO campaigns (
           code, name, description, status, starts_at, ends_at, rules, reward_points,
           reward_case_product_id, per_user_limit, priority, max_total_claims,
           stackable_with_invites, total_budget_points, reward_case_budget_points,
           created_by, metadata, participation_mode, evidence_required,
           task_instructions, max_submissions_per_user, category,
           auto_review_mode, auto_approve_max_points
         ) VALUES (
           $1, $2, $3, $4, COALESCE($5, now()), $6, $7::jsonb, $8, $9, $10,
           $11, $12, $13, $14, $15, $16, $17::jsonb, $18, $19, $20, $21, $22,
           $23, $24
         )
         RETURNING id`,
        [
          input.code,
          input.name,
          input.description,
          input.status,
          input.startsAt ?? null,
          input.endsAt,
          JSON.stringify(input.rules ?? {}),
          input.rewardPoints,
          input.rewardCaseProductId ?? null,
          input.perUserLimit,
          input.priority,
          input.maxTotalClaims ?? null,
          input.stackableWithInvites,
          input.totalBudgetPoints ?? null,
          caseBudgetPoints.toString(),
          request.adminAuth!.adminId,
          JSON.stringify(input.metadata),
          input.participationMode,
          input.participationMode === "manual_review" ? true : input.evidenceRequired,
          input.taskInstructions,
          input.maxSubmissionsPerUser,
          input.category,
          input.autoReviewMode,
          input.autoApproveMaxPoints
        ]
      );
      const row = await selectCampaign(client, String(result.rows[0]?.id));
      return {
        statusCode: 201,
        body: { campaign: serializedCampaign(row, { includeOperations: true }) },
        resourceId: row.id,
        audit: {
          action: "campaign.create",
          resourceType: "campaign",
          resourceId: row.id,
          after: serializedCampaign(row, { includeOperations: true })
        }
      };
    });
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
  });

  app.patch<{ Params: { id: string } }>(
    "/v1/admin/campaigns/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(updateCampaignSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        await client.query("SELECT id FROM campaigns WHERE id = $1 FOR UPDATE", [params.id]);
        const before = await selectCampaign(client, params.id);

        const nextStarts = input.startsAt ?? before.starts_at;
        const nextEnds = input.endsAt ?? before.ends_at;
        if (nextEnds <= nextStarts) {
          throw new AppError(400, "invalid_campaign_window", "endsAt must be later than startsAt.");
        }
        const nextRewardPoints = input.rewardPoints ?? Number(before.reward_points);
        const nextCaseProduct =
          input.rewardCaseProductId === undefined ? before.reward_case_product_id : input.rewardCaseProductId;
        if (nextRewardPoints <= 0 && !nextCaseProduct) {
          throw new AppError(400, "invalid_campaign_reward", "Campaign requires points or a case reward.");
        }
        const nextRewardCase = nextCaseProduct
          ? await loadCampaignCaseReward(client, String(nextCaseProduct))
          : undefined;
        const nextCaseBudgetPoints = await caseRewardBudgetPoints(client, nextRewardCase);
        const nextBudget =
          input.totalBudgetPoints === undefined ? before.total_budget_points : input.totalBudgetPoints;
        const nextRules = campaignRulesSchema.parse(input.rules ?? before.rules ?? {});
        const nextRewardBudgetPoints = pointsRewardBudgetCeiling(nextRewardPoints, nextRules);
        const claimedBudgetPoints = BigInt(String(before.claimed_budget_points ?? 0));
        if (nextBudget !== null && claimedBudgetPoints > BigInt(nextBudget)) {
          throw new AppError(
            400,
            "campaign_budget_below_claimed",
            "Budget cannot be lower than the already claimed points and case rewards."
          );
        }
        if (
          nextBudget !== null &&
          claimedBudgetPoints + nextRewardBudgetPoints + nextCaseBudgetPoints > BigInt(nextBudget)
        ) {
          throw new AppError(
            400,
            "campaign_budget_too_low",
            "Budget must cover at least one more points reward and case entitlement."
          );
        }
        const nextParticipationMode = input.participationMode ?? before.participation_mode;
        const nextEvidenceRequired =
          nextParticipationMode === "manual_review"
            ? true
            : (input.evidenceRequired ?? before.evidence_required);
        const nextAutoReviewMode = input.autoReviewMode ?? before.auto_review_mode;
        assertAutoReviewConfiguration(
          nextParticipationMode,
          nextEvidenceRequired,
          nextAutoReviewMode
        );

        const result = await client.query(
          `UPDATE campaigns SET
             code = $2, name = $3, description = $4, status = $5, starts_at = $6,
             ends_at = $7, rules = $8::jsonb, reward_points = $9,
             reward_case_product_id = $10, reward_case_budget_points = $11,
             per_user_limit = $12, total_budget_points = $13,
             priority = $14, max_total_claims = $15, stackable_with_invites = $16,
             metadata = $17::jsonb, participation_mode = $18, evidence_required = $19,
             task_instructions = $20, max_submissions_per_user = $21, category = $22,
             auto_review_mode = $23, auto_approve_max_points = $24
           WHERE id = $1 RETURNING id`,
          [
            params.id,
            input.code ?? before.code,
            input.name ?? before.name,
            input.description ?? before.description,
            input.status ?? before.status,
            nextStarts,
            nextEnds,
            JSON.stringify(input.rules ?? before.rules),
            nextRewardPoints,
            nextCaseProduct,
            nextCaseBudgetPoints.toString(),
            input.perUserLimit ?? before.per_user_limit,
            nextBudget,
            input.priority ?? before.priority,
            input.maxTotalClaims === undefined ? before.max_total_claims : input.maxTotalClaims,
            input.stackableWithInvites ?? before.stackable_with_invites,
            JSON.stringify(input.metadata ?? before.metadata),
            nextParticipationMode,
            nextEvidenceRequired,
            input.taskInstructions ?? before.task_instructions,
            input.maxSubmissionsPerUser ?? before.max_submissions_per_user,
            input.category ?? before.category,
            nextAutoReviewMode,
            input.autoApproveMaxPoints ?? Number(before.auto_approve_max_points)
          ]
        );
        const row = await selectCampaign(client, String(result.rows[0]?.id));
        return {
          statusCode: 200,
          body: { campaign: serializedCampaign(row, { includeOperations: true }) },
          resourceId: params.id,
          audit: {
            action: "campaign.update",
            resourceType: "campaign",
            resourceId: params.id,
            before: serializedCampaign(before, { includeOperations: true }),
            after: serializedCampaign(row, { includeOperations: true })
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/v1/admin/campaigns/:id",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await client.query(
          `UPDATE campaigns SET status = 'ended' WHERE id = $1 RETURNING *`,
          [params.id]
        );
        const row = result.rows[0];
        if (!row) throw new AppError(404, "campaign_not_found", "Campaign not found.");
        return {
          statusCode: 200,
          body: { campaign: serializedCampaign(row, { includeOperations: true }), deleted: true },
          resourceId: params.id,
          audit: {
            action: "campaign.delete",
            resourceType: "campaign",
            resourceId: params.id,
            after: { status: "ended" }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
