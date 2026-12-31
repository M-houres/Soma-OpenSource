import type { DatabaseClient } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";

export const SOMA_REFUND_WINDOW_DAYS = 7;

type RefundStatus = "pending" | "approved" | "rejected" | "cancelled" | "completed";

interface RefundRow {
  id: string;
  user_id: string;
  order_id: string;
  status: RefundStatus;
  reason: string;
  requested_amount_cents: string;
  resolution_note: string | null;
  refund_id: string | null;
  created_at: Date;
  updated_at: Date;
  resolved_at: Date | null;
  order_no?: string;
  phone?: string;
  order_status?: string;
}

interface RefundEligibilityRow {
  order_id: string;
  user_id: string;
  status: string;
  amount_cents: string;
  refunded_amount_cents: string;
  paid_at: Date | null;
}

export interface SerializedRefundRequest {
  id: string;
  orderId: string;
  status: RefundStatus;
  reason: string;
  requestedAmountCents: number;
  resolutionNote: string | null;
  refundId: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  orderNo?: string;
  phone?: string;
  orderStatus?: string;
}

export interface RefundEligibility {
  eligible: boolean;
  amountCents: number;
  reason:
    | "eligible"
    | "order_not_refundable"
    | "refund_window_closed"
    | "already_refunded"
    | "refund_already_requested";
  request: SerializedRefundRequest | null;
}

const REFUND_COLUMNS = `id, user_id, order_id, status, reason, requested_amount_cents,
  resolution_note, refund_id, created_at, updated_at, resolved_at`;

export function serializeRefund(row: RefundRow): SerializedRefundRequest {
  return {
    id: row.id,
    orderId: row.order_id,
    status: row.status,
    reason: row.reason,
    requestedAmountCents: toSafeNumber(BigInt(row.requested_amount_cents), "refundAmountCents"),
    resolutionNote: row.resolution_note,
    refundId: row.refund_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    resolvedAt: row.resolved_at?.toISOString() ?? null,
    ...(row.order_no ? { orderNo: row.order_no } : {}),
    ...(row.phone ? { phone: row.phone } : {}),
    ...(row.order_status ? { orderStatus: row.order_status } : {})
  };
}

async function openRequest(
  db: DatabaseClient,
  orderId: string
): Promise<RefundRow | null> {
  const result = await db.query<RefundRow>(
    `SELECT ${REFUND_COLUMNS} FROM refund_requests
     WHERE order_id = $1 AND status IN ('pending', 'approved')
     ORDER BY created_at DESC LIMIT 1`,
    [orderId]
  );
  return result.rows[0] ?? null;
}

async function evaluateEligibility(
  db: DatabaseClient,
  userId: string,
  orderId: string
): Promise<{ eligibility: RefundEligibility; order: RefundEligibilityRow | null }> {
  const result = await db.query<RefundEligibilityRow>(
    `SELECT id AS order_id, user_id, status, amount_cents, refunded_amount_cents, paid_at
     FROM orders WHERE id = $1 AND user_id = $2`,
    [orderId, userId]
  );
  const order = result.rows[0] ?? null;
  const request = await openRequest(db, orderId);
  const serialized = request ? serializeRefund(request) : null;
  if (!order) {
    throw new AppError(404, "order_not_found", "Order not found.");
  }
  const remaining =
    BigInt(order.amount_cents) > BigInt(order.refunded_amount_cents)
      ? BigInt(order.amount_cents) - BigInt(order.refunded_amount_cents)
      : 0n;
  if (serialized) {
    return {
      eligibility: { eligible: false, amountCents: 0, reason: "refund_already_requested", request: serialized },
      order
    };
  }
  if (order.status === "refunded" || remaining <= 0n) {
    return {
      eligibility: { eligible: false, amountCents: 0, reason: "already_refunded", request: null },
      order
    };
  }
  if (order.status !== "paid" && order.status !== "refund_review") {
    return {
      eligibility: { eligible: false, amountCents: 0, reason: "order_not_refundable", request: null },
      order
    };
  }
  if (
    order.status === "paid" &&
    (!order.paid_at ||
      Date.now() - order.paid_at.getTime() > SOMA_REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000)
  ) {
    return {
      eligibility: { eligible: false, amountCents: 0, reason: "refund_window_closed", request: null },
      order
    };
  }
  return {
    eligibility: {
      eligible: true,
      amountCents: toSafeNumber(remaining, "refundAmountCents"),
      reason: "eligible",
      request: null
    },
    order
  };
}

