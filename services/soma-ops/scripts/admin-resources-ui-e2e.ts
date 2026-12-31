import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { resolve } from "node:path";
import { chromium } from "playwright";

import { buildApp } from "../src/app.js";
import { runMigrations, runSeedFiles } from "../src/db/migrate.js";
import { createPool } from "../src/db/pool.js";
import { UnconfiguredPaymentProvider } from "../src/providers/payment.js";
import { UnconfiguredSmsSender } from "../src/providers/sms.js";
import {
  createTestConfig,
  insertTestAdmin,
  resetDatabase
} from "../test/support/test-app.js";

const serviceRoot = resolve(import.meta.dirname, "..");
process.chdir(serviceRoot);

const adminEmail = "resource-release-e2e@soma.test";
const adminPassword = "resource-release-e2e-password-123";
const stamp = new Date().toISOString().replace(/[-:TZ.]/gu, "").slice(0, 14);
const results: string[] = [];

const record = (name: string, detail = ""): void => {
  results.push(name);
  process.stdout.write(`PASS ${name}${detail ? ` :: ${detail}` : ""}\n`);
};

const skillKeys = generateKeyPairSync("ed25519");
const connectorKeys = generateKeyPairSync("ed25519");
const config = createTestConfig({
  skillMarketplaceSigning: {
    privateKeyPem: skillKeys.privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    keyId: "soma-resource-ui-skill-key"
  },
  connectorCatalogSigning: {
    privateKeyPem: connectorKeys.privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    keyId: "soma-resource-ui-connector-key"
  }
});

const signedSkillCatalog = (): { document: string; signature: string } => {
  const body = {
    schema_version: 1,
    protocol: "openscience-skill-marketplace",
    marketplace: { id: "openscience-skills", name: `Soma G4 ${stamp}` },
    skills: [{ id: "paper-reading", version: "1.0.0" }],
    release_index: {
      path: `indexes/${"a".repeat(64)}.json`,
      sha256: "a".repeat(64)
    },
    previous_revision: null
  };
  const revision = createHash("sha256")
    .update(JSON.stringify(body, null, 2) + "\n")
    .digest("hex");
  const document = JSON.stringify({ ...body, revision }, null, 2) + "\n";
  const signature = JSON.stringify({
    schema_version: 1,
    algorithm: "ed25519",
    key_id: "soma-resource-ui-skill-key",
    public_key: skillKeys.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    signature: sign(null, Buffer.from(document), skillKeys.privateKey).toString("base64")
  });
  return { document, signature };
};

