import { randomUUID } from "node:crypto";
import type pg from "pg";
import type { AppConfig } from "../../src/config.js";
import type {
  CreatePaymentInput,
  NotificationInput,
  PaymentCloseResult,
  PaymentCreation,
  PaymentProvider,
  ProviderEventKind,
  ProviderPaymentEvent
} from "../../src/providers/payment.js";
import type { SmsMessage, SmsSendResult, SmsSender } from "../../src/providers/sms.js";
import { generateOpaqueToken, hashPassword, hashToken } from "../../src/lib/hash.js";
import { AppError } from "../../src/lib/errors.js";
import { sealSecret } from "../../src/lib/secret-box.js";
import { generateTotpSecret } from "../../src/lib/totp.js";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgres://soma:soma_test_password@127.0.0.1:55432/soma_ops_test";

export function createTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    host: "127.0.0.1",
    port: 8088,
    databaseUrl: TEST_DATABASE_URL,
    databaseSsl: false,
    dbPoolMax: 10,
    logLevel: "silent",
    trustProxy: false,
    cookieSecure: false,
    userSessionTtlSeconds: 86_400,
    adminSessionTtlSeconds: 3_600,
    adminMfaEncryptionKey: "test-only-admin-mfa-encryption-key-32-chars",
    adminMfaRequired: true,
    otpPepper: "test-only-otp-pepper-with-at-least-32-characters",
    otpTtlSeconds: 300,
    otpResendSeconds: 30,
    otpMaxAttempts: 5,
    otpMaxRequestsPerPhonePerHour: 10,
    otpMaxRequestsPerIpPerHour: 30,
    orderReconcileIntervalMs: 60_000,
    orderReconcileMinAgeSeconds: 120,
    orderReconcileMaxAgeHours: 24,
    orderReconcileBatchSize: 20,
    accountDeletionSweepIntervalMs: 300_000,
    alerting: null,
    desktopHealth: {
      windowMs: 24 * 60 * 60_000,
      updateSettleMs: 10 * 60_000,
      alertIntervalMs: 5 * 60_000,
      minUpdateAttempts: 20,
      minStartupAttempts: 20,
      updateSuccessThresholdPercent: 95,
      startupFailureThresholdPercent: 5
    },
    sms: null,
    wechat: null,
    wechatLogin: null,
    internalApiToken: "test-internal-token-with-at-least-32-characters",
    modelGatewayMaxActiveReservationsPerUser: 16,
    modelGatewayLowBalanceConcurrencyEnabled: true,
    modelGatewayLowBalanceThresholdPoints: 1000,
    modelGatewayLowBalanceMaxActiveReservations: 1,
    modelGatewayReservationTtlSeconds: 900,
    modelGatewayOrphanedSettlementGraceSeconds: 600,
    modelGatewaySweepIntervalMs: 60_000,
    modelGateway: null,
    modelGatewayRateLimitMax: 10_000,
    modelGatewayBodyLimitBytes: 4 * 1024 * 1024,
    rateLimitMax: 10_000,
    rateLimitWindow: "1 minute",
    bodyLimitBytes: 1024 * 1024,
    casePackageStorageDir: null,
    casePackagePublicBaseUrl: null,
    casePackageSigningPublicKey: null,
    casePackageSigningKeyId: null,
    casePackagePreviousSigningPublicKey: null,
    casePackagePreviousSigningKeyId: null,
    skillMarketplaceSigning: null,
    connectorCatalogSigning: null,
    ...overrides
  };
}

export class CapturingSmsSender implements SmsSender {
  readonly name = "test-sms";
  private readonly codes = new Map<string, string[]>();

  isConfigured(): boolean {
    return true;
  }

  async sendVerificationCode(message: SmsMessage): Promise<SmsSendResult> {
    const existing = this.codes.get(message.phone) ?? [];
    existing.push(message.code);
    this.codes.set(message.phone, existing);
    return { providerMessageId: `test-message-${randomUUID()}` };
  }

  latestCode(phone: string): string {
    const values = this.codes.get(phone);
    const code = values?.at(-1);
    if (!code) throw new Error(`No test SMS was captured for ${phone}.`);
    return code;
  }
}

export interface FakePaymentEventBody {
  providerEventId: string;
  kind: ProviderEventKind;
  eventType?: string;
  orderNo: string | null;
  amountCents: number | string | null;
  refundAmountCents?: number | string | null;
  providerTransactionId?: string | null;
  providerRefundId?: string | null;
  providerRefundNo?: string | null;
}

export class FakePaymentProvider implements PaymentProvider {
  readonly name = "test_payment";
  readonly createdPayments: CreatePaymentInput[] = [];
  readonly closedPayments: string[] = [];
  readonly queryEvents = new Map<string, ProviderPaymentEvent | null>();
  closeResults = new Map<string, PaymentCloseResult>();
  failNextCreatePayments = 0;

