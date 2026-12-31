import type pg from "pg";
import { AppError } from "../lib/errors.js";
import { withTransaction } from "./transaction.js";

export interface IdempotencyIdentity {
  scope: string;
  actorType: "user" | "admin" | "internal";
  actorId: string;
  key: string;
  requestHash: string;
}

export interface IdempotentResponse<T = unknown> {
  statusCode: number;
  body: T;
  resourceId?: string;
  replayed: boolean;
}

interface StoredResponse {
  status_code: number;
  response_body: unknown;
  request_hash: string;
  status: "processing" | "completed";
  resource_id: string | null;
}

export async function executeIdempotent<T>(
  pool: pg.Pool,
  identity: IdempotencyIdentity,
  handler: (client: pg.PoolClient) => Promise<{ statusCode: number; body: T; resourceId?: string }>
): Promise<IdempotentResponse<T>> {
  return withTransaction(pool, async (client) => {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO idempotency_keys (
         scope, actor_type, actor_id, idempotency_key, request_hash
       ) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (scope, actor_type, actor_id, idempotency_key) DO NOTHING
       RETURNING id`,
      [identity.scope, identity.actorType, identity.actorId, identity.key, identity.requestHash]
    );

    if (inserted.rowCount === 1) {
      const response = await handler(client);
      await client.query(
        `UPDATE idempotency_keys
         SET status = 'completed', response_status = $2, response_body = $3::jsonb,
             resource_id = $4, completed_at = now()
         WHERE id = $1`,
        [
          inserted.rows[0]?.id,
          response.statusCode,
          JSON.stringify(response.body),
          response.resourceId ?? null
        ]
      );
      return { ...response, replayed: false };
    }

    const existing = await client.query<StoredResponse>(
      `SELECT response_status AS status_code, response_body, request_hash, status, resource_id
       FROM idempotency_keys
       WHERE scope = $1 AND actor_type = $2 AND actor_id = $3 AND idempotency_key = $4
       FOR UPDATE`,
      [identity.scope, identity.actorType, identity.actorId, identity.key]
    );
    const row = existing.rows[0];
    if (!row) throw new Error("Idempotency conflict could not be read.");
    if (row.request_hash !== identity.requestHash) {
      throw new AppError(
        409,
        "idempotency_key_reuse",
        "The idempotency key was already used with a different request."
      );
    }
    if (row.status !== "completed" || row.status_code === null) {
      throw new AppError(409, "idempotency_in_progress", "The original request is still in progress.");
    }

    return {
      statusCode: row.status_code,
      body: row.response_body as T,
      resourceId: row.resource_id ?? undefined,
      replayed: true
    };
  });
}
