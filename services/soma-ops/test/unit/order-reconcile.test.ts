import type pg from "pg";
import { describe, expect, it, vi } from "vitest";

import type { PaymentProvider, ProviderPaymentEvent } from "../../src/providers/payment.js";
import { OrderService } from "../../src/services/order-service.js";
import { createTestConfig } from "../support/test-app.js";

const orderNo = "SO20261028RECONCILE0001";
const config = createTestConfig({
  orderReconcileMinAgeSeconds: 120,
  orderReconcileMaxAgeHours: 24,
  orderReconcileBatchSize: 2
});

const eventFor = (targetOrderNo: string): ProviderPaymentEvent => ({
  providerEventId: `query:tx-${targetOrderNo}:SUCCESS`,
  kind: "payment_succeeded",
  eventType: "QUERY.SUCCESS",
  orderNo: targetOrderNo,
  amountCents: 1n,
  providerTransactionId: `tx-${targetOrderNo}`,
  eventCreatedAt: new Date(),
  payload: {}
});

const createProvider = (
  queryPayment?: (targetOrderNo: string) => Promise<ProviderPaymentEvent | null>
): PaymentProvider => ({
  name: "wechat",
  isConfigured: () => true,
  createPayment: vi.fn(async () => {
    throw new Error("not used");
  }),
  parseNotification: vi.fn(async () => {
    throw new Error("not used");
  }),
  ...(queryPayment ? { queryPayment } : {}),
  acknowledgement: () => ({ code: "SUCCESS" })
});

describe("OrderService payment reconciliation", () => {
  it("queries eligible orders and routes verified provider events through the payment state machine", async () => {
    const poolQuery = vi.fn(async () => ({
      rows: [{ order_no: orderNo }, { order_no: "SO20261028RECONCILE0002" }]
    }));
    const pool = { query: poolQuery } as unknown as pg.Pool;
    const queryPayment = vi.fn(async (targetOrderNo: string) => eventFor(targetOrderNo));
    const service = new OrderService(pool, config, createProvider(queryPayment), null);
    const handlePaymentEvent = vi
      .spyOn(service, "handlePaymentEvent")
      .mockResolvedValue({ status: "accepted", orderId: "order-1", duplicate: false });

    await expect(service.reconcilePendingPayments()).resolves.toEqual({
      checked: 2,
      accepted: 2,
      reviewRequired: 0,
      skipped: 0,
      failed: 0,
      failures: []
    });

    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining(
        "status IN ('pending_payment', 'payment_created', 'payment_failed', 'expired', 'cancelled')"
      ),
      ["wechat", "24", "120", 2]
    );
    expect(queryPayment).toHaveBeenNthCalledWith(1, orderNo);
    expect(queryPayment).toHaveBeenNthCalledWith(2, "SO20261028RECONCILE0002");
    expect(handlePaymentEvent).toHaveBeenCalledTimes(2);
  });

  it("does nothing when the payment provider has no query capability", async () => {
    const poolQuery = vi.fn();
    const pool = { query: poolQuery } as unknown as pg.Pool;
    const service = new OrderService(pool, config, createProvider(), null);

    await expect(service.reconcilePendingPayments()).resolves.toEqual({
      checked: 0,
      accepted: 0,
      reviewRequired: 0,
      skipped: 0,
      failed: 0,
      failures: []
    });
    expect(poolQuery).not.toHaveBeenCalled();
  });

  it("counts unpaid, review and failed queries without aborting the batch", async () => {
    const pool = {
      query: vi.fn(async () => ({
        rows: [
          { id: "order-null", order_no: "SO-NULL" },
          { id: "order-review", order_no: "SO-REVIEW" },
          { id: "order-error", order_no: "SO-ERROR" }
        ]
      }))
    } as unknown as pg.Pool;
    const queryPayment = vi.fn(async (targetOrderNo: string) => {
      if (targetOrderNo === "SO-NULL") return null;
      if (targetOrderNo === "SO-REVIEW") return eventFor(targetOrderNo);
      throw new Error("provider unavailable");
    });
    const service = new OrderService(pool, config, createProvider(queryPayment), null);
    vi.spyOn(service, "handlePaymentEvent").mockResolvedValue({
      status: "review_required",
      orderId: "order-review",
      duplicate: false
    });

    await expect(service.reconcilePendingPayments()).resolves.toEqual({
      checked: 3,
      accepted: 0,
      reviewRequired: 1,
      skipped: 1,
      failed: 1,
      failures: [
        {
          orderId: "order-error",
          orderNo: "SO-ERROR",
          errorName: "Error",
          errorCode: null
        }
      ]
    });
  });
});
