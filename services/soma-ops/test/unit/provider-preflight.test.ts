import { describe, expect, it, vi } from "vitest";

import type { PaymentProvider, ProviderPaymentEvent } from "../../src/providers/payment.js";
import type { SmsMessage, SmsSender } from "../../src/providers/sms.js";
import { runSmsPreflight, runWechatPreflight } from "../../src/services/provider-preflight.js";

const paymentEvent: ProviderPaymentEvent = {
  providerEventId: "query:tx",
  kind: "payment_succeeded",
  eventType: "QUERY.SUCCESS",
  orderNo: "SO-EXISTING",
  amountCents: 1n,
  providerTransactionId: "tx",
  eventCreatedAt: new Date(),
  payload: {}
};

function paymentProvider(
  options: Readonly<{ configured?: boolean; withQuery?: boolean; event?: ProviderPaymentEvent | null }> = {}
): PaymentProvider {
  return {
    name: "wechat",
    isConfigured: () => options.configured ?? true,
    createPayment: vi.fn(async () => {
      throw new Error("not used");
    }),
    parseNotification: vi.fn(async () => {
      throw new Error("not used");
    }),
    ...(options.withQuery === false
      ? {}
      : { queryPayment: vi.fn(async () => options.event ?? null) }),
    acknowledgement: () => ({ code: "SUCCESS" })
  };
}

describe("provider preflight", () => {
  it("verifies WeChat signing through a read-only order query", async () => {
    const provider = paymentProvider();
    const queryPayment = vi.mocked(provider.queryPayment!);

    await expect(runWechatPreflight(provider, "PF-READONLY")).resolves.toMatchObject({
      ok: true,
      provider: "wechat",
      mode: "read_only_query",
      probeOrderNo: "PF-READONLY",
      result: "order_not_found"
    });
    expect(queryPayment).toHaveBeenCalledWith("PF-READONLY");
  });

  it("fails closed when WeChat is unconfigured or cannot query", async () => {
    await expect(runWechatPreflight(paymentProvider({ configured: false }), "PF-1")).rejects.toMatchObject({
      code: "payment_not_configured"
    });
    await expect(runWechatPreflight(paymentProvider({ withQuery: false }), "PF-2")).rejects.toMatchObject({
      code: "payment_reconciliation_unavailable"
    });
  });

  it("rejects an unexpected probe match instead of treating it as success", async () => {
    await expect(
      runWechatPreflight(paymentProvider({ event: paymentEvent }), "PF-COLLISION")
    ).rejects.toMatchObject({ code: "payment_preflight_probe_collision" });
  });

  it("checks SMS configuration without sending unless a phone is explicitly supplied", async () => {
    const sendVerificationCode = vi.fn(async (_message: SmsMessage) => ({ providerMessageId: "message-1" }));
    const sender: SmsSender = {
      name: "aliyun",
      isConfigured: () => true,
      sendVerificationCode
    };

    await expect(runSmsPreflight(sender)).resolves.toEqual({
      ok: true,
      provider: "aliyun",
      mode: "configuration",
      delivered: false
    });
    expect(sendVerificationCode).not.toHaveBeenCalled();
  });

  it("sends a real delivery probe only on explicit request and never returns the code", async () => {
    const messages: SmsMessage[] = [];
    const sender: SmsSender = {
      name: "aliyun",
      isConfigured: () => true,
      sendVerificationCode: vi.fn(async (message: SmsMessage) => {
        messages.push(message);
        return { providerMessageId: "biz-123" };
      })
    };

    const result = await runSmsPreflight(sender, { phone: "+8613800000000" });
    expect(result).toEqual({
      ok: true,
      provider: "aliyun",
      mode: "delivery",
      delivered: true,
      providerMessageId: "biz-123"
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]?.phone).toBe("+8613800000000");
    expect(messages[0]?.code).toMatch(/^\d{6}$/u);
    expect(result).not.toHaveProperty("code");
  });
});
