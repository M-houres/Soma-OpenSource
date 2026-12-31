import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { openSettingsPage } from './fixtures/settings-preferences'
import { startSomaAccountService } from './fixtures/soma-account-service'

test('keeps the customer settings on the single Soma agent surface', async ({ app }, testInfo) => {
  test.setTimeout(420_000)
  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    const loginDialog = page.getByTestId('soma-login-dialog')
    await expect(loginDialog).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('soma-login-terms').check()
    await page.getByTestId('soma-login-phone').fill('13800138000')
    await page.getByTestId('soma-login-send-code').click()
    await expect(loginDialog.getByRole('status')).toContainText('expires in 300 seconds')
    await page.getByTestId('soma-login-code').fill('123456')
    await page.getByTestId('soma-login-submit').click()
    await expect(page.locator('[data-soma-account-button="true"]')).toHaveAttribute(
      'aria-label',
      /8000/u,
      { timeout: 60_000 }
    )
    const accountDialog = page.getByRole('dialog', { name: 'My Soma', exact: true })
    await expect(accountDialog).toBeVisible({ timeout: 60_000 })
    await accountDialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(accountDialog).toBeHidden()

    const snapshot = await page.evaluate(() => window.api.settings.getSettings())
    expect(snapshot.agentFrameworkId).toBe('soma-agent')
    expect(snapshot.agentFrameworks.map((framework) => framework.id)).toEqual(
      expect.arrayContaining(['soma-agent', 'claude-code'])
    )

    const settings = await openSettingsPage(page, 'Research environment')

    // Customer builds present one Soma agent. Engine switching stays an internal/recovery
    // capability, so neither the old engine panel nor its individual runtime controls may leak.
    await expect(
      settings.getByRole('heading', { name: 'Research environment', exact: true })
    ).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Soma Agent', exact: true })).toHaveCount(0)
    await expect(
      settings.getByRole('button', { name: 'Research engine', exact: true })
    ).toHaveCount(0)
    await expect(settings.getByText('Change research engine', { exact: true })).toHaveCount(0)
    await expect(settings.getByText('Needs repair', { exact: true })).toHaveCount(0)
    await expect(settings.getByRole('button', { name: /Uninstall/i })).toHaveCount(0)
    await expect(settings.getByRole('button', { name: /^Re-detect$/i })).toHaveCount(0)

    await page.screenshot({
      path: testInfo.outputPath('customer-single-agent-settings.png'),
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
