import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { submitPromptViaUi } from './fixtures/conversation'
import { createProjectViaUi } from './fixtures/project'
import {
  activateSomaAccountForTest,
  prepareSomaAccountForTest,
  startSomaAccountService
} from './fixtures/soma-account-service'

test.use({ windowMode: 'normal' })

test('starts from an empty workspace in an editable research draft and survives restart', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  let page = await app.completeOnboarding()

  const projectsBefore = await page.evaluate(async () => window.api.projects.list())
  expect(projectsBefore).toHaveLength(0)
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await page.screenshot({
    path: testInfo.outputPath('soma-empty-my-research.png'),
    fullPage: true
  })

  await navigation.getByRole('button', { name: 'New research', exact: true }).click()

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(editor).toBeVisible()
  await expect(editor).toBeFocused()
  await expect(page.getByTestId('conversation-project-name')).toHaveCount(0)

  const projectsAfterEntry = await page.evaluate(async () => window.api.projects.list())
  expect(projectsAfterEntry).toHaveLength(0)

  const question = 'How do obesity and type 2 diabetes share inflammatory pathways?'
  await editor.fill(question)
  expect((await page.evaluate(async () => window.api.sessions.loadAll())).sessions).toHaveLength(0)

  page = await app.restart()
  const projectsAfterRestart = await page.evaluate(async () => window.api.projects.list())
  expect(projectsAfterRestart).toHaveLength(0)

  await page
    .getByRole('navigation', { name: 'Soma navigation' })
    .getByRole('button', { name: 'New research', exact: true })
    .click()
  await expect(page.getByRole('textbox', { name: 'Ask anything', exact: true })).toHaveText(
    question
  )
  expect((await page.evaluate(async () => window.api.sessions.loadAll())).sessions).toHaveLength(0)
  await page.screenshot({
    path: testInfo.outputPath('soma-default-research-draft.png'),
    fullPage: true
  })
})

test('sends the first global research question exactly once', async ({ app }, testInfo) => {
  test.setTimeout(180_000)
  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.completeOnboarding()
    const page = await app.configureFakeAgent()

    expect(await page.evaluate(async () => window.api.projects.list())).toHaveLength(0)
    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await expect(navigation).toBeVisible({ timeout: 60_000 })
    await navigation.getByRole('button', { name: 'New research', exact: true }).click()

    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await expect(editor).toBeVisible()
    await expect(editor).toBeFocused()

    const question = 'Check that this first research question is sent exactly once.'
    await submitPromptViaUi(page, question)

    const conversation = page.getByRole('region', { name: 'Conversation' })
    await expect(conversation.getByText(question, { exact: true })).toBeVisible()
    await expect(
      conversation.getByText('Deterministic reply: Summarize the deterministic fixture.', {
        exact: true
      })
    ).toBeVisible({ timeout: 60_000 })
    await expect.poll(() => page.evaluate(() => window.api.storage.detectActive())).toEqual([])

    const projects = await page.evaluate(async () => window.api.projects.list())
    expect(projects).toHaveLength(1)
    expect(projects[0]).toMatchObject({ name: 'My research' })
    await expect(page.getByTestId('conversation-project-name')).toHaveText('My research')

    const sessions = (await page.evaluate(async () => window.api.sessions.loadAll())).sessions
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.projectId).toBe(projects[0]?.id)
    expect(sessions[0]?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    expect(sessions[0]?.messages.filter((message) => message.role === 'agent')).toHaveLength(1)
    expect(await app.readFakeAgentPrompts()).toHaveLength(1)

    await page.screenshot({
      path: testInfo.outputPath('soma-first-research-sent-once.png'),
      fullPage: true
    })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})

test('collapses a rapid double-click on Send into one first research submission', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  await prepareSomaAccountForTest(app)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  await activateSomaAccountForTest(app)
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(editor).toBeVisible()
  const question = 'Send this first research question only once even after a rapid double click.'
  await editor.fill(question)
  const send = page.getByRole('button', { name: 'Send message', exact: true })
  await expect(send).toBeEnabled()
  await send.evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
  })

  const conversation = page.getByRole('region', { name: 'Conversation' })
  await expect(conversation.getByText(question, { exact: true })).toBeVisible()
  await expect(
    conversation.getByText('Deterministic reply: Summarize the deterministic fixture.', {
      exact: true
    })
  ).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => app.readFakeAgentPrompts().then((items) => items.length)).toBe(1)

  const projects = await page.evaluate(async () => window.api.projects.list())
  expect(projects).toHaveLength(1)
  const sessions = (await page.evaluate(async () => window.api.sessions.loadAll())).sessions
  expect(sessions).toHaveLength(1)
  expect(sessions[0]?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  expect(sessions[0]?.messages.filter((message) => message.role === 'agent')).toHaveLength(1)

  await page.screenshot({
    path: testInfo.outputPath('soma-double-click-sent-once.png'),
    fullPage: true
  })
})

