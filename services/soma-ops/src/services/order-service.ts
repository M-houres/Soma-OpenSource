import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import type { AppConfig } from "../config.js";
import { writeAudit } from "../db/audit.js";
import { applyLedgerEntry, getCreditBalance, getReservedPoints } from "../db/ledger.js";
import { getCommerceSettings } from "../db/settings.js";
import { isUniqueViolation } from "../lib/errors.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";
import { withTransaction, type DatabaseClient } from "../db/transaction.js";
import {
  decidePaymentClose,
  decidePaymentSuccess,
  planRefundReversal
} from "../domain/order.js";
import { completeRefundRequestsForOrder } from "./refund-request-service.js";
import type {
  PaymentCloseResult,
  PaymentProvider,
  ProviderPaymentEvent
} from "../providers/payment.js";
import { assertPaymentProviderConfigured } from "../providers/payment.js";
import { grantCaseEntitlement } from "./entitlement-service.js";
import { assertCasePackageDeliverable } from "./case-package-delivery.js";
import type { SomaCasePackageStorage } from "./case-package-storage.js";
import { assertPaidSalesReady, isPackagePaidSalesEnabled } from "./paid-sales-gate.js";

interface OrderRow {
  id: string;
  order_no: string;
  user_id: string;
  kind: "credit_package" | "case_product";
  credit_package_id: string | null;
  case_product_id: string | null;
  status: string;
  amount_cents: string;
  currency: string;
  points_to_grant: string;
  points_granted: string;
  payment_provider: string;
  pay_payload: unknown;
  provider_transaction_id: string | null;
  metadata: unknown;
  expires_at: Date;
  paid_at: Date | null;
  refunded_at: Date | null;
  refunded_amount_cents: string;
  reversed_points: string;
  payment_closed_at: Date | null;
  created_at: Date;
}

export interface SerializedOrder {
  id: string;
  orderNo: string;
  userId: string;
  kind: "credit_package" | "case_product";
  status: string;
  amountCents: number;
  currency: string;
  pointsToGrant: number;
  pointsGranted: number;
  paymentProvider: string;
  payPayload: unknown;
  providerTransactionId: string | null;
  metadata: unknown;
  expiresAt: Date;
  paidAt: Date | null;
  refundedAt: Date | null;
  refundedAmountCents: number;
  reversedPoints: number;
  paymentClosedAt: Date | null;
  createdAt: Date;
}

export function serializeOrder(row: OrderRow): SerializedOrder {
  return {
    id: row.id,
    orderNo: row.order_no,
    userId: row.user_id,
    kind: row.kind,
    status: row.status,
    amountCents: toSafeNumber(row.amount_cents, "amountCents"),
    currency: row.currency,
    pointsToGrant: toSafeNumber(row.points_to_grant, "pointsToGrant"),
    pointsGranted: toSafeNumber(row.points_granted, "pointsGranted"),
    paymentProvider: row.payment_provider,
    payPayload: row.pay_payload,
    providerTransactionId: row.provider_transaction_id,
    metadata: row.metadata,
    expiresAt: row.expires_at,
    paidAt: row.paid_at,
    refundedAt: row.refunded_at,
    refundedAmountCents: toSafeNumber(row.refunded_amount_cents, "refundedAmountCents"),
    reversedPoints: toSafeNumber(row.reversed_points, "reversedPoints"),
    paymentClosedAt: row.payment_closed_at,
    createdAt: row.created_at
  };
}

export function serializeUserOrder(row: OrderRow): SerializedOrder {
  const order = serializeOrder(row);
  const metadata =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {};

  return {
    ...order,
    metadata:
      metadata.productSnapshot === undefined ? {} : { productSnapshot: metadata.productSnapshot }
  };
}

function generateOrderNo(): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `SO${date}${randomBytes(10).toString("hex").toUpperCase()}`;
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function orderDescription(order: OrderRow): string {
  const metadata = metadataRecord(order.metadata);
  const snapshot = metadataRecord(metadata.productSnapshot);
  const label =
    typeof snapshot.name === "string"
      ? snapshot.name
      : typeof snapshot.title === "string"
        ? snapshot.title
        : null;
  if (label) {
    return order.kind === "credit_package"
      ? creditPackageOrderDescription(label)
      : `Soma case - ${label}`;
  }
  return `Soma order - ${order.order_no}`;
}

interface OrderRefundRow {
  id: string;
  refund_amount_cents: string;
  requested_points: string;
  reversed_points: string;
  outstanding_points: string;
  entitlement_revoked: boolean;
  outcome: "applied" | "review_required" | "written_off";
}

interface RefundApplicationInput {
  source: "provider" | "manual";
  provider: string | null;
  providerEventId: string | null;
  providerRefundId: string | null;
  externalReference: string | null;
  refundAmountCents: bigint;
  reversePoints: boolean;
  revokeEntitlement: boolean;
  reason: string;
  adminId: string | null;
  metadata: Record<string, unknown>;
}

interface RefundApplicationResult {
  refund: OrderRefundRow;
  status: string;
  reversedPoints: bigint;
  outstandingPoints: bigint;
  replayed: boolean;
}

/**
 * Reconcile unpaid orders whose provider checkout window has elapsed. The
 * create-order path already performs this lazily for the same product, but
 * read surfaces must not keep presenting a stale `payment_created` state.
 * A late verified payment remains authoritative and can still transition an
 * expired order to paid through the webhook state machine.
 */
export async function expireStaleOrders(
  db: DatabaseClient,
  filter: Readonly<{ userId?: string; orderId?: string }> = {}
): Promise<number> {
  const conditions = ["status IN ('pending_payment', 'payment_created')", "expires_at <= now()"];
  const values: string[] = [];
  if (filter.userId) {
    values.push(filter.userId);
    conditions.push(`user_id = $${values.length}`);
  }
  if (filter.orderId) {
    values.push(filter.orderId);
    conditions.push(`id = $${values.length}`);
  }
  const result = await db.query(
    `UPDATE orders
        SET status = 'expired', updated_at = now()
      WHERE ${conditions.join(" AND ")}`,
    values
  );
  return result.rowCount ?? 0;
}

export interface PaymentCloseSweepResult {
  checked: number;
  closed: number;
  alreadyPaid: number;
  skipped: number;
  failed: number;
  failures: Array<{ orderId: string; orderNo: string; errorCode: string | null }>;
}

export interface CreateOrderResult {
  order: SerializedOrder;
  replayed: boolean;
}

export interface PaymentEventResult {
  status: string;
  orderId: string | null;
  duplicate: boolean;
}

