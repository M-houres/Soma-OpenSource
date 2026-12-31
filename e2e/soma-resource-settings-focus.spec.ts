import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

test('keeps a resource detail behind Settings without stealing focus back', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })

  await navigation.getByRole('button', { name: 'Research skills', exact: true }).click()
  const search = page.getByRole('textbox', { name: 'Search research Skills' })
  await expect(search).toBeVisible({ timeout: 60_000 })
  await search.fill('AlphaFold2')

  const details = page.getByTestId('details-skill-alphafold2')
  await expect(details).toBeVisible({ timeout: 60_000 })
  await page.getByTestId('resource-skill-alphafold2').hover()
  await details.click()
  const detailHeading = page.getByRole('heading', { name: 'AlphaFold2 蛋白结构预测' })
  await expect(detailHeading).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back to skills' })).toBeVisible()

  const settingsTrigger = page.getByRole('button', { name: 'Settings', exact: true })
  await settingsTrigger.click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(settings).toBeHidden()
  await expect(detailHeading).toBeVisible()
  await expect(settingsTrigger).toBeFocused()

  await settingsTrigger.click()
  await expect(settings).toBeVisible()
  await settings.getByRole('button', { name: 'Back to app' }).click()
  await expect(settings).toBeHidden()
  await expect(detailHeading).toBeVisible()
  await expect(settingsTrigger).toBeFocused()
})
