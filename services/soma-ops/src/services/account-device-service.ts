import type { DatabaseClient } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";

interface DeviceRow {
  id: string;
  platform: "windows" | "macos" | "linux" | "unknown";
  app_version: string | null;
  last_seen_at: Date;
  revoked_at: Date | null;
  created_at: Date;
  active_session_count: string;
}

export interface SomaAccountDevice {
  id: string;
  platform: "windows" | "macos" | "linux" | "unknown";
  appVersion: string | null;
  lastSeenAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  activeSessionCount: number;
}

export interface SomaDeviceRevocation {
  deviceId: string;
  revokedSessions: number;
  alreadyRevoked: boolean;
}

export async function listSomaAccountDevices(
  db: DatabaseClient,
  userId: string
): Promise<SomaAccountDevice[]> {
  const result = await db.query<DeviceRow>(
    `SELECT d.id, d.platform, d.app_version, d.last_seen_at, d.revoked_at, d.created_at,
            count(s.id)::text AS active_session_count
     FROM devices d
     LEFT JOIN auth_sessions s
       ON s.user_id = d.user_id
      AND s.device_key = d.device_key
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
     WHERE d.user_id = $1
     GROUP BY d.id
     ORDER BY d.last_seen_at DESC, d.created_at DESC`,
    [userId]
  );
  return result.rows.map((row) => ({
    id: row.id,
    platform: row.platform,
    appVersion: row.app_version,
    lastSeenAt: row.last_seen_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    activeSessionCount: toSafeNumber(row.active_session_count, "activeSessionCount")
  }));
}

export async function revokeSomaAccountDevice(
  db: DatabaseClient,
  userId: string,
  deviceId: string
): Promise<SomaDeviceRevocation> {
  const deviceResult = await db.query<{ id: string; device_key: string; revoked_at: Date | null }>(
    `SELECT id, device_key, revoked_at
     FROM devices
     WHERE id = $1 AND user_id = $2
     FOR UPDATE`,
    [deviceId, userId]
  );
  const device = deviceResult.rows[0];
  if (!device) throw new AppError(404, "device_not_found", "Device not found.");

  await db.query(
    `UPDATE devices SET revoked_at = COALESCE(revoked_at, now())
     WHERE id = $1 AND user_id = $2`,
    [deviceId, userId]
  );
  const sessions = await db.query<{ id: string }>(
    `UPDATE auth_sessions
     SET revoked_at = now()
     WHERE user_id = $1 AND device_key = $2 AND revoked_at IS NULL
     RETURNING id`,
    [userId, device.device_key]
  );
  return {
    deviceId,
    revokedSessions: sessions.rowCount ?? 0,
    alreadyRevoked: device.revoked_at !== null
  };
}

export async function revokeOtherSomaSessions(
  db: DatabaseClient,
  userId: string,
  currentSessionId: string
): Promise<{ revokedSessions: number }> {
  const result = await db.query<{ id: string }>(
    `UPDATE auth_sessions
     SET revoked_at = now()
     WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL
     RETURNING id`,
    [userId, currentSessionId]
  );
  return { revokedSessions: result.rowCount ?? 0 };
}
