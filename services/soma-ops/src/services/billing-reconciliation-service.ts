import type pg from "pg";
import { toSafeNumber } from "../lib/money.js";
import type { OpsAlertEvent, OpsAlertDispatchResult } from "../monitoring/ops-alerting.js";

export const BILLING_RECONCILIATION_TIMEZONE = "Asia/Shanghai";

export type BillingReconciliationStatus = "healthy" | "warning" | "critical";
export type BillingReconciliationTrigger = "scheduled" | "manual" | "startup";
export type BillingFindingSeverity = "warning" | "critical";

export interface BillingReconciliationFinding {
  id: string;
  severity: BillingFindingSeverity;
  title: string;
  message: string;
  count: number;
  deltaPoints: number | null;
  deltaMicros?: number | null;
}

export interface BillingReconciliationRun {
  id: string;
  reconciliationDate: string;
  timezone: string;
  trigger: BillingReconciliationTrigger;
  status: BillingReconciliationStatus;
  summary: Record<string, unknown>;
  findings: BillingReconciliationFinding[];
  checkedAt: Date;
}

export interface BillingReconciliationServiceOptions {
  now?: () => Date;
  alert?: (event: OpsAlertEvent) => Promise<OpsAlertDispatchResult>;
  repeatMs?: number;
}

interface CountDeltaRow {
  mismatch_count: string;
  delta_points: string | null;
}

interface CountPointsRow {
  mismatch_count: string;
  delta_points: string | null;
}

interface DailyMetricsRow {
  usage_calls: string;
  charged_points: string;
  trial_points_charged: string;
  provider_cost_micros: string;
  gross_cash_cents: string;
  refund_cents: string;
}

function asBigInt(value: string | null | undefined): bigint {
  return BigInt(value ?? "0");
}

function safeNumber(value: bigint, field: string): number {
  return toSafeNumber(value, field);
}

