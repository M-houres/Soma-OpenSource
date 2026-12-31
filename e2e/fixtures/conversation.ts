import { expect } from '@playwright/test'
import type { Page } from 'playwright'

// Submission only; reply, streaming and failure expectations belong to the caller.
export const submitPromptViaUi = async (page: Page, prompt: string): Promise<void> => {
  await page.getByRole('textbox', { name: 'Ask anything' }).fill(prompt)
  const send = page.getByRole('button', { name: 'Send message', exact: true })
  await expect(send).toBeEnabled({ timeout: 60_000 })
  await send.click({ timeout: 60_000 })
}

// These permission scenarios test state transitions. DOM activation preserves the existing Windows
// conflict-toast workaround; pointer hit testing must continue using real Playwright clicks.
export const activatePermissionDecisionViaDom = async (
  page: Page,
  decision: 'allow' | 'deny'
): Promise<void> => {
  const button = page
    .getByTestId('permission-actions')
    .getByTestId(decision === 'allow' ? 'allow-primary' : 'deny-button')
  await expect(button).toBeEnabled()
  await button.evaluate((element: HTMLButtonElement) => {
    element.click()
  })
}

// A relaunch can either restore the active Session directly or return to the Projects surface with
// the Session still present in the sidebar. Cover both without relying on the retired
// "Recent sessions" region.
export const expectRestoredConversation = async (page: Page, title: string): Promise<void> => {
  const header = page.getByTestId('conversation-header')
  // The Project landing surface also renders an empty conversation header. A visible header is not
  // proof that the restored Session was opened, so use the title as the navigation witness.
  const opened = await expect(header)
    .toContainText(title, { timeout: 5_000 })
    .then(
      () => true,
      () => false
    )
  if (!opened) {
    const sessionRow = page
      .locator('[data-slot="session-open-button"]')
      .filter({ hasText: title })
      .first()
    await expect(sessionRow).toBeVisible({ timeout: 30_000 })
    await sessionRow.click()
  }
  await expect(header).toContainText(title, { timeout: 60_000 })
}
