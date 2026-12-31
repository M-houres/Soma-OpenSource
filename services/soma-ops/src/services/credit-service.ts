import type pg from "pg";
import {
  applyLedgerEntry,
  ensureCreditAccount,
  getCreditBalance,
  getReservedPoints
} from "../db/ledger.js";
import { writeAudit } from "../db/audit.js";
import type { DatabaseClient } from "../db/transaction.js";
import { withTransaction } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";
import { calculateUsagePoints, toSafeNumber } from "../lib/money.js";

export interface UsageChargeInput {
  userId: string;
  modelKey: string;
  inputTokens: bigint;
  cachedInputTokens: bigint;
  outputTokens: bigint;
  idempotencyKey: string;
  providerRequestId?: string | null;
  reservationId?: string | null;
  modelPriceId?: string | null;
  priceSnapshot?: Record<string, unknown> | null;
  attribution?: UsageAttribution | null;
}

export interface UsageAttribution {
  projectId?: string | null;
  sessionId?: string | null;
  caseId?: string | null;
  callId?: string | null;
  frameworkId?: string | null;
}

export interface BillingHoldReleaseResult {
  userId: string;
  outstandingPointsWrittenOff: number;
  refundsResolved: number;
  alreadyClear: boolean;
}

export interface UsageChargeResult {
  usageId: string;
  chargedPoints: number;
  balanceAfter: number;
  breakdown: {
    inputPoints: number;
    cachedInputPoints: number;
    outputPoints: number;
  };
  trialPointsCharged: number;
  trialPointsRemaining: number | null;
  modelKey: string;
}

interface StoredUsageRow {
  id: string;
  charged_points: string;
  model_key: string;
  price_snapshot: unknown;
  input_tokens: string;
  cached_input_tokens: string;
  output_tokens: string;
  trial_points_charged: string;
  trial_points_remaining_after: string | null;
  balance_after: string | null;
}

interface TrialGrantRow {
  id: string;
  points_remaining: string;
  expires_at: Date;
  eligible_model_keys: string[];
  expired_at: Date | null;
}

function snapshotInteger(snapshot: Record<string, unknown>, key: string): bigint {
  const value = snapshot[key];
  return value === undefined || value === null ? 0n : BigInt(String(value));
}

function requiredSnapshotInteger(snapshot: Record<string, unknown>, key: string): bigint {
  const value = snapshot[key];
  if (value === undefined || value === null) {
    throw new AppError(500, "invalid_price_snapshot", `The reservation price snapshot is missing ${key}.`);
  }
  const text = String(value);
  if (!/^[0-9]+$/u.test(text)) {
    throw new AppError(500, "invalid_price_snapshot", `The reservation price snapshot has an invalid ${key}.`);
  }
  return BigInt(text);
}

function storedUsageBreakdown(row: StoredUsageRow): ReturnType<typeof calculateUsagePoints> {
  const snapshot = (row.price_snapshot ?? {}) as Record<string, unknown>;
  return calculateUsagePoints(
    {
      inputPointsPerMillion: snapshotInteger(snapshot, "inputPointsPerMillion"),
      cachedInputPointsPerMillion: snapshotInteger(snapshot, "cachedInputPointsPerMillion"),
      outputPointsPerMillion: snapshotInteger(snapshot, "outputPointsPerMillion"),
      costMultiplierBps: snapshotInteger(snapshot, "costMultiplierBps") || 10_000n
    },
    {
      inputTokens: BigInt(row.input_tokens),
      cachedInputTokens: BigInt(row.cached_input_tokens),
      outputTokens: BigInt(row.output_tokens)
    }
  );
}

export class CreditService {
  constructor(private readonly pool: pg.Pool) {}

