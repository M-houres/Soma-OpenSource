import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { startSomaAccountService } from './fixtures/soma-account-service'

const PROBE_ID = 'soma-g4-mcp-probe'
const PROBE_PROMPT = 'Run the Soma G4 host.mcp application probe.'
const EVIDENCE_DIR = resolve(process.cwd(), 'docs/evidence/2026-10-29/g4-first-launch')
const INVOCATION_LOG = join(EVIDENCE_DIR, 'mcp-probe-invocations-app.jsonl')
const PROBE_PID_PATH = `${INVOCATION_LOG}.pid`
const RESULT_PATH = join(EVIDENCE_DIR, 'mcp-host-call-app-result.json')
const PROBE_SERVER = resolve(process.cwd(), 'e2e/fixtures/mcp-probe-server.cjs')

const createSomaProject = async (page: Page, name: string): Promise<string> => {
  const before = await page.evaluate(async () =>
    (await window.api.projects.list()).map((project) => project.id)
  )
  await createProjectViaUi(page, name)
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
  // Creation returns to the catalog in this product surface. Open the new project's research
  // composer explicitly instead of relying on an auto-navigation heading that no longer exists.
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await navigation.getByRole('button', { name: 'Projects', exact: true }).click()
  const card = page.locator('article').filter({ hasText: name })
  await expect(card).toBeVisible({ timeout: 30_000 })
  await card.getByRole('button', { name: 'New research', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Ask anything', exact: true })).toBeVisible({
    timeout: 30_000
  })
  return projectedId!
}

test('calls a custom MCP business tool through the application host.mcp runtime', async ({
  app
}) => {
  test.setTimeout(300_000)
  await mkdir(EVIDENCE_DIR, { recursive: true })
  await rm(INVOCATION_LOG, { force: true })
  await rm(PROBE_PID_PATH, { force: true })
  await rm(RESULT_PATH, { force: true })

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  const previousProbeLog = process.env.OPEN_SCIENCE_E2E_G4_MCP_PROBE_LOG
  process.env.SOMA_OPS_URL = operations.origin
  process.env.OPEN_SCIENCE_E2E_G4_MCP_PROBE_LOG = INVOCATION_LOG

  let page: Page | undefined
  let connectorConfigured = false
  try {
    // Install the deterministic Agent before sign-in. Otherwise the post-login managed-runtime
    // preparation starts the installer that intentionally protects application shutdown.
    await app.configureFakeAgent()
    page = await app.restartWithBrandFixture('onboarding')

    await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible()
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByTestId('soma-login-dialog')).toBeVisible()
    await page.getByTestId('soma-login-terms').check()
    await page.getByTestId('soma-login-phone').fill('13800138000')
    await page.getByTestId('soma-login-send-code').click()
    await expect(page.getByTestId('soma-login-dialog').getByRole('status')).toContainText(
      'expires in 300 seconds'
    )
    await page.getByTestId('soma-login-code').fill('123456')
    await page.getByTestId('soma-login-submit').click()
    await expect
      .poll(
        async () => (await page!.evaluate(() => window.api.somaCommerce.getStatus())).authenticated,
        { timeout: 60_000 }
      )
      .toBe(true)
    page = await app.completeOnboarding()
    await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible()

    const configuration = await page.evaluate(
      async ({ id, command, server, invocationLog }) => {
        await window.api.settings.addCustomServer({
          id,
          name: id,
          displayName: 'Soma G4 MCP Probe',
          description: 'SOMA_G4_APP_HOST_MCP_PROBE_20261029',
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
        invocationLog: INVOCATION_LOG
      }
    )
    connectorConfigured = true

    const server = configuration.autoAllowed.customServers.find((item) => item.id === PROBE_ID)
    expect(server).toMatchObject({ id: PROBE_ID, enabled: true })

    const projectId = await createSomaProject(page, 'G4 application host.mcp probe')
    await page.getByRole('textbox', { name: 'Ask anything' }).fill(PROBE_PROMPT)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText('SOMA_G4_HOST_MCP_APP_CALL_OK', { exact: true })).toBeVisible({
      timeout: 180_000
    })

    await expect.poll(() => existsSync(INVOCATION_LOG), { timeout: 30_000 }).toBe(true)
    const records = (await readFile(INVOCATION_LOG, 'utf8'))
      .split(/\r?\n/u)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { source: string; value: Record<string, unknown> })
    const serverRecord = records.find((record) => record.source === 'custom-mcp-server')
    const agentRecord = records.find((record) => record.source === 'application-agent')
    expect(serverRecord?.value).toMatchObject({
      ok: true,
      value: 'SOMA_G4_APP_HOST_MCP_20261029',
      marker: 'SOMA_G4_MCP_REAL_CALL_20261029'
    })
    expect(agentRecord?.value).toEqual(serverRecord?.value)

    const session = await page.evaluate(
      async (id) =>
        (await window.api.sessions.loadAll()).sessions.find((item) => item.projectId === id),
      projectId
    )
    expect(session?.messages.some((message) => message.content.includes(PROBE_PROMPT))).toBe(true)
    expect(
      session?.messages.some((message) => message.content.includes('SOMA_G4_HOST_MCP_APP_CALL_OK'))
    ).toBe(true)

    await page.evaluate((id) => window.api.settings.removeCustomServer({ id }), PROBE_ID)
    connectorConfigured = false
    let cleanup:
      | {
          customServerPresent: boolean
          skillProjectionExists: boolean
          probeProcessAlive: boolean
        }
      | undefined
    await expect
      .poll(
        async () => {
          const customServerPresent = await page!.evaluate(async (id) => {
            const snapshot = await window.api.settings.listConnectors()
            return snapshot.customServers.some((server) => server.id === id)
          }, PROBE_ID)
          const pidText = existsSync(PROBE_PID_PATH)
            ? await readFile(PROBE_PID_PATH, 'utf8').catch(() => '')
            : ''
          let probeProcessAlive = false
          if (pidText.trim()) {
            try {
              process.kill(Number(pidText), 0)
              probeProcessAlive = true
            } catch {
              probeProcessAlive = false
            }
          }
          cleanup = {
            customServerPresent,
            skillProjectionExists: existsSync(
              join(app.getStorageRoot(), 'runtime-support', 'connector-skills', `mcp-${PROBE_ID}`)
            ),
            probeProcessAlive
          }
          return cleanup
        },
        { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toEqual({
        customServerPresent: false,
        skillProjectionExists: false,
        probeProcessAlive: false
      })

    await writeFile(
      RESULT_PATH,
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: true,
          application: {
            isolatedConfigRoot: app.getStorageRoot(),
            accountFixture: operations.origin
          },
          connector: {
            id: PROBE_ID,
            enabled: true,
            autoAllow: true,
            businessTool: 'echo_probe'
          },
          path: 'agent turn -> open-science-notebook MCP -> repl_execute -> host.mcp -> custom MCP server',
          invocationLog: INVOCATION_LOG,
          records,
          cleanup
        },
        null,
        2
      )}\n`,
      'utf8'
    )
  } finally {
    if (connectorConfigured && page) {
      await page
        .evaluate(async (id) => {
          try {
            await window.api.settings.removeCustomServer({ id })
          } catch {
            // The app may already be closing; cleanup is rechecked in the evidence report.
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
