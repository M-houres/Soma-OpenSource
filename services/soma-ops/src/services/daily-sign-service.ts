import type { DatabaseClient } from "../db/transaction.js";
import { applyLedgerEntry } from "../db/ledger.js";
import { getDailySignSettings, type DailySignSettings } from "../db/settings.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";

export interface DailySignStatus {
  enabled: boolean;
  rewardPoints: number;
  timezone: string;
  signedToday: boolean;
  signedAt: Date | null;
  totalSignDays: number;
}

export interface DailySignResult {
  status: DailySignStatus;
  pointsGranted: number;
  alreadySigned: boolean;
}

const localDateParts = (value: Date, timezone: string): Record<string, string> =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    })
      .formatToParts(value)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );

export function localSignDate(now: Date, timezone: string): string {
  const parts = localDateParts(now, timezone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

async function assertActiveUser(db: DatabaseClient, userId: string): Promise<void> {
  const result = await db.query<{
    status: "active" | "banned" | "deleted" | "deletion_pending";
  }>(
    "SELECT status FROM users WHERE id = $1",
    [userId]
  );
  const user = result.rows[0];
  if (!user) throw new AppError(404, "user_not_found", "User not found.");
  if (user.status === "banned") throw new AppError(403, "account_banned", "The account is banned.");
  if (user.status === "deleted") {
    throw new AppError(403, "account_deleted", "The account has been deleted.");
  }
  if (user.status === "deletion_pending") {
    throw new AppError(
      403,
      "account_deletion_pending",
      "The account is pending deletion and cannot receive rewards."
    );
  }
}

function effectiveSettings(settings: DailySignSettings | null): DailySignSettings {
  return settings ?? { enabled: false, rewardPoints: 0, timezone: "Asia/Shanghai" };
}

async function readStatus(
  db: DatabaseClient,
  userId: string,
  settings: DailySignSettings,
  now: Date
): Promise<DailySignStatus> {
  const today = localSignDate(now, settings.timezone);
  const result = await db.query<{
    sign_date: string;
    created_at: Date;
    total_sign_days: string;
  }>(
    `SELECT to_char(sign_date, 'YYYY-MM-DD') AS sign_date,
            created_at,
            count(*) OVER ()::text AS total_sign_days
     FROM daily_sign_ins
     WHERE user_id = $1
     ORDER BY sign_date DESC
     LIMIT 1`,
    [userId]
  );
  const row = result.rows[0];
  return {
    enabled: settings.enabled,
    rewardPoints: settings.rewardPoints,
    timezone: settings.timezone,
    signedToday: row?.sign_date === today,
    signedAt: row?.sign_date === today ? row.created_at : null,
    totalSignDays: Number(row?.total_sign_days ?? "0")
  };
}

export async function getDailySignStatus(
  db: DatabaseClient,
  userId: string
): Promise<DailySignStatus> {
  await assertActiveUser(db, userId);
  const settings = effectiveSettings(await getDailySignSettings(db));
  return readStatus(db, userId, settings, new Date());
}

export async function claimDailySign(
  db: DatabaseClient,
  userId: string
): Promise<DailySignResult> {
  await assertActiveUser(db, userId);
  const settings = effectiveSettings(await getDailySignSettings(db));
  if (!settings.enabled) {
    throw new AppError(409, "daily_sign_disabled", "Daily check-in is currently disabled.");
  }
  if (settings.rewardPoints <= 0) {
    throw new AppError(
      409,
      "daily_sign_not_configured",
      "The daily check-in reward has not been configured."
    );
  }

  // Serialize one user's sign-in attempts so two windows cannot both pass the
  // status check before the unique (user, local date) row is written.
  await db.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]);
  const now = new Date();
  const today = localSignDate(now, settings.timezone);
  const existing = await db.query<{ created_at: Date }>(
    `SELECT created_at FROM daily_sign_ins
     WHERE user_id = $1 AND sign_date = $2::date`,
    [userId, today]
  );
  if (existing.rows[0]) {
    return {
      status: await readStatus(db, userId, settings, now),
      pointsGranted: 0,
      alreadySigned: true
    };
  }

  const inserted = await db.query<{ id: string }>(
    `INSERT INTO daily_sign_ins (user_id, sign_date, timezone, reward_points)
     VALUES ($1, $2::date, $3, $4)
     RETURNING id`,
    [userId, today, settings.timezone, settings.rewardPoints]
  );
  const signId = inserted.rows[0]?.id;
  if (!signId) throw new Error("Daily sign insert did not return a row.");
  const ledger = await applyLedgerEntry(db, {
    userId,
    entryType: "daily_sign_reward",
    amount: BigInt(settings.rewardPoints),
    referenceType: "daily_sign",
    referenceId: signId,
    description: "Daily check-in reward",
    actorType: "system",
    metadata: { signDate: today, timezone: settings.timezone }
  });
  await db.query("UPDATE daily_sign_ins SET ledger_id = $2 WHERE id = $1", [signId, ledger.id]);
  return {
    status: await readStatus(db, userId, settings, now),
    pointsGranted: toSafeNumber(BigInt(settings.rewardPoints), "pointsGranted"),
    alreadySigned: false
  };
}
