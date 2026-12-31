import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DatabaseClient } from "../db/transaction.js";
import { applyLedgerEntry, ensureCreditAccount } from "../db/ledger.js";
import { getFeatureFlags } from "../db/settings.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";
import { grantCaseEntitlement } from "./entitlement-service.js";

export const campaignRewardTierSchema = z
  .object({
    minLikes: z.number().int().nonnegative().max(1_000_000_000),
    points: z.number().int().positive().max(1_000_000_000_000)
  })
  .strict();

export type CampaignRewardTier = z.infer<typeof campaignRewardTierSchema>;

export const campaignRulesSchema = z
  .object({
    newUserOnly: z.boolean().optional(),
    minAccountAgeDays: z.number().int().nonnegative().optional(),
    maxAccountAgeDays: z.number().int().nonnegative().optional(),
    rewardMultiplierBps: z.number().int().min(10_000).max(100_000).default(10_000),
    eligiblePackageIds: z.array(z.string().uuid()).default([]),
    eligibleCaseProductIds: z.array(z.string().uuid()).default([]),
    requirePaidOrder: z.boolean().default(false),
    minSpendCents: z.number().int().nonnegative().default(0),
    orderWindowDays: z.number().int().positive().max(3650).optional(),
    rewardTiers: z.array(campaignRewardTierSchema).max(10).optional()
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.rewardTiers) return;
    const thresholds = new Set<number>();
    let previous = -1;
    value.rewardTiers.forEach((tier, index) => {
      if (thresholds.has(tier.minLikes)) {
        ctx.addIssue({
          code: "custom",
          path: ["rewardTiers", index, "minLikes"],
          message: "Reward tier minimum likes must be unique."
        });
      }
      if (tier.minLikes <= previous) {
        ctx.addIssue({
          code: "custom",
          path: ["rewardTiers", index, "minLikes"],
          message: "Reward tiers must be ordered by ascending minimum likes."
        });
      }
      thresholds.add(tier.minLikes);
      previous = tier.minLikes;
    });
  });

export function campaignRewardTierForLikes(
  rules: z.infer<typeof campaignRulesSchema>,
  likeCount: number | null | undefined
): CampaignRewardTier | null {
  if (!rules.rewardTiers?.length) return null;
  if (
    likeCount === null ||
    likeCount === undefined ||
    !Number.isSafeInteger(likeCount) ||
    likeCount < 0
  ) {
    throw new AppError(
      400,
      "campaign_like_count_required",
      "A non-negative like count is required for this campaign."
    );
  }
  let selected: CampaignRewardTier | undefined;
  for (const tier of rules.rewardTiers) {
    if (tier.minLikes > likeCount) break;
    selected = tier;
  }
  if (!selected) {
    throw new AppError(
      409,
      "campaign_like_count_below_tier",
      "The like count does not meet the campaign's reward threshold."
    );
  }
  return selected;
}

interface CampaignRow {
  id: string;
  code: string;
  name: string;
  status: "draft" | "active" | "paused" | "ended";
  participation_mode: "instant" | "manual_review";
  starts_at: Date;
  ends_at: Date;
  rules: unknown;
  reward_points: string;
  reward_case_product_id: string | null;
  reward_case_budget_points: string;
  per_user_limit: number;
  max_total_claims: number | null;
  stackable_with_invites: boolean;
  total_budget_points: string | null;
  claimed_points: string;
  claimed_budget_points: string;
  claimed_count: number;
  db_now: Date;
}

export interface CampaignClaimResult {
  campaignRewardId: string;
  campaignCode: string;
  pointsGranted: number;
  caseProductId: string | null;
  caseTitle: string | null;
  claimSequence: number;
  orderId: string | null;
  likeCount: number | null;
  tierMinLikes: number | null;
}

