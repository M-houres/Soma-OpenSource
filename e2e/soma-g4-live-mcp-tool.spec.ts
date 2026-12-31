import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { startSomaAccountService } from './fixtures/soma-account-service'

const liveSettings = process.env.OPEN_SCIENCE_E2E_LIVE_SETTINGS
const liveModel = process.env.OPEN_SCIENCE_E2E_LIVE_MODEL
const credentialProfile = process.env.OPEN_SCIENCE_E2E_CREDENTIAL_PROFILE
const liveProvider = process.env.OPEN_SCIENCE_E2E_PROVIDER_NAME ?? 'DeepSeek'
const liveEngine = process.env.SOMA_G4_LIVE_ENGINE ?? 'opencode'
const liveEngines = ['claude-code', 'opencode', 'codex', 'codebuddy'] as const
const evidenceDir = resolve(process.cwd(), 'docs/evidence/2026-10-29/g4-live-engine')
const PROBE_ID = 'soma-g4-mcp-probe'
const RESULT_MARKER = 'SOMA_G4_LIVE_MCP_TOOL_OK'
const PROBE_SERVER = resolve(process.cwd(), 'e2e/fixtures/mcp-probe-server.cjs')

const isLiveEngine = (value: string): value is (typeof liveEngines)[number] =>
  liveEngines.includes(value as (typeof liveEngines)[number])

const loginAndSelectEngine = async (
  page: Page,
  engine: (typeof liveEngines)[number]
): Promise<void> => {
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
  let projectedId: string | undefined
  await expect
    .poll(async () => {
      projectedId = await page.evaluate(
        async (existing) =>
          (await window.api.projects.list()).find((project) => !existing.includes(project.id))?.id,
        before
      )
      return projectedId
    })
    .toEqual(expect.any(String))
  return projectedId!
}

