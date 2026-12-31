import { createHash, randomUUID } from "node:crypto";
import type { DatabaseClient } from "../db/transaction.js";
import { writeAudit } from "../db/audit.js";
import { applyLedgerEntry, ensureCreditAccount, getReservedPoints } from "../db/ledger.js";
import { getFeatureFlags } from "../db/settings.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";
import {
  CAMPAIGN_AUTO_REVIEW_POLICY_VERSION,
  evaluateCampaignAutoReview,
  type CampaignAutoReviewResult
} from "./campaign-auto-review.js";
import { campaignRulesSchema, claimCampaignReward } from "./campaign-service.js";

const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;
const DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/u;

const AUTO_REVIEW_REASON_LABELS: Record<string, string> = {
  proof_url_reused: "证明链接已被其他账号使用",
  screenshot_reused: "截图与其他账号的提交重复",
  rewarded_device_reuse: "该设备已领取过活动奖励",
  evidence_missing: "缺少证明链接或截图",
  tiered_reward_requires_like_verification: "分档奖励需人工核验点赞数",
  reward_above_auto_approve_limit: "奖励点数超过自动通过上限",
  evidence_text_too_short: "证据说明过短",
  low_risk_evidence: "证据完整，未命中风险规则",
  campaign_rules_invalid: "活动规则配置异常，需人工审核",
  evidence_not_required: "活动未要求证据，需人工确认是否开启自动审核",
  case_reward_requires_manual_review: "案例权益奖励需人工审核",
  repeat_submission_requires_manual_review: "同一用户的重复提交需人工审核",
  auto_approve_failed: "自动发奖未成功，已转人工审核"
};

export interface RiskReason {
  code: string;
  weight: number;
}

export interface ScreenshotInput {
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  bytes: Buffer;
  sha256: string;
}

export interface CampaignSubmissionRow {
  id: string;
  campaign_id: string;
  user_id: string;
  submission_sequence: number;
  status: "pending" | "approved" | "rejected" | "revoked";
  evidence_text: string;
  proof_url: string | null;
  likes_count?: number | null;
  selected_reward_points?: string | null;
  selected_tier_min_likes?: number | null;
  risk_score: number;
  risk_reasons: unknown;
  auto_review?: unknown;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  campaign_code?: string;
  campaign_name?: string;
  screenshot_mime_type?: string | null;
  screenshot_sha256?: string | null;
  reward_id?: string | null;
  reward_points?: string | null;
  reward_case_product_id?: string | null;
}

export interface CampaignAutoReviewRecord extends CampaignAutoReviewResult {
  mode: "shadow" | "enforce";
  applied: "suggested" | "approved" | "rejected" | "manual_required";
  evaluatedAt: string;
}

export interface CampaignSubmissionResult {
  id: string;
  campaignId: string;
  campaignCode: string;
  campaignName: string;
  submissionSequence: number;
  status: CampaignSubmissionRow["status"];
  evidenceText: string;
  proofUrl: string | null;
  riskScore: number;
  riskReasons: RiskReason[];
  autoReview: CampaignAutoReviewRecord | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  hasScreenshot: boolean;
  rewardId: string | null;
  likeCount: number | null;
  rewardPoints: number;
  tierMinLikes: number | null;
  createdAt: Date;
  updatedAt: Date;
}

function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function sniffImageMime(bytes: Buffer): ScreenshotInput["mimeType"] | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function parseScreenshotDataUrl(value: string | undefined): ScreenshotInput | null {
  if (!value) return null;
  const match = DATA_URL_PATTERN.exec(value);
  if (!match?.[1] || !match[2]) {
    throw new AppError(400, "invalid_screenshot", "The screenshot must be a PNG, JPEG, or WebP data URL.");
  }
  const declaredMime = match[1] as ScreenshotInput["mimeType"];
  const bytes = Buffer.from(match[2].replace(/\s+/gu, ""), "base64");
  if (bytes.length === 0 || bytes.length > MAX_SCREENSHOT_BYTES) {
    throw new AppError(400, "screenshot_size_invalid", "The screenshot must be between 1 byte and 3 MB.");
  }
  const detectedMime = sniffImageMime(bytes);
  if (detectedMime !== declaredMime) {
    throw new AppError(400, "screenshot_type_mismatch", "The screenshot content does not match its declared type.");
  }
  return { mimeType: declaredMime, bytes, sha256: sha256(bytes) };
}