test('keeps a global research draft after a forced process crash without creating a session', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  await app.completeOnboarding()
  let page = await app.configureFakeAgent()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  const question = 'Preserve this unsent question across a forced process crash.'
  await editor.fill(question)
  expect((await page.evaluate(async () => window.api.sessions.loadAll())).sessions).toHaveLength(0)
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('open-science-composer-drafts-v1')))
    .toContain(question)
  // Prove the durable main-process copy exists before simulating the hard kill. Chromium
  // DOMStorage is only a cache and may not have reached disk at this point.
  await expect.poll(() => page.evaluate(() => window.api.composerDrafts.load())).toContain(question)

  page = await app.restartAfterCrash({ force: true })
  const persistedAfterCrash = await page.evaluate(() =>
    window.localStorage.getItem('open-science-composer-drafts-v1')
  )
  expect(persistedAfterCrash).toContain(question)
  await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
    timeout: 60_000
  })
  await page
    .getByRole('navigation', { name: 'Soma navigation' })
    .getByRole('button', { name: 'New research', exact: true })
    .click()
  await expect(page.getByRole('textbox', { name: 'Ask anything', exact: true })).toHaveText(
    question
  )
  expect(await page.evaluate(async () => window.api.projects.list())).toHaveLength(0)
  expect((await page.evaluate(async () => window.api.sessions.loadAll())).sessions).toHaveLength(0)
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  await page.screenshot({
    path: testInfo.outputPath('soma-crash-recovered-draft.png'),
    fullPage: true
  })
})

test('keeps one default project when two windows send their first questions concurrently', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  await prepareSomaAccountForTest(app)
  await app.completeOnboarding()
  const first = await app.configureFakeAgent()
  await activateSomaAccountForTest(app)
  const second = await app.openAdditionalRenderer()

  const firstNavigation = first.getByRole('navigation', { name: 'Soma navigation' })
  const secondNavigation = second.getByRole('navigation', { name: 'Soma navigation' })
  await expect(firstNavigation).toBeVisible({ timeout: 60_000 })
  await expect(secondNavigation).toBeVisible({ timeout: 60_000 })
  await firstNavigation.getByRole('button', { name: 'New research', exact: true }).click()
  await secondNavigation.getByRole('button', { name: 'New research', exact: true }).click()

  const firstEditor = first.getByRole('textbox', { name: 'Ask anything', exact: true })
  const secondEditor = second.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(firstEditor).toBeVisible()
  await expect(secondEditor).toBeVisible()

  const firstQuestion = 'Which inflammatory pathways are shared by obesity and type 2 diabetes?'
  const secondQuestion = 'Which public cohorts can validate a metabolic inflammation hypothesis?'
  await firstEditor.fill(firstQuestion)
  await secondEditor.fill(secondQuestion)
  await Promise.all([
    first.getByRole('button', { name: 'Send message', exact: true }).click(),
    second.getByRole('button', { name: 'Send message', exact: true }).click()
  ])

  const reply = 'Deterministic reply: Summarize the deterministic fixture.'
  const firstConversation = first.getByRole('region', { name: 'Conversation' })
  const secondConversation = second.getByRole('region', { name: 'Conversation' })
  await Promise.all([
    expect(firstConversation.getByText(reply, { exact: true })).toBeVisible({ timeout: 60_000 }),
    expect(secondConversation.getByText(reply, { exact: true })).toBeVisible({ timeout: 60_000 })
  ])

  await expect
    .poll(async () => (await app.readFakeAgentPrompts()).length, { timeout: 60_000 })
    .toBe(2)
  const projects = await first.evaluate(async () => window.api.projects.list())
  expect(projects).toHaveLength(1)
  expect(projects[0]).toMatchObject({ name: 'My research' })

  const sessions = (await first.evaluate(async () => window.api.sessions.loadAll())).sessions
  expect(sessions).toHaveLength(2)
  expect(new Set(sessions.map((session) => session.projectId))).toEqual(new Set([projects[0]?.id]))
  expect(new Set(sessions.map((session) => session.id)).size).toBe(2)
  for (const session of sessions) {
    expect(session.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    expect(session.messages.filter((message) => message.role === 'agent')).toHaveLength(1)
  }
  expect(
    sessions
      .flatMap((session) =>
        session.messages
          .filter((message) => message.role === 'user')
          .map((message) => message.content)
      )
      .sort()
  ).toEqual([firstQuestion, secondQuestion].sort())

  const prompts = await app.readFakeAgentPrompts()
  expect(new Set(prompts.map((prompt) => prompt.sessionId)).size).toBe(2)
  for (const question of [firstQuestion, secondQuestion]) {
    expect(prompts.filter(({ prompt }) => prompt.trimEnd().endsWith(question))).toHaveLength(1)
  }

  await Promise.all([
    first.screenshot({
      path: testInfo.outputPath('soma-concurrent-first-send-window-1.png'),
      fullPage: true
    }),
    second.screenshot({
      path: testInfo.outputPath('soma-concurrent-first-send-window-2.png'),
      fullPage: true
    })
  ])
})

