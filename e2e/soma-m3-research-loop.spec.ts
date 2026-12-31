import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import type { PersistedChatSession } from '../src/shared/session-persistence'
import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import {
  activateSomaAccountForTest,
  prepareSomaAccountForTest
} from './fixtures/soma-account-service'

const RESEARCH_PROMPT = 'Run the M3 evidence and measurements research loop.'

const createSomaProject = async (page: Page, name: string): Promise<string> => {
  const before = await page.evaluate(async () =>
    (await window.api.projects.list()).map((project) => project.id)
  )
  await createProjectViaUi(page, name)
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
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

const registerPython = async (page: Page): Promise<string> => {
  const pythonPath = execFileSync(
    process.platform === 'win32' ? 'python' : 'python3',
    ['-c', 'import sys; print(sys.executable)'],
    { encoding: 'utf8' }
  ).trim()
  await page.evaluate(async (path) => {
    await window.api.runtime.registerInterpreter('python', path)
    const { python } = await window.api.runtime.listEnvironments()
    const runtime = python.find((entry) => entry.envId === path || entry.interpreterPath === path)
    if (!runtime) throw new Error('The research interpreter was not registered.')
    await window.api.runtime.setEnvironmentEnabled('python', runtime.envId, true)
  }, pythonPath)
  return pythonPath
}

const addSkill = async (page: Page, query: string, skillId: string): Promise<void> => {
  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-add-skill').click()
  const popup = page.getByRole('listbox', { name: 'Skill suggestions' })
  await page.getByLabel('Search skills to add').fill(query)
  await popup.getByRole('option').first().click()
  await expect(
    page.locator('[data-mention-type="skill"][data-skill-id="' + skillId + '"]')
  ).toBeVisible()
}

const setPubMedEnabled = async (page: Page, enabled: boolean): Promise<void> => {
  await page.evaluate(
    ({ nextEnabled }) =>
      window.api.settings.setConnectorEnabled({ id: 'pubmed', enabled: nextEnabled }),
    { nextEnabled: enabled }
  )
}

const ensurePubMedEnabled = (page: Page): Promise<void> => setPubMedEnabled(page, true)

const readSession = (page: Page, projectId: string): Promise<PersistedChatSession | undefined> =>
  page.evaluate(
    async (id) =>
      (await window.api.sessions.loadAll()).sessions.find((session) => session.projectId === id),
    projectId
  )

test('M3 completes a real Connector, Notebook, Artifact, Provenance, and restart loop', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  await prepareSomaAccountForTest(app)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  await activateSomaAccountForTest(app)
  const pythonPath = await registerPython(page)
  const projectName = 'M3 evidence and measurements'
  const projectId = await createSomaProject(page, projectName)

  await addSkill(page, '文献综述', 'literature-review')
  await addSkill(page, '论文叙事', 'paper-narrative')
  await expect(page.locator('[data-mention-type="skill"]')).toHaveCount(2)
  await ensurePubMedEnabled(page)

  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: 'measurements.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('sample,value\nA,2\nB,4\nC,6\n')
  })
  await expect(
    page.getByRole('button', { name: 'Remove attachment measurements.csv' })
  ).toBeVisible()
  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(RESEARCH_PROMPT)
  await expect(page.locator('[data-mention-type="skill"]')).toHaveCount(2)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  await expect(page.getByText('Research analysis complete.', { exact: false })).toBeVisible({
    timeout: 180_000
  })
  await expect
    .poll(async () => (await readSession(page, projectId))?.status, { timeout: 30_000 })
    .toBe('idle')
  const session = await readSession(page, projectId)
  if (!session) throw new Error('The research Session was not persisted.')
  expect(session.error).toBeUndefined()
  expect(session.title).toContain('Run the M3 evidence')
  expect(session.title).not.toContain('/文献综述')
  expect(session.title).not.toContain('/论文叙事')
  expect(session.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  expect(session.messages.filter((message) => message.role === 'agent')).toHaveLength(1)
  expect(session.artifacts).toHaveLength(1)
  const providerPrompts = await app.readFakeAgentPrompts()
  expect(providerPrompts).toHaveLength(1)
  expect(providerPrompts[0].prompt).toMatch(
    /Use the following skill\(s\) for this task: .*literature-review.*paper-narrative/is
  )

  const runs = await app.readNotebookFixtureRuns(projectId, session.id)
  const connectorRun = runs.find(
    (run) => run.kernelKind === 'repl' && run.script.includes('host.mcp("pubmed"')
  )
  const pythonRun = runs.find(
    (run) => run.kernelKind === 'python' && run.script.includes('statistics.mean')
  )
  expect(connectorRun).toMatchObject({ status: 'completed' })
  expect(pythonRun).toMatchObject({ status: 'completed' })
  expect(pythonRun?.text.stdout).toContain('Mean: 4.00')

  const artifact = session.artifacts![0]
  expect(artifact.sha256).toMatch(/^[a-f0-9]{64}$/u)
  expect(artifact.artifactId).toEqual(expect.any(String))
  const readArtifactContent = (
    target: Page = page
  ): Promise<{
    content: string
    size: number
    truncated: boolean
    sha256: string
  }> =>
    target.evaluate(
      async ({ projectId, sessionId, artifact }) => {
        const preview = await window.api.artifacts.readPreview({
          path: artifact.path,
          projectId,
          sessionId,
          fileId: artifact.artifactId!,
          versionId: artifact.versionId,
          maxBytes: 1_000_000,
          encoding: 'utf8'
        })
        const digest = await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(preview.content)
        )
        return {
          content: preview.content,
          size: preview.size,
          truncated: preview.truncated,
          sha256: [...new Uint8Array(digest)]
            .map((byte) => byte.toString(16).padStart(2, '0'))
            .join('')
        }
      },
      { projectId, sessionId: session.id, artifact }
    )
  const artifactContent = await readArtifactContent()
  expect(artifactContent.truncated).toBe(false)
  expect(artifactContent.content).toContain('Samples: 3')
  expect(artifactContent.content).toContain('Mean: 4.00')
  expect(artifactContent.content).toMatch(/PubMed PMID:\s*\d{7,9}/u)
  expect(artifactContent.content).toMatch(/Title:\s*\S+/u)
  expect(artifactContent.content).toMatch(/Journal:\s*\S+/u)
  expect(artifactContent.content).toMatch(/DOI:\s*(?:10\.\d{4,9}\/\S+|Not indexed)/u)
  expect(artifactContent.sha256).toBe(artifact.sha256)
  const provenanceRequest = {
    projectId,
    appSessionId: session.id,
    artifactId: artifact.artifactId!,
    versionId: artifact.versionId!
  }
  const readProvenance = (): Promise<unknown> =>
    page.evaluate(
      (request) => window.api.artifacts.getVersionProvenance(request),
      provenanceRequest
    )
  await expect.poll(readProvenance, { timeout: 30_000 }).toMatchObject({
    contentStatus: { state: 'available' },
    evidence: {
      producer: {
        state: 'available',
        producer_run_id: pythonRun?.runId
      }
    }
  })
  const messageProvenance = await page.evaluate(
    (request) => window.api.artifacts.getVersionMessages(request),
    provenanceRequest
  )
  if (!('messages' in messageProvenance) || messageProvenance.messages.state !== 'available') {
    throw new Error('Provenance messages unavailable.')
  }
  const toolTitles = messageProvenance.messages.activities.map((activity) => activity.title)
  expect(toolTitles.join('\n')).toMatch(/repl_execute|notebook_execute/)
  expect(toolTitles.join('\n')).toMatch(/write_artifact_file/)
  const researchActivities = messageProvenance.messages.activities.filter((activity) =>
    /repl_execute|notebook_execute|write_artifact_file/.test(activity.title)
  )
  expect(researchActivities.length).toBeGreaterThanOrEqual(3)
  expect(researchActivities.map((activity) => activity.status)).toEqual(
    researchActivities.map(() => 'completed')
  )
  const researchActivityTitles = researchActivities.map((activity) => activity.title)

  await page
    .getByRole('button', { name: 'Preview generated file research-results.md', exact: true })
    .click()
  const preview = page.getByRole('tabpanel').filter({
    has: page.getByRole('button', { name: 'Close preview of research-results.md' })
  })
  await expect(preview).toContainText('Samples: 3')
  await expect(preview).toContainText('Mean: 4.00')
  await expect(preview).toContainText('PubMed PMID:')
  await expect(preview).toContainText('Title:')
  const fileActions = page.getByRole('button', {
    name: 'File actions for research-results.md',
    exact: true
  })
  await expect(fileActions).toBeVisible()
  await fileActions.click()
  const provenanceMenuItem = page.getByRole('menuitem', { name: 'Provenance', exact: true })
  await expect(provenanceMenuItem).toBeVisible()
  await provenanceMenuItem.click()
  const provenancePanel = page.locator('[data-testid="artifact-provenance"]')
  await expect(provenancePanel.getByLabel('Loading Provenance')).toBeHidden({
    timeout: 30_000
  })
  await expect(provenancePanel).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('m3-research-artifact.png')
  })
  await provenancePanel.getByRole('button', { name: 'Close Provenance' }).click()
  await writeFile(
    testInfo.outputPath('m3-evidence.json'),
    JSON.stringify(
      {
        projectId,
        sessionId: session.id,
        pythonPath,
        connectorRunId: connectorRun?.runId,
        notebookRunId: pythonRun?.runId,
        artifact: {
          id: artifact.id,
          versionId: artifact.versionId,
          sha256: artifact.sha256
        }
      },
      null,
      2
    ),
    'utf8'
  )

  const restarted = await app.restart()
  const restoredNavigation = restarted.getByRole('navigation', { name: 'Soma navigation' })
  const restoredProjectRow = restoredNavigation.locator(`[data-project-id="${projectId}"]`)
  const restoredProject = restoredProjectRow.getByRole('button', {
    name: projectName,
    exact: true
  })
  await expect(restoredProject).toBeVisible({ timeout: 60_000 })
  if ((await restoredProject.getAttribute('aria-expanded')) !== 'true') {
    await restoredProject.click()
  }
  const restoredSessionButton = restoredProjectRow
    .locator('button[data-slot="session-open-button"]')
    .first()
  await expect(restoredSessionButton).toBeVisible({ timeout: 60_000 })
  await restoredSessionButton.click()
  await expect(restarted.getByText('Research analysis complete.', { exact: false })).toBeVisible({
    timeout: 60_000
  })
  const restored = await readSession(restarted, projectId)
  expect(restored?.title).toBe(session.title)
  expect(restoredSessionButton).toContainText('Run the M3 evidence')
  expect(restored?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  expect(restored?.messages.filter((message) => message.role === 'agent')).toHaveLength(1)
  expect(restored?.artifacts).toHaveLength(1)
  expect(restored?.artifacts?.[0]).toMatchObject({
    id: artifact.id,
    artifactId: artifact.artifactId,
    versionId: artifact.versionId,
    sha256: artifact.sha256
  })
  expect((await readArtifactContent(restarted)).sha256).toBe(artifact.sha256)
  const readRestoredProvenance = (): Promise<unknown> =>
    restarted.evaluate(
      (request) => window.api.artifacts.getVersionProvenance(request),
      provenanceRequest
    )
  await expect.poll(readRestoredProvenance, { timeout: 30_000 }).toMatchObject({
    contentStatus: { state: 'available' },
    evidence: {
      producer: {
        state: 'available',
        producer_run_id: pythonRun?.runId
      }
    }
  })
  const restoredMessageProvenance = await restarted.evaluate(
    (request) => window.api.artifacts.getVersionMessages(request),
    provenanceRequest
  )
  if (
    !('messages' in restoredMessageProvenance) ||
    restoredMessageProvenance.messages.state !== 'available'
  ) {
    throw new Error('Restored Provenance messages unavailable.')
  }
  expect(
    restoredMessageProvenance.messages.activities
      .filter((activity) =>
        /repl_execute|notebook_execute|write_artifact_file/.test(activity.title)
      )
      .map((activity) => activity.title)
  ).toEqual(researchActivityTitles)

  const isolatedProjectId = await restarted.evaluate(async () => {
    const project = await window.api.projects.create({
      name: 'M3 cross-project isolation control',
      description: ''
    })
    return project.id
  })
  const crossProjectProvenance = await restarted.evaluate(
    ({ request, projectId }) =>
      window.api.artifacts.getVersionProvenance({ ...request, projectId }),
    { request: provenanceRequest, projectId: isolatedProjectId }
  )
  expect(crossProjectProvenance).toMatchObject({
    failure: { kind: 'load-failed', message: expect.stringContaining('Artifact Version not found') }
  })
  expect(JSON.stringify(crossProjectProvenance)).not.toContain('Research evidence report')
  const crossProjectPreview = await restarted.evaluate(
    async ({ projectId, request, artifact }) => {
      try {
        await window.api.artifacts.readPreview({
          path: artifact.path,
          projectId,
          sessionId: request.appSessionId,
          fileId: artifact.artifactId!,
          versionId: artifact.versionId,
          maxBytes: 1_000_000,
          encoding: 'utf8'
        })
        return { result: 'allowed' }
      } catch (error) {
        return {
          result: 'rejected',
          message: error instanceof Error ? error.message : String(error)
        }
      }
    },
    { projectId: isolatedProjectId, request: provenanceRequest, artifact }
  )
  expect(crossProjectPreview.result).toBe('rejected')
  expect(crossProjectPreview.message).toMatch(
    /Managed Artifact was not found|Artifact Version not found/iu
  )
})