export function reconciliationDateInTimeZone(
  now: Date,
  timeZone: string = BILLING_RECONCILIATION_TIMEZONE
): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export async function collectBillingReconciliationFindings(
  pool: pg.Pool,
  input: { date: string; timeZone?: string }
): Promise<{
  findings: BillingReconciliationFinding[];
  summary: Record<string, unknown>;
}> {
  const timeZone = input.timeZone ?? BILLING_RECONCILIATION_TIMEZONE;
  const windowStart = "($1::date::timestamp AT TIME ZONE $2)";
  const windowEnd = "(($1::date + 1)::timestamp AT TIME ZONE $2)";
  const [
    accountLedger,
    usageLedger,
    settledWithoutUsage,
    usageWithoutSettledReservation,
    paidOrderWithoutRecharge,
    refundLedger,
    outstandingHold,
    staleSettlements,
    missingProviderCost,
    dailyMetrics,
    negativeAccounts
  ] = await Promise.all([
    pool.query<CountDeltaRow>(
      `WITH ledger AS (
         SELECT user_id, COALESCE(sum(amount), 0)::bigint AS ledger_sum
         FROM credit_ledger
         GROUP BY user_id
       )
       SELECT count(*) FILTER (
                WHERE account.balance <> COALESCE(ledger.ledger_sum, 0)
              )::text AS mismatch_count,
              COALESCE(sum(account.balance - COALESCE(ledger.ledger_sum, 0)), 0)::text AS delta_points
       FROM credit_accounts account
       LEFT JOIN ledger ON ledger.user_id = account.user_id`
    ),
    pool.query<CountDeltaRow>(
      `WITH ledger AS (
         SELECT reference_id, COALESCE(sum(-amount), 0)::bigint AS charged_points
         FROM credit_ledger
         WHERE reference_type = 'usage' AND entry_type = 'usage_charge'
         GROUP BY reference_id
       )
       SELECT count(*) FILTER (
                WHERE usage.charged_points <> COALESCE(ledger.charged_points, 0)
              )::text AS mismatch_count,
              COALESCE(sum(usage.charged_points - COALESCE(ledger.charged_points, 0)), 0)::text
                AS delta_points
       FROM usage_records usage
       LEFT JOIN ledger ON ledger.reference_id = usage.id::text`
    ),
    pool.query<{ mismatch_count: string }>(
      `SELECT count(*)::text AS mismatch_count
       FROM usage_reservations reservation
       LEFT JOIN usage_records usage ON usage.reservation_id = reservation.id
       WHERE reservation.status = 'settled' AND usage.id IS NULL`
    ),
    pool.query<{ mismatch_count: string }>(
      `SELECT count(*)::text AS mismatch_count
       FROM usage_records usage
       JOIN usage_reservations reservation ON reservation.id = usage.reservation_id
       WHERE reservation.status <> 'settled'`
    ),
    pool.query<CountPointsRow>(
      `SELECT count(*)::text AS mismatch_count,
              COALESCE(sum(order_row.points_granted), 0)::text AS delta_points
       FROM orders order_row
       WHERE order_row.kind = 'credit_package'
         AND order_row.status IN ('paid', 'refund_review', 'refunded')
         AND order_row.points_granted > 0
         AND NOT EXISTS (
           SELECT 1 FROM credit_ledger ledger
           WHERE ledger.reference_type = 'order'
             AND ledger.reference_id = order_row.id::text
             AND ledger.entry_type = 'recharge'
             AND ledger.amount = order_row.points_granted
         )`
    ),
    pool.query<CountDeltaRow>(
      `WITH ledger AS (
         SELECT reference_id, COALESCE(sum(-amount), 0)::bigint AS reversed_points
         FROM credit_ledger
         WHERE reference_type = 'order_refund' AND entry_type = 'refund_reversal'
         GROUP BY reference_id
       )
       SELECT count(*) FILTER (
                WHERE refund.reversed_points <> COALESCE(ledger.reversed_points, 0)
              )::text AS mismatch_count,
              COALESCE(sum(refund.reversed_points - COALESCE(ledger.reversed_points, 0)), 0)::text
                AS delta_points
       FROM order_refunds refund
       LEFT JOIN ledger ON ledger.reference_id = refund.id::text`
    ),
    pool.query<CountDeltaRow>(
      `SELECT count(*) FILTER (
                WHERE account.outstanding_points <> COALESCE(refunds.outstanding_points, 0)
              )::text AS mismatch_count,
              COALESCE(sum(account.outstanding_points - COALESCE(refunds.outstanding_points, 0)), 0)::text
                AS delta_points
       FROM credit_accounts account
       LEFT JOIN LATERAL (
         SELECT COALESCE(sum(outstanding_points), 0)::bigint AS outstanding_points
         FROM order_refunds
         WHERE user_id = account.user_id
           AND outstanding_points > 0
           AND resolved_at IS NULL
       ) refunds ON true`
    ),
    pool.query<{ mismatch_count: string; delta_points: string }>(
      `SELECT count(*)::text AS mismatch_count,
              COALESCE(sum(reserved_points), 0)::text AS delta_points
       FROM usage_reservations
       WHERE status = 'pending_settlement'
         AND created_at < now() - interval '1 hour'`,
      []
    ),
    pool.query<{ mismatch_count: string }>(
      `SELECT count(*)::text AS mismatch_count
       FROM usage_records usage
       WHERE usage.created_at >= ${windowStart} - interval '30 days'
         AND usage.created_at < ${windowEnd}
         AND NOT EXISTS (
           SELECT 1 FROM cost_events cost
           WHERE cost.usage_id = usage.id AND cost.event_type = 'provider_usage'
         )`,
      [input.date, timeZone]
    ),
    pool.query<DailyMetricsRow>(
      `WITH usage AS (
         SELECT count(*)::bigint AS usage_calls,
                COALESCE(sum(charged_points), 0)::bigint AS charged_points,
                COALESCE(sum(trial_points_charged), 0)::bigint AS trial_points_charged
         FROM usage_records
         WHERE created_at >= ${windowStart} AND created_at < ${windowEnd}
       ), provider_cost AS (
         SELECT COALESCE(sum(cost_micros), 0)::bigint AS provider_cost_micros
         FROM cost_events
         WHERE event_type = 'provider_usage'
           AND occurred_at >= ${windowStart} AND occurred_at < ${windowEnd}
       ), cash AS (
         SELECT COALESCE(sum(amount_cents), 0)::bigint AS gross_cash_cents
         FROM orders
         WHERE status IN ('paid', 'refund_review', 'refunded')
           AND paid_at >= ${windowStart} AND paid_at < ${windowEnd}
       ), refunds AS (
         SELECT COALESCE(sum(refund_amount_cents), 0)::bigint AS refund_cents
         FROM order_refunds
         WHERE created_at >= ${windowStart} AND created_at < ${windowEnd}
       )
       SELECT usage.usage_calls::text, usage.charged_points::text,
              usage.trial_points_charged::text, provider_cost.provider_cost_micros::text,
              cash.gross_cash_cents::text, refunds.refund_cents::text
       FROM usage, provider_cost, cash, refunds`,
      [input.date, timeZone]
    ),
    pool.query<CountDeltaRow>(
      `SELECT count(*)::text AS mismatch_count,
              COALESCE(sum(-balance), 0)::text AS delta_points
       FROM credit_accounts
       WHERE balance < 0`
    )
  ]);

  const findings: BillingReconciliationFinding[] = [];
  const addFinding = (
    finding: Omit<BillingReconciliationFinding, "count"> & { count: bigint }
  ): void => {
    if (finding.count <= 0n) return;
    findings.push({ ...finding, count: safeNumber(finding.count, `${finding.id}Count`) });
  };

  const accountMismatch = asBigInt(accountLedger.rows[0]?.mismatch_count);
  const accountDelta = asBigInt(accountLedger.rows[0]?.delta_points);
  addFinding({
    id: "account_ledger_balance",
    severity: "critical",
    title: "Account balance does not equal the append-only ledger",
    message: "One or more credit_accounts balances differ from the sum of their credit_ledger rows.",
    count: accountMismatch,
    deltaPoints: safeNumber(accountDelta, "accountLedgerDeltaPoints")
  });

  const usageMismatch = asBigInt(usageLedger.rows[0]?.mismatch_count);
  const usageDelta = asBigInt(usageLedger.rows[0]?.delta_points);
  addFinding({
    id: "usage_ledger_charge",
    severity: "critical",
    title: "Usage charge does not match its ledger entry",
    message: "One or more usage_records charged_points values differ from their usage_charge ledger amount.",
    count: usageMismatch,
    deltaPoints: safeNumber(usageDelta, "usageLedgerDeltaPoints")
  });

  addFinding({
    id: "settled_reservation_without_usage",
    severity: "critical",
    title: "Settled reservation has no usage record",
    message: "A reservation was marked settled without the usage fact required to justify the charge.",
    count: asBigInt(settledWithoutUsage.rows[0]?.mismatch_count),
    deltaPoints: null
  });

  addFinding({
    id: "usage_reservation_not_settled",
    severity: "critical",
    title: "Usage record belongs to a non-settled reservation",
    message: "A usage fact exists while its reservation is still reserved, in flight, pending or released.",
    count: asBigInt(usageWithoutSettledReservation.rows[0]?.mismatch_count),
    deltaPoints: null
  });

  const missingRecharge = asBigInt(paidOrderWithoutRecharge.rows[0]?.mismatch_count);
  const missingRechargePoints = asBigInt(paidOrderWithoutRecharge.rows[0]?.delta_points);
  addFinding({
    id: "paid_credit_order_without_recharge",
    severity: "critical",
    title: "Paid credit order has no matching recharge",
    message: "A paid credit-package order is missing its recharge ledger entry or the amount differs.",
    count: missingRecharge,
    deltaPoints: safeNumber(missingRechargePoints, "missingRechargePoints")
  });

  const refundMismatch = asBigInt(refundLedger.rows[0]?.mismatch_count);
  const refundDelta = asBigInt(refundLedger.rows[0]?.delta_points);
  addFinding({
    id: "refund_reversal_ledger",
    severity: "critical",
    title: "Refund reversal does not match its ledger entry",
    message: "One or more order_refunds reversed_points values differ from refund_reversal ledger entries.",
    count: refundMismatch,
    deltaPoints: safeNumber(refundDelta, "refundLedgerDeltaPoints")
  });

  const holdMismatch = asBigInt(outstandingHold.rows[0]?.mismatch_count);
  const holdDelta = asBigInt(outstandingHold.rows[0]?.delta_points);
  addFinding({
    id: "outstanding_hold_mismatch",
    severity: "critical",
    title: "Account billing hold does not match unresolved refunds",
    message: "credit_accounts.outstanding_points differs from unresolved order_refunds.outstanding_points.",
    count: holdMismatch,
    deltaPoints: safeNumber(holdDelta, "outstandingHoldDeltaPoints")
  });

  addFinding({
    id: "stale_pending_settlements",
    severity: "warning",
    title: "Completed model calls are still pending settlement",
    message: "One or more completed calls have been pending settlement for more than one hour.",
    count: asBigInt(staleSettlements.rows[0]?.mismatch_count),
    deltaPoints: safeNumber(asBigInt(staleSettlements.rows[0]?.delta_points), "staleSettlementPoints")
  });

  addFinding({
    id: "usage_missing_provider_cost",
    severity: "warning",
    title: "Usage records are missing provider cost",
    message: "Recent billable calls have no provider_usage cost event, so gross margin is incomplete.",
    count: asBigInt(missingProviderCost.rows[0]?.mismatch_count),
    deltaPoints: null
  });

  const daily = dailyMetrics.rows[0];
  const negativeBalanceAccounts = asBigInt(negativeAccounts.rows[0]?.mismatch_count);
  const negativeBalancePoints = asBigInt(negativeAccounts.rows[0]?.delta_points);
  const summary = {
    date: input.date,
    timezone: timeZone,
    daily: {
      usageCalls: safeNumber(asBigInt(daily?.usage_calls), "dailyUsageCalls"),
      chargedPoints: safeNumber(asBigInt(daily?.charged_points), "dailyChargedPoints"),
      trialPointsCharged: safeNumber(
        asBigInt(daily?.trial_points_charged),
        "dailyTrialPointsCharged"
      ),
      providerCostMicros: safeNumber(
        asBigInt(daily?.provider_cost_micros),
        "dailyProviderCostMicros"
      ),
      grossCashCents: safeNumber(asBigInt(daily?.gross_cash_cents), "dailyGrossCashCents"),
      refundCents: safeNumber(asBigInt(daily?.refund_cents), "dailyRefundCents")
    },
    negativeBalanceAccounts: safeNumber(negativeBalanceAccounts, "negativeBalanceAccounts"),
    negativeBalancePoints: safeNumber(negativeBalancePoints, "negativeBalancePoints"),
    criticalFindings: findings.filter((finding) => finding.severity === "critical").length,
    warningFindings: findings.filter((finding) => finding.severity === "warning").length
  };
  return { findings, summary };
}

