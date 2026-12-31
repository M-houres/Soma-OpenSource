import { expect } from '@playwright/test'
import type { Page } from 'playwright'
import { createProjectViaUi } from '../fixtures/project'
import { submitPromptViaUi } from '../fixtures/conversation'
import { somaNavigation } from '../fixtures/soma-session-menu'

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const createProject = async (page: Page, name: string): Promise<string> => {
  const existingProjectIds = await page.evaluate(async () => {
    const bridge = globalThis as unknown as {
      api: { projects: { list: () => Promise<Array<{ id: string }>> } }
    }
    return (await bridge.api.projects.list()).map((project) => project.id)
  })
  await createProjectViaUi(page, name)
  await expect
    .poll(
      async () =>
        (await page.getByRole('heading').allTextContents()).some((heading) =>
          heading.includes(name)
        ),
      { timeout: 60_000 }
    )
    .toBe(true)

  let projectId: string | undefined
  await expect
    .poll(
      async () => {
        projectId = await page.evaluate(async (existingIds) => {
          const bridge = globalThis as unknown as {
            api: { projects: { list: () => Promise<Array<{ id: string }>> } }
          }
          return (await bridge.api.projects.list()).find(
            (project) => !existingIds.includes(project.id)
          )?.id
        }, existingProjectIds)
        return projectId
      },
      { timeout: 30_000 }
    )
    .toEqual(expect.any(String))
  return projectId!
}

const sendPrompt = async (
  page: Page,
  prompt: string,
  reply: string,
  timeout = 30_000
): Promise<void> => {
  const expectedReply = page.getByText(reply, { exact: false })
  const fixtureFailure = page.getByText(/^E2E fixture failure:/)
  const existingReplyCount = await expectedReply.count()
  const existingFailureCount = await fixtureFailure.count()
  await submitPromptViaUi(page, prompt)
  await expect(
    expectedReply.nth(existingReplyCount).or(fixtureFailure.nth(existingFailureCount))
  ).toBeVisible({ timeout })
  if ((await fixtureFailure.count()) > existingFailureCount) {
    throw new Error(await fixtureFailure.last().innerText())
  }
}

const openRecentSession = async (page: Page, prompt: string): Promise<void> => {
  const promptPrefix = prompt.slice(0, 36)
  const navigation = somaNavigation(page)
  if (!(await navigation.isVisible().catch(() => false))) {
    const reveal = page
      .getByRole('button', { name: 'Open navigation', exact: true })
      .or(page.getByRole('button', { name: 'Expand sidebar', exact: true }))
      .filter({ visible: true })
    await expect(reveal).toBeVisible({ timeout: 60_000 })
    await reveal.click()
  }
  const session = navigation
    .locator('button[data-slot="session-open-button"]')
    .filter({ hasText: promptPrefix })
    .first()
  await expect(session).toBeVisible({ timeout: 60_000 })
  await session.click()
  await expect(page.getByTestId('conversation-header')).toContainText(promptPrefix, {
    timeout: 60_000
  })
}

const openProjectSession = async (
  page: Page,
  projectName: string,
  prompt: string
): Promise<void> => {
  const promptPrefix = prompt.slice(0, 36)
  const conversationHeader = page.getByTestId('conversation-header')
  if (await conversationHeader.isVisible().catch(() => false)) {
    const currentHeader = await conversationHeader.innerText()
    if (currentHeader.includes(promptPrefix)) return
  }

  const projectsRegion = page
    .locator('div[role="region"][aria-label="Projects"]')
    .filter({ has: page.getByRole('button', { name: projectName, exact: true }) })
    .first()
  const openNavigation = page.getByRole('button', { name: 'Open navigation', exact: true })
  const expandSidebar = page.getByRole('button', { name: 'Expand sidebar', exact: true })
  const visibleProjectsRegion = projectsRegion.filter({ visible: true })
  const visibleOpenNavigation = openNavigation.filter({ visible: true })
  const visibleExpandSidebar = expandSidebar.filter({ visible: true })
  await expect(
    visibleProjectsRegion.or(visibleOpenNavigation).or(visibleExpandSidebar)
  ).toBeVisible({ timeout: 60_000 })
  if (!(await projectsRegion.isVisible().catch(() => false))) {
    const reveal = (await openNavigation.isVisible().catch(() => false))
      ? openNavigation
      : expandSidebar
    await reveal.click()
  }
  await expect(projectsRegion).toBeVisible({ timeout: 30_000 })
  if (await projectsRegion.isVisible().catch(() => false)) {
    await expect(
      projectsRegion.getByRole('button', { name: projectName, exact: true })
    ).toBeVisible({
      timeout: 60_000
    })
    const expandProject = projectsRegion.getByRole('button', {
      name: `Expand ${projectName}`,
      exact: true
    })
    if (await expandProject.isVisible().catch(() => false)) {
      await expandProject.click()
      await expect(
        projectsRegion.getByRole('button', { name: `Collapse ${projectName}`, exact: true })
      ).toBeVisible()
    }

    const projectSession = projectsRegion
      .locator('button[data-slot="session-open-button"]')
      .filter({ hasText: promptPrefix })
    if (await projectSession.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await projectSession.click()
      await expect(conversationHeader).toContainText(promptPrefix, { timeout: 60_000 })
      return
    }

    // The mobile project drawer can be closed or re-collapsed while the project card on the
    // research overview remains the canonical, user-visible entry to the same session.
    const projectCard = page.locator('article').filter({ hasText: projectName })
    const cardSession = projectCard.getByRole('button', {
      name: new RegExp(`^${escapeRegExp(promptPrefix)}`, 'u')
    })
    if (!(await cardSession.isVisible().catch(() => false))) {
      const projects = page.getByRole('button', { name: 'Projects', exact: true })
      if (await projects.isVisible().catch(() => false)) {
        await projects.click()
      }
    }
    await expect(cardSession.first()).toBeVisible({ timeout: 30_000 })
    await cardSession.first().click()
    await expect(conversationHeader).toContainText(promptPrefix, { timeout: 60_000 })
    return
  }

  // Keep compatibility with the pre-Soma workspace sidebar used by older fixtures and host pages.
  const legacySession = page
    .getByRole('navigation', { name: 'Sessions' })
    .locator('button[data-slot="session-open-button"]')
    .filter({ hasText: promptPrefix })
  await expect(legacySession).toBeVisible({ timeout: 60_000 })
  await legacySession.click()
  await expect(conversationHeader).toContainText(promptPrefix, { timeout: 60_000 })
}

export { createProject, openProjectSession, openRecentSession, sendPrompt }
