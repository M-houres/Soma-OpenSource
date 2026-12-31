import type pg from "pg";
import { AppError } from "../lib/errors.js";

export type DatabaseClient = pg.Pool | pg.PoolClient;

export async function withTransaction<T>(
  pool: pg.Pool,
  handler: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await handler(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The original error is more actionable than a failed rollback.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function withSerializableTransaction<T>(
  pool: pg.Pool,
  handler: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    const result = await handler(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original error.
    }
    if ((error as { code?: string }).code === "40001") {
      throw new AppError(409, "transaction_retry", "The operation conflicted; retry the request.");
    }
    throw error;
  } finally {
    client.release();
  }
}