  async writeOffBillingHoldWithClient(
    client: DatabaseClient,
    input: { userId: string; reason: string; adminId: string }
  ): Promise<BillingHoldReleaseResult> {
    await ensureCreditAccount(client, input.userId);
    const account = await client.query<{
      outstanding_points: string;
      model_access_blocked_at: Date | null;
      model_access_block_reason: string | null;
    }>(
      `SELECT outstanding_points, model_access_blocked_at, model_access_block_reason
       FROM credit_accounts WHERE user_id = $1 FOR UPDATE`,
      [input.userId]
    );
    const row = account.rows[0];
    if (!row) throw new AppError(404, "credit_account_not_found", "Credit account not found.");
    const outstandingPoints = BigInt(row.outstanding_points);
    if (outstandingPoints === 0n && row.model_access_blocked_at === null) {
      return {
        userId: input.userId,
        outstandingPointsWrittenOff: 0,
        refundsResolved: 0,
        alreadyClear: true
      };
    }

    const resolved = await client.query(
      `UPDATE order_refunds
       SET outcome = 'written_off',
           resolved_at = now(),
           metadata = metadata || jsonb_build_object(
             'writtenOffAt', now(),
             'writtenOffByAdminId', $2::text,
             'writeOffReason', $3::text
           )
       WHERE user_id = $1
         AND outstanding_points > 0
         AND resolved_at IS NULL`,
      [input.userId, input.adminId, input.reason.slice(0, 500)]
    );
    await client.query(
      `UPDATE credit_accounts
       SET outstanding_points = 0,
           model_access_blocked_at = NULL,
           model_access_block_reason = NULL,
           updated_at = now()
       WHERE user_id = $1`,
      [input.userId]
    );

    return {
      userId: input.userId,
      outstandingPointsWrittenOff: toSafeNumber(outstandingPoints, "outstandingPointsWrittenOff"),
      refundsResolved: resolved.rowCount ?? 0,
      alreadyClear: false
    };
  }

  async expireTrialCredit(userId: string): Promise<void> {
    await withTransaction(this.pool, (client) => this.expireTrialCreditWithClient(client, userId));
  }

  async expireTrialCreditWithClient(client: DatabaseClient, userId: string): Promise<void> {
    const trialResult = await client.query<TrialGrantRow>(
      `SELECT id, points_remaining, expires_at, eligible_model_keys, expired_at
       FROM trial_grants WHERE user_id = $1 FOR UPDATE`,
      [userId]
    );
    const trial = trialResult.rows[0];
    if (
      !trial ||
      trial.expired_at !== null ||
      BigInt(trial.points_remaining) <= 0n ||
      trial.expires_at.getTime() > Date.now()
    ) {
      return;
    }

    const accountResult = await client.query<{ balance: string }>(
      "SELECT balance FROM credit_accounts WHERE user_id = $1 FOR UPDATE",
      [userId]
    );
    const balance = BigInt(accountResult.rows[0]?.balance ?? "0");
    const remaining = BigInt(trial.points_remaining);
    const expireAmount = remaining < balance ? remaining : balance;
    if (expireAmount > 0n) {
      await applyLedgerEntry(client, {
        userId,
        entryType: "expiration",
        amount: -expireAmount,
        referenceType: "trial_grant",
        referenceId: trial.id,
        description: "Expired trial credit",
        actorType: "system",
        // Expiry must not be blocked by another in-flight call's hold. The
        // amount is capped at the current balance, so this cannot create debt;
        // waiting for the hold would leave the grant (and every settlement
        // behind it) retrying forever.
        allowNegativeBalance: true,
        metadata: { trialGrantId: trial.id, expiredAt: trial.expires_at.toISOString() }
      });
    }
    await client.query(
      "UPDATE trial_grants SET points_remaining = 0, expired_at = now() WHERE id = $1",
      [trial.id]
    );
  }

  async chargeUsage(input: UsageChargeInput): Promise<UsageChargeResult> {
    await this.expireTrialCredit(input.userId);
    return withTransaction(this.pool, (client) => this.chargeUsageWithClient(client, input));
  }

