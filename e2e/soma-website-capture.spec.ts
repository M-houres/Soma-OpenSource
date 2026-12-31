import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { startSomaAccountService } from './fixtures/soma-account-service'

test.use({ windowMode: 'normal' })

test('capture current product surfaces for the public website', async ({ app }, testInfo) => {
  test.setTimeout(300_000)
  const captureRoot = join(process.cwd(), '.artifacts', 'audit-r2', 'ui-current')
  await mkdir(captureRoot, { recursive: true })
  const capturePage = async (name: string): Promise<void> => {
    const page = app.page
    await page.screenshot({ path: join(captureRoot, name) })
  }
  const captureWindow = async (name: string): Promise<void> => {
    await writeFile(join(captureRoot, name), await app.captureMainWindow())
  }
  const operations = await startSomaAccountService({
    modelKey: 'soma-research',
    modelDisplayName: 'Soma Research'
  })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')
    await expect(page.getByTestId('soma-login-phone')).toBeVisible({ timeout: 60_000 })
    await capturePage('login-current.png')
    await page.getByTestId('soma-login-phone').fill('13800138000')
    await page.getByTestId('soma-login-send-code').click()
    await expect(page.getByRole('status')).toContainText('expires in 300 seconds')
    await page.getByTestId('soma-login-code').fill('123456')
    await page.getByTestId('soma-login-submit').click()

    await expect(page.getByRole('heading', { name: 'Prepare environment' })).toBeVisible({
      timeout: 60_000
    })
    const continueButton = page.getByRole('button', { name: 'Continue', exact: true })
    await expect(continueButton).toBeEnabled({ timeout: 120_000 })
    await capturePage('environment-current.png')
    await continueButton.click()
    await expect(
      page.getByRole('heading', { name: 'Where should Soma store your data?' })
    ).toBeVisible()
    await expect(continueButton).toBeEnabled()
    await continueButton.click()
    await expect(page.getByRole('heading', { name: 'Notebook runtime (optional)' })).toBeVisible()
    const finishButton = page.getByRole('button', { name: 'Finish', exact: true })
    await expect(finishButton).toBeEnabled({ timeout: 120_000 })
    await finishButton.click()

    await app.setMainWindowSize(1440, 900)
    await app.setMainWindowZoomFactor(1)
    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await expect(navigation).toBeVisible({ timeout: 60_000 })

    await navigation.getByRole('button', { name: 'New research', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Ask anything', exact: true })).toBeVisible()
    await capturePage('new-research-current.png')
    await app.setMainWindowZoomFactor(1.5)
    await page.waitForTimeout(500)
    await captureWindow('narrow-150-current.png')
    await app.setMainWindowZoomFactor(1)

    await navigation.getByRole('button', { name: 'Research skills', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()
    await capturePage('skills-current.png')

    await navigation.getByRole('button', { name: 'Research connectors', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Research connectors', exact: true })
    ).toBeVisible()
    await capturePage('connectors-current.png')
    await testInfo.attach('capture-root', { body: captureRoot, contentType: 'text/plain' })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
