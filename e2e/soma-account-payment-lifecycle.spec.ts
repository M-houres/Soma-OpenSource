import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import {
  SOMA_ACCOUNT_SERVICE_ACCOUNT_ID,
  SOMA_ACCOUNT_SERVICE_EXPIRES_AT,
  SOMA_ACCOUNT_SERVICE_TOKEN,
  startSomaAccountService
} from './fixtures/soma-account-service'

const PACKAGES = [
  {
    id: '67599cbe-8582-4ca6-8c25-99896f7b3fd5',
    code: 'SOMA_CREDITS_29000',
    name: 'Starter pack',
    description: '29,000 points for a first research project.',
    priceCents: 2900,
    currency: 'CNY' as const,
    points: 29000,
    isActive: true,
    sortOrder: 10,
    metadata: {}
  },
  {
    id: '6bf483d0-463c-410c-b9e3-e577d939f427',
    code: 'SOMA_CREDITS_120000',
    name: 'Standard pack',
    description: '120,000 points for continuing research.',
    priceCents: 9900,
    currency: 'CNY' as const,
    points: 120000,
    isActive: true,
    sortOrder: 20,
    metadata: {}
  },
  {
    id: 'da46d865-9ff2-4bb9-8244-94a9cf8a4bfd',
    code: 'SOMA_CREDITS_260000',
    name: 'Professional pack',
    description: '260,000 points for frequent research and long-context work.',
    priceCents: 19900,
    currency: 'CNY' as const,
    points: 260000,
    isActive: true,
    sortOrder: 30,
    metadata: {}
  },
  {
    id: 'f14a273a-13fe-4b5e-849c-19d578d182e4',
    code: 'SOMA_CREDITS_560000',
    name: 'Flagship pack',
    description: '560,000 points for intensive projects and team work.',
    priceCents: 39900,
    currency: 'CNY' as const,
    points: 560000,
    isActive: true,
    sortOrder: 40,
    metadata: {}
  }
]

const CHINESE_PACKAGES = PACKAGES.map((item) => {
  switch (item.code) {
    case 'SOMA_CREDITS_29000':
      return {
        ...item,
        name: '体验包',
        description: '29,000 点，适合首次体验与轻量研究任务'
      }
    case 'SOMA_CREDITS_120000':
      return {
        ...item,
        name: '标准包',
        description: '120,000 点，适合日常科研与多项目使用'
      }
    case 'SOMA_CREDITS_260000':
      return {
        ...item,
        name: '专业包',
        description: '260,000 点，适合高频研究与长上下文任务'
      }
    case 'SOMA_CREDITS_560000':
      return {
        ...item,
        name: '旗舰包',
        description: '560,000 点，适合高强度项目与团队协作'
      }
    default:
      return item
  }
})

const signIn = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const dialog = page.getByTestId('soma-login-dialog')
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  await page.getByTestId('soma-login-terms').check()
  await page.getByTestId('soma-login-phone').fill('13800138000')
  await page.getByTestId('soma-login-send-code').click()
  await expect(dialog.getByRole('status')).toContainText('expires in 300 seconds')
  await page.getByTestId('soma-login-code').fill('123456')
  await page.getByTestId('soma-login-submit').click()
  await expect(dialog).toHaveCount(0, { timeout: 60_000 })
}

const openAccountCenter = async (page: Page): Promise<void> => {
  const dialog = page.getByRole('dialog')
  if (await dialog.isVisible().catch(() => false)) return
  const accountButton = page.locator('[data-soma-account-button="true"]')
  await expect(accountButton).toHaveAttribute('aria-label', /8000/u, { timeout: 60_000 })
  await accountButton.click()
  const popover = page.getByTestId('soma-account-popover')
  await expect(popover).toBeVisible()
  await popover.getByRole('button', { name: /Account center/u }).click()
  await expect(dialog).toBeVisible({ timeout: 30_000 })
}

