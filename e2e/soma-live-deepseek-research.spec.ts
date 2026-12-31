import { expect } from '@playwright/test'
import { createHash } from 'node:crypto'

import { test } from './fixtures/electron-app'
import { configureManagedDeepSeek, deepseekApiKey, deepseekLiveModel } from './fixtures/live-deepseek'
import { createProjectViaUi } from './fixtures/project'

test('Soma completes a live DeepSeek + PubMed artifact with provenance', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  test.setTimeout(900_000)

  const page = await configureManagedDeepSeek(app, deepseekApiKey, deepseekLiveModel)
  await createProjectViaUi(page, 'Live DeepSeek PubMed artifact')
  await page.evaluate(() =>
    window.api.settings.setConnectorEnabled({ id: 'pubmed', enabled: true })
  )

  const prompt = [
    'Use the PubMed connector now.',
    'Search PubMed for exactly "type 2 diabetes prevalence" with max_results 3,',
    'then fetch metadata for the first PMID.',
    'Create a Markdown artifact named live-deepseek-pubmed-report.md containing the PMID, article title, journal, and DOI.',
    'Do not ask me to confirm. Use the real tools, not a description of them.'
  ].join(' ')
  await page.getByRole('textbox', { name: 'Ask anything' }).fill(prompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const artifactButton = page.getByRole('button', {
    name: 'Preview generated file live-deepseek-pubmed-report.md',
    exact: true
  })
  const approve = async (): Promise<void> => {
    for (const name of ['Allow once', 'Allow', '允许一次', '允许']) {
      const button = page.getByRole('button', { name, exact: true }).first()
      if ((await button.count()) > 0 && (await button.isVisible())) {
        await button.click().catch(() => undefined)
        return
      }
    }
  }
  const deadline = Date.now() + 600_000
  while (Date.now() < deadline) {
    if ((await artifactButton.count()) > 0) break
    await approve()
    await page.waitForTimeout(1_000)
  }
  await expect(artifactButton).toBeVisible({ timeout: 30_000 })

  const session = await page.evaluate(async () => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.artifacts?.some(
        (artifact) => artifact.name === 'live-deepseek-pubmed-report.md'
      )
    )
  })
  expect(session).toBeDefined()
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const artifact = session?.artifacts?.find(
    (candidate) => candidate.name === 'live-deepseek-pubmed-report.md'
  )
  expect(artifact).toBeDefined()
  if (!session || !artifact) throw new Error('The live PubMed artifact was not persisted.')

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

  await page.screenshot({ path: testInfo.outputPath('live-deepseek-pubmed-artifact.png'), fullPage: true })
})
