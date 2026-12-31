import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createPool } from "../../src/db/pool.js";
import { runMigrations, runSeedFiles } from "../../src/db/migrate.js";
import { UnconfiguredPaymentProvider } from "../../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../../src/providers/sms.js";
import {
  bearer,
  createTestConfig,
  insertAdminSession,
  insertTestAdmin,
  insertTestUser,
  insertUserSession,
  resetDatabase
} from "../support/test-app.js";

const config = createTestConfig();
const adminEmail = "campaign-auto-review-admin@soma.test";
const adminPassword = "campaign-auto-review-password-123";

let pool: pg.Pool;
let app: FastifyInstance;
let adminToken: string;

const adminHeaders = (): Record<string, string> => ({
  ...bearer(adminToken),
  "idempotency-key": randomUUID()
});

const uniquePhone = (): string =>
  `+8613${Array.from({ length: 9 }, () => randomInt(0, 10)).join("")}`;

async function createEstablishedUser(): Promise<{ userId: string; token: string }> {
  const userId = await insertTestUser(pool, {
    phone: uniquePhone(),
    createdAt: new Date(Date.now() - 30 * 86_400_000)
  });
  const token = await insertUserSession(pool, userId, `auto-review-device-${randomUUID()}`);
  return { userId, token };
}

async function balanceOf(userId: string): Promise<bigint> {
  const result = await pool.query<{ balance: string }>(
    "SELECT balance FROM credit_accounts WHERE user_id = $1",
    [userId]
  );
  return BigInt(result.rows[0]?.balance ?? "0");
}

async function storedSubmission(id: string): Promise<{
  auto_review: { decision: string; mode: string; applied: string };
  reviewed_by: string | null;
}> {
  const result = await pool.query<{
    auto_review: { decision: string; mode: string; applied: string };
    reviewed_by: string | null;
  }>("SELECT auto_review, reviewed_by FROM campaign_submissions WHERE id = $1", [id]);
  const row = result.rows[0];
  if (!row) throw new Error("Campaign submission was not persisted.");
  return row;
}

beforeAll(async () => {
  pool = createPool(config);
  await resetDatabase(pool);
  await runMigrations(pool, resolve(process.cwd(), "migrations"));
  await runSeedFiles(pool, resolve(process.cwd(), "seeds"));
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  });
  const adminId = await insertTestAdmin(pool, {
    email: adminEmail,
    password: adminPassword,
    role: "super_admin"
  });
  adminToken = await insertAdminSession(pool, adminId);
});

afterAll(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
});

