import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_AUTO_REVIEW_POLICY_VERSION,
  evaluateCampaignAutoReview,
  type CampaignAutoReviewResult
} from "../../src/services/campaign-auto-review.js";

const baseInput = {
  evidenceText: "Published a public post and attached a screenshot for verification.",
  hasProofUrl: true,
  hasScreenshot: true,
  riskScore: 0,
  riskReasons: [],
  rewardTiers: [],
  rewardPoints: 100,
  autoApproveMaxPoints: 5000
};

function decisionOf(result: CampaignAutoReviewResult): string {
  return result.decision;
}

describe("campaign automatic review policy", () => {
  it("approves complete, low-risk evidence below the reward ceiling", () => {
    const result = evaluateCampaignAutoReview(baseInput);

    expect(result).toMatchObject({
      decision: "approve",
      policyVersion: CAMPAIGN_AUTO_REVIEW_POLICY_VERSION,
      reasons: [{ code: "low_risk_evidence" }]
    });
  });

  it("rejects submissions without a proof link or screenshot", () => {
    expect(
      decisionOf(
        evaluateCampaignAutoReview({
          ...baseInput,
          hasProofUrl: false,
          hasScreenshot: false
        })
      )
    ).toBe("reject");
  });

  it.each(["proof_url_reused", "screenshot_reused", "rewarded_device_reuse"])(
    "rejects the hard reuse signal %s",
    (code) => {
      const result = evaluateCampaignAutoReview({
        ...baseInput,
        riskScore: 10,
        riskReasons: [{ code, weight: 35 }]
      });

      expect(result.decision).toBe("reject");
      expect(result.reasons[0]?.code).toBe(code);
    }
  );

  it("keeps a high soft-risk score in the manual queue instead of auto-rejecting", () => {
    const result = evaluateCampaignAutoReview({
      ...baseInput,
      riskScore: 65,
      riskReasons: [{ code: "ip_submission_burst", weight: 20 }]
    });

    expect(result.decision).toBe("manual");
    expect(result.reasons[0]?.code).toBe("ip_submission_burst");
  });

  it("keeps any non-zero risk score in the manual queue", () => {
    const result = evaluateCampaignAutoReview({
      ...baseInput,
      riskScore: 20,
      riskReasons: [{ code: "account_under_24h", weight: 20 }]
    });

    expect(result.decision).toBe("manual");
    expect(result.reasons[0]?.code).toBe("account_under_24h");
  });

  it("never approves tiered rewards without human like verification", () => {
    const result = evaluateCampaignAutoReview({
      ...baseInput,
      rewardTiers: [{ minLikes: 10, points: 100 }]
    });

    expect(result.decision).toBe("manual");
    expect(result.reasons[0]?.code).toBe("tiered_reward_requires_like_verification");
  });

  it("keeps rewards above the automatic approval ceiling manual", () => {
    const result = evaluateCampaignAutoReview({
      ...baseInput,
      rewardPoints: 5001
    });

    expect(result.decision).toBe("manual");
    expect(result.reasons[0]?.code).toBe("reward_above_auto_approve_limit");
  });

  it("keeps short evidence descriptions manual", () => {
    const result = evaluateCampaignAutoReview({
      ...baseInput,
      evidenceText: "posted"
    });

    expect(result.decision).toBe("manual");
    expect(result.reasons[0]?.code).toBe("evidence_text_too_short");
  });
});