export function reconciliationStatusFor(
  findings: BillingReconciliationFinding[]
): BillingReconciliationStatus {
  if (findings.some((finding) => finding.severity === "critical")) return "critical";
  if (findings.length > 0) return "warning";
  return "healthy";
}

export class BillingReconciliationService {
  private firing = false;
  private lastAlertedAt = 0;
  private lastSeverity: BillingFindingSeverity | null = null;
  private readonly now: () => Date;

  constructor(
    private readonly pool: pg.Pool,
    private readonly options: BillingReconciliationServiceOptions = {}
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async run(input: {
    date?: string;
    trigger: BillingReconciliationTrigger;
    notify?: boolean;
  }): Promise<BillingReconciliationRun> {
    const date = input.date ?? reconciliationDateInTimeZone(this.now());
    const { findings, summary } = await collectBillingReconciliationFindings(this.pool, { date });
    const status = reconciliationStatusFor(findings);
    const result = await this.pool.query<{
      id: string;
      reconciliation_date: string | Date;
      timezone: string;
      trigger: BillingReconciliationTrigger;
      status: BillingReconciliationStatus;
      summary: Record<string, unknown>;
      findings: BillingReconciliationFinding[];
      checked_at: Date;
    }>(
      `INSERT INTO billing_reconciliation_runs (
         reconciliation_date, timezone, trigger, status, summary, findings
       ) VALUES ($1::date, $2, $3, $4, $5::jsonb, $6::jsonb)
       RETURNING id, reconciliation_date::text AS reconciliation_date, timezone, trigger,
                 status, summary, findings, checked_at`,
      [
        date,
        BILLING_RECONCILIATION_TIMEZONE,
        input.trigger,
        status,
        JSON.stringify(summary),
        JSON.stringify(findings)
      ]
    );
    const row = result.rows[0];
    if (!row) throw new Error("Billing reconciliation insert did not return a row.");
    const run: BillingReconciliationRun = {
      id: row.id,
      reconciliationDate: String(row.reconciliation_date),
      timezone: row.timezone,
      trigger: row.trigger,
      status: row.status,
      summary: row.summary,
      findings: row.findings,
      checkedAt: row.checked_at
    };
    if (input.notify !== false) await this.dispatchAlert(run);
    return run;
  }

  async runScheduledIfDue(): Promise<BillingReconciliationRun | null> {
    const date = reconciliationDateInTimeZone(this.now());
    const latest = await this.pool.query<{ latest: string | null }>(
      `SELECT max(reconciliation_date)::text AS latest
       FROM billing_reconciliation_runs
       WHERE trigger = 'scheduled'`
    );
    if (latest.rows[0]?.latest === date) return null;
    return this.run({ date, trigger: "scheduled" });
  }

  private async dispatchAlert(run: BillingReconciliationRun): Promise<void> {
    if (!this.options.alert) return;
    const status = run.status;
    if (status === "healthy") {
      if (!this.firing) return;
      const result = await this.options.alert({
        incidentId: "soma-ops-billing-reconciliation",
        event: "recovered",
        severity: "info",
        title: "Soma billing reconciliation recovered",
        message: "Daily billing reconciliation no longer reports any discrepancy."
      });
      if (result.delivered) {
        this.firing = false;
        this.lastAlertedAt = 0;
        this.lastSeverity = null;
      }
      return;
    }

    const severity: BillingFindingSeverity = status === "critical" ? "critical" : "warning";
    const now = this.now().getTime();
    const repeatMs = this.options.repeatMs ?? 24 * 60 * 60 * 1000;
    const suppressed =
      this.firing &&
      this.lastSeverity === severity &&
      now - this.lastAlertedAt < repeatMs;
    if (suppressed) return;
    const result = await this.options.alert({
      incidentId: "soma-ops-billing-reconciliation",
      event: "firing",
      severity,
      title:
        severity === "critical"
          ? "Soma billing reconciliation found a critical discrepancy"
          : "Soma billing reconciliation found a warning",
      message: "Daily billing reconciliation found differences that require operator review.",
      details: {
        date: run.reconciliationDate,
        status: run.status,
        findings: run.findings
      }
    });
    this.firing = true;
    if (result.delivered) {
      this.lastAlertedAt = now;
      this.lastSeverity = severity;
    }
  }
}
