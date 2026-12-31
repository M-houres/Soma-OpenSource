import { expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

test('keeps a first message unadmitted and shows native-send recovery after 90 seconds', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  await writeFile(
    join(app.getStorageRoot(), '.e2e-hold-session-new'),
    '300000',
    'utf8'
  )

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()

  const question = 'Hold native Session creation so the first research message stays unadmitted.'
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await editor.fill(question)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const conversation = page.getByRole('region', { name: 'Conversation' })
  await expect(conversation.getByText(question, { exact: true })).toBeVisible()
  await expect(page.getByTestId('native-send-wait-guidance')).toBeHidden()
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  const guidance = page.getByTestId('native-send-wait-guidance')
  await expect(guidance).toBeVisible({ timeout: 100_000 })
  await expect(guidance.getByRole('status')).toContainText('Message not sent yet')
  await expect(conversation.getByText(question, { exact: true })).toBeVisible()
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  await page.screenshot({
    path: testInfo.outputPath('soma-native-send-guidance.png'),
    fullPage: true
  })
})
