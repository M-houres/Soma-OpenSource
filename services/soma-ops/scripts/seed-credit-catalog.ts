import { INITIAL_CREDIT_CATALOG } from "../src/catalog/initial-credit-catalog.js";
import { loadConfig } from "../src/config.js";
import { writeAudit } from "../src/db/audit.js";
import { createPool } from "../src/db/pool.js";

const dryRun = process.env.CREDIT_CATALOG_DRY_RUN === "true";
const actorId = "initial-credit-catalog/2026-12-07-r1";

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const client = await pool.connect();
  const inserted: string[] = [];
  const existing: string[] = [];

  try {
    await client.query("BEGIN");

    for (const item of INITIAL_CREDIT_CATALOG) {
      if (dryRun) {
        const present = await client.query<{ code: string }>(
          "SELECT code FROM credit_packages WHERE code = $1",
          [item.code]
        );
        (present.rows[0] ? existing : inserted).push(item.code);
        continue;
      }

      const result = await client.query<Record<string, unknown>>(
        `INSERT INTO credit_packages (
           code, name, description, price_cents, points, is_active, sort_order, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         ON CONFLICT (code) DO NOTHING
         RETURNING *`,
        [
          item.code,
          item.name,
          item.description,
          item.priceCents,
          item.points,
          item.isActive,
          item.sortOrder,
          JSON.stringify(item.metadata)
        ]
      );
      const row = result.rows[0];
      if (!row) {
        existing.push(item.code);
        continue;
      }

      inserted.push(item.code);
      await writeAudit(client, {
        actorType: "system",
        actorId,
        action: "credit_package.seed",
        resourceType: "credit_package",
        resourceId: String(row.id),
        after: row,
        metadata: {
          source: "seed-credit-catalog-script",
          catalogVersion: item.metadata.catalogVersion,
          paidSalesEnabled: false
        }
      });
    }

    await client.query(dryRun ? "ROLLBACK" : "COMMIT");
    process.stdout.write(
      `${JSON.stringify({
        event: "credit_catalog_seed_complete",
        dryRun,
        inserted,
        existing,
        itemCount: INITIAL_CREDIT_CATALOG.length
      })}\n`
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({
      event: "credit_catalog_seed_failed",
      message: error instanceof Error ? error.message : String(error)
    })}\n`
  );
  process.exitCode = 1;
});
