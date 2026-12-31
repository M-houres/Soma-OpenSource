import {
  createCipheriv,
  generateKeyPairSync,
  sign as signPayload,
  verify as verifySignature
} from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WechatConfig } from "../../src/config.js";
import { AppError } from "../../src/lib/errors.js";
import type { NotificationInput } from "../../src/providers/payment.js";
import { WechatPayProvider } from "../../src/providers/wechat-pay.js";

const merchantKeys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" }
});
const platformKeys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" }
});

const config: WechatConfig = {
  mchId: "1900000001",
  appId: "wx-test-app",
  merchantSerialNo: "MERCHANT-SERIAL",
  merchantPrivateKeyPem: merchantKeys.privateKey,
  platformCertificatePem: platformKeys.publicKey,
  platformSerialNo: "PUB_KEY_ID_TEST",
  apiV3Key: "a".repeat(32),
  notifyUrl: "https://soma.example/v1/webhooks/wechat/pay",
  apiBaseUrl: "https://api.mch.weixin.qq.com"
};
const provider = new WechatPayProvider(config);
const paymentInput = {
  orderNo: "SO20261028ABCDEF0123456789",
  amountCents: 1n,
  expiresAt: new Date("2026-10-28T08:10:00.000Z"),
  description: "Soma test recharge",
  userId: "user-test",
  kind: "credit_package" as const,
  metadata: { orderId: "order-test" }
};

const signatureFor = (message: string): string =>
  signPayload("RSA-SHA256", Buffer.from(message, "utf8"), {
    key: platformKeys.privateKey
  }).toString("base64");

const signedResponse = (
  body: string,
  overrides: {
    status?: number;
    timestamp?: string;
    nonce?: string;
    serial?: string;
    signature?: string;
  } = {}
): Response => {
  const timestamp = overrides.timestamp ?? Math.floor(Date.now() / 1000).toString();
  const nonce = overrides.nonce ?? "response-nonce";
  const serial = overrides.serial ?? config.platformSerialNo!;
  const signature =
    overrides.signature ?? signatureFor(`${timestamp}\n${nonce}\n${body}\n`);
  return new Response(body, {
    status: overrides.status ?? 200,
    headers: {
      "wechatpay-timestamp": timestamp,
      "wechatpay-nonce": nonce,
      "wechatpay-signature": signature,
      "wechatpay-serial": serial
    }
  });
};

const parseAuthorization = (header: string): Record<string, string> =>
  Object.fromEntries(
    Array.from(header.matchAll(/([a-z_]+)="([^"]*)"/gu), (match) => [match[1], match[2]])
  );

const encryptResource = (resource: unknown, associatedData = "transaction"): {
  ciphertext: string;
  nonce: string;
  associated_data: string;
} => {
  const nonce = "0123456789ab";
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(config.apiV3Key), Buffer.from(nonce));
  cipher.setAAD(Buffer.from(associatedData));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(resource), "utf8"),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: Buffer.concat([encrypted, tag]).toString("base64"),
    nonce,
    associated_data: associatedData
  };
};

const notificationInput = (
  resource: Record<string, unknown>,
  options: {
    eventType?: string;
    eventId?: string;
    timestamp?: string;
    serial?: string;
    signature?: string;
    associatedData?: string;
  } = {}
): NotificationInput => {
  const resourceEnvelope = encryptResource(resource, options.associatedData);
  const envelope = {
    id: options.eventId ?? "evt-test-1",
    event_type: options.eventType ?? "TRANSACTION.SUCCESS",
    create_time: "1793174400",
    resource: {
      algorithm: "AEAD_AES_256_GCM" as const,
      ciphertext: resourceEnvelope.ciphertext,
      nonce: resourceEnvelope.nonce,
      associated_data: resourceEnvelope.associated_data,
      original_type: "transaction"
    }
  };
  const rawBody = JSON.stringify(envelope);
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000).toString();
  const nonce = "callback-nonce";
  const serial = options.serial ?? config.platformSerialNo!;
  const signature = options.signature ?? signatureFor(`${timestamp}\n${nonce}\n${rawBody}\n`);
  return {
    headers: {
      "wechatpay-timestamp": timestamp,
      "wechatpay-nonce": nonce,
      "wechatpay-signature": signature,
      "wechatpay-serial": serial
    },
    rawBody,
    parsedBody: envelope
  };
};

