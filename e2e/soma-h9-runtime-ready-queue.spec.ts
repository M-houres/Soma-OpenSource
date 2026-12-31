import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { startSomaAccountService } from './fixtures/soma-account-service'

test.use({ windowMode: 'normal' })

test('queues a follow-up during research preparation and sends it automatically when ready', async ({
  app
}, testInfo) => {
  test.setTimeout(360_000)
  const operations = await startSomaAccountService({ balance: 50_000 })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.completeOnboarding()
    let page = await app.configureFakeAgent()
    await page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    page = await app.restart()
    await expect
      .poll(async () => page.evaluate(() => window.api.somaCommerce.getStatus()), {
        timeout: 60_000,
        intervals: [250, 500, 1_000, 2_000]
      })
      .toMatchObject({ configured: true, reachable: true })

    const accountButton = page.locator('[data-soma-account-button="true"]')
    await accountButton.click()
    const loginDialog = page.getByTestId('soma-login-dialog')
    await expect(loginDialog).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('soma-login-terms').check()
    await page.getByTestId('soma-login-phone').fill('13800138000')
    await page.getByTestId('soma-login-send-code').click()
    await expect(loginDialog.getByRole('status')).toContainText('expires in 300 seconds')
    await page.getByTestId('soma-login-code').fill('123456')
    await page.getByTestId('soma-login-submit').click()
    await expect(loginDialog).toHaveCount(0, { timeout: 30_000 })
    await expect(accountButton).toHaveAttribute('aria-label', /8000/u, { timeout: 30_000 })
    const autoOpenedAccount = page.getByRole('dialog', { name: 'My Soma' })
    if (await autoOpenedAccount.isVisible().catch(() => false)) {
      await autoOpenedAccount.getByRole('button', { name: 'Close', exact: true }).click()
    }

    const managedModel = await page.evaluate(async () => {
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
      return model.modelKey
    })
    await expect(page.getByTestId('composer-model-trigger')).toContainText(managedModel, {
      timeout: 30_000
    })

    await writeFile(join(app.getStorageRoot(), '.e2e-hold-session-new'), '25000', 'utf8')
    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await navigation.getByRole('button', { name: 'New research', exact: true }).click()
    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    const conversation = page.getByRole('region', { name: 'Conversation' })
    const firstPrompt =
      'Start a research task while the environment is preparing and preserve this first prompt.'
    const queuedPrompt =
      'Run this follow-up automatically as soon as the research environment is ready.'

    await editor.fill(firstPrompt)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(conversation.getByText(firstPrompt, { exact: true })).toBeVisible()
    await expect(editor).toBeEditable()

    const queueSubmit = page.getByTestId('composer-queue-submit')
    await expect(queueSubmit).toBeVisible({ timeout: 15_000 })
    await editor.fill(queuedPrompt)
    await queueSubmit.click()

    const queueTrigger = page.getByTestId('composer-queue-trigger')
    await expect(queueTrigger).toContainText('Queue (1) · Waiting for preparation')
    await queueTrigger.click()
    const queueItem = page.getByTestId('composer-queue-item')
    await expect(queueItem).toContainText(queuedPrompt)
    await expect(queueItem).toContainText(
      'Queued. It will start as soon as the research environment is ready.'
    )
    expect(await app.readFakeAgentPrompts()).toHaveLength(0)
    await page.screenshot({
      path: testInfo.outputPath('h9-waiting-for-research-environment.png'),
      fullPage: true
    })

    await expect
      .poll(async () => (await app.readFakeAgentPrompts()).length, { timeout: 60_000 })
      .toBe(2)
    const prompts = await app.readFakeAgentPrompts()
    expect(prompts.some(({ prompt }) => prompt.includes(firstPrompt))).toBe(true)
    expect(prompts.some(({ prompt }) => prompt.includes(queuedPrompt))).toBe(true)
    await expect(queueTrigger).toHaveCount(0)
    await expect(conversation.getByText(queuedPrompt, { exact: true })).toBeVisible()

    const persisted = await page.evaluate(
      async ({ firstPrompt: first, queuedPrompt: queued }) => {
        const sessions = (await window.api.sessions.loadAll()).sessions
        const session = sessions.find(
          (candidate) =>
            candidate.messages.some(
              (message) => message.role === 'user' && message.content === first
            ) &&
            candidate.messages.some(
              (message) => message.role === 'user' && message.content === queued
            )
        )
        if (!session) throw new Error('The prepared Session was not persisted.')
        return {
          userMessages: session.messages.filter((message) => message.role === 'user').length,
          agentMessages: session.messages.filter((message) => message.role === 'agent').length
        }
      },
      { firstPrompt, queuedPrompt }
    )
    expect(persisted.userMessages).toBe(2)
    expect(persisted.agentMessages).toBeGreaterThanOrEqual(2)
    await page.screenshot({
      path: testInfo.outputPath('h9-queued-follow-up-sent-after-ready.png'),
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
