import type { DatabaseClient } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";

export const SOMA_INVOICE_WINDOW_DAYS = 90;

type InvoiceStatus = "pending" | "issued" | "rejected" | "cancelled";
type InvoiceType = "personal" | "company";

interface InvoiceRow {
  id: string;
  user_id: string;
  order_id: string;
  status: InvoiceStatus;
  invoice_type: InvoiceType;
  title: string;
  tax_id: string | null;
  email: string;
  amount_cents: string;
  note: string | null;
  invoice_number: string | null;
  resolution_note: string | null;
  created_at: Date;
  updated_at: Date;
  resolved_at: Date | null;
  order_no?: string;
  phone?: string;
  order_status?: string;
}

interface InvoiceOrderRow {
  order_id: string;
  user_id: string;
  status: string;
  amount_cents: string;
  refunded_amount_cents: string;
  paid_at: Date | null;
}

export interface SerializedInvoiceRequest {
  id: string;
  orderId: string;
  status: InvoiceStatus;
  invoiceType: InvoiceType;
  title: string;
  taxId: string | null;
  email: string;
  amountCents: number;
  note: string | null;
  invoiceNumber: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  orderNo?: string;
  phone?: string;
  orderStatus?: string;
}

export interface InvoiceEligibility {
  eligible: boolean;
  amountCents: number;
  reason:
    | "eligible"
    | "order_not_invoiceable"
    | "invoice_window_closed"
    | "already_refunded"
    | "invoice_already_requested";
  request: SerializedInvoiceRequest | null;
}

const INVOICE_COLUMNS = `id, user_id, order_id, status, invoice_type, title, tax_id, email,
  amount_cents, note, invoice_number, resolution_note, created_at, updated_at, resolved_at`;

export function serializeInvoice(row: InvoiceRow): SerializedInvoiceRequest {
  return {
    id: row.id,
    orderId: row.order_id,
    status: row.status,
    invoiceType: row.invoice_type,
    title: row.title,
    taxId: row.tax_id,
    email: row.email,
    amountCents: toSafeNumber(BigInt(row.amount_cents), "invoiceAmountCents"),
    note: row.note,
    invoiceNumber: row.invoice_number,
    resolutionNote: row.resolution_note,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    resolvedAt: row.resolved_at?.toISOString() ?? null,
    ...(row.order_no ? { orderNo: row.order_no } : {}),
    ...(row.phone ? { phone: row.phone } : {}),
    ...(row.order_status ? { orderStatus: row.order_status } : {})
  };
}

async function openRequest(db: DatabaseClient, orderId: string): Promise<InvoiceRow | null> {
  const result = await db.query<InvoiceRow>(
    `SELECT ${INVOICE_COLUMNS} FROM invoice_requests
     WHERE order_id = $1 AND status IN ('pending', 'issued')
     ORDER BY created_at DESC LIMIT 1`,
    [orderId]
  );
  return result.rows[0] ?? null;
}

async function evaluateEligibility(
  db: DatabaseClient,
  userId: string,
  orderId: string
): Promise<InvoiceEligibility> {
  const result = await db.query<InvoiceOrderRow>(
    `SELECT id AS order_id, user_id, status, amount_cents, refunded_amount_cents, paid_at
     FROM orders WHERE id = $1 AND user_id = $2`,
    [orderId, userId]
  );
  const order = result.rows[0];
  if (!order) throw new AppError(404, "order_not_found", "Order not found.");
  const request = await openRequest(db, orderId);
  if (request) {
    return {
      eligible: false,
      amountCents: 0,
      reason: "invoice_already_requested",
      request: serializeInvoice(request)
    };
  }
  if (order.status === "refunded" || BigInt(order.refunded_amount_cents) > 0n) {
    return { eligible: false, amountCents: 0, reason: "already_refunded", request: null };
  }
  if (order.status !== "paid" || order.paid_at === null) {
    return { eligible: false, amountCents: 0, reason: "order_not_invoiceable", request: null };
  }
  if (Date.now() - order.paid_at.getTime() > SOMA_INVOICE_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
    return { eligible: false, amountCents: 0, reason: "invoice_window_closed", request: null };
  }
  return {
    eligible: true,
    amountCents: toSafeNumber(BigInt(order.amount_cents), "invoiceAmountCents"),
    reason: "eligible",
    request: null
  };
}

