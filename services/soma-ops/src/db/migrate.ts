import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type pg from "pg";

const MIGRATION_LOCK_ID = 7_331_519_241;

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(
  pool: pg.Pool,
  migrationsDir = resolve(process.cwd(), "migrations")
): Promise<MigrationResult> {
  const client = await pool.connect();
  const applied: string[] = [];
  const skipped: string[] = [];

  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS soma_schema_migrations (
        name TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const fileNames = (await readdir(migrationsDir))
      .filter((name) => name.endsWith(".sql"))
      .sort((left, right) => left.localeCompare(right));

    for (const fileName of fileNames) {
      const sql = await readFile(resolve(migrationsDir, fileName), "utf8");
      const checksum = createHash("sha256").update(sql, "utf8").digest("hex");
      const existing = await client.query<{ checksum: string }>(
        "SELECT checksum FROM soma_schema_migrations WHERE name = $1",
        [fileName]
      );

      if (existing.rowCount === 1) {
        if (existing.rows[0]?.checksum !== checksum) {
          throw new Error(`Applied migration ${fileName} has been modified.`);
        }
        skipped.push(fileName);
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO soma_schema_migrations (name, checksum) VALUES ($1, $2)",
          [fileName, checksum]
        );
        await client.query("COMMIT");
        applied.push(fileName);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${fileName} failed: ${(error as Error).message}`, {
          cause: error
        });
      }
    }

    return { applied, skipped };
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
    } finally {
      client.release();
    }
  }
}

export async function runSeedFiles(
  pool: pg.Pool,
  seedsDir = resolve(process.cwd(), "seeds")
): Promise<string[]> {
  const fileNames = (await readdir(seedsDir))
    .filter((name) => name.endsWith(".sql"))
    .sort((left, right) => left.localeCompare(right));
  const executed: string[] = [];

  const client = await pool.connect();
  try {
    for (const fileName of fileNames) {
      const sql = await readFile(resolve(seedsDir, fileName), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("COMMIT");
        executed.push(fileName);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Seed ${fileName} failed: ${(error as Error).message}`, { cause: error });
      }
    }
    return executed;
  } finally {
    client.release();
  }
}
