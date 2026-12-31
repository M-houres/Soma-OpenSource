import { describe, expect, it } from "vitest";
import {
  assertOrderTransition,
  canTransitionOrder,
  decidePaymentClose,
  decidePaymentSuccess,
  decideRefundEvent,
  planRefundReversal
} from "../../src/domain/order.js";

describe("order state machine", () => {
  it("allows only declared transitions", () => {
    expect(canTransitionOrder("pending_payment", "paid")).toBe(true);
    expect(canTransitionOrder("paid", "cancelled")).toBe(false);
    expect(canTransitionOrder("refunded", "paid")).toBe(false);
    expect(() => assertOrderTransition("refunded", "paid")).toThrow();
  });

  it("treats a verified success as authoritative after cancellation", () => {
    expect(decidePaymentSuccess("pending_payment")).toBe("grant");
    expect(decidePaymentSuccess("cancelled")).toBe("grant");
    expect(decidePaymentSuccess("refund_review")).toBe("review");
    expect(decidePaymentSuccess("paid")).toBe("ignore");
  });

  it("does not regress paid orders on delayed close callbacks", () => {
    expect(decidePaymentClose("payment_created")).toBe("cancel");
    expect(decidePaymentClose("paid")).toBe("ignore");
    expect(decidePaymentClose("refunded")).toBe("ignore");
  });

  it("flags refunds that arrive before fulfillment instead of ignoring them", () => {
    expect(decideRefundEvent("pending_payment")).toBe("review");
    expect(decideRefundEvent("payment_created")).toBe("review");
    expect(decideRefundEvent("paid")).toBe("review");
    expect(decideRefundEvent("refund_review")).toBe("ignore");
    expect(decideRefundEvent("refunded")).toBe("ignore");
  });

  it("reverses only unreserved points and never turns the remainder into user debt", () => {
    expect(planRefundReversal({ requested: 900n, balance: 1000n, reserved: 300n })).toEqual({
      reversed: 700n,
      outstanding: 0n,
      available: 700n
    });
    expect(planRefundReversal({ requested: 900n, balance: 300n, reserved: 300n })).toEqual({
      reversed: 0n,
      outstanding: 0n,
      available: 0n
    });
    expect(planRefundReversal({ requested: 900n, balance: 900n, reserved: 0n })).toEqual({
      reversed: 900n,
      outstanding: 0n,
      available: 900n
    });
    expect(planRefundReversal({ requested: 900n, balance: 100n, reserved: 200n })).toEqual({
      reversed: 0n,
      outstanding: 0n,
      available: 0n
    });
  });
});