test('runs a real model-driven connector call through host.mcp', async ({ app }) => {
  test.skip(
    !liveSettings || !liveModel,
    'Requires OPEN_SCIENCE_E2E_LIVE_SETTINGS and OPEN_SCIENCE_E2E_LIVE_MODEL.'
  )
  if (!liveSettings || !liveModel) throw new Error('Live provider configuration is missing.')
  test.skip(!isLiveEngine(liveEngine), `Unsupported live engine: ${liveEngine}`)
  test.setTimeout(480_000)

  await mkdir(evidenceDir, { recursive: true })
  const invocationLog = join(evidenceDir, `${liveEngine}-mcp-invocations.jsonl`)
  const probePidPath = `${invocationLog}.pid`
  const resultPath = join(evidenceDir, `${liveEngine}-mcp-tool-result.json`)
  await rm(invocationLog, { force: true })
  await rm(probePidPath, { force: true })
  await rm(resultPath, { force: true })

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  const previousProbeLog = process.env.OPEN_SCIENCE_E2E_G4_MCP_PROBE_LOG
  process.env.SOMA_OPS_URL = operations.origin
  process.env.OPEN_SCIENCE_E2E_G4_MCP_PROBE_LOG = invocationLog

  const uniqueValue = `SOMA_G4_LIVE_MCP_${Date.now()}`
  const prompt =
    `Use the installed connector skill mcp-${PROBE_ID}. In the open-science-notebook REPL, ` +
    `call await host.mcp("${PROBE_ID}", "echo_probe", {"value":"${uniqueValue}"}). ` +
    `After the connector call succeeds, reply exactly ${RESULT_MARKER}.`

  let page: Page | undefined
  let connectorConfigured = false
  try {
    page = await app.configureLiveAgent(liveSettings, liveModel, credentialProfile)
    await loginAndSelectEngine(page, liveEngine as (typeof liveEngines)[number])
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
        const retried = await window.api.settings.retryCustomServer({ id })
        const final = await window.api.settings.setConnectorEnabled({ id, enabled: true })
        const autoAllowed = await window.api.settings.setConnectorAutoAllow({
          id,
          autoAllow: true
        })
        return { retried, final, autoAllowed }
      },
      {
        id: PROBE_ID,
        command: process.execPath,
        server: PROBE_SERVER,
        invocationLog
      }
    )
    connectorConfigured = true
    expect(
      configuration.autoAllowed.customServers.find((server) => server.id === PROBE_ID)
    ).toMatchObject({ id: PROBE_ID, enabled: true })

    const projectId = await createSomaProject(page, `G4 live ${liveEngine} MCP tool`)
    await page.getByRole('textbox', { name: 'Ask anything' }).fill(prompt)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()

    await expect
      .poll(
        async () => {
          if (!existsSync(invocationLog)) return { invoked: false, completed: false }
          const records = (await readFile(invocationLog, 'utf8'))
            .split(/\r?\n/u)
            .filter(Boolean)
            .map((line) => JSON.parse(line) as { source?: string; value?: { value?: string } })
          const session = await page!.evaluate(
            async (id: string) =>
              (await window.api.sessions.loadAll()).sessions.find(
                (candidate) => candidate.projectId === id
              ),
            projectId
          )
          return {
            invoked: records.some(
              (record) =>
                record.source === 'custom-mcp-server' && record.value?.value === uniqueValue
            ),
            completed:
              session?.status === 'idle' &&
              session.messages.some(
                (message) => message.role === 'agent' && message.content.includes(RESULT_MARKER)
              )
          }
        },
        { timeout: 360_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toEqual({ invoked: true, completed: true })

    const records = (await readFile(invocationLog, 'utf8'))
      .split(/\r?\n/u)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { source: string; value: Record<string, unknown> })
    const serverRecord = records.find(
      (record) => record.source === 'custom-mcp-server' && record.value.value === uniqueValue
    )
    expect(serverRecord?.value).toMatchObject({
      ok: true,
      value: uniqueValue,
      marker: 'SOMA_G4_MCP_REAL_CALL_20261029'
    })

    const session = await page.evaluate(
      async (id: string) =>
        (await window.api.sessions.loadAll()).sessions.find(
          (candidate) => candidate.projectId === id
        ),
      projectId
    )
    expect(session?.agentFrameworkId).toBe(liveEngine)
    expect(session?.messages.some((message) => message.content.includes(prompt))).toBe(true)
    expect(
      session?.messages.some(
        (message) => message.role === 'agent' && message.content.includes(RESULT_MARKER)
      )
    ).toBe(true)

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
          sessionId: session?.id,
          prompt,
          uniqueValue,
          resultMarker: RESULT_MARKER,
          path: 'real model -> open-science-notebook repl_execute -> host.mcp -> custom MCP server',
          serverRecord: serverRecord?.value,
          invocationLog,
          boundary:
            'The prompt names the connector and method; this verifies execution, not autonomous discovery.'
        },
        null,
        2
      )}\n`,
      'utf8'
    )
  } catch (error) {
    let failure: unknown
    try {
      failure = {
        sessions: await page?.evaluate(async () =>
          (await window.api.sessions.loadAll()).sessions.map((session) => ({
            id: session.id,
            status: session.status,
            agentFrameworkId: session.agentFrameworkId,
            messages: session.messages.map(({ role, content, turnOutcome }) => ({
              role,
              content,
              turnOutcome
            }))
          }))
        ),
        acp: await page?.evaluate(() => window.api.acp.getState()),
        bodyText: await page?.evaluate(() => document.body.innerText.slice(-8_000))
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
          prompt,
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
    if (connectorConfigured && page) {
      await page
        .evaluate(async (id) => {
          try {
            await window.api.settings.removeCustomServer({ id })
          } catch {
            // The app may already be closing; the isolated profile is discarded by the fixture.
          }
        }, PROBE_ID)
        .catch(() => undefined)
    }
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    if (previousProbeLog === undefined) delete process.env.OPEN_SCIENCE_E2E_G4_MCP_PROBE_LOG
    else process.env.OPEN_SCIENCE_E2E_G4_MCP_PROBE_LOG = previousProbeLog
  }
})
