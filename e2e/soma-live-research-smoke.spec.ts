import { expect } from '@playwright/test'
import { createHash } from 'node:crypto'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'

const liveSettings = process.env.OPEN_SCIENCE_E2E_LIVE_SETTINGS
const liveModel = process.env.OPEN_SCIENCE_E2E_LIVE_MODEL
const credentialProfile = process.env.OPEN_SCIENCE_E2E_CREDENTIAL_PROFILE

test('LIVE M3 calls PubMed and writes an artifact', async ({ app }, testInfo) => {
  test.skip(!liveSettings || !liveModel, 'Requires live provider configuration.')
  if (!liveSettings || !liveModel) throw new Error('Live provider configuration is missing.')
  test.setTimeout(600_000)
  await app.completeOnboarding()
  const page = await app.configureLiveAgent(liveSettings, liveModel, credentialProfile)
  await page.evaluate(() => window.api.settings.setDefaultPermissionProfile({ profile: 'auto' }))
  await createProjectViaUi(page, 'Live M3 PubMed artifact')
  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-research-data').click()
  const picker = page.getByTestId('soma-connector-picker')
  await picker.getByLabel('搜索科研数据库或数据源').fill('Europe PMC')
  const row = picker.getByTestId('connector-picker-pubmed')
  await expect(row).toBeVisible()
  await row.click()
  await expect(picker).toBeHidden()

  const prompt = [
    'Use the PubMed connector now.',
    'Search PubMed for exactly "type 2 diabetes prevalence" with max_results 3,',
    'then fetch metadata for the first PMID.',
    'Create a Markdown artifact named live-pubmed-report.md containing the PMID, article title, journal, and DOI.',
    'Do not ask me to confirm. Use the real tools, not a description of them.'
  ].join(' ')
  await page.getByRole('textbox', { name: 'Ask anything' }).fill(prompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const approve = async (): Promise<void> => {
    for (const name of ['Allow once', 'Allow', '允许一次', '允许']) {
      const button = page.getByRole('button', { name, exact: true }).first()
      if ((await button.count()) > 0 && (await button.isVisible())) {
        await button.click().catch(() => undefined)
        return
      }
    }
  }
  const deadline = Date.now() + 540_000
  while (Date.now() < deadline) {
    const artifact = page.getByRole('button', {
      name: 'Preview generated file live-pubmed-report.md',
      exact: true
    })
    if ((await artifact.count()) > 0) break
    await approve()
    await page.waitForTimeout(1_000)
  }

  await expect(
    page.getByRole('button', {
      name: 'Preview generated file live-pubmed-report.md',
      exact: true
    })
  ).toBeVisible({ timeout: 30_000 })

  const session = await page.evaluate(async () => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.artifacts?.some((artifact) => artifact.name === 'live-pubmed-report.md')
    )
  })
  expect(session).toBeDefined()
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const artifact = session?.artifacts?.find(
    (candidate) => candidate.name === 'live-pubmed-report.md'
  )
  expect(artifact).toBeDefined()
  if (!session || !artifact) throw new Error('The live PubMed artifact was not persisted.')
  expect(session.artifacts?.some((candidate) => candidate.name === 'live-pubmed-report.md')).toBe(
    true
  )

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
    throw new Error('The live artifact has no readable Message provenance.')
  }
  expect(
    provenance.messages.activities.some((activity) =>
      /pubmed|search_articles|repl_execute/i.test(activity.title)
    )
  ).toBe(true)
  expect(
    provenance.messages.activities.some((activity) => /write_artifact_file/i.test(activity.title))
  ).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('live-m3-artifact.png'), fullPage: true })
})
