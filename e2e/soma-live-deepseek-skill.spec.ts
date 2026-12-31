import { expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

import { test } from './fixtures/electron-app'
import {
  configureLiveNotebook,
  configureManagedDeepSeek,
  deepseekApiKey,
  deepseekLiveModel,
  notebookPythonBin,
  notebookPythonReady
} from './fixtures/live-deepseek'
import { createProjectViaUi } from './fixtures/project'

test('Soma runs the literature-review Skill with PubMed and preserves provenance', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  test.skip(!notebookPythonReady, 'Requires SOMA_E2E_PYTHON_BIN for the Skill kernel.')
  if (!notebookPythonReady || !notebookPythonBin) {
    throw new Error('SOMA_E2E_PYTHON_BIN is missing or does not exist.')
  }
  test.setTimeout(1_200_000)

  const page = await configureManagedDeepSeek(app, deepseekApiKey, deepseekLiveModel, 'full')
  const notebookEnvId = await configureLiveNotebook(page, notebookPythonBin)
  await page.evaluate(() =>
    window.api.settings.setSkillEnabled({ id: 'literature-review', enabled: true })
  )
  await createProjectViaUi(page, 'Live literature-review Skill')

  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-add-skill').click()
  const skillSearch = page.getByRole('searchbox', { name: 'Search skills to add' })
  await skillSearch.fill('文献综述')
  const skillOption = page.getByRole('option', { name: /文献综述/u }).first()
  await expect(skillOption).toBeVisible()
  await skillOption.click()

  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-research-data').click()
  const connectorPicker = page.getByTestId('soma-connector-picker')
  await connectorPicker
    .getByRole('searchbox', { name: 'Search research data sources' })
    .fill('PubMed')
  const pubmed = connectorPicker.getByTestId('connector-picker-pubmed')
  await expect(pubmed).toBeVisible()
  await pubmed.click()
  await expect(connectorPicker).toBeHidden()

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await editor.click()
  await editor.pressSequentially(
    [
      'Use the selected literature-review Skill for a small real literature review.',
      `Use the enabled Soma Notebook Python interpreter ${notebookEnvId} for the Skill kernel helpers.`,
      'Use PubMed and the Skill helpers; do not use OpenAlex because no API key is configured.',
      'Find three real primary papers on GLP-1 receptor agonists and type 2 diabetes, each with a DOI.',
      'Write a concise review to a Markdown artifact named live-literature-review.md with inline DOI citations.',
      'Do not ask for confirmation. Use real retrieval, not memory.'
    ].join(' ')
  )
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const artifactButton = page.getByRole('button', {
    name: 'Preview generated file live-literature-review.md',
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
  const deadline = Date.now() + 900_000
  while (Date.now() < deadline) {
    if ((await artifactButton.count()) > 0) break
    await approve()
    await page.waitForTimeout(1_000)
  }
  await expect(artifactButton).toBeVisible({ timeout: 30_000 })

  const session = await page.evaluate(async () => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.artifacts?.some((artifact) => artifact.name === 'live-literature-review.md')
    )
  })
  expect(session).toBeDefined()
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const artifact = session?.artifacts?.find(
    (candidate) => candidate.name === 'live-literature-review.md'
  )
  expect(artifact).toBeDefined()
  if (!session || !artifact) throw new Error('The live Skill artifact was not persisted.')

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
  expect(preview.content.match(/10\.\d{4,9}\/\S+/gu)?.length ?? 0).toBeGreaterThanOrEqual(3)
  expect(createHash('sha256').update(preview.content).digest('hex')).toBe(artifact.sha256)
  await writeFile(testInfo.outputPath('live-literature-review.md'), preview.content, 'utf8')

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
    throw new Error('The live Skill artifact has no readable Message provenance.')
  }
  await writeFile(
    testInfo.outputPath('provenance-activities.json'),
    JSON.stringify(provenance.messages.activities, null, 2),
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('live-literature-review-skill.png'),
    fullPage: true
  })
  expect(
    provenance.messages.activities.some((activity) =>
      /Loaded skill:.*literature-review/iu.test(activity.title)
    )
  ).toBe(true)
  // Retrieval can happen through the optional PubMed MCP connector or through NCBI's public
  // E-utilities from a Skill kernel. Both are real PubMed access; require the actual request
  // script in provenance rather than trusting a rendered title or the model's summary.
  const nestedPubmedCall = provenance.messages.activities.find((activity) => {
    const rawInput = activity.rawInput
    if (!rawInput || typeof rawInput !== 'object' || !('code' in rawInput)) return false
    const code = (rawInput as { code?: unknown }).code
    if (typeof code !== 'string') return false
    const viaConnector =
      /host\.mcp\(\s*["']pubmed["']\s*,\s*["'](?:search_articles|get_article_metadata)["']/u.test(
        code
      )
    const viaEutils =
      /eutils\.ncbi\.nlm\.nih\.gov\/entrez\/eutils\//iu.test(code) &&
      /(?:esearch|efetch)\.fcgi/iu.test(code) &&
      /\bpubmed\b/iu.test(code)
    return viaConnector || viaEutils
  })
  expect(
    nestedPubmedCall,
    'Notebook provenance must contain a real PubMed connector or E-utilities request.'
  ).toBeDefined()
  expect(
    provenance.messages.activities.some(
      (activity) =>
        /write file|write_artifact_file/iu.test(activity.title) ||
        /write_artifact_file/iu.test(activity.providerToolName ?? '')
    )
  ).toBe(true)
})