test('keeps new research in the project it was started from instead of the most recent project', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  await prepareSomaAccountForTest(app)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  await activateSomaAccountForTest(app)
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })

  await createProjectViaUi(page, 'Project A')
  await navigation.getByRole('button', { name: 'Projects', exact: true }).click()
  await createProjectViaUi(page, 'Project B')

  const projects = await page.evaluate(async () => window.api.projects.list())
  expect(projects).toHaveLength(2)
  const projectA = projects.find((project) => project.name === 'Project A')
  const projectB = projects.find((project) => project.name === 'Project B')
  expect(projectA).toBeDefined()
  expect(projectB).toBeDefined()

  await navigation.getByRole('button', { name: 'New research: Project A', exact: true }).click()
  const question = 'Keep this question inside Project A even though Project B is newer.'
  await submitPromptViaUi(page, question)
  const conversation = page.getByRole('region', { name: 'Conversation' })
  await expect(
    conversation.getByText('Deterministic reply: Summarize the deterministic fixture.', {
      exact: true
    })
  ).toBeVisible({ timeout: 60_000 })

  const sessions = (await page.evaluate(async () => window.api.sessions.loadAll())).sessions
  expect(sessions).toHaveLength(1)
  expect(sessions[0]?.projectId).toBe(projectA?.id)
  expect(sessions[0]?.projectId).not.toBe(projectB?.id)
  expect(sessions[0]?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  expect(await app.readFakeAgentPrompts()).toHaveLength(1)

  await page.screenshot({
    path: testInfo.outputPath('soma-project-a-new-research.png'),
    fullPage: true
  })
})

test('stages suggested resources only after an explicit user action', async ({ app }, testInfo) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  // The start surface intentionally keeps only examples and the composer. Recommendation
  // prompting belongs to an active research conversation, so create one before testing staging.
  await submitPromptViaUi(page, 'Create a session before testing resource suggestions.')
  await expect(
    page.getByText('Deterministic reply: Summarize the deterministic fixture.', { exact: true })
  ).toBeVisible({ timeout: 60_000 })
  await editor.fill('请检索 PubMed 上关于肥胖与糖尿病风险的文献')
  const recommendations = page.getByTestId('composer-resource-recommendations')
  const pubmedSuggestion = recommendations.getByRole('button', {
    name: /Review suggested data source .*PubMed/
  })
  await expect(pubmedSuggestion).toBeVisible({ timeout: 60_000 })

  const connectorsBefore = await page.evaluate(async () =>
    (await window.api.settings.listConnectors()).connectors
      .map(({ id, enabled }) => ({ id, enabled }))
      .sort((left, right) => left.id.localeCompare(right.id))
  )
  await pubmedSuggestion.click()
  const connectorDialog = page.getByTestId('soma-connector-picker')
  await expect(connectorDialog).toBeVisible()
  await expect(
    connectorDialog.getByRole('searchbox', { name: 'Search research data sources' })
  ).toHaveValue(/PubMed/)
  const connectorsAfter = await page.evaluate(async () =>
    (await window.api.settings.listConnectors()).connectors
      .map(({ id, enabled }) => ({ id, enabled }))
      .sort((left, right) => left.id.localeCompare(right.id))
  )
  expect(connectorsAfter).toEqual(connectorsBefore)
  expect((await page.evaluate(async () => window.api.sessions.loadAll())).sessions).toHaveLength(1)
  expect(await app.readFakeAgentPrompts()).toHaveLength(1)

  await connectorDialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(connectorDialog).toBeHidden()

  await editor.fill('请分析单细胞数据的批次效应并做降维')
  const skillSuggestion = recommendations.getByRole('button', {
    name: /Add suggested skill .*scvi-tools/
  })
  await expect(skillSuggestion).toBeVisible({ timeout: 60_000 })
  await skillSuggestion.click()
  await expect(editor).toContainText(/scvi-tools/)
  expect((await page.evaluate(async () => window.api.sessions.loadAll())).sessions).toHaveLength(1)
  expect(await app.readFakeAgentPrompts()).toHaveLength(1)

  await page.screenshot({
    path: testInfo.outputPath('soma-suggested-resources-staged.png'),
    fullPage: true
  })
})

