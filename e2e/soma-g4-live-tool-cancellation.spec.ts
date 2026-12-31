import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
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
const liveEngine = process.env.SOMA_G4_LIVE_ENGINE ?? 'opencode'
const liveEngines = ['claude-code', 'opencode', 'codex', 'codebuddy'] as const
type LiveEngine = (typeof liveEngines)[number]
const evidenceDir = resolve(process.cwd(), 'docs/evidence/2026-10-29/g4-live-engine')
const PROBE_ID = 'soma-g4-mcp-probe'
const SLOW_RESULT_MARKER = 'SOMA_G4_LIVE_MCP_SLOW_COMPLETE'
const PROBE_SERVER = resolve(process.cwd(), 'e2e/fixtures/mcp-probe-server.cjs')

const isLiveEngine = (value: string): value is LiveEngine =>
  liveEngines.includes(value as LiveEngine)

const loginAndSelectEngine = async (page: Page, engine: LiveEngine): Promise<void> => {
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

const createSomaProject = async (page: Page, name: string): Promise<string> => {
  const before = await page.evaluate(async () =>
    (await window.api.projects.list()).map((project) => project.id)
  )
  await createProjectViaUi(page, name)
  await expect(
    page.getByRole('heading', { name: `New research ${name}`, exact: true })
  ).toBeVisible()
  let projectId: string | undefined
  await expect
    .poll(async () => {
      projectId = await page.evaluate(
        async (existing) =>
          (await window.api.projects.list()).find((project) => !existing.includes(project.id))?.id,
        before
      )
      return projectId
    })
    .toEqual(expect.any(String))
  return projectId!
}

const findSessionForRequest = async (
  page: Page,
  requestToken: string
): Promise<PersistedChatSession | undefined> =>
  page.evaluate(async (token) => {
    return (await window.api.sessions.loadAll()).sessions.find((candidate) =>
      candidate.messages.some(
        (message) => message.role === 'user' && message.content.includes(token)
      )
    )
  }, requestToken)

const outcomeFor = (
  session: PersistedChatSession,
  requestToken: string
): PersistedChatSession['messages'][number]['turnOutcome'] =>
  session.messages.find(
    (message) => message.role === 'user' && message.content.includes(requestToken)
  )?.turnOutcome

type ProbeRecord = {
  source: string
  value: {
    phase: string
    value: string
    delayMs?: number
    effectiveDelayMs?: number
    elapsedMs?: number
    marker?: string
    reason?: string
  }
}

const readProbeRecords = async (invocationLog: string): Promise<ProbeRecord[]> => {
  if (!existsSync(invocationLog)) return []
  return (await readFile(invocationLog, 'utf8'))
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as ProbeRecord)
}

