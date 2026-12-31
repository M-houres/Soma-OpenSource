import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { startSomaAccountService } from './fixtures/soma-account-service'
import type { PersistedChatSession } from '../src/shared/session-persistence'

const liveSettings = process.env.OPEN_SCIENCE_E2E_LIVE_SETTINGS
const liveModel = process.env.OPEN_SCIENCE_E2E_LIVE_MODEL
const credentialProfile = process.env.OPEN_SCIENCE_E2E_CREDENTIAL_PROFILE
const liveProvider = process.env.OPEN_SCIENCE_E2E_PROVIDER_NAME ?? 'DeepSeek'
const liveEngine = process.env.SOMA_G4_LIVE_ENGINE ?? 'opencode'
const liveAgentProfile = process.env.SOMA_G4_AGENT_PROFILE ?? 'full'
const liveEngines = ['claude-code', 'opencode', 'codex', 'codebuddy'] as const
const agentProfiles = ['ask', 'auto', 'full'] as const
const evidenceDir = resolve(process.cwd(), 'docs/evidence/2026-10-29/g4-live-engine')
const RESULT_MARKER = 'SOMA_G4_LIVE_APPROVAL_OK'
const PUBMED_TOOL_ID = 'pubmed/search_articles'
const WEB_FETCH_URL = 'https://httpbin.org/uuid'

type CapturedPermissionRequest = {
  requestId: string
  title: string
  providerToolName?: string
  isMcp?: boolean
  mcpIdentity?: string
  toolKind?: string
  optionNames: string[]
}

type LiveProviderValidation = {
  ok: boolean
  applied?: boolean
  testedTarget?: { model?: string; endpoint?: string }
}

const isLiveEngine = (value: string): value is (typeof liveEngines)[number] =>
  liveEngines.includes(value as (typeof liveEngines)[number])

const isAgentProfile = (value: string): value is (typeof agentProfiles)[number] =>
  agentProfiles.includes(value as (typeof agentProfiles)[number])

const selectEngineAndModel = async (
  page: Page,
  engine: (typeof liveEngines)[number]
): Promise<LiveProviderValidation> => {
  await page.evaluate(async (frameworkId) => {
    await window.api.settings.setAgentFramework({ id: frameworkId })
  }, engine)
  await expect
    .poll(
      async () => (await page.evaluate(() => window.api.settings.getSettings())).agentFrameworkId,
      { timeout: 60_000 }
    )
    .toBe(engine)
  // Signing in triggers the product's managed-model bootstrap. Re-select the explicitly
  // configured live provider and require it to remain active long enough to rule out a race.
  let stableSince = 0
  await expect
    .poll(
      async () => {
        const selection = await page.evaluate(
          async ({ providerName, model }) => {
            const snapshot = await window.api.settings.getSettings()
            const provider = snapshot.providers.find((candidate) => candidate.name === providerName)
            if (!provider) return { ready: false }
            if (snapshot.activeProviderId !== provider.id || snapshot.activeModel !== model) {
              await window.api.settings.setActiveProvider({ id: provider.id, model })
            }
            const next = await window.api.settings.getSettings()
            const preflight = await window.api.settings.getPreflight()
            return {
              selected: next.activeProviderId === provider.id && next.activeModel === model,
              providerId: next.activeProviderId,
              model: next.activeModel,
              activeProviderReady: preflight.activeProviderReady
            }
          },
          { providerName: liveProvider, model: liveModel! }
        )
        if (!selection.selected) {
          stableSince = 0
          return selection
        }
        if (stableSince === 0) stableSince = Date.now()
        return { ...selection, stable: Date.now() - stableSince >= 1_500 }
      },
      { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
    )
    .toMatchObject({
      selected: true,
      providerId: expect.any(String),
      model: liveModel,
      stable: true
    })
  const validation = await page.evaluate(
    async ({ providerName, model }) => {
      const snapshot = await window.api.settings.getSettings()
      const provider = snapshot.providers.find((candidate) => candidate.name === providerName)
      if (!provider) throw new Error(`Provider ${providerName} is missing.`)
      return window.api.settings.validateProvider({ providerId: provider.id, model })
    },
    { providerName: liveProvider, model: liveModel! }
  )
  expect(validation).toMatchObject({ ok: true, applied: true })
  const readiness = await page.evaluate(async (providerName) => {
    const snapshot = await window.api.settings.getSettings()
    const preflight = await window.api.settings.getPreflight()
    return {
      preflight,
      provider: snapshot.providers.find((candidate) => candidate.name === providerName),
      activeModel: snapshot.activeModel
    }
  }, liveProvider)
  if (!readiness.preflight.activeProviderReady) {
    throw new Error('Live provider preflight is not ready: ' + JSON.stringify(readiness))
  }
  return validation
}

const loginAndSelectEngine = async (
  page: Page,
  engine: (typeof liveEngines)[number]
): Promise<LiveProviderValidation> => {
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
  return selectEngineAndModel(page, engine)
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

const readSessionForPrompt = (
  page: Page,
  prompt: string
): Promise<PersistedChatSession | undefined> =>
  page.evaluate(
    async (needle) =>
      (await window.api.sessions.loadAll()).sessions.find((session) =>
        session.messages.some(
          (message) => message.role === 'user' && message.content.includes(needle)
        )
      ),
    prompt
  )

const installPermissionEvidence = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const evidence: { permissionRequests: CapturedPermissionRequest[] } = {
      permissionRequests: []
    }
    Object.assign(window, { somaG4ApprovalEvidence: evidence })
    window.api.acp.onPermissionRequest((request) => {
      evidence.permissionRequests.push({
        requestId: request.requestId,
        title: request.title,
        providerToolName: request.providerToolName,
        isMcp: request.isMcp,
        mcpIdentity: request.mcpIdentity,
        toolKind: request.toolKind,
        optionNames: request.options.map((option) => option.name)
      })
    })
  })
}

