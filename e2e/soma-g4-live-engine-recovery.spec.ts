import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import type { PersistedChatSession } from '../src/shared/session-persistence'
import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { startSomaAccountService } from './fixtures/soma-account-service'

const liveSettings = process.env.OPEN_SCIENCE_E2E_LIVE_SETTINGS
const liveModel = process.env.OPEN_SCIENCE_E2E_LIVE_MODEL
const credentialProfile = process.env.OPEN_SCIENCE_E2E_CREDENTIAL_PROFILE
const liveProvider = process.env.OPEN_SCIENCE_E2E_PROVIDER_NAME ?? 'DeepSeek'
const liveEngines = ['claude-code', 'opencode', 'codex', 'codebuddy'] as const
type LiveEngine = (typeof liveEngines)[number]
const sourceEngine = (process.env.SOMA_G4_LIVE_RECOVERY_FROM ?? 'claude-code') as LiveEngine
const targetEngine = (process.env.SOMA_G4_LIVE_RECOVERY_TO ?? 'opencode') as LiveEngine
const evidenceDir = resolve(process.cwd(), 'docs/evidence/2026-10-29/g4-live-engine')

const isLiveEngine = (value: string): value is LiveEngine =>
  liveEngines.includes(value as LiveEngine)

const loginAndSelect = async (page: Page, engine: LiveEngine): Promise<void> => {
  const account = await page.evaluate(async () => {
    await window.api.somaCommerce.requestPhoneCode('13800138000')
    return window.api.somaCommerce.verifyPhoneCode({
      phone: '13800138000',
      code: '123456'
    })
  })
  expect(account.account.phone).toBe('13800138000')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect
    .poll(
      async () => (await page.evaluate(() => window.api.somaCommerce.getStatus())).authenticated,
      { timeout: 60_000 }
    )
    .toBe(true)
  await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible()
  await page.evaluate(async (frameworkId) => {
    await window.api.settings.setAgentFramework({ id: frameworkId })
  }, engine)
  await expect
    .poll(
      async () => (await page.evaluate(() => window.api.settings.getSettings())).agentFrameworkId,
      { timeout: 60_000 }
    )
    .toBe(engine)
  await expect
    .poll(
      async () =>
        page.evaluate(
          async ({ providerName, model }) => {
            const snapshot = await window.api.settings.getSettings()
            const provider = snapshot.providers.find((candidate) => candidate.name === providerName)
            if (!provider) return null
            await window.api.settings.setActiveProvider({ id: provider.id, model })
            const next = await window.api.settings.getSettings()
            return { providerId: next.activeProviderId, model: next.activeModel }
          },
          { providerName: liveProvider, model: liveModel! }
        ),
      { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
    )
    .toMatchObject({ model: liveModel })
}

const findSessionForRequest = async (
  page: Page,
  requestToken: string
): Promise<PersistedChatSession | undefined> => {
  return page.evaluate(async (token) => {
    return (await window.api.sessions.loadAll()).sessions.find((candidate) =>
      candidate.messages.some(
        (message) => message.role === 'user' && message.content.includes(token)
      )
    )
  }, requestToken)
}

const sessionForRequest = async (
  page: Page,
  requestToken: string
): Promise<PersistedChatSession> => {
  const session = await findSessionForRequest(page, requestToken)
  if (!session) throw new Error(`Session for request was not persisted: ${requestToken}`)
  return session
}

const outcomeFor = (
  session: PersistedChatSession,
  requestToken: string
): PersistedChatSession['messages'][number]['turnOutcome'] =>
  session.messages.find(
    (message) => message.role === 'user' && message.content.includes(requestToken)
  )?.turnOutcome

test('cancels a live engine turn, resumes it on another engine and survives restart', async ({
  app
}, testInfo) => {
  test.skip(
    !liveSettings || !liveModel,
    'Requires OPEN_SCIENCE_E2E_LIVE_SETTINGS and OPEN_SCIENCE_E2E_LIVE_MODEL.'
  )
  if (!liveSettings || !liveModel) throw new Error('Live provider configuration is missing.')
  test.skip(
    !isLiveEngine(sourceEngine) || !isLiveEngine(targetEngine) || sourceEngine === targetEngine,
    'SOMA_G4_LIVE_RECOVERY_FROM/TO must be two different supported engines.'
  )
  test.setTimeout(600_000)

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin
  const projectName = `G4 live recovery ${sourceEngine} to ${targetEngine}`
  const requestToken = `SOMA_G4_RECOVERY_REQUEST_${sourceEngine.toUpperCase().replaceAll('-', '_')}`
  const longPrompt =
    `Request ${requestToken}. Begin by outputting exactly RECOVERY_STREAM_STARTED on its own line. ` +
    'Then write 300 numbered lines, each containing only the line number and the word LINE. ' +
    'After the last line, output exactly SOMA_G4_RECOVERY_DONE on its own line. Do not omit lines.'
  const recoveryMarker = 'SOMA_G4_RECOVERY_DONE'
  const followupMarker = 'SOMA_G4_RECOVERY_AFTER_RESTART_OK'

  try {
    let page = await app.configureLiveAgent(liveSettings, liveModel, credentialProfile)
    await loginAndSelect(page, sourceEngine)
    const projectId = await createProjectViaUi(page, projectName)

    await page.getByRole('textbox', { name: 'Ask anything' }).fill(longPrompt)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    const cancel = page.getByRole('button', { name: 'Cancel run', exact: true })
    await expect(cancel).toBeVisible({ timeout: 30_000 })
    await expect(cancel).toBeEnabled()
    // Markers in the user prompt are not evidence that the model started. Observe the live ACP
    // stream and click Cancel in the renderer immediately after the first assistant chunk.
    const cancelledStream = await page.evaluate(
      async ({ timeoutMs }) => {
        const deadline = Date.now() + timeoutMs
        while (Date.now() < deadline) {
          const state = await window.api.acp.getState()
          const liveSessionIds =
            state.agentPromptInFlightSessionIds ?? state.promptInFlightSessionIds
          for (const sessionId of liveSessionIds) {
            const text = state.events
              .filter(
                (event) =>
                  event.kind === 'message' &&
                  event.role === 'assistant' &&
                  event.sessionId === sessionId
              )
              .map((event) => (event.kind === 'message' ? event.text : ''))
              .join('')
            if (!text) continue
            const button = Array.from(document.querySelectorAll('button')).find(
              (candidate) => candidate.getAttribute('aria-label') === 'Cancel run'
            )
            if (!button) continue
            button.click()
            return { sessionId, text: text.slice(0, 200) }
          }
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        return null
      },
      { timeoutMs: 180_000 }
    )
    if (!cancelledStream) throw new Error('No live assistant stream was observed before cancel.')
    await expect(cancel).toHaveCount(0, { timeout: 60_000 })
    await expect
      .poll(
        async () => {
          const session = await findSessionForRequest(page, requestToken)
          return session ? (outcomeFor(session, requestToken)?.kind ?? session.status) : 'missing'
        },
        { timeout: 120_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toBe('cancelled')
    const cancelled = await sessionForRequest(page, requestToken)
    expect(cancelled.id).toBe(cancelledStream.sessionId)
    expect(cancelled.agentFrameworkId).toBe(sourceEngine)
    expect(cancelled.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    const resume = page.getByRole('button', { name: 'Resume session', exact: true })
    await expect(resume).toBeVisible()
    await expect(resume).toBeEnabled()

    await page.evaluate(async (frameworkId) => {
      await window.api.settings.setAgentFramework({ id: frameworkId })
    }, targetEngine)
    await expect
      .poll(
        async () => (await page.evaluate(() => window.api.settings.getSettings())).agentFrameworkId,
        { timeout: 60_000 }
      )
      .toBe(targetEngine)
    await resume.click()

    await expect
      .poll(
        async () => {
          const session = await findSessionForRequest(page, requestToken)
          if (!session) return 'missing'
          const outcome = outcomeFor(session, requestToken)?.kind ?? session.status
          const completedWithMarker = session.messages.some(
            (message) => message.role === 'agent' && message.content.includes(recoveryMarker)
          )
          return outcome === 'completed' && completedWithMarker ? 'completed' : outcome
        },
        { timeout: 300_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toBe('completed')
    const resumed = await sessionForRequest(page, requestToken)
    expect(resumed.agentFrameworkId).toBe(targetEngine)
    expect(resumed.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    const resumedMarkerMessage = resumed.messages.find(
      (message) => message.role === 'agent' && message.content.includes(recoveryMarker)
    )
    if (!resumedMarkerMessage) throw new Error('The resumed agent message has no recovery marker.')
    await expect(page.locator(`[data-message-id="${resumedMarkerMessage.id}"]`)).toContainText(
      recoveryMarker
    )

    page = await app.restart()
    await page
      .getByRole('region', { name: 'Projects', exact: true })
      .getByRole('button', { name: projectName, exact: true })
      .first()
      .click()
    const expand = page
      .getByRole('navigation', { name: 'Soma navigation', exact: true })
      .getByRole('button', { name: `Expand ${projectName}`, exact: true })
    if ((await expand.count()) > 0) await expand.click()
    await page
      .locator(`[data-session-id="${resumed.id}"] [data-slot="session-open-button"]`)
      .click()
    await expect(page.locator(`[data-message-id="${resumedMarkerMessage.id}"]`)).toContainText(
      recoveryMarker
    )
    const restored = await page.evaluate(async (id) => {
      return (await window.api.sessions.loadAll()).sessions.find((session) => session.id === id)
    }, resumed.id)
    expect(restored?.status).toBe('idle')
    expect(restored?.agentFrameworkId).toBe(targetEngine)
    expect(
      restored?.messages.some(
        (message) => message.role === 'agent' && message.content.includes(recoveryMarker)
      )
    ).toBe(true)

    await page
      .getByRole('textbox', { name: 'Ask anything' })
      .fill(`Reply with exactly ${followupMarker} and nothing else.`)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText(followupMarker, { exact: true })).toBeVisible({ timeout: 180_000 })
    const followed = await page.evaluate(async (id) => {
      return (await window.api.sessions.loadAll()).sessions.find((session) => session.id === id)
    }, resumed.id)
    expect(followed?.agentFrameworkId).toBe(targetEngine)
    expect(followed?.messages.filter((message) => message.role === 'user')).toHaveLength(2)
    expect(
      followed?.messages.some(
        (message) => message.role === 'agent' && message.content.includes(followupMarker)
      )
    ).toBe(true)

    await mkdir(evidenceDir, { recursive: true })
    await writeFile(
      join(evidenceDir, `${sourceEngine}-to-${targetEngine}-recovery-result.json`),
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: true,
          model: liveModel,
          provider: liveProvider,
          accountFixture: operations.origin,
          isolatedConfigRoot: app.getStorageRoot(),
          projectId,
          sessionId: resumed.id,
          sourceEngine,
          targetEngine,
          requestToken,
          cancelledStream,
          cancelledOutcome: outcomeFor(cancelled, requestToken),
          resumedOutcome: outcomeFor(resumed, requestToken),
          runtimeSegments: resumed.conversationGraph?.runtimeSegments.map((segment) => ({
            frameworkId: segment.frameworkId,
            startedAt: segment.startedAt,
            endedAt: segment.endedAt
          })),
          messageCounts: {
            user: followed?.messages.filter((message) => message.role === 'user').length,
            agent: followed?.messages.filter((message) => message.role === 'agent').length
          },
          recoveryMarker,
          followupMarker,
          restarted: true
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    await testInfo.attach('live-recovery-result', {
      body: JSON.stringify({ cancelled, resumed, followed }, null, 2),
      contentType: 'application/json'
    })
  } catch (error) {
    let failure: unknown
    try {
      const page = app.page
      failure = {
        ...(await page.evaluate(async () => ({
          settings: await window.api.settings.getSettings(),
          acp: await window.api.acp.getState(),
          sessions: (await window.api.sessions.loadAll()).sessions.map((session) => ({
            id: session.id,
            status: session.status,
            agentFrameworkId: session.agentFrameworkId,
            messages: session.messages.map(({ role, content, turnOutcome }) => ({
              role,
              content,
              turnOutcome
            }))
          }))
        }))),
        bodyText: await page.evaluate(() => document.body.innerText.slice(-8_000))
      }
    } catch (diagnosticError) {
      failure = {
        diagnosticError:
          diagnosticError instanceof Error ? diagnosticError.message : String(diagnosticError)
      }
    }
    await mkdir(evidenceDir, { recursive: true })
    await writeFile(
      join(evidenceDir, `${sourceEngine}-to-${targetEngine}-recovery-failure.json`),
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: false,
          model: liveModel,
          provider: liveProvider,
          sourceEngine,
          targetEngine,
          error: error instanceof Error ? error.message : String(error),
          failure
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    throw error
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