export function riskReasonsFromSignals(signals: {
  accountAgeHours: number | null;
  sharedDeviceAccounts: number;
  proofUrlShared: boolean;
  screenshotShared: boolean;
  rewardedDeviceReuse: boolean;
  submissionsFromIp24h: number;
}): RiskReason[] {
  const reasons: RiskReason[] = [];
  if (signals.accountAgeHours !== null && signals.accountAgeHours < 24) {
    reasons.push({ code: "account_under_24h", weight: 20 });
  } else if (signals.accountAgeHours !== null && signals.accountAgeHours < 72) {
    reasons.push({ code: "account_under_72h", weight: 10 });
  }
  if (signals.sharedDeviceAccounts > 2) {
    reasons.push({ code: "shared_device_cluster", weight: 25 });
  }
  if (signals.proofUrlShared) {
    reasons.push({ code: "proof_url_reused", weight: 35 });
  }
  if (signals.screenshotShared) {
    reasons.push({ code: "screenshot_reused", weight: 40 });
  }
  if (signals.rewardedDeviceReuse) {
    reasons.push({ code: "rewarded_device_reuse", weight: 45 });
  }
  if (signals.submissionsFromIp24h >= 5) {
    reasons.push({ code: "ip_submission_burst", weight: 20 });
  }
  return reasons;
}

