import { loadConfig } from "../src/config.js";
import { runSeedFiles } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  try {
    const seeds = await runSeedFiles(pool);
    process.stdout.write(`${JSON.stringify({ event: "seeds_complete", executed: seeds })}\n`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({ event: "seed_failed", message: error instanceof Error ? error.message : String(error) })}\n`
  );
  process.exitCode = 1;
});
