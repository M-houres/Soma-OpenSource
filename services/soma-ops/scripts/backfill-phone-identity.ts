import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db/pool.js";
import { hashPhone } from "../src/lib/hash.js";

type PhoneIdentityRow = {
  id: string;
  phone: string;
};

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const trials = await client.query<PhoneIdentityRow>(
      `SELECT grant_row.id, account.phone
       FROM trial_grants grant_row
       JOIN users account ON account.id = grant_row.user_id
       WHERE grant_row.phone_hash IS NULL
       ORDER BY grant_row.id`
    );
    for (const row of trials.rows) {
      await client.query(
        "UPDATE trial_grants SET phone_hash = $1 WHERE id = $2 AND phone_hash IS NULL",
        [hashPhone(config.otpPepper, row.phone), row.id]
      );
    }

    const redemptions = await client.query<PhoneIdentityRow>(
      `SELECT redemption.id, account.phone
       FROM invite_redemptions redemption
       JOIN users account ON account.id = redemption.invitee_user_id
       WHERE redemption.invitee_phone_hash IS NULL
       ORDER BY redemption.id`
    );
    for (const row of redemptions.rows) {
      await client.query(
        `UPDATE invite_redemptions
         SET invitee_phone_hash = $1
         WHERE id = $2 AND invitee_phone_hash IS NULL`,
        [hashPhone(config.otpPepper, row.phone), row.id]
      );
    }

    const deletions = await client.query<PhoneIdentityRow>(
      `SELECT deletion.id, account.phone
       FROM account_deletions deletion
       JOIN users account ON account.id = deletion.user_id
       WHERE deletion.phone_hash IS NULL
       ORDER BY deletion.id`
    );
    for (const row of deletions.rows) {
      await client.query(
        "UPDATE account_deletions SET phone_hash = $1 WHERE id = $2 AND phone_hash IS NULL",
        [hashPhone(config.otpPepper, row.phone), row.id]
      );
    }

    await client.query("COMMIT");
    process.stdout.write(
      `${JSON.stringify({
        event: "phone_identity_backfill_complete",
        trialGrants: trials.rowCount ?? 0,
        inviteRedemptions: redemptions.rowCount ?? 0,
        accountDeletions: deletions.rowCount ?? 0
      })}\n`
    );
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({
      event: "phone_identity_backfill_failed",
      message: error instanceof Error ? error.message : String(error)
    })}\n`
  );
  process.exitCode = 1;
});