  isConfigured(): boolean {
    return true;
  }

  async createPayment(input: CreatePaymentInput): Promise<PaymentCreation> {
    if (this.failNextCreatePayments > 0) {
      this.failNextCreatePayments -= 1;
      throw new AppError(
        502,
        "payment_provider_unreachable",
        "The test payment provider is temporarily unavailable."
      );
    }
    this.createdPayments.push(input);
    return {
      providerOrderId: input.orderNo,
      clientPayload: {
        type: "test_payment",
        orderNo: input.orderNo,
        amountCents: Number(input.amountCents)
      }
    };
  }

  async parseNotification(input: NotificationInput): Promise<ProviderPaymentEvent> {
    const body = input.parsedBody as Partial<FakePaymentEventBody>;
    if (typeof body.providerEventId !== "string" || typeof body.kind !== "string") {
      throw new Error("Fake payment callback body is invalid.");
    }
    return {
      providerEventId: body.providerEventId,
      kind: body.kind as ProviderEventKind,
      eventType: body.eventType ?? body.kind,
      orderNo: body.orderNo ?? null,
      amountCents:
        body.amountCents === null || body.amountCents === undefined
          ? null
          : BigInt(body.amountCents),
      refundAmountCents:
        body.refundAmountCents === null || body.refundAmountCents === undefined
          ? body.kind === "refund_succeeded" && body.amountCents !== null && body.amountCents !== undefined
            ? BigInt(body.amountCents)
            : null
          : BigInt(body.refundAmountCents),
      providerTransactionId: body.providerTransactionId ?? `test-tx-${randomUUID()}`,
      providerRefundId: body.providerRefundId ?? null,
      providerRefundNo: body.providerRefundNo ?? null,
      eventCreatedAt: null,
      payload: { test: true, ...body }
    };
  }

  async closePayment(orderNo: string): Promise<PaymentCloseResult> {
    this.closedPayments.push(orderNo);
    return this.closeResults.get(orderNo) ?? "closed";
  }

  async queryPayment(orderNo: string): Promise<ProviderPaymentEvent | null> {
    return this.queryEvents.get(orderNo) ?? null;
  }

  acknowledgement(): unknown {
    return { code: "SUCCESS", message: "test-only provider acknowledged" };
  }
}

export async function resetDatabase(pool: pg.Pool): Promise<void> {
  await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
  await pool.query("CREATE SCHEMA public");
}

export async function insertTestUser(
  pool: pg.Pool,
  input: {
    phone: string;
    status?: "active" | "banned";
    createdAt?: Date;
    balance?: bigint;
  }
): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (phone, phone_verified_at, status, banned_at, ban_reason, created_at)
     VALUES ($1, now(), $2, CASE WHEN $2 = 'banned' THEN now() ELSE NULL END,
             CASE WHEN $2 = 'banned' THEN 'test ban' ELSE NULL END, COALESCE($3, now()))
     RETURNING id`,
    [input.phone, input.status ?? "active", input.createdAt ?? null]
  );
  const userId = result.rows[0]?.id;
  if (!userId) throw new Error("Test user insert failed.");
  await pool.query("INSERT INTO credit_accounts (user_id, balance) VALUES ($1, $2)", [
    userId,
    (input.balance ?? 0n).toString()
  ]);
  return userId;
}

export async function insertUserSession(
  pool: pg.Pool,
  userId: string,
  deviceKey?: string
): Promise<string> {
  const token = generateOpaqueToken();
  await pool.query(
    `INSERT INTO auth_sessions (user_id, token_hash, expires_at, device_key)
     VALUES ($1, $2, now() + interval '1 day', $3)`,
    [userId, hashToken(token), deviceKey ?? null]
  );
  return token;
}

export async function insertTestAdmin(
  pool: pg.Pool,
  input: { email: string; password: string; role: "super_admin" | "operator" | "read_only" }
): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO admin_users (email, display_name, password_hash, role, status)
     VALUES ($1, $2, $3, $4, 'active') RETURNING id`,
    [input.email, input.email, await hashPassword(input.password), input.role]
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Test admin insert failed.");
  return id;
}

export async function insertAdminSession(pool: pg.Pool, adminId: string): Promise<string> {
  const token = generateOpaqueToken();
  await pool.query(
    `UPDATE admin_users
     SET mfa_secret_encrypted = COALESCE(mfa_secret_encrypted, $2),
         mfa_enabled_at = COALESCE(mfa_enabled_at, now())
     WHERE id = $1`,
    [adminId, sealSecret(generateTotpSecret(), createTestConfig().adminMfaEncryptionKey)]
  );
  await pool.query(
    `INSERT INTO admin_sessions (admin_user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '1 hour')`,
    [adminId, hashToken(token)]
  );
  return token;
}

export function bearer(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}
