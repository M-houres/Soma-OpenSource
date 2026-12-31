import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { setViewport } from './fixtures/viewport'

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

const ensureBundledSkillInstalled = async (
  page: Page,
  query: string,
  skillId: string
): Promise<void> => {
  await page.getByRole('button', { name: /Research skills/ }).click()
  await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()
  await page.getByLabel('Search research Skills').fill(query)
  const installed = page.getByTestId(`resource-skill-${skillId}`)
  if (!(await installed.isVisible().catch(() => false))) {
    const bundled = page.getByTestId(`resource-bundled-skill-${skillId}`)
    await expect(bundled).toBeVisible()
    await page.getByTestId(`add-skill-${skillId}`).click()
    const confirmation = page.getByTestId('soma-skill-install-confirm')
    if (await confirmation.isVisible().catch(() => false)) {
      await confirmation.getByTestId('skill-install-confirm').click()
    }
    await expect(installed).toBeVisible({ timeout: 60_000 })
  }

  // A bundled Skill may be installed but disabled. The details page owns the persisted
  // enable/disable control; make the precondition explicit before exercising the composer.
  await installed.hover()
  await page.getByTestId(`details-skill-${skillId}`).click()
  const detail = page.getByTestId('resource-detail-page')
  const enable = detail.getByRole('button', { name: 'Enable', exact: true })
  if (await enable.isVisible().catch(() => false)) await enable.click()
  await expect(detail.getByRole('button', { name: 'Disable', exact: true })).toBeVisible()
  await page.getByTestId('resource-detail-close').click()
}

const setProjectArchived = async (
  page: Page,
  projectId: string,
  archived: boolean
): Promise<void> => {
  const project = await page.evaluate(
    async (id) => (await window.api.projects.list()).find((candidate) => candidate.id === id),
    projectId
  )
  if (!project) throw new Error('Project ' + projectId + ' was not found.')
  await page.evaluate(
    async ({ id, expectedArchiveRevision, nextArchived }) => {
      await window.api.projects.updateArchive({
        id,
        archived: nextArchived,
        expectedArchiveRevision
      })
    },
    {
      id: project.id,
      expectedArchiveRevision: project.archiveRevision ?? 0,
      nextArchived: archived
    }
  )
}

test('M2 keeps a project-plus draft unsent and rejects a Skill disabled after selection', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  const projectName = 'M2 draft Skill boundary'
  await createSomaProject(page, projectName)

  // Bundled Skills are discoverable before installation, but the composer only inserts enabled
  // installed Skills. Install the fixture Skill through the real UI instead of assuming a clean
  // profile starts with every package member installed.
  await ensureBundledSkillInstalled(page, 'Literature review', 'literature-review')

  const draft = '中文科研草稿：分析肥胖与糖尿病风险之间的关系。'
  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await page.getByRole('button', { name: 'New research: ' + projectName }).click()
  await editor.fill(draft)
  const sessionIdsBefore = await page.evaluate(async () =>
    (await window.api.sessions.loadAll()).sessions.map((session) => session.id)
  )

  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await page.getByRole('button', { name: 'New research: ' + projectName }).click()
  await expect(editor).toContainText(draft)
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await window.api.sessions.loadAll()).sessions.map((session) => session.id)
      )
    )
    .toEqual(sessionIdsBefore)
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  await addSkill(page, 'Literature review', 'literature-review')
  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-research-data').click()
  const picker = page.getByTestId('soma-connector-picker')
  await picker.getByLabel('Search research data sources').fill('Europe PMC')
  await expect(picker.getByTestId('connector-picker-pubmed')).toBeVisible()
  await picker.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: /Research skills/ }).click()
  await page.getByLabel('Search research Skills').fill('Literature review')
  const resource = page.getByTestId('resource-skill-literature-review')
  await expect(resource).toBeVisible()
  await resource.hover()
  await page.getByTestId('details-skill-literature-review').click()
  const skillDetail = page.getByTestId('resource-detail-page')
  await skillDetail.getByRole('button', { name: 'Disable', exact: true }).click()
  await expect(skillDetail.getByRole('button', { name: 'Enable', exact: true })).toBeVisible()
  await page.getByTestId('resource-detail-close').click()

  await page.getByRole('button', { name: 'New research: ' + projectName }).click()
  await expect(editor).toContainText(draft)
  await expect(
    page.locator('[data-mention-type="skill"][data-skill-id="literature-review"]')
  ).toBeVisible()
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(
    page.getByText('Skill "literature-review" is not available to the Main Agent.', {
      exact: false
    })
  ).toBeVisible({ timeout: 30_000 })
  await expect(editor).toContainText(draft)
  await expect(
    page.locator('[data-mention-type="skill"][data-skill-id="literature-review"]')
  ).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await window.api.sessions.loadAll()).sessions.map((session) => session.id)
      )
    )
    .toEqual(sessionIdsBefore)
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)
  await page.screenshot({
    path: testInfo.outputPath('m2-disabled-skill-rejection.png'),
    fullPage: true
  })
})