test('cancels a live model while an MCP tool is running and resumes it after restart', async ({
  app
}, testInfo) => {
  test.skip(
    !liveSettings || !liveModel,
    'Requires OPEN_SCIENCE_E2E_LIVE_SETTINGS and OPEN_SCIENCE_E2E_LIVE_MODEL.'
  )
  if (!liveSettings || !liveModel) throw new Error('Live provider configuration is missing.')
  test.skip(!isLiveEngine(liveEngine), `Unsupported live engine: ${liveEngine}`)
  if (!isLiveEngine(liveEngine)) throw new Error(`Unsupported live engine: ${liveEngine}`)
  test.setTimeout(600_000)

  await mkdir(evidenceDir, { recursive: true })
  const invocationLog = join(evidenceDir, `${liveEngine}-tool-cancellation-invocations.jsonl`)
  const pidPath = `${invocationLog}.pid`
  const resultPath = join(evidenceDir, `${liveEngine}-tool-cancellation-result.json`)
  await rm(invocationLog, { force: true })
  await rm(pidPath, { force: true })
  await rm(resultPath, { force: true })

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin
  const uniqueValue = `SOMA_G4_SLOW_TOOL_${Date.now()}`
  const requestToken = `${uniqueValue}_REQUEST`
  const projectName = `G4 ${liveEngine} tool cancellation`
  const slowDelayMs = 180_000
  const prompt =
    `Request ${requestToken}. Load the installed connector skill mcp-${PROBE_ID}, then in the ` +
    `open-science-notebook REPL call ` +
    `await host.mcp("${PROBE_ID}", "slow_probe", {"value":"${uniqueValue}","delayMs":${slowDelayMs}}). ` +
    `Wait for the returned result. Only after the tool returns, output exactly ${SLOW_RESULT_MARKER}. ` +
    'Never output that marker while the tool is pending. If this turn was resumed after interruption, ' +
    'call slow_probe once with the same arguments and then output the marker.'

  let connectorConfigured = false
  try {
    let page = await app.configureLiveAgent(liveSettings, liveModel, credentialProfile)
    await loginAndSelectEngine(page, liveEngine)
    await page.evaluate(async () => {
      await window.api.settings.setDefaultPermissionProfile({ profile: 'full' })
    })
    const configuration = await page.evaluate(
      async ({ id, command, server, invocationLog }) => {
        await window.api.settings.addCustomServer({
          id,
          name: id,
          displayName: 'Soma G4 MCP Probe',
          description: 'SOMA_G4_LIVE_AGENT_CONNECTOR_PROBE_20261029',
          transport: 'stdio',
          command,
          args: [server, invocationLog]
        })
        await window.api.settings.retryCustomServer({ id })
        await window.api.settings.setConnectorEnabled({ id, enabled: true })
        return window.api.settings.setConnectorAutoAllow({ id, autoAllow: true })
      },
      { id: PROBE_ID, command: process.execPath, server: PROBE_SERVER, invocationLog }
    )
    connectorConfigured = true
    expect(configuration.customServers.find((server) => server.id === PROBE_ID)).toMatchObject({
      id: PROBE_ID,
      enabled: true
    })

    const projectId = await createSomaProject(page, projectName)
    await page.getByRole('textbox', { name: 'Ask anything' }).fill(prompt)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()

    await expect
      .poll(
        async () =>
          (await readProbeRecords(invocationLog)).some(
            (record) => record.value.phase === 'started' && record.value.value === uniqueValue
          ),
        { timeout: 360_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toBe(true)

    const toolStartedAt = Date.now()
    await page.getByRole('button', { name: 'Cancel run', exact: true }).click()
    const cancelClickedAt = Date.now()
    await expect(page.getByRole('button', { name: 'Cancel run', exact: true })).toHaveCount(0, {
      timeout: 60_000
    })
    const cancelUiSettledAt = Date.now()
    await expect
      .poll(
        async () => {
          const session = await findSessionForRequest(page, requestToken)
          return session ? (outcomeFor(session, requestToken)?.kind ?? session.status) : 'missing'
        },
        { timeout: 120_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toBe('cancelled')
    const cancelSettledAt = Date.now()

    await expect
      .poll(
        async () =>
          (await readProbeRecords(invocationLog)).some(
            (record) => record.value.phase === 'aborted' && record.value.value === uniqueValue
          ),
        { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toBe(true)
    const toolAbortedObservedAt = Date.now()
    expect(toolAbortedObservedAt - cancelClickedAt).toBeLessThan(15_000)
    const cancelled = await findSessionForRequest(page, requestToken)
    if (!cancelled) throw new Error('The cancelled Session disappeared.')
    expect(
      cancelled.messages.some(
        (message) => message.role === 'agent' && message.content.includes(SLOW_RESULT_MARKER)
      )
    ).toBe(false)
    await expect(page.getByRole('button', { name: 'Resume session', exact: true })).toBeVisible()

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
      .locator(`[data-session-id="${cancelled.id}"] [data-slot="session-open-button"]`)
      .click()
    const resume = page.getByRole('button', { name: 'Resume session', exact: true })
    await expect(resume).toBeVisible()
    await resume.click()

    await expect
      .poll(
        async () => {
          const session = await findSessionForRequest(page, requestToken)
          if (!session) return 'missing'
          const outcome = outcomeFor(session, requestToken)?.kind ?? session.status
          const completedWithMarker = session.messages.some(
            (message) => message.role === 'agent' && message.content.includes(SLOW_RESULT_MARKER)
          )
          return outcome === 'completed' && completedWithMarker ? 'completed' : outcome
        },
        { timeout: 240_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toBe('completed')
    const resumed = await findSessionForRequest(page, requestToken)
    if (!resumed) throw new Error('The resumed Session disappeared.')
    expect(resumed.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    expect(resumed.agentFrameworkId).toBe(liveEngine)
    const records = await readProbeRecords(invocationLog)
    const completed = records.filter(
      (record) => record.value.phase === 'completed' && record.value.value === uniqueValue
    )
    expect(completed).toHaveLength(1)

    await writeFile(
      resultPath,
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: true,
          engine: liveEngine,
          model: liveModel,
          provider: liveProvider,
          isolatedConfigRoot: app.getStorageRoot(),
          accountFixture: operations.origin,
          projectId,
          sessionId: resumed.id,
          requestToken,
          uniqueValue,
          configuredDelayMs: slowDelayMs,
          timing: {
            toolStartedAt,
            cancelClickedAt,
            cancelUiSettledAt,
            cancelSettledAt,
            toolAbortedObservedAt,
            clickToUiSettledMs: cancelUiSettledAt - cancelClickedAt,
            clickToOutcomeSettledMs: cancelSettledAt - cancelClickedAt,
            clickToToolAbortObservedMs: toolAbortedObservedAt - cancelClickedAt
          },
          cancelledOutcome: outcomeFor(cancelled, requestToken),
          resumedOutcome: outcomeFor(resumed, requestToken),
          probeRecords: records,
          path: 'real model -> notebook repl_execute -> host.mcp -> slow MCP tool -> cancel -> app restart -> resume',
          boundary:
            'The prompt names the connector and method. This verifies cancellation while the MCP call is in flight and recovery after restart, not autonomous tool discovery.'
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    await testInfo.attach('live-tool-cancellation-result', {
      body: JSON.stringify({ cancelled, resumed, records }, null, 2),
      contentType: 'application/json'
    })
  } catch (error) {
    let failure: unknown
    try {
      const page = app.page
      failure = {
        acp: await page.evaluate(() => window.api.acp.getState()),
        sessions: await page.evaluate(async () =>
          (await window.api.sessions.loadAll()).sessions.map((session) => ({
            id: session.id,
            projectId: session.projectId,
            status: session.status,
            agentFrameworkId: session.agentFrameworkId,
            messages: session.messages.map(({ role, content, turnOutcome }) => ({
              role,
              content,
              turnOutcome
            }))
          }))
        ),
        bodyText: await page.evaluate(() => document.body.innerText.slice(-8_000)),
        probeRecords: await readProbeRecords(invocationLog).catch(() => [])
      }
    } catch (diagnosticError) {
      failure = {
        diagnosticError:
          diagnosticError instanceof Error ? diagnosticError.message : String(diagnosticError)
      }
    }
    await writeFile(
      resultPath.replace('-result.json', '-failure.json'),
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: false,
          engine: liveEngine,
          model: liveModel,
          provider: liveProvider,
          error: error instanceof Error ? error.message : String(error),
          requestToken,
          uniqueValue,
          failure
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    throw error
  } finally {
    if (connectorConfigured) {
      await app.page
        ?.evaluate(async (id) => {
          try {
            await window.api.settings.removeCustomServer({ id })
          } catch {
            // The fixture discards the isolated profile after the test process exits.
          }
        }, PROBE_ID)
        .catch(() => undefined)
    }
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
