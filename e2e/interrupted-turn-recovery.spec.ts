import { expect } from '@playwright/test'
import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { expectRestoredConversation, submitPromptViaUi } from './fixtures/conversation'

const PROMPT = 'Stream the long scroll journey.'
const COMPLETED = 'Segment 3 paragraph 7.'
const REASONING_HISTORY_PROMPT = 'Reject reasoning history replay.'
const REASONING_HISTORY_RECOVERY =
  "The model rejected this conversation's saved thinking history. Your conversation is preserved. Resume to continue with the corrected history."

test('continues a restored in-flight snapshot through the real Resume action', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  let page = await app.configureFakeAgent()
  await createProjectViaUi(page, 'Interrupted turn recovery')
  await submitPromptViaUi(page, PROMPT)

  // Capture an actual Main-owned in-flight Session, then restore that snapshot through the
  // isolated fixture. This avoids child-first process-tree shutdown recording an ACP error.
  await expect(page.getByText('Segment 1 paragraph 0.', { exact: false })).toBeVisible()
  const interrupted = await page.evaluate(async (prompt) => {
    const session = (await window.api.sessions.loadAll()).sessions.find((session) =>
      session.messages.some((message) => message.role === 'user' && message.content === prompt)
    )
    if (!session) throw new Error('The in-flight Session was not persisted.')
    return session
  }, PROMPT)
  expect(interrupted.status).toBe('running')
  expect(interrupted.messages.some((message) => message.content.includes(COMPLETED))).toBe(false)
  // Let the finite fake stream finish before the graceful fixture shutdown.
  await expect(page.getByText(COMPLETED, { exact: false })).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(async () => (await window.api.sessions.loadAll()).sessions[0]?.status)
    )
    .toBe('idle')
  page = await app.restartWithSessionFixture(interrupted)
  const restored = await page.evaluate(
    async () => (await window.api.sessions.loadAll()).sessions[0]
  )
  await testInfo.attach('restored-session', {
    body: JSON.stringify(restored),
    contentType: 'application/json'
  })
  expect(restored.resumeRecovery).toMatchObject({ kind: 'resume-required', cause: 'app-restart' })
  expect(restored.resumeRecovery?.promptMessageId).toBe(
    interrupted.messages.find((message) => message.role === 'user')?.id
  )
  expect(restored.messages.find((message) => message.role === 'user')?.turnOutcome).toMatchObject({
    kind: 'interrupted',
    cause: 'app-restart',
    recovery: 'resume'
  })
  await expectRestoredConversation(page, PROMPT)
  await expect(page.getByRole('button', { name: 'Resume session', exact: true })).toBeVisible()
  await expect(
    page
      .locator(`[data-session-id="${restored.id}"]`)
      .getByText('Session status: Error', { exact: true })
  ).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('turn-outcome-app-restart.png'),
    animations: 'disabled'
  })
  await page.getByRole('button', { name: 'Resume session', exact: true }).click()

  try {
    await expect(page.getByText(COMPLETED, { exact: false })).toBeVisible()
  } catch (error) {
    await testInfo.attach('failed-resume-session', {
      body: JSON.stringify(
        await page.evaluate(async () => (await window.api.sessions.loadAll()).sessions[0])
      ),
      contentType: 'application/json'
    })
    throw error
  }
  await expect(page.getByText(/unknown or superseded/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Resume session', exact: true })).toHaveCount(0)
  await expect
    .poll(() =>
      page.evaluate(
        async ({ prompt, completed }) => {
          const session = (await window.api.sessions.loadAll()).sessions.find((session) =>
            session.messages.some(
              (message) => message.role === 'user' && message.content === prompt
            )
          )
          return {
            userMessages: session?.messages.filter(
              (message) => message.role === 'user' && message.content === prompt
            ).length,
            completed: session?.messages.some(
              (message) => message.role === 'agent' && message.content.includes(completed)
            )
          }
        },
        { prompt: PROMPT, completed: COMPLETED }
      )
    )
    .toEqual({ userMessages: 1, completed: true })
  const completedOutcome = await page.evaluate(async (prompt) => {
    const session = (await window.api.sessions.loadAll()).sessions.find((candidate) =>
      candidate.messages.some((message) => message.role === 'user' && message.content === prompt)
    )
    return session?.messages.find(
      (message) => message.role === 'user' && message.content === prompt
    )?.turnOutcome
  }, PROMPT)
  expect(completedOutcome?.kind).toBe('completed')
  await page.screenshot({
    path: testInfo.outputPath('turn-outcome-resumed-completed.png'),
    animations: 'disabled'
  })
  expect(
    (await app.readFakeAgentPrompts()).filter(({ prompt }) => prompt.trimEnd().endsWith(PROMPT))
  ).toHaveLength(2)
})

test('offers Resume after a provider rejects replayed reasoning history', async ({ app }) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  await createProjectViaUi(page, 'Reasoning history recovery')
  await submitPromptViaUi(page, REASONING_HISTORY_PROMPT)

  await expect(page.getByText(REASONING_HISTORY_RECOVERY, { exact: true })).toBeVisible({
    timeout: 60_000
  })
  const resume = page.getByRole('button', { name: 'Resume session', exact: true })
  await expect(resume).toBeVisible()
  const rejected = await page.evaluate(async (prompt) => {
    return (await window.api.sessions.loadAll()).sessions.find((session) =>
      session.messages.some((message) => message.role === 'user' && message.content === prompt)
    )
  }, REASONING_HISTORY_PROMPT)
  expect(rejected?.resumeRecovery).toMatchObject({
    kind: 'resume-required',
    cause: 'connection-lost'
  })

  await resume.click()
  await expect(
    page.getByText('Reasoning history recovery completed.', { exact: true })
  ).toBeVisible({
    timeout: 60_000
  })
  await expect(resume).toHaveCount(0)
  await expect
    .poll(async () =>
      page.evaluate(async (prompt) => {
        const session = (await window.api.sessions.loadAll()).sessions.find((candidate) =>
          candidate.messages.some(
            (message) => message.role === 'user' && message.content === prompt
          )
        )
        return {
          status: session?.status,
          resumeRecovery: session?.resumeRecovery,
          userMessages: session?.messages.filter(
            (message) => message.role === 'user' && message.content === prompt
          ).length
        }
      }, REASONING_HISTORY_PROMPT)
    )
    .toEqual({ status: 'idle', resumeRecovery: undefined, userMessages: 1 })
})
