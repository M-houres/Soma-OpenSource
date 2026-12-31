import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import {
  configureManagedDeepSeek,
  deepseekApiKey,
  deepseekLiveModel
} from './fixtures/live-deepseek'
import { createProjectViaUi } from './fixtures/project'

const ARTIFACT_NAME = 'auto-access-webfetch.md'
const EVIDENCE_ROOT = resolve('.scratch', 'w5-auto-tools')

type CapturedPermissionRequest = {
  requestId: string
  title: string
  providerToolName?: string
  isMcp?: boolean
  mcpIdentity?: string
  toolKind?: string
  optionNames: string[]
}

const approveFirstVisibleRequest = async (page: Page): Promise<void> => {
  const button = page
    .getByTestId('permission-card')
    .first()
    .getByTestId('permission-actions')
    .getByTestId('allow-primary')
  await expect(button).toBeEnabled({ timeout: 30_000 })
  await button.evaluate((element: HTMLButtonElement) => element.click())
}

test('Soma auto access still asks before a real WebFetch leaves the machine', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  test.setTimeout(900_000)

  let page = await configureManagedDeepSeek(app, deepseekApiKey, deepseekLiveModel)
  await page.evaluate(() => window.api.settings.setDefaultPermissionProfile({ profile: 'auto' }))
  page = await app.restart()
  await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
    timeout: 60_000
  })
  await createProjectViaUi(page, 'Auto access real tools')

  await page.evaluate(() => {
    const evidence: { permissionRequests: CapturedPermissionRequest[] } = {
      permissionRequests: []
    }
    Object.assign(window, { somaAutoAccessEvidence: evidence })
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

  const prompt = [
    'You must call your native webfetch tool first on exactly https://httpbin.org/uuid.',
    'Do not answer from memory and do not guess the UUID.',
    'Then create a Markdown artifact named auto-access-webfetch.md containing the exact uuid field returned by that fetch.',
    'Use the real tool. This call crosses the local trust boundary and must be approved.'
  ].join(' ')
  await page.getByRole('textbox', { name: 'Ask anything', exact: true }).fill(prompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const artifactButton = page.getByRole('button', {
    name: `Preview generated file ${ARTIFACT_NAME}`,
    exact: true
  })
  const permissionCard = page.getByTestId('permission-card').first()
  const firstSignal = await Promise.race([
    permissionCard.waitFor({ state: 'visible', timeout: 300_000 }).then(() => 'card' as const),
    artifactButton.waitFor({ state: 'visible', timeout: 300_000 }).then(() => 'artifact' as const)
  ]).catch(() => 'timeout' as const)
  if (firstSignal === 'artifact') {
    throw new Error('Auto access completed the WebFetch artifact without a permission card.')
  }
  if (firstSignal === 'timeout') {
    throw new Error('Timed out waiting for the auto-access permission card.')
  }
  await mkdir(EVIDENCE_ROOT, { recursive: true })
  await page.screenshot({ path: join(EVIDENCE_ROOT, 'auto-permission-card.png'), fullPage: true })
  const firstPermissionCardText = await permissionCard.innerText()

  let approvals = 0
  while (!(await artifactButton.isVisible().catch(() => false))) {
    if (approvals >= 12) throw new Error('The live auto turn exceeded 12 approval requests.')
    const visibleCard = page.getByTestId('permission-card').first()
    if (!(await visibleCard.isVisible().catch(() => false))) {
      await page.waitForTimeout(1_000)
      continue
    }
    approvals += 1
    await approveFirstVisibleRequest(page)
    await page.waitForTimeout(500)
  }
  await expect(artifactButton).toBeVisible({ timeout: 60_000 })
  expect(approvals).toBeGreaterThan(0)

  const captured = await page.evaluate(
    () =>
      (
        window as unknown as {
          somaAutoAccessEvidence: { permissionRequests: CapturedPermissionRequest[] }
        }
      ).somaAutoAccessEvidence
  )
  expect(captured.permissionRequests.length).toBeGreaterThan(0)
  expect(JSON.stringify(captured.permissionRequests)).toMatch(/webfetch|web fetch/iu)

  const session = await page.evaluate(async (artifactName) => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.artifacts?.some((artifact) => artifact.name === artifactName)
    )
  }, ARTIFACT_NAME)
  expect(session).toBeDefined()
  expect(session?.permissionProfile).toBe('auto')
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const artifact = session?.artifacts?.find((candidate) => candidate.name === ARTIFACT_NAME)
  if (!session || !artifact) throw new Error('The auto-access WebFetch artifact was not persisted.')

  const preview = await page.evaluate(
    async ({ projectId, sessionId, artifact }) =>
      window.api.artifacts.readPreview({
        path: artifact.path,
        projectId,
        sessionId,
        fileId: artifact.artifactId!,
        versionId: artifact.versionId,
        maxBytes: 1_000_000,
        encoding: 'utf8'
      }),
    { projectId: session.projectId, sessionId: session.id, artifact }
  )
  expect(preview.content).toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu)
  expect(createHash('sha256').update(preview.content).digest('hex')).toBe(artifact.sha256)

  const provenance = await page.evaluate(
    (request) => window.api.artifacts.getVersionMessages(request),
    {
      projectId: session.projectId,
      appSessionId: session.id,
      artifactId: artifact.artifactId!,
      versionId: artifact.versionId!
    }
  )
  if (!('messages' in provenance) || provenance.messages.state !== 'available') {
    throw new Error('The auto-access artifact has no readable Message provenance.')
  }
  expect(
    provenance.messages.activities.some((activity) => /httpbin\.org\/uuid/iu.test(activity.title))
  ).toBe(true)
  expect(
    provenance.messages.activities.some((activity) => /write_artifact_file/iu.test(activity.title))
  ).toBe(true)

  await page.screenshot({ path: join(EVIDENCE_ROOT, 'auto-access-webfetch.png'), fullPage: true })
  await writeFile(
    join(EVIDENCE_ROOT, 'auto-access-webfetch.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        capturedAt: new Date().toISOString(),
        model: deepseekLiveModel,
        permissionProfile: session.permissionProfile,
        approvals,
        permissionRequests: captured.permissionRequests,
        firstPermissionCardText,
        session: {
          id: session.id,
          projectId: session.projectId,
          status: session.status,
          userMessageCount: session.messages.filter((message) => message.role === 'user').length
        },
        artifact: {
          name: artifact.name,
          sha256: artifact.sha256,
          versionId: artifact.versionId ?? null
        },
        previewExcerpt: preview.content.slice(0, 500),
        provenanceActivities: provenance.messages.activities.map((activity) => ({
          title: activity.title,
          status: activity.status
        }))
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  await testInfo.attach('auto-access-webfetch', {
    path: join(EVIDENCE_ROOT, 'auto-access-webfetch.png'),
    contentType: 'image/png'
  })
})
