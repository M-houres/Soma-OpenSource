import { AppError } from "../lib/errors.js";
import type { DatabaseClient } from "./transaction.js";

export type LedgerEntryType =
  | "trial_grant"
  | "recharge"
  | "usage_charge"
  | "admin_adjustment"
  | "invitee_reward"
  | "inviter_reward"
  | "campaign_reward"
  | "refund_reversal"
  | "expiration"
  | "account_deletion_forfeiture"
  | "daily_sign_reward"
  | "redemption_code_reward";

export type LedgerActorType = "system" | "admin" | "user" | "payment";

export interface ApplyLedgerEntryInput {
  userId: string;
  entryType: LedgerEntryType;
  amount: bigint;
  referenceType: string;
  referenceId: string;
  description: string;
  actorType: LedgerActorType;
  actorId?: string | null;
  metadata?: Record<string, unknown>;
  /**
   * Settling a delivered model call must not be refused because the wallet ran
   * out mid-call. The account is allowed to go into debt and admission blocks
   * every new reservation while the balance is at or below zero.
   */
  allowNegativeBalance?: boolean;
}

export interface LedgerEntry {
  id: string;
  userId: string;
  entryType: LedgerEntryType;
  amount: bigint;
  balanceAfter: bigint;
  referenceType: string;
  referenceId: string;
  createdAt: Date;
}

export async function applyLedgerEntry(
  db: DatabaseClient,
  input: ApplyLedgerEntryInput
): Promise<LedgerEntry> {
  if (input.amount === 0n) {
    throw new AppError(400, "invalid_ledger_amount", "Ledger amount must not be zero.");
  }

  await ensureCreditAccount(db, input.userId);
  const accountResult = await db.query<{ balance: string }>(
    "SELECT balance FROM credit_accounts WHERE user_id = $1 FOR UPDATE",
    [input.userId]
  );
  const current = BigInt(accountResult.rows[0]?.balance ?? "0");
  const next = current + input.amount;
  // Credits can always be added, even while the account is in debt. A normal
  // debit must leave both the balance and the unreserved balance non-negative:
  // legacy reservations must not be spent twice. Model settlements now cap the
  // charge at the spendable balance, so they no longer need to go negative.
  if (!input.allowNegativeBalance && input.amount < 0n) {
    const reserved = await getReservedPoints(db, input.userId)
    if (next < 0n || next < reserved) {
      throw new AppError(402, "insufficient_balance", "The credit balance is insufficient.", {
        balance: Number(current),
        reservedPoints: Number(reserved),
        available: Number(current > reserved ? current - reserved : 0n)
      })
    }
  }

  await db.query("UPDATE credit_accounts SET balance = $2 WHERE user_id = $1", [
    input.userId,
    next.toString()
  ]);

  const ledgerResult = await db.query<{
    id: string;
    user_id: string;
    entry_type: LedgerEntryType;
    amount: string;
    balance_after: string;
    reference_type: string;
    reference_id: string;
    created_at: Date;
  }>(
    `INSERT INTO credit_ledger (
       user_id, entry_type, amount, balance_after, reference_type, reference_id,
       description, actor_type, actor_id, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
     RETURNING id, user_id, entry_type, amount, balance_after, reference_type, reference_id, created_at`,
    [
      input.userId,
      input.entryType,
      input.amount.toString(),
      next.toString(),
      input.referenceType,
      input.referenceId,
      input.description,
      input.actorType,
      input.actorId ?? null,
      JSON.stringify(input.metadata ?? {})
    ]
  );

  const row = ledgerResult.rows[0];
  if (!row) throw new Error("Ledger insert did not return a row.");
  return {
    id: row.id,
    userId: row.user_id,
    entryType: row.entry_type,
    amount: BigInt(row.amount),
    balanceAfter: BigInt(row.balance_after),
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    createdAt: row.created_at
  };
}

export async function ensureCreditAccount(db: DatabaseClient, userId: string): Promise<void> {
  await db.query(
    "INSERT INTO credit_accounts (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
    [userId]
  );
}

export async function getCreditBalance(db: DatabaseClient, userId: string): Promise<bigint> {
  const result = await db.query<{ balance: string }>(
    "SELECT balance FROM credit_accounts WHERE user_id = $1",
    [userId]
  );
  return BigInt(result.rows[0]?.balance ?? "0");
}

/**
 * Points committed by legacy in-flight calls. New reservations hold nothing:
 * users spend their full balance and settlement caps the charge at whatever is
 * left. Rows created before that change still reserve their estimate until
 * they settle or expire.
 */
export async function getReservedPoints(db: DatabaseClient, userId: string): Promise<bigint> {
  const result = await db.query<{ reserved: string }>(
    `SELECT COALESCE(sum(reserved_points), 0)::text AS reserved
     FROM usage_reservations
     WHERE user_id = $1
       AND (
         (status = 'reserved' AND expires_at > now())
         OR status IN ('in_flight', 'pending_settlement')
       )`,
    [userId]
  );
  return BigInt(result.rows[0]?.reserved ?? "0");
}
