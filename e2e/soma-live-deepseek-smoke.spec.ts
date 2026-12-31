import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { configureManagedDeepSeek, deepseekApiKey, deepseekLiveModel } from './fixtures/live-deepseek'
import { createProjectViaUi } from './fixtures/project'

test('Soma installs its managed runtime and completes one live DeepSeek turn', async ({ app }) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  test.setTimeout(900_000)

  const page = await configureManagedDeepSeek(app, deepseekApiKey, deepseekLiveModel)
  await createProjectViaUi(page, 'Soma live DeepSeek provider')
  await page.getByRole('textbox', { name: 'Ask anything' }).fill(
    'Reply with exactly SOMA_LIVE_OK and nothing else.'
  )
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(page.getByText('SOMA_LIVE_OK', { exact: true })).toBeVisible({
    timeout: 600_000
  })

  const session = await page.evaluate(async () => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.messages.some((message) =>
        message.content.includes('SOMA_LIVE_OK and nothing else')
      )
    )
  })
  expect(session?.agentFrameworkId).toBe('opencode')
  expect(session?.permissionProfile).toBe('auto')
  expect(
    session?.agentModel === deepseekLiveModel ||
      session?.agentModel?.endsWith(`/${deepseekLiveModel}`)
  ).toBe(
    true
  )
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const agentMessages = session?.messages.filter((message) => message.role === 'agent') ?? []
  expect(agentMessages).toHaveLength(1)
  expect(agentMessages[0]?.content.trim()).toBe('SOMA_LIVE_OK')
})
