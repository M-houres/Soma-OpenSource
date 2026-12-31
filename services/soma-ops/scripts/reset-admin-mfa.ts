import { randomUUID } from "node:crypto";
import { loadConfig } from "../src/config.js";
import { writeAudit } from "../src/db/audit.js";
import { createPool } from "../src/db/pool.js";
import { withTransaction } from "../src/db/transaction.js";
import { AppError } from "../src/lib/errors.js";
import { verifyPassword } from "../src/lib/hash.js";

const RESET_CONFIRMATION = "RESET_ADMIN_MFA";

async function main(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD are required.");
  }
  if (process.env.ADMIN_MFA_RESET_CONFIRM !== RESET_CONFIRMATION) {
    throw new Error(`ADMIN_MFA_RESET_CONFIRM must be exactly ${RESET_CONFIRMATION}.`);
  }

  const config = loadConfig();
  const pool = createPool(config);
  try {
    const result = await pool.query<{ id: string; password_hash: string; status: string; email: string }>(
      "SELECT id, password_hash, status, email FROM admin_users WHERE lower(email) = lower($1)",
      [email]
    );
    const admin = result.rows[0];
    if (!admin || admin.status !== "active" || !(await verifyPassword(password, admin.password_hash))) {
      throw new AppError(401, "invalid_credentials", "Administrator credentials are incorrect.");
    }
    const revoked = await withTransaction(pool, async (client) => {
      const sessions = await client.query(
        `UPDATE admin_sessions SET revoked_at = now()
         WHERE admin_user_id = $1 AND revoked_at IS NULL`,
        [admin.id]
      );
      await client.query(
        `UPDATE admin_users
         SET mfa_secret_encrypted = NULL,
             mfa_enabled_at = NULL,
             mfa_last_used_step = NULL,
             mfa_pending_secret_encrypted = NULL,
             mfa_pending_created_at = NULL
         WHERE id = $1`,
        [admin.id]
      );
      await writeAudit(client, {
        actorType: "admin",
        actorId: admin.id,
        action: "admin.mfa_reset_cli",
        resourceType: "admin_user",
        resourceId: admin.id,
        after: { email: admin.email, sessionsRevoked: sessions.rowCount ?? 0 },
        requestId: `cli-mfa-reset-${randomUUID()}`
      });
      return sessions.rowCount ?? 0;
    });
    process.stdout.write(
      `${JSON.stringify({ event: "admin_mfa_reset", email: admin.email, sessionsRevoked: revoked })}\n`
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({ event: "admin_mfa_reset_failed", message: error instanceof Error ? error.message : String(error) })}\n`
  );
  process.exitCode = 1;
});
