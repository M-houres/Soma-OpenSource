import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { AppError, parseInput } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";
import { executeAdminMutation } from "./admin-common.js";

const WINDOW_DAYS = 30;

interface UsageSummaryRow {
  usage_calls: string;
  charged_points: string;
  trial_points_charged: string;
  non_trial_points_charged: string;
}

interface CostSummaryRow {
  event_type: string;
  cost_micros: string;
  event_count: string;
}

interface CoverageRow {
  usage_calls: string;
  usage_calls_with_cost: string;
}

interface SettlementHealthRow {
  pending_count: string;
  pending_without_usage_count: string;
  oldest_pending_age_seconds: string | null;
}

interface CashBreakdownRow {
  credit_package_revenue_cents: string;
  case_product_revenue_cents: string;
  credit_package_refunded_cents: string;
  case_product_refunded_cents: string;
}

interface ModelRow {
  model_key: string;
  usage_calls: string;
  charged_points: string;
  trial_points_charged: string;
  non_trial_points_charged: string;
  provider_cost_micros: string;
  usage_calls_without_cost: string;
}

interface PendingSettlementRow {
  id: string;
  user_id: string;
  phone: string;
  model_key: string;
  reserved_points: string;
  actual_input_tokens: string | null;
  actual_cached_input_tokens: string | null;
  actual_output_tokens: string | null;
  settlement_error: string | null;
  settlement_attempts: number;
  settlement_next_attempt_at: Date | null;
  provider_request_id: string | null;
  expires_at: Date;
  created_at: Date;
  updated_at: Date;
}

function asBigInt(value: string | undefined | null): bigint {
  return BigInt(value ?? "0");
}

function safeNumber(value: bigint, field: string): number {
  return toSafeNumber(value, field);
}

function ratioBps(numerator: bigint, denominator: bigint): number | null {
  if (denominator <= 0n) return null;
  return safeNumber((numerator * 10_000n) / denominator, "ratioBps");
}

export async function registerAdminModelEconomicsRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool } = dependencies;
  const adminAuth = createAdminAuthHook(dependencies.services.adminAuthService);

  app.get("/v1/admin/model-economics", { preHandler: adminAuth }, async () => {
    const [
      usageResult,
      costResult,
      coverageResult,
      cashResult,
      modelsResult,
      settlementResult,
      reconciliationResult
    ] =
      await Promise.all([
      pool.query<UsageSummaryRow>(`
        SELECT
          count(*)::text AS usage_calls,
          COALESCE(sum(charged_points), 0)::text AS charged_points,
          COALESCE(sum(trial_points_charged), 0)::text AS trial_points_charged,
          COALESCE(sum(charged_points - trial_points_charged), 0)::text AS non_trial_points_charged
        FROM usage_records
        WHERE created_at >= now() - make_interval(days => $1)
      `, [WINDOW_DAYS]),
      pool.query<CostSummaryRow>(`
        SELECT event_type, COALESCE(sum(cost_micros), 0)::text AS cost_micros,
               count(*)::text AS event_count
        FROM cost_events
        WHERE occurred_at >= now() - make_interval(days => $1)
        GROUP BY event_type
        ORDER BY event_type
      `, [WINDOW_DAYS]),
      pool.query<CoverageRow>(`
        SELECT count(*)::text AS usage_calls,
               count(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM cost_events ce
                 WHERE ce.usage_id = u.id AND ce.event_type = 'provider_usage'
               ))::text AS usage_calls_with_cost
        FROM usage_records u
        WHERE u.created_at >= now() - make_interval(days => $1)
      `, [WINDOW_DAYS]),
      pool.query<CashBreakdownRow>(`
        SELECT
          COALESCE((
            SELECT sum(o.amount_cents)
            FROM orders o
            WHERE o.kind = 'credit_package'
              AND o.status IN ('paid', 'refund_review', 'refunded')
              AND o.paid_at >= now() - make_interval(days => $1)
          ), 0)::text AS credit_package_revenue_cents,
          COALESCE((
            SELECT sum(o.amount_cents)
            FROM orders o
            WHERE o.kind = 'case_product'
              AND o.status IN ('paid', 'refund_review', 'refunded')
              AND o.paid_at >= now() - make_interval(days => $1)
          ), 0)::text AS case_product_revenue_cents,
          (COALESCE((
            SELECT sum(r.refund_amount_cents)
            FROM order_refunds r
            JOIN orders o ON o.id = r.order_id
            WHERE o.kind = 'credit_package'
              AND r.created_at >= now() - make_interval(days => $1)
          ), 0)
          + COALESCE((
            SELECT sum(COALESCE(NULLIF(o.refunded_amount_cents, 0), o.amount_cents))
            FROM orders o
            WHERE o.kind = 'credit_package'
              AND o.status = 'refunded'
              AND COALESCE(o.refunded_at, o.paid_at) >= now() - make_interval(days => $1)
              AND NOT EXISTS (SELECT 1 FROM order_refunds r WHERE r.order_id = o.id)
          ), 0))::text AS credit_package_refunded_cents,
          (COALESCE((
            SELECT sum(r.refund_amount_cents)
            FROM order_refunds r
            JOIN orders o ON o.id = r.order_id
            WHERE o.kind = 'case_product'
              AND r.created_at >= now() - make_interval(days => $1)
          ), 0)
          + COALESCE((
            SELECT sum(COALESCE(NULLIF(o.refunded_amount_cents, 0), o.amount_cents))
            FROM orders o
            WHERE o.kind = 'case_product'
              AND o.status = 'refunded'
              AND COALESCE(o.refunded_at, o.paid_at) >= now() - make_interval(days => $1)
              AND NOT EXISTS (SELECT 1 FROM order_refunds r WHERE r.order_id = o.id)
          ), 0))::text AS case_product_refunded_cents
      `, [WINDOW_DAYS]),
      pool.query<ModelRow>(`
        WITH usage AS (
          SELECT u.model_key,
                 count(*)::bigint AS usage_calls,
                 COALESCE(sum(u.charged_points), 0)::bigint AS charged_points,
                 COALESCE(sum(u.trial_points_charged), 0)::bigint AS trial_points_charged,
                 COALESCE(sum(u.charged_points - u.trial_points_charged), 0)::bigint AS non_trial_points_charged,
                 count(*) FILTER (WHERE NOT EXISTS (
                   SELECT 1 FROM cost_events ce
                   WHERE ce.usage_id = u.id AND ce.event_type = 'provider_usage'
                 ))::bigint AS usage_calls_without_cost
          FROM usage_records u
          WHERE u.created_at >= now() - make_interval(days => $1)
          GROUP BY u.model_key
        ), costs AS (
          SELECT model_key, COALESCE(sum(cost_micros), 0)::bigint AS provider_cost_micros
          FROM cost_events
          WHERE event_type = 'provider_usage'
            AND occurred_at >= now() - make_interval(days => $1)
          GROUP BY model_key
        )
        SELECT COALESCE(u.model_key, c.model_key) AS model_key,
               COALESCE(u.usage_calls, 0)::text AS usage_calls,
               COALESCE(u.charged_points, 0)::text AS charged_points,
               COALESCE(u.trial_points_charged, 0)::text AS trial_points_charged,
               COALESCE(u.non_trial_points_charged, 0)::text AS non_trial_points_charged,
               COALESCE(c.provider_cost_micros, 0)::text AS provider_cost_micros,
               COALESCE(u.usage_calls_without_cost, 0)::text AS usage_calls_without_cost
        FROM usage u
        FULL OUTER JOIN costs c ON c.model_key = u.model_key
        ORDER BY charged_points DESC, model_key ASC
        LIMIT 100
      `, [WINDOW_DAYS]),
      pool.query<SettlementHealthRow>(`
        SELECT
          count(*) FILTER (WHERE status = 'pending_settlement')::text AS pending_count,
          count(*) FILTER (
            WHERE status = 'pending_settlement'
              AND (actual_input_tokens IS NULL
                   OR actual_cached_input_tokens IS NULL
                   OR actual_output_tokens IS NULL)
          )::text AS pending_without_usage_count,
          floor(EXTRACT(EPOCH FROM now() - min(created_at) FILTER (
            WHERE status = 'pending_settlement'
          )))::text AS oldest_pending_age_seconds
        FROM usage_reservations
      `),
      pool.query<{
        id: string;
        reconciliation_date: string;
        timezone: string;
        trigger: string;
        status: string;
        summary: Record<string, unknown>;
        findings: Array<Record<string, unknown>>;
        checked_at: Date;
      }>(`
        SELECT id, reconciliation_date::text AS reconciliation_date, timezone, trigger,
               status, summary, findings, checked_at
        FROM billing_reconciliation_runs
        ORDER BY reconciliation_date DESC, checked_at DESC
        LIMIT 7
      `)
    ]);

    const usage = usageResult.rows[0];
    const cash = cashResult.rows[0];
    const coverage = coverageResult.rows[0];
    const settlementHealth = settlementResult.rows[0];
    const reconciliationRuns = reconciliationResult.rows.map((row) => ({
      id: row.id,
      reconciliationDate: row.reconciliation_date,
      timezone: row.timezone,
      trigger: row.trigger,
      status: row.status,
      summary: row.summary,
      findings: row.findings,
      checkedAt: row.checked_at
    }));
    const chargedPoints = asBigInt(usage?.charged_points);
    const trialPointsCharged = asBigInt(usage?.trial_points_charged);
    const nonTrialPointsCharged = asBigInt(usage?.non_trial_points_charged);
    const usageCalls = asBigInt(coverage?.usage_calls);
    const usageCallsWithCost = asBigInt(coverage?.usage_calls_with_cost);
    const usageCallsWithoutCost = usageCalls > usageCallsWithCost ? usageCalls - usageCallsWithCost : 0n;

    const costsByType = costResult.rows.map((row) => ({
      eventType: row.event_type,
      costMicros: safeNumber(asBigInt(row.cost_micros), "costMicros"),
      eventCount: safeNumber(asBigInt(row.event_count), "eventCount")
    }));
    const providerCostMicros = asBigInt(
      costResult.rows.find((row) => row.event_type === "provider_usage")?.cost_micros
    );
    const totalCostMicros = costResult.rows.reduce(
      (total, row) => total + asBigInt(row.cost_micros),
      0n
    );
    const otherOperatingMicros = totalCostMicros > providerCostMicros
      ? totalCostMicros - providerCostMicros
      : 0n;

    const creditPackageRevenueCents = asBigInt(cash?.credit_package_revenue_cents);
    const caseProductRevenueCents = asBigInt(cash?.case_product_revenue_cents);
    const grossRevenueCents = creditPackageRevenueCents + caseProductRevenueCents;
    const refundedCents =
      asBigInt(cash?.credit_package_refunded_cents) + asBigInt(cash?.case_product_refunded_cents);
    const netRevenueCents = grossRevenueCents - refundedCents;
    const revenueMicros = netRevenueCents * 10_000n;
    const contributionMicros = revenueMicros - totalCostMicros;
    const contributionMarginBps = ratioBps(contributionMicros, revenueMicros);
    const costCoverageBps = ratioBps(usageCallsWithCost, usageCalls);
    const coverageStatus = usageCalls === 0n
      ? "no_usage"
      : usageCallsWithoutCost > 0n
        ? "partial"
        : "complete";

    const models = modelsResult.rows.map((row) => {
      const rowUsageCalls = asBigInt(row.usage_calls);
      const rowWithoutCost = asBigInt(row.usage_calls_without_cost);
      return {
        modelKey: row.model_key,
        usageCalls: safeNumber(rowUsageCalls, "usageCalls"),
        chargedPoints: safeNumber(asBigInt(row.charged_points), "chargedPoints"),
        trialPointsCharged: safeNumber(asBigInt(row.trial_points_charged), "trialPointsCharged"),
        nonTrialPointsCharged: safeNumber(
          asBigInt(row.non_trial_points_charged),
          "nonTrialPointsCharged"
        ),
        providerCostMicros: safeNumber(asBigInt(row.provider_cost_micros), "providerCostMicros"),
        usageCallsWithCost: safeNumber(
          rowUsageCalls > rowWithoutCost ? rowUsageCalls - rowWithoutCost : 0n,
          "usageCallsWithCost"
        ),
        usageCallsWithoutCost: safeNumber(rowWithoutCost, "usageCallsWithoutCost"),
        costCoverageBps: ratioBps(
          rowUsageCalls > rowWithoutCost ? rowUsageCalls - rowWithoutCost : 0n,
          rowUsageCalls
        )
      };
    });

    return {
      windowDays: WINDOW_DAYS,
      generatedAt: new Date().toISOString(),
      runtime: dependencies.services.modelGatewayService.status(),
      cash: {
        grossRevenueCents: safeNumber(grossRevenueCents, "grossRevenueCents"),
        refundedCents: safeNumber(refundedCents, "refundedCents"),
        netRevenueCents: safeNumber(netRevenueCents, "netRevenueCents"),
        creditPackageRevenueCents: safeNumber(creditPackageRevenueCents, "creditPackageRevenueCents"),
        caseProductRevenueCents: safeNumber(caseProductRevenueCents, "caseProductRevenueCents")
      },
      points: {
        chargedPoints: safeNumber(chargedPoints, "chargedPoints"),
        nonTrialPointsCharged: safeNumber(nonTrialPointsCharged, "nonTrialPointsCharged"),
        trialPointsCharged: safeNumber(trialPointsCharged, "trialPointsCharged")
      },
      costs: {
        providerUsageMicros: safeNumber(providerCostMicros, "providerUsageMicros"),
        otherOperatingMicros: safeNumber(otherOperatingMicros, "otherOperatingMicros"),
        totalMicros: safeNumber(totalCostMicros, "totalMicros"),
        byType: costsByType
      },
      coverage: {
        usageCalls: safeNumber(usageCalls, "usageCalls"),
        usageCallsWithCost: safeNumber(usageCallsWithCost, "usageCallsWithCost"),
        usageCallsWithoutCost: safeNumber(usageCallsWithoutCost, "usageCallsWithoutCost"),
        costCoverageBps,
        status: coverageStatus
      },
      margin: {
        contributionMicros: safeNumber(contributionMicros, "contributionMicros"),
        contributionMarginBps,
        status: coverageStatus === "partial" ? "partial_cost_coverage" : "recorded_cost_basis"
      },
      settlements: {
        pending: safeNumber(asBigInt(settlementHealth?.pending_count), "pendingSettlements"),
        pendingWithoutUsage: safeNumber(
          asBigInt(settlementHealth?.pending_without_usage_count),
          "pendingSettlementsWithoutUsage"
        ),
        oldestPendingAgeSeconds: settlementHealth?.oldest_pending_age_seconds
          ? safeNumber(
              BigInt(settlementHealth.oldest_pending_age_seconds),
              "oldestPendingSettlementAgeSeconds"
            )
          : null
      },
      reconciliation: {
        latest: reconciliationRuns[0] ?? null,
        recent: reconciliationRuns
      },
      models
    };
  });

  app.get("/v1/admin/settlements", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(
      z.object({
        limit: z.coerce.number().int().min(1).max(200).default(50),
        offset: z.coerce.number().int().min(0).default(0)
      }),
      request.query
    );
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM usage_reservations WHERE status = 'pending_settlement'"
      ),
      pool.query<PendingSettlementRow>(
        `SELECT r.id, r.user_id, u.phone, r.model_key, r.reserved_points,
                r.actual_input_tokens, r.actual_cached_input_tokens, r.actual_output_tokens,
                r.settlement_error, r.settlement_attempts, r.settlement_next_attempt_at,
                r.provider_request_id, r.expires_at, r.created_at, r.updated_at
         FROM usage_reservations r
         JOIN users u ON u.id = r.user_id
         WHERE r.status = 'pending_settlement'
         ORDER BY r.created_at ASC
         LIMIT $1 OFFSET $2`,
        [query.limit, query.offset]
      )
    ]);
    return {
      items: rows.rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        phone: row.phone,
        modelKey: row.model_key,
        reservedPoints: safeNumber(asBigInt(row.reserved_points), "reservedPoints"),
        recordedInputTokens:
          row.actual_input_tokens === null
            ? null
            : safeNumber(asBigInt(row.actual_input_tokens), "recordedInputTokens"),
        recordedCachedInputTokens:
          row.actual_cached_input_tokens === null
            ? null
            : safeNumber(asBigInt(row.actual_cached_input_tokens), "recordedCachedInputTokens"),
        recordedOutputTokens:
          row.actual_output_tokens === null
            ? null
            : safeNumber(asBigInt(row.actual_output_tokens), "recordedOutputTokens"),
        settlementError: row.settlement_error,
        settlementAttempts: row.settlement_attempts,
        settlementNextAttemptAt: row.settlement_next_attempt_at,
        providerRequestId: row.provider_request_id,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      })),
      total: Number(countResult.rows[0]?.count ?? "0"),
      ...query
    };
  });

  app.post<{ Params: { id: string } }>(
    "/v1/admin/settlements/:id/settle",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(
        z.object({
          inputTokens: z.number().int().nonnegative(),
          cachedInputTokens: z.number().int().nonnegative().default(0),
          outputTokens: z.number().int().nonnegative(),
          providerRequestId: z.string().trim().min(1).max(256).optional(),
          reason: z.string().trim().min(5).max(500)
        }),
        request.body
      );
      const response = await executeAdminMutation(
        request,
        pool,
        async (client, context) => {
          const reservation = await client.query<{ user_id: string; status: string }>(
            "SELECT user_id, status FROM usage_reservations WHERE id = $1 FOR UPDATE",
            [params.id]
          );
          const row = reservation.rows[0];
          if (!row) throw new AppError(404, "reservation_not_found", "Usage reservation not found.");
          const settlement = await dependencies.services.modelUsageService.adminSettlePendingWithClient(
            client,
            {
              userId: row.user_id,
              reservationId: params.id,
              inputTokens: BigInt(input.inputTokens),
              cachedInputTokens: BigInt(input.cachedInputTokens),
              outputTokens: BigInt(input.outputTokens),
              providerRequestId: input.providerRequestId ?? null,
              idempotencyKey: `admin:${context.idempotencyKey}`
            }
          );
          return {
            statusCode: 200,
            body: settlement,
            resourceId: params.id,
            audit: {
              action: "usage_reservation.manual_settle",
              resourceType: "usage_reservation",
              before: { status: row.status },
              after: { status: "settled" },
              metadata: {
                reason: input.reason,
                inputTokens: input.inputTokens,
                cachedInputTokens: input.cachedInputTokens,
                outputTokens: input.outputTokens
              }
            }
          };
        }
      );
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/v1/admin/settlements/:id/write-off",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(
        z.object({ reason: z.string().trim().min(5).max(500) }),
        request.body
      );
      const response = await executeAdminMutation(
        request,
        pool,
        async (client) => {
          const reservation = await client.query<{ user_id: string; status: string }>(
            "SELECT user_id, status FROM usage_reservations WHERE id = $1 FOR UPDATE",
            [params.id]
          );
          const row = reservation.rows[0];
          if (!row) throw new AppError(404, "reservation_not_found", "Usage reservation not found.");
          const released = await dependencies.services.modelUsageService.writeOffPendingSettlementWithClient(
            client,
            { userId: row.user_id, reservationId: params.id, reason: input.reason }
          );
          return {
            statusCode: 200,
            body: released,
            resourceId: params.id,
            audit: {
              action: "usage_reservation.write_off",
              resourceType: "usage_reservation",
              before: { status: row.status },
              after: { status: "released" },
              metadata: { reason: input.reason }
            }
          };
        }
      );
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.post(
    "/v1/admin/billing-reconciliation/run",
    { preHandler: adminAuth },
    async (request, reply) => {
      const response = await executeAdminMutation(request, pool, async () => {
        const run = await dependencies.services.billingReconciliationService.run({
          trigger: "manual"
        });
        return {
          statusCode: 200,
          body: { reconciliation: run },
          resourceId: run.id,
          audit: {
            action: "billing_reconciliation.run",
            resourceType: "billing_reconciliation",
            resourceId: run.id,
            after: {
              reconciliationDate: run.reconciliationDate,
              status: run.status,
              findings: run.findings.map((finding) => ({
                id: finding.id,
                severity: finding.severity,
                count: finding.count
              }))
            }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
