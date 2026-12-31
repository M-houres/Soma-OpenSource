import { describe, expect, it } from "vitest";
import {
  parseScreenshotDataUrl,
  riskReasonsFromSignals,
  serializeSubmission,
  submissionIpHash
} from "../../src/services/growth-service.js";
import { AppError } from "../../src/lib/errors.js";

const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

describe("campaign growth evidence", () => {
  it("accepts a real PNG data URL and returns its digest", () => {
    const parsed = parseScreenshotDataUrl(`data:image/png;base64,${pngBytes.toString("base64")}`);

    expect(parsed).toMatchObject({
      mimeType: "image/png",
      bytes: pngBytes,
      sha256: expect.stringMatching(/^[a-f0-9]{64}$/u)
    });
  });

  it("rejects a declared image type that does not match the bytes", () => {
    expect(() =>
      parseScreenshotDataUrl(`data:image/jpeg;base64,${pngBytes.toString("base64")}`)
    ).toThrowError(AppError);
  });

  it("rejects unsupported data URLs and empty payloads", () => {
    expect(() => parseScreenshotDataUrl("data:text/plain;base64,aGVsbG8=")).toThrowError(
      "PNG, JPEG, or WebP"
    );
    expect(() => parseScreenshotDataUrl("data:image/png;base64, ")).toThrowError(
      "between 1 byte and 3 MB"
    );
  });

  it("keeps every explainable risk signal in the review queue", () => {
    expect(
      riskReasonsFromSignals({
        accountAgeHours: 12,
        sharedDeviceAccounts: 3,
        proofUrlShared: true,
        screenshotShared: true,
        rewardedDeviceReuse: true,
        submissionsFromIp24h: 5
      })
    ).toEqual([
      { code: "account_under_24h", weight: 20 },
      { code: "shared_device_cluster", weight: 25 },
      { code: "proof_url_reused", weight: 35 },
      { code: "screenshot_reused", weight: 40 },
      { code: "rewarded_device_reuse", weight: 45 },
      { code: "ip_submission_burst", weight: 20 }
    ]);
  });

  it("does not mark a new but otherwise clean account as high risk", () => {
    expect(
      riskReasonsFromSignals({
        accountAgeHours: 48,
        sharedDeviceAccounts: 2,
        proofUrlShared: false,
        screenshotShared: false,
        rewardedDeviceReuse: false,
        submissionsFromIp24h: 4
      })
    ).toEqual([{ code: "account_under_72h", weight: 10 }]);
  });

  it("serializes screenshot presence without exposing the screenshot bytes", () => {
    const serialized = serializeSubmission({
      id: "11111111-1111-4111-8111-111111111111",
      campaign_id: "22222222-2222-4222-8222-222222222222",
      user_id: "33333333-3333-4333-8333-333333333333",
      submission_sequence: 1,
      status: "pending",
      evidence_text: "Published a public post",
      proof_url: "https://example.com/post",
      risk_score: 10,
      risk_reasons: [{ code: "account_under_72h", weight: 10 }],
      auto_review: {
        decision: "manual",
        reasons: [{ code: "account_under_72h", message: "Risk signal requires manual review." }],
        policyVersion: "campaign-auto-review/v1",
        mode: "shadow",
        applied: "suggested",
        evaluatedAt: "2026-10-22T00:00:00.000Z"
      },
      review_note: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: new Date("2026-10-22T00:00:00.000Z"),
      updated_at: new Date("2026-10-22T00:00:00.000Z"),
      campaign_code: "LIKE-2026",
      campaign_name: "Share and earn",
      screenshot_sha256: "a".repeat(64)
    });

    expect(serialized).toMatchObject({
      campaignCode: "LIKE-2026",
      hasScreenshot: true,
      autoReview: null,
      riskReasons: [{ code: "account_under_72h", weight: 10 }]
    });
    expect(serialized).not.toHaveProperty("screenshotBytes");
    expect(serialized).not.toHaveProperty("ipHash");

    expect(
      serializeSubmission(
        {
          id: "11111111-1111-4111-8111-111111111111",
          campaign_id: "22222222-2222-4222-8222-222222222222",
          user_id: "33333333-3333-4333-8333-333333333333",
          submission_sequence: 1,
          status: "pending",
          evidence_text: "Published a public post",
          proof_url: "https://example.com/post",
          risk_score: 10,
          risk_reasons: [{ code: "account_under_72h", weight: 10 }],
          auto_review: {
            decision: "manual",
            reasons: [
              { code: "account_under_72h", message: "Risk signal requires manual review." }
            ],
            policyVersion: "campaign-auto-review/v1",
            mode: "shadow",
            applied: "suggested",
            evaluatedAt: "2026-10-22T00:00:00.000Z"
          },
          review_note: null,
          reviewed_by: null,
          reviewed_at: null,
          created_at: new Date("2026-10-22T00:00:00.000Z"),
          updated_at: new Date("2026-10-22T00:00:00.000Z")
        },
        { includeAutoReview: true }
      ).autoReview
    ).toMatchObject({ decision: "manual", mode: "shadow", applied: "suggested" });
  });

  it("hashes IP addresses before they enter risk queries", () => {
    expect(submissionIpHash(null)).toBeNull();
    expect(submissionIpHash("203.0.113.4")).toMatch(/^[a-f0-9]{64}$/u);
    expect(submissionIpHash("203.0.113.4")).not.toContain("203.0.113.4");
  });
});
