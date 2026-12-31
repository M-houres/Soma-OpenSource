import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'

// Soma exposes this action in the overview and the Projects tree, not in the app header.
export const homeNewProjectButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'New project', exact: true }).filter({ visible: true }).first()

// English UI setup only. Keep scenario-specific fields and outcome assertions in the spec.
export const createProjectViaUi = async (page: Page, name: string): Promise<void> => {
  const projects = page.getByRole('button', { name: 'Projects', exact: true })
  if ((await projects.count()) > 0) await projects.first().click()
  await homeNewProjectButton(page).click()
  const dialog = page.getByRole('dialog', { name: 'New project', exact: true })
  await dialog.getByLabel('Name', { exact: true }).fill(name)
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click()
  await expect(dialog).toBeHidden({ timeout: 60_000 })
}

// Soma keeps project tools in the active project row's action menu.
export const openProjectFiles = async (page: Page): Promise<void> => {
  const actions = page.getByTestId('soma-project-actions').first()
  await expect(actions).toBeVisible({ timeout: 60_000 })
  await actions.click()
  const menu = page.getByRole('menu', { name: 'Project actions', exact: true })
  await expect(menu).toBeVisible()
  await menu.getByRole('menuitem', { name: 'Files', exact: true }).click()
}
