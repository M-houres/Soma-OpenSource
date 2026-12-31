import { chromium } from "playwright";
import { createHmac } from "node:crypto";

const baseUrl = process.env.SOMA_OPS_BASE_URL ?? "http://127.0.0.1:8088";
const email = process.env.ADMIN_EMAIL ?? "admin@soma.test";
const password = process.env.ADMIN_PASSWORD ?? "super-secret-password-123";
const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
const code = `CAMPUI${stamp}`;
const results = [];

function decodeBase32(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = [];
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
}

function currentTotp(secret) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30)));
  const digest = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

function record(name, detail = "") {
  results.push({ name, ok: true, detail });
  process.stdout.write(`PASS ${name}${detail ? ` :: ${detail}` : ""}\n`);
}

async function rowStatus(page) {
  const row = page.locator("tr").filter({ hasText: code });
  await row.waitFor({ timeout: 10000 });
  return (await row.locator("td").nth(2).innerText()).trim();
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

try {
  await page.goto(`${baseUrl}/admin/`, { waitUntil: "networkidle" });
  if (await page.locator("#login-form").count()) {
    await page.getByLabel("邮箱").fill(email);
    await page.getByLabel("密码").fill(password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
  }
  await page.locator(".shell").waitFor({ timeout: 10000 });
  await page.waitForTimeout(1000);

  if (await page.locator(".security-gate").count()) {
    await page.getByRole("button", { name: "开始绑定 TOTP", exact: true }).click();
    await page.getByRole("heading", { name: "确认绑定", exact: true }).waitFor();
    const secret = (await page.locator("section.panel code.wrap").first().innerText()).trim();
    await page.locator("#mfa-confirm-form input[name=code]").fill(currentTotp(secret));
    await page.getByRole("button", { name: "确认启用", exact: true }).click();
    await page.getByText(/MFA 已启用/u).first().waitFor({ timeout: 10000 });
    await page.locator(".security-gate").waitFor({ state: "detached", timeout: 10000 });
    await page.getByText("已启用", { exact: true }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    record("隔离环境管理员完成 TOTP 绑定");
  }

  await page.getByRole("button", { name: "活动", exact: true }).click();
  await page.getByRole("heading", { name: "分享有礼活动", exact: true }).waitFor();
  await page.getByRole("button", { name: "分享有礼模板", exact: true }).click();
  await page.locator("#action-dialog").waitFor({ state: "visible" });
  if ((await page.locator("#field-participationMode").inputValue()) !== "manual_review") {
    throw new Error("分享有礼模板没有启用人工审核。");
  }
  if (!(await page.locator("#field-evidenceRequired").isChecked())) {
    throw new Error("分享有礼模板没有要求证据。");
  }
  if ((await page.locator("#field-status").inputValue()) !== "draft") {
    throw new Error("分享有礼模板没有以草稿创建。");
  }
  if (!(await page.locator("#field-taskInstructions").inputValue()).includes("原帖链接")) {
    throw new Error("分享有礼模板缺少原帖链接说明。");
  }
  if (process.env.SOMA_E2E_SCREENSHOT) {
    await page.screenshot({ path: process.env.SOMA_E2E_SCREENSHOT, fullPage: true });
  }
  await page.locator("#action-dialog").getByRole("button", { name: "取消", exact: true }).click();
  record("分享有礼模板预填人工审核与证据要求");
  await page.getByRole("button", { name: "新建", exact: true }).click();
  const dialog = page.locator("#action-dialog");
  await dialog.waitFor({ state: "visible" });
  await page.locator("#field-code").fill(code);
  await page.locator("#field-name").fill("G9 活动状态浏览器验收");
  await page.locator("#field-description").fill("仅用于本地测试 PostgreSQL 的运营后台状态验收。");
  await page.locator("#field-status").selectOption("active");
  await page.locator("#field-endsAt").fill("2027-12-31T23:59");
  await page.locator("#field-rewardPoints").fill("10");
  await page.locator("#field-perUserLimit").fill("1");
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await page.getByText(/记录已创建并写入审计日志/).first().waitFor({ timeout: 10000 });
  await dialog.waitFor({ state: "hidden" });
  if ((await rowStatus(page)) !== "进行中") throw new Error("新建 active 活动未显示为进行中。");
  record("活动创建后识别 active", code);

  await page.locator("tr").filter({ hasText: code }).getByRole("button", { name: "暂停", exact: true }).click();
  await page.locator("#action-dialog").getByRole("button", { name: "确认暂停", exact: true }).click();
  await page.getByText(/活动已暂停/).first().waitFor();
  await page.locator("tr").filter({ hasText: code }).getByRole("button", { name: "启用", exact: true }).waitFor();
  if ((await rowStatus(page)) !== "已暂停") throw new Error("暂停后状态未显示为已暂停。");
  record("活动 active -> paused");

  await page.locator("tr").filter({ hasText: code }).getByRole("button", { name: "启用", exact: true }).click();
  await page.locator("#action-dialog").getByRole("button", { name: "确认启用", exact: true }).click();
  await page.getByText(/活动已启用/).first().waitFor();
  if ((await rowStatus(page)) !== "进行中") throw new Error("恢复后状态未显示为进行中。");
  record("活动 paused -> active");

  await page.locator("tr").filter({ hasText: code }).getByRole("button", { name: "结束", exact: true }).click();
  await page.locator("#action-dialog").getByRole("button", { name: "确认结束", exact: true }).click();
  await page.getByText(/活动已结束/).first().waitFor();
  if ((await rowStatus(page)) !== "已结束") throw new Error("结束后状态未显示为已结束。");
  record("活动 active -> ended");

  const apiResult = await page.evaluate(async () => {
    const response = await fetch("/v1/admin/campaigns", { credentials: "same-origin" });
    return { ok: response.ok, body: await response.json() };
  });
  if (!apiResult.ok) throw new Error("无法读取活动 API 以复核数据库状态。");
  const persisted = apiResult.body.items.find((item) => item.code === code);
  if (persisted?.status !== "ended") throw new Error(`数据库活动状态不是 ended：${persisted?.status}`);
  record("PostgreSQL 活动状态复核", "status=ended");

  if (process.env.SOMA_E2E_GROWTH_REVIEW === "1") {
    await page.getByRole("button", { name: "活动审核", exact: true }).click();
    await page.getByRole("heading", { name: "活动审核", exact: true }).waitFor();

    const reviewCard = (user) => page.locator(".review-card").filter({ hasText: user });
    const filterReview = async (status) => {
      await page.locator("#growth-review-status").selectOption(status);
      await page.getByRole("button", { name: "筛选", exact: true }).click();
    };

    const one = reviewCard("E2E Reviewer One");
    await one.waitFor({ timeout: 10000 });
    const proofHref = await one.getByRole("link", { name: "打开证明链接", exact: true }).getAttribute("href");
    if (proofHref !== "https://example.com/soma/e2e-post/1") {
      throw new Error("活动审核卡片没有展示真实证明链接。");
    }
    await one.getByRole("button", { name: "通过并发奖", exact: true }).click();
    const approveDialog = page.locator("#action-dialog");
    await approveDialog.waitFor({ state: "visible" });
    await approveDialog.locator("#field-note").fill("隔离环境审核通过");
    await approveDialog.getByRole("button", { name: "确认通过并发奖", exact: true }).click();
    await page.getByText(/提交已通过，奖励已发放/u).first().waitFor({ timeout: 10000 });
    await filterReview("approved");
    await reviewCard("E2E Reviewer One").getByText("已通过", { exact: true }).waitFor({ timeout: 10000 });
    record("活动审核通过并发奖");

    await reviewCard("E2E Reviewer One").getByRole("button", { name: "撤销奖励", exact: true }).click();
    const revokeDialog = page.locator("#action-dialog");
    await revokeDialog.waitFor({ state: "visible" });
    await revokeDialog.locator("#field-reason").fill("隔离环境撤销验收");
    await revokeDialog.getByRole("button", { name: "确认撤销", exact: true }).click();
    await page.getByText(/奖励已撤销/u).first().waitFor({ timeout: 10000 });
    await filterReview("revoked");
    await reviewCard("E2E Reviewer One").getByText("已撤销", { exact: true }).waitFor({ timeout: 10000 });
    record("活动审核撤销奖励");

    await filterReview("pending");
    const two = reviewCard("E2E Reviewer Two");
    await two.waitFor({ timeout: 10000 });
    await two.getByRole("button", { name: "驳回", exact: true }).click();
    const rejectDialog = page.locator("#action-dialog");
    await rejectDialog.waitFor({ state: "visible" });
    await rejectDialog.locator("#field-reason").fill("隔离环境驳回验收");
    await rejectDialog.getByRole("button", { name: "确认驳回", exact: true }).click();
    await page.getByText(/提交已驳回/u).first().waitFor({ timeout: 10000 });
    await filterReview("rejected");
    await reviewCard("E2E Reviewer Two").getByText("已驳回", { exact: true }).waitFor({ timeout: 10000 });
    record("活动审核驳回提交");
  }

  process.stdout.write(`ADMIN_CAMPAIGN_UI_QA_OK ${results.length}\n`);
} finally {
  await browser.close();
}
