import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

test('moves focus into the desktop message center and restores its bell', async ({ app }) => {
  const page = await app.completeOnboarding()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })

  const bell = navigation.getByRole('button', { name: /^Messages,/ })
  await bell.click()

  const center = page.getByRole('dialog', { name: 'Message center' })
  await expect(center).toBeVisible()
  await expect(center).not.toHaveAttribute('aria-modal', 'true')
  await expect
    .poll(() => center.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true)

  await page.keyboard.press('Escape')
  await expect(center).toBeHidden()
  await expect(bell).toBeFocused()
})

test('keeps the narrow-screen message center mounted and restores its header bell', async ({
  app
}) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(960, 800)
  await app.setMainWindowZoomFactor(1.5)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(768)

  const bell = page.getByRole('button', { name: /^Messages,/ })
  await expect(bell).toBeVisible()
  const root = page.locator('#root')

  const openMessageCenter = async (): Promise<void> => {
    await bell.click()
    await expect(page.getByRole('dialog', { name: 'Message center' })).toBeVisible()
  }

  await openMessageCenter()
  let center = page.getByRole('dialog', { name: 'Message center' })
  await expect(center).toHaveAttribute('aria-modal', 'true')
  expect(await root.evaluate((element) => (element as HTMLElement).inert)).toBe(true)
  await expect
    .poll(() => center.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  expect(await center.evaluate((element) => element.contains(document.activeElement))).toBe(true)

  await page.keyboard.press('Escape')
  await expect(center).toBeHidden()
  expect(await root.evaluate((element) => (element as HTMLElement).inert)).toBe(false)
  await expect(bell).toBeFocused()

  await openMessageCenter()
  center = page.getByRole('dialog', { name: 'Message center' })
  await center.getByRole('button', { name: 'Close messages' }).click()
  await expect(center).toBeHidden()
  await expect(bell).toBeFocused()
})
