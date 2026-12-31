import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import type { AppConfig } from "../config.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { executeAdminMutation } from "./admin-common.js";
import { AppError, parseInput } from "../lib/errors.js";
import { parsePagination, serializedLedgerRow } from "../lib/serialize.js";
import { expireStaleOrders } from "../services/order-service.js";
import {
  listRefundRequestsForAdmin,
  resolveRefundRequest
} from "../services/refund-request-service.js";
import {
  listInvoiceRequestsForAdmin,
  resolveInvoiceRequest
} from "../services/invoice-request-service.js";

const orderQuerySchema = z.object({
  userId: z.string().uuid().optional(),
  status: z.string().max(32).optional(),
  kind: z.enum(["credit_package", "case_product"]).optional(),
  orderNo: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});
const paymentEventQuerySchema = z.object({
  orderId: z.string().uuid().optional(),
  orderNo: z.string().max(64).optional(),
  status: z.string().max(32).optional(),
  provider: z.string().max(64).optional(),
  providerEventId: z.string().max(128).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
}).refine((value) => !value.from || !value.to || value.to > value.from, {
  message: "to must be later than from",
  path: ["to"]
});
const auditQuerySchema = z.object({
  action: z.string().max(128).optional(),
  resourceType: z.string().max(64).optional(),
  resourceId: z.string().max(128).optional(),
  actorId: z.string().max(128).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export async function registerAdminOrderRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { config, pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/orders", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(orderQuerySchema, request.query);
    await expireStaleOrders(pool, query.userId ? { userId: query.userId } : {});
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (query.userId) {
      values.push(query.userId);
      conditions.push(`o.user_id = $${values.length}`);
    }
    if (query.status) {
      values.push(query.status);
      conditions.push(`o.status = $${values.length}`);
    }
    if (query.kind) {
      values.push(query.kind);
      conditions.push(`o.kind = $${values.length}`);
    }
    if (query.orderNo) {
      values.push(query.orderNo);
      conditions.push(`o.order_no = $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countValues = [...values];
    values.push(query.limit, query.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM orders o ${where}`, countValues),
      pool.query(
        `SELECT o.*, u.phone FROM orders o JOIN users u ON u.id = o.user_id
         ${where} ORDER BY o.created_at DESC LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
        values
      )
    ]);
    return {
      items: rows.rows,
      total: Number(countResult.rows[0]?.count ?? "0"),
      limit: query.limit,
      offset: query.offset
    };
  });

  app.get<{ Params: { id: string } }>("/v1/admin/orders/:id", { preHandler: adminAuth }, async (request) => {
    const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
    await expireStaleOrders(pool, { orderId: params.id });
    const [order, events] = await Promise.all([
      pool.query(`SELECT o.*, u.phone FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = $1`, [
        params.id
      ]),
      pool.query(`SELECT * FROM payment_events WHERE order_id = $1 ORDER BY received_at DESC`, [params.id])
    ]);
    if (!order.rows[0]) throw new AppError(404, "order_not_found", "Order not found.");
    return { order: order.rows[0], paymentEvents: events.rows };
  });

  app.get("/v1/admin/payment-events", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(paymentEventQuerySchema, request.query);
    const joinOrder = query.orderNo ? "JOIN orders o ON o.id = pe.order_id" : "";
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (query.orderId) {
      values.push(query.orderId);
      conditions.push(`pe.order_id = $${values.length}`);
    }
    if (query.orderNo) {
      values.push(query.orderNo);
      conditions.push(`o.order_no = $${values.length}`);
    }
    if (query.status) {
      values.push(query.status);
      conditions.push(`pe.processing_status = $${values.length}`);
    }
    if (query.provider) {
      values.push(query.provider);
      conditions.push(`pe.provider = $${values.length}`);
    }
    if (query.providerEventId) {
      values.push(query.providerEventId);
      conditions.push(`pe.provider_event_id = $${values.length}`);
    }
    if (query.from) {
      values.push(query.from);
      conditions.push(`pe.received_at >= $${values.length}`);
    }
    if (query.to) {
      values.push(query.to);
      conditions.push(`pe.received_at < $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countValues = [...values];
    values.push(query.limit, query.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM payment_events pe ${joinOrder} ${where}`,
        countValues
      ),
      pool.query(
        `SELECT pe.*${joinOrder ? ", o.order_no, o.status AS order_status" : ""}
         FROM payment_events pe ${joinOrder} ${where}
         ORDER BY pe.received_at DESC, pe.id DESC
         LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
        values
      )
    ]);
    return {
      items: rows.rows,
      total: Number(countResult.rows[0]?.count ?? "0"),
      limit: query.limit,
      offset: query.offset
    };
  });

  app.get<{ Params: { id: string } }>(
    "/v1/admin/payment-events/:id",
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const [event, order] = await Promise.all([
        pool.query("SELECT * FROM payment_events WHERE id = $1", [params.id]),
        pool.query(
          `SELECT o.id, o.order_no, o.user_id, u.phone, o.kind, o.status,
                  o.amount_cents, o.currency, o.points_to_grant, o.created_at, o.paid_at
           FROM payment_events pe
           JOIN orders o ON o.id = pe.order_id
           JOIN users u ON u.id = o.user_id
           WHERE pe.id = $1`,
          [params.id]
        )
      ]);
      if (!event.rows[0]) throw new AppError(404, "payment_event_not_found", "Payment event not found.");
      return { event: event.rows[0], order: order.rows[0] ?? null };
    }
  );

  app.get("/v1/admin/payment-health", { preHandler: adminAuth }, async () => {
    const overdueSeconds = Math.max(
      900,
      Math.ceil(config.orderReconcileIntervalMs / 1000) * 10
    );
    const [summaryResult, statusResult, candidates, attentionEvents] = await Promise.all([
      pool.query<{
        orders_awaiting_reconciliation: string;
        orders_overdue_for_reconciliation: string;
        stale_unpaid_orders: string;
        refund_review_orders: string;
        payment_failed_orders_24h: string;
        payment_events_attention_24h: string;
        unverified_payment_events_24h: string;
        accepted_payment_events_24h: string;
        last_payment_event_at: Date | null;
      }>(
        `SELECT
           (SELECT count(*) FROM orders
             WHERE status IN ('payment_created', 'expired', 'cancelled')
               AND paid_at IS NULL
               AND payment_closed_at IS NULL
               AND created_at > now() - ($1::text || ' hours')::interval
               AND created_at <= now() - ($2::text || ' seconds')::interval)::text
             AS orders_awaiting_reconciliation,
           (SELECT count(*) FROM orders
             WHERE status IN ('payment_created', 'expired', 'cancelled')
               AND paid_at IS NULL
               AND payment_closed_at IS NULL
               AND created_at > now() - ($1::text || ' hours')::interval
               AND created_at <= now() - ($3::text || ' seconds')::interval)::text
             AS orders_overdue_for_reconciliation,
           (SELECT count(*) FROM orders
             WHERE status IN ('pending_payment', 'payment_created')
               AND payment_closed_at IS NULL
               AND expires_at <= now())::text AS stale_unpaid_orders,
           (SELECT count(*) FROM orders WHERE status = 'refund_review')::text
             AS refund_review_orders,
           (SELECT count(*) FROM orders
             WHERE status = 'payment_failed'
               AND created_at >= now() - interval '24 hours')::text
             AS payment_failed_orders_24h,
           (SELECT count(*) FROM payment_events
             WHERE received_at >= now() - interval '24 hours'
               AND processing_status IN ('unknown_order', 'amount_mismatch', 'review_required', 'error'))::text
             AS payment_events_attention_24h,
           (SELECT count(*) FROM payment_events
             WHERE received_at >= now() - interval '24 hours'
               AND signature_verified = false)::text AS unverified_payment_events_24h,
           (SELECT count(*) FROM payment_events
             WHERE received_at >= now() - interval '24 hours'
               AND processing_status = 'accepted')::text AS accepted_payment_events_24h,
           (SELECT max(received_at) FROM payment_events) AS last_payment_event_at`,
        [
          String(config.orderReconcileMaxAgeHours),
          String(config.orderReconcileMinAgeSeconds),
          String(overdueSeconds)
        ]
      ),
      pool.query<{ processing_status: string; count: string }>(
        `SELECT processing_status, count(*)::text AS count
         FROM payment_events
         WHERE received_at >= now() - interval '24 hours'
         GROUP BY processing_status
         ORDER BY processing_status`
      ),
      pool.query(
        `SELECT o.id, o.order_no, o.kind, o.status, o.amount_cents, o.currency,
                o.expires_at, o.created_at,
                floor(extract(epoch FROM (now() - o.created_at)))::bigint::text AS age_seconds
         FROM orders o
         WHERE o.status IN ('payment_created', 'expired', 'cancelled')
           AND o.paid_at IS NULL
           AND o.payment_closed_at IS NULL
           AND o.created_at > now() - ($1::text || ' hours')::interval
           AND o.created_at <= now() - ($2::text || ' seconds')::interval
         ORDER BY o.created_at ASC
         LIMIT 20`,
        [String(config.orderReconcileMaxAgeHours), String(config.orderReconcileMinAgeSeconds)]
      ),
      pool.query(
        `SELECT pe.id, pe.provider, pe.provider_event_id, pe.event_type, pe.order_id,
                o.order_no, o.status AS order_status, pe.processing_status,
                pe.processing_note, pe.amount_cents, pe.event_created_at, pe.received_at
         FROM payment_events pe
         LEFT JOIN orders o ON o.id = pe.order_id
         WHERE pe.received_at >= now() - interval '24 hours'
           AND pe.processing_status IN ('unknown_order', 'amount_mismatch', 'review_required', 'error')
         ORDER BY pe.received_at DESC, pe.id DESC
         LIMIT 20`
      )
    ]);

    const row = summaryResult.rows[0];
    if (!row) throw new Error("Payment health aggregate did not return a row.");
    return {
      generatedAt: new Date(),
      providerConfigured: config.wechat !== null,
      reconciliationEnabled: config.wechat !== null,
      reconciliationOverdueSeconds: overdueSeconds,
      window: {
        intervalMs: config.orderReconcileIntervalMs,
        minAgeSeconds: config.orderReconcileMinAgeSeconds,
        maxAgeHours: config.orderReconcileMaxAgeHours,
        batchSize: config.orderReconcileBatchSize
      },
      summary: {
        ordersAwaitingReconciliation: Number(row.orders_awaiting_reconciliation),
        ordersOverdueForReconciliation: Number(row.orders_overdue_for_reconciliation),
        staleUnpaidOrders: Number(row.stale_unpaid_orders),
        refundReviewOrders: Number(row.refund_review_orders),
        paymentFailedOrders24h: Number(row.payment_failed_orders_24h),
        paymentEventsAttention24h: Number(row.payment_events_attention_24h),
        unverifiedPaymentEvents24h: Number(row.unverified_payment_events_24h),
        acceptedPaymentEvents24h: Number(row.accepted_payment_events_24h)
      },
      lastPaymentEventAt: row.last_payment_event_at,
      eventStatusCounts24h: statusResult.rows.map((status) => ({
        processingStatus: status.processing_status,
        count: Number(status.count)
      })),
      reconciliationCandidates: candidates.rows.map((candidate) => ({
        ...candidate,
        ageSeconds: Number(candidate.age_seconds)
      })),
      attentionEvents: attentionEvents.rows
    };
  });

  app.get("/v1/admin/audit-logs", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(auditQuerySchema, request.query);
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (query.action) {
      values.push(query.action);
      conditions.push(`action = $${values.length}`);
    }
    if (query.resourceType) {
      values.push(query.resourceType);
      conditions.push(`resource_type = $${values.length}`);
    }
    if (query.resourceId) {
      values.push(query.resourceId);
      conditions.push(`resource_id = $${values.length}`);
    }
    if (query.actorId) {
      values.push(query.actorId);
      conditions.push(`actor_id = $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countValues = [...values];
    values.push(query.limit, query.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM audit_logs ${where}`, countValues),
      pool.query(
        `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC, id DESC
         LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
        values
      )
    ]);
    return {
      items: rows.rows,
      total: Number(countResult.rows[0]?.count ?? "0"),
      limit: query.limit,
      offset: query.offset
    };
  });

  app.get("/v1/admin/usage-records", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(
      z.object({
        userId: z.string().uuid().optional(),
        modelKey: z.string().max(128).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
        offset: z.coerce.number().int().min(0).default(0)
      }),
      request.query
    );
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (query.userId) {
      values.push(query.userId);
      conditions.push(`user_id = $${values.length}`);
    }
    if (query.modelKey) {
      values.push(query.modelKey);
      conditions.push(`model_key = $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countValues = [...values];
    values.push(query.limit, query.offset);
    const limitIndex = values.length - 1;
    const offsetIndex = values.length;
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM usage_records ${where}`, countValues),
      pool.query(
        `SELECT * FROM usage_records ${where} ORDER BY created_at DESC
         LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
        values
      )
    ]);
    return {
      items: rows.rows,
      total: Number(countResult.rows[0]?.count ?? "0"),
      limit: query.limit,
      offset: query.offset
    };
  });

  app.get("/v1/admin/ledger", { preHandler: adminAuth }, async (request) => {
    const pagination = parsePagination(request.query);
    const [countResult, rows] = await Promise.all([
      pool.query<{ count: string }>("SELECT count(*)::text AS count FROM credit_ledger"),
      pool.query(`SELECT * FROM credit_ledger ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2`, [
        pagination.limit,
        pagination.offset
      ])
    ]);
    return {
      items: rows.rows.map(serializedLedgerRow),
      total: Number(countResult.rows[0]?.count ?? "0"),
      ...pagination
    };
  });

  app.post<{ Params: { id: string } }>(
    "/v1/admin/orders/:id/manual-refund",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(
        z.object({
          reason: z.string().trim().min(5).max(500),
          externalRefundReference: z.string().trim().min(3).max(256),
          externalRefundConfirmed: z
            .boolean()
            .refine((value) => value, "Confirm that the external provider refund has completed."),
          refundAmountCents: z.number().int().positive().optional(),
          reversePoints: z.boolean().default(true),
          revokeEntitlement: z.boolean().default(true)
        }),
        request.body
      );
      const response = await executeAdminMutation(request, pool, async (client, context) => {
        const result = await services.orderService.manualRefund(client, {
          adminId: request.adminAuth!.adminId,
          orderId: params.id,
          reason: input.reason,
          externalRefundReference: input.externalRefundReference,
          externalRefundConfirmed: true,
          refundAmountCents: input.refundAmountCents,
          reversePoints: input.reversePoints,
          revokeEntitlement: input.revokeEntitlement,
          ip: context.ip,
          userAgent: context.userAgent,
          requestId: context.requestId
        });
        return { statusCode: 200, body: result, resourceId: params.id };
      });
      return reply.code(response.statusCode).send({
        ...response.body,
        replayed: response.replayed || response.body.replayed === true
      });
    }
  );

  app.get("/v1/admin/refunds", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(
      z.object({
        status: z
          .enum(["pending", "approved", "rejected", "cancelled", "completed"])
          .optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
        offset: z.coerce.number().int().min(0).default(0)
      }),
      request.query
    );
    const result = await listRefundRequestsForAdmin(pool, query);
    return { ...result, limit: query.limit, offset: query.offset };
  });

  app.post<{ Params: { id: string } }>(
    "/v1/admin/refunds/:id/decision",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(
        z
          .object({
            decision: z.enum(["approved", "rejected"]),
            note: z.string().trim().max(500).optional()
          })
          .strict(),
        request.body
      );
      const response = await executeAdminMutation(request, pool, async (client) => {
        const refund = await resolveRefundRequest(client, {
          refundId: params.id,
          decision: input.decision,
          note: input.note ?? null,
          adminId: request.adminAuth!.adminId
        });
        return {
          statusCode: 200,
          body: { refund },
          resourceId: refund.id,
          audit: {
            action: `refund.${input.decision}`,
            resourceType: "refund_request",
            resourceId: refund.id,
            after: { status: refund.status, note: input.note ?? null }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.get("/v1/admin/invoices", { preHandler: adminAuth }, async (request) => {
    const query = parseInput(
      z.object({
        status: z.enum(["pending", "issued", "rejected", "cancelled"]).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
        offset: z.coerce.number().int().min(0).default(0)
      }),
      request.query
    );
    const result = await listInvoiceRequestsForAdmin(pool, query);
    return { ...result, limit: query.limit, offset: query.offset };
  });

  app.post<{ Params: { id: string } }>(
    "/v1/admin/invoices/:id/decision",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params);
      const input = parseInput(
        z
          .object({
            decision: z.enum(["issued", "rejected"]),
            invoiceNumber: z.string().trim().max(128).optional(),
            note: z.string().trim().max(500).optional()
          })
          .strict(),
        request.body
      );
      if (input.decision === "issued" && !input.invoiceNumber) {
        throw new AppError(
          400,
          "invoice_number_required",
          "An issued invoice needs its invoice number."
        );
      }
      const response = await executeAdminMutation(request, pool, async (client) => {
        const invoice = await resolveInvoiceRequest(client, {
          invoiceId: params.id,
          decision: input.decision,
          invoiceNumber: input.invoiceNumber ?? null,
          note: input.note ?? null,
          adminId: request.adminAuth!.adminId
        });
        return {
          statusCode: 200,
          body: { invoice },
          resourceId: invoice.id,
          audit: {
            action: `invoice.${input.decision}`,
            resourceType: "invoice_request",
            resourceId: invoice.id,
            after: {
              status: invoice.status,
              invoiceNumber: invoice.invoiceNumber,
              note: input.note ?? null
            }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
