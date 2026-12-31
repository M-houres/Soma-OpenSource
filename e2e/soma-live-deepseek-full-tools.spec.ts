import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import {
  configureManagedDeepSeek,
  deepseekApiKey,
  deepseekLiveModel
} from './fixtures/live-deepseek'
import { createProjectViaUi } from './fixtures/project'

const ARTIFACT_NAME = 'full-access-pubmed.md'
const EVIDENCE_ROOT = resolve('.scratch', 'w5-full-tools')

test('Soma full access executes real PubMed tools without an approval prompt', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  test.setTimeout(900_000)

  let page = await configureManagedDeepSeek(app, deepseekApiKey, deepseekLiveModel)
  await page.evaluate(() => window.api.settings.setDefaultPermissionProfile({ profile: 'full' }))
  page = await app.restart()
  await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
    timeout: 60_000
  })
  await createProjectViaUi(page, 'Full access real tools')

  await page.evaluate(() => {
    const evidence: { permissionRequests: unknown[] } = { permissionRequests: [] }
    Object.assign(window, { somaFullAccessEvidence: evidence })
    window.api.acp.onPermissionRequest((request) => evidence.permissionRequests.push(request))
  })

  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-research-data').click()
  const picker = page.getByTestId('soma-connector-picker')
  await picker.getByRole('searchbox', { name: 'Search research data sources' }).fill('PubMed')
  const row = picker.getByTestId('connector-picker-pubmed')
  await expect(row).toBeVisible()
  await row.click()
  await expect(picker).toBeHidden()

  const prompt = [
    'Use the PubMed connector now.',
    'Search PubMed for exactly "type 2 diabetes prevalence" with max_results 2,',
    'then create a Markdown artifact named full-access-pubmed.md containing the PMID and DOI values returned by the tool.',
    'Do not ask me to confirm. Use the real tools, not a description of them.'
  ].join(' ')
  await page.getByRole('textbox', { name: 'Ask anything', exact: true }).fill(prompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const artifactButton = page.getByRole('button', {
    name: `Preview generated file ${ARTIFACT_NAME}`,
    exact: true
  })
  await expect(artifactButton).toBeVisible({ timeout: 600_000 })
  await expect(page.getByTestId('permission-card')).toHaveCount(0)

  const permissionRequestCount = await page.evaluate(
    () =>
      (
        window as unknown as {
          somaFullAccessEvidence: { permissionRequests: unknown[] }
        }
      ).somaFullAccessEvidence.permissionRequests.length
  )
  expect(permissionRequestCount).toBe(0)

  const session = await page.evaluate(async (artifactName) => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.artifacts?.some((artifact) => artifact.name === artifactName)
    )
  }, ARTIFACT_NAME)
  expect(session).toBeDefined()
  expect(session?.permissionProfile).toBe('full')
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const artifact = session?.artifacts?.find((candidate) => candidate.name === ARTIFACT_NAME)
  expect(artifact).toBeDefined()
  if (!session || !artifact) throw new Error('The full-access PubMed artifact was not persisted.')

  const notebookRuns = await app.readNotebookFixtureRuns(session.projectId, session.id)
  const pubmedRun = notebookRuns.find((run) =>
    /host\.mcp\s*\(\s*['"]pubmed['"]\s*,\s*['"]search_articles['"]/u.test(run.script)
  )
  expect(pubmedRun).toBeDefined()
  if (!pubmedRun) {
    throw new Error('The live turn did not record a real host.mcp pubmed/search_articles call.')
  }
  expect(pubmedRun.status).toBe('completed')
  const notebookOutput = [
    pubmedRun.text.stdout,
    pubmedRun.text.stderr,
    ...pubmedRun.text.plain,
    ...pubmedRun.outputs.map((output) => JSON.stringify(output))
  ]
    .join('\n')
    .replace(/\\"/gu, '"')
  expect(notebookOutput).toMatch(/"pmids"\s*:/u)
  expect(notebookOutput).toMatch(/"total_count"\s*:/u)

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
  expect(preview.content).toMatch(/PMID/iu)
  expect(preview.content).toMatch(/\b\d{7,9}\b/u)
  expect(preview.content).toMatch(/DOI/iu)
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
    throw new Error('The full-access artifact has no readable Message provenance.')
  }
  expect(
    provenance.messages.activities.some((activity) =>
      /pubmed|search_articles/iu.test(activity.title)
    )
  ).toBe(true)
  expect(
    provenance.messages.activities.some((activity) => /write_artifact_file/iu.test(activity.title))
  ).toBe(true)

  await mkdir(EVIDENCE_ROOT, { recursive: true })
  await page.screenshot({ path: join(EVIDENCE_ROOT, 'full-access-pubmed.png'), fullPage: true })
  await writeFile(
    join(EVIDENCE_ROOT, 'full-access-pubmed.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        capturedAt: new Date().toISOString(),
        model: deepseekLiveModel,
        permissionProfile: session.permissionProfile,
        permissionRequestCount,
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
        notebook: notebookRuns.map((run) => ({
          runId: run.runId,
          status: run.status,
          kernelKind: run.kernelKind,
          scriptSha256: createHash('sha256').update(run.script).digest('hex')
        })),
        pubmedCall: {
          runId: pubmedRun.runId,
          scriptExcerpt: pubmedRun.script.match(
            /host\.mcp\s*\(\s*['"]pubmed['"]\s*,\s*['"]search_articles['"][^\n]*/u
          )?.[0] ?? null,
          outputExcerpt: notebookOutput.match(/"pmids"\s*:\s*\[[^\]]*\][^\n]*/u)?.[0] ?? null
        },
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
  await testInfo.attach('full-access-pubmed', {
    path: join(EVIDENCE_ROOT, 'full-access-pubmed.png'),
    contentType: 'image/png'
  })
})
