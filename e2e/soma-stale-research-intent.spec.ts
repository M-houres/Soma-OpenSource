import { expect, type Locator, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'

test.use({ windowMode: 'normal' })

type DelayedProjectMain = typeof globalThis & {
  __somaProjectCreateObserved?: boolean
}

type MainProjectCreateControl = {
  evaluateMain: <T>(
    fn: (electron: {
      ipcMain: {
        _invokeHandlers: Map<string, (event: unknown, ...args: unknown[]) => unknown>
      }
    }) => T | Promise<T>
  ) => Promise<T>
}

const enterNewResearch = async (page: Page) => {
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(editor).toBeVisible()
  await expect(editor).toBeFocused()
  return editor
}

const delayDefaultProjectCreation = async (app: MainProjectCreateControl): Promise<void> => {
  await app.evaluateMain(({ ipcMain }) => {
    const originalEnsureDefaultResearch = ipcMain._invokeHandlers.get(
      'projects:ensure-default-research'
    )
    if (!originalEnsureDefaultResearch) {
      throw new Error('The projects:ensure-default-research handler is not registered.')
    }
    ;(globalThis as DelayedProjectMain).__somaProjectCreateObserved = false
    ipcMain._invokeHandlers.set('projects:ensure-default-research', async (event, ...args) => {
      ;(globalThis as DelayedProjectMain).__somaProjectCreateObserved = true
      await new Promise((resolve) => setTimeout(resolve, 6_000))
      return originalEnsureDefaultResearch(event, ...args)
    })
  })
}

const expectProjectCreationStarted = async (app: MainProjectCreateControl): Promise<void> => {
  await expect
    .poll(() =>
      app.evaluateMain(() =>
        Boolean((globalThis as DelayedProjectMain).__somaProjectCreateObserved)
      )
    )
    .toBe(true)
}

const expectNoResearchWasSent = async (
  page: Page,
  app: { readFakeAgentPrompts: () => Promise<readonly unknown[]> }
): Promise<void> => {
  expect(await page.evaluate(async () => window.api.sessions.loadAll())).toMatchObject({
    sessions: []
  })
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)
}

const addSkill = async (
  page: Page,
  editor: Locator,
  query: string,
  skillId: string
): Promise<void> => {
  await page.getByTestId('composer-skill-trigger').click()
  const search = page.getByRole('searchbox', { name: 'Search skills to add' })
  await expect(search).toBeVisible()
  await search.fill(query)
  await page.getByRole('option').filter({ hasText: query }).first().click()
  await expect(
    editor.locator(`[data-mention-type="skill"][data-skill-id="${skillId}"]`)
  ).toHaveCount(1)
}

test('cancels a pending global research send when the question changes', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  const editor = await enterNewResearch(page)

  const originalQuestion = 'This original research question must not be sent after an edit.'
  const revisedQuestion = 'Keep this revised research question as an editable draft.'
  await editor.fill(originalQuestion)
  await delayDefaultProjectCreation(app)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expectProjectCreationStarted(app)

  await editor.fill(revisedQuestion)
  await expect(editor).toHaveText(revisedQuestion)
  await page.waitForTimeout(7_000)

  await expect(editor).toHaveText(revisedQuestion)
  await expectNoResearchWasSent(page, app)
  await page.screenshot({
    path: testInfo.outputPath('soma-edited-question-cancels-pending-send.png'),
    fullPage: true
  })
})

test('cancels a pending global research send when the permission mode changes', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  const editor = await enterNewResearch(page)

  const question = 'Keep this research question unsent after the permission mode changes.'
  await editor.fill(question)
  await delayDefaultProjectCreation(app)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expectProjectCreationStarted(app)

  const controls = page.getByTestId('composer-controls-trigger')
  await controls.click()
  const permissionMode = page.getByRole('menuitem', { name: /Permission mode/ }).first()
  await permissionMode.click()
  const automatic = page.getByRole('menuitem', { name: /Auto-approve edits/ }).first()
  await expect(automatic).toBeVisible()
  await automatic.click()
  await expect(controls).toHaveAttribute('aria-label', /Auto-approve edits/)

  await page.waitForTimeout(7_000)
  await expect(editor).toHaveText(question)
  await expectNoResearchWasSent(page, app)
  await page.screenshot({
    path: testInfo.outputPath('soma-permission-change-cancels-pending-send.png'),
    fullPage: true
  })
})

test('cancels a pending global research send when a Skill is added', async ({ app }, testInfo) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  const editor = await enterNewResearch(page)

  const question = '请分析单细胞数据的批次效应并做降维，同时结合文献证据核对结论。'
  await editor.fill(question)
  await addSkill(page, editor, 'scvi-tools', 'scvi-tools')

  await delayDefaultProjectCreation(app)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expectProjectCreationStarted(app)

  await addSkill(page, editor, '文献综述', 'literature-review')

  await page.waitForTimeout(7_000)
  await expect(editor).toContainText(question)
  await expect(editor.locator('[data-skill-id="scvi-tools"]')).toHaveCount(1)
  await expect(editor.locator('[data-skill-id="literature-review"]')).toHaveCount(1)
  await expectNoResearchWasSent(page, app)
  await page.screenshot({
    path: testInfo.outputPath('soma-skill-change-cancels-pending-send.png'),
    fullPage: true
  })
})

test('cancels a pending global research send when the target project changes', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })

  await createProjectViaUi(page, 'Project A')
  await navigation.getByRole('button', { name: 'Projects', exact: true }).click()
  await createProjectViaUi(page, 'Project B')
  await navigation.getByRole('button', { name: 'Projects', exact: true }).click()

  const editor = await enterNewResearch(page)
  const question = 'This question must not follow the user into the newly selected project.'
  await editor.fill(question)
  await delayDefaultProjectCreation(app)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expectProjectCreationStarted(app)

  await navigation.getByRole('button', { name: 'New research: Project B', exact: true }).click()
  const projectBDraft = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(projectBDraft).toBeVisible()
  await expect(projectBDraft).toBeFocused()
  await projectBDraft.fill('This Project B draft remains editable and unsent.')

  await page.waitForTimeout(7_000)
  await expect(projectBDraft).toHaveText('This Project B draft remains editable and unsent.')
  await expectNoResearchWasSent(page, app)
  await page.screenshot({
    path: testInfo.outputPath('soma-project-change-cancels-pending-send.png'),
    fullPage: true
  })
})