const paidResource = {
  mchid: config.mchId,
  appid: config.appId,
  out_trade_no: paymentInput.orderNo,
  transaction_id: "4200000000202610280000000001",
  trade_state: "SUCCESS",
  success_time: "2026-10-28T08:00:00Z",
  amount: { total: 1, currency: "CNY" }
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WechatPayProvider", () => {
  it("signs the Native payment request and verifies the signed response", async () => {
    const responseBody = JSON.stringify({
      code_url: "weixin://wxpay/bizpayurl?pr=test-code"
    });
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe(`${config.apiBaseUrl}/v3/pay/transactions/native`);
      const body = String(init?.body);
      const headers = init?.headers as Record<string, string>;
      const authorization = parseAuthorization(headers.authorization!);
      expect(authorization.mchid).toBe(config.mchId);
      expect(authorization.serial_no).toBe(config.merchantSerialNo);
      expect(authorization.timestamp).toMatch(/^\d+$/u);
      expect(authorization.nonce_str).toHaveLength(32);
      const message = `POST\n/v3/pay/transactions/native\n${authorization.timestamp}\n${authorization.nonce_str}\n${body}\n`;
      expect(
        verifySignature(
          "RSA-SHA256",
          Buffer.from(message, "utf8"),
          merchantKeys.publicKey,
          Buffer.from(authorization.signature!, "base64")
        )
      ).toBe(true);
      expect(JSON.parse(body)).toEqual({
        appid: config.appId,
        mchid: config.mchId,
        description: paymentInput.description,
        out_trade_no: paymentInput.orderNo,
        notify_url: config.notifyUrl,
        amount: { total: 1, currency: "CNY" },
        attach: JSON.stringify({ userId: paymentInput.userId, kind: paymentInput.kind }),
        time_expire: "2026-10-28T16:10:00+08:00"
      });
      return signedResponse(responseBody);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(provider.createPayment(paymentInput)).resolves.toEqual({
      providerOrderId: paymentInput.orderNo,
      clientPayload: {
        type: "wechat_native_qr",
        codeUrl: "weixin://wxpay/bizpayurl?pr=test-code",
        expiresAt: paymentInput.expiresAt.toISOString()
      }
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the payment response is unsigned or has been tampered with", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify({ code_url: "weixin://wxpay/bizpayurl?pr=unsigned" }), {
          status: 200
        })
      )
    );
    await expect(provider.createPayment(paymentInput)).rejects.toMatchObject({
      statusCode: 502,
      code: "payment_provider_invalid_signature"
    });

    const originalBody = JSON.stringify({ code_url: "weixin://wxpay/bizpayurl?pr=original" });
    const responseWithOriginalSignature = signedResponse(originalBody);
    const tamperedBody = JSON.stringify({ code_url: "weixin://wxpay/bizpayurl?pr=tampered" });
    const tampered = new Response(tamperedBody, {
      status: 200,
      headers: responseWithOriginalSignature.headers
    });
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => tampered));

    await expect(provider.createPayment(paymentInput)).rejects.toMatchObject({
      statusCode: 502,
      code: "payment_provider_invalid_signature"
    });
  });

  it("only exposes a provider error code after verifying the error response", async () => {
    const body = JSON.stringify({ code: "PARAM_ERROR", message: "invalid request" });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => signedResponse(body, { status: 400 }))
    );

    await expect(provider.createPayment(paymentInput)).rejects.toMatchObject({
      statusCode: 502,
      code: "payment_provider_error",
      details: { providerCode: "PARAM_ERROR", providerStatus: 400 }
    });
  });

  it("does not parse a signed response with invalid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => signedResponse("not-json"))
    );

    await expect(provider.createPayment(paymentInput)).rejects.toMatchObject({
      statusCode: 502,
      code: "payment_provider_invalid_response"
    });
  });

  it("queries an order with a signed GET request and returns a stable success event", async () => {
    const responseBody = JSON.stringify(paidResource);
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      const expectedPath =
        `/v3/pay/transactions/out-trade-no/${encodeURIComponent(paymentInput.orderNo)}` +
        `?mchid=${encodeURIComponent(config.mchId)}`;
      expect(url).toBe(`${config.apiBaseUrl}${expectedPath}`);
      expect(init?.method).toBe("GET");
      const headers = init?.headers as Record<string, string>;
      const authorization = parseAuthorization(headers.authorization!);
      expect(authorization.mchid).toBe(config.mchId);
      expect(authorization.serial_no).toBe(config.merchantSerialNo);
      const message = `GET\n${expectedPath}\n${authorization.timestamp}\n${authorization.nonce_str}\n\n`;
      expect(
        verifySignature(
          "RSA-SHA256",
          Buffer.from(message, "utf8"),
          merchantKeys.publicKey,
          Buffer.from(authorization.signature!, "base64")
        )
      ).toBe(true);
      return signedResponse(responseBody);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(provider.queryPayment(paymentInput.orderNo)).resolves.toMatchObject({
      providerEventId: "query:4200000000202610280000000001:SUCCESS",
      kind: "payment_succeeded",
      eventType: "QUERY.SUCCESS",
      orderNo: paymentInput.orderNo,
      amountCents: 1n,
      providerTransactionId: "4200000000202610280000000001"
    });
  });

  it("never infers a refund event from order-query aggregate refund data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        signedResponse(
          JSON.stringify({
            ...paidResource,
            trade_state: "REFUND",
            amount: { total: 10, refund: 7, currency: "CNY" }
          })
        )
      )
    );

    await expect(provider.queryPayment(paymentInput.orderNo)).resolves.toBeNull();
  });

  it("does not treat a mixed success result with historical refund amount as a new payment", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        signedResponse(
          JSON.stringify({
            ...paidResource,
            amount: { total: 10, refund: 4, currency: "CNY" }
          })
        )
      )
    );

    await expect(provider.queryPayment(paymentInput.orderNo)).resolves.toBeNull();
  });

  it("treats unpaid and non-existent order queries as no provider event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        signedResponse(JSON.stringify({ ...paidResource, trade_state: "NOTPAY", transaction_id: undefined }))
      )
    );
    await expect(provider.queryPayment(paymentInput.orderNo)).resolves.toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        signedResponse(JSON.stringify({ code: "ORDER_NOT_EXIST", message: "order not found" }), {
          status: 404
        })
      )
    );
    await expect(provider.queryPayment(paymentInput.orderNo)).resolves.toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        signedResponse(JSON.stringify({ code: "PARAM_ERROR", message: "bad request" }), {
          status: 404
        })
      )
    );
    await expect(provider.queryPayment(paymentInput.orderNo)).rejects.toMatchObject({
      statusCode: 502,
      code: "payment_provider_error",
      details: { providerStatus: 404 }
    });
  });

  it("rejects a queried transaction that is not denominated in CNY", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        signedResponse(
          JSON.stringify({ ...paidResource, amount: { total: 1, currency: "USD" } })
        )
      )
    );

    await expect(provider.queryPayment(paymentInput.orderNo)).rejects.toMatchObject({
      statusCode: 502,
      code: "payment_currency_mismatch"
    });
  });

  it("decrypts a signed payment callback and preserves the transaction identity", async () => {
    const event = await provider.parseNotification(notificationInput(paidResource));

    expect(event).toMatchObject({
      providerEventId: "evt-test-1",
      kind: "payment_succeeded",
      eventType: "TRANSACTION.SUCCESS",
      orderNo: paymentInput.orderNo,
      amountCents: 1n,
      providerTransactionId: "4200000000202610280000000001"
    });
    expect(event.eventCreatedAt?.toISOString()).toBe("2026-10-28T08:00:00.000Z");
  });

  it("classifies refund callbacks without treating them as successful payments", async () => {
    const event = await provider.parseNotification(
      notificationInput(
        {
          ...paidResource,
          refund_status: "SUCCESS"
        },
        { eventType: "REFUND.SUCCESS" }
      )
    );

    expect(event.kind).toBe("refund_succeeded");
  });

  it("classifies REFUND.SUCCESS callbacks even when refund_status is omitted", async () => {
    const event = await provider.parseNotification(
      notificationInput(
        {
          ...paidResource,
          amount: { total: 1, refund: 1, currency: "CNY" },
          refund_id: "5030000000202610280000000001",
          out_refund_no: "REFUND-CALLBACK"
        },
        { eventType: "REFUND.SUCCESS" }
      )
    );

    expect(event).toMatchObject({
      kind: "refund_succeeded",
      refundAmountCents: 1n,
      providerRefundId: "5030000000202610280000000001",
      providerRefundNo: "REFUND-CALLBACK"
    });
  });

  it("rejects stale callbacks, unknown serials and merchant or app mismatches", async () => {
    await expect(
      provider.parseNotification(
        notificationInput(paidResource, {
          timestamp: (Math.floor(Date.now() / 1000) - 301).toString()
        })
      )
    ).rejects.toMatchObject({ statusCode: 401, code: "stale_signature" });

    await expect(
      provider.parseNotification(notificationInput(paidResource, { serial: "UNKNOWN-SERIAL" }))
    ).rejects.toMatchObject({ statusCode: 401, code: "invalid_signature_serial" });

    await expect(
      provider.parseNotification(
        notificationInput({ ...paidResource, mchid: "1900000002" })
      )
    ).rejects.toMatchObject({ statusCode: 400, code: "payment_merchant_mismatch" });

    await expect(
      provider.parseNotification(
        notificationInput({ ...paidResource, appid: "wx-other-app" })
      )
    ).rejects.toMatchObject({ statusCode: 400, code: "payment_appid_mismatch" });
  });

  it("rejects an invalid callback signature and undecryptable resource", async () => {
    await expect(
      provider.parseNotification(
        notificationInput(paidResource, {
          signature: Buffer.from("invalid-signature").toString("base64")
        })
      )
    ).rejects.toMatchObject({ statusCode: 401, code: "invalid_signature" });

    const input = notificationInput(paidResource);
    const parsed = input.parsedBody as { resource: { ciphertext: string } };
    parsed.resource.ciphertext = Buffer.from("short").toString("base64");
    const rawBody = JSON.stringify(parsed);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = "callback-nonce";
    const signature = signatureFor(`${timestamp}\n${nonce}\n${rawBody}\n`);
    await expect(
      provider.parseNotification({
        headers: {
          "wechatpay-timestamp": timestamp,
          "wechatpay-nonce": nonce,
          "wechatpay-signature": signature,
          "wechatpay-serial": config.platformSerialNo!
        },
        rawBody,
        parsedBody: parsed
      })
    ).rejects.toBeInstanceOf(AppError);
  });

  it("rejects non-CNY callbacks and successful callbacks without an order number", async () => {
    await expect(
      provider.parseNotification(
        notificationInput({ ...paidResource, amount: { total: 1, currency: "USD" } })
      )
    ).rejects.toMatchObject({ statusCode: 400, code: "payment_currency_mismatch" });

    await expect(
      provider.parseNotification(
        notificationInput({ ...paidResource, out_trade_no: undefined })
      )
    ).rejects.toMatchObject({ statusCode: 400, code: "invalid_notification" });
  });

  it("rejects an API v3 key that is not exactly 32 bytes", () => {
    expect(
      () => new WechatPayProvider({ ...config, apiV3Key: "too-short" })
    ).toThrow("WeChat API v3 key must be exactly 32 bytes.");
  });
});