test('M2 archives without sending, restores the draft, and remains usable at 125 and 150 percent zoom', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  await setViewport(page, 1282, 962)

  const projectName = 'M2 archive and zoom boundary'
  const projectId = await createSomaProject(page, projectName)
  const draft = '请分析这组测量数据，不要自动发送。'
  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await editor.fill(draft)

  await setProjectArchived(page, projectId, true)
  await expect(
    page
      .getByRole('navigation', { name: 'Soma navigation' })
      .getByRole('button', { name: 'New research: ' + projectName })
  ).toHaveCount(0)
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)
  expect(
    await page.evaluate(async () => {
      const sessions = (await window.api.sessions.loadAll()).sessions
      return sessions.flatMap((session) =>
        session.messages.filter((message) => message.role === 'user')
      )
    })
  ).toHaveLength(0)

  await setProjectArchived(page, projectId, false)
  await page.getByRole('button', { name: 'New research: ' + projectName }).click()
  await expect(editor).toContainText(draft)

  await page.getByRole('button', { name: /Research skills/ }).click()
  for (const factor of [1.25, 1.5]) {
    await app.setMainWindowZoomFactor(factor)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    )
    expect(overflow, 'horizontal overflow at ' + factor * 100 + '% zoom').toBe(false)
    await page.screenshot({
      path: testInfo.outputPath('m2-resource-catalog-' + factor * 100 + '.png'),
      fullPage: true
    })
  }

  await app.setMainWindowZoomFactor(1)
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await page.getByRole('button', { name: 'New research: ' + projectName }).click()
  const cdp = await page.context().newCDPSession(page)
  try {
    await editor.click()
    await cdp.send('Input.imeSetComposition', {
      text: '中文输入法测试',
      selectionStart: 7,
      selectionEnd: 7
    })
    await expect(editor).toContainText('中文输入法测试')
    await cdp.send('Input.insertText', { text: '中文输入法测试' })
  } finally {
    await cdp.detach()
  }
  await expect(editor).toContainText('中文输入法测试')
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)
})

test('M2 deletes a Project with an unsent draft without sending or crossing Projects', async ({
  app
}, testInfo) => {
  test.setTimeout(150_000)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  const projectName = 'M2 deleted Project boundary'
  const projectId = await createSomaProject(page, projectName)
  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await editor.fill('这段草稿属于即将删除的项目，不能自动发送，也不能转入其他项目。')
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  await page.evaluate((id) => window.api.projects.delete({ id }), projectId)
  await expect
    .poll(() => page.evaluate(async () => (await window.api.projects.list()).length))
    .toBe(0)
  await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible()
  await expect
    .poll(() => page.evaluate(async () => (await window.api.sessions.loadAll()).sessions.length))
    .toBe(0)
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)

  await page
    .getByRole('navigation', { name: 'Soma navigation' })
    .getByRole('button', { name: 'New research', exact: true })
    .click()
  await expect(editor).toBeVisible()
  await expect(editor).toHaveText('')
  expect(await app.readFakeAgentPrompts()).toHaveLength(0)
  expect(await page.evaluate(async () => (await window.api.projects.list()).length)).toBe(0)
  expect(
    await page.evaluate(async () => (await window.api.sessions.loadAll()).sessions.length)
  ).toBe(0)

  await page.screenshot({
    path: testInfo.outputPath('m2-deleted-project-draft-boundary.png'),
    fullPage: true
  })
})