export interface PaymentReconciliationResult {
  checked: number;
  accepted: number;
  reviewRequired: number;
  skipped: number;
  failed: number;
  failures: Array<{
    orderId: string;
    orderNo: string;
    errorName: string;
    errorCode: string | null;
  }>;
}

export class OrderService {
  constructor(
    private readonly pool: pg.Pool,
    private readonly config: AppConfig,
    private readonly paymentProvider: PaymentProvider,
    private readonly casePackageStorage: SomaCasePackageStorage | null
  ) {}

  async createOrder(
    userId: string,
    input:
      { kind: "credit_package"; productId: string } | { kind: "case_product"; productId: string },
    idempotencyKey: string
  ): Promise<CreateOrderResult> {
    await assertPaidSalesReady(this.pool);
    assertPaymentProviderConfigured(this.paymentProvider);

    const created = await withTransaction(this.pool, async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `order:${userId}:${idempotencyKey}`
      ]);

      const existing = await client.query<OrderRow>(
        `SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2 FOR UPDATE`,
        [userId, idempotencyKey]
      );
      if (existing.rows[0]) {
        const order = existing.rows[0];
        const description = orderDescription(order);
        if (
          order.status === "paid" ||
          order.status === "refund_review" ||
          order.status === "refunded" ||
          (order.status === "payment_created" && order.pay_payload !== null)
        ) {
          return { order, shouldCreate: false as const, description };
        }
        if (order.status === "pending_payment" || order.status === "payment_failed") {
          return { order, shouldCreate: true as const, description };
        }
        throw new AppError(
          409,
          "order_already_exists",
          "An order already exists for this idempotency key.",
          {
            orderId: order.id,
            status: order.status
          }
        );
      }

      const userResult = await client.query<{ status: "active" | "banned" }>(
        "SELECT status FROM users WHERE id = $1",
        [userId]
      );
      if (!userResult.rows[0]) throw new AppError(404, "user_not_found", "User not found.");
      if (userResult.rows[0].status === "banned")
        throw new AppError(403, "account_banned", "The account is banned.");

      const commerce = await getCommerceSettings(client);
      let amountCents: bigint;
      let pointsToGrant = 0n;
      let description: string;
      let metadata: Record<string, unknown>;
      let creditPackageId: string | null = null;
      let caseProductId: string | null = null;

