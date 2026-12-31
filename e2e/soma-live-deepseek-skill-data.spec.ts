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

const SKILL_ID = 'table-1-generator-advanced'
const ARTIFACT_NAME = 'live-table1-generator-advanced.md'

test('Soma runs a Marketplace data Skill through Notebook and preserves the artifact', async ({
  app
}, testInfo) => {
  test.skip(!deepseekApiKey, 'Requires DEEPSEEK_API_KEY.')
  if (!deepseekApiKey) throw new Error('DEEPSEEK_API_KEY is missing.')
  test.skip(!notebookPythonReady, 'Requires SOMA_E2E_PYTHON_BIN with pandas and scipy.')
  if (!notebookPythonReady || !notebookPythonBin) {
    throw new Error('SOMA_E2E_PYTHON_BIN is missing or does not exist.')
  }
  test.setTimeout(1_800_000)

  const page = await configureManagedDeepSeek(app, deepseekApiKey, deepseekLiveModel)
  const notebookEnvId = await configureLiveNotebook(page, notebookPythonBin)
  const installed = await page.evaluate(async (skillId) => {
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
    const skills = await window.api.settings.listSkills()
    return skills.find((candidate) => candidate.name === skillId)
  }, SKILL_ID)
  expect(installed, 'The Marketplace Skill was not installed.').toBeDefined()
  if (!installed) throw new Error('The Marketplace Skill was not installed.')
  await page.evaluate(
    (id) => window.api.settings.setSkillEnabled({ id, enabled: true }),
    installed.id
  )
  await createProjectViaUi(page, 'Live data Skill through Notebook')

  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-add-skill').click()
  const skillSearch = page.getByRole('searchbox', { name: 'Search skills to add' })
  const skillOption = async (query: string) => {
    await skillSearch.fill(query)
    const option = page.getByRole('option').filter({ hasText: query }).first()
    return { option, visible: await option.isVisible().catch(() => false) }
  }
  const byId = await skillOption(SKILL_ID)
  if (!byId.visible) {
    const byName = await skillOption('基线特征表生成（进阶）')
    await expect(byName.option).toBeVisible()
    await byName.option.click()
  } else {
    await byId.option.click()
  }

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await editor.click()
  await editor.pressSequentially(
    [
      'Use the selected Table 1 Generator Advanced Skill and the Soma Notebook.',
      `Use the enabled Python Notebook interpreter ${notebookEnvId}; do not use Shell or REPL.`,
      'Create a clearly synthetic demo CSV named table1-demo.csv with exactly these columns: age, sex, treatment, response, and eight rows.',
      'Use the installed Skill package and run its own scripts/main.py with --data, --group treatment, and --output to create table1-demo-output.csv.',
      'Do not hand-calculate the statistics. Use the real Notebook Python execution and the Skill script.',
      'Then write a concise Markdown artifact named live-table1-generator-advanced.md containing the actual generated baseline table and a clear note that the data are synthetic demo data.',
      'Do not ask for confirmation and do not claim clinical conclusions.'
    ].join(' ')
  )
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const artifactButton = page.getByRole('button', {
    name: `Preview generated file ${ARTIFACT_NAME}`,
    exact: true
  })
  const approve = async (): Promise<void> => {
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
  const deadline = Date.now() + 1_500_000
  while (Date.now() < deadline) {
    if ((await artifactButton.count()) > 0) break
    await approve()
    await page.waitForTimeout(1_000)
  }
  await expect(artifactButton).toBeVisible({ timeout: 30_000 })

  const session = await page.evaluate(async (artifactName) => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((candidate) =>
      candidate.artifacts?.some((artifact) => artifact.name === artifactName)
    )
  }, ARTIFACT_NAME)
  expect(session).toBeDefined()
  expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  const artifact = session?.artifacts?.find((candidate) => candidate.name === ARTIFACT_NAME)
  expect(artifact).toBeDefined()
  if (!session || !artifact) throw new Error('The live data Skill artifact was not persisted.')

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
  expect(preview.content).toMatch(/age/iu)
  expect(preview.content).toMatch(/treatment/iu)
  expect(preview.content).toMatch(/synthetic|合成|演示/iu)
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
    throw new Error('The live data Skill artifact has no readable Message provenance.')
  }
  expect(
    provenance.messages.activities.some((activity) =>
      /Loaded skill:.*table-1-generator-advanced/iu.test(activity.title)
    )
  ).toBe(true)
  expect(
    provenance.messages.activities.some((activity) =>
      /notebook|python|main\.py/iu.test(activity.title)
    )
  ).toBe(true)
  expect(
    provenance.messages.activities.some((activity) => /write_artifact_file/iu.test(activity.title))
  ).toBe(true)
  const evidence = JSON.stringify(
    {
      schemaVersion: 1,
      capturedAt: new Date().toISOString(),
      model: deepseekLiveModel,
      skillId: SKILL_ID,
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
      previewSha256: createHash('sha256').update(preview.content).digest('hex'),
      provenanceActivities: provenance.messages.activities.map((activity) => ({
        title: activity.title,
        status: activity.status
      }))
    },
    null,
    2
  )
  await writeFile(
    testInfo.outputPath('live-table1-generator-advanced-evidence.json'),
    evidence + '\n',
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('live-table1-generator-advanced-skill.png'),
    fullPage: true
  })
})