test('creates an order, keeps points pending, confirms payment, and credits the ledger', async ({
  app
}, testInfo) => {
  test.setTimeout(360_000)
  const operations = await startSomaAccountService({ balance: 0, packages: PACKAGES })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.configureFakeAgent()
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')
    await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
      timeout: 60_000
    })

    await signIn(page)
    await openAccountCenter(page)

    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Point top-up', exact: true }).click()
    const topUp = dialog.getByTestId('soma-topup-section')
    await expect(topUp).toBeVisible()
    const starterPackage = topUp.locator('[data-package-code="SOMA_CREDITS_29000"]')
    const standardPackage = topUp.locator('[data-package-code="SOMA_CREDITS_120000"]')
    const professionalPackage = topUp.locator('[data-package-code="SOMA_CREDITS_260000"]')
    const flagshipPackage = topUp.locator('[data-package-code="SOMA_CREDITS_560000"]')
    await expect(topUp.locator('[data-package-code]')).toHaveCount(4)
    await expect(starterPackage.getByText('Starter pack', { exact: true })).toBeVisible()
    await expect(standardPackage.getByText('Standard pack', { exact: true })).toBeVisible()
    await expect(professionalPackage.getByText('Professional pack', { exact: true })).toBeVisible()
    await expect(flagshipPackage.getByText('Flagship pack', { exact: true })).toBeVisible()
    await expect(starterPackage.getByText('¥29.00', { exact: true })).toBeVisible()
    await expect(starterPackage.getByText('29,000 points', { exact: true })).toBeVisible()
    await expect(topUp.locator('[data-recommended="true"]')).toHaveCount(1)
    await page.screenshot({
      path: testInfo.outputPath('account-topup-redesign.png'),
      fullPage: true
    })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.waitForTimeout(100)
    await page.screenshot({
      path: testInfo.outputPath('account-topup-redesign-dark.png'),
      fullPage: true
    })
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await app.setMainWindowSize(1024, 768)
    await expect
      .poll(() => dialog.evaluate((node) => node.scrollWidth - node.clientWidth))
      .toBeLessThanOrEqual(1)
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      )
      .toBeLessThanOrEqual(1)
    await page.screenshot({
      path: testInfo.outputPath('account-topup-1024.png'),
      fullPage: true
    })
    await app.setMainWindowSize(1280, 800)
    await app.setMainWindowZoomFactor(1.5)
    await expect
      .poll(() => dialog.evaluate((node) => node.scrollWidth - node.clientWidth))
      .toBeLessThanOrEqual(1)
    await expect
      .poll(() =>
        dialog.evaluate((node) => {
          const rect = node.getBoundingClientRect()
          return Math.max(0, Math.ceil(rect.right - window.innerWidth))
        })
      )
      .toBeLessThanOrEqual(1)
    await page.screenshot({
      path: testInfo.outputPath('account-topup-1280-150pct.png'),
      fullPage: true
    })
    await app.setMainWindowZoomFactor(1)
    await app.setMainWindowSize(1440, 960)

    await starterPackage
      .getByRole('button', {
        name: 'Create order',
        exact: true
      })
      .click()
    await expect(topUp.getByText('Waiting for payment', { exact: true })).toBeVisible()
    await expect(
      topUp.getByText(
        'Scan with WeChat to pay. The operations service confirms payment; this page never marks an order as paid on its own.',
        { exact: true }
      )
    ).toBeVisible()

    const pendingWallet = await expect
      .poll(async () => page.evaluate(() => window.api.somaCommerce.getWallet()), {
        timeout: 30_000,
        intervals: [250, 500, 1_000, 2_000]
      })
      .toMatchObject({ orders: [{ status: 'payment_created' }] })
      .then(async () => page.evaluate(() => window.api.somaCommerce.getWallet()))
    const pendingOrder = pendingWallet.orders[0]
    expect(pendingWallet.account.balance).toBe(0)
    expect(pendingOrder.pointsGranted).toBe(0)
    expect(await page.evaluate(() => window.api.somaCommerce.getBalanceSummary())).toMatchObject({
      balance: 0,
      availableBalance: 0
    })

    const confirmation = await fetch(
      `${operations.origin}/__test/orders/${encodeURIComponent(pendingOrder.id)}/pay`,
      { method: 'POST' }
    )
    expect(confirmation.ok).toBe(true)

    await topUp.getByRole('button', { name: 'Refresh status', exact: true }).click()
    await expect(
      topUp.getByText('The operations service confirmed payment.', { exact: true })
    ).toBeVisible({
      timeout: 30_000
    })
    await expect(
      dialog.getByText(
        new RegExp(`The operations service confirmed payment for order ${pendingOrder.orderNo}`)
      )
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      dialog.getByTestId('soma-account-summary-balance').getByText('29,000', { exact: true })
    ).toBeVisible({ timeout: 30_000 })

    const paidWallet = await page.evaluate(() => window.api.somaCommerce.getWallet())
    expect(paidWallet.account.balance).toBe(29000)
    expect(paidWallet.orders[0]).toMatchObject({
      id: pendingOrder.id,
      status: 'paid',
      pointsGranted: 29000
    })
    expect(paidWallet.ledger[0]).toMatchObject({
      entryType: 'recharge',
      amount: 29000,
      balanceAfter: 29000
    })
    expect(await page.evaluate(() => window.api.somaCommerce.getBalanceSummary())).toMatchObject({
      balance: 29000,
      availableBalance: 29000
    })

    await dialog.getByRole('button', { name: 'Orders', exact: true }).click()
    await expect(dialog.getByText(pendingOrder.orderNo, { exact: true })).toBeVisible()
    await expect(dialog.getByText('Paid', { exact: true }).first()).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('account-payment-lifecycle.png'),
      fullPage: true
    })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})

test('captures the Chinese four-tier point top-up page', async ({ app }, testInfo) => {
  test.setTimeout(240_000)
  const operations = await startSomaAccountService({ balance: 0, packages: CHINESE_PACKAGES })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.configureFakeAgent()
    await app.completeOnboarding()
    await app.writeSomaCommerceSession({
      token: SOMA_ACCOUNT_SERVICE_TOKEN,
      expiresAt: SOMA_ACCOUNT_SERVICE_EXPIRES_AT,
      accountId: SOMA_ACCOUNT_SERVICE_ACCOUNT_ID
    })
    await app.page.evaluate(() => {
      localStorage.setItem('open-science-language', 'zh-Hans')
      void window.api.locale.setPreference({ preference: 'zh-Hans' })
    })
    const page = await app.restart()
    await expect(page.getByRole('navigation', { name: /Soma .*导航/u })).toBeVisible({
      timeout: 60_000
    })

    const accountButton = page.locator('[data-soma-account-button="true"]')
    await expect(accountButton).toHaveAttribute('aria-label', /8000/u, { timeout: 60_000 })
    await accountButton.click()
    const popover = page.getByTestId('soma-account-popover')
    await expect(popover).toBeVisible()
    await popover.getByRole('button', { name: /账户中心|Account center/u }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 30_000 })
    await dialog.getByRole('button', { name: /点数充值|Point top-up/u }).click()
    const topUp = dialog.getByTestId('soma-topup-section')
    await expect(topUp.locator('[data-package-code]')).toHaveCount(4)
    for (const name of ['体验包', '标准包', '专业包', '旗舰包']) {
      await expect(topUp.getByText(name, { exact: true })).toBeVisible()
    }
    await page.screenshot({
      path: testInfo.outputPath('account-topup-redesign-zh.png'),
      fullPage: true
    })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
