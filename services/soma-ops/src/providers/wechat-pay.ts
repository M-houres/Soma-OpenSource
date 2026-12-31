import {
  createDecipheriv,
  randomBytes,
  sign as signPayload,
  verify as verifySignature
} from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { z } from "zod";
import type { WechatConfig } from "../config.js";
import { AppError } from "../lib/errors.js";
import type {
  CreatePaymentInput,
  NotificationInput,
  PaymentCloseResult,
  PaymentCreation,
  PaymentProvider,
  ProviderEventKind,
  ProviderPaymentEvent
} from "./payment.js";

const notificationEnvelopeSchema = z.object({
  id: z.string().min(1),
  event_type: z.string().min(1),
  create_time: z.string().optional(),
  resource: z.object({
    algorithm: z.literal("AEAD_AES_256_GCM"),
    ciphertext: z.string().min(1),
    associated_data: z.string().optional().default(""),
    nonce: z.string().min(1),
    original_type: z.string().optional()
  })
});

const transactionResourceSchema = z
  .object({
    mchid: z.string().optional(),
    appid: z.string().optional(),
    out_trade_no: z.string().optional(),
    transaction_id: z.string().optional(),
    trade_state: z.string().optional(),
    refund_status: z.string().optional(),
    success_time: z.string().optional(),
    amount: z
      .object({
        total: z.number().int().nonnegative().optional(),
        refund: z.number().int().positive().optional(),
        currency: z.string().optional()
      })
      .optional(),
    refund_id: z.string().optional(),
    out_refund_no: z.string().optional()
  })
  .passthrough();

const nativePaymentResponseSchema = z
  .object({
    code_url: z.string().url()
  })
  .passthrough();

interface SignatureHeaders {
  timestamp: string | null;
  nonce: string | null;
  signature: string | null;
  serial: string | null;
}

type SignatureVerification =
  | { ok: true }
  | { ok: false; reason: "missing" | "invalid_timestamp" | "stale" | "serial" | "signature" };

function asSingleHeader(headers: IncomingHttpHeaders, name: string): string | null {
  const value = headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function parseSeconds(value: string | undefined): Date | null {
  if (!value) return null;
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000);
}

function formatWechatTimeExpire(value: Date): string {
  if (!Number.isFinite(value.getTime())) {
    throw new Error("WeChat payment expiry must be a valid date.");
  }
  // WeChat Pay v3 requires RFC3339 without fractional seconds. Soma sells in
  // mainland China, so preserve an explicit +08:00 offset instead of relying on
  // the local timezone of the operations host.
  const shanghai = new Date(value.getTime() + 8 * 60 * 60 * 1000);
  return `${shanghai.toISOString().slice(0, 19)}+08:00`;
}

export class WechatPayProvider implements PaymentProvider {
  readonly name = "wechat";
  private readonly apiV3Key: Buffer;

  constructor(private readonly config: WechatConfig) {
    this.apiV3Key = Buffer.from(config.apiV3Key, "utf8");
    if (this.apiV3Key.length !== 32) {
      throw new Error("WeChat API v3 key must be exactly 32 bytes.");
    }
  }

  isConfigured(): boolean {
    return true;
  }

