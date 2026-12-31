import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { openSettingsPage } from './fixtures/settings-preferences'
import { startSomaAccountService } from './fixtures/soma-account-service'

test('opens first run anonymously and exposes only the managed customer surface after sign-in', async ({
  app
}, testInfo) => {
  test.setTimeout(300_000)
  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')

    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await expect(navigation).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('soma-login-dialog')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Prepare environment' })).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: 'Where should Soma store your data?' })
    ).toHaveCount(0)
    await expect(page.getByText(/API key|Base URL/i)).toHaveCount(0)
    const signIn = page.getByRole('button', { name: 'Sign in', exact: true })
    await expect(signIn).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('first-run-anonymous-workspace.png') })

    // Sign-in is requested by account features, not forced by application launch.
    await signIn.click()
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
    // Signing in from the account entry opens My Soma after authentication. The managed-model
    // surface stays underneath; close the account dialog before inspecting Settings.
    const accountDialog = page.getByRole('dialog', { name: 'My Soma', exact: true })
    await expect(accountDialog).toBeVisible({ timeout: 60_000 })
    await accountDialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(accountDialog).toBeHidden()
    await page.screenshot({ path: testInfo.outputPath('first-run-signed-in-workspace.png') })
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const settings = await window.api.settings.getSettings()
            return {
              agentFrameworkId: settings.agentFrameworkId,
              providers: settings.providers.map((provider) => provider.type),
              activeProviderId: settings.activeProviderId
            }
          }),
        { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toMatchObject({
        providers: expect.arrayContaining(['soma-managed']),
        activeProviderId: expect.any(String)
      })

    const modelSettings = await openSettingsPage(page, 'Model')
    await expect(modelSettings.getByRole('button', { name: /Add provider/i })).toHaveCount(0)
    await expect(modelSettings.getByText(/API key/i)).toHaveCount(0)
    await page.keyboard.press('Escape')

    const agentSettings = await openSettingsPage(page, 'Research engine')
    await expect(agentSettings.getByRole('heading', { name: 'Research engine' })).toBeVisible()
    await agentSettings.getByText('Change research engine', { exact: true }).click()
    for (const name of ['Claude Agent', 'OpenCode', 'Codex', 'CodeBuddy']) {
      await expect(
        agentSettings.getByText(name, { exact: true }).filter({ visible: true }).first()
      ).toBeVisible()
    }
    await expect(agentSettings.getByRole('button', { name: /Uninstall/i })).toHaveCount(0)
    await expect(agentSettings.getByRole('button', { name: /^Re-detect$/i })).toHaveCount(0)
    const agentText = await agentSettings.innerText()
    expect(agentText).not.toMatch(
      /npm(?: install)?|@anthropic-ai|github\.com|C:\\Users\\|install log/i
    )
    await agentSettings.screenshot({ path: testInfo.outputPath('managed-agent-settings.png') })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
