import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect } from '@playwright/test'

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
const marker = `SOMA_G4_LIVE_${liveEngine.toUpperCase().replaceAll('-', '_')}_OK`

test('runs a real model turn through a configured Soma engine', async ({ app }) => {
  test.skip(
    !liveSettings || !liveModel,
    'Requires OPEN_SCIENCE_E2E_LIVE_SETTINGS and OPEN_SCIENCE_E2E_LIVE_MODEL.'
  )
  if (!liveSettings || !liveModel) throw new Error('Live provider configuration is missing.')
  test.skip(
    !liveEngines.includes(liveEngine as (typeof liveEngines)[number]),
    `Unsupported live engine: ${liveEngine}`
  )
  test.setTimeout(300_000)

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    const page = await app.configureLiveAgent(liveSettings, liveModel, credentialProfile)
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
    await page.evaluate(
      async (frameworkId) => window.api.settings.setAgentFramework({ id: frameworkId }),
      liveEngine as (typeof liveEngines)[number]
    )
    await expect
      .poll(
        async () => (await page.evaluate(() => window.api.settings.getSettings())).agentFrameworkId,
        { timeout: 60_000 }
      )
      .toBe(liveEngine)

    await expect
      .poll(
        async () =>
          page.evaluate(
            async ({ providerName, model }) => {
              const snapshot = await window.api.settings.getSettings()
              const provider = snapshot.providers.find(
                (candidate) => candidate.name === providerName
              )
              if (!provider) return null
              await window.api.settings.setActiveProvider({ id: provider.id, model })
              const next = await window.api.settings.getSettings()
              return {
                providerId: next.activeProviderId,
                model: next.activeModel,
                providers: next.providers.map((candidate) => candidate.name)
              }
            },
            { providerName: liveProvider, model: liveModel }
          ),
        { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toMatchObject({ model: liveModel, providers: expect.arrayContaining([liveProvider]) })
    const selected = await page.evaluate(async () => {
      const snapshot = await window.api.settings.getSettings()
      return {
        providerId: snapshot.activeProviderId,
        model: snapshot.activeModel,
        frameworkId: snapshot.agentFrameworkId
      }
    })

    await createProjectViaUi(page, `G4 live ${liveEngine} smoke`)
    const settingsPath = join(app.getStorageRoot(), 'settings.json')
    const storedBeforeSend = JSON.parse(await readFile(settingsPath, 'utf8')) as {
      agentFrameworkId?: string
      activeModel?: string
      codex?: { nativePath?: string; nativeVersion?: string }
    }
    await page
      .getByRole('textbox', { name: 'Ask anything' })
      .fill(`Reply with exactly ${marker} and nothing else.`)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    try {
      await expect(page.getByText(marker, { exact: true })).toBeVisible({ timeout: 180_000 })
    } catch (error) {
      const failure = await page.evaluate(async () => ({
        settings: await window.api.settings.getSettings(),
        sessions: (await window.api.sessions.loadAll()).sessions.map((session) => ({
          id: session.id,
          agentFrameworkId: session.agentFrameworkId,
          agentModel: session.agentModel,
          messages: session.messages.map(({ role, content }) => ({ role, content }))
        })),
        bodyText: document.body.innerText.slice(-8_000)
      }))
      await mkdir(evidenceDir, { recursive: true })
      await writeFile(
        join(evidenceDir, `${liveEngine}-failure.json`),
        `${JSON.stringify(
          {
            checkedAt: new Date().toISOString(),
            passed: false,
            engine: liveEngine,
            model: liveModel,
            provider: liveProvider,
            marker,
            storedBeforeSend,
            failure
          },
          null,
          2
        )}\n`,
        'utf8'
      )
      throw error
    }

    const session = await page.evaluate(async (expectedMarker) => {
      const sessions = (await window.api.sessions.loadAll()).sessions
      return sessions.find((candidate) =>
        candidate.messages.some((message) => message.content.includes(expectedMarker))
      )
    }, marker)
    expect(session?.agentFrameworkId).toBe(liveEngine)
    expect(
      session?.agentModel === liveModel || session?.agentModel?.endsWith(`/${liveModel}`)
    ).toBe(true)
    expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    const agentMessages = session?.messages.filter((message) => message.role === 'agent') ?? []
    expect(agentMessages.some((message) => message.content.includes(marker))).toBe(true)

    await mkdir(evidenceDir, { recursive: true })
    await writeFile(
      join(evidenceDir, `${liveEngine}-result.json`),
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: true,
          engine: liveEngine,
          model: liveModel,
          provider: liveProvider,
          accountFixture: operations.origin,
          isolatedConfigRoot: app.getStorageRoot(),
          session: {
            id: session?.id,
            agentFrameworkId: session?.agentFrameworkId,
            agentModel: session?.agentModel,
            userMessages: 1,
            agentMessages: agentMessages.length
          },
          selectedProviderId: selected.providerId,
          selectedFrameworkId: selected.frameworkId,
          marker
        },
        null,
        2
      )}\n`,
      'utf8'
    )
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
