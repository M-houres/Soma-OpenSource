import type { RiskReason } from "./growth-service.js";

export const CAMPAIGN_AUTO_REVIEW_POLICY_VERSION = "campaign-auto-review/v1";
export const CAMPAIGN_AUTO_APPROVE_MIN_EVIDENCE_CHARS = 20;

export type CampaignAutoReviewDecision = "approve" | "reject" | "manual";

export interface CampaignAutoReviewReason {
  code: string;
  message: string;
}

export interface CampaignAutoReviewResult {
  decision: CampaignAutoReviewDecision;
  reasons: CampaignAutoReviewReason[];
  policyVersion: typeof CAMPAIGN_AUTO_REVIEW_POLICY_VERSION;
}

const HARD_REJECT_RISK_CODES = new Set([
  "proof_url_reused",
  "screenshot_reused",
  "rewarded_device_reuse"
]);

const autoReason = (code: string, message: string): CampaignAutoReviewReason => ({ code, message });

/**
 * Deterministic first-pass review. This deliberately does not judge content quality or
 * like counts from images; those require a human or a separate OCR/vision verifier.
 */
export function evaluateCampaignAutoReview(input: {
  evidenceText: string;
  hasProofUrl: boolean;
  hasScreenshot: boolean;
  riskScore: number;
  riskReasons: RiskReason[];
  rewardTiers: Array<{ minLikes: number; points: number }>;
  rewardPoints: number;
  autoApproveMaxPoints: number;
}): CampaignAutoReviewResult {
  const hardRiskReasons = input.riskReasons.filter((riskReason) =>
    HARD_REJECT_RISK_CODES.has(riskReason.code)
  );
  if (hardRiskReasons.length > 0) {
    return {
      decision: "reject",
      reasons: hardRiskReasons.map((riskReason) =>
        autoReason(riskReason.code, `Rejected automatic review signal: ${riskReason.code}.`)
      ),
      policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
    };
  }

  if (!input.hasProofUrl && !input.hasScreenshot) {
    return {
      decision: "reject",
      reasons: [autoReason("evidence_missing", "No proof link or screenshot was supplied.")],
      policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
    };
  }

  if (input.riskScore > 0) {
    return {
      decision: "manual",
      reasons: input.riskReasons.map((riskReason) =>
        autoReason(riskReason.code, `Risk signal requires manual review: ${riskReason.code}.`)
      ),
      policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
    };
  }

  if (input.rewardTiers.length > 0) {
    return {
      decision: "manual",
      reasons: [
        autoReason(
          "tiered_reward_requires_like_verification",
          "Tiered rewards require a human to verify the claimed like count."
        )
      ],
      policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
    };
  }

  if (input.rewardPoints > input.autoApproveMaxPoints) {
    return {
      decision: "manual",
      reasons: [
        autoReason(
          "reward_above_auto_approve_limit",
          `Reward ${input.rewardPoints} exceeds the automatic approval limit ${input.autoApproveMaxPoints}.`
        )
      ],
      policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
    };
  }

  if (input.evidenceText.trim().length < CAMPAIGN_AUTO_APPROVE_MIN_EVIDENCE_CHARS) {
    return {
      decision: "manual",
      reasons: [
        autoReason(
          "evidence_text_too_short",
          `Evidence text must contain at least ${CAMPAIGN_AUTO_APPROVE_MIN_EVIDENCE_CHARS} characters for automatic approval.`
        )
      ],
      policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
    };
  }

  return {
    decision: "approve",
    reasons: [
      autoReason("low_risk_evidence", "Evidence is complete and no risk signal was detected.")
    ],
    policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION
  };
}
