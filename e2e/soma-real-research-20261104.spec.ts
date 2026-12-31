import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test, type ElectronApp } from './fixtures/electron-app'
import {
  configureLiveNotebook,
  deepseekApiKey,
  deepseekLiveModel,
  notebookPythonBin,
  notebookPythonReady
} from './fixtures/live-deepseek'
import { createProjectViaUi } from './fixtures/project'
import {
  prepareSomaAccountForTest,
  SOMA_ACCOUNT_SERVICE_EXPIRES_AT,
  SOMA_ACCOUNT_SERVICE_TOKEN
} from './fixtures/soma-account-service'

type ArtifactEvidence = {
  session: {
    id: string
    projectId: string
    messages: Array<{ role: string; content: string }>
    artifacts?: Array<{
      name: string
      path: string
      sha256: string
      artifactId?: string
      versionId?: string
      createdAt?: number
    }>
  }
  artifact: {
    name: string
    path: string
    sha256: string
    artifactId?: string
    versionId?: string
    createdAt?: number
  }
  content: string
  provenance: unknown
}

const PAIRED_RNASEQ_CSV = [
  'sample_id,donor_id,condition,G1,G2,G3,G4,G5,G6,G7,G8,G9,G10',
  'S1,D1,vehicle,156,46,362,179,103,160,55,171,178,189',
  'S2,D1,treatment,430,98,292,162,170,189,73,187,91,146',
  'S3,D2,vehicle,91,107,120,640,187,138,177,383,152,256',
  'S4,D2,treatment,265,144,403,187,232,443,29,119,148,201',
  'S5,D3,vehicle,195,143,167,628,189,382,73,453,105,312',
  'S6,D3,treatment,270,114,437,101,72,223,70,225,99,152',
  'S7,D4,vehicle,212,77,260,528,159,550,67,272,55,250',
  'S8,D4,treatment,157,200,410,233,225,378,44,94,115,117',
  'S9,D5,vehicle,110,67,344,445,165,354,83,276,194,77',
  'S10,D5,treatment,375,230,720,103,202,257,139,348,178,210',
  'S11,D6,vehicle,81,47,202,503,219,353,35,103,86,169',
  'S12,D6,treatment,676,185,481,147,411,557,88,249,194,208',
  'S13,D7,vehicle,188,26,337,715,230,134,37,170,164,158',
  'S14,D7,treatment,287,264,281,213,284,449,26,354,188,190',
  'S15,D8,vehicle,43,101,367,473,225,165,80,221,256,114',
  'S16,D8,treatment,232,259,601,303,291,380,98,189,112,265',
  ''
].join('\n')

const META_ANALYSIS_CSV = [
  'study,treatment_events,treatment_n,control_events,control_n',
  'A,4,60,16,60',
  'B,20,100,26,100',
  'C,2,40,12,40',
  'D,0,30,4,35',
  'E,35,180,24,180',
  'F,10,50,5,50',
  ''
].join('\n')

const cancelManagedNotebookProvisioning = async (page: Page): Promise<void> => {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const provisioning = await page.evaluate(async () => {
      const status = await window.api.notebookEnv.getStatus()
      if (status.provisioning) {
        await Promise.allSettled([
          window.api.notebookEnv.cancel('python'),
          window.api.notebookEnv.cancel('r')
        ])
      }
      return status.provisioning
    })
    if (!provisioning) return
    await page.waitForTimeout(250)
  }
  throw new Error('Managed Notebook provisioning did not cancel within 60 seconds.')
}

const configureLiveInPlace = async (
  app: ElectronApp,
  key: string,
  model: string,
  profile: 'ask' | 'auto' | 'full' = 'full'
): Promise<Page> => {
  let page = app.page
  await expect(page.locator('[data-soma-account-button="true"]')).toHaveAttribute(
    'aria-label',
    /8000/u,
    { timeout: 60_000 }
  )
  await cancelManagedNotebookProvisioning(page)
  const install = await page.evaluate(async () => {
    const isTransientRuntimeBusy = (error: unknown): boolean => {
      const message = error instanceof Error ? error.message : String(error)
      return /Runtime installation is in progress|Runtime detection is in progress|Another install is already in progress/iu.test(
        message
      )
    }
    let transientError: unknown
    for (let attempt = 0; attempt < 300; attempt += 1) {
      try {
        await window.api.settings.detectOpencode()
        transientError = undefined
        break
      } catch (error) {
        transientError = error
        if (!isTransientRuntimeBusy(error)) throw error
        await new Promise((resolve) => setTimeout(resolve, 1_000))
      }
    }
    if (transientError) throw transientError
    let lastResult: Awaited<ReturnType<typeof window.api.settings.installOpencode>> | undefined
    for (let attempt = 0; attempt < 300; attempt += 1) {
      let before: Awaited<ReturnType<typeof window.api.settings.getPreflight>>
      try {
        before = await window.api.settings.getPreflight()
      } catch (error) {
        if (!isTransientRuntimeBusy(error)) throw error
        await new Promise((resolve) => setTimeout(resolve, 1_000))
        continue
      }
      if (before.opencodeReady) return { alreadyReady: true }
      try {
        lastResult = await window.api.settings.installOpencode({ source: 'managed' })
      } catch (error) {
        if (!isTransientRuntimeBusy(error)) throw error
        await new Promise((resolve) => setTimeout(resolve, 1_000))
        continue
      }
      if (lastResult.ok || !isTransientRuntimeBusy(lastResult.error)) {
        return lastResult
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000))
    }
    return (
      lastResult ?? {
        installId: 'not-started',
        ok: false,
        error: 'OpenCode install did not start.'
      }
    )
  })
  expect(install).toBeTruthy()
  if ('ok' in install) {
    expect(install.ok, 'error' in install ? install.error : 'OpenCode install failed').toBe(true)
  }

  const configured = await page.evaluate(
    async ({ key, model, profile }) => {
      const snapshot = await window.api.settings.upsertProvider({
        type: 'official',
        vendorId: 'deepseek',
        name: 'DeepSeek real research acceptance',
        key,
        model
      })
      const provider = snapshot.providers.find(
        (item) => item.name === 'DeepSeek real research acceptance'
      )
      if (!provider) throw new Error('The live provider was not persisted.')
      await window.api.settings.setAgentFramework({ id: 'opencode' })
      const validation = await window.api.settings.validateProvider({
        providerId: provider.id,
        model
      })
      if (!validation.ok) {
        throw new Error(
          `DeepSeek validation failed (${validation.category}): ${validation.message ?? 'no message'}`
        )
      }
      await window.api.settings.setActiveProvider({ id: provider.id, model })
      await window.api.settings.setDefaultPermissionProfile({ profile })
      const saved = await window.api.settings.getSettings()
      return {
        providerId: provider.id,
        activeProviderId: saved.activeProviderId,
        activeModel: saved.activeModel,
        agentFrameworkId: saved.agentFrameworkId
      }
    },
    { key, model, profile }
  )

  expect(configured.agentFrameworkId).toBe('opencode')
  expect(configured.activeProviderId).toBe(configured.providerId)
  expect(configured.activeModel).toBe(model)
  page = app.page
  return page
}

const openSignedInLivePage = async (app: ElectronApp): Promise<Page> => {
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  await prepareSomaAccountForTest(app)
  await app.completeOnboarding()
  await cancelManagedNotebookProvisioning(app.page)
  await app.restart()
  await app.writeSomaCommerceSession({
    token: SOMA_ACCOUNT_SERVICE_TOKEN,
    expiresAt: SOMA_ACCOUNT_SERVICE_EXPIRES_AT
  })
  await cancelManagedNotebookProvisioning(app.page)
  const signedInPage = await app.restart()
  await expect(signedInPage.locator('[data-soma-account-button="true"]')).toHaveAttribute(
    'aria-label',
    /8000/u,
    { timeout: 60_000 }
  )
  return configureLiveInPlace(app, deepseekApiKey, deepseekLiveModel)
}

const setTestArtifactDiskBudget = async (app: ElectronApp): Promise<void> => {
  await writeFile(
    join(app.getStorageRoot(), 'e2e-available-disk-bytes'),
    String(8 * 1024 ** 3),
    'utf8'
  )
}