describe("campaign automatic review", () => {
  it("records shadow suggestions, then enforces only low-risk approvals and clear rejections", async () => {
    const now = Date.now();
    const invalidConfiguration = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: `AUTO_BAD_${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Invalid automatic review campaign",
        status: "draft",
        participationMode: "instant",
        autoReviewMode: "shadow",
        endsAt: new Date(now + 86_400_000).toISOString(),
        rewardPoints: 100,
        rules: {}
      }
    });
    expect(invalidConfiguration.statusCode).toBe(400);
    expect(invalidConfiguration.json().error.code).toBe(
      "campaign_auto_review_requires_manual_review"
    );

    const created = await app.inject({
      method: "POST",
      url: "/v1/admin/campaigns",
      headers: adminHeaders(),
      payload: {
        code: `AUTO_${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Automatic review integration campaign",
        description: "Automatic review integration test.",
        status: "active",
        category: "share",
        participationMode: "manual_review",
        evidenceRequired: true,
        autoReviewMode: "shadow",
        autoApproveMaxPoints: 1000,
        startsAt: new Date(now - 3_600_000).toISOString(),
        endsAt: new Date(now + 86_400_000).toISOString(),
        rewardPoints: 100,
        perUserLimit: 1,
        maxSubmissionsPerUser: 3,
        totalBudgetPoints: 100_000,
        rules: {}
      }
    });
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json().campaign).toMatchObject({
      autoReviewMode: "shadow",
      autoApproveMaxPoints: 1000
    });
    const catalog = await app.inject({ method: "GET", url: "/v1/catalog/campaigns" });
    expect(catalog.statusCode, catalog.body).toBe(200);
    const catalogCampaign = catalog
      .json()
      .items.find((item: { id: string }) => item.id === created.json().campaign.id);
    expect(catalogCampaign).toBeTruthy();
    expect(catalogCampaign).not.toHaveProperty("autoReviewMode");
    expect(catalogCampaign).not.toHaveProperty("autoApproveMaxPoints");
    const campaignId = created.json().campaign.id as string;

    const proofUrl = `https://example.com/auto-review/${randomUUID()}`;
    const shadowUser = await createEstablishedUser();
    const shadowSubmission = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/submissions`,
      headers: { ...bearer(shadowUser.token), "idempotency-key": randomUUID() },
      payload: {
        evidenceText: "Published a public post with a complete public proof link.",
        proofUrl
      }
    });
    expect(shadowSubmission.statusCode, shadowSubmission.body).toBe(201);
    expect(shadowSubmission.json().submission).toMatchObject({
      status: "pending",
      autoReview: null
    });
    expect(await storedSubmission(shadowSubmission.json().submission.id)).toMatchObject({
      auto_review: { decision: "approve", mode: "shadow", applied: "suggested" }
    });
    expect(await balanceOf(shadowUser.userId)).toBe(0n);

    const enforced = await app.inject({
      method: "PATCH",
      url: `/v1/admin/campaigns/${campaignId}`,
      headers: adminHeaders(),
      payload: { autoReviewMode: "enforce" }
    });
    expect(enforced.statusCode, enforced.body).toBe(200);

    const duplicateUser = await createEstablishedUser();
    const duplicate = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/submissions`,
      headers: { ...bearer(duplicateUser.token), "idempotency-key": randomUUID() },
      payload: {
        evidenceText: "Trying to reuse another account's public proof link.",
        proofUrl
      }
    });
    expect(duplicate.statusCode, duplicate.body).toBe(201);
    expect(duplicate.json().submission).toMatchObject({
      status: "rejected",
      autoReview: null
    });
    expect(await storedSubmission(duplicate.json().submission.id)).toMatchObject({
      auto_review: { decision: "reject", mode: "enforce", applied: "rejected" }
    });
    expect(await balanceOf(duplicateUser.userId)).toBe(0n);

    const cleanUser = await createEstablishedUser();
    const approved = await app.inject({
      method: "POST",
      url: `/v1/campaigns/${campaignId}/submissions`,
      headers: { ...bearer(cleanUser.token), "idempotency-key": randomUUID() },
      payload: {
        evidenceText: "Published a public post with a complete public proof link.",
        proofUrl: `https://example.com/auto-review/${randomUUID()}`
      }
    });
    expect(approved.statusCode, approved.body).toBe(201);
    expect(approved.json().submission).toMatchObject({
      status: "approved",
      autoReview: null
    });
    expect(await balanceOf(cleanUser.userId)).toBe(100n);

    const stored = await storedSubmission(approved.json().submission.id);
    expect(stored).toMatchObject({
      auto_review: { decision: "approve", mode: "enforce", applied: "approved" },
      reviewed_by: null
    });

    const reviewQueue = await app.inject({
      method: "GET",
      url: `/v1/admin/growth/submissions?campaignId=${campaignId}&limit=100`,
      headers: adminHeaders()
    });
    expect(reviewQueue.statusCode, reviewQueue.body).toBe(200);
    const reviewedItem = reviewQueue
      .json()
      .items.find((item: { id: string }) => item.id === approved.json().submission.id);
    expect(reviewedItem).toMatchObject({
      autoReview: { decision: "approve", mode: "enforce", applied: "approved" }
    });

    const audits = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs
       WHERE resource_type = 'campaign_submission'
         AND action IN ('campaign_submission.auto_approve', 'campaign_submission.auto_reject')
       ORDER BY created_at ASC`
    );
    expect(audits.rows.map((row) => row.action)).toEqual([
      "campaign_submission.auto_reject",
      "campaign_submission.auto_approve"
    ]);
  });
});
