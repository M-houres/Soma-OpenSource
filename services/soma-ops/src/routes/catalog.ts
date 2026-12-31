import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import type { AppConfig } from "../config.js";
import { hashToken } from "../lib/hash.js";
import { parseInput } from "../lib/errors.js";
import {
  serializedCampaign,
  serializedPackage,
  serializedPublicCaseProduct,
  serializedPublicModelPrice
} from "../lib/serialize.js";
import { assertSomaAvailable } from "../services/feature-gate.js";
import { getPublicInvite, recordInviteVisit } from "../services/invite-service.js";
import { getPaidSalesBlockers } from "../services/paid-sales-gate.js";

const inviteVisitSchema = z
  .object({
    code: z.string().trim().min(4).max(64),
    visitorKey: z.string().trim().min(16).max(128),
    referrer: z.string().trim().max(2048).optional(),
    channel: z
      .string()
      .trim()
      .regex(/^[a-z0-9_-]{1,64}$/u)
      .default("link")
  })
  .strict();

export async function registerCatalogRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { config, pool } = dependencies;

  app.get("/v1/catalog/packages", async () => {
    const blockers = await getPaidSalesBlockers(pool);
    if (blockers.length > 0) return { items: [] };
    const result = await pool.query(
      `SELECT * FROM credit_packages
       WHERE is_active = true AND metadata @> '{"paidSalesEnabled": true}'::jsonb
       ORDER BY sort_order ASC, price_cents ASC`
    );
    return { items: result.rows.map(serializedPackage) };
  });

  app.get("/v1/catalog/models", async () => {
    await assertSomaAvailable(pool);
    const result = await pool.query(
      `SELECT model_key, display_name, input_points_per_million,
              cached_input_points_per_million, output_points_per_million,
              cost_multiplier_bps, effective_at, metadata
       FROM model_prices
       WHERE is_active = true AND effective_at <= now()
       ORDER BY display_name ASC, model_key ASC`
    );
    const gateway = config.modelGateway;
    return {
      items: result.rows.map((row) => {
        const item = serializedPublicModelPrice(row);
        if (!gateway) return item;
        const advertised = item.maxOutputTokens;
        return {
          ...item,
          maxOutputTokens:
            typeof advertised === "number"
              ? Math.min(advertised, gateway.maxOutputTokens)
              : Math.min(gateway.defaultMaxOutputTokens, gateway.maxOutputTokens)
        };
      })
    };
  });

  app.get("/v1/catalog/cases", async () => {
    await assertSomaAvailable(pool, "caseStore");
    const result = await pool.query(
      `SELECT * FROM case_products
       WHERE is_active = true AND listing_status = 'published'
       ORDER BY sort_order ASC, created_at DESC`
    );
    return { items: result.rows.map(serializedPublicCaseProduct) };
  });

  app.get<{ Params: { caseId: string } }>("/v1/catalog/cases/:caseId", async (request, reply) => {
    await assertSomaAvailable(pool, "caseStore");
    const result = await pool.query(
      `SELECT * FROM case_products
       WHERE case_id = $1 AND is_active = true AND listing_status = 'published'`,
      [request.params.caseId]
    );
    if (!result.rows[0]) {
      return reply.code(404).send({
        error: { code: "case_not_found", message: "Case product not found.", details: null, requestId: request.id }
      });
    }
    return { case: serializedPublicCaseProduct(result.rows[0]) };
  });

  app.get("/v1/catalog/campaigns", async () => {
    await assertSomaAvailable(pool, "campaigns");
    const result = await pool.query(
      `SELECT c.*, p.title AS reward_case_title
       FROM campaigns c
       LEFT JOIN case_products p ON p.id = c.reward_case_product_id
       WHERE c.status = 'active' AND c.starts_at <= now() AND c.ends_at > now()
       ORDER BY c.priority DESC, c.ends_at ASC`
    );
    return {
      items: result.rows.map((row) => {
        const campaign = serializedCampaign(row);
        return {
          id: campaign.id,
          code: campaign.code,
          name: campaign.name,
          description: campaign.description,
          category: campaign.category,
          startsAt: campaign.startsAt,
          endsAt: campaign.endsAt,
          rewardPoints: campaign.rewardPoints,
          rewardTiers: campaign.rewardTiers,
          participationMode: campaign.participationMode,
          evidenceRequired: campaign.evidenceRequired,
          articleUrl: campaign.articleUrl ?? null,
          taskInstructions: campaign.taskInstructions,
          maxSubmissionsPerUser: campaign.maxSubmissionsPerUser,
          rewardCaseProductId: campaign.rewardCaseProductId,
          rewardCaseTitle: campaign.rewardCaseTitle,
          rewardCaseBudgetPoints: campaign.rewardCaseBudgetPoints,
          claimedBudgetPoints: campaign.claimedBudgetPoints,
          perUserLimit: campaign.perUserLimit,
          rules: campaign.rules
        };
      })
    };
  });

  app.get<{ Params: { id: string } }>("/v1/catalog/campaigns/:id", async (request, reply) => {
    await assertSomaAvailable(pool, "campaigns");
    const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
    const result = await pool.query(
      `SELECT c.*, p.title AS reward_case_title
       FROM campaigns c
       LEFT JOIN case_products p ON p.id = c.reward_case_product_id
       WHERE c.id = $1 AND c.status = 'active'
         AND c.starts_at <= now() AND c.ends_at > now()`,
      [params.id]
    );
    if (!result.rows[0]) {
      return reply.code(404).send({
        error: {
          code: "campaign_not_found",
          message: "Campaign not found.",
          details: null,
          requestId: request.id
        }
      });
    }
    const campaign = serializedCampaign(result.rows[0]);
    return {
      campaign: {
        id: campaign.id,
        code: campaign.code,
        name: campaign.name,
        description: campaign.description,
        category: campaign.category,
        startsAt: campaign.startsAt,
        endsAt: campaign.endsAt,
        rewardPoints: campaign.rewardPoints,
        rewardTiers: campaign.rewardTiers,
        participationMode: campaign.participationMode,
        evidenceRequired: campaign.evidenceRequired,
        articleUrl: campaign.articleUrl ?? null,
        taskInstructions: campaign.taskInstructions,
        maxSubmissionsPerUser: campaign.maxSubmissionsPerUser,
        rewardCaseProductId: campaign.rewardCaseProductId,
        rewardCaseTitle: campaign.rewardCaseTitle,
        rewardCaseBudgetPoints: campaign.rewardCaseBudgetPoints,
        claimedBudgetPoints: campaign.claimedBudgetPoints,
        perUserLimit: campaign.perUserLimit,
        rules: campaign.rules
      }
    };
  });

  app.get<{ Params: { code: string } }>("/v1/catalog/invites/:code", async (request) => {
    await assertSomaAvailable(pool, "invitations");
    const params = parseInput(
      z.object({ code: z.string().trim().min(4).max(64) }),
      request.params
    );
    return { invite: await getPublicInvite(pool, params.code) };
  });

  app.post(
    "/v1/growth/invite-visits",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request) => {
      await assertSomaAvailable(pool, "invitations");
      const input = parseInput(inviteVisitSchema, request.body ?? {});
      return recordInviteVisit(pool, {
        code: input.code,
        visitorKeyHash: hashToken(input.visitorKey),
        ipHash: request.ip ? hashToken(request.ip) : null,
        userAgentHash:
          typeof request.headers["user-agent"] === "string"
            ? hashToken(request.headers["user-agent"])
            : null,
        referrer: input.referrer ?? null,
        channel: input.channel
      });
    }
  );
}