const approvePendingAction = async (page: Page): Promise<void> => {
  const primary = page.locator('[data-testid="allow-primary"]:visible:not([disabled])').first()
  if ((await primary.count()) > 0) {
    await primary.click().catch(() => undefined)
    return
  }
  for (const name of ['Allow once', 'Allow', '允许一次', '允许']) {
    const button = page.getByRole('button', { name, exact: true }).first()
    if ((await button.count()) > 0 && (await button.isVisible())) {
      await button.click().catch(() => undefined)
      return
    }
  }
}

const waitForArtifact = async (page: Page, name: string, timeoutMs = 600_000): Promise<void> => {
  const artifactButton = page
    .getByRole('button', {
      name: `Preview generated file ${name}`,
      exact: true
    })
    .first()
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if ((await artifactButton.count()) > 0) break
    await approvePendingAction(page)
    await page.waitForTimeout(1_000)
  }
  await expect(artifactButton).toBeVisible({ timeout: 30_000 })
}

const waitForFirstArtifactWithApprovals = async (
  page: Page,
  sessionId: string,
  timeoutMs = 600_000
): Promise<{ name: string }> => {
  const deadline = Date.now() + timeoutMs
  let latestStatus: string | undefined
  let latestAgentMessage = ''
  while (Date.now() < deadline) {
    const state = await page.evaluate(
      async (
        id
      ): Promise<{
        status?: string
        artifacts: Array<{ name?: string }>
        latestAgentMessage: string
      }> => {
        const loaded = await window.api.sessions.loadAll()
        const session = loaded.sessions.find((candidate) => candidate.id === id)
        const agentMessages =
          session?.messages
            .filter((message) => message.role === 'agent')
            .map((message) => message.content) ?? []
        return {
          status: session?.status,
          artifacts: session?.artifacts ?? [],
          latestAgentMessage: agentMessages.at(-1) ?? ''
        }
      },
      sessionId
    )
    latestStatus = state.status
    latestAgentMessage = state.latestAgentMessage

    if (state.status === 'waiting-plan-approval') {
      const approve = page.getByRole('button', { name: 'Approve', exact: true }).first()
      if (
        (await approve.count()) > 0 &&
        (await approve.isVisible()) &&
        (await approve.isEnabled())
      ) {
        await approve.click().catch(() => undefined)
      }
    }
    await approvePendingAction(page)

    const artifact = state.artifacts[0]
    if (artifact?.name && state.status === 'idle') return { name: artifact.name }
    await page.waitForTimeout(1_000)
  }
  throw new Error(
    `No report artifact was produced within ${timeoutMs}ms; status=${latestStatus ?? 'missing'}, latestAgentMessage=${latestAgentMessage.slice(0, 300)}`
  )
}

type ResearchDeliverables = {
  reportName: string
  figureNames: string[]
  artifactNames: string[]
}

const waitForResearchDeliverables = async (
  page: Page,
  sessionId: string,
  timeoutMs = 1_500_000
): Promise<ResearchDeliverables> => {
  const deadline = Date.now() + timeoutMs
  let latestStatus: string | undefined
  let latestArtifactNames: string[] = []
  let latestAgentMessage = ''

  while (Date.now() < deadline) {
    const state = await page.evaluate(async (id) => {
      const loaded = await window.api.sessions.loadAll()
      const session = loaded.sessions.find((candidate) => candidate.id === id)
      const agentMessages =
        session?.messages
          .filter((message) => message.role === 'agent')
          .map((message) => message.content) ?? []
      return {
        status: session?.status,
        artifactNames: (session?.artifacts ?? []).flatMap((artifact) =>
          artifact.name ? [artifact.name] : []
        ),
        latestAgentMessage: agentMessages.at(-1) ?? ''
      }
    }, sessionId)

    latestStatus = state.status
    latestArtifactNames = state.artifactNames
    latestAgentMessage = state.latestAgentMessage

    if (state.status === 'waiting-plan-approval') {
      const approve = page.getByRole('button', { name: 'Approve', exact: true }).first()
      if (
        (await approve.count()) > 0 &&
        (await approve.isVisible()) &&
        (await approve.isEnabled())
      ) {
        await approve.click().catch(() => undefined)
        await page.waitForTimeout(1_500)
        continue
      }
    }
    await approvePendingAction(page)

    const reportName = state.artifactNames.find((name) => /\.(?:md|markdown)$/iu.test(name))
    const figureNames = state.artifactNames.filter((name) => /\.(?:svg|png|jpe?g)$/iu.test(name))
    if (state.status === 'idle' && reportName && figureNames.length > 0) {
      return { reportName, figureNames, artifactNames: state.artifactNames }
    }
    await page.waitForTimeout(1_000)
  }

  throw new Error(
    `Research deliverables were incomplete within ${timeoutMs}ms; status=${latestStatus ?? 'missing'}, artifacts=${latestArtifactNames.join(', ') || 'none'}, latestAgentMessage=${latestAgentMessage.slice(0, 300)}`
  )
}

const expectCompletedNotebookExecution = (provenance: unknown): void => {
  const typed = provenance as {
    messages?: {
      activities?: Array<{ title?: string; rawOutput?: { output?: unknown } }>
    }
  }
  const executions =
    typed.messages?.activities?.filter(
      (activity) => activity.title === 'open_science_notebook_notebook_execute'
    ) ?? []
  expect(executions.length).toBeGreaterThan(0)
  expect(
    executions.some((activity) => {
      let value = activity.rawOutput?.output
      if (typeof value === 'string') {
        try {
          value = JSON.parse(value)
        } catch {
          return false
        }
      }
      const status =
        value && typeof value === 'object' && 'status' in value
          ? (value as { status?: unknown }).status
          : undefined
      return status === 'completed' || status === 'succeeded'
    })
  ).toBe(true)
}

const assertCleanProcessBar = async (page: Page, screenshotPath: string): Promise<void> => {
  const groups = page.locator('[data-testid="tool-group"]')
  const count = await groups.count()
  if (count === 0) return
  await expect(groups.locator('.text-danger-000')).toHaveCount(0)
  const headerTexts = await groups.locator('[data-testid="tool-group-header"]').allTextContents()
  expect(headerTexts.join('\n')).not.toMatch(/\bfailed\b/iu)
  await groups.first().scrollIntoViewIfNeeded()
  await groups.first().screenshot({ path: screenshotPath })
}

const readArtifactEvidence = async (page: Page, name: string): Promise<ArtifactEvidence> => {
  const session = await page.evaluate(async (artifactName) => {
    const loaded = await window.api.sessions.loadAll()
    return loaded.sessions.find((candidate) =>
      candidate.artifacts?.some((artifact) => artifact.name === artifactName)
    )
  }, name)
  expect(session).toBeDefined()
  const artifact = session?.artifacts
    ?.filter((candidate) => candidate.name === name)
    .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))[0]
  expect(artifact).toBeDefined()
  if (!session || !artifact) throw new Error(`Artifact was not persisted: ${name}`)

  const content = await page.evaluate(
    async ({ projectId, sessionId, artifact }) => {
      const preview = await window.api.artifacts.readPreview({
        path: artifact.path,
        projectId,
        sessionId,
        fileId: artifact.artifactId!,
        versionId: artifact.versionId,
        maxBytes: 2_000_000,
        encoding: 'utf8'
      })
      return preview.content
    },
    { projectId: session.projectId, sessionId: session.id, artifact }
  )

  const provenance = await page.evaluate(
    (request) => window.api.artifacts.getVersionMessages(request),
    {
      projectId: session.projectId,
      appSessionId: session.id,
      artifactId: artifact.artifactId!,
      versionId: artifact.versionId!
    }
  )

  return {
    session: session as ArtifactEvidence['session'],
    artifact: artifact as ArtifactEvidence['artifact'],
    content,
    provenance
  }
}

