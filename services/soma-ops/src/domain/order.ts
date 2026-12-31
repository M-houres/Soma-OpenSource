import { AppError } from "../lib/errors.js";

export const ORDER_STATUSES = [
  "pending_payment",
  "payment_created",
  "paid",
  "cancelled",
  "expired",
  "payment_failed",
  "refund_review",
  "refunded"
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

const allowedTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending_payment: ["payment_created", "paid", "cancelled", "expired", "payment_failed"],
  payment_created: ["paid", "cancelled", "expired", "payment_failed"],
  paid: ["refund_review", "refunded"],
  cancelled: ["paid"],
  expired: ["paid"],
  payment_failed: ["payment_created", "paid", "cancelled", "expired"],
  refund_review: ["refunded"],
  refunded: []
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return allowedTransitions[from].includes(to);
}

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrder(from, to)) {
    throw new AppError(
      409,
      "invalid_order_transition",
      `Order cannot transition from ${from} to ${to}.`
    );
  }
}

export type PaymentSuccessDecision = "grant" | "ignore" | "review";

/**
 * A verified successful payment is authoritative. If a close/expiry callback
 * raced ahead of it, we still grant to avoid charging without delivering value.
 * Refund states never regress and never double-grant.
 */
export function decidePaymentSuccess(current: OrderStatus): PaymentSuccessDecision {
  if (current === "paid") return "ignore";
  if (current === "refund_review" || current === "refunded") return "review";
  return "grant";
}

export type PaymentCloseDecision = "cancel" | "ignore";

export function decidePaymentClose(current: OrderStatus): PaymentCloseDecision {
  if (["pending_payment", "payment_created", "payment_failed"].includes(current)) return "cancel";
  return "ignore";
}

export type RefundEventDecision = "review" | "ignore";

export function decideRefundEvent(current: OrderStatus): RefundEventDecision {
  if (current === "refunded" || current === "refund_review") return "ignore";
  return "review";
}

/**
 * A refund may only claw back points that are still available. In-flight model
 * calls hold their estimated cost (Codar's low-balance pre-consume), so the
 * `reserved` leg is not clawable.
 *
 * Whatever cannot be clawed back is the cost of service already delivered. It
 * is written off inside the ledger, never carried against the user: a prepaid
 * wallet must not turn a refund into a debt the user has to repay.
 */
export function planRefundReversal(input: {
  requested: bigint;
  balance: bigint;
  reserved: bigint;
}): { reversed: bigint; outstanding: bigint; available: bigint } {
  const available = input.balance > input.reserved ? input.balance - input.reserved : 0n;
  const reversed = input.requested < available ? input.requested : available;
  return { reversed, outstanding: 0n, available };
}
