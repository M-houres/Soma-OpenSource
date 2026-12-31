import { expect, type Page } from '@playwright/test'
import type { PersistedChatSession } from '../src/shared/session-persistence'
import { test, type ElectronApp } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { somaNavigation, somaSessionRow } from './fixtures/soma-session-menu'

test.use({ windowMode: 'normal' })

const PROJECT_NAME = 'Soma session action parity'

const createRecordedSession = (
  projectId: string,
  id: string,
  title: string
): PersistedChatSession => ({
  id,
  projectId,
  title,
  cwd: '',
  status: 'idle',
  createdAt: 1,
  updatedAt: 3,
  messages: [
    {
      id: `${id}-question`,
      role: 'user',
      content: 'Explain the recorded experiment.',
      status: 'complete',
      eventIds: [],
      createdAt: 1,
      updatedAt: 1
    },
    {
      id: `${id}-answer`,
      role: 'agent',
      content: 'The recorded result was forty-two.',
      status: 'complete',
      eventIds: [],
      createdAt: 2,
      updatedAt: 3
    }
  ]
})

const launchWithRecordedSession = async (
  app: ElectronApp
): Promise<{ page: Page; projectId: string; session: PersistedChatSession }> => {
  await app.completeOnboarding()
  let page = await app.configureFakeAgent()
  await createProjectViaUi(page, PROJECT_NAME)
  const projectId = await page.evaluate(
    async (name) => (await window.api.projects.list()).find((project) => project.name === name)!.id,
    PROJECT_NAME
  )
  const session = createRecordedSession(projectId, 'soma-action-session', 'Recorded action study')
  page = await app.restartWithSessionFixture(session)
  return { page, projectId, session }
}

test('reveals the session menu by hover or keyboard and keeps menu use from opening the session', async ({
  app
}) => {
  const { page, projectId, session } = await launchWithRecordedSession(app)
  const navigation = somaNavigation(page)
  await expect(navigation.getByRole('button', { name: PROJECT_NAME, exact: true })).toBeVisible()
  const row = somaSessionRow(page, session.id)
  if (!(await row.isVisible().catch(() => false))) {
    await navigation.getByRole('button', { name: `Expand ${PROJECT_NAME}`, exact: true }).click()
  }
  await expect(row).toBeVisible()

  const trigger = row.getByTestId('session-action-trigger')
  await expect(trigger).toHaveCSS('opacity', '0')

  await row.hover()
  await expect(trigger).toHaveCSS('opacity', '1')
  await page.mouse.move(4, 4)
  await expect(trigger).toHaveCSS('opacity', '0')

  await trigger.focus()
  await expect(trigger).toHaveCSS('opacity', '1')
  await page.keyboard.press('ArrowDown')
  const menu = page.getByRole('menu', {
    name: `Open actions for ${session.title}`,
    exact: true
  })
  await expect(menu).toBeVisible()
  for (const label of ['Pin', 'Rename', 'Discuss', 'View replay', 'Archive', 'Delete']) {
    await expect(menu.getByRole('menuitem', { name: label, exact: true })).toBeVisible()
  }

  await menu.getByRole('menuitem', { name: 'Pin', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Start building your research', exact: true })
  ).toBeVisible()
  await expect
    .poll(async () =>
      page.evaluate(
        async ({ projectId, sessionId }) =>
          (await window.api.sessions.loadOne({ projectId, sessionId }))?.pinned,
        { projectId, sessionId: session.id }
      )
    )
    .toBe(true)
  await expect(
    page.getByRole('heading', { name: 'Start building your research', exact: true })
  ).toBeVisible()
  await expect(row.locator('[data-slot="session-open-button"]')).not.toHaveAttribute(
    'aria-current',
    'page'
  )
})

test('exposes project-card and project-session action menus', async ({ app }) => {
  const { page, projectId } = await launchWithRecordedSession(app)
  await somaNavigation(page).getByRole('button', { name: 'Projects', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible()
  const card = page.locator('article').filter({ hasText: PROJECT_NAME })
  await expect(card).toBeVisible()

  await card.getByTestId(`project-actions-${projectId}`).click()
  const projectMenu = page.getByRole('menu', { name: 'Project actions', exact: true })
  await expect(projectMenu).toBeVisible()
  for (const label of [
    'New research',
    'Project settings',
    'Pin project',
    'Archive',
    'Download artifacts',
    'Import .science',
    'Delete'
  ]) {
    await expect(projectMenu.getByRole('menuitem', { name: label, exact: true })).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect(projectMenu).toBeHidden()

  const sessionTrigger = card.getByTestId('session-action-trigger')
  await expect(sessionTrigger).toBeVisible()
  await sessionTrigger.focus()
  await page.keyboard.press('ArrowDown')
  const sessionMenu = page.getByRole('menu', {
    name: 'Open actions for Recorded action study',
    exact: true
  })
  await expect(sessionMenu).toBeVisible()
  for (const label of ['View replay', 'Discuss', 'Rename', 'Pin', 'Archive', 'Delete']) {
    await expect(sessionMenu.getByRole('menuitem', { name: label, exact: true })).toBeVisible()
  }
  await expect(card.locator('[data-slot="session-open-button"]')).not.toHaveAttribute(
    'aria-current',
    'page'
  )
  await expect(sessionMenu).toBeVisible()
})
