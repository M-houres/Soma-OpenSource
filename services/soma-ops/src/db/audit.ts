import type { DatabaseClient } from "./transaction.js";

export interface AuditInput {
  actorType: "admin" | "system" | "user";
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export async function writeAudit(db: DatabaseClient, input: AuditInput): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (
       actor_type, actor_id, action, resource_type, resource_id,
       before, after, metadata, ip, user_agent, request_id
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11)`,
    [
      input.actorType,
      input.actorId ?? null,
      input.action,
      input.resourceType,
      input.resourceId ?? null,
      input.before === undefined ? null : JSON.stringify(input.before),
      input.after === undefined ? null : JSON.stringify(input.after),
      JSON.stringify(input.metadata ?? {}),
      input.ip ?? null,
      input.userAgent ?? null,
      input.requestId ?? null
    ]
  );
}