  async createPayment(input: CreatePaymentInput): Promise<PaymentCreation> {
    const path = "/v3/pay/transactions/native";
    const body = JSON.stringify({
      appid: this.config.appId,
      mchid: this.config.mchId,
      description: input.description.slice(0, 120),
      out_trade_no: input.orderNo,
      notify_url: this.config.notifyUrl,
      amount: {
        total: Number(input.amountCents),
        currency: "CNY"
      },
      attach: JSON.stringify({ userId: input.userId, kind: input.kind }),
      time_expire: formatWechatTimeExpire(input.expiresAt)
    });

    const authorization = this.authorizationFor("POST", path, body);

    let response: Response;
    try {
      response = await fetch(`${this.config.apiBaseUrl}${path}`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization,
          "user-agent": "soma-ops/0.1"
        },
        body,
        signal: AbortSignal.timeout(15_000)
      });
    } catch {
      throw new AppError(502, "payment_provider_unreachable", "WeChat Pay could not be reached.");
    }

    const rawBody = await this.readVerifiedBody(response);

    if (!response.ok) {
      let providerCode: string | null = null;
      try {
        const errorPayload = JSON.parse(rawBody) as { code?: unknown };
        if (typeof errorPayload.code === "string") providerCode = errorPayload.code;
      } catch {
        // Never echo an arbitrary upstream body.
      }
      throw new AppError(502, "payment_provider_error", "WeChat Pay rejected the payment request.", {
        providerCode,
        providerStatus: response.status
      });
    }

    let responsePayload: unknown;
    try {
      responsePayload = JSON.parse(rawBody);
    } catch {
      throw new AppError(502, "payment_provider_invalid_response", "WeChat Pay returned invalid JSON.");
    }
    const parsed = nativePaymentResponseSchema.safeParse(responsePayload);
    if (!parsed.success) {
      throw new AppError(502, "payment_provider_invalid_response", "WeChat Pay returned an invalid response.");
    }

    return {
      providerOrderId: input.orderNo,
      clientPayload: {
        type: "wechat_native_qr",
        codeUrl: parsed.data.code_url,
        expiresAt: input.expiresAt.toISOString()
      }
    };
  }

  async queryPayment(orderNo: string): Promise<ProviderPaymentEvent | null> {
    const path =
      `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderNo)}` +
      `?mchid=${encodeURIComponent(this.config.mchId)}`;
    const authorization = this.authorizationFor("GET", path, "");

    let response: Response;
    try {
      response = await fetch(`${this.config.apiBaseUrl}${path}`, {
        method: "GET",
        headers: {
          accept: "application/json",
          authorization,
          "user-agent": "soma-ops/0.1"
        },
        signal: AbortSignal.timeout(15_000)
      });
    } catch {
      throw new AppError(502, "payment_provider_unreachable", "WeChat Pay could not be reached.");
    }

    const rawBody = await this.readVerifiedBody(response);
    if (response.status === 404) {
      let providerCode: string | null = null;
      try {
        const payload = JSON.parse(rawBody) as { code?: unknown };
        if (typeof payload.code === "string") providerCode = payload.code;
      } catch {
        // Never echo an arbitrary upstream body.
      }
      if (providerCode === "ORDER_NOT_EXIST") return null;
    }
    if (!response.ok) {
      throw new AppError(502, "payment_provider_error", "WeChat Pay rejected the order query.", {
        providerStatus: response.status
      });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw new AppError(502, "payment_provider_invalid_response", "WeChat Pay returned invalid JSON.");
    }
    const resource = transactionResourceSchema.safeParse(payload);
    if (!resource.success) {
      throw new AppError(502, "payment_provider_invalid_response", "WeChat Pay returned an invalid transaction.");
    }
    if (resource.data.mchid && resource.data.mchid !== this.config.mchId) {
      throw new AppError(502, "payment_merchant_mismatch", "The queried merchant ID does not match.");
    }
    if (resource.data.appid && resource.data.appid !== this.config.appId) {
      throw new AppError(502, "payment_appid_mismatch", "The queried app ID does not match.");
    }
    if (resource.data.amount?.currency && resource.data.amount.currency !== "CNY") {
      throw new AppError(502, "payment_currency_mismatch", "The queried transaction currency is not CNY.");
    }

    // The order-query endpoint does not provide a per-refund identity. Its
    // amount.refund value, when present, is historical aggregate information
    // and must never be replayed as a new refund. Only signed REFUND.SUCCESS
    // notifications carry the refund number and the amount of that refund.
    if (resource.data.refund_status !== undefined || resource.data.amount?.refund !== undefined) {
      return null;
    }
    const kind = this.classifyEvent(
      `QUERY.${resource.data.trade_state ?? "UNKNOWN"}`,
      resource.data.trade_state,
      undefined
    );
    if (kind !== "payment_succeeded" && kind !== "payment_closed") return null;

    const state = resource.data.trade_state ?? "UNKNOWN";
    return {
      providerEventId: `query:${resource.data.transaction_id ?? orderNo}:${state}`,
      kind,
      eventType: `QUERY.${state}`,
      orderNo: resource.data.out_trade_no ?? orderNo,
      amountCents:
        resource.data.amount?.total === undefined ? null : BigInt(resource.data.amount.total),
      refundAmountCents: null,
      providerTransactionId: resource.data.transaction_id ?? null,
      providerRefundId: null,
      providerRefundNo: null,
      eventCreatedAt: resource.data.success_time ? new Date(resource.data.success_time) : new Date(),
      payload: {
        source: "order_query",
        transaction: resource.data
      }
    };
  }

  async parseNotification(input: NotificationInput): Promise<ProviderPaymentEvent> {
    const timestamp = asSingleHeader(input.headers, "wechatpay-timestamp");
    const nonce = asSingleHeader(input.headers, "wechatpay-nonce");
    const signature = asSingleHeader(input.headers, "wechatpay-signature");
    const serial = asSingleHeader(input.headers, "wechatpay-serial");

    if (!timestamp || !nonce || !signature || !serial) {
      throw new AppError(401, "invalid_signature", "A required WeChat signature header is missing.");
    }
    const verification = this.verifyPlatformSignature(
      { timestamp, nonce, signature, serial },
      input.rawBody
    );
    if (!verification.ok) {
      if (verification.reason === "stale") {
        throw new AppError(401, "stale_signature", "The WeChat callback timestamp is outside the replay window.");
      }
      if (verification.reason === "serial") {
        throw new AppError(401, "invalid_signature_serial", "The WeChat platform certificate serial is unknown.");
      }
      throw new AppError(401, "invalid_signature", "The WeChat callback signature is invalid.");
    }

    const envelope = notificationEnvelopeSchema.safeParse(input.parsedBody);
    if (!envelope.success) {
      throw new AppError(400, "invalid_notification", "The WeChat callback envelope is invalid.");
    }

    let decrypted: string;
    try {
      decrypted = this.decryptResource(
        envelope.data.resource.ciphertext,
        envelope.data.resource.nonce,
        envelope.data.resource.associated_data
      );
    } catch {
      throw new AppError(400, "invalid_notification", "The WeChat callback resource could not be decrypted.");
    }

    let resourceJson: unknown;
    try {
      resourceJson = JSON.parse(decrypted);
    } catch {
      throw new AppError(400, "invalid_notification", "The decrypted WeChat callback is not JSON.");
    }
    const resource = transactionResourceSchema.safeParse(resourceJson);
    if (!resource.success) {
      throw new AppError(400, "invalid_notification", "The decrypted WeChat transaction is invalid.");
    }

    if (resource.data.mchid && resource.data.mchid !== this.config.mchId) {
      throw new AppError(400, "payment_merchant_mismatch", "The callback merchant ID does not match.");
    }
    if (resource.data.appid && resource.data.appid !== this.config.appId) {
      throw new AppError(400, "payment_appid_mismatch", "The callback app ID does not match.");
    }
    if (resource.data.amount?.currency && resource.data.amount.currency !== "CNY") {
      throw new AppError(400, "payment_currency_mismatch", "The callback transaction currency is not CNY.");
    }

    const kind = this.classifyEvent(envelope.data.event_type, resource.data.trade_state, resource.data.refund_status);
    if (kind === "payment_succeeded" && !resource.data.out_trade_no) {
      throw new AppError(400, "invalid_notification", "The payment callback is missing the merchant order number.");
    }
    return {
      providerEventId: envelope.data.id,
      kind,
      eventType: envelope.data.event_type,
      orderNo: resource.data.out_trade_no ?? null,
      amountCents:
        resource.data.amount?.total === undefined ? null : BigInt(resource.data.amount.total),
      refundAmountCents:
        resource.data.amount?.refund === undefined ? null : BigInt(resource.data.amount.refund),
      providerTransactionId: resource.data.transaction_id ?? null,
      providerRefundId: resource.data.refund_id ?? null,
      providerRefundNo: resource.data.out_refund_no ?? null,
      eventCreatedAt:
        parseSeconds(envelope.data.create_time) ??
        (resource.data.success_time ? new Date(resource.data.success_time) : null),
      payload: {
        eventType: envelope.data.event_type,
        transaction: resource.data
      }
    };
  }

  acknowledgement(): unknown {
    return { code: "SUCCESS", message: "成功" };
  }

  async closePayment(orderNo: string): Promise<PaymentCloseResult> {
    const path = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderNo)}/close`;
    const body = JSON.stringify({ mchid: this.config.mchId });
    const authorization = this.authorizationFor("POST", path, body);

    let response: Response;
    try {
      response = await fetch(`${this.config.apiBaseUrl}${path}`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization,
          "user-agent": "soma-ops/0.1"
        },
        body,
        signal: AbortSignal.timeout(15_000)
      });
    } catch {
      throw new AppError(502, "payment_provider_unreachable", "WeChat Pay could not be reached.");
    }

    const rawBody = await this.readVerifiedBody(response);
    if (response.status === 204) return "closed";

    let providerCode: string | null = null;
    try {
      const payload = JSON.parse(rawBody) as { code?: unknown };
      if (typeof payload.code === "string") providerCode = payload.code;
    } catch {
      // Never echo an arbitrary upstream body.
    }
    if (response.status === 404 && providerCode === "ORDER_NOT_EXIST") return "not_found";
    if (response.status === 400 && providerCode === "ORDERPAID") return "already_paid";
    throw new AppError(502, "payment_provider_error", "WeChat Pay rejected the close request.", {
      providerCode,
      providerStatus: response.status
    });
  }

  private authorizationFor(method: string, path: string, body: string): string {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = randomBytes(16).toString("hex");
    const message = `${method}\n${path}\n${timestamp}\n${nonce}\n${body}\n`;
    const signature = signPayload("RSA-SHA256", Buffer.from(message, "utf8"), {
      key: this.config.merchantPrivateKeyPem
    }).toString("base64");
    return (
      `WECHATPAY2-SHA256-RSA2048 mchid="${this.config.mchId}",` +
      `nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",` +
      `serial_no="${this.config.merchantSerialNo}"`
    );
  }

  private async readVerifiedBody(response: Response): Promise<string> {
    let rawBody: string;
    try {
      rawBody = await response.text();
    } catch {
      throw new AppError(502, "payment_provider_invalid_response", "WeChat Pay returned an unreadable response.");
    }

    const verification = this.verifyPlatformSignature(
      {
        timestamp: response.headers.get("wechatpay-timestamp"),
        nonce: response.headers.get("wechatpay-nonce"),
        signature: response.headers.get("wechatpay-signature"),
        serial: response.headers.get("wechatpay-serial")
      },
      rawBody
    );
    if (!verification.ok) {
      throw new AppError(
        502,
        "payment_provider_invalid_signature",
        "WeChat Pay returned an unsigned or invalid response."
      );
    }
    return rawBody;
  }

  private verifyPlatformSignature(headers: SignatureHeaders, body: string): SignatureVerification {
    if (!headers.timestamp || !headers.nonce || !headers.signature || !headers.serial) {
      return { ok: false, reason: "missing" };
    }
    const timestampNumber = Number(headers.timestamp);
    if (!Number.isSafeInteger(timestampNumber)) {
      return { ok: false, reason: "invalid_timestamp" };
    }
    if (Math.abs(Math.floor(Date.now() / 1000) - timestampNumber) > 300) {
      return { ok: false, reason: "stale" };
    }
    if (this.config.platformSerialNo && headers.serial !== this.config.platformSerialNo) {
      return { ok: false, reason: "serial" };
    }

    const signedMessage = `${headers.timestamp}\n${headers.nonce}\n${body}\n`;
    try {
      const verified = verifySignature(
        "RSA-SHA256",
        Buffer.from(signedMessage, "utf8"),
        this.config.platformCertificatePem,
        Buffer.from(headers.signature, "base64")
      );
      return verified ? { ok: true } : { ok: false, reason: "signature" };
    } catch {
      return { ok: false, reason: "signature" };
    }
  }

  private decryptResource(ciphertext: string, nonce: string, associatedData: string): string {
    const ciphertextBuffer = Buffer.from(ciphertext, "base64");
    if (ciphertextBuffer.length <= 16) throw new Error("Ciphertext is too short.");
    const authTag = ciphertextBuffer.subarray(ciphertextBuffer.length - 16);
    const encrypted = ciphertextBuffer.subarray(0, ciphertextBuffer.length - 16);
    const decipher = createDecipheriv("aes-256-gcm", this.apiV3Key, Buffer.from(nonce, "utf8"));
    if (associatedData) decipher.setAAD(Buffer.from(associatedData, "utf8"));
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  }

  private classifyEvent(
    eventType: string,
    tradeState: string | undefined,
    refundStatus: string | undefined
  ): ProviderEventKind {
    const normalizedEventType = eventType.toLowerCase();
    if (refundStatus) {
      if (refundStatus === "SUCCESS") return "refund_succeeded";
      if (refundStatus === "CLOSED" || refundStatus === "ABNORMAL") return "refund_failed";
    }
    if (normalizedEventType.startsWith("refund.")) {
      return normalizedEventType.endsWith(".success") ? "refund_succeeded" : "refund_failed";
    }
    if (tradeState === "SUCCESS" || normalizedEventType.endsWith(".success")) {
      return "payment_succeeded";
    }
    if (tradeState === "CLOSED" || tradeState === "REVOKED" || tradeState === "PAYERROR") {
      return "payment_closed";
    }
    return "other";
  }
}
