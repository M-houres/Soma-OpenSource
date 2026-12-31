import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { configureManagedDeepSeek, deepseekApiKey, deepseekLiveModel } from './fixtures/live-deepseek'

test('Soma persists ask and full permission profiles on live DeepSeek turns', async ({ app }) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  test.setTimeout(900_000)

  let page = await configureManagedDeepSeek(app, deepseekApiKey, deepseekLiveModel)

  for (const profile of ['ask', 'full'] as const) {
    await page.evaluate(
      (permissionProfile) =>
        window.api.settings.setDefaultPermissionProfile({ profile: permissionProfile }),
      profile
    )
    page = await app.restart()
    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await expect(navigation).toBeVisible({ timeout: 60_000 })
    await navigation.getByRole('button', { name: 'New research', exact: true }).click()

    const marker = `SOMA_PERMISSION_${profile.toUpperCase()}_OK`
    await page
      .getByRole('textbox', { name: 'Ask anything', exact: true })
      .fill(`Reply with exactly ${marker} and nothing else.`)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText(marker, { exact: true })).toBeVisible({ timeout: 600_000 })

    const session = await page.evaluate(async (needle) => {
      const sessions = (await window.api.sessions.loadAll()).sessions
      return sessions.find((candidate) =>
        candidate.messages.some((message) => message.content.includes(needle))
      )
    }, `Reply with exactly ${marker}`)
    expect(session?.permissionProfile).toBe(profile)
    expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    expect(session?.messages.filter((message) => message.role === 'agent')).toHaveLength(1)
  }
})
