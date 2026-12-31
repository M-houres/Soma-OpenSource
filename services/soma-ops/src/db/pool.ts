import pg from "pg";
import type { AppConfig } from "../config.js";

const { Pool } = pg;

export function createPool(config: AppConfig): pg.Pool {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: config.dbPoolMax,
    ssl: config.databaseSsl ? { rejectUnauthorized: true } : undefined,
    application_name: "soma-ops",
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 20_000
  });

  pool.on("error", (error) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "postgres_idle_client_error",
        message: error.message
      })
    );
  });

  return pool;
}
