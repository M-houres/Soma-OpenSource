import { expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { startSomaAccountService } from './fixtures/soma-account-service'

const evidenceDir = resolve(
  process.cwd(),
  'docs/evidence/2026-10-26/e2e-resource-visual-refinement'
)
const captureEvidence = process.env.SOMA_CAPTURE_EVIDENCE === '1'

test.skip(
  !captureEvidence,
  'Set SOMA_CAPTURE_EVIDENCE=1 to refresh the resource visual refinement evidence.'
)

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

const openNavigation = async (page: Page, name: RegExp): Promise<void> => {
  const direct = page.getByRole('button', { name })
  if (await direct.isVisible().catch(() => false)) {
    await direct.click()
    return
  }
  await page.getByRole('button', { name: /打开导航|Open navigation/ }).click()
  await page.getByRole('button', { name }).click()
}

const capturePage = async (page: Page, fileName: string, fullPage = false): Promise<void> => {
  await page.waitForTimeout(350)
  await page.screenshot({
    path: join(evidenceDir, fileName),
    fullPage,
    animations: 'disabled'
  })
}

test('captures the unified resource, database and case product surfaces', async ({ app }) => {
  test.setTimeout(360_000)
  await mkdir(evidenceDir, { recursive: true })

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    let page = await app.restartWithBrandFixture('onboarding')
    await page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
    await expect(page.getByTestId('soma-login-phone')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('soma-login-phone').fill('13800138000')
    await page.getByTestId('soma-login-send-code').click()
    await expect(page.getByRole('status')).toContainText('300 秒')
    await page.getByTestId('soma-login-code').fill('123456')
    await page.getByTestId('soma-login-submit').click()
    await expect(page.getByRole('heading', { name: '准备环境' })).toBeVisible({
      timeout: 60_000
    })
    const continueButton = page.getByRole('button', { name: '继续', exact: true })
    await expect(continueButton).toBeEnabled({ timeout: 120_000 })
    page = await app.completeOnboarding()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
    await applyTheme(page, 'light')
    await page.waitForTimeout(750)
    await app.setMainWindowZoomFactor(1)
    await app.setMainWindowSize(1440, 900)

    await openNavigation(page, /科研技能库/)
    await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
    await expect(page.locator('[data-soma-resource-card="true"]').first()).toBeVisible()
    await capturePage(page, '01-skills-1440-light.png')

    await page
      .locator('[data-soma-resource-card="true"] button[aria-haspopup="dialog"]')
      .first()
      .click()
    await expect(page.getByTestId('resource-detail-sheet')).toBeVisible()
    await capturePage(page, '02-skill-detail-1440-light.png')
    await page.keyboard.press('Escape')

    await openNavigation(page, /科研数据库/)
    await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
    await capturePage(page, '03-connectors-1440-light.png')

    await page.getByTestId('database-view-sources').click()
    await expect(page.getByTestId('database-source-SOMA-DB-0001')).toBeVisible()
    await capturePage(page, '04-source-directory-1440-light.png')

    await page.getByTestId('database-source-SOMA-DB-0001').click()
    await expect(page.getByTestId('resource-detail-sheet')).toContainText('NHANES')
    await capturePage(page, '05-source-detail-1440-light.png')
    await page.keyboard.press('Escape')

    await openNavigation(page, /科研案例商店/)
    await expect(page.getByRole('heading', { name: '科研案例商店', exact: true })).toBeVisible()
    const allCasesTab = page.getByRole('tab', { name: /全部案例|All cases/ })
    if (await allCasesTab.isVisible().catch(() => false)) await allCasesTab.click()
    const caseCard = page.locator('[data-case-key="pubmed-evidence-map-001@1.0.0"]')
    if ((await caseCard.count()) === 0) {
      // Cases are downloaded from operations and are never bundled with the desktop installer. An
      // empty fixture account therefore must show the verified empty state, not a synthetic case.
      await expect(page.getByRole('heading', { name: '首批案例正在验证' })).toBeVisible()
      await capturePage(page, '06-case-store-empty-1440-light.png')
    } else {
      await expect(caseCard).toBeVisible({ timeout: 30_000 })
      await capturePage(page, '06-case-store-1440-light.png')
      await caseCard.locator('[data-case-detail]').click()
      await expect(page.getByTestId('case-detail-page')).toBeVisible()
      await capturePage(page, '07-case-detail-1440-light.png')
      await page.keyboard.press('Escape')
    }

    await app.setMainWindowZoomFactor(1.5)
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(965)
    await page.waitForTimeout(600)
    const workbench150 = await app.captureMainWindow()
    await writeFile(join(evidenceDir, '09-case-workbench-150-light.png'), workbench150)

    await app.setMainWindowZoomFactor(1)
    await applyTheme(page, 'dark')
    await openNavigation(page, /科研技能库/)
    await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
    await capturePage(page, '10-skills-1440-dark.png')
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