export async function getInvoiceEligibility(
  db: DatabaseClient,
  userId: string,
  orderId: string
): Promise<InvoiceEligibility> {
  return evaluateEligibility(db, userId, orderId);
}

export async function listUserInvoiceRequests(
  db: DatabaseClient,
  userId: string
): Promise<SerializedInvoiceRequest[]> {
  const result = await db.query<InvoiceRow>(
    `SELECT ${INVOICE_COLUMNS} FROM invoice_requests
     WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [userId]
  );
  return result.rows.map(serializeInvoice);
}

export async function requestInvoice(
  db: DatabaseClient,
  input: {
    userId: string;
    orderId: string;
    invoiceType: InvoiceType;
    title: string;
    taxId: string | null;
    email: string;
    note: string | null;
  }
): Promise<SerializedInvoiceRequest> {
  const eligibility = await evaluateEligibility(db, input.userId, input.orderId);
  if (!eligibility.eligible) {
    throw new AppError(
      409,
      eligibility.reason,
      "This order cannot be invoiced right now.",
      { reason: eligibility.reason, request: eligibility.request }
    );
  }
  try {
    const result = await db.query<InvoiceRow>(
      `INSERT INTO invoice_requests
         (user_id, order_id, invoice_type, title, tax_id, email, amount_cents, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${INVOICE_COLUMNS}`,
      [
        input.userId,
        input.orderId,
        input.invoiceType,
        input.title,
        input.taxId,
        input.email,
        eligibility.amountCents.toString(),
        input.note
      ]
    );
    const row = result.rows[0];
    if (!row) throw new Error("Invoice request insert failed.");
    return serializeInvoice(row);
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new AppError(
        409,
        "invoice_already_requested",
        "An invoice request is already open for this order."
      );
    }
    throw error;
  }
}

export async function cancelInvoiceRequest(
  db: DatabaseClient,
  input: { userId: string; invoiceId: string }
): Promise<SerializedInvoiceRequest> {
  const result = await db.query<InvoiceRow>(
    `UPDATE invoice_requests
     SET status = 'cancelled', resolved_at = now(), updated_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'pending'
     RETURNING ${INVOICE_COLUMNS}`,
    [input.invoiceId, input.userId]
  );
  const row = result.rows[0];
  if (!row) {
    throw new AppError(409, "invoice_not_cancellable", "Only pending invoice requests can be cancelled.");
  }
  return serializeInvoice(row);
}

export async function listInvoiceRequestsForAdmin(
  db: DatabaseClient,
  input: { status?: InvoiceStatus; limit: number; offset: number }
): Promise<{ items: SerializedInvoiceRequest[]; total: number }> {
  const where = input.status ? "WHERE i.status = $1" : "";
  const values = input.status ? [input.status] : [];
  const count = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM invoice_requests i ${where}`,
    values
  );
  const limitIndex = values.length + 1;
  const offsetIndex = values.length + 2;
  const rows = await db.query<InvoiceRow>(
    `SELECT i.id, i.user_id, i.order_id, i.status, i.invoice_type, i.title, i.tax_id, i.email,
            i.amount_cents, i.note, i.invoice_number, i.resolution_note,
            i.created_at, i.updated_at, i.resolved_at,
            o.order_no, o.status AS order_status, u.phone
     FROM invoice_requests i
     JOIN orders o ON o.id = i.order_id
     JOIN users u ON u.id = i.user_id
     ${where}
     ORDER BY i.created_at ASC LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    [...values, input.limit, input.offset]
  );
  return {
    items: rows.rows.map(serializeInvoice),
    total: Number(count.rows[0]?.count ?? "0")
  };
}

export async function resolveInvoiceRequest(
  db: DatabaseClient,
  input: {
    invoiceId: string;
    decision: "issued" | "rejected";
    invoiceNumber: string | null;
    note: string | null;
    adminId: string;
  }
): Promise<SerializedInvoiceRequest> {
  const result = await db.query<InvoiceRow>(
    `UPDATE invoice_requests
     SET status = $2, invoice_number = $3, resolution_note = $4,
         resolved_at = now(), updated_at = now()
     WHERE id = $1 AND status = 'pending'
     RETURNING ${INVOICE_COLUMNS}`,
    [input.invoiceId, input.decision, input.invoiceNumber, input.note]
  );
  const row = result.rows[0];
  if (!row) {
    throw new AppError(409, "invoice_not_pending", "Only pending invoice requests can be resolved.");
  }
  return serializeInvoice(row);
}