export async function getRefundEligibility(
  db: DatabaseClient,
  userId: string,
  orderId: string
): Promise<RefundEligibility> {
  return (await evaluateEligibility(db, userId, orderId)).eligibility;
}

export async function listUserRefundRequests(
  db: DatabaseClient,
  userId: string
): Promise<SerializedRefundRequest[]> {
  const result = await db.query<RefundRow>(
    `SELECT ${REFUND_COLUMNS} FROM refund_requests
     WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [userId]
  );
  return result.rows.map(serializeRefund);
}

export async function requestRefund(
  db: DatabaseClient,
  input: { userId: string; orderId: string; reason: string }
): Promise<SerializedRefundRequest> {
  const { eligibility } = await evaluateEligibility(db, input.userId, input.orderId);
  if (!eligibility.eligible) {
    throw new AppError(
      409,
      eligibility.reason,
      "This order cannot be submitted for a refund right now.",
      { reason: eligibility.reason, request: eligibility.request }
    );
  }
  try {
    const result = await db.query<RefundRow>(
      `INSERT INTO refund_requests (user_id, order_id, reason, requested_amount_cents)
       VALUES ($1, $2, $3, $4)
       RETURNING ${REFUND_COLUMNS}`,
      [input.userId, input.orderId, input.reason, eligibility.amountCents.toString()]
    );
    const row = result.rows[0];
    if (!row) throw new Error("Refund request insert failed.");
    return serializeRefund(row);
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new AppError(
        409,
        "refund_already_requested",
        "A refund request is already open for this order."
      );
    }
    throw error;
  }
}

export async function cancelRefundRequest(
  db: DatabaseClient,
  input: { userId: string; refundId: string }
): Promise<SerializedRefundRequest> {
  const result = await db.query<RefundRow>(
    `UPDATE refund_requests
     SET status = 'cancelled', resolved_at = now(), updated_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'pending'
     RETURNING ${REFUND_COLUMNS}`,
    [input.refundId, input.userId]
  );
  const row = result.rows[0];
  if (!row) {
    throw new AppError(409, "refund_not_cancellable", "Only pending refund requests can be cancelled.");
  }
  return serializeRefund(row);
}

export async function listRefundRequestsForAdmin(
  db: DatabaseClient,
  input: { status?: RefundStatus; limit: number; offset: number }
): Promise<{ items: SerializedRefundRequest[]; total: number }> {
  const where = input.status ? "WHERE r.status = $1" : "";
  const values = input.status ? [input.status] : [];
  const count = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM refund_requests r ${where}`,
    values
  );
  const limitIndex = values.length + 1;
  const offsetIndex = values.length + 2;
  const rows = await db.query<RefundRow>(
    `SELECT r.id, r.user_id, r.order_id, r.status, r.reason, r.requested_amount_cents,
            r.resolution_note, r.refund_id, r.created_at, r.updated_at, r.resolved_at,
            o.order_no, o.status AS order_status, u.phone
     FROM refund_requests r
     JOIN orders o ON o.id = r.order_id
     JOIN users u ON u.id = r.user_id
     ${where}
     ORDER BY r.created_at ASC LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    [...values, input.limit, input.offset]
  );
  return {
    items: rows.rows.map(serializeRefund),
    total: Number(count.rows[0]?.count ?? "0")
  };
}

export async function resolveRefundRequest(
  db: DatabaseClient,
  input: {
    refundId: string;
    decision: "approved" | "rejected";
    note: string | null;
    adminId: string;
  }
): Promise<SerializedRefundRequest> {
  const result = await db.query<RefundRow>(
    `UPDATE refund_requests
     SET status = $2, resolution_note = $3, resolved_at = now(), updated_at = now()
     WHERE id = $1 AND status = 'pending'
     RETURNING ${REFUND_COLUMNS}`,
    [input.refundId, input.decision, input.note]
  );
  const row = result.rows[0];
  if (!row) {
    throw new AppError(409, "refund_not_pending", "Only pending refund requests can be resolved.");
  }
  return serializeRefund(row);
}

export async function completeRefundRequestsForOrder(
  db: DatabaseClient,
  orderId: string,
  refundId: string,
  note: string
): Promise<void> {
  await db.query(
    `UPDATE refund_requests
     SET status = 'completed', refund_id = $2, resolution_note = $3,
         resolved_at = now(), updated_at = now()
     WHERE order_id = $1 AND status IN ('pending', 'approved')`,
    [orderId, refundId, note]
  );
}