test('M3 blocks a Connector disabled after it was selected and creates no Artifact', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  await prepareSomaAccountForTest(app)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  await activateSomaAccountForTest(app)
  await registerPython(page)
  const projectName = 'M3 disabled Connector boundary'
  const projectId = await createSomaProject(page, projectName)

  await addSkill(page, '文献综述', 'literature-review')
  await addSkill(page, '论文叙事', 'paper-narrative')
  await setPubMedEnabled(page, false)
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: 'measurements.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('sample,value\nA,2\nB,4\nC,6\n')
  })
  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(RESEARCH_PROMPT)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const failure = page.getByText('E2E fixture failure:', { exact: false })
  await expect(failure).toBeVisible({ timeout: 120_000 })
  await expect(failure).toContainText(/Connector "pubmed" is disabled/iu)
  expect(await app.readFakeAgentPrompts()).toHaveLength(1)

  const session = await readSession(page, projectId)
  expect(session).toBeDefined()
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  expect(session?.artifacts ?? []).toHaveLength(0)
  await writeFile(
    testInfo.outputPath('m3-disabled-connector-evidence.json'),
    JSON.stringify(
      {
        projectId,
        sessionId: session?.id,
        promptCount: 1,
        artifactCount: session?.artifacts?.length ?? 0,
        error: 'Connector "pubmed" is disabled'
      },
      null,
      2
    ),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('m3-disabled-connector-boundary.png'),
    fullPage: true
  })
})
