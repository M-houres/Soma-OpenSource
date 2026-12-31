import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { startSomaAccountService } from './fixtures/soma-account-service'

const signInFromDialog = async (page: Page): Promise<void> => {
  const dialog = page.getByTestId('soma-login-dialog')
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  await page.getByTestId('soma-login-terms').check()
  await page.getByTestId('soma-login-phone').fill('13800138000')
  await page.getByTestId('soma-login-send-code').click()
  await expect(dialog.getByRole('status')).toContainText('expires in 300 seconds')
  await page.getByTestId('soma-login-code').fill('123456')
  await page.getByTestId('soma-login-submit').click()
}

test('opens a new install anonymously and signs in only when research needs the managed model', async ({
  app
}, testInfo) => {
  test.setTimeout(420_000)
  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.configureFakeAgent()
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
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('first-run-anonymous-workspace.png') })

    // A signed-out install can use a locally configured provider without an account. Select the
    // account-backed Soma model explicitly so this journey exercises the protected-send gate.
    const { modelKey: managedModel, label: managedModelLabel } = await page.evaluate(async () => {
      const models = await window.api.somaCommerce.listManagedModels()
      const model = models[0]
      if (!model) throw new Error('The managed model catalog is empty.')
      const snapshot = await window.api.settings.upsertProvider({
        type: 'soma-managed',
        model: model.modelKey
      })
      const provider = snapshot.providers.find((candidate) => candidate.type === 'soma-managed')
      if (!provider) throw new Error('The managed provider was not persisted.')
      await window.api.settings.setActiveProvider({ id: provider.id, model: model.modelKey })
      return { modelKey: model.modelKey, label: model.displayName || model.modelKey }
    })
    const modelTrigger = page.getByTestId('composer-model-trigger')
    await expect(modelTrigger).toBeVisible({ timeout: 30_000 })
    await expect(modelTrigger).toContainText(managedModelLabel)

    await navigation.getByRole('button', { name: 'New research', exact: true }).click()
    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await expect(editor).toBeFocused()
    const question = 'Summarize how reproducible research links inputs, methods, and outputs.'
    await editor.fill(question)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()

    // The protected action, not application launch, owns the sign-in gate. Once authentication
    // completes the retained draft must continue without a second Send click.
    await signInFromDialog(page)
    const conversation = page.getByRole('region', { name: 'Conversation' })
    await expect(conversation.getByText(question, { exact: true })).toBeVisible({
      timeout: 60_000
    })
    await expect(
      conversation.getByText('Deterministic reply: Summarize the deterministic fixture.', {
        exact: true
      })
    ).toBeVisible({ timeout: 60_000 })
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const settings = await window.api.settings.getSettings()
            return {
              onboardingCompletedAt: settings.onboardingCompletedAt,
              providers: settings.providers.map((provider) => provider.type),
              activeModel: settings.activeModel
            }
          }),
        { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toMatchObject({
        onboardingCompletedAt: expect.any(Number),
        providers: expect.arrayContaining(['soma-managed']),
        activeModel: managedModel
      })
    await page.screenshot({
      path: testInfo.outputPath('first-run-login-resumed-research.png'),
      fullPage: true
    })

    const restarted = await app.restart()
    await expect(restarted.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible()
    await expect(restarted.getByTestId('soma-login-dialog')).toHaveCount(0)
    await expect(restarted.locator('[data-soma-account-button="true"]')).toHaveAttribute(
      'aria-label',
      /8000/u,
      { timeout: 60_000 }
    )
    expect((await restarted.evaluate(() => window.api.sessions.loadAll())).sessions).toHaveLength(1)
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})

test('keeps a signed-in first run recoverable across restart and sign-out leaves local work usable', async ({
  app
}, testInfo) => {
  test.setTimeout(360_000)
  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    // Keep the deterministic Agent executable while exercising the real account surface and the
    // absence of the retired first-run setup wizard.
    await app.configureFakeAgent()
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')

    await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
      timeout: 60_000
    })
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await signInFromDialog(page)
    const accountButton = page.locator('[data-soma-account-button="true"]')
    await expect(accountButton).toHaveAttribute('aria-label', /8000/u, { timeout: 60_000 })
    await expect(page.getByRole('heading', { name: 'Prepare environment' })).toHaveCount(0)
    await expect
      .poll(
        async () =>
          (await page.evaluate(() => window.api.settings.getSettings())).onboardingCompletedAt,
        { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toEqual(expect.any(Number))
    await page.screenshot({ path: testInfo.outputPath('first-run-signed-in-workspace.png') })

    const restarted = await app.restart()
    const restartedAccountButton = restarted.locator('[data-soma-account-button="true"]')
    await expect(restartedAccountButton).toHaveAttribute('aria-label', /8000/u, {
      timeout: 60_000
    })
    await expect(restarted.getByTestId('soma-login-dialog')).toHaveCount(0)

    await restartedAccountButton.click()
    const popover = restarted.getByTestId('soma-account-popover')
    await expect(popover).toBeVisible()
    await popover.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(restarted.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({
      timeout: 60_000
    })
    await expect(restarted.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible()
    await restarted.screenshot({
      path: testInfo.outputPath('first-run-signed-out-local-workspace.png')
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
