import { expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { test } from './fixtures/electron-app'
import { submitPromptViaUi } from './fixtures/conversation'

test.use({ windowMode: 'normal' })

test('keeps a held new-research send out of the Session the user returns to', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })

  const baselineQuestion =
    'Keep this completed research question unchanged while another Session is pending.'
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
  await submitPromptViaUi(page, baselineQuestion)
  const conversation = page.getByRole('region', { name: 'Conversation' })
  await expect(
    conversation.getByText('Deterministic reply: Summarize the deterministic fixture.', {
      exact: true
    })
  ).toBeVisible({ timeout: 60_000 })

  const baseline = await page.evaluate(async (question) => {
    const session = (await window.api.sessions.loadAll()).sessions.find((candidate) =>
      candidate.messages.some((message) => message.role === 'user' && message.content === question)
    )
    if (!session) throw new Error('The baseline Session was not persisted.')
    return {
      id: session.id,
      projectId: session.projectId,
      messages: session.messages.map(({ id, role, content, status }) => ({
        id,
        role,
        content,
        status
      }))
    }
  }, baselineQuestion)
  expect(baseline.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  expect(await app.readFakeAgentPrompts()).toHaveLength(1)

  await writeFile(join(app.getStorageRoot(), '.e2e-hold-session-new'), '25000', 'utf8')
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
  const pendingQuestion = 'This pending research question must stay in its own new Session.'
  await submitPromptViaUi(page, pendingQuestion)
  await expect(conversation.getByText(pendingQuestion, { exact: true })).toBeVisible()
  expect(await app.readFakeAgentPrompts()).toHaveLength(1)

  const projects = page.getByRole('region', { name: 'Projects' })
  await projects.getByRole('button', { name: 'Expand My research', exact: true }).click()
  await projects
    .locator('[data-slot="session-open-button"]')
    .filter({ hasText: 'Keep this completed research question unchanged' })
    .click()

  await expect(conversation.getByText(baselineQuestion, { exact: true })).toBeVisible()
  await expect(conversation.getByText(pendingQuestion, { exact: true })).toHaveCount(0)
  await expect(
    conversation.getByText('Deterministic reply: Summarize the deterministic fixture.', {
      exact: true
    })
  ).toBeVisible()
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(editor).toHaveText('')

  const baselineWhilePending = await page.evaluate(async (sessionId) => {
    const session = (await window.api.sessions.loadAll()).sessions.find(
      (candidate) => candidate.id === sessionId
    )
    if (!session) throw new Error('The baseline Session disappeared while another send was held.')
    return {
      messages: session.messages.map(({ id, role, content, status }) => ({
        id,
        role,
        content,
        status
      }))
    }
  }, baseline.id)
  expect(baselineWhilePending.messages).toEqual(baseline.messages)
  expect(await app.readFakeAgentPrompts()).toHaveLength(1)

  await expect
    .poll(async () => (await app.readFakeAgentPrompts()).length, { timeout: 45_000 })
    .toBe(2)
  const prompts = await app.readFakeAgentPrompts()
  const pendingPrompt = prompts.find(({ prompt }) => prompt.includes(pendingQuestion))
  expect(pendingPrompt).toBeDefined()
  expect(pendingPrompt?.sessionId).not.toBe(baseline.id)

  const settled = await page.evaluate(
    async ({ baselineId, pendingQuestion }) => {
      const sessions = (await window.api.sessions.loadAll()).sessions
      const baselineSession = sessions.find((candidate) => candidate.id === baselineId)
      const pendingSession = sessions.find((candidate) =>
        candidate.messages.some(
          (message) => message.role === 'user' && message.content === pendingQuestion
        )
      )
      if (!baselineSession || !pendingSession) throw new Error('A Session is missing after release.')
      return {
        baselineUserMessages: baselineSession.messages.filter(
          (message) => message.role === 'user' && message.content === pendingQuestion
        ).length,
        pendingUserMessages: pendingSession.messages.filter(
          (message) => message.role === 'user' && message.content === pendingQuestion
        ).length,
        pendingAgentMessages: pendingSession.messages.filter(
          (message) => message.role === 'agent'
        ).length,
        sameProject: baselineSession.projectId === pendingSession.projectId
      }
    },
    { baselineId: baseline.id, pendingQuestion }
  )
  expect(settled).toEqual({
    baselineUserMessages: 0,
    pendingUserMessages: 1,
    pendingAgentMessages: 1,
    sameProject: true
  })
  await expect(conversation.getByText(baselineQuestion, { exact: true })).toBeVisible()
  await expect(conversation.getByText(pendingQuestion, { exact: true })).toHaveCount(0)
  expect(await page.evaluate(async () => window.api.storage.detectActive())).toEqual([])

  await page.screenshot({
    path: testInfo.outputPath('soma-session-send-isolation.png'),
    fullPage: true
  })
})