  async chargeUsageWithClient(client: DatabaseClient, input: UsageChargeInput): Promise<UsageChargeResult> {
      const userResult = await client.query<{ status: "active" | "banned" }>(
        "SELECT status FROM users WHERE id = $1",
        [input.userId]
      );
      if (!userResult.rows[0]) throw new AppError(404, "user_not_found", "User not found.");
      if (userResult.rows[0].status === "banned") {
        throw new AppError(403, "account_banned", "The account is banned.");
      }

      // A completed charge must remain replayable even if the model price has
      // since changed, been disabled, or the user's balance has been spent.
      const duplicate = await client.query<StoredUsageRow>(
        `SELECT u.id, u.charged_points, u.model_key, u.price_snapshot,
                u.input_tokens, u.cached_input_tokens, u.output_tokens, u.trial_points_charged,
                u.trial_points_remaining_after,
                (SELECT l.balance_after::text
                 FROM credit_ledger l
                 WHERE l.reference_type = 'usage'
                   AND l.reference_id = u.id::text
                   AND l.entry_type = 'usage_charge'
                 LIMIT 1) AS balance_after
         FROM usage_records u
         WHERE u.user_id = $1 AND u.idempotency_key = $2`,
        [input.userId, input.idempotencyKey]
      );
      const prior = duplicate.rows[0];
      if (prior) {
        const storedBreakdown = storedUsageBreakdown(prior);
        const balanceAfter = prior.balance_after
          ? BigInt(prior.balance_after)
          : await getCreditBalance(client, input.userId);
        return {
          usageId: prior.id,
          chargedPoints: toSafeNumber(prior.charged_points, "chargedPoints"),
          balanceAfter: toSafeNumber(balanceAfter, "balance"),
          breakdown: {
            inputPoints: toSafeNumber(storedBreakdown.inputPoints, "inputPoints"),
            cachedInputPoints: toSafeNumber(storedBreakdown.cachedInputPoints, "cachedInputPoints"),
            outputPoints: toSafeNumber(storedBreakdown.outputPoints, "outputPoints")
          },
          trialPointsCharged: toSafeNumber(prior.trial_points_charged, "trialPointsCharged"),
          trialPointsRemaining:
            prior.trial_points_remaining_after === null
              ? null
              : toSafeNumber(prior.trial_points_remaining_after, "trialPointsRemaining"),
          modelKey: prior.model_key
        };
      }

      // A reservation locks the price at admission time. Looking up model_prices
      // again at settlement would let an administrator change or deactivate a
      // price after the upstream has already completed the call.
      let price: {
        id: string;
        model_key: string;
        input_points_per_million: string;
        cached_input_points_per_million: string;
        output_points_per_million: string;
        cost_multiplier_bps: number;
      };
      let priceSnapshot: Record<string, unknown>;
      if (input.priceSnapshot) {
        if (!input.modelPriceId) {
          throw new AppError(500, "invalid_price_snapshot", "A price snapshot requires its model price id.");
        }
        price = {
          id: input.modelPriceId,
          model_key: input.modelKey,
          input_points_per_million: requiredSnapshotInteger(
            input.priceSnapshot,
            "inputPointsPerMillion"
          ).toString(),
          cached_input_points_per_million: requiredSnapshotInteger(
            input.priceSnapshot,
            "cachedInputPointsPerMillion"
          ).toString(),
          output_points_per_million: requiredSnapshotInteger(
            input.priceSnapshot,
            "outputPointsPerMillion"
          ).toString(),
          cost_multiplier_bps: Number(requiredSnapshotInteger(input.priceSnapshot, "costMultiplierBps"))
        };
        priceSnapshot = input.priceSnapshot;
      } else {
        const priceResult = await client.query<{
          id: string;
          model_key: string;
          input_points_per_million: string;
          cached_input_points_per_million: string;
          output_points_per_million: string;
          cost_multiplier_bps: number;
          price_version_id: string | null;
          price_version_revision: number | null;
        }>(
          `SELECT price.id, price.model_key, price.input_points_per_million,
                  price.cached_input_points_per_million, price.output_points_per_million,
                  price.cost_multiplier_bps,
                  version.id AS price_version_id,
                  version.revision AS price_version_revision
           FROM model_prices price
           LEFT JOIN LATERAL (
             SELECT id, revision
             FROM model_price_versions
             WHERE model_price_id = price.id
             ORDER BY revision DESC
             LIMIT 1
           ) version ON true
           WHERE price.model_key = $1 AND price.is_active = true AND price.effective_at <= now()`,
          [input.modelKey]
        );
        const current = priceResult.rows[0];
        if (!current) {
          throw new AppError(409, "model_price_unavailable", "No active price exists for this model.");
        }
        price = current;
        priceSnapshot = {
          priceVersionId: current.price_version_id,
          priceVersionRevision: current.price_version_revision,
          inputPointsPerMillion: current.input_points_per_million,
          cachedInputPointsPerMillion: current.cached_input_points_per_million,
          outputPointsPerMillion: current.output_points_per_million,
          costMultiplierBps: current.cost_multiplier_bps,
          rounding: "ceil_per_request"
        };
      }

      const breakdown = calculateUsagePoints(
        {
          inputPointsPerMillion: BigInt(price.input_points_per_million),
          cachedInputPointsPerMillion: BigInt(price.cached_input_points_per_million),
          outputPointsPerMillion: BigInt(price.output_points_per_million),
          costMultiplierBps: BigInt(price.cost_multiplier_bps)
        },
        {
          inputTokens: input.inputTokens,
          cachedInputTokens: input.cachedInputTokens,
          outputTokens: input.outputTokens
        }
      );

      await ensureCreditAccount(client, input.userId);
      const accountResult = await client.query<{ balance: string }>(
        "SELECT balance FROM credit_accounts WHERE user_id = $1 FOR UPDATE",
        [input.userId]
      );
      let balance = BigInt(accountResult.rows[0]?.balance ?? "0");

      const trialResult = await client.query<TrialGrantRow>(
        `SELECT id, points_remaining, expires_at, eligible_model_keys, expired_at
         FROM trial_grants WHERE user_id = $1 FOR UPDATE`,
        [input.userId]
      );
      const trial = trialResult.rows[0];
      let trialPointsCharged = 0n;
      let trialPointsRemaining = trial ? BigInt(trial.points_remaining) : null;

      if (trial && trial.expired_at === null && trialPointsRemaining !== null) {
        if (trial.expires_at.getTime() <= Date.now() && trialPointsRemaining > 0n) {
          const expireAmount = trialPointsRemaining < balance ? trialPointsRemaining : balance;
          if (expireAmount > 0n) {
            const expiryEntry = await applyLedgerEntry(client, {
              userId: input.userId,
              entryType: "expiration",
              amount: -expireAmount,
              referenceType: "trial_grant",
              referenceId: trial.id,
              description: "Expired trial credit",
              actorType: "system",
              // See expireTrialCreditWithClient: a hold must not block expiry.
              allowNegativeBalance: true,
              metadata: { trialGrantId: trial.id, expiredAt: trial.expires_at.toISOString() }
            });
            balance = expiryEntry.balanceAfter;
          }
          await client.query(
            "UPDATE trial_grants SET points_remaining = 0, expired_at = now() WHERE id = $1",
            [trial.id]
          );
          trialPointsRemaining = 0n;
        } else if (trialPointsRemaining > 0n) {
          const eligibleForModel =
            trial.eligible_model_keys.length === 0 || trial.eligible_model_keys.includes(input.modelKey);
          const paidBalance = balance - trialPointsRemaining;
          if (!eligibleForModel && paidBalance <= 0n) {
            throw new AppError(
              403,
              "trial_model_not_eligible",
              "The active trial credit can only be used with its configured models."
            );
          }
          if (eligibleForModel) {
            trialPointsCharged =
              breakdown.totalPoints < trialPointsRemaining ? breakdown.totalPoints : trialPointsRemaining;
          }
        }
      }

      // The upstream call has already been delivered. Charge what the wallet
      // can still cover and write the remainder off: the balance never goes
      // negative, and admission rejects the next call once it reaches zero.
      // Legacy reservations (created before the no-hold release) still own
      // their points until they settle or expire.
      const reservedPoints = await getReservedPoints(client, input.userId);
      const spendablePoints = balance > reservedPoints ? balance - reservedPoints : 0n;
      const chargeablePoints =
        breakdown.totalPoints < spendablePoints ? breakdown.totalPoints : spendablePoints;
      const unbilledPoints = breakdown.totalPoints - chargeablePoints;
      if (trialPointsCharged > chargeablePoints) trialPointsCharged = chargeablePoints;
      const billedPriceSnapshot = {
        ...priceSnapshot,
        meteredPoints: breakdown.totalPoints.toString(),
        unbilledPoints: unbilledPoints.toString()
      };

      const usageResult = await client.query<{ id: string }>(
        `INSERT INTO usage_records (
           user_id, model_price_id, model_key, input_tokens, cached_input_tokens,
           output_tokens, charged_points, trial_points_charged, trial_points_remaining_after,
           price_snapshot, idempotency_key, provider_request_id, reservation_id,
           project_id, session_id, case_id, call_id, framework_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15, $16, $17, $18)
         RETURNING id`,
        [
          input.userId,
          price.id,
          price.model_key,
          input.inputTokens.toString(),
          input.cachedInputTokens.toString(),
          input.outputTokens.toString(),
          chargeablePoints.toString(),
          trialPointsCharged.toString(),
          trialPointsRemaining === null ? null : (trialPointsRemaining - trialPointsCharged).toString(),
          JSON.stringify(billedPriceSnapshot),
          input.idempotencyKey,
          input.providerRequestId ?? null,
          input.reservationId ?? null,
          input.attribution?.projectId ?? null,
          input.attribution?.sessionId ?? null,
          input.attribution?.caseId ?? null,
          input.attribution?.callId ?? null,
          input.attribution?.frameworkId ?? null
        ]
      );
      const usageId = usageResult.rows[0]?.id;
      if (!usageId) throw new Error("Usage insert did not return an id.");

      let balanceAfter = balance;
      if (chargeablePoints > 0n) {
        const entry = await applyLedgerEntry(client, {
          userId: input.userId,
          entryType: "usage_charge",
          amount: -chargeablePoints,
          referenceType: "usage",
          referenceId: usageId,
          description: `Model usage charge for ${price.model_key}`,
          actorType: "system",
          metadata: {
            modelKey: price.model_key,
            inputTokens: input.inputTokens.toString(),
            cachedInputTokens: input.cachedInputTokens.toString(),
            outputTokens: input.outputTokens.toString(),
            meteredPoints: breakdown.totalPoints.toString(),
            unbilledPoints: unbilledPoints.toString()
          }
        });
        balanceAfter = entry.balanceAfter;
      }

      if (trial && trialPointsCharged > 0n) {
        await client.query(
          "UPDATE trial_grants SET points_remaining = points_remaining - $2 WHERE id = $1",
          [trial.id, trialPointsCharged.toString()]
        );
        trialPointsRemaining = (trialPointsRemaining ?? 0n) - trialPointsCharged;
      }

      return {
        usageId,
        chargedPoints: toSafeNumber(chargeablePoints, "chargedPoints"),
        balanceAfter: toSafeNumber(balanceAfter, "balanceAfter"),
        breakdown: {
          inputPoints: toSafeNumber(breakdown.inputPoints, "inputPoints"),
          cachedInputPoints: toSafeNumber(breakdown.cachedInputPoints, "cachedInputPoints"),
          outputPoints: toSafeNumber(breakdown.outputPoints, "outputPoints")
        },
        trialPointsCharged: toSafeNumber(trialPointsCharged, "trialPointsCharged"),
        trialPointsRemaining:
          trialPointsRemaining === null
            ? null
            : toSafeNumber(trialPointsRemaining, "trialPointsRemaining"),
        modelKey: price.model_key
      };
  }

