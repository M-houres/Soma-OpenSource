import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

const FIRST_OPEN_BUDGET_MS = 5_000
const REOPEN_BUDGET_MS = 2_000
const SEARCH_P95_BUDGET_MS = 1_000
const CATALOG_BUILD_BUDGET_MS = 1_000

const percentile = (values: readonly number[], ratio: number): number => {
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)] ?? 0
}

test('G3 keeps the large resource catalog responsive across open, reopen, and search', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(1440, 900)
  await app.setMainWindowZoomFactor(1)

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  const skillsButton = navigation.getByRole('button', {
    name: 'Research skills',
    exact: true
  })
  const skillsHeading = page.getByRole('heading', { name: 'Research skills', exact: true })
  const openSkills = async (): Promise<number> => {
    const startedAt = performance.now()
    await skillsButton.click()
    await expect(skillsHeading).toBeVisible()
    await expect(page.getByTestId('skill-domain-overview')).toBeVisible()
    return performance.now() - startedAt
  }

  const firstOpenMs = await openSkills()
  const catalogMeasures = await page.evaluate(() => ({
    build: performance
      .getEntriesByType('measure')
      .filter((entry) => entry.name === 'open-science:soma-skill-catalog-build')
      .map((entry) => entry.duration)
  }))

  expect(catalogMeasures.build.length).toBeGreaterThan(0)
  const domainCardCount = await page.getByTestId(/^skill-domain-card-/).count()
  expect(domainCardCount).toBeGreaterThan(0)
  const initialCatalogBuildMs = catalogMeasures.build[0]!

  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
  await expect(skillsHeading).toBeHidden()
  const reopenMs = await openSkills()

  const search = page.getByRole('textbox', { name: 'Search research Skills' })
  const searches = [
    { query: '文献综述', result: 'literature-review' },
    { query: 'AlphaFold', result: 'alphafold2' },
    { query: 'scvi-tools', result: 'scvi-tools' },
    { query: 'ProteinMPNN', result: 'proteinmpnn' },
    { query: 'Evo 2', result: 'evo2' }
  ] as const
  const searchLatencies: number[] = []
  for (const entry of searches) {
    const startedAt = performance.now()
    await search.fill(entry.query)
    await expect(page.getByTestId(`resource-skill-${entry.result}`)).toBeVisible()
    searchLatencies.push(performance.now() - startedAt)
  }
  const searchP95Ms = percentile(searchLatencies, 0.95)

  const metrics = {
    firstOpenMs,
    reopenMs,
    searchLatenciesMs: searchLatencies,
    searchP95Ms,
    initialCatalogBuildMs,
    domainCardCount,
    measuredAt: new Date().toISOString()
  }
  console.log(`G3 resource performance: ${JSON.stringify(metrics)}`)
  await testInfo.attach('g3-resource-performance.json', {
    body: JSON.stringify(metrics, null, 2),
    contentType: 'application/json'
  })

  expect(firstOpenMs, 'first resource-page open').toBeLessThanOrEqual(FIRST_OPEN_BUDGET_MS)
  expect(reopenMs, 'loaded resource-page reopen').toBeLessThanOrEqual(REOPEN_BUDGET_MS)
  expect(searchP95Ms, 'resource search p95').toBeLessThanOrEqual(SEARCH_P95_BUDGET_MS)
  expect(initialCatalogBuildMs, 'initial catalog build').toBeLessThanOrEqual(
    CATALOG_BUILD_BUDGET_MS
  )
})