const sendPrompt = async (page: Page, prompt: string): Promise<void> => {
  const noticeClose = page
    .locator('[data-bottom-notice-stack="true"]')
    .getByRole('button', { name: /Close|关闭/u })
    .first()
  if ((await noticeClose.count()) > 0 && (await noticeClose.isVisible())) {
    await noticeClose.click()
  }
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await editor.fill(prompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
}

const waitForAgentMessage = async (
  page: Page,
  sessionId: string,
  predicateSource: string,
  timeoutMs = 600_000
): Promise<void> => {
  const predicate = new Function('content', `return (${predicateSource})(content)`) as (
    content: string
  ) => boolean
  await expect
    .poll(
      async () => {
        const messages = await page.evaluate(async (id) => {
          const loaded = await window.api.sessions.loadAll()
          return loaded.sessions.find((session) => session.id === id)?.messages ?? []
        }, sessionId)
        return messages.some((message) => message.role === 'agent' && predicate(message.content))
      },
      { timeout: timeoutMs, intervals: [1_000, 2_000, 5_000] }
    )
    .toBe(true)
}

const waitForAgentMessageApprovingPlans = async (
  page: Page,
  sessionId: string,
  predicateSource: string,
  timeoutMs = 600_000
): Promise<number> => {
  const predicate = new Function('content', `return (${predicateSource})(content)`) as (
    content: string
  ) => boolean
  const deadline = Date.now() + timeoutMs
  let approvedPlans = 0
  let latestStatus: string | undefined
  while (Date.now() < deadline) {
    const state = await page.evaluate(async (id) => {
      const loaded = await window.api.sessions.loadAll()
      const session = loaded.sessions.find((candidate) => candidate.id === id)
      return {
        status: session?.status,
        agentMessages:
          session?.messages
            .filter((message) => message.role === 'agent')
            .map((message) => message.content) ?? []
      }
    }, sessionId)
    latestStatus = state.status
    if (state.agentMessages.some((content) => predicate(content))) return approvedPlans

    if (state.status === 'waiting-plan-approval') {
      const approve = page.getByRole('button', { name: 'Approve', exact: true }).first()
      if (
        (await approve.count()) > 0 &&
        (await approve.isVisible()) &&
        (await approve.isEnabled())
      ) {
        await approve.click().catch(() => undefined)
        approvedPlans += 1
        await page.waitForTimeout(1_500)
        continue
      }
    }
    await page.waitForTimeout(1_000)
  }
  throw new Error(
    `The agent marker was not produced within ${timeoutMs}ms; status=${latestStatus ?? 'missing'}, approvedPlans=${approvedPlans}.`
  )
}

const waitForSessionIdle = async (
  page: Page,
  sessionId: string,
  timeoutMs = 120_000
): Promise<void> => {
  await expect
    .poll(
      async () => {
        const loaded = await page.evaluate(() => window.api.sessions.loadAll())
        return loaded.sessions.find((session) => session.id === sessionId)?.status
      },
      { timeout: timeoutMs, intervals: [1_000, 2_000, 5_000] }
    )
    .toBe('idle')
}

const waitForPromptSession = async (
  page: Page,
  marker: string,
  timeoutMs = 120_000
): Promise<string> => {
  let sessionId: string | undefined
  await expect
    .poll(
      async () => {
        const sessions = await page.evaluate(() => window.api.sessions.loadAll())
        sessionId = sessions.sessions.find((session) =>
          session.messages.some(
            (message) => message.role === 'user' && message.content.includes(marker)
          )
        )?.id
        return sessionId ?? null
      },
      { timeout: timeoutMs, intervals: [500, 1_000, 2_000] }
    )
    .not.toBeNull()
  if (!sessionId) throw new Error('The prompt Session was not persisted.')
  return sessionId
}

const approvePendingPlan = async (
  page: Page,
  sessionId: string,
  timeoutMs = 300_000
): Promise<void> => {
  await expect
    .poll(
      async () =>
        page.evaluate(async (id) => {
          const loaded = await window.api.sessions.loadAll()
          return loaded.sessions.find((session) => session.id === id)?.status
        }, sessionId),
      { timeout: timeoutMs, intervals: [500, 1_000, 2_000, 5_000] }
    )
    .toBe('waiting-plan-approval')

  const approve = page.getByRole('button', { name: 'Approve', exact: true }).first()
  await expect(approve).toBeVisible({ timeout: 30_000 })
  await expect(approve).toBeEnabled()
  await approve.click()

  await expect
    .poll(
      async () =>
        page.evaluate(async (id) => {
          const loaded = await window.api.sessions.loadAll()
          return loaded.sessions.find((session) => session.id === id)?.status
        }, sessionId),
      { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
    )
    .not.toBe('waiting-plan-approval')
}

type PairedResult = {
  n: number
  mean_difference: number
  t: number
  df: number
  p: number
  differences: number[]
}

const independentlyComputePairedResult = (
  pythonPath: string,
  before: number[],
  after: number[]
): PairedResult => {
  const script = [
    'import json',
    'from scipy.stats import ttest_rel',
    `before = ${JSON.stringify(before)}`,
    `after = ${JSON.stringify(after)}`,
    'differences = [right - left for left, right in zip(before, after)]',
    'result = ttest_rel(after, before)',
    'print(json.dumps({',
    '  "n": len(differences),',
    '  "mean_difference": sum(differences) / len(differences),',
    '  "t": float(result.statistic),',
    '  "df": len(differences) - 1,',
    '  "p": float(result.pvalue),',
    '  "differences": differences',
    '}))'
  ].join('\n')
  const computed = spawnSync(pythonPath, ['-c', script], {
    encoding: 'utf8',
    timeout: 60_000,
    windowsHide: true
  })
  if (computed.error) throw computed.error
  if (computed.status !== 0) {
    throw new Error(`Independent paired analysis failed: ${computed.stderr || computed.stdout}`)
  }
  return JSON.parse(computed.stdout) as PairedResult
}

test('REAL-0 live model smoke', async ({ app }, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.setTimeout(600_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  await createProjectViaUi(page, 'REAL smoke 2026-11-04')
  await sendPrompt(page, 'Reply with exactly SOMA_LIVE_OK and nothing else.')
  await expect(page.getByText('SOMA_LIVE_OK', { exact: true })).toBeVisible({ timeout: 300_000 })
  await page.screenshot({
    path: testInfo.outputPath('real-0-live-model-smoke.png'),
    fullPage: true
  })
})

test('REAL-1 real PubMed evidence and multi-turn continuation', async ({ app }, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.setTimeout(1_500_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  await page.evaluate(() =>
    window.api.settings.setConnectorEnabled({ id: 'pubmed', enabled: true })
  )
  await createProjectViaUi(page, 'REAL-1 PubMed evidence 2026-11-04')

  await sendPrompt(
    page,
    [
      'Use the PubMed connector and real retrieval only.',
      'Search PubMed for 2022-2025 primary research on GLP-1 receptor agonists and type 2 diabetes with max_results 5.',
      'Select two distinct primary papers and record title, journal, year, PMID, and DOI.',
      'Create a Markdown artifact named real-pubmed-evidence.md.',
      'Do not invent PMIDs or DOIs. End the reply with REAL_PUBMED_DONE.'
    ].join(' ')
  )
  await waitForArtifact(page, 'real-pubmed-evidence.md', 900_000)
  const first = await readArtifactEvidence(page, 'real-pubmed-evidence.md')
  await waitForAgentMessage(
    page,
    first.session.id,
    '(content) => content.includes("REAL_PUBMED_DONE")'
  )
  await waitForSessionIdle(page, first.session.id)

  const pmids = [...new Set(first.content.match(/\b\d{7,9}\b/gu) ?? [])]
  const dois = [...new Set(first.content.match(/10\.\d{4,9}\/[^\s)\]]+/gu) ?? [])]
  expect(pmids.length, 'At least two real PMIDs are required.').toBeGreaterThanOrEqual(2)
  expect(dois.length, 'At least two real DOIs are required.').toBeGreaterThanOrEqual(2)

  for (const pmid of pmids.slice(0, 3)) {
    const response = await fetch(
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`
    )
    expect(response.ok).toBe(true)
    const summary = (await response.json()) as {
      result?: Record<string, { title?: string }>
    }
    expect(summary.result?.[pmid]?.title, `PMID ${pmid} must resolve in PubMed.`).toBeTruthy()
  }

  await sendPrompt(
    page,
    [
      'Read the artifact real-pubmed-evidence.md you just created.',
      'Add a "## Limitations" section with one evidence-bounded limitation for each paper.',
      'Do not search again and do not change the PMID or DOI values.',
      'End the reply with REAL_MULTITURN_DONE.'
    ].join(' ')
  )
  await waitForAgentMessage(
    page,
    first.session.id,
    '(content) => content.includes("REAL_MULTITURN_DONE")',
    600_000
  )
  const second = await readArtifactEvidence(page, 'real-pubmed-evidence.md')
  expect(second.content).toContain('## Limitations')
  expect(second.content).toContain(pmids[0] ?? '')

  await writeFile(testInfo.outputPath('real-pubmed-evidence.md'), second.content, 'utf8')
  await writeFile(
    testInfo.outputPath('real-pubmed-provenance.json'),
    JSON.stringify(second.provenance, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('real-pubmed-usage.json'),
    JSON.stringify(await page.evaluate(() => window.api.sessions.loadUsage()), null, 2),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('real-1-pubmed-multiturn.png'),
    fullPage: true
  })
})

test('REAL-2 real Notebook paired analysis produces a verified artifact', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.skip(!notebookPythonReady || !notebookPythonBin, 'Requires the real Python interpreter.')
  test.setTimeout(1_500_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  const environmentId = await configureLiveNotebook(page, notebookPythonBin!)
  await createProjectViaUi(page, 'REAL-2 Notebook paired analysis 2026-11-04')

  await page
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles({
      name: 'paired-measurements.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'subject,before,after',
          'S1,120,116',
          'S2,125,120',
          'S3,118,115',
          'S4,130,126',
          'S5,128,121',
          ''
        ].join('\n')
      )
    })
  await expect(
    page.getByRole('button', { name: 'Remove attachment paired-measurements.csv' })
  ).toBeVisible()

  await sendPrompt(
    page,
    [
      'REAL_NOTEBOOK_TASK. Use the attached paired-measurements.csv and real Python Notebook execution only.',
      `Use the enabled Python Notebook environment ${environmentId}; do not use Shell and do not hand-calculate.`,
      'With pandas and scipy.stats.ttest_rel, calculate after-minus-before: n, mean difference, paired t statistic, degrees of freedom, and the two-sided p value.',
      'Create a Markdown artifact named real-notebook-paired-analysis.md.',
      'The artifact must state the data are synthetic, show the five derived differences, and include this verification line with six decimals: Notebook verification: n=5; mean_difference=-4.600000; t=-6.782330; df=4; p=0.002467.',
      'End the reply with REAL_NOTEBOOK_DONE.'
    ].join(' ')
  )

  const sessionId = await waitForPromptSession(page, 'REAL_NOTEBOOK_TASK')
  await waitForAgentMessage(
    page,
    sessionId,
    '(content) => content.includes("REAL_NOTEBOOK_DONE")',
    900_000
  )
  await waitForSessionIdle(page, sessionId)
  await waitForArtifact(page, 'real-notebook-paired-analysis.md', 120_000)
  const evidence = await readArtifactEvidence(page, 'real-notebook-paired-analysis.md')

  expect(evidence.content).toMatch(/-4\.600000?/u)
  expect(evidence.content).toMatch(/-6\.782330?/u)
  expect(evidence.content).toMatch(/0\.002467/u)
  expect(evidence.content).toMatch(/synthetic|合成/iu)
  expect(evidence.artifact.sha256).toBe(createHash('sha256').update(evidence.content).digest('hex'))
  expect(JSON.stringify(evidence.provenance)).toMatch(/notebook|python/iu)

  await writeFile(testInfo.outputPath('real-notebook-paired-analysis.md'), evidence.content, 'utf8')
  await writeFile(
    testInfo.outputPath('real-notebook-provenance.json'),
    JSON.stringify(evidence.provenance, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('real-notebook-usage.json'),
    JSON.stringify(await page.evaluate(() => window.api.sessions.loadUsage()), null, 2),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('real-2-notebook-paired-analysis.png'),
    fullPage: true
  })
})

test('REAL-3 Marketplace research Skill runs through Notebook', async ({ app }, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.skip(!notebookPythonReady || !notebookPythonBin, 'Requires the real Python interpreter.')
  test.setTimeout(2_100_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  const environmentId = await configureLiveNotebook(page, notebookPythonBin!)
  const installed = await page.evaluate(async (skillId) => {
    let skill = (await window.api.settings.listSkills()).find(
      (candidate) => candidate.id === skillId || candidate.name === skillId
    )
    if (!skill) {
      const catalog = await window.api.settings.listSkillMarketplace({ forceRefresh: true })
      if (!catalog.ok) throw new Error(`Marketplace unavailable: ${catalog.error}`)
      const entry = catalog.value.entries.find((candidate) => candidate.id === skillId)
      if (!entry) throw new Error(`Marketplace Skill not found: ${skillId}`)
      const result = await window.api.settings.installSkillMarketplace({
        id: skillId,
        snapshotId: catalog.value.snapshotId,
        expectedVersion: null
      })
      if (!result.ok) throw new Error(`Marketplace install failed: ${result.error}`)
      skill = (await window.api.settings.listSkills()).find(
        (candidate) => candidate.id === skillId || candidate.name === skillId
      )
    }
    if (!skill) throw new Error(`Installed Skill not found: ${skillId}`)
    await window.api.settings.setSkillEnabled({ id: skill.id, enabled: true })
    return { id: skill.id, name: skill.name }
  }, 'table-1-generator')
  expect(installed.id).toBeTruthy()

  await createProjectViaUi(page, 'REAL-3 Marketplace Skill through Notebook 2026-11-04')
  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-add-skill').click()
  const skillSearch = page.locator('[aria-label="Search skills to add"]:visible').first()
  await expect(skillSearch).toBeVisible({ timeout: 30_000 })
  await skillSearch.fill('table-1-generator')
  const skillOption = page.getByTestId(`skill-package-skill-${installed.id}`)
  await expect(skillOption).toBeVisible()
  await skillOption.click()

  await sendPrompt(
    page,
    [
      'REAL_SKILL_TASK. Use the selected table-1-generator Skill and the real Soma Notebook.',
      `Use the enabled Python Notebook environment ${environmentId}; do not use Shell and do not hand-calculate.`,
      'Create a clearly synthetic CSV named table1-demo.csv with columns age,sex,treatment,response and exactly these eight rows:',
      '31,F,control,no; 45,M,control,no; 52,F,control,yes; 38,M,control,no; 29,F,treatment,yes; 47,M,treatment,yes; 55,F,treatment,no; 41,M,treatment,yes.',
      'Run the installed Skill own scripts/main.py with --data table1-demo.csv, --group treatment, and an output CSV.',
      'Create a Markdown artifact named real-skill-table1.md containing the actual generated baseline table, a statement that the data are synthetic, and the Skill name table-1-generator.',
      'End the reply with REAL_SKILL_DONE.'
    ].join(' ')
  )

  const sessionId = await waitForPromptSession(page, 'REAL_SKILL_TASK')
  await waitForAgentMessage(
    page,
    sessionId,
    '(content) => content.includes("REAL_SKILL_DONE")',
    1_500_000
  )
  await waitForSessionIdle(page, sessionId)
  await waitForArtifact(page, 'real-skill-table1.md', 180_000)
  const evidence = await readArtifactEvidence(page, 'real-skill-table1.md')

  expect(evidence.content).toMatch(/table-1-generator/iu)
  expect(evidence.content).toMatch(/age/iu)
  expect(evidence.content).toMatch(/treatment/iu)
  expect(evidence.content).toMatch(/synthetic|合成/iu)
  expect(evidence.artifact.sha256).toBe(createHash('sha256').update(evidence.content).digest('hex'))
  const provenanceText = JSON.stringify(evidence.provenance)
  expect(provenanceText).toMatch(/Loaded skill:.*table-1-generator/iu)
  expect(provenanceText).toMatch(/notebook|python|main\.py/iu)
  expect(provenanceText).toMatch(/write_artifact_file/iu)

  await writeFile(testInfo.outputPath('real-skill-table1.md'), evidence.content, 'utf8')
  await writeFile(
    testInfo.outputPath('real-skill-provenance.json'),
    JSON.stringify(evidence.provenance, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('real-skill-usage.json'),
    JSON.stringify(await page.evaluate(() => window.api.sessions.loadUsage()), null, 2),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('real-3-marketplace-skill.png'),
    fullPage: true
  })
})

test('REAL-4 goal mode persists across turns and records verified completion', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.setTimeout(1_500_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  await createProjectViaUi(page, 'REAL-4 goal mode 2026-11-04')

  const objective = 'Create a verifiable goal-mode research artifact'
  const successCriteria = [
    '- real-goal-note.md is registered as an artifact',
    '- the artifact contains GOAL_EVIDENCE=VERIFIED'
  ].join('\n')
  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-goal-mode').click()
  await page.getByTestId('goal-objective-input').fill(objective)
  await page.getByTestId('goal-success-criteria-input').fill(successCriteria)
  await page
    .getByTestId('goal-constraints-input')
    .fill(
      'Use only Soma tools. Use write_artifact_file directly; do not use Notebook or Shell; no external data.'
    )
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('composer-goal-mode-chip')).toBeVisible()

  await sendPrompt(
    page,
    [
      'REAL_GOAL_TASK. Use the Soma write_artifact_file tool directly to create and register a Markdown artifact named real-goal-note.md containing exactly GOAL_EVIDENCE=VERIFIED.',
      'Do not use Notebook, Shell, or the filesystem.',
      'Do not merely describe and skip the write: actually create and register the artifact.',
      'End the reply with REAL_GOAL_DONE.'
    ].join(' ')
  )

  const sessionId = await waitForPromptSession(page, 'REAL_GOAL_TASK')
  await approvePendingPlan(page, sessionId)
  const planTarget = await page.evaluate(async (id) => {
    const loaded = await window.api.sessions.loadAll()
    const session = loaded.sessions.find((candidate) => candidate.id === id)
    if (!session) throw new Error('The goal Session was not found after plan approval.')
    return { projectId: session.projectId, sessionId: session.id }
  }, sessionId)
  await expect
    .poll(
      async () =>
        page.evaluate(async ({ projectId, sessionId }) => {
          const projection = await window.api.acp.getPlanProjection(projectId, sessionId)
          return projection?.approval ?? null
        }, planTarget),
      { timeout: 60_000, intervals: [250, 500, 1_000, 2_000] }
    )
    .toBe('approved')
  const approvedPlan = await page.evaluate(
    async ({ projectId, sessionId }) => window.api.acp.getPlanProjection(projectId, sessionId),
    planTarget
  )
  expect(approvedPlan).toMatchObject({ approval: 'approved' })
  await writeFile(
    testInfo.outputPath('real-goal-plan.json'),
    JSON.stringify(approvedPlan, null, 2),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('real-4-plan-approved.png'),
    fullPage: true
  })
  await waitForAgentMessage(
    page,
    sessionId,
    '(content) => content.includes("REAL_GOAL_DONE")',
    900_000
  )
  await waitForSessionIdle(page, sessionId)
  await waitForArtifact(page, 'real-goal-note.md', 120_000)
  const artifactEvidence = await readArtifactEvidence(page, 'real-goal-note.md')
  expect(artifactEvidence.content).toContain('GOAL_EVIDENCE=VERIFIED')
  expect(artifactEvidence.content.trim()).toBe('GOAL_EVIDENCE=VERIFIED')
  expect(artifactEvidence.artifact.sha256).toBe(
    createHash('sha256').update(artifactEvidence.content).digest('hex')
  )

  const activeGoal = await page.evaluate(async (id) => {
    const loaded = await window.api.sessions.loadAll()
    return loaded.sessions.find((session) => session.id === id)?.goal
  }, sessionId)
  expect(activeGoal).toMatchObject({ objective, successCriteria, status: 'active' })

  await sendPrompt(
    page,
    'REAL_GOAL_SECOND_TURN. This is a simple acknowledgement; do not create a plan. Reply exactly REAL_GOAL_SECOND_DONE and nothing else.'
  )
  await waitForAgentMessageApprovingPlans(
    page,
    sessionId,
    '(content) => content.includes("REAL_GOAL_SECOND_DONE")',
    300_000
  )
  await waitForSessionIdle(page, sessionId)
  const goalAfterSecondTurn = await page.evaluate(async (id) => {
    const loaded = await window.api.sessions.loadAll()
    return loaded.sessions.find((session) => session.id === id)?.goal
  }, sessionId)
  expect(goalAfterSecondTurn).toMatchObject({ objective, status: 'active' })

  await page.getByTestId('composer-goal-mode-chip').click()
  await page.getByTestId('goal-complete').click()
  await expect(page.getByTestId('goal-completion-check')).toBeVisible()
  await page
    .getByTestId('goal-evidence-0')
    .fill('The registered artifact is present in Session artifact metadata.')
  await page
    .getByTestId('goal-evidence-1')
    .fill('The artifact preview contains GOAL_EVIDENCE=VERIFIED.')
  await page.getByTestId('goal-confirm-completion').click()
  await expect
    .poll(async () =>
      page.evaluate(async (id) => {
        const loaded = await window.api.sessions.loadAll()
        return loaded.sessions.find((session) => session.id === id)?.goal?.status
      }, sessionId)
    )
    .toBe('completed')

  const completedGoal = await page.evaluate(async (id) => {
    const loaded = await window.api.sessions.loadAll()
    return loaded.sessions.find((session) => session.id === id)?.goal
  }, sessionId)
  expect(completedGoal?.completion?.criteria).toHaveLength(2)
  expect(JSON.stringify(completedGoal?.completion)).toMatch(/GOAL_EVIDENCE=VERIFIED/iu)

  await writeFile(testInfo.outputPath('real-goal-note.md'), artifactEvidence.content, 'utf8')
  await writeFile(
    testInfo.outputPath('real-goal-provenance.json'),
    JSON.stringify(artifactEvidence.provenance, null, 2),
    'utf8'
  )

  await writeFile(
    testInfo.outputPath('real-goal-evidence.json'),
    JSON.stringify(
      {
        sessionId,
        artifact: artifactEvidence.artifact,
        goalAfterSecondTurn,
        completedGoal,
        usage: await page.evaluate(() => window.api.sessions.loadUsage())
      },
      null,
      2
    ),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('real-4-goal-completed.png'),
    fullPage: true
  })
})

test('REAL-5 independent paired analysis matches an external SciPy recomputation', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.skip(!notebookPythonReady || !notebookPythonBin, 'Requires the real Python interpreter.')
  test.setTimeout(1_500_000)

  const before = [150, 142, 166, 158, 149, 171, 137, 160, 155]
  const after = [143, 139, 158, 151, 144, 165, 134, 152, 149]
  const expected = independentlyComputePairedResult(notebookPythonBin!, before, after)
  expect(expected.n).toBe(9)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  const environmentId = await configureLiveNotebook(page, notebookPythonBin!)
  await createProjectViaUi(page, 'REAL-5 independent paired analysis 2026-11-04')

  await page
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles({
      name: 'paired-before-after.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'subject,before,after',
          ...before.map((value, index) => `S${index + 1},${value},${after[index]}`),
          ''
        ].join('\n')
      )
    })
  await expect(
    page.getByRole('button', { name: 'Remove attachment paired-before-after.csv' })
  ).toBeVisible()

  await sendPrompt(
    page,
    [
      'REAL_INDEPENDENT_TASK. Use the attached paired-before-after.csv and real Python Notebook execution only.',
      `Use the enabled Python Notebook environment ${environmentId}; do not use Shell and do not hand-calculate.`,
      'Read the attached CSV with pandas. Compute after-minus-before for every subject and run a two-sided paired t test with scipy.stats.ttest_rel.',
      'Create a Markdown artifact named real-independent-paired-analysis.md.',
      'The artifact must state that the data are synthetic, name the executed method as scipy.stats.ttest_rel, list every per-row difference, and report n, mean_difference, t, df, and p to six decimal places.',
      'Include exactly one machine-readable line in the form RESULT_JSON={"n":...,"mean_difference":...,"t":...,"df":...,"p":...}',
      'End the reply with REAL_INDEPENDENT_DONE.'
    ].join(' ')
  )

  const sessionId = await waitForPromptSession(page, 'REAL_INDEPENDENT_TASK')
  await waitForAgentMessage(
    page,
    sessionId,
    '(content) => content.includes("REAL_INDEPENDENT_DONE")',
    900_000
  )
  await waitForSessionIdle(page, sessionId)
  await waitForArtifact(page, 'real-independent-paired-analysis.md', 120_000)
  const evidence = await readArtifactEvidence(page, 'real-independent-paired-analysis.md')
  const resultMatch = evidence.content.match(/RESULT_JSON\s*=\s*(\{[^\n}]+\})/u)
  expect(resultMatch, 'The artifact must contain one RESULT_JSON line.').not.toBeNull()
  const reported = JSON.parse(resultMatch![1]) as PairedResult

  expect(reported.n).toBe(expected.n)
  expect(reported.df).toBe(expected.df)
  expect(Math.abs(reported.mean_difference - expected.mean_difference)).toBeLessThan(1e-6)
  expect(Math.abs(reported.t - expected.t)).toBeLessThan(1e-6)
  expect(Math.abs(reported.p - expected.p)).toBeLessThan(1e-6)
  expect(evidence.content).toMatch(/synthetic|合成/iu)
  for (const difference of expected.differences) {
    expect(evidence.content).toContain(String(difference))
  }
  expect(evidence.artifact.sha256).toBe(createHash('sha256').update(evidence.content).digest('hex'))

  const provenance = evidence.provenance as {
    messages?: {
      activities?: Array<{
        title?: string
        rawInput?: { code?: string }
        rawOutput?: { output?: string }
      }>
    }
  }
  const notebookExecutions =
    provenance.messages?.activities?.filter(
      (activity) => activity.title === 'open_science_notebook_notebook_execute'
    ) ?? []
  expect(notebookExecutions.length).toBeGreaterThan(0)
  const successfulNotebookExecutions = notebookExecutions.filter((activity) => {
    try {
      const status = (JSON.parse(activity.rawOutput?.output ?? '{}') as { status?: string }).status
      return status === 'completed' || status === 'succeeded'
    } catch {
      return false
    }
  })
  expect(successfulNotebookExecutions.length).toBeGreaterThan(0)
  const executedNotebookCode = successfulNotebookExecutions
    .map((activity) => activity.rawInput?.code ?? '')
    .join('\n')
  expect(executedNotebookCode).toMatch(/scipy(?:\.stats)?\.ttest_rel|ttest_rel/iu)
  expect(evidence.content).toMatch(/scipy|ttest_rel|配对\s*t\s*检验|paired\s*t/iu)

  await writeFile(
    testInfo.outputPath('real-independent-paired-analysis.md'),
    evidence.content,
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('real-independent-provenance.json'),
    JSON.stringify(evidence.provenance, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('real-independent-notebook-activities.json'),
    JSON.stringify(notebookExecutions, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('real-independent-expected.json'),
    JSON.stringify({ before, after, expected }, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('real-independent-usage.json'),
    JSON.stringify(await page.evaluate(() => window.api.sessions.loadUsage()), null, 2),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('real-5-independent-paired-analysis.png'),
    fullPage: true
  })
})

test('REAL-6 new-user natural-language research produces an explained report', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.skip(!notebookPythonReady || !notebookPythonBin, 'Requires the real Python interpreter.')
  test.setTimeout(1_500_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  await configureLiveNotebook(page, notebookPythonBin!)
  await createProjectViaUi(page, 'REAL-6 new-user natural-language research 2026-11-04')

  const before = [132, 145, 138, 150, 142, 136, 149, 141, 137]
  const after = [128, 139, 134, 143, 138, 132, 141, 135, 131]
  await page
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles({
      name: 'blood-pressure-before-after.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'subject,before_mmHg,after_mmHg',
          ...before.map((value, index) => `P${index + 1},${value},${after[index]}`),
          ''
        ].join('\n')
      )
    })
  await expect(
    page.getByRole('button', { name: 'Remove attachment blood-pressure-before-after.csv' })
  ).toBeVisible()

  await sendPrompt(
    page,
    [
      '这是我做的一个 9 人治疗前后收缩压小样本，数据是合成的演示数据，文件已附上。',
      '我不确定该用哪种统计方法。请帮我看治疗前后有没有变化，检查方法前提，并生成一份中文、可复核、我能看懂的简短报告；',
      '说明你用了什么方法、为什么、主要结果、局限，以及我下一步该核对什么。不要编造结果，数据不足就直说。'
    ].join(' ')
  )

  const sessionId = await waitForPromptSession(page, '治疗前后收缩压小样本')
  await waitForFirstArtifactWithApprovals(page, sessionId, 900_000)
  await waitForSessionIdle(page, sessionId)
  const reportName = await page.evaluate(async (id) => {
    const loaded = await window.api.sessions.loadAll()
    const session = loaded.sessions.find((candidate) => candidate.id === id)
    return session?.artifacts?.find((artifact) => /\.(?:md|markdown)$/iu.test(artifact.name ?? ''))
      ?.name
  }, sessionId)
  expect(reportName, 'The final report must be a Markdown artifact').toBeTruthy()
  const evidence = await readArtifactEvidence(page, reportName!)

  expect(evidence.content).toMatch(/合成|synthetic/iu)
  expect(evidence.content).toMatch(/\b9\b/u)
  expect(evidence.content).toMatch(/配对|paired|Wilcoxon|符号秩/iu)
  expect(evidence.content).toMatch(/正态|假设|Shapiro/iu)
  // Reports may emphasize the test statistic as Markdown (*p* / **p**) before the value.
  expect(evidence.content).toMatch(/p\*{0,2}\s*(?:值|value|[=<≤])/iu)
  expect(evidence.content).toMatch(/局限|限制|limitation/iu)
  expect(evidence.content).toMatch(/复核|复现|可重复|reproduc/iu)
  expect(evidence.content).toMatch(/141\.1/iu)
  expect(evidence.content).toMatch(/135\.(?:67|7|6)/iu)
  expect(evidence.content).toMatch(/(?:5\.44|5\.4\b)/iu)
  expect(evidence.content).toMatch(
    /(?:(?:4\.69|4\.7)\s*(?:e-?0?6|×\s*10⁻⁶)|0\.00000(?:47|5))/iu
  )
  expect(evidence.content).toMatch(/0\.0039/iu)
  expect(evidence.content).toMatch(/10\.82/iu)
  expect(evidence.content).toMatch(/95%\s*CI/iu)
  expect(evidence.content).toMatch(/(?:9\s*\/\s*9|9\s*(?:人|例)[\s\S]{0,24}(?:全部|均))/iu)
  const skewness = evidence.content.match(/(?:偏度|skewness)\s*[=:：]?\s*[-−]?(\d+(?:\.\d+)?)/iu)
  if (skewness) {
    expect(Number(skewness[1])).toBeGreaterThanOrEqual(0.3)
    expect(Number(skewness[1])).toBeLessThanOrEqual(0.46)
  }
  const excessKurtosis = evidence.content.match(
    /(?:超额峰度|excess\s+kurtosis)\s*[=:：]?\s*[-−]?(\d+(?:\.\d+)?)/iu
  )
  if (excessKurtosis) {
    expect(Number(excessKurtosis[1])).toBeGreaterThanOrEqual(1.14)
    expect(Number(excessKurtosis[1])).toBeLessThanOrEqual(1.22)
  }
  expect(evidence.artifact.sha256).toBe(createHash('sha256').update(evidence.content).digest('hex'))

  const provenance = evidence.provenance as {
    messages?: {
      activities?: Array<{ title?: string; rawOutput?: { output?: string } }>
    }
  }
  const notebookExecutions =
    provenance.messages?.activities?.filter(
      (activity) => activity.title === 'open_science_notebook_notebook_execute'
    ) ?? []
  expect(notebookExecutions.length).toBeGreaterThan(0)
  expect(
    notebookExecutions.some((activity) => {
      try {
        const status = (JSON.parse(activity.rawOutput?.output ?? '{}') as { status?: string })
          .status
        return status === 'completed' || status === 'succeeded'
      } catch {
        return false
      }
    })
  ).toBe(true)

  await writeFile(testInfo.outputPath('new-user-report.md'), evidence.content, 'utf8')
  await writeFile(
    testInfo.outputPath('new-user-report-evidence.json'),
    JSON.stringify(evidence, null, 2),
    'utf8'
  )
  const toolGroup = page.locator('[data-testid="tool-group"]').first()
  if ((await toolGroup.count()) > 0) {
    await expect(toolGroup.locator('[data-testid="tool-group-header"]')).not.toContainText(
      /\bfailed\b/iu
    )
    await expect(toolGroup.locator('.text-danger-000')).toHaveCount(0)
    await toolGroup.scrollIntoViewIfNeeded()
    await toolGroup.screenshot({
      path: testInfo.outputPath('real-6-tool-group.png')
    })
  }
  await page.screenshot({
    path: testInfo.outputPath('real-6-new-user-report.png'),
    fullPage: true
  })
})

test('REAL-7 paired RNA-seq differential expression produces an auditable report and figure', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.skip(!notebookPythonReady || !notebookPythonBin, 'Requires the real Python interpreter.')
  test.setTimeout(1_800_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  const environmentId = await configureLiveNotebook(page, notebookPythonBin!)
  await createProjectViaUi(page, 'REAL-7 paired RNA-seq 2026-11-04')

  await page
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles({
      name: 'paired-rnaseq-counts.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(PAIRED_RNASEQ_CSV, 'utf8')
    })
  await expect(
    page.getByRole('button', { name: 'Remove attachment paired-rnaseq-counts.csv' })
  ).toBeVisible()

  await sendPrompt(
    page,
    [
      'REAL_RNA_SEQ_TASK。附件是一份合成的配对 RNA-seq 原始计数矩阵（16 个样本、8 名供体，每人 vehicle/treatment 成对）。',
      '报告标题下必须明确标注：“数据性质：合成演示数据，仅用于方法演示，不构成生物学或临床结论。”',
      '请做面向论文的探索性差异表达分析。先用真实 Python Notebook 检查每样本文库大小和归一化；考虑同供体配对；选择合适的方法并明确写出前提。',
      '做多重检验校正，报告效应量、显著基因和 QC/结果图；区分稳健结论与仅探索性的信号。不要预设显著基因，也不得编造数值。',
      `使用已启用的 Python Notebook 环境 ${environmentId}；不得用 Shell 代替 Notebook，也不要调用 read/edit/list 等文件工具访问工作区外路径。若没有 pandas/scipy/statsmodels，请用 Python 标准库实现公式，不要安装第三方包。`,
      '中位数比值法必须使用标准中位数定义；G1–G10 共 10 个基因时，取排序后第 5、6 个比值的平均值，不得只取其中一个。',
      '方法部分必须完整写出可复算的效应量公式：log2FC_g = (1/8) Σ_d [log2(归一化 treatment_{d,g}+1) − log2(归一化 vehicle_{d,g}+1)]；不得使用无意义的占位符。',
      '至少生成一个由真实计算结果驱动的 SVG 图（火山图或配对热图，标出关键基因）。',
      '创建中文 Markdown 报告 paired-rnaseq-report.md、单独图形 paired-rnaseq-results.svg，以及机读结果 paired-rnaseq-results.csv。CSV 表头固定为 gene,log2FC,p_value,fdr，并包含 G1–G10 全部十行。',
      '报告必须包含：数据与配对设计、归一化与文库大小检查、统计方法和前提、多重校正、全部 10 个基因的 log2FC/检验结果/FDR（或足以复算的等价信息）、结果解释、图形、局限和下一步核对。',
      '最后一条回复写 REAL_RNASEQ_DONE。'
    ].join(' ')
  )

  const sessionId = await waitForPromptSession(page, 'REAL_RNA_SEQ_TASK')
  const deliverables = await waitForResearchDeliverables(page, sessionId, 1_500_000)
  expect(deliverables.reportName).toBe('paired-rnaseq-report.md')
  expect(
    deliverables.figureNames.some((name) => /\.svg$/iu.test(name)),
    'The RNA-seq result must include an SVG figure artifact'
  ).toBe(true)

  const report = await readArtifactEvidence(page, 'paired-rnaseq-report.md')
  const figureName = deliverables.figureNames.find((name) => /\.svg$/iu.test(name))!
  const figure = await readArtifactEvidence(page, figureName)
  const resultsCsvName = deliverables.artifactNames.find((name) =>
    /paired-rnaseq-results\.csv$/iu.test(name)
  )
  expect(
    resultsCsvName,
    'The RNA-seq result must include a machine-readable results CSV'
  ).toBeTruthy()
  const resultsEvidence = await readArtifactEvidence(page, resultsCsvName!)

  expect(report.content).toMatch(/合成|synthetic/iu)
  expect(report.content).toMatch(/配对|paired|供体|donor/iu)
  expect(report.content).toMatch(/CPM|文库|library\s*size|归一化|normaliz/iu)
  expect(report.content).toMatch(/FDR|Benjamini|BH|多重(?:检验|比较)校正/iu)
  expect(report.content).toMatch(/局限|限制|limitation/iu)
  expect(report.content).toMatch(/复核|复现|复算|核对|核查|验证|校验|可重复|reproduc|verif/iu)
  for (let gene = 1; gene <= 10; gene += 1) {
    expect(report.content).toMatch(new RegExp(`\\bG${gene}\\b`, 'u'))
  }
  expect(report.content).toMatch(
    /G2[\s\S]{0,160}(?:上调|up-?regulated)|(?:上调|up-?regulated)[\s\S]{0,160}G2/iu
  )
  expect(report.content).toMatch(
    /G4[\s\S]{0,160}(?:下调|down-?regulated)|(?:下调|down-?regulated)[\s\S]{0,160}G4/iu
  )
  expect(report.content).toMatch(new RegExp(RegExp.escape(figureName), 'iu'))

  const lines = resultsEvidence.content.trim().split(/\r?\n/u)
  const headers = lines[0]
    .replace(/^\uFEFF/u, '')
    .split(',')
    .map((header) => header.trim().toLowerCase())
  expect(headers).toEqual(['gene', 'log2fc', 'p_value', 'fdr'])
  const resultRows = lines.slice(1).map((line) => {
    const values = line.split(',')
    return Object.fromEntries(headers.map((header, index) => [header, values[index]?.trim()]))
  })
  const geneRow = (gene: string): Record<string, string> | undefined =>
    resultRows.find((row) => row.gene === gene)
  for (let gene = 1; gene <= 10; gene += 1) {
    expect(geneRow(`G${gene}`), `Missing RNA-seq result row G${gene}`).toBeDefined()
  }
  const g1 = geneRow('G1')!
  const g2 = geneRow('G2')!
  const g4 = geneRow('G4')!
  expect(Number(g1.log2fc)).toBeGreaterThan(0.8)
  expect(Number(g1.log2fc)).toBeLessThan(1.6)
  expect(Number(g2.log2fc)).toBeGreaterThan(0.9)
  expect(Number(g2.log2fc)).toBeLessThan(1.6)
  expect(Number(g4.log2fc)).toBeLessThan(-1.2)
  expect(Number(g4.log2fc)).toBeGreaterThan(-2.2)
  expect(Number(g2.fdr)).toBeGreaterThan(0)
  expect(Number(g2.fdr)).toBeLessThanOrEqual(0.05)
  expect(Number(g4.fdr)).toBeGreaterThan(0)
  expect(Number(g4.fdr)).toBeLessThanOrEqual(0.05)

  expect(figure.content).toMatch(/<svg|viewBox=/iu)
  expect(figure.content).toMatch(/\bG2\b/u)
  expect(figure.content).toMatch(/\bG4\b/u)
  expect(report.artifact.sha256).toBe(createHash('sha256').update(report.content).digest('hex'))
  expect(figure.artifact.sha256).toBe(createHash('sha256').update(figure.content).digest('hex'))
  expectCompletedNotebookExecution(report.provenance)

  await writeFile(testInfo.outputPath('paired-rnaseq-counts.csv'), PAIRED_RNASEQ_CSV, 'utf8')
  await writeFile(testInfo.outputPath('paired-rnaseq-report.md'), report.content, 'utf8')
  await writeFile(testInfo.outputPath(figureName), figure.content, 'utf8')
  await writeFile(testInfo.outputPath(resultsCsvName!), resultsEvidence.content, 'utf8')
  await writeFile(
    testInfo.outputPath('paired-rnaseq-evidence.json'),
    JSON.stringify({ report, figure, resultsCsv: resultsEvidence }, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('paired-rnaseq-provenance.json'),
    JSON.stringify(report.provenance, null, 2),
    'utf8'
  )
  await assertCleanProcessBar(page, testInfo.outputPath('real-7-tool-group.png'))
  await page.screenshot({
    path: testInfo.outputPath('real-7-rnaseq-report.png'),
    fullPage: true
  })
})

test('REAL-8 random-effects meta-analysis produces an auditable report and forest plot', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  test.skip(!notebookPythonReady || !notebookPythonBin, 'Requires the real Python interpreter.')
  test.setTimeout(1_800_000)

  const page = await openSignedInLivePage(app)
  await setTestArtifactDiskBudget(app)
  const environmentId = await configureLiveNotebook(page, notebookPythonBin!)
  await createProjectViaUi(page, 'REAL-8 random-effects meta-analysis 2026-11-04')

  await page
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles({
      name: 'binary-outcome-studies.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(META_ANALYSIS_CSV, 'utf8')
    })
  await expect(
    page.getByRole('button', { name: 'Remove attachment binary-outcome-studies.csv' })
  ).toBeVisible()

  await sendPrompt(
    page,
    [
      'REAL_META_TASK。附件是 6 项研究的合成演示二分类结局数据。',
      '报告标题下必须明确标注：“数据性质：合成演示数据，仅用于方法演示，不构成临床证据。”',
      '请做可复现的荟萃分析：结局使用风险比 RR；对零事件研究使用 Haldane-Anscombe 校正（四格各加 0.5，并以校正后的两组格子总数作分母）；以 DerSimonian-Laird 随机效应模型为主分析。',
      `使用已启用的 Python Notebook 环境 ${environmentId} 做真实计算，不得用 Shell 代替，也不要手算后编造。若缺少科学计算包，请用 Python 标准库实现公式，不要安装第三方包。所有读取与写文件操作只用 Notebook 与 write_artifact_file，不要调用 read/edit/list，也不要尝试访问工作区外路径。`,
      '报告每项研究的 logRR、SE 和 RR；固定效应作为敏感性分析；报告 Cochran Q、Q 的 p 值、I²、tau²、随机效应合并 RR、95% CI 和 p 值。',
      '逐一剔除每项研究做 leave-one-out 随机效应敏感性分析，并根据真实结果生成独立的 SVG 森林图。',
      '创建中文 Markdown 报告 meta-analysis-report.md 和图形 meta-analysis-forest.svg。',
      '报告必须写明方法、零事件处理（列出 D 的原始四格、校正后四格、实际分母、RR 和 SE，并保证文本与计算一致）、异质性判断、随机效应与固定效应差异、leave-one-out、局限与下一步核对；不得把跨过 1 的区间说成已证实有效。',
      '最后一条回复写 REAL_META_DONE。'
    ].join(' ')
  )

  const sessionId = await waitForPromptSession(page, 'REAL_META_TASK')
  const deliverables = await waitForResearchDeliverables(page, sessionId, 1_500_000)
  expect(deliverables.reportName).toBe('meta-analysis-report.md')
  expect(
    deliverables.figureNames.some((name) => /\.svg$/iu.test(name)),
    'The meta-analysis must include an SVG forest plot artifact'
  ).toBe(true)

  const report = await readArtifactEvidence(page, 'meta-analysis-report.md')
  const figureName = deliverables.figureNames.find((name) => /\.svg$/iu.test(name))!
  const figure = await readArtifactEvidence(page, figureName)

  expect(report.content).toMatch(/合成|演示|synthetic/iu)
  expect(report.content).toMatch(/风险比|risk\s*ratio|\bRR\b/iu)
  expect(report.content).toMatch(/DerSimonian|DL|随机效应|random[- ]effects?/iu)
  expect(report.content).toMatch(/0\.5|零事件|zero[- ]event|连续性校正|continuity/iu)
  expect(report.content).toMatch(/leave[- ]one[- ]out|留一|逐一剔除/iu)
  expect(report.content).toMatch(/局限|限制|limitation/iu)
  expect(report.content).toMatch(/复核|复现|复算|核对|核查|可重复|reproduc|verif/iu)
  expect(report.content).toMatch(new RegExp(RegExp.escape(figureName), 'iu'))

  expect(report.content).toMatch(/\b0\.65\d?/u)
  expect(report.content).toMatch(/\b0\.3[01]\d?/u)
  expect(report.content).toMatch(/\b1\.3[2-5]\d?/u)
  expect(report.content).toMatch(/(?:74\.[5-7]|0\.746)/u)
  expect(report.content).toMatch(/\b0\.51\d?/u)
  expect(report.content).toMatch(/\b19\.7\d?/u)
  expect(report.content).toMatch(/\b0\.0014\d?/u)
  expect(report.content).toMatch(/\b0\.90\d?/u)
  const metaRowValues = (study: string): number[] => {
    const rows = report.content
      .split(/\r?\n/u)
      .filter((line) => new RegExp(`^\\|\\s*${study}(?:\\s|\\*|\\|)`, 'u').test(line))
    const row = rows.find((line) => /-2\.04|0\.129/u.test(line)) ?? rows[0]
    return (row?.match(/[-−]?\d+(?:\.\d+)?/gu) ?? []).map((token) =>
      Number(token.replace('−', '-'))
    )
  }
  const studyD = metaRowValues('D')
  expect(studyD.some((value) => value >= 0.128 && value <= 0.13)).toBe(true)
  expect(studyD.some((value) => value >= -2.05 && value <= -2.04)).toBe(true)
  expect(studyD.some((value) => value >= 1.46 && value <= 1.48)).toBe(true)
  expect(report.content).toMatch(
    /跨(?:越|过)?\s*1|包含\s*1|包括\s*1|无统计学意义|not (?:statistically )?significant/iu
  )

  expect(figure.content).toMatch(/<svg|viewBox=/iu)
  for (const study of ['A', 'B', 'C', 'D', 'E', 'F']) {
    expect(figure.content).toMatch(new RegExp(`>\\s*${study}\\s*<`, 'u'))
  }
  expect(report.artifact.sha256).toBe(createHash('sha256').update(report.content).digest('hex'))
  expect(figure.artifact.sha256).toBe(createHash('sha256').update(figure.content).digest('hex'))
  expectCompletedNotebookExecution(report.provenance)

  await writeFile(testInfo.outputPath('binary-outcome-studies.csv'), META_ANALYSIS_CSV, 'utf8')
  await writeFile(testInfo.outputPath('meta-analysis-report.md'), report.content, 'utf8')
  await writeFile(testInfo.outputPath(figureName), figure.content, 'utf8')
  await writeFile(
    testInfo.outputPath('meta-analysis-evidence.json'),
    JSON.stringify({ report, figure }, null, 2),
    'utf8'
  )
  await writeFile(
    testInfo.outputPath('meta-analysis-provenance.json'),
    JSON.stringify(report.provenance, null, 2),
    'utf8'
  )
  await assertCleanProcessBar(page, testInfo.outputPath('real-8-tool-group.png'))
  await page.screenshot({
    path: testInfo.outputPath('real-8-meta-analysis-report.png'),
    fullPage: true
  })
})