export async function claimCampaignReward(
  db: DatabaseClient,
  input: {
    userId: string;
    campaignId: string;
    orderId?: string | null;
    submissionId?: string | null;
    allowManualReview?: boolean;
    likeCount?: number | null;
  }
): Promise<CampaignClaimResult> {
  const features = await getFeatureFlags(db);
  if (features?.campaigns !== true) {
    throw new AppError(409, "campaigns_disabled", "Campaign rewards are currently disabled.");
  }
  const campaignResult = await db.query<CampaignRow>(
    `SELECT id, code, name, status, participation_mode, starts_at, ends_at, rules, reward_points,
            reward_case_product_id, per_user_limit, max_total_claims, stackable_with_invites,
            reward_case_budget_points, total_budget_points, claimed_points, claimed_budget_points,
            claimed_count,
            now() AS db_now
     FROM campaigns WHERE id = $1 FOR UPDATE`,
    [input.campaignId]
  );
  const campaign = campaignResult.rows[0];
  if (!campaign) throw new AppError(404, "campaign_not_found", "Campaign not found.");
  if (campaign.status !== "active") throw new AppError(409, "campaign_not_active", "Campaign is not active.");
  if (campaign.participation_mode === "manual_review" && input.allowManualReview !== true) {
    throw new AppError(
      409,
      "campaign_requires_review",
      "This campaign requires an evidence submission and operator review."
    );
  }
  const now = campaign.db_now.getTime();
  if (campaign.starts_at.getTime() > now || campaign.ends_at.getTime() <= now) {
    throw new AppError(409, "campaign_out_of_window", "Campaign is not currently claimable.");
  }

  const parsedRules = campaignRulesSchema.safeParse(campaign.rules);
  if (!parsedRules.success) throw new Error(`Campaign ${campaign.id} has invalid rules.`);
  const rules = parsedRules.data;
  const rewardTier = campaignRewardTierForLikes(rules, input.likeCount);

  const userResult = await db.query<{
    status: "active" | "banned" | "deleted" | "deletion_pending";
    created_at: Date;
  }>(
    "SELECT status, created_at FROM users WHERE id = $1",
    [input.userId]
  );
  const user = userResult.rows[0];
  if (!user) throw new AppError(404, "user_not_found", "User not found.");
  if (user.status === "banned") throw new AppError(403, "account_banned", "The account is banned.");
  if (user.status !== "active") {
    throw new AppError(
      403,
      "account_inactive",
      "The account must be active to take part in campaigns."
    );
  }
  if (rules.newUserOnly && user.created_at.getTime() < campaign.starts_at.getTime()) {
    throw new AppError(409, "campaign_not_eligible", "Campaign is limited to users registered in this campaign window.");
  }
  const accountAgeDays = (now - user.created_at.getTime()) / 86_400_000;
  if (rules.minAccountAgeDays !== undefined && accountAgeDays < rules.minAccountAgeDays) {
    throw new AppError(409, "campaign_not_eligible", "The account is too new for this campaign.");
  }
  if (rules.maxAccountAgeDays !== undefined && accountAgeDays > rules.maxAccountAgeDays) {
    throw new AppError(409, "campaign_not_eligible", "The account is too old for this campaign.");
  }

  if (!campaign.stackable_with_invites) {
    const invite = await db.query(
      "SELECT 1 FROM invite_redemptions WHERE invitee_user_id = $1 LIMIT 1",
      [input.userId]
    );
    if (invite.rowCount === 1) {
      throw new AppError(409, "campaign_invite_conflict", "This campaign cannot be combined with an invite reward.");
    }
  }

  const countResult = await db.query<{ claim_count: string; max_sequence: number }>(
    `SELECT count(*) FILTER (WHERE revoked_at IS NULL)::text AS claim_count,
            COALESCE(max(claim_sequence), 0)::integer AS max_sequence
     FROM campaign_rewards WHERE campaign_id = $1 AND user_id = $2`,
    [campaign.id, input.userId]
  );
  const existingClaims = Number(countResult.rows[0]?.claim_count ?? "0");
  const maxClaimSequence = Number(countResult.rows[0]?.max_sequence ?? "0");
  if (existingClaims >= campaign.per_user_limit) {
    throw new AppError(409, "campaign_claim_limit_reached", "This campaign's per-user claim limit has been reached.");
  }
  if (campaign.max_total_claims !== null && campaign.claimed_count >= campaign.max_total_claims) {
    throw new AppError(409, "campaign_total_limit_reached", "Campaign total claim limit has been reached.");
  }

  const baseRewardPoints = BigInt(rewardTier?.points ?? campaign.reward_points);
  const rewardPoints = rewardTier
    ? baseRewardPoints
    : (baseRewardPoints * BigInt(rules.rewardMultiplierBps) + 9_999n) / 10_000n;

  let qualifyingOrderId: string | null = null;
  const requiresOrder =
    rules.requirePaidOrder ||
    rules.minSpendCents > 0 ||
    rules.eligiblePackageIds.length > 0 ||
    rules.eligibleCaseProductIds.length > 0;
  if (requiresOrder) {
    const orderResult = await db.query<{
      id: string;
      kind: "credit_package" | "case_product";
      credit_package_id: string | null;
      case_product_id: string | null;
      amount_cents: string;
      paid_at: Date | null;
    }>(
      `SELECT id, kind, credit_package_id, case_product_id, amount_cents, paid_at
       FROM orders
       WHERE user_id = $1 AND status = 'paid'
         AND ($2::uuid IS NULL OR id = $2::uuid)
       ORDER BY paid_at DESC NULLS LAST, created_at DESC
       LIMIT 1`,
      [input.userId, input.orderId ?? null]
    );
    const order = orderResult.rows[0];
    if (!order) {
      throw new AppError(409, "campaign_order_required", "A qualifying paid order is required for this campaign.");
    }
    if (rules.minSpendCents > 0 && BigInt(order.amount_cents) < BigInt(rules.minSpendCents)) {
      throw new AppError(409, "campaign_order_below_minimum", "The qualifying order is below the campaign minimum.");
    }
    if (
      rules.orderWindowDays !== undefined &&
      order.paid_at !== null &&
      order.paid_at.getTime() < now - rules.orderWindowDays * 86_400_000
    ) {
      throw new AppError(409, "campaign_order_too_old", "The qualifying order is outside the campaign window.");
    }
    if (
      rules.eligiblePackageIds.length > 0 &&
      (order.kind !== "credit_package" || !order.credit_package_id || !rules.eligiblePackageIds.includes(order.credit_package_id))
    ) {
      throw new AppError(409, "campaign_order_not_eligible", "The order's package is not eligible for this campaign.");
    }
    if (
      rules.eligibleCaseProductIds.length > 0 &&
      (order.kind !== "case_product" || !order.case_product_id || !rules.eligibleCaseProductIds.includes(order.case_product_id))
    ) {
      throw new AppError(409, "campaign_order_not_eligible", "The order's case is not eligible for this campaign.");
    }
    const priorOrderClaim = await db.query(
      "SELECT 1 FROM campaign_rewards WHERE campaign_id = $1 AND order_id = $2 LIMIT 1",
      [campaign.id, order.id]
    );
    if (priorOrderClaim.rowCount === 1) {
      throw new AppError(
        409,
        "campaign_order_already_claimed",
        "This paid order has already been used for a reward in this campaign."
      );
    }
    qualifyingOrderId = order.id;
  }
  const caseBudgetPoints = BigInt(campaign.reward_case_budget_points);
  const claimBudgetPoints = rewardPoints + caseBudgetPoints;
  const claimedBudgetPoints = BigInt(campaign.claimed_budget_points);
  if (
    campaign.total_budget_points !== null &&
    claimedBudgetPoints + claimBudgetPoints > BigInt(campaign.total_budget_points)
  ) {
    throw new AppError(409, "campaign_budget_exhausted", "Campaign budget has been exhausted.");
  }

  let caseTitle: string | null = null;
  if (campaign.reward_case_product_id) {
    const caseResult = await db.query<{
      is_active: boolean;
      listing_status: string;
      title: string;
    }>(
      "SELECT is_active, listing_status, title FROM case_products WHERE id = $1",
      [campaign.reward_case_product_id]
    );
    if (!caseResult.rows[0]?.is_active || caseResult.rows[0]?.listing_status !== "published") {
      throw new AppError(409, "campaign_reward_unavailable", "The campaign case reward is unavailable.");
    }
    caseTitle = caseResult.rows[0].title;
  }

  const rewardId = randomUUID();
  const claimSequence = maxClaimSequence + 1;
  await db.query(
    `INSERT INTO campaign_rewards (
       id, campaign_id, user_id, claim_sequence, points_granted, case_product_id, order_id,
       idempotency_key, submission_id, budget_points_granted
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      rewardId,
      campaign.id,
      input.userId,
      claimSequence,
      rewardPoints.toString(),
      campaign.reward_case_product_id,
      qualifyingOrderId,
      rewardId,
      input.submissionId ?? null,
      claimBudgetPoints.toString()
    ]
  );

  await ensureCreditAccount(db, input.userId);
  if (rewardPoints > 0n) {
    await applyLedgerEntry(db, {
      userId: input.userId,
      entryType: "campaign_reward",
      amount: rewardPoints,
      referenceType: "campaign_reward",
      referenceId: rewardId,
      description: `Campaign reward: ${campaign.name}`,
      actorType: "system",
      metadata: {
        campaignId: campaign.id,
        campaignCode: campaign.code,
        campaignRewardId: rewardId,
        submissionId: input.submissionId ?? null,
        likeCount: input.likeCount ?? null,
        rewardTierMinLikes: rewardTier?.minLikes ?? null
      }
    });
  }
  if (campaign.reward_case_product_id) {
    await grantCaseEntitlement(db, {
      userId: input.userId,
      caseProductId: campaign.reward_case_product_id,
      source: "campaign_reward",
      metadata: {
        campaignId: campaign.id,
        campaignCode: campaign.code,
        campaignRewardId: rewardId,
        submissionId: input.submissionId ?? null
      }
    });
  }

  await db.query(
    `UPDATE campaigns
     SET claimed_points = claimed_points + $2,
         claimed_budget_points = claimed_budget_points + $3,
         claimed_count = claimed_count + 1
     WHERE id = $1`,
    [campaign.id, rewardPoints.toString(), claimBudgetPoints.toString()]
  );

  return {
    campaignRewardId: rewardId,
    campaignCode: campaign.code,
    pointsGranted: toSafeNumber(rewardPoints, "pointsGranted"),
    caseProductId: campaign.reward_case_product_id,
    caseTitle,
    claimSequence,
    orderId: qualifyingOrderId,
    likeCount: input.likeCount ?? null,
    tierMinLikes: rewardTier?.minLikes ?? null
  };
}
