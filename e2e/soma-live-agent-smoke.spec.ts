import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'

const liveSettings = process.env.OPEN_SCIENCE_E2E_LIVE_SETTINGS
const liveModel = process.env.OPEN_SCIENCE_E2E_LIVE_MODEL
const credentialProfile = process.env.OPEN_SCIENCE_E2E_CREDENTIAL_PROFILE

test('Soma completes one prompt through the configured live OpenCode provider', async ({ app }) => {
  test.skip(
    !liveSettings || !liveModel,
    'Requires OPEN_SCIENCE_E2E_LIVE_SETTINGS and OPEN_SCIENCE_E2E_LIVE_MODEL.'
  )
  if (!liveSettings || !liveModel) throw new Error('Live provider configuration is missing.')
  test.setTimeout(240_000)

  await app.completeOnboarding()
  const page = await app.configureLiveAgent(liveSettings, liveModel, credentialProfile)
  await createProjectViaUi(page, 'Soma live provider smoke')

  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await editor.fill('Reply with exactly SOMA_LIVE_OK and nothing else.')
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(page.getByText('SOMA_LIVE_OK', { exact: true })).toBeVisible({ timeout: 180_000 })

  const session = await page.evaluate(async () => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.messages.some((message) =>
        message.content.includes('SOMA_LIVE_OK and nothing else')
      )
    )
  })
  expect(session?.agentFrameworkId).toBe('opencode')
  expect(session?.agentModel === liveModel || session?.agentModel?.endsWith(`/${liveModel}`)).toBe(
    true
  )
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const agentMessages = session?.messages.filter((message) => message.role === 'agent') ?? []
  expect(agentMessages).toHaveLength(1)
  expect(agentMessages[0]?.content.trim()).toBe('SOMA_LIVE_OK')
})
