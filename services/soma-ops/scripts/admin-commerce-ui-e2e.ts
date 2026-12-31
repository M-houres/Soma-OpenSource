import { createHmac, generateKeyPairSync, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

import { buildApp } from "../src/app.js";
import { runMigrations, runSeedFiles } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import { UnconfiguredPaymentProvider } from "../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../src/providers/sms.js";
import {
  createTestConfig,
  insertTestAdmin,
  insertTestUser,
  resetDatabase
} from "../test/support/test-app.js";
import { signCasePackageArtifact } from "../../../scripts/lib/soma-case-package-signing.mjs";

const serviceRoot = resolve(import.meta.dirname, "..");
process.chdir(serviceRoot);

const adminEmail = "commerce-e2e@soma.test";
const adminPassword = "commerce-e2e-password-123";
const stamp = new Date().toISOString().replace(/[-:TZ.]/gu, "").slice(0, 14);
const caseId = `commerce-ui-${stamp}`;
const sku = `COMMERCE_UI_${stamp}`;
const orderNo = `SO${stamp}${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
const results: string[] = [];
const packageRoot = mkdtempSync(join(tmpdir(), "soma-admin-commerce-ui-"));

const record = (name: string, detail = ""): void => {
  results.push(name);
  process.stdout.write(`PASS ${name}${detail ? ` :: ${detail}` : ""}\n`);
};

const decodeBase32 = (input: string): Buffer => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const character of input.replace(/=+$/u, "").toUpperCase()) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error("TOTP secret contains invalid base32 characters.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
};

const currentTotp = (secret: string): string => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30)));
  const digest = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const offset = (digest.at(-1) ?? 0) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
};

const packageKeys = generateKeyPairSync("ed25519");
const packageSigningKeyId = "admin-commerce-ui-case-package-key";
const packagePrivateKeyPem = packageKeys.privateKey
  .export({ format: "pem", type: "pkcs8" })
  .toString();
const packagePublicKeyBase64 = packageKeys.publicKey
  .export({ format: "der", type: "spki" })
  .toString("base64");
const packagePublicBaseUrl = "https://soma.test/v1/case-packages/";

const signPackage = (
  bytes: Buffer
): { metadata: { casePackageArtifact: { url: string; sha256: string; bytes: number } } } =>
  signCasePackageArtifact({
    caseId,
    version: "1.0.0",
    zipBytes: bytes,
    publicBaseUrl: packagePublicBaseUrl,
    signingKeyId: packageSigningKeyId,
    privateKeyPem: packagePrivateKeyPem
  }) as {
    metadata: { casePackageArtifact: { url: string; sha256: string; bytes: number } };
  };

const config = createTestConfig({
  casePackageStorageDir: packageRoot,
  casePackagePublicBaseUrl: packagePublicBaseUrl,
  casePackageSigningPublicKey: packagePublicKeyBase64,
  casePackageSigningKeyId: packageSigningKeyId
});

const pool = createPool(config);
const app = await buildApp({
  config,
  pool,
  smsSender: new UnconfiguredSmsSender(),
  paymentProvider: new UnconfiguredPaymentProvider(),
  closePoolOnShutdown: false
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

try {
  await resetDatabase(pool);
  await runMigrations(pool, resolve(serviceRoot, "migrations"));
  await runSeedFiles(pool, resolve(serviceRoot, "seeds"));
  await pool.query(
    `UPDATE system_settings
        SET value = jsonb_set(value, '{caseStore}', 'true'::jsonb, true)
      WHERE key = 'feature_flags'`
  );
  await insertTestAdmin(pool, {
    email: adminEmail,
    password: adminPassword,
    role: "super_admin"
  });

  const userId = await insertTestUser(pool, {
    phone: `+8613${randomUUID().replace(/\D/gu, "").slice(0, 9)}`,
    balance: 1_000n
  });
  const packageCode = `COMMERCE_UI_PKG_${stamp}`;
  const packageResult = await pool.query<{ id: string }>(
    `INSERT INTO credit_packages (code, name, price_cents, points)
     VALUES ($1, 'Commerce UI package', 1000, 1000) RETURNING id`,
    [packageCode]
  );
  const creditPackageId = packageResult.rows[0]?.id;
  if (!creditPackageId) throw new Error("Credit package insert failed.");
  await pool.query(
    `INSERT INTO orders (
       order_no, user_id, kind, credit_package_id, status, amount_cents, currency,
       points_to_grant, points_granted, payment_provider, idempotency_key,
       expires_at, paid_at
     ) VALUES ($1, $2, 'credit_package', $3, 'paid', 1000, 'CNY', 1000, 1000,
               'test_payment', $4, now() + interval '1 hour', now())`,
    [orderNo, userId, creditPackageId, `commerce-ui-${randomUUID()}`]
  );

  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  if (!address || typeof address === "string") throw new Error("Soma Ops did not bind a TCP port.");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const chromePath =
    process.env.PLAYWRIGHT_CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  browser = await chromium.launch({
    headless: true,
    ...(existsSync(chromePath) ? { executablePath: chromePath } : {})
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const dialog = page.locator("#action-dialog");

  await page.goto(`${baseUrl}/admin/`, { waitUntil: "networkidle" });
  await page.getByLabel("邮箱").fill(adminEmail);
  await page.getByLabel("密码").fill(adminPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.locator(".shell").waitFor({ timeout: 15_000 });
  await page.waitForTimeout(500);

  if (await page.locator(".security-gate").count()) {
    await page.getByRole("button", { name: "开始绑定 TOTP", exact: true }).click();
    await page.getByRole("heading", { name: "确认绑定", exact: true }).waitFor();
    const secret = (await page.locator("section.panel code.wrap").first().innerText()).trim();
    await page.locator("#mfa-confirm-form input[name=code]").fill(currentTotp(secret));
    await page.getByRole("button", { name: "确认启用", exact: true }).click();
    await page.getByText(/MFA 已启用/u).first().waitFor({ timeout: 10_000 });
    await page.locator(".security-gate").waitFor({ state: "detached", timeout: 10_000 });
  }
  record("运营后台登录与 MFA 环境就绪");

  await page.getByRole("button", { name: "用户", exact: true }).click();
  await page.getByRole("heading", { name: "用户", exact: true }).waitFor();
  await page.getByRole("heading", { name: "短信登录健康", exact: true }).waitFor();
  await page.getByText("未配置短信服务", { exact: true }).waitFor();
  record("运营 UI 渲染短信登录健康与失败视图");

  await page.getByRole("button", { name: "支付事件", exact: true }).click();
  await page.getByRole("heading", { name: "支付事件", exact: true }).waitFor();
  await page.getByRole("heading", { name: "支付对账健康", exact: true }).waitFor();
  await page.getByText("查单补偿未启用", { exact: true }).waitFor();
  await page.getByText("待自动对账", { exact: true }).waitFor();
  await page.getByText("超窗口未对账", { exact: true }).waitFor();
  record("运营 UI 渲染支付对账健康与积压视图");

  await page.getByRole("button", { name: "案例商品", exact: true }).click();
  await page.getByRole("heading", { name: "案例商品与权益", exact: true }).waitFor();
  await page.getByRole("button", { name: "新建", exact: true }).click();
  await dialog.getByRole("heading", { name: "新建：案例商品与权益", exact: true }).waitFor();
  await page.locator("#field-sku").fill(sku);
  await page.locator("#field-caseId").fill(caseId);
  await page.locator("#field-slug").fill(caseId);
  await page.locator("#field-title").fill(`Commerce UI case ${stamp}`);
  await page.locator("#field-summary").fill("Browser journey for package history and rollback.");
  await page.locator("#field-accessType").selectOption("free");
  await page.locator("#field-priceCents").fill("0");
  await page.locator("#field-version").fill("1.0.0");
  await page.locator("#field-listingStatus").selectOption("draft");
  await dialog.getByRole("button", { name: "创建", exact: true }).click();
  await page.getByText(/记录已创建并写入审计日志/u).first().waitFor();
  const caseRow = page.locator("tr").filter({ hasText: sku });
  await caseRow.waitFor({ timeout: 10_000 });
  record("案例商品通过运营 UI 创建为草稿");

  const firstBytes = Buffer.from("PK\u0003\u0004commerce-ui-first-package");
  const secondBytes = Buffer.from("PK\u0003\u0004commerce-ui-second-package");
  const firstSigned = signPackage(firstBytes);
  const secondSigned = signPackage(secondBytes);

  const upload = async (bytes: Buffer, signed: ReturnType<typeof signPackage>): Promise<void> => {
    await caseRow.getByRole("button", { name: /上传签名包|重新上传签名包/u }).click();
    await dialog.getByRole("heading", { name: "上传已签名案例包", exact: true }).waitFor();
    await dialog.locator('input[name="package"]').setInputFiles({
      name: `${caseId}-1.0.0.zip`,
      mimeType: "application/zip",
      buffer: bytes
    });
    await dialog.locator('input[name="manifest"]').setInputFiles({
      name: `${caseId}-1.0.0.json`,
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ caseId, version: "1.0.0", ...signed }, null, 2),
        "utf8"
      )
    });
    await dialog.getByRole("button", { name: "验签并保存", exact: true }).click();
    await page.getByText(/案例包已验签、保存并写入审计日志/u).first().waitFor();
  };

  await upload(firstBytes, firstSigned);
  await upload(secondBytes, secondSigned);
  record("两个已签名案例包通过 UI 上传并形成历史");

  const products = await page.evaluate(async () => {
    const response = await fetch("/v1/admin/case-products", { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Case products failed: ${response.status}`);
    return (await response.json()) as { items: Array<{ id: string; caseId: string }> };
  });
  const productId = products.items.find((item) => item.caseId === caseId)?.id;
  if (!productId) throw new Error("Created case product was not returned by the admin API.");

  await caseRow.getByRole("button", { name: "包历史", exact: true }).click();
  await dialog.getByRole("heading", { name: "案例包历史", exact: true }).waitFor();
  const historyRows = dialog.locator("tbody tr");
  await historyRows.first().waitFor();
  if ((await historyRows.count()) !== 2) throw new Error("Expected exactly two package history records.");
  if ((await dialog.getByText("当前生效", { exact: true }).count()) !== 1) {
    throw new Error("Exactly one package history record must be active.");
  }
  const restoreButtons = dialog.getByRole("button", { name: "回退到此包", exact: true });
  if ((await restoreButtons.count()) !== 1) {
    throw new Error("Exactly one inactive package must offer the verified restore action.");
  }
  await restoreButtons.click();
  await page.getByRole("heading", { name: "回退案例包", exact: true }).waitFor();
  await page.getByRole("button", { name: "验签并回退", exact: true }).click();
  await page.getByText(/案例包已回退并写入审计/u).first().waitFor();

  const packages = await page.evaluate(async (id) => {
    const response = await fetch(`/v1/admin/case-products/${id}/packages`, {
      credentials: "same-origin"
    });
    if (!response.ok) throw new Error(`Package history failed: ${response.status}`);
    return (await response.json()) as {
      packages: Array<{ active: boolean; artifact: { sha256: string } }>;
    };
  }, productId);
  const active = packages.packages.find((item) => item.active);
  if (active?.artifact.sha256 !== firstSigned.metadata.casePackageArtifact.sha256) {
    throw new Error("The restored package is not the active artifact.");
  }
  record("案例包历史弹窗与验签回退", "active=first");

  await page.getByRole("button", { name: "审计日志", exact: true }).click();
  await page.getByRole("heading", { name: "审计日志", exact: true }).waitFor();
  await page.getByText("case_product.package.restore", { exact: true }).first().waitFor();
  record("案例包回退写入审计");

  await page.getByRole("button", { name: "订单", exact: true }).click();
  const orderRow = page.locator("tr").filter({ hasText: orderNo });
  await orderRow.waitFor({ timeout: 10_000 });
  await orderRow.getByRole("button", { name: "人工退款", exact: true }).click();
  await dialog.getByRole("heading", { name: `人工退款：${orderNo}`, exact: true }).waitFor();
  await page.locator("#field-reason").fill("Browser E2E verified external refund completion.");
  await page.locator("#field-externalRefundReference").fill(`EXT-${stamp}`);
  const confirmation = page.locator("#field-externalRefundConfirmed");
  if (
    !(await confirmation.evaluate(
      (element) => (element as { validity: { valueMissing: boolean } }).validity.valueMissing
    ))
  ) {
    throw new Error("The external refund confirmation is not enforced as a required field.");
  }
  await dialog.getByRole("button", { name: "登记退款", exact: true }).click();
  await page.waitForTimeout(300);

  const beforeConfirmation = await pool.query<{ status: string }>(
    "SELECT status FROM orders WHERE order_no = $1",
    [orderNo]
  );
  if (beforeConfirmation.rows[0]?.status !== "paid") {
    throw new Error("An unconfirmed external refund mutated the order.");
  }
  record("未确认外部退款时 UI 拒绝提交且订单不变");

  await confirmation.check();
  await dialog.getByRole("button", { name: "登记退款", exact: true }).click();
  await page.getByText(/退款已登记；账本和权益已按选择处理/u).first().waitFor();

  const refunded = await pool.query<{
    status: string;
    metadata: { manualRefund?: { externalRefundConfirmed?: boolean; reversedPoints?: string } };
  }>("SELECT status, metadata FROM orders WHERE order_no = $1", [orderNo]);
  if (refunded.rows[0]?.status !== "refunded") {
    throw new Error(`Order status after refund was ${refunded.rows[0]?.status ?? "missing"}.`);
  }
  if (
    refunded.rows[0]?.metadata.manualRefund?.externalRefundConfirmed !== true ||
    refunded.rows[0]?.metadata.manualRefund?.reversedPoints !== "1000"
  ) {
    throw new Error("Confirmed refund metadata did not record the confirmation and point reversal.");
  }
  const balance = await pool.query<{ balance: string }>(
    "SELECT balance FROM credit_accounts WHERE user_id = $1",
    [userId]
  );
  if (balance.rows[0]?.balance !== "0") throw new Error("Refund did not reverse the granted points.");
  record("确认外部退款后订单退款、点数冲正与审计一致");

  const screenshot = process.env.SOMA_E2E_SCREENSHOT;
  if (screenshot) {
    await page.screenshot({ path: screenshot, fullPage: true });
  }

  process.stdout.write(`ADMIN_COMMERCE_UI_QA_OK ${results.length}\n`);
} finally {
  if (browser) await browser.close();
  await app.close();
  await pool.end();
  rmSync(packageRoot, { recursive: true, force: true });
}
