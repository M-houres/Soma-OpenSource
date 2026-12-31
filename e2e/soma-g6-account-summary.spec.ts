import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import {
  SOMA_ACCOUNT_SERVICE_EXPIRES_AT,
  SOMA_ACCOUNT_SERVICE_TOKEN,
  startSomaAccountService
} from './fixtures/soma-account-service'

const captureEvidence = process.env.SOMA_CAPTURE_G6 === '1'
const evidenceDir = resolve(
  process.cwd(),
  process.env.SOMA_CAPTURE_G6_DIR ?? '.artifacts/ui-accept-g6'
)

test.skip(!captureEvidence, 'Set SOMA_CAPTURE_G6=1 to refresh the G6 account summary evidence.')

test.use({ windowMode: 'normal' })

const applyTheme = async (page: Page, theme: 'light' | 'dark'): Promise<void> => {
  await page.evaluate((nextTheme) => {
    localStorage.setItem('open-science-theme', nextTheme)
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'open-science-theme', storageArea: localStorage })
    )
  }, theme)
  if (theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  else await expect(page.locator('html')).not.toHaveClass(/dark/)
}

const openAccountCenter = async (page: Page): Promise<void> => {
  const accountButton = page.locator('[data-soma-account-button="true"]')
  await expect(accountButton).toBeVisible({ timeout: 60_000 })
  await accountButton.click()
  const popover = page.getByTestId('soma-account-popover')
  await expect(popover).toBeVisible()
  await popover.getByRole('button', { name: /账户中心|Account center/u }).click()
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 30_000 })
}

test('captures the signed-in account summary against the Codar interaction baseline', async ({
  app
}) => {
  test.setTimeout(360_000)
  await mkdir(evidenceDir, { recursive: true })

  const operations = await startSomaAccountService({ balance: 1755 })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin
  const results: Array<Record<string, unknown>> = []

  try {
    let page = await app.restartWithBrandFixture('onboarding')
    await app.completeOnboarding()
    await app.writeSomaCommerceSession({
      token: SOMA_ACCOUNT_SERVICE_TOKEN,
      expiresAt: SOMA_ACCOUNT_SERVICE_EXPIRES_AT
    })
    // Writing the session emits a login event; wait for the renderer to consume it before asking
    // Electron to close. Closing mid-flight turns an expected IPC cancellation into a renderer error.
    await expect(page.locator('[data-soma-account-button="true"]')).toHaveAttribute(
      'aria-label',
      /8000/u,
      { timeout: 60_000 }
    )
    page = await app.restart()
    page = await app.completeOnboarding()
    await page.evaluate(
      (preference) => window.api.locale.setPreference({ preference }),
      'zh-Hans' as const
    )
    await page.waitForTimeout(500)

    await applyTheme(page, 'light')
    await app.setMainWindowZoomFactor(1)
    await app.setMainWindowSize(1280, 900)
    await openAccountCenter(page)
    const dialog = page.getByRole('dialog')
    const summary = dialog.getByTestId('soma-account-summary')
    await expect(summary).toBeVisible()
    await expect(summary).toContainText('1,755')
    await expect(summary).toContainText('用量分析')
    await expect(summary.getByTestId('soma-account-summary-topup')).toBeDisabled()

    const metrics = await summary.evaluate((node) => {
      const box = node.getBoundingClientRect()
      const card = node.querySelector<HTMLElement>('[data-testid="soma-account-summary-card"]')
      const cardBox = card?.getBoundingClientRect()
      const balance = node.querySelector<HTMLElement>(
        '[data-testid="soma-account-summary-balance"]'
      )
      const style = balance ? getComputedStyle(balance) : undefined
      return {
        summaryWidth: Math.round(box.width),
        summaryHeight: Math.round(box.height),
        cardWidth: cardBox ? Math.round(cardBox.width) : null,
        balanceFontSize: style?.fontSize ?? null,
        balanceFontWeight: style?.fontWeight ?? null,
        documentOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        dialogOverflow: node.scrollWidth - node.clientWidth
      }
    })
    results.push({ screen: 'account-summary', ...metrics })
    await page.screenshot({
      path: join(evidenceDir, '01-account-summary-1280-light.png'),
      animations: 'disabled'
    })

    await dialog.getByTestId('soma-account-summary-usage').click()
    await expect(dialog.getByText('模型使用记录')).toBeVisible()
    await page.screenshot({
      path: join(evidenceDir, '02-account-usage-1280-light.png'),
      animations: 'disabled'
    })

    await applyTheme(page, 'dark')
    await page.waitForTimeout(350)
    await page.screenshot({
      path: join(evidenceDir, '03-account-usage-1280-dark.png'),
      animations: 'disabled'
    })
    results.push({ screen: 'account-usage', theme: 'dark', ...metrics })

    await app.setMainWindowSize(1024, 768)
    await page.waitForTimeout(350)
    const compact = await dialog.evaluate((node) => {
      const box = node.getBoundingClientRect()
      return {
        width: Math.round(box.width),
        height: Math.round(box.height),
        documentOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth
      }
    })
    await page.screenshot({
      path: join(evidenceDir, '04-account-usage-1024-dark.png'),
      animations: 'disabled'
    })
    results.push({ screen: 'account-usage', theme: 'dark', viewportWidth: 1024, ...compact })

    await writeFile(join(evidenceDir, 'g6-result.json'), JSON.stringify({ ok: true, results }, null, 2))
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    await operations.server.close()
  }
})
