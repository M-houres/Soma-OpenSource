import type { DatabaseClient } from "../db/transaction.js";
import { applyLedgerEntry, getCreditBalance } from "../db/ledger.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";

interface RedemptionCodeRow {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  starts_at: Date;
  ends_at: Date | null;
  max_redemptions: number | null;
  redeemed_count: number;
  per_user_limit: number;
  reward_points: string;
  db_now: Date;
}

export interface RedemptionCodeResult {
  redemptionId: string;
  code: string;
  name: string;
  pointsGranted: number;
  balance: number;
}

export async function redeemCode(
  db: DatabaseClient,
  input: { userId: string; code: string; idempotencyKey: string }
): Promise<RedemptionCodeResult> {
  const normalizedCode = input.code.trim().toUpperCase();
  const userResult = await db.query<{
    status: "active" | "banned" | "deleted" | "deletion_pending";
  }>(
    "SELECT status FROM users WHERE id = $1",
    [input.userId]
  );
  const user = userResult.rows[0];
  if (!user) throw new AppError(404, "user_not_found", "User not found.");
  if (user.status === "banned") throw new AppError(403, "account_banned", "The account is banned.");
  if (user.status === "deleted") {
    throw new AppError(403, "account_deleted", "The account has been deleted.");
  }
  if (user.status === "deletion_pending") {
    throw new AppError(
      403,
      "account_deletion_pending",
      "The account is pending deletion and cannot redeem codes."
    );
  }

  const result = await db.query<RedemptionCodeRow>(
    `SELECT id, code, name, is_active, starts_at, ends_at, max_redemptions,
            redeemed_count, per_user_limit, reward_points, now() AS db_now
     FROM redemption_codes
     WHERE code = $1
     FOR UPDATE`,
    [normalizedCode]
  );
  const code = result.rows[0];
  if (!code) throw new AppError(404, "redemption_code_not_found", "Redemption code not found.");
  if (!code.is_active) {
    throw new AppError(409, "redemption_code_inactive", "Redemption code is inactive.");
  }
  const now = code.db_now.getTime();
  if (code.starts_at.getTime() > now || (code.ends_at && code.ends_at.getTime() <= now)) {
    throw new AppError(409, "redemption_code_out_of_window", "Redemption code is not currently valid.");
  }
  if (code.max_redemptions !== null && code.redeemed_count >= code.max_redemptions) {
    throw new AppError(
      409,
      "redemption_code_limit_reached",
      "Redemption code has reached its usage limit."
    );
  }

  const prior = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM redemption_code_redemptions
     WHERE redemption_code_id = $1 AND user_id = $2`,
    [code.id, input.userId]
  );
  const priorCount = Number(prior.rows[0]?.count ?? "0");
  if (priorCount >= code.per_user_limit) {
    throw new AppError(
      409,
      "redemption_code_already_redeemed",
      "This redemption code has already been used on this account."
    );
  }

  const rewardPoints = BigInt(code.reward_points);
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO redemption_code_redemptions (
       redemption_code_id, user_id, redemption_sequence, points_granted, idempotency_key
     ) VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [code.id, input.userId, priorCount + 1, rewardPoints.toString(), input.idempotencyKey]
  );
  const redemptionId = inserted.rows[0]?.id;
  if (!redemptionId) throw new Error("Redemption code insert did not return a row.");

  const ledger = await applyLedgerEntry(db, {
    userId: input.userId,
    entryType: "redemption_code_reward",
    amount: rewardPoints,
    referenceType: "redemption_code",
    referenceId: redemptionId,
    description: `Redemption code: ${code.code}`,
    actorType: "user",
    actorId: input.userId,
    metadata: { redemptionCodeId: code.id, code: code.code }
  });
  await db.query(
    "UPDATE redemption_code_redemptions SET ledger_id = $2 WHERE id = $1",
    [redemptionId, ledger.id]
  );
  await db.query(
    "UPDATE redemption_codes SET redeemed_count = redeemed_count + 1 WHERE id = $1",
    [code.id]
  );
  const balance = await getCreditBalance(db, input.userId);
  return {
    redemptionId,
    code: code.code,
    name: code.name,
    pointsGranted: toSafeNumber(rewardPoints, "pointsGranted"),
    balance: toSafeNumber(balance, "balance")
  };
}
