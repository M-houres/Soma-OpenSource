import { randomInt } from "node:crypto";
import { AppError } from "../lib/errors.js";
import type { PaymentProvider } from "../providers/payment.js";
import type { SmsSender } from "../providers/sms.js";

export interface WechatPreflightResult {
  ok: true;
  provider: "wechat";
  mode: "read_only_query";
  probeOrderNo: string;
  result: "order_not_found";
}

export interface SmsPreflightResult {
  ok: true;
  provider: string;
  mode: "configuration" | "delivery";
  delivered: boolean;
  providerMessageId?: string;
}

export async function runWechatPreflight(
  provider: PaymentProvider,
  probeOrderNo: string
): Promise<WechatPreflightResult> {
  if (!provider.isConfigured()) {
    throw new AppError(503, "payment_not_configured", "WeChat Pay merchant credentials are not configured.");
  }
  if (!provider.queryPayment) {
    throw new AppError(
      503,
      "payment_reconciliation_unavailable",
      "The payment provider does not support signed order queries."
    );
  }

  const event = await provider.queryPayment(probeOrderNo);
  if (event) {
    throw new AppError(
      409,
      "payment_preflight_probe_collision",
      "The read-only preflight probe unexpectedly matched an existing payment."
    );
  }
  return {
    ok: true,
    provider: "wechat",
    mode: "read_only_query",
    probeOrderNo,
    result: "order_not_found"
  };
}

export async function runSmsPreflight(
  sender: SmsSender,
  input: Readonly<{ phone?: string; ttlSeconds?: number }> = {}
): Promise<SmsPreflightResult> {
  if (!sender.isConfigured()) {
    throw new AppError(503, "sms_not_configured", "SMS delivery is not configured.");
  }
  if (!input.phone) {
    return {
      ok: true,
      provider: sender.name,
      mode: "configuration",
      delivered: false
    };
  }

  const result = await sender.sendVerificationCode({
    phone: input.phone,
    code: String(randomInt(100_000, 1_000_000)),
    ttlSeconds: input.ttlSeconds ?? 300
  });
  return {
    ok: true,
    provider: sender.name,
    mode: "delivery",
    delivered: true,
    ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {})
  };
}
