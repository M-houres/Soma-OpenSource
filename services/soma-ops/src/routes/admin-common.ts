import type { FastifyRequest } from "fastify";
import type pg from "pg";
import type { DatabaseClient } from "../db/transaction.js";
import { executeIdempotent, type IdempotentResponse } from "../db/idempotency.js";
import { writeAudit } from "../db/audit.js";
import { requireSuperAdmin } from "../auth-hooks.js";
import { deterministicRequestHash } from "../lib/hash.js";
import { getIdempotencyKey, requestIp, requestPath, requestUserAgent } from "../lib/request.js";

export interface AdminMutationContext {
  idempotencyKey: string;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

export interface AdminAuditDescriptor {
  action: string;
  resourceType: string;
  resourceId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}

export interface AdminMutationResult<T> {
  statusCode: number;
  body: T;
  resourceId?: string;
  audit?: AdminAuditDescriptor;
}

export async function executeAdminMutation<T>(
  request: FastifyRequest,
  pool: pg.Pool,
  handler: (client: DatabaseClient, context: AdminMutationContext) => Promise<AdminMutationResult<T>>,
  options: { requestHashBody?: unknown } = {}
): Promise<IdempotentResponse<T>> {
  requireSuperAdmin(request);
  const admin = request.adminAuth;
  if (!admin) throw new Error("Administrator context is missing.");
  const idempotencyKey = getIdempotencyKey(request, true)!;
  const context: AdminMutationContext = {
    idempotencyKey,
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    requestId: request.id
  };

  return executeIdempotent(
    pool,
    {
      scope: `${request.method} ${requestPath(request)}`,
      actorType: "admin",
      actorId: admin.adminId,
      key: idempotencyKey,
      requestHash: deterministicRequestHash({
        params: request.params,
        query: request.query,
        body: options.requestHashBody === undefined ? request.body : options.requestHashBody
      })
    },
    async (client) => {
      const result = await handler(client, context);
      if (result.audit) {
        await writeAudit(client, {
          actorType: "admin",
          actorId: admin.adminId,
          action: result.audit.action,
          resourceType: result.audit.resourceType,
          resourceId: result.audit.resourceId ?? result.resourceId ?? null,
          before: result.audit.before,
          after: result.audit.after,
          metadata: result.audit.metadata,
          ip: context.ip,
          userAgent: context.userAgent,
          requestId: context.requestId
        });
      }
      return { statusCode: result.statusCode, body: result.body, resourceId: result.resourceId };
    }
  );
}