  async adjustManually(
    client: DatabaseClient,
    input: {
      adminId: string;
      userId: string;
      amount: bigint;
      reason: string;
      idempotencyKey: string;
      ip: string | null;
      userAgent: string | null;
      requestId: string;
    }
  ): Promise<{ ledgerId: string; amount: number; balanceAfter: number }> {
    if (input.amount === 0n) throw new AppError(400, "invalid_amount", "Adjustment amount must not be zero.");
    const userResult = await client.query<{ id: string }>("SELECT id FROM users WHERE id = $1", [input.userId]);
    if (!userResult.rows[0]) throw new AppError(404, "user_not_found", "User not found.");
    await ensureCreditAccount(client, input.userId);
    const before = await getCreditBalance(client, input.userId);
    const entry = await applyLedgerEntry(client, {
      userId: input.userId,
      entryType: "admin_adjustment",
      amount: input.amount,
      referenceType: "admin_adjustment",
      referenceId: `${input.adminId}:${input.idempotencyKey}`,
      description: "Manual credit adjustment",
      actorType: "admin",
      actorId: input.adminId,
      metadata: { reason: input.reason }
    });
    await writeAudit(client, {
      actorType: "admin",
      actorId: input.adminId,
      action: "user.credit_adjust",
      resourceType: "user_credit",
      resourceId: input.userId,
      before: { balance: before.toString() },
      after: { balance: entry.balanceAfter.toString(), amount: entry.amount.toString() },
      metadata: { reason: input.reason, ledgerId: entry.id },
      ip: input.ip,
      userAgent: input.userAgent,
      requestId: input.requestId
    });
    return {
      ledgerId: entry.id,
      amount: toSafeNumber(entry.amount, "amount"),
      balanceAfter: toSafeNumber(entry.balanceAfter, "balanceAfter")
    };
  }
}
