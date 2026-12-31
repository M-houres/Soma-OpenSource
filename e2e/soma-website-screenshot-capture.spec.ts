import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { startSomaAccountService } from './fixtures/soma-account-service'

test.use({ windowMode: 'normal' })

const captureRoot = join(process.cwd(), '.artifacts', 'audit-r2', 'website-capture-1.6.1')

const setLightTheme = async (page: import('playwright').Page): Promise<void> => {
  await page.evaluate(() => {
    localStorage.setItem('open-science-theme', 'light')
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'open-science-theme', storageArea: localStorage })
    )
  })
  await expect(page.locator('html')).not.toHaveClass(/dark/)
}

test('captures current Chinese product surfaces for the public website', async ({ app }) => {
  test.setTimeout(420_000)
  await mkdir(captureRoot, { recursive: true })

  const operations = await startSomaAccountService({
    modelKey: 'soma-research',
    modelDisplayName: 'Soma Research'
  })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
    const page = await app.restartWithBrandFixture('onboarding')
    await app.setMainWindowSize(1440, 900)
    await app.setMainWindowZoomFactor(1)
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
    await setLightTheme(page)
    await page.waitForTimeout(700)
    await page.screenshot({
      path: join(captureRoot, 'new-research.png'),
      animations: 'disabled'
    })

    const navigation = page.getByRole('navigation', { name: 'Soma 导航' })
    await navigation.getByRole('button', { name: '科研专家库' }).click()
    await expect(page.getByRole('heading', { name: '科研专家库', exact: true })).toBeVisible()
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(captureRoot, 'specialists.png'), animations: 'disabled' })

    await navigation.getByRole('button', { name: '科研技能库' }).click()
    await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(captureRoot, 'skills.png'), animations: 'disabled' })

    await navigation.getByRole('button', { name: '科研数据库' }).click()
    await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
    await expect(page.getByTestId('database-source-SOMA-DB-0001')).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(captureRoot, 'databases.png'), animations: 'disabled' })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