const connector = {
  id: "pubmed",
  version: `0.0.0+sha256.${"b".repeat(64)}`,
  adapter: "builtin",
  tool_schema_hash: "b".repeat(64),
  authentication: { kind: "api-key", credential_ids: ["ncbi"] },
  default_permissions: { mode: "allow", tool_overrides: [] },
  compatibility: {
    host: "soma",
    min_version: "1.0.0",
    max_version: null,
    protocol_version: 1
  },
  health: "healthy",
  tool_ids: ["pubmed.search"]
} as const;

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
  await insertTestAdmin(pool, {
    email: adminEmail,
    password: adminPassword,
    role: "super_admin"
  });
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
  record("运营后台登录");

  await page.getByRole("button", { name: "科研技能库与科研资源库", exact: true }).click();
  await page
    .getByRole("heading", { name: "科研技能库与科研资源库发布", exact: true })
    .waitFor();
  record("科研资源发布页读取");

  const skillDescription = `G4 技能目录 ${stamp}`;
  const skillCatalog = signedSkillCatalog();
  await page.getByRole("tab", { name: "科研技能库目录", exact: true }).click();
  await page
    .getByRole("button", { name: "发布签名科研技能库目录", exact: true })
    .click();
  await dialog.locator('select[name="channel"]').selectOption("canary");
  await dialog.locator('input[name="document"]').setInputFiles({
    name: "marketplace.json",
    mimeType: "application/json",
    buffer: Buffer.from(skillCatalog.document)
  });
  await dialog.locator('input[name="signature"]').setInputFiles({
    name: "marketplace.json.sig",
    mimeType: "application/json",
    buffer: Buffer.from(skillCatalog.signature)
  });
  await dialog.locator('textarea[name="description"]').fill(skillDescription);
  await dialog.getByRole("button", { name: "验签并发布", exact: true }).click();
  await page.getByText(/签名科研技能库目录已发布并写入审计/u).first().waitFor();
  await page.locator("tr").filter({ hasText: skillDescription }).waitFor();
  record("技能目录验签发布", skillDescription);

  const skillRevocationDescription = `G4 技能撤回 ${stamp}`;
  await page.getByRole("tab", { name: "科研技能库撤回", exact: true }).click();
  await page.getByRole("button", { name: "发布科研技能库撤回", exact: true }).click();
  await dialog
    .locator('textarea[name="revocations"]')
    .fill(
      JSON.stringify(
        [{ id: "paper-reading", version: "1.0.0", reason: "security" }],
        null,
        2
      )
    );
  await dialog.locator('textarea[name="description"]').fill(skillRevocationDescription);
  await dialog.getByRole("button", { name: "签名并发布", exact: true }).click();
  await page.getByText(/新版本已发布并写入审计/u).first().waitFor();
  await page.locator("tr").filter({ hasText: skillRevocationDescription }).waitFor();
  record("技能撤回发布与历史读取", skillRevocationDescription);

  const connectorDescription = `G4 连接器目录 ${stamp}`;
  await page.getByRole("tab", { name: "科研资源库目录", exact: true }).click();
  await page.getByRole("button", { name: "发布科研资源库目录", exact: true }).click();
  await dialog.locator('select[name="channel"]').selectOption("canary");
  await dialog.locator('textarea[name="connectors"]').fill(JSON.stringify([connector], null, 2));
  await dialog.locator('textarea[name="description"]').fill(connectorDescription);
  await dialog.getByRole("button", { name: "签名并发布", exact: true }).click();
  await page.getByText(/新版本已发布并写入审计/u).first().waitFor();
  const canaryRow = page.locator("tr").filter({ hasText: connectorDescription }).filter({ hasText: "灰度" });
  await canaryRow.waitFor();
  await canaryRow.getByRole("button", { name: "晋升稳定", exact: true }).click();
  await dialog.getByRole("button", { name: "确认晋升", exact: true }).click();
  await page.getByText(/版本已晋升到稳定通道/u).first().waitFor();
  const promotedStableRow = page
    .locator("tr")
    .filter({ has: page.locator("td:nth-child(2)", { hasText: "稳定" }) })
    .filter({ has: page.locator("td:nth-child(3)", { hasText: "晋升" }) });
  await promotedStableRow.waitFor();
  record("连接器目录灰度发布并晋升稳定", connectorDescription);

  const connectorV2Description = `G4 连接器目录 v2 ${stamp}`;
  await page.getByRole("button", { name: "发布科研资源库目录", exact: true }).click();
  await dialog.locator('select[name="channel"]').selectOption("stable");
  await dialog
    .locator('textarea[name="connectors"]')
    .fill(JSON.stringify([{ ...connector, health: "degraded" }], null, 2));
  await dialog.locator('textarea[name="description"]').fill(connectorV2Description);
  await dialog.getByRole("button", { name: "签名并发布", exact: true }).click();
  await page.getByText(/新版本已发布并写入审计/u).first().waitFor();
  await page.locator("tr").filter({ hasText: connectorV2Description }).waitFor();

  await promotedStableRow.getByRole("button", { name: "回滚到此版本", exact: true }).click();
  await dialog.getByRole("button", { name: "确认回滚", exact: true }).click();
  await page.getByText(/版本已回滚并写入审计/u).first().waitFor();
  const history = await page.evaluate(async () => {
    const response = await fetch("/v1/admin/connectors/catalog-revisions?channel=stable&limit=20", {
      credentials: "same-origin"
    });
    if (!response.ok) throw new Error(`Connector history failed: ${response.status}`);
    return (await response.json()) as { items: Array<{ changeType: string }> };
  });
  if (!history.items.some((item) => item.changeType === "promote"))
    throw new Error("The browser journey did not persist a promotion.");
  if (!history.items.some((item) => item.changeType === "rollback"))
    throw new Error("The browser journey did not persist a rollback.");
  record("连接器目录稳定版回滚与历史读取");

  const connectorRevocationDescription = `G4 连接器撤回 ${stamp}`;
  await page.getByRole("tab", { name: "科研资源库撤回", exact: true }).click();
  await page.getByRole("button", { name: "发布科研资源库撤回", exact: true }).click();
  await dialog.locator('select[name="channel"]').selectOption("canary");
  await dialog
    .locator('textarea[name="revocations"]')
    .fill(
      JSON.stringify(
        [{ id: "pubmed", version: connector.version, reason: "security" }],
        null,
        2
      )
    );
  await dialog.locator('textarea[name="description"]').fill(connectorRevocationDescription);
  await dialog.getByRole("button", { name: "签名并发布", exact: true }).click();
  await page.getByText(/新版本已发布并写入审计/u).first().waitFor();
  await page.locator("tr").filter({ hasText: connectorRevocationDescription }).waitFor();
  record("连接器撤回发布与历史读取", connectorRevocationDescription);

  await page.getByRole("button", { name: "审计日志", exact: true }).click();
  await page.getByRole("heading", { name: "审计日志", exact: true }).waitFor();
  await page.getByText("connector_catalog.rollback", { exact: true }).first().waitFor();
  await page.getByText("skill_marketplace.catalog_publish", { exact: true }).first().waitFor();
  record("发布、晋升、回滚审计记录读取");

  const screenshot = process.env.SOMA_E2E_SCREENSHOT;
  if (screenshot) {
    await mkdir(resolve(screenshot, ".."), { recursive: true });
    await page.screenshot({ path: screenshot, fullPage: true });
  }

  process.stdout.write(`ADMIN_RESOURCE_RELEASE_UI_QA_OK ${results.length}\n`);
} finally {
  if (browser) await browser.close();
  await app.close();
  await pool.end();
}