const readPermissionEvidence = (page: Page): Promise<CapturedPermissionRequest[]> =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          somaG4ApprovalEvidence: { permissionRequests: CapturedPermissionRequest[] }
        }
      ).somaG4ApprovalEvidence.permissionRequests
  )

const approveAgentPermissionCard = async (page: Page): Promise<string | undefined> => {
  const card = page.getByTestId('permission-card').first()
  if (!(await card.isVisible().catch(() => false))) return undefined
  const text = await card.innerText()
  const allow = card.getByTestId('permission-actions').getByTestId('allow-primary')
  await expect(allow).toBeEnabled({ timeout: 30_000 })
  await allow.click()
  await page.waitForTimeout(500)
  return text
}

test('requires an explicit Connector approval before a real model can call PubMed', async ({
  app
}) => {
  test.skip(
    !liveSettings || !liveModel,
    'Requires OPEN_SCIENCE_E2E_LIVE_SETTINGS and OPEN_SCIENCE_E2E_LIVE_MODEL.'
  )
  if (!liveSettings || !liveModel) throw new Error('Live provider configuration is missing.')
  test.skip(!isLiveEngine(liveEngine), `Unsupported live engine: ${liveEngine}`)
  test.skip(!isAgentProfile(liveAgentProfile), `Unsupported Agent profile: ${liveAgentProfile}`)
  if (!isAgentProfile(liveAgentProfile)) throw new Error('Unsupported Agent profile.')
  test.setTimeout(600_000)

  await mkdir(evidenceDir, { recursive: true })
  const profileSuffix = liveAgentProfile === 'full' ? '' : `-${liveAgentProfile}`
  const resultPath = join(evidenceDir, `${liveEngine}${profileSuffix}-pubmed-approval-result.json`)
  const failurePath = join(
    evidenceDir,
    `${liveEngine}${profileSuffix}-pubmed-approval-failure.json`
  )
  await rm(resultPath, { force: true })
  await rm(failurePath, { force: true })

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  const prompt =
    `First call your native webfetch tool on exactly ${WEB_FETCH_URL}. Wait for and keep the real fetch result; do not guess it.\n` +
    'Then use the installed connector skill mcp-pubmed. In the open-science-notebook REPL, run this real PubMed search:\n' +
    'const search = await host.mcp("pubmed", "search_articles", { query: "GLP-1 receptor agonists type 2 diabetes", max_results: 1 });\n' +
    'return JSON.stringify({ pmids: search.pmids, total_count: search.total_count });\n' +
    `After the connector call completes, reply exactly ${RESULT_MARKER}.`

  let page: Page | undefined
  try {
    page = await app.configureLiveAgent(liveSettings, liveModel, credentialProfile)
    await loginAndSelectEngine(page, liveEngine as (typeof liveEngines)[number])
    await page.evaluate(
      (profile) => window.api.settings.setDefaultPermissionProfile({ profile }),
      liveAgentProfile
    )
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect
      .poll(
        async () => (await page!.evaluate(() => window.api.somaCommerce.getStatus())).authenticated,
        { timeout: 60_000 }
      )
      .toBe(true)
    await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible()
    const providerValidation = await selectEngineAndModel(
      page,
      liveEngine as (typeof liveEngines)[number]
    )

    const detail = await page.evaluate(async (toolId) => {
      await window.api.settings.setConnectorEnabled({ id: 'pubmed', enabled: true })
      await window.api.settings.setConnectorAutoAllow({ id: 'pubmed', autoAllow: false })
      return window.api.settings.setToolPermission({ toolId, permission: 'ask' })
    }, PUBMED_TOOL_ID)
    expect(detail.tools.find((tool) => tool.id === PUBMED_TOOL_ID)?.permission).toBe('ask')

    const projectId = await createSomaProject(page, `G4 live ${liveEngine} PubMed approval`)
    await installPermissionEvidence(page)
    await page.getByRole('textbox', { name: 'Ask anything' }).fill(prompt)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()

    const approval = page.getByRole('dialog', { name: 'Allow external request?' })
    const agentPermissionTexts: string[] = []
    const approvalDeadline = Date.now() + 180_000
    while (Date.now() < approvalDeadline) {
      if (await approval.isVisible().catch(() => false)) break
      const permissionText = await approveAgentPermissionCard(page)
      if (permissionText) {
        agentPermissionTexts.push(permissionText)
        continue
      }
      await page.waitForTimeout(250)
    }
    await expect(approval).toBeVisible({ timeout: 120_000 })
    await expect(approval).toContainText('PubMed')
    await expect(approval).toContainText('search_articles')
    const approvalText = await approval.innerText()
    await approval.getByRole('button', { name: 'Allow for this conversation', exact: true }).click()
    if (liveAgentProfile === 'full') {
      expect(agentPermissionTexts).toHaveLength(0)
    } else {
      expect(agentPermissionTexts.length).toBeGreaterThan(0)
      expect(agentPermissionTexts.join('\n')).toMatch(/webfetch|web fetch|httpbin/iu)
    }
    const agentPermissionRequests = await readPermissionEvidence(page)

    let session: PersistedChatSession | undefined
    await expect
      .poll(
        async () => {
          session = await readSessionForPrompt(page!, prompt)
          return {
            completed:
              session?.status === 'idle' &&
              session.messages.some(
                (message) => message.role === 'agent' && message.content.includes(RESULT_MARKER)
              ),
            approvalCount: await page!
              .getByRole('dialog', { name: 'Allow external request?' })
              .count()
          }
        },
        { timeout: 360_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toEqual({ completed: true, approvalCount: 0 })

    if (!session) throw new Error('The approved PubMed session was not persisted.')
    expect(session.permissionProfile).toBe(liveAgentProfile)
    const runs = await app.readNotebookFixtureRuns(projectId, session.id)
    const run = runs.find((candidate) =>
      /host\.mcp\(\s*["']pubmed["']\s*,\s*["']search_articles["']/u.test(candidate.script)
    )
    expect(run).toBeDefined()
    expect(run?.status).toBe('completed')
    const outputText = run?.outputs
      .flatMap((output) => {
        if (output.type === 'display') return [output.data['text/plain']]
        if (output.type === 'text' || output.type === 'stream') return [output.text]
        return []
      })
      .find((text) => text?.includes('total_count'))
    if (!outputText) throw new Error('The PubMed notebook run returned no JSON evidence.')
    const pubmedResult = JSON.parse(outputText) as { pmids?: unknown; total_count?: unknown }
    expect(pubmedResult.pmids).toEqual([expect.stringMatching(/^\d{7,9}$/u)])
    expect(pubmedResult.total_count).toEqual(expect.any(Number))

    await writeFile(
      resultPath,
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: true,
          engine: liveEngine,
          model: liveModel,
          provider: liveProvider,
          providerValidation,
          isolatedConfigRoot: app.getStorageRoot(),
          accountFixture: operations.origin,
          projectId,
          sessionId: session.id,
          prompt,
          agentPermissionProfile: liveAgentProfile,
          agentApproval: {
            shown: agentPermissionTexts.length > 0,
            count: agentPermissionTexts.length,
            cards: agentPermissionTexts,
            requests: agentPermissionRequests
          },
          nativeWebFetch: {
            url: WEB_FETCH_URL,
            expectedAgentApproval: liveAgentProfile !== 'full',
            observedRequests: agentPermissionRequests.filter((request) =>
              /webfetch|web fetch|httpbin/iu.test(JSON.stringify(request))
            )
          },
          connectorPolicy: {
            connector: 'pubmed',
            autoAllow: false,
            toolId: PUBMED_TOOL_ID,
            permission: 'ask',
            defaultPermissionProfile: liveAgentProfile
          },
          approval: {
            shown: true,
            scope: 'session',
            text: approvalText
          },
          resultMarker: RESULT_MARKER,
          notebookRun: {
            runId: run?.runId,
            status: run?.status,
            script: run?.script,
            text: run?.text,
            outputs: run?.outputs
          },
          path: 'real model -> native WebFetch approval -> notebook repl_execute -> connector approval -> host.mcp -> PubMed',
          boundary: `The prompt names both the WebFetch URL and PubMed/search_articles; this verifies the Agent ${liveAgentProfile} profile and the Connector ask policy, not autonomous tool discovery.`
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
            permissionProfile: session.permissionProfile,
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
      failurePath,
      `${JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          passed: false,
          engine: liveEngine,
          model: liveModel,
          provider: liveProvider,
          agentPermissionProfile: liveAgentProfile,
          error: error instanceof Error ? error.message : String(error),
          prompt,
          failure
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    throw error
  } finally {
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
  }
})