      if (input.kind === "credit_package") {
        await assertPaidSalesReady(client);
        const productResult = await client.query<{
          id: string;
          name: string;
          price_cents: string;
          points: string;
          is_active: boolean;
          metadata: unknown;
        }>(
          "SELECT id, name, price_cents, points, is_active, metadata FROM credit_packages WHERE id = $1",
          [input.productId]
        );
        const product = productResult.rows[0];
        if (!product || !product.is_active || !isPackagePaidSalesEnabled(product.metadata)) {
          throw new AppError(404, "credit_package_not_found", "Recharge package not found.");
        }
        creditPackageId = product.id;
        amountCents = BigInt(product.price_cents);
        pointsToGrant = BigInt(product.points);
        description = creditPackageOrderDescription(product.name);
        metadata = {
          productSnapshot: {
            id: product.id,
            name: product.name,
            priceCents: product.price_cents,
            points: product.points
          }
        };
      } else {
        const productResult = await client.query<{
          id: string;
          case_id: string;
          title: string;
          slug: string;
          price_cents: string;
          access_type: "free" | "paid";
          version: string;
          is_active: boolean;
          listing_status: string;
          metadata: unknown;
        }>(
          "SELECT id, case_id, title, slug, price_cents, access_type, version, is_active, listing_status, metadata FROM case_products WHERE id = $1",
          [input.productId]
        );
        const product = productResult.rows[0];
        if (!product || !product.is_active || product.listing_status !== "published") {
          throw new AppError(404, "case_not_found", "Case product not found.");
        }
        if (product.access_type !== "paid") {
          throw new AppError(
            409,
            "free_case_no_order_required",
            "Use the free claim endpoint for this case."
          );
        }
        await assertPaidSalesReady(client);
        const entitlement = await client.query(
          `SELECT 1 FROM case_entitlements
           WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NULL`,
          [userId, product.id]
        );
        if (entitlement.rowCount === 1) {
          throw new AppError(409, "case_already_entitled", "The user already owns this case.");
        }
        try {
          await assertCasePackageDeliverable(
            client,
            {
              id: product.id,
              case_id: product.case_id,
              version: product.version,
              metadata: product.metadata
            },
            this.casePackageStorage
          );
        } catch (error) {
          if (error instanceof AppError && error.statusCode < 500) {
            throw new AppError(
              409,
              "case_package_unavailable",
              "This case cannot be purchased because its package is not currently deliverable.",
              { reason: error.code }
            );
          }
          throw error;
        }
        caseProductId = product.id;
        amountCents = BigInt(product.price_cents);
        description = `Soma case - ${product.title}`;
        metadata = {
          productSnapshot: {
            id: product.id,
            title: product.title,
            slug: product.slug,
            priceCents: product.price_cents,
            version: product.version
          }
        };
      }

      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `active-order:${userId}:${input.kind}:${input.productId}`
      ]);
      const productFilter =
        input.kind === "credit_package"
          ? { column: "credit_package_id", value: creditPackageId }
          : { column: "case_product_id", value: caseProductId };
      await client.query(
        `UPDATE orders
         SET status = 'expired', updated_at = now()
         WHERE user_id = $1 AND kind = $2 AND ${productFilter.column} = $3
           AND status IN ('pending_payment', 'payment_created')
           AND expires_at <= now()`,
        [userId, input.kind, productFilter.value]
      );
      const activeOrder = await client.query<OrderRow>(
        `SELECT * FROM orders
         WHERE user_id = $1 AND kind = $2 AND ${productFilter.column} = $3
           AND status IN ('pending_payment', 'payment_created')
           AND expires_at > now()
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [userId, input.kind, productFilter.value]
      );
      if (activeOrder.rows[0]) {
        const order = activeOrder.rows[0];
        return {
          order,
          shouldCreate: order.status !== "payment_created" || order.pay_payload === null,
          description: orderDescription(order)
        };
      }

      const orderId = randomUUID();
      const orderNo = generateOrderNo();
      const expiresAt = new Date(Date.now() + commerce.orderExpiryMinutes * 60 * 1000);
      const inserted = await client.query<OrderRow>(
        `INSERT INTO orders (
           id, order_no, user_id, kind, credit_package_id, case_product_id,
           amount_cents, currency, points_to_grant, payment_provider,
           idempotency_key, metadata, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'CNY', $8, $9, $10, $11::jsonb, $12)
         RETURNING *`,
        [
          orderId,
          orderNo,
          userId,
          input.kind,
          creditPackageId,
          caseProductId,
          amountCents.toString(),
          pointsToGrant.toString(),
          this.paymentProvider.name,
          idempotencyKey,
          JSON.stringify(metadata),
          expiresAt
        ]
      );
      const order = inserted.rows[0];
      if (!order) throw new Error("Order insert did not return a row.");
      return { order, shouldCreate: true as const, description };
    });

    if (!created.shouldCreate) {
      return { order: serializeUserOrder(created.order), replayed: true };
    }

    const order = created.order;
    let creation;
    try {
      creation = await this.paymentProvider.createPayment({
        orderNo: order.order_no,
        amountCents: BigInt(order.amount_cents),
        expiresAt: order.expires_at,
        description: created.description,
        userId,
        kind: order.kind,
        metadata: { orderId: order.id }
      });
    } catch (error) {
      const code = error instanceof AppError ? error.code : "payment_provider_error";
      await this.pool.query(
        `UPDATE orders
         SET status = 'payment_failed',
             metadata = metadata || jsonb_build_object(
               'paymentErrorCode', $2::text,
               'paymentErrorAt', now()
             )
         WHERE id = $1 AND status IN ('pending_payment', 'payment_failed')`,
        [order.id, code]
      );
      throw error;
    }

    const updated = await this.pool.query<OrderRow>(
      `UPDATE orders
       SET status = 'payment_created', pay_payload = $2::jsonb, provider_transaction_id = $3
       WHERE id = $1 AND status IN ('pending_payment', 'payment_failed')
         AND pay_payload IS NULL
       RETURNING *`,
      [order.id, JSON.stringify(creation.clientPayload), creation.providerOrderId]
    );
    if (updated.rows[0]) {
      return { order: serializeUserOrder(updated.rows[0]), replayed: false };
    }

    const current = await this.pool.query<OrderRow>("SELECT * FROM orders WHERE id = $1", [
      order.id
    ]);
    if (!current.rows[0]) throw new Error("Order disappeared after payment creation.");
    return { order: serializeUserOrder(current.rows[0]), replayed: false };
  }

  async closeExpiredPaymentOrders(limit = 50): Promise<PaymentCloseSweepResult> {
    const candidates = await this.pool.query<OrderRow>(
      `SELECT * FROM orders
       WHERE payment_provider = $1
         AND status IN ('pending_payment', 'payment_created', 'payment_failed')
         AND paid_at IS NULL
         AND expires_at <= now()
       ORDER BY expires_at ASC
       LIMIT $2`,
      [this.paymentProvider.name, Math.max(1, Math.min(200, limit))]
    );

    let closed = 0;
    let alreadyPaid = 0;
    let skipped = 0;
    const failures: PaymentCloseSweepResult["failures"] = [];
    for (const order of candidates.rows) {
      let result: PaymentCloseResult;
      try {
        if (!this.paymentProvider.closePayment) {
          result = "closed";
        } else {
          result = await this.paymentProvider.closePayment(order.order_no);
        }
      } catch (error) {
        failures.push({
          orderId: order.id,
          orderNo: order.order_no,
          errorCode: error instanceof AppError ? error.code : null
        });
        continue;
      }

      if (result === "already_paid") {
        const queryPayment = this.paymentProvider.queryPayment;
        if (!queryPayment) {
          skipped += 1;
          continue;
        }
        try {
          const event = await queryPayment.call(this.paymentProvider, order.order_no);
          if (event?.kind === "payment_succeeded") {
            await this.handlePaymentEvent(event);
            alreadyPaid += 1;
          } else {
            skipped += 1;
          }
        } catch (error) {
          failures.push({
            orderId: order.id,
            orderNo: order.order_no,
            errorCode: error instanceof AppError ? error.code : null
          });
        }
        continue;
      }

      const updated = await this.pool.query(
        `UPDATE orders
         SET status = 'expired', payment_closed_at = now(), updated_at = now()
         WHERE id = $1
           AND status IN ('pending_payment', 'payment_created', 'payment_failed')
           AND paid_at IS NULL`,
        [order.id]
      );
      if ((updated.rowCount ?? 0) > 0) closed += 1;
      else skipped += 1;
    }

    return {
      checked: candidates.rows.length,
      closed,
      alreadyPaid,
      skipped,
      failed: failures.length,
      failures
    };
  }

  // Account deletion must not leave a payable QR/order behind. Close every outstanding payment
  // first; any provider failure aborts deletion so the user can retry or contact support.
  async closeOutstandingOrdersForUser(userId: string): Promise<{ closed: number; alreadyPaid: number }> {
    const candidates = await this.pool.query<OrderRow>(
      `SELECT * FROM orders
       WHERE user_id = $1
         AND status IN ('pending_payment', 'payment_created', 'payment_failed')
         AND paid_at IS NULL
       ORDER BY created_at ASC, id ASC`,
      [userId]
    );
    let closed = 0;
    let alreadyPaid = 0;
    for (const order of candidates.rows) {
      let result: PaymentCloseResult;
      try {
        result = this.paymentProvider.closePayment
          ? await this.paymentProvider.closePayment(order.order_no)
          : "closed";
      } catch {
        throw new AppError(
          409,
          "account_has_unclosed_payment",
          "An unpaid order could not be closed. Retry in a moment or contact support before deleting the account."
        );
      }
      if (result === "already_paid") {
        const queryPayment = this.paymentProvider.queryPayment;
        if (queryPayment) {
          const event = await queryPayment.call(this.paymentProvider, order.order_no).catch(() => undefined);
          if (event?.kind === "payment_succeeded") {
            await this.handlePaymentEvent(event);
            alreadyPaid += 1;
            continue;
          }
        }
        throw new AppError(
          409,
          "account_has_completed_payment_pending_settlement",
          "A payment on this account has completed but is not settled yet. Retry after it settles or contact support."
        );
      }
      const updated = await this.pool.query(
        `UPDATE orders
         SET status = 'cancelled', cancelled_at = now(), payment_closed_at = now(), updated_at = now()
         WHERE id = $1
           AND status IN ('pending_payment', 'payment_created', 'payment_failed')
           AND paid_at IS NULL`,
        [order.id]
      );
      if ((updated.rowCount ?? 0) > 0) closed += 1;
    }
    return { closed, alreadyPaid };
  }

  async cancelOrder(
    userId: string,
    orderId: string,
    client?: DatabaseClient
  ): Promise<SerializedOrder> {
    const db = client ?? this.pool;
    const found = await db.query<OrderRow>(
      `SELECT * FROM orders WHERE id = $1 AND user_id = $2`,
      [orderId, userId]
    );
    const order = found.rows[0];
    if (!order) throw new AppError(404, "order_not_found", "Order not found.");
    if (
      order.paid_at !== null ||
      !["pending_payment", "payment_created", "payment_failed"].includes(order.status)
    ) {
      throw new AppError(409, "order_not_cancellable", "This order can no longer be cancelled.");
    }

    let closeResult: PaymentCloseResult = "closed";
    try {
      closeResult = this.paymentProvider.closePayment
        ? await this.paymentProvider.closePayment(order.order_no)
        : "closed";
    } catch {
      throw new AppError(
        409,
        "order_close_failed",
        "The payment provider did not close this order. Retry in a moment or contact support."
      );
    }

    if (closeResult === "already_paid") {
      const queryPayment = this.paymentProvider.queryPayment;
      if (queryPayment) {
        const event = await queryPayment.call(this.paymentProvider, order.order_no).catch(() => undefined);
        if (event?.kind === "payment_succeeded") await this.handlePaymentEvent(event);
      }
      throw new AppError(
        409,
        "order_already_paid_pending_settlement",
        "A payment for this order has completed. Wait for it to settle or contact support for a refund."
      );
    }

    const updated = await db.query<OrderRow>(
      `UPDATE orders
       SET status = 'cancelled', cancelled_at = now(), payment_closed_at = now(), updated_at = now()
       WHERE id = $1 AND user_id = $2
         AND paid_at IS NULL
         AND status IN ('pending_payment', 'payment_created', 'payment_failed')
       RETURNING *`,
      [orderId, userId]
    );
    if (!updated.rows[0]) {
      throw new AppError(409, "order_not_cancellable", "This order can no longer be cancelled.");
    }
    return serializeUserOrder(updated.rows[0]);
  }

  async handlePaymentEvent(event: ProviderPaymentEvent): Promise<PaymentEventResult> {
    const existing = await this.pool.query<{ order_id: string | null }>(
      "SELECT order_id FROM payment_events WHERE provider = $1 AND provider_event_id = $2",
      [this.paymentProvider.name, event.providerEventId]
    );
    if (existing.rows[0]) {
      return { status: "duplicate", orderId: existing.rows[0].order_id, duplicate: true };
    }

    try {
      return await withTransaction(this.pool, async (client) => {
        let order: OrderRow | null = null;
        if (event.orderNo) {
          const orderResult = await client.query<OrderRow>(
            "SELECT * FROM orders WHERE order_no = $1 FOR UPDATE",
            [event.orderNo]
          );
          order = orderResult.rows[0] ?? null;
        }

        if (!order) {
          await this.insertPaymentEvent(client, event, null, "unknown_order", "No matching order.");
          return { status: "unknown_order", orderId: null, duplicate: false };
        }
        if (order.payment_provider !== this.paymentProvider.name) {
          await this.insertPaymentEvent(
            client,
            event,
            order.id,
            "ignored",
            "Provider does not match order."
          );
          return { status: "ignored", orderId: order.id, duplicate: false };
        }
        if (
          event.kind === "payment_succeeded" &&
          event.amountCents !== BigInt(order.amount_cents)
        ) {
          await this.insertPaymentEvent(
            client,
            event,
            order.id,
            "amount_mismatch",
            "Payment amount mismatch."
          );
          await writeAudit(client, {
            actorType: "system",
            action: "payment.amount_mismatch",
            resourceType: "order",
            resourceId: order.id,
            metadata: {
              expectedAmountCents: order.amount_cents,
              receivedAmountCents: event.amountCents?.toString() ?? null,
              providerEventId: event.providerEventId
            }
          });
          return { status: "amount_mismatch", orderId: order.id, duplicate: false };
        }

        if (event.kind === "payment_succeeded") {
          const decision = decidePaymentSuccess(order.status as never);
          if (decision === "ignore") {
            await this.insertPaymentEvent(
              client,
              event,
              order.id,
              "duplicate",
              "Payment was already fulfilled."
            );
            return { status: "duplicate", orderId: order.id, duplicate: true };
          }
          if (decision === "review") {
            await this.insertPaymentEvent(
              client,
              event,
              order.id,
              "review_required",
              "Payment arrived after refund state."
            );
            return { status: "review_required", orderId: order.id, duplicate: false };
          }

          const account = await client.query<{ status: string }>(
            "SELECT status FROM users WHERE id = $1 FOR UPDATE",
            [order.user_id]
          );
          if (account.rows[0]?.status !== "active") {
            const accountStatus = account.rows[0]?.status ?? "missing";
            // The order may already be cancelled because the account left the
            // service. Move it into refund_review so operations can issue the
            // refund through the normal order path instead of a dead 409.
            await client.query(
              `UPDATE orders
               SET status = 'refund_review',
                   paid_at = COALESCE(paid_at, now()),
                   provider_transaction_id = COALESCE(provider_transaction_id, $2),
                   updated_at = now()
               WHERE id = $1`,
              [order.id, event.providerTransactionId]
            );
            await this.insertPaymentEvent(
              client,
              event,
              order.id,
              "review_required",
              `Payment arrived for a ${accountStatus} account; no credit or entitlement was granted.`
            );
            await writeAudit(client, {
              actorType: "system",
              action: "payment.account_review",
              resourceType: "order",
              resourceId: order.id,
              metadata: {
                accountStatus,
                providerEventId: event.providerEventId,
                providerTransactionId: event.providerTransactionId
              }
            });
            return { status: "review_required", orderId: order.id, duplicate: false };
          }

          const paid = await client.query<OrderRow>(
            `UPDATE orders
             SET status = 'paid', paid_at = now(), provider_transaction_id = $2
             WHERE id = $1
             RETURNING *`,
            [order.id, event.providerTransactionId]
          );
          const paidOrder = paid.rows[0];
          if (!paidOrder) throw new Error("Order could not be marked paid.");

          if (paidOrder.kind === "credit_package") {
            const points = BigInt(paidOrder.points_to_grant);
            if (points <= 0n) throw new Error("Credit order has no points snapshot.");
            await applyLedgerEntry(client, {
              userId: paidOrder.user_id,
              entryType: "recharge",
              amount: points,
              referenceType: "order",
              referenceId: paidOrder.id,
              description: `Recharge for order ${paidOrder.order_no}`,
              actorType: "payment",
              metadata: {
                providerEventId: event.providerEventId,
                transactionId: event.providerTransactionId
              }
            });
            await client.query("UPDATE orders SET points_granted = points_to_grant WHERE id = $1", [
              paidOrder.id
            ]);
          } else if (paidOrder.case_product_id) {
            await grantCaseEntitlement(client, {
              userId: paidOrder.user_id,
              caseProductId: paidOrder.case_product_id,
              source: "purchase",
              orderId: paidOrder.id,
              metadata: { orderNo: paidOrder.order_no }
            });
          } else {
            throw new Error("Paid case order has no case product.");
          }

          await this.recordPaymentFeeWithClient(client, paidOrder, event);

          await writeAudit(client, {
            actorType: "system",
            action: "payment.fulfilled",
            resourceType: "order",
            resourceId: paidOrder.id,
            before: { status: order.status },
            after: { status: "paid", pointsGranted: paidOrder.points_to_grant },
            metadata: {
              provider: this.paymentProvider.name,
              providerEventId: event.providerEventId,
              providerTransactionId: event.providerTransactionId
            }
          });
          await this.insertPaymentEvent(
            client,
            event,
            paidOrder.id,
            "accepted",
            "Payment fulfilled."
          );
          return { status: "accepted", orderId: paidOrder.id, duplicate: false };
        }

        if (event.kind === "payment_closed") {
          if (decidePaymentClose(order.status as never) === "cancel") {
            await client.query(
              `UPDATE orders SET status = 'cancelled', cancelled_at = now()
               WHERE id = $1 AND status IN ('pending_payment', 'payment_created', 'payment_failed')`,
              [order.id]
            );
            await this.insertPaymentEvent(
              client,
              event,
              order.id,
              "accepted",
              "Order cancelled by provider event."
            );
            return { status: "accepted", orderId: order.id, duplicate: false };
          }
          await this.insertPaymentEvent(
            client,
            event,
            order.id,
            "ignored",
            "Close event is stale or out of order."
          );
          return { status: "ignored", orderId: order.id, duplicate: false };
        }

        if (event.kind === "refund_succeeded") {
          const refundAmountCents = event.refundAmountCents ?? null;
          if (refundAmountCents === null || refundAmountCents <= 0n) {
            await this.insertPaymentEvent(
              client,
              event,
              order.id,
              "review_required",
              "Refund callback did not include a positive refund amount."
            );
            await writeAudit(client, {
              actorType: "system",
              action: "payment.refund_review",
              resourceType: "order",
              resourceId: order.id,
              metadata: {
                providerEventId: event.providerEventId,
                reason: "refund_amount_missing"
              }
            });
            return { status: "review_required", orderId: order.id, duplicate: false };
          }

          const priorProviderRefund = await client.query<OrderRefundRow>(
            `SELECT id, refund_amount_cents, requested_points, reversed_points, outstanding_points,
                    entitlement_revoked, outcome
             FROM order_refunds
             WHERE order_id = $1
               AND provider = $2
               AND (
                 provider_event_id = $3
                 OR ($4::text IS NOT NULL AND provider_refund_id = $4)
                 OR ($5::text IS NOT NULL AND external_reference = $5)
               )
             ORDER BY created_at DESC
             LIMIT 1`,
            [
              order.id,
              this.paymentProvider.name,
              event.providerEventId,
              event.providerRefundId ?? null,
              event.providerRefundNo ?? null
            ]
          );
          if (priorProviderRefund.rows[0]) {
            await this.insertPaymentEvent(
              client,
              event,
              order.id,
              "duplicate",
              "This provider refund was already reconciled."
            );
            return { status: "duplicate", orderId: order.id, duplicate: true };
          }

          const priorRefunded = BigInt(order.refunded_amount_cents ?? "0");
          const cumulativeRefunded = priorRefunded + refundAmountCents;
          if (cumulativeRefunded > BigInt(order.amount_cents)) {
            await this.insertPaymentEvent(
              client,
              event,
              order.id,
              "amount_mismatch",
              "Cumulative refund amount exceeds the order amount."
            );
            await writeAudit(client, {
              actorType: "system",
              action: "payment.refund_amount_mismatch",
              resourceType: "order",
              resourceId: order.id,
              metadata: {
                providerEventId: event.providerEventId,
                orderAmountCents: order.amount_cents,
                priorRefundedCents: priorRefunded.toString(),
                refundAmountCents: refundAmountCents.toString(),
                providerRefundId: event.providerRefundId ?? null
              }
            });
            return { status: "amount_mismatch", orderId: order.id, duplicate: false };
          }

          const fulfilled = ["paid", "refund_review", "refunded"].includes(order.status);
          const application = await this.applyOrderRefundWithClient(client, order, {
            source: "provider",
            provider: this.paymentProvider.name,
            providerEventId: event.providerEventId,
            providerRefundId: event.providerRefundId ?? null,
            externalReference: event.providerRefundNo ?? null,
            refundAmountCents,
            reversePoints: fulfilled && order.kind === "credit_package",
            revokeEntitlement: fulfilled && order.kind === "case_product",
            reason: "Verified payment-provider refund callback.",
            adminId: null,
            metadata: {
              providerEventId: event.providerEventId,
              providerRefundId: event.providerRefundId ?? null,
              providerRefundNo: event.providerRefundNo ?? null,
              priorStatus: order.status
            }
          });

          const reviewRequired =
            application.refund.outcome === "review_required" ||
            application.status !== "refunded";
          await this.insertPaymentEvent(
            client,
            event,
            order.id,
            reviewRequired ? "review_required" : "accepted",
            reviewRequired
              ? "Refund recorded and points/entitlement reconciled where possible; manual review remains."
              : "Refund recorded and reversed automatically."
          );
          await writeAudit(client, {
            actorType: "system",
            action: reviewRequired ? "payment.refund_review" : "payment.refund_applied",
            resourceType: "order",
            resourceId: order.id,
            before: { status: order.status, refundedAmountCents: priorRefunded.toString() },
            after: {
              status: application.status,
              refundedAmountCents: cumulativeRefunded.toString(),
              reversedPoints: application.reversedPoints.toString(),
              outstandingPoints: application.outstandingPoints.toString()
            },
            metadata: {
              providerEventId: event.providerEventId,
              providerRefundId: event.providerRefundId ?? null,
              refundAmountCents: refundAmountCents.toString()
            }
          });
          return {
            status: reviewRequired ? "review_required" : "accepted",
            orderId: order.id,
            duplicate: application.replayed
          };
        }

        if (event.kind === "refund_failed") {
          await this.insertPaymentEvent(
            client,
            event,
            order.id,
            "ignored",
            "Failed refund event requires no automatic mutation."
          );
          return { status: "ignored", orderId: order.id, duplicate: false };
        }

        await this.insertPaymentEvent(
          client,
          event,
          order.id,
          "ignored",
          "Event type is not actionable."
        );
        return { status: "ignored", orderId: order.id, duplicate: false };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return { status: "duplicate", orderId: null, duplicate: true };
      }
      throw error;
    }
  }

  async reconcilePendingPayments(): Promise<PaymentReconciliationResult> {
    const queryPayment = this.paymentProvider.queryPayment;
    if (!queryPayment) {
      return {
        checked: 0,
        accepted: 0,
        reviewRequired: 0,
        skipped: 0,
        failed: 0,
        failures: []
      };
    }

    const result = await this.pool.query<OrderRow>(
      `SELECT * FROM orders
       WHERE payment_provider = $1
         AND status IN ('pending_payment', 'payment_created', 'payment_failed', 'expired', 'cancelled')
         AND paid_at IS NULL
         AND created_at > now() - ($2::text || ' hours')::interval
         AND created_at <= now() - ($3::text || ' seconds')::interval
       ORDER BY created_at ASC
       LIMIT $4`,
      [
        this.paymentProvider.name,
        String(this.config.orderReconcileMaxAgeHours),
        String(this.config.orderReconcileMinAgeSeconds),
        this.config.orderReconcileBatchSize
      ]
    );

    let accepted = 0;
    let reviewRequired = 0;
    let skipped = 0;
    const failures: PaymentReconciliationResult["failures"] = [];
    for (const order of result.rows) {
      try {
        const event = await queryPayment.call(this.paymentProvider, order.order_no);
        if (!event) {
          skipped += 1;
          continue;
        }
        const handled = await this.handlePaymentEvent(event);
        if (handled.status === "accepted") accepted += 1;
        else if (handled.status === "review_required") reviewRequired += 1;
        else skipped += 1;
      } catch (error) {
        failures.push({
          orderId: order.id,
          orderNo: order.order_no,
          errorName: error instanceof Error ? error.name : "Error",
          errorCode:
            typeof (error as { code?: unknown })?.code === "string"
              ? String((error as { code: string }).code)
              : null
        });
      }
    }

    return {
      checked: result.rows.length,
      accepted,
      reviewRequired,
      skipped,
      failed: failures.length,
      failures
    };
  }

  async manualRefund(
    client: DatabaseClient,
    input: {
      adminId: string;
      orderId: string;
      reason: string;
      externalRefundReference: string;
      externalRefundConfirmed: true;
      reversePoints: boolean;
      revokeEntitlement: boolean;
      refundAmountCents?: number;
      ip: string | null;
      userAgent: string | null;
      requestId: string;
    }
  ): Promise<Record<string, unknown>> {
    const orderResult = await client.query<OrderRow>(
      "SELECT * FROM orders WHERE id = $1 FOR UPDATE",
      [input.orderId]
    );
    const order = orderResult.rows[0];
    if (!order) throw new AppError(404, "order_not_found", "Order not found.");

    const existingManualRefund = await client.query<OrderRefundRow>(
      `SELECT id, refund_amount_cents, requested_points, reversed_points, outstanding_points,
              entitlement_revoked, outcome
       FROM order_refunds
       WHERE order_id = $1 AND source = 'manual' AND external_reference = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [order.id, input.externalRefundReference]
    );
    const earlierManualRefund = existingManualRefund.rows[0];
    if (earlierManualRefund) {
      const replayedAmountCents = BigInt(earlierManualRefund.refund_amount_cents);
      if (
        input.refundAmountCents !== undefined &&
        replayedAmountCents !== BigInt(input.refundAmountCents)
      ) {
        throw new AppError(
          409,
          "refund_reference_conflict",
          "The external refund reference is already recorded with a different amount."
        );
      }
      let revokedEntitlementId: string | null = null;
      if (earlierManualRefund.entitlement_revoked && order.kind === "case_product" && order.case_product_id) {
        const revoked = await client.query<{ id: string }>(
          `SELECT id FROM case_entitlements
           WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NOT NULL
           ORDER BY updated_at DESC
           LIMIT 1`,
          [order.user_id, order.case_product_id]
        );
        revokedEntitlementId = revoked.rows[0]?.id ?? null;
      }
      return {
        orderId: order.id,
        status: order.status,
        refundId: earlierManualRefund.id,
        refundAmountCents: toSafeNumber(replayedAmountCents, "refundAmountCents"),
        refundedAmountCents: toSafeNumber(
          BigInt(order.refunded_amount_cents ?? "0"),
          "refundedAmountCents"
        ),
        reversedPoints: toSafeNumber(
          BigInt(earlierManualRefund.reversed_points),
          "reversedPoints"
        ),
        totalReversedPoints: toSafeNumber(
          BigInt(order.reversed_points ?? "0"),
          "totalReversedPoints"
        ),
        outstandingPoints: toSafeNumber(
          BigInt(earlierManualRefund.outstanding_points),
          "outstandingPoints"
        ),
        revokedEntitlementId,
        replayed: true
      };
    }

    if (order.status !== "paid" && order.status !== "refund_review") {
      throw new AppError(
        409,
        "order_not_refundable",
        "Only paid or refund-review orders can be reconciled."
      );
    }

    const orderAmount = BigInt(order.amount_cents);
    const priorRefunded = BigInt(order.refunded_amount_cents ?? "0");
    const remaining = orderAmount > priorRefunded ? orderAmount - priorRefunded : 0n;
    const refundAmountCents =
      input.refundAmountCents === undefined ? remaining : BigInt(input.refundAmountCents);
    const application = await this.applyOrderRefundWithClient(client, order, {
      source: "manual",
      provider: null,
      providerEventId: null,
      providerRefundId: null,
      externalReference: input.externalRefundReference,
      refundAmountCents,
      reversePoints: input.reversePoints,
      revokeEntitlement: input.revokeEntitlement,
      reason: input.reason,
      adminId: input.adminId,
      metadata: {
        reason: input.reason,
        externalRefundReference: input.externalRefundReference,
        externalRefundConfirmed: input.externalRefundConfirmed
      }
    });

    let revokedEntitlementId: string | null = null;
    if (order.kind === "case_product" && order.case_product_id) {
      const revoked = await client.query<{ id: string }>(
        `SELECT id FROM case_entitlements
         WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NOT NULL
         ORDER BY updated_at DESC
         LIMIT 1`,
        [order.user_id, order.case_product_id]
      );
      revokedEntitlementId = revoked.rows[0]?.id ?? null;
    }

    if (application.replayed) {
      const replayedAmountCents = BigInt(application.refund.refund_amount_cents);
      if (
        input.refundAmountCents !== undefined &&
        replayedAmountCents !== BigInt(input.refundAmountCents)
      ) {
        throw new AppError(
          409,
          "refund_reference_conflict",
          "The external refund reference is already recorded with a different amount."
        );
      }
      return {
        orderId: order.id,
        status: order.status,
        refundId: application.refund.id,
        refundAmountCents: toSafeNumber(replayedAmountCents, "refundAmountCents"),
        refundedAmountCents: toSafeNumber(
          BigInt(order.refunded_amount_cents ?? "0"),
          "refundedAmountCents"
        ),
        reversedPoints: toSafeNumber(
          BigInt(application.refund.reversed_points),
          "reversedPoints"
        ),
        totalReversedPoints: toSafeNumber(
          BigInt(order.reversed_points ?? "0"),
          "totalReversedPoints"
        ),
        outstandingPoints: toSafeNumber(
          BigInt(application.refund.outstanding_points),
          "outstandingPoints"
        ),
        revokedEntitlementId,
        replayed: true
      };
    }

    const cumulativeRefunded = priorRefunded + refundAmountCents;
    const nextReversedPoints = BigInt(order.reversed_points ?? "0") + application.reversedPoints;
    await client.query(
      `UPDATE orders SET metadata = metadata || $2::jsonb WHERE id = $1`,
      [
        order.id,
        JSON.stringify({
          manualRefund: {
            refundId: application.refund.id,
            reason: input.reason,
            refundAmountCents: refundAmountCents.toString(),
            refundedAmountCents: cumulativeRefunded.toString(),
            externalRefundReference: input.externalRefundReference,
            externalRefundConfirmed: input.externalRefundConfirmed,
            reversedPoints: application.reversedPoints.toString(),
            totalReversedPoints: nextReversedPoints.toString(),
            outstandingPoints: application.outstandingPoints.toString(),
            revokedEntitlementId
          }
        })
      ]
    );

    await writeAudit(client, {
      actorType: "admin",
      actorId: input.adminId,
      action: "order.manual_refund",
      resourceType: "order",
      resourceId: order.id,
      before: { status: order.status },
      after: { status: application.status },
      metadata: {
        reason: input.reason,
        refundId: application.refund.id,
        refundAmountCents: refundAmountCents.toString(),
        refundedAmountCents: cumulativeRefunded.toString(),
        externalRefundReference: input.externalRefundReference,
        externalRefundConfirmed: input.externalRefundConfirmed,
        reversedPoints: application.reversedPoints.toString(),
        totalReversedPoints: nextReversedPoints.toString(),
        outstandingPoints: application.outstandingPoints.toString(),
        revokedEntitlementId
      },
      ip: input.ip,
      userAgent: input.userAgent,
      requestId: input.requestId
    });

    return {
      orderId: order.id,
      status: application.status,
      refundId: application.refund.id,
      refundAmountCents: toSafeNumber(refundAmountCents, "refundAmountCents"),
      refundedAmountCents: toSafeNumber(cumulativeRefunded, "refundedAmountCents"),
      reversedPoints: toSafeNumber(application.reversedPoints, "reversedPoints"),
      totalReversedPoints: toSafeNumber(nextReversedPoints, "totalReversedPoints"),
      outstandingPoints: toSafeNumber(application.outstandingPoints, "outstandingPoints"),
      revokedEntitlementId
    };
  }

  private async applyOrderRefundWithClient(
    client: DatabaseClient,
    order: OrderRow,
    input: RefundApplicationInput
  ): Promise<RefundApplicationResult> {
    const replay = await client.query<OrderRefundRow>(
      `SELECT id, refund_amount_cents, requested_points, reversed_points, outstanding_points,
              entitlement_revoked, outcome
       FROM order_refunds
       WHERE order_id = $1
         AND (
           ($2::text IS NOT NULL AND provider = $2 AND provider_event_id = $3)
           OR ($2::text IS NOT NULL AND provider = $2 AND provider_refund_id = $4)
           OR ($5::text IS NOT NULL AND source = 'manual' AND external_reference = $5)
           OR ($2::text IS NOT NULL AND provider = $2 AND external_reference = $5)
         )
       ORDER BY created_at DESC
       LIMIT 1`,
      [
        order.id,
        input.provider,
        input.providerEventId,
        input.providerRefundId,
        input.externalReference
      ]
    );
    if (replay.rows[0]) {
      return {
        refund: replay.rows[0],
        status: order.status,
        reversedPoints: BigInt(replay.rows[0].reversed_points),
        outstandingPoints: BigInt(replay.rows[0].outstanding_points),
        replayed: true
      };
    }

    const orderAmount = BigInt(order.amount_cents);
    const priorRefunded = BigInt(order.refunded_amount_cents ?? "0");
    const remaining = orderAmount > priorRefunded ? orderAmount - priorRefunded : 0n;
    if (input.refundAmountCents <= 0n || input.refundAmountCents > remaining) {
      throw new AppError(
        409,
        "refund_amount_exceeds_remaining",
        "The refund amount must be positive and no greater than the unrefunded order balance.",
        {
          orderAmountCents: orderAmount.toString(),
          priorRefundedCents: priorRefunded.toString(),
          requestedRefundCents: input.refundAmountCents.toString()
        }
      );
    }

    const cumulativeRefunded = priorRefunded + input.refundAmountCents;
    const priorReversed = BigInt(order.reversed_points ?? "0");
    const fulfilled = ["paid", "refund_review", "refunded"].includes(order.status);
    const grantedPoints = BigInt(order.points_granted || order.points_to_grant || "0");
    const targetReversed =
      fulfilled && input.reversePoints && order.kind === "credit_package" && orderAmount > 0n
        ? (grantedPoints * cumulativeRefunded) / orderAmount
        : 0n;
    const requestedThisRefund =
      targetReversed > priorReversed ? targetReversed - priorReversed : 0n;

    let reversedPoints = 0n;
    let outstandingPoints = 0n;
    if (requestedThisRefund > 0n) {
      // Points held by an in-flight model call are already committed to that
      // call, so a refund may reverse only the unreserved balance.
      const balance = await getCreditBalance(client, order.user_id);
      const reserved = await getReservedPoints(client, order.user_id);
      const plan = planRefundReversal({
        requested: requestedThisRefund,
        balance,
        reserved
      });
      reversedPoints = plan.reversed;
      outstandingPoints = plan.outstanding;
    }

    const fullRefund = cumulativeRefunded === orderAmount;
    const outcome: OrderRefundRow["outcome"] =
      !fulfilled || outstandingPoints > 0n ? "review_required" : "applied";
    const refundInsert = await client.query<OrderRefundRow>(
      `INSERT INTO order_refunds (
         order_id, user_id, source, provider, provider_event_id, provider_refund_id,
         external_reference, refund_amount_cents, requested_points, reversed_points,
         outstanding_points, outcome, metadata
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
       RETURNING id, refund_amount_cents, requested_points, reversed_points, outstanding_points,
                 entitlement_revoked, outcome`,
      [
        order.id,
        order.user_id,
        input.source,
        input.provider,
        input.providerEventId,
        input.providerRefundId,
        input.externalReference,
        input.refundAmountCents.toString(),
        requestedThisRefund.toString(),
        reversedPoints.toString(),
        outstandingPoints.toString(),
        outcome,
        JSON.stringify(input.metadata)
      ]
    );
    const refund = refundInsert.rows[0];
    if (!refund) throw new Error("Refund insert did not return a row.");

    if (reversedPoints > 0n) {
      await applyLedgerEntry(client, {
        userId: order.user_id,
        entryType: "refund_reversal",
        amount: -reversedPoints,
        referenceType: "order_refund",
        referenceId: refund.id,
        description: `Refund reversal for ${order.order_no}`,
        actorType: input.source === "manual" ? "admin" : "payment",
        actorId: input.adminId,
        metadata: {
          orderId: order.id,
          orderNo: order.order_no,
          reason: input.reason,
          refundAmountCents: input.refundAmountCents.toString(),
          cumulativeRefundedCents: cumulativeRefunded.toString(),
          outstandingPoints: outstandingPoints.toString(),
          providerEventId: input.providerEventId,
          providerRefundId: input.providerRefundId,
          externalReference: input.externalReference
        }
      });
      // The trial bucket is a slice of the unified balance. A refund can reverse more
      // paid value than the user still holds, so keep the slice inside the remaining
      // balance. Otherwise a later trial expiry would erase points the user bought after
      // the refund.
      const balanceAfter = await getCreditBalance(client, order.user_id);
      const trialCap = balanceAfter > 0n ? balanceAfter : 0n;
      await client.query(
        `UPDATE trial_grants
         SET points_remaining = $2
         WHERE user_id = $1 AND expired_at IS NULL AND points_remaining > $2`,
        [order.user_id, trialCap.toString()]
      );
    }

    let entitlementRevoked = false;
    if (
      fulfilled &&
      fullRefund &&
      input.revokeEntitlement &&
      order.kind === "case_product" &&
      order.case_product_id
    ) {
      const revoked = await client.query(
        `UPDATE case_entitlements
         SET revoked_at = now(), revoke_reason = $3, updated_at = now()
         WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NULL`,
        [order.user_id, order.case_product_id, input.reason.slice(0, 512)]
      );
      entitlementRevoked = (revoked.rowCount ?? 0) > 0;
      if (entitlementRevoked) {
        await client.query("UPDATE order_refunds SET entitlement_revoked = true WHERE id = $1", [
          refund.id
        ]);
        refund.entitlement_revoked = true;
      }
    }

    const needsEntitlementReview =
      fulfilled && fullRefund && order.kind === "case_product" && input.revokeEntitlement && !entitlementRevoked;
    const nextStatus =
      (fulfilled || order.status === "refund_review") &&
      fullRefund &&
      outstandingPoints === 0n &&
      !needsEntitlementReview
        ? "refunded"
        : "refund_review";
    await client.query(
      `UPDATE orders
       SET status = $2,
           refunded_amount_cents = $3,
           reversed_points = $4,
           refunded_at = CASE WHEN $2 = 'refunded' THEN COALESCE(refunded_at, now()) ELSE refunded_at END,
           updated_at = now()
       WHERE id = $1`,
      [order.id, nextStatus, cumulativeRefunded.toString(), (priorReversed + reversedPoints).toString()]
    );
    if (nextStatus === "refunded") {
      await completeRefundRequestsForOrder(
        client,
        order.id,
        refund.id,
        "Refund completed at the payment provider."
      );
    }

    return {
      refund,
      status: nextStatus,
      reversedPoints,
      outstandingPoints,
      replayed: false
    };
  }

  private async recordPaymentFeeWithClient(
    client: DatabaseClient,
    order: OrderRow,
    event: ProviderPaymentEvent
  ): Promise<void> {
    const commerce = await getCommerceSettings(client);
    const feeMicros = BigInt(order.amount_cents) * BigInt(commerce.paymentFeeBps);
    if (feeMicros <= 0n) return;
    await client.query(
      `INSERT INTO cost_events (
         provider, provider_event_id, event_type, cost_micros, currency,
         user_id, metadata
       ) VALUES ($1, $2, 'payment_fee', $3, 'CNY', $4, $5::jsonb)
       ON CONFLICT DO NOTHING`,
      [
        this.paymentProvider.name,
        `payment_fee:${event.providerEventId}`,
        feeMicros.toString(),
        order.user_id,
        JSON.stringify({
          orderId: order.id,
          orderNo: order.order_no,
          amountCents: order.amount_cents,
          paymentFeeBps: commerce.paymentFeeBps,
          providerEventId: event.providerEventId
        })
      ]
    );
  }

  private async insertPaymentEvent(
    client: DatabaseClient,
    event: ProviderPaymentEvent,
    orderId: string | null,
    status:
      | "accepted"
      | "duplicate"
      | "ignored"
      | "unknown_order"
      | "amount_mismatch"
      | "review_required"
      | "error",
    note: string
  ): Promise<void> {
    await client.query(
      `INSERT INTO payment_events (
         provider, provider_event_id, event_type, order_id, out_trade_no,
         provider_transaction_id, amount_cents, refund_amount_cents,
         provider_refund_id, event_created_at,
         signature_verified, processing_status, processing_note, payload
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11, $12, $13::jsonb)`,
      [
        this.paymentProvider.name,
        event.providerEventId,
        event.eventType,
        orderId,
        event.orderNo,
        event.providerTransactionId,
        event.amountCents?.toString() ?? null,
        event.refundAmountCents?.toString() ?? null,
        event.providerRefundId ?? null,
        event.eventCreatedAt,
        status,
        note,
        JSON.stringify(event.payload)
      ]
    );
  }
}
export function creditPackageOrderDescription(productName: string): string {
  return `Soma 点数 - ${productName}`;
}