async function evaluateSubmissionRisk(
  db: DatabaseClient,
  input: {
    userId: string;
    sessionId: string;
    proofUrlHash: string | null;
    screenshotSha256: string | null;
    ipHash: string | null;
  }
): Promise<{ reasons: RiskReason[]; deviceKeyHash: string | null }> {
  const userResult = await db.query<{ created_at: Date; db_now: Date }>(
    "SELECT created_at, now() AS db_now FROM users WHERE id = $1",
    [input.userId]
  );
  const sessionResult = await db.query<{ device_key: string | null }>(
    "SELECT device_key FROM auth_sessions WHERE id = $1 AND user_id = $2",
    [input.sessionId, input.userId]
  );
  const user = userResult.rows[0];
  const accountAgeHours = user
    ? Math.max(0, (user.db_now.getTime() - user.created_at.getTime()) / 3_600_000)
    : null;
  const deviceKey = sessionResult.rows[0]?.device_key ?? null;
  const deviceKeyHash = deviceKey ? sha256(deviceKey) : null;

  const sharedDevice = deviceKey
    ? await db.query<{ accounts: number }>(
        `SELECT count(DISTINCT user_id)::integer AS accounts
         FROM auth_sessions
         WHERE device_key = $1
           AND created_at >= now() - interval '180 days'`,
        [deviceKey]
      )
    : null;
  const proofShared = input.proofUrlHash
    ? await db.query<{ shared: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM campaign_submissions
           WHERE proof_url_hash = $1 AND user_id <> $2
         ) AS shared`,
        [input.proofUrlHash, input.userId]
      )
    : null;
  const screenshotShared = input.screenshotSha256
    ? await db.query<{ shared: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM campaign_submission_assets asset
           JOIN campaign_submissions submission ON submission.id = asset.submission_id
           WHERE asset.sha256 = $1 AND submission.user_id <> $2
         ) AS shared`,
        [input.screenshotSha256, input.userId]
      )
    : null;
  const rewardedDeviceReuse = deviceKeyHash
    ? await db.query<{ reused: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM campaign_submissions
           WHERE device_key_hash = $1
             AND user_id <> $2
             AND status IN ('approved', 'revoked')
         ) AS reused`,
        [deviceKeyHash, input.userId]
      )
    : null;
  const ipBurst = input.ipHash
    ? await db.query<{ count: number }>(
        `SELECT count(*)::integer AS count
         FROM campaign_submissions
         WHERE ip_hash = $1 AND created_at >= now() - interval '24 hours'`,
        [input.ipHash]
      )
    : null;

  return {
    reasons: riskReasonsFromSignals({
      accountAgeHours,
      sharedDeviceAccounts: Number(sharedDevice?.rows[0]?.accounts ?? 0),
      proofUrlShared: proofShared?.rows[0]?.shared === true,
      screenshotShared: screenshotShared?.rows[0]?.shared === true,
      rewardedDeviceReuse: rewardedDeviceReuse?.rows[0]?.reused === true,
      submissionsFromIp24h: Number(ipBurst?.rows[0]?.count ?? 0)
    }),
    deviceKeyHash
  };
}

function autoReviewReasonText(reasons: CampaignAutoReviewResult["reasons"]): string {
  return reasons
    .map((reason) => AUTO_REVIEW_REASON_LABELS[reason.code] ?? reason.message)
    .join("；");
}

function applyAutoReviewDecision(
  mode: "shadow" | "enforce",
  result: CampaignAutoReviewResult
): CampaignAutoReviewRecord {
  const applied: CampaignAutoReviewRecord["applied"] =
    mode === "shadow"
      ? "suggested"
      : result.decision === "approve"
        ? "approved"
        : result.decision === "reject"
          ? "rejected"
          : "manual_required";
  return {
    ...result,
    mode,
    applied,
    evaluatedAt: new Date().toISOString()
  };
}

function autoReviewRewardPoints(campaign: {
  reward_points: string;
  rules: unknown;
}): { points: number; valid: boolean } {
  const parsed = campaignRulesSchema.safeParse(campaign.rules);
  if (!parsed.success) return { points: 0, valid: false };
  if (parsed.data.rewardTiers && parsed.data.rewardTiers.length > 0) {
    return { points: 0, valid: true };
  }
  const base = BigInt(campaign.reward_points);
  const points = (base * BigInt(parsed.data.rewardMultiplierBps) + 9_999n) / 10_000n;
  return { points: Number(points), valid: true };
}

function campaignRewardTiers(
  rules: unknown
): Array<{ minLikes: number; points: number }> {
  const parsed = campaignRulesSchema.safeParse(rules);
  return parsed.success ? (parsed.data.rewardTiers ?? []) : [];
}

function isCampaignAutoReviewRecord(value: unknown): value is CampaignAutoReviewRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    (record.decision === "approve" || record.decision === "reject" || record.decision === "manual") &&
    (record.mode === "shadow" || record.mode === "enforce") &&
    (record.applied === "suggested" ||
      record.applied === "approved" ||
      record.applied === "rejected" ||
      record.applied === "manual_required") &&
    typeof record.policyVersion === "string" &&
    typeof record.evaluatedAt === "string" &&
    Array.isArray(record.reasons)
  );
}

export async function submitCampaignEvidence(
  db: DatabaseClient,
  input: {
    userId: string;
    sessionId: string;
    campaignId: string;
    evidenceText: string;
    proofUrl: string | null;
    screenshot: ScreenshotInput | null;
    ipHash: string | null;
  }
): Promise<CampaignSubmissionResult> {
  const features = await getFeatureFlags(db);
  if (features?.campaigns !== true) {
    throw new AppError(409, "campaigns_disabled", "Campaign rewards are currently disabled.");
  }
  const campaignResult = await db.query<{
    id: string;
    code: string;
    name: string;
    status: "draft" | "active" | "paused" | "ended";
    participation_mode: "instant" | "manual_review";
    evidence_required: boolean;
    starts_at: Date;
    ends_at: Date;
    max_submissions_per_user: number;
    auto_review_mode: "off" | "shadow" | "enforce";
    auto_approve_max_points: string;
    reward_points: string;
    reward_case_product_id: string | null;
    rules: unknown;
    db_now: Date;
  }>(
    `SELECT id, code, name, status, participation_mode, evidence_required,
            starts_at, ends_at, max_submissions_per_user, auto_review_mode,
            auto_approve_max_points, reward_points, reward_case_product_id, rules,
            now() AS db_now
     FROM campaigns WHERE id = $1`,
    [input.campaignId]
  );
  const campaign = campaignResult.rows[0];
  if (!campaign) throw new AppError(404, "campaign_not_found", "Campaign not found.");
  if (campaign.status !== "active") throw new AppError(409, "campaign_not_active", "Campaign is not active.");
  if (campaign.participation_mode !== "manual_review") {
    throw new AppError(409, "campaign_does_not_accept_evidence", "This campaign is claimed directly.");
  }
  const now = campaign.db_now.getTime();
  if (campaign.starts_at.getTime() > now || campaign.ends_at.getTime() <= now) {
    throw new AppError(409, "campaign_out_of_window", "Campaign is not currently accepting submissions.");
  }
  if (campaign.evidence_required && !input.proofUrl && !input.screenshot) {
    throw new AppError(400, "campaign_evidence_required", "This campaign requires a proof link or screenshot.");
  }

  const userResult = await db.query<{ status: string }>(
    "SELECT status FROM users WHERE id = $1",
    [input.userId]
  );
  if (!userResult.rows[0]) throw new AppError(404, "user_not_found", "User not found.");
  if (userResult.rows[0].status !== "active") throw new AppError(403, "account_unavailable", "The account is not active.");

  const existingPending = await db.query<{ id: string }>(
    `SELECT id FROM campaign_submissions
     WHERE campaign_id = $1 AND user_id = $2 AND status = 'pending'
     LIMIT 1`,
    [campaign.id, input.userId]
  );
  if (existingPending.rows[0]) {
    throw new AppError(409, "campaign_submission_pending", "A submission is already awaiting review.");
  }
  const countResult = await db.query<{ count: string; max_sequence: number }>(
    `SELECT count(*)::text AS count, COALESCE(max(submission_sequence), 0)::integer AS max_sequence
     FROM campaign_submissions WHERE campaign_id = $1 AND user_id = $2`,
    [campaign.id, input.userId]
  );
  const submissionCount = Number(countResult.rows[0]?.count ?? "0");
  if (submissionCount >= campaign.max_submissions_per_user) {
    throw new AppError(409, "campaign_submission_limit_reached", "The submission limit for this campaign has been reached.");
  }

  const proofUrl = input.proofUrl?.trim() || null;
  const proofUrlHash = proofUrl ? sha256(proofUrl) : null;
  const risk = await evaluateSubmissionRisk(db, {
    userId: input.userId,
    sessionId: input.sessionId,
    proofUrlHash,
    screenshotSha256: input.screenshot?.sha256 ?? null,
    ipHash: input.ipHash
  });
  const riskScore = Math.min(
    100,
    risk.reasons.reduce((total, reason) => total + reason.weight, 0)
  );
  const submissionId = randomUUID();
  const submissionSequence = Number(countResult.rows[0]?.max_sequence ?? "0") + 1;
  const rewardForAutoReview = autoReviewRewardPoints(campaign);
  let autoReview: CampaignAutoReviewRecord | null = null;
  if (campaign.auto_review_mode !== "off") {
    const mode = campaign.auto_review_mode;
    if (!rewardForAutoReview.valid) {
      autoReview = applyAutoReviewDecision(mode, {
        decision: "manual",
        reasons: [
          {
            code: "campaign_rules_invalid",
            message: "Campaign rules are invalid, so the submission requires manual review."
          }
        ],
        policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
      });
    } else if (!campaign.evidence_required) {
      autoReview = applyAutoReviewDecision(mode, {
        decision: "manual",
        reasons: [
          {
            code: "evidence_not_required",
            message: "This campaign does not require evidence, so automatic review is not safe."
          }
        ],
        policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
      });
    } else if (campaign.reward_case_product_id) {
      autoReview = applyAutoReviewDecision(mode, {
        decision: "manual",
        reasons: [
          {
            code: "case_reward_requires_manual_review",
            message: "Case entitlement rewards require a human to verify the reward value."
          }
        ],
        policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
      });
    } else if (submissionSequence > 1) {
      autoReview = applyAutoReviewDecision(mode, {
        decision: "manual",
        reasons: [
          {
            code: "repeat_submission_requires_manual_review",
            message: "Repeated submissions from the same account require manual review."
          }
        ],
        policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
      });
    } else {
      const evaluation = evaluateCampaignAutoReview({
        evidenceText: input.evidenceText,
        hasProofUrl: Boolean(proofUrl),
        hasScreenshot: Boolean(input.screenshot),
        riskScore,
        riskReasons: risk.reasons,
        rewardTiers: campaignRewardTiers(campaign.rules),
        rewardPoints: rewardForAutoReview.points,
        autoApproveMaxPoints: Number(campaign.auto_approve_max_points)
      });
      autoReview = applyAutoReviewDecision(mode, evaluation);
    }
  }
  let inserted: { rows: CampaignSubmissionRow[] };
  try {
    inserted = await db.query<CampaignSubmissionRow>(
      `INSERT INTO campaign_submissions (
         id, campaign_id, user_id, submission_sequence, evidence_text, proof_url,
         proof_url_hash, risk_score, risk_reasons, ip_hash, device_key_hash, auto_review
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12::jsonb)
       RETURNING *`,
      [
        submissionId,
        campaign.id,
        input.userId,
        submissionSequence,
        input.evidenceText.trim(),
        proofUrl,
        proofUrlHash,
        riskScore,
        JSON.stringify(risk.reasons),
        input.ipHash,
        risk.deviceKeyHash,
        autoReview ? JSON.stringify(autoReview) : null
      ]
    );
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new AppError(
        409,
        "campaign_submission_pending",
        "A submission is already awaiting review."
      );
    }
    throw error;
  }
  const submission = inserted.rows[0];
  if (!submission) throw new Error("Campaign submission insert did not return a row.");
  if (input.screenshot) {
    await db.query(
      `INSERT INTO campaign_submission_assets (
         submission_id, mime_type, byte_size, sha256, content
       ) VALUES ($1, $2, $3, $4, $5)`,
      [
        submissionId,
        input.screenshot.mimeType,
        input.screenshot.bytes.length,
        input.screenshot.sha256,
        input.screenshot.bytes
      ]
    );
  }
  let finalSubmission: CampaignSubmissionResult | null = null;
  let autoApproveFallback = false;
  if (autoReview?.mode === "enforce" && autoReview.decision === "approve") {
    await db.query("SAVEPOINT campaign_auto_approve");
    try {
      const approved = await approveCampaignSubmission(db, {
        submissionId,
        adminId: null,
        note: `自动审核通过：${autoReviewReasonText(autoReview.reasons)}。`,
        acknowledgeRisk: false,
        likeCount: null
      });
      await db.query("RELEASE SAVEPOINT campaign_auto_approve");
      finalSubmission = approved.submission;
      await writeAudit(db, {
        actorType: "system",
        action: "campaign_submission.auto_approve",
        resourceType: "campaign_submission",
        resourceId: submissionId,
        before: { status: "pending" },
        after: {
          status: "approved",
          rewardId: approved.rewardId,
          pointsGranted: approved.pointsGranted
        },
        metadata: { autoReview }
      });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      await db.query("ROLLBACK TO SAVEPOINT campaign_auto_approve");
      await db.query("RELEASE SAVEPOINT campaign_auto_approve");
      autoReview = {
        ...autoReview,
        decision: "manual",
        applied: "manual_required",
        reasons: [
          ...autoReview.reasons,
          {
            code: "auto_approve_failed",
            message: `Automatic reward grant failed (${error.code}).`
          }
        ]
      };
      await db.query(
        "UPDATE campaign_submissions SET auto_review = $2::jsonb WHERE id = $1",
        [submissionId, JSON.stringify(autoReview)]
      );
      autoApproveFallback = true;
      await writeAudit(db, {
        actorType: "system",
        action: "campaign_submission.auto_approve_failed",
        resourceType: "campaign_submission",
        resourceId: submissionId,
        after: { status: "pending" },
        metadata: { autoReview, errorCode: error.code }
      });
    }
  } else if (autoReview?.mode === "enforce" && autoReview.decision === "reject") {
    const rejected = await rejectCampaignSubmission(db, {
      submissionId,
      adminId: null,
      reason: `自动审核驳回：${autoReviewReasonText(autoReview.reasons)}。`
    });
    finalSubmission = {
      ...rejected,
      campaignCode: campaign.code,
      campaignName: campaign.name
    };
    await writeAudit(db, {
      actorType: "system",
      action: "campaign_submission.auto_reject",
      resourceType: "campaign_submission",
      resourceId: submissionId,
      before: { status: "pending" },
      after: { status: "rejected" },
      metadata: { autoReview }
    });
  }
  await writeAudit(db, {
    actorType: "user",
    actorId: input.userId,
    action: "campaign.submission_create",
    resourceType: "campaign_submission",
    resourceId: submissionId,
    after: {
      campaignId: campaign.id,
      submissionSequence,
      riskScore,
      status: finalSubmission?.status ?? "pending",
      hasScreenshot: Boolean(input.screenshot),
      hasProofUrl: Boolean(proofUrl),
      hasDeviceSignal: Boolean(risk.deviceKeyHash),
      autoReview
    },
    metadata: { autoApproveFallback }
  });
  return (
    finalSubmission ??
    serializeSubmission({
      ...submission,
      auto_review: autoReview,
      campaign_code: campaign.code,
      campaign_name: campaign.name,
      screenshot_sha256: input.screenshot?.sha256 ?? null
    })
  );
}

export async function approveCampaignSubmission(
  db: DatabaseClient,
  input: {
    submissionId: string;
    adminId: string | null;
    note: string | null;
    acknowledgeRisk?: boolean;
    likeCount?: number | null;
  }
): Promise<{ submission: CampaignSubmissionResult; rewardId: string; pointsGranted: number }> {
  const submissionResult = await db.query<CampaignSubmissionRow & { participation_mode: string }>(
    `SELECT submission.*, campaign.code AS campaign_code, campaign.name AS campaign_name,
            campaign.participation_mode, asset.sha256 AS screenshot_sha256
     FROM campaign_submissions submission
     JOIN campaigns campaign ON campaign.id = submission.campaign_id
     LEFT JOIN campaign_submission_assets asset ON asset.submission_id = submission.id
     WHERE submission.id = $1
     FOR UPDATE OF submission`,
    [input.submissionId]
  );
  const submission = submissionResult.rows[0];
  if (!submission) throw new AppError(404, "campaign_submission_not_found", "Campaign submission not found.");
  if (submission.status !== "pending") {
    throw new AppError(409, "campaign_submission_not_pending", "Only pending submissions can be approved.");
  }
  if (submission.participation_mode !== "manual_review") {
    throw new AppError(409, "campaign_submission_mode_invalid", "This campaign does not accept reviewed submissions.");
  }
  const riskReasons = Array.isArray(submission.risk_reasons)
    ? (submission.risk_reasons as RiskReason[])
    : [];
  const requiresRiskAcknowledgement = riskReasons.some(
    (reason) => reason.code === "rewarded_device_reuse" ||
      reason.code === "screenshot_reused" ||
      reason.code === "proof_url_reused"
  );
  if (requiresRiskAcknowledgement && input.acknowledgeRisk !== true) {
    throw new AppError(
      409,
      "campaign_risk_acknowledgement_required",
      "This submission has a high-risk reuse signal. Confirm that the evidence was verified before approving it."
    );
  }

  const reward = await claimCampaignReward(db, {
    userId: submission.user_id,
    campaignId: submission.campaign_id,
    submissionId: submission.id,
    allowManualReview: true,
    likeCount: input.likeCount ?? null
  });
  const updated = await db.query<CampaignSubmissionRow>(
    `UPDATE campaign_submissions
     SET status = 'approved', review_note = $2, reviewed_by = $3, reviewed_at = now(),
         likes_count = $4, selected_reward_points = $5, selected_tier_min_likes = $6
     WHERE id = $1
     RETURNING *,
       (SELECT sha256 FROM campaign_submission_assets WHERE submission_id = campaign_submissions.id)
         AS screenshot_sha256`,
    [
      submission.id,
      input.note,
      input.adminId,
      input.likeCount ?? null,
      reward.pointsGranted,
      reward.tierMinLikes
    ]
  );
  return {
    submission: serializeSubmission({
      ...(updated.rows[0] ?? submission),
      campaign_code: submission.campaign_code,
      campaign_name: submission.campaign_name,
      reward_id: reward.campaignRewardId
    }),
    rewardId: reward.campaignRewardId,
    pointsGranted: reward.pointsGranted
  };
}

export async function rejectCampaignSubmission(
  db: DatabaseClient,
  input: { submissionId: string; adminId: string | null; reason: string }
): Promise<CampaignSubmissionResult> {
  const updated = await db.query<CampaignSubmissionRow>(
    `UPDATE campaign_submissions
     SET status = 'rejected', review_note = $2, reviewed_by = $3, reviewed_at = now()
     WHERE id = $1 AND status = 'pending'
     RETURNING *,
       (SELECT sha256 FROM campaign_submission_assets WHERE submission_id = campaign_submissions.id)
         AS screenshot_sha256`,
    [input.submissionId, input.reason, input.adminId]
  );
  const submission = updated.rows[0];
  if (!submission) {
    const existing = await db.query<{ status: string }>(
      "SELECT status FROM campaign_submissions WHERE id = $1",
      [input.submissionId]
    );
    if (!existing.rows[0]) throw new AppError(404, "campaign_submission_not_found", "Campaign submission not found.");
    throw new AppError(409, "campaign_submission_not_pending", "Only pending submissions can be rejected.");
  }
  return serializeSubmission(submission);
}

export async function revokeCampaignSubmissionReward(
  db: DatabaseClient,
  input: { submissionId: string; adminId: string; reason: string }
): Promise<{ submission: CampaignSubmissionResult; recoveredPoints: number; entitlementRevoked: boolean }> {
  const rewardResult = await db.query<{
    submission_id: string;
    campaign_id: string;
    user_id: string;
    campaign_code: string;
    campaign_name: string;
    reward_id: string;
    points_granted: string;
    budget_points_granted: string;
    case_product_id: string | null;
    revoked_at: Date | null;
    submission_status: CampaignSubmissionRow["status"];
  }>(
    `SELECT submission.id AS submission_id, submission.campaign_id, submission.user_id,
            submission.status AS submission_status,
            campaign.code AS campaign_code, campaign.name AS campaign_name,
            reward.id AS reward_id, reward.points_granted, reward.budget_points_granted,
            reward.case_product_id, reward.revoked_at
     FROM campaign_submissions submission
     JOIN campaigns campaign ON campaign.id = submission.campaign_id
     JOIN campaign_rewards reward ON reward.submission_id = submission.id
     WHERE submission.id = $1
     FOR UPDATE OF submission, reward`,
    [input.submissionId]
  );
  const reward = rewardResult.rows[0];
  if (!reward) throw new AppError(404, "campaign_reward_not_found", "Approved reward not found for this submission.");
  if (reward.revoked_at !== null || reward.submission_status === "revoked") {
    throw new AppError(409, "campaign_reward_already_revoked", "This campaign reward was already revoked.");
  }
  if (reward.submission_status !== "approved") {
    throw new AppError(409, "campaign_submission_not_approved", "Only approved rewards can be revoked.");
  }

  await ensureCreditAccount(db, reward.user_id);
  const balanceResult = await db.query<{ balance: string }>(
    "SELECT balance FROM credit_accounts WHERE user_id = $1 FOR UPDATE",
    [reward.user_id]
  );
  const balance = BigInt(balanceResult.rows[0]?.balance ?? "0");
  // Points held by an in-flight model call are already committed.
  const reserved = await getReservedPoints(db, reward.user_id);
  const available = balance > reserved ? balance - reserved : 0n;
  const pointsGranted = BigInt(reward.points_granted);
  const recover = pointsGranted < available ? pointsGranted : available;
  if (recover > 0n) {
    await applyLedgerEntry(db, {
      userId: reward.user_id,
      entryType: "refund_reversal",
      amount: -recover,
      referenceType: "campaign_reward_reversal",
      referenceId: reward.reward_id,
      description: `Campaign reward revoked: ${reward.campaign_name}`,
      actorType: "admin",
      actorId: input.adminId,
      metadata: {
        campaignId: reward.campaign_id,
        submissionId: reward.submission_id,
        reason: input.reason,
        pointsGranted: pointsGranted.toString(),
        unrecoverablePoints: (pointsGranted - recover).toString()
      }
    });
  }
  await db.query(
    `UPDATE campaign_rewards
     SET revoked_at = now(), revoke_reason = $2, reversed_points = $3
     WHERE id = $1`,
    [reward.reward_id, input.reason, recover.toString()]
  );
  await db.query(
    `UPDATE campaigns
     SET claimed_points = GREATEST(0, claimed_points - $2),
         claimed_budget_points = GREATEST(0, claimed_budget_points - $3),
         claimed_count = GREATEST(0, claimed_count - 1)
     WHERE id = $1`,
    [reward.campaign_id, reward.points_granted, reward.budget_points_granted]
  );
  let entitlementRevoked = false;
  if (reward.case_product_id) {
    const revoked = await db.query(
      `UPDATE case_entitlements
       SET revoked_at = now(), revoke_reason = $4
       WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NULL
         AND source = 'campaign_reward'
         AND (metadata ->> 'campaignRewardId' = $3 OR
              (metadata ->> 'campaignId' = $5 AND metadata ->> 'campaignRewardId' IS NULL))`,
      [reward.user_id, reward.case_product_id, reward.reward_id, input.reason, reward.campaign_id]
    );
    entitlementRevoked = (revoked.rowCount ?? 0) > 0;
  }
  const submission = await db.query<CampaignSubmissionRow>(
    `UPDATE campaign_submissions
     SET status = 'revoked', review_note = $2, reviewed_by = $3, reviewed_at = now()
     WHERE id = $1
     RETURNING *,
       (SELECT sha256 FROM campaign_submission_assets WHERE submission_id = campaign_submissions.id)
         AS screenshot_sha256`,
    [reward.submission_id, input.reason, input.adminId]
  );
  return {
    submission: serializeSubmission({
      ...(submission.rows[0] ?? {
        id: reward.submission_id,
        campaign_id: reward.campaign_id,
        user_id: reward.user_id,
        submission_sequence: 1,
        status: "revoked" as const,
        evidence_text: "",
        proof_url: null,
        risk_score: 0,
        risk_reasons: [],
        review_note: input.reason,
        reviewed_by: input.adminId,
        reviewed_at: new Date(),
        likes_count: null,
        selected_reward_points: null,
        selected_tier_min_likes: null,
        created_at: new Date(),
        updated_at: new Date()
      }),
      campaign_code: reward.campaign_code,
      campaign_name: reward.campaign_name,
      reward_id: reward.reward_id
    }),
    recoveredPoints: toSafeNumber(recover, "recoveredPoints"),
    entitlementRevoked
  };
}

export function serializeSubmission(
  row: CampaignSubmissionRow,
  options: { includeAutoReview?: boolean } = {}
): CampaignSubmissionResult {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    campaignCode: row.campaign_code ?? "",
    campaignName: row.campaign_name ?? "",
    submissionSequence: row.submission_sequence,
    status: row.status,
    evidenceText: row.evidence_text,
    proofUrl: row.proof_url,
    riskScore: row.risk_score,
    riskReasons: Array.isArray(row.risk_reasons) ? (row.risk_reasons as RiskReason[]) : [],
    autoReview:
      options.includeAutoReview === true && isCampaignAutoReviewRecord(row.auto_review)
        ? row.auto_review
        : null,
    reviewNote: row.review_note,
    reviewedAt: row.reviewed_at,
    hasScreenshot: Boolean(row.screenshot_sha256),
    rewardId: row.reward_id ?? null,
    likeCount: row.likes_count ?? null,
    rewardPoints: row.selected_reward_points
      ? toSafeNumber(row.selected_reward_points, "rewardPoints")
      : row.reward_points
        ? toSafeNumber(row.reward_points, "rewardPoints")
        : 0,
    tierMinLikes: row.selected_tier_min_likes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function submissionIpHash(ip: string | null): string | null {
  return ip ? sha256(ip) : null;
}

