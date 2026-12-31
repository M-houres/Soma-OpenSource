import { expect, type Locator, type Page } from '@playwright/test'

export const somaNavigation = (page: Page): Locator =>
  page.getByRole('navigation', { name: 'Soma navigation', exact: true })

export const somaSessionRow = (page: Page, sessionId: string): Locator =>
  somaNavigation(page).locator(`[data-session-id="${sessionId}"]`)

export const openSomaSessionMenu = async (page: Page, row: Locator): Promise<Locator> => {
  const trigger = row.getByTestId('session-action-trigger')
  await expect(trigger).toBeVisible()
  // Capture the label before opening. Some rows re-render when the replay panel activates,
  // which can detach this locator while the Radix menu is already open.
  const triggerLabel = (await trigger.getAttribute('aria-label')) ?? 'Session actions'
  await row.hover()
  await expect(trigger).toHaveCSS('opacity', '1')
  await trigger.focus()
  await page.keyboard.press('ArrowDown')
  // Radix labels the popup from its trigger, so the computed accessible name is the
  // session-specific trigger label rather than the content's aria-label.
  const menu = page.getByRole('menu', { name: triggerLabel, exact: true })
  await expect(menu).toBeVisible()
  return menu
}