test('refuses to send a draft after its target project is archived', async ({ app }, testInfo) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })

  await createProjectViaUi(page, 'Archive Target')
  await navigation
    .getByRole('button', { name: 'New research: Archive Target', exact: true })
    .click()
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  const question = 'This question must not start after its project is archived.'
  await editor.fill(question)

  const project = (await page.evaluate(async () => window.api.projects.list())).find(
    (candidate) => candidate.name === 'Archive Target'
  )
  expect(project).toBeDefined()
  await page.evaluate(
    async ({ id, expectedArchiveRevision }) =>
      window.api.projects.updateArchive({
        id,
        archived: true,
        expectedArchiveRevision
      }),
    { id: project!.id, expectedArchiveRevision: project!.archiveRevision ?? 0 }
  )

  // Archiving the active Project invalidates the workspace and returns the user to the Project
  // index; there is deliberately no composer left that could dispatch the captured draft.
  await expect(navigation.getByText('Archive Target', { exact: true })).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(page.getByText('No projects yet', { exact: true })).toBeVisible()
  await page.waitForTimeout(2_000)
  expect(await page.evaluate(async () => window.api.sessions.loadAll())).toMatchObject({
    sessions: []
  })
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  await page.screenshot({
    path: testInfo.outputPath('soma-archived-project-send-refused.png'),
    fullPage: true
  })
})

test('refuses a selected skill after it is disabled and preserves the draft', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  await prepareSomaAccountForTest(app)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  await activateSomaAccountForTest(app)
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  const question = '请分析单细胞数据的批次效应并做降维'
  await editor.fill(question)
  await page.getByTestId('composer-skill-trigger').click()
  const skillSearch = page.getByRole('searchbox', { name: 'Search skills to add' })
  await expect(skillSearch).toBeVisible()
  await skillSearch.fill('scvi-tools')
  await page
    .getByRole('option')
    .filter({ hasText: /scvi-tools/i })
    .first()
    .click()
  await expect(editor).toContainText(/scvi-tools/)

  const skill = (await page.evaluate(async () => window.api.settings.listSkills())).find(
    (candidate) => candidate.name === 'scvi-tools' || candidate.displayName === 'scvi-tools'
  )
  expect(skill).toBeDefined()
  await page.evaluate(
    async (id) => window.api.settings.setSkillEnabled({ id, enabled: false }),
    skill!.id
  )
  await expect
    .poll(
      async () =>
        (await page.evaluate(async () => window.api.settings.listSkills())).find(
          (candidate) => candidate.id === skill!.id
        )?.enabled
    )
    .toBe(false)

  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(
    page.getByText('Skill "scvi-tools" is not available to the Main Agent.', { exact: true })
  ).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('skill-admission-skills')).toBeVisible()
  await expect(editor).toContainText(question)
  await expect(editor).toContainText(/scvi-tools/)
  expect(await page.evaluate(async () => window.api.sessions.loadAll())).toMatchObject({
    sessions: []
  })
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  await page.screenshot({
    path: testInfo.outputPath('soma-disabled-skill-send-refused.png'),
    fullPage: true
  })
})
