import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'

// Home and Workspace expose the same Settings action.
export const openSettingsPage = async (page: Page, section: string): Promise<Locator> => {
  const settingsAction = page.getByRole('button', { name: /^Settings$/ })
  const openNavigation = page.getByRole('button', { name: 'Open navigation', exact: true })
  await expect
    .poll(
      async () =>
        (await settingsAction.isVisible().catch(() => false)) ||
        (await openNavigation.isVisible().catch(() => false)),
      { timeout: 30_000 }
    )
    .toBe(true)
  // The poll can observe the mobile trigger a frame before a resize to desktop lands. Only click
  // it if it is still present; otherwise wait for the desktop Settings action instead of timing
  // out on a trigger that has already been replaced.
  if (!(await settingsAction.isVisible().catch(() => false))) {
    if (await openNavigation.isVisible().catch(() => false)) await openNavigation.click()
  }
  await expect(settingsAction).toBeVisible({ timeout: 30_000 })
  await settingsAction.click()
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
  await expect(settings).toBeVisible()
  const navigation = settings.getByRole('navigation', { name: 'Settings', exact: true })
  if (!(await navigation.isVisible())) {
    await settings.getByRole('button', { name: 'Open settings navigation' }).click()
  }
  await navigation.getByRole('button', { name: section, exact: true }).click()
  return settings
}

export const openGeneralSettings = async (page: Page): Promise<Locator> => {
  const settings = await openSettingsPage(page, 'General')
  await expect(settings.getByRole('heading', { name: 'Appearance', exact: true })).toBeVisible()
  return settings
}

export const setTheme = async (page: Page, theme: 'Dark' | 'Light'): Promise<void> => {
  const settings = await openGeneralSettings(page)
  const choice = settings.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', {
    name: theme,
    exact: true
  })
  await choice.click()
  await expect(choice).toBeChecked()
  await settings.getByRole('button', { name: /^(Close settings|Back to app)$/ }).click()
  await expect(settings).toBeHidden()
  if (theme === 'Dark') await expect(page.locator('html')).toHaveClass(/dark/)
  else await expect(page.locator('html')).not.toHaveClass(/dark/)
}

export const selectLanguage = async (page: Page, label: string): Promise<void> => {
  const settings = await openGeneralSettings(page)
  await settings.getByRole('combobox', { name: 'Interface language' }).click()
  await page.getByRole('option', { name: label, exact: true }).click()
  // The dialog name changes with the locale; use Escape rather than the old English close label.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
}
