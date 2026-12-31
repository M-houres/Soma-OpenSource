import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

test('keeps the research data picker mouse-first and closes on outside click', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()

  const plusTrigger = page.getByTestId('composer-plus-trigger')
  await expect(plusTrigger).toBeVisible()

  const openPicker = async (): Promise<void> => {
    await plusTrigger.click()
    await page.getByTestId('menu-research-data').click()
  }

  await openPicker()
  let picker = page.getByTestId('soma-connector-picker')
  await expect(picker).toBeVisible()
  const search = picker.getByRole('searchbox', { name: 'Search research data sources' })
  await expect(search).toBeFocused()
  await expect(picker).toHaveAttribute('aria-modal', 'false')

  await picker.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(picker).toBeHidden()

  await openPicker()
  picker = page.getByTestId('soma-connector-picker')
  await expect(picker).toBeVisible()
  await page.getByRole('textbox', { name: 'Ask anything', exact: true }).click()
  await expect(picker).toBeHidden()
})
