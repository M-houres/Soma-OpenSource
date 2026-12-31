import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

test('imports, runs and inspects a real flagship case through the workbench', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  const page = await app.completeOnboarding()

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  const caseStoreButton = navigation.getByRole('button', { name: 'Research case store' })
  test.skip(
    (await caseStoreButton.count()) === 0,
    'Research case store is disabled by the current Soma operations kill switch.'
  )
  await caseStoreButton.click()

  await expect(page.getByRole('heading', { name: 'Research case store' })).toBeVisible({
    timeout: 60_000
  })
  await page.getByRole('tab', { name: 'All cases', exact: true }).click()
  const card = page.locator('[data-case-key="pubmed-evidence-map-001@1.0.0"]')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await card.locator('[data-case-action="import"]').click()

  await expect(page.getByRole('heading', { name: 'TP53-结直肠癌跨源文献证据地图' })).toBeVisible({
    timeout: 90_000
  })
  await expect(page.locator('[data-case-action="run-case"]')).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('No run has been recorded for this case.')).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('case-workbench-imported.png'),
    fullPage: true
  })

  await page.getByRole('button', { name: 'Run case', exact: true }).click()
  await expect(page.getByText('Last run passed')).toBeVisible({ timeout: 120_000 })
  await expect(page.getByText('Execution timeline')).toBeVisible()
  await expect(page.getByText('fetch-sources', { exact: true })).toBeVisible()

  const resultFile = page.locator('[data-artifact-path="results/summary.md"]')
  await expect(resultFile).toBeVisible()
  await resultFile.click()
  await expect(page.locator('pre').filter({ hasText: 'PubMed' }).first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('case-workbench-passed.png'), fullPage: true })
})
