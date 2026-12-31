import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { openSettingsPage, setTheme } from './fixtures/settings-preferences'
import { SOMA_CASE_STORE_CLIENT_ENABLED } from '../src/renderer/src/pages/soma/soma-case-store-gate'

test.use({ windowMode: 'normal' })

type Theme = 'Dark' | 'Light'

type WindowMatrixCase = Readonly<{
  height: number
  label: string
  theme: Theme
  width: number
  zoom: number
}>

type WindowController = Readonly<{
  setMainWindowSize: (width: number, height: number) => Promise<void>
  setMainWindowZoomFactor: (factor: number) => Promise<void>
}>

const WINDOW_MATRIX: readonly WindowMatrixCase[] = [
  { label: '100-light', width: 1440, height: 900, zoom: 1, theme: 'Light' },
  { label: '125-light', width: 1440, height: 900, zoom: 1.25, theme: 'Light' },
  { label: '150-light', width: 1440, height: 900, zoom: 1.5, theme: 'Light' },
  { label: '150-dark', width: 1440, height: 900, zoom: 1.5, theme: 'Dark' },
  { label: '150-light-narrow', width: 900, height: 700, zoom: 1.5, theme: 'Light' },
  { label: '150-dark-narrow', width: 900, height: 700, zoom: 1.5, theme: 'Dark' }
]

const expectNoHorizontalOverflow = async (page: Page, label: string): Promise<void> => {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const client = document.documentElement.clientWidth
          return (
            document.documentElement.scrollWidth <= client + 1 &&
            document.body.scrollWidth <= client + 1
          )
        }),
      { message: `${label} must not overflow horizontally` }
    )
    .toBe(true)
}

const expectHorizontallyReachable = async (
  page: Page,
  locator: Locator,
  label: string
): Promise<void> => {
  await locator.scrollIntoViewIfNeeded()
  await expect(locator, label).toBeVisible()
  await expect
    .poll(
      async () => {
        const [viewportWidth, box] = await Promise.all([
          page.evaluate(() => window.innerWidth),
          locator.boundingBox()
        ])
        return Boolean(
          box && box.width > 0 && box.x >= -1 && box.x + box.width <= viewportWidth + 1
        )
      },
      {
        message: `${label} must settle inside the viewport instead of remaining clipped or collapsed`
      }
    )
    .toBe(true)
}

const openSomaNavigation = async (page: Page): Promise<Locator> => {
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  if (!(await navigation.isVisible())) {
    await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
    await expect(navigation).toBeVisible()
  }
  return navigation
}

const clickSomaNavigation = async (page: Page, name: string | RegExp): Promise<void> => {
  const navigation = await openSomaNavigation(page)
  await navigation.getByRole('button', { name }).click()
}

const openSettingsFromSomaNavigation = async (page: Page, section: string): Promise<Locator> => {
  return openSettingsPage(page, section)
}

const applyWindowCase = async (
  page: Page,
  app: WindowController,
  entry: WindowMatrixCase,
  currentTheme: Theme
): Promise<Theme> => {
  await app.setMainWindowZoomFactor(1)
  await app.setMainWindowSize(1440, 900)
  if (currentTheme !== entry.theme) {
    await setTheme(page, entry.theme)
  }
  await app.setMainWindowSize(entry.width, entry.height)
  await app.setMainWindowZoomFactor(entry.zoom)
  await expect
    .poll(() => page.evaluate(() => window.innerWidth), {
      message: `${entry.label} must apply the requested native window size and zoom`
    })
    .toBeLessThanOrEqual(Math.ceil(entry.width / entry.zoom) + 2)
  await expectNoHorizontalOverflow(page, entry.label)
  return entry.theme
}

test('G3 keeps current research, resource and Settings surfaces reachable across the Windows window matrix', async ({
  app
}, testInfo) => {
  test.setTimeout(480_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(1440, 900)
  await app.setMainWindowZoomFactor(1)
  await setTheme(page, 'Light')

  let currentTheme: Theme = 'Light'
  for (const entry of WINDOW_MATRIX) {
    currentTheme = await applyWindowCase(page, app, entry, currentTheme)
    testInfo.annotations.push({
      type: 'window-matrix',
      description: `${entry.label}: ${entry.width}x${entry.height} @ ${entry.zoom * 100}%`
    })

    await clickSomaNavigation(page, /^New research$/)
    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await editor.fill(`窗口矩阵草稿 ${entry.label}`)
    await expect(editor).toContainText(`窗口矩阵草稿 ${entry.label}`)
    await expectHorizontallyReachable(page, editor, `${entry.label} research editor`)
    await expectNoHorizontalOverflow(page, `${entry.label} new research`)

    await clickSomaNavigation(page, /Research skills/)
    await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible({
      timeout: 60_000
    })
    const skillSearch = page.getByRole('textbox', { name: 'Search research Skills' })
    await skillSearch.fill('文献综述')
    const skillCard = page.getByTestId('resource-skill-literature-review')
    await expectHorizontallyReachable(page, skillCard, `${entry.label} skill card`)
    const skillDetailsButton = page.getByTestId('details-skill-literature-review')
    await skillCard.hover()
    await skillDetailsButton.click()
    const skillDetails = page.getByTestId('skill-details-literature-review')
    await expect(skillDetails).toBeVisible()
    await expect(skillDetails).toContainText('研究问题、检索范围')
    await expectHorizontallyReachable(page, skillDetails, `${entry.label} skill details`)
    await page.getByRole('button', { name: 'Back to skills', exact: true }).click()
    await expect(skillDetails).toBeHidden()
    await expectNoHorizontalOverflow(page, `${entry.label} research skills`)

    await clickSomaNavigation(page, /^Research databases$/)
    await expect(
      page.getByRole('heading', { name: 'Research databases', exact: true })
    ).toBeVisible({ timeout: 60_000 })
    const connectorSearch = page.getByRole('textbox', { name: 'Search research data sources' })
    await connectorSearch.fill('Europe PMC')
    const connectorCard = page.getByTestId('resource-connector-pubmed')
    await expectHorizontallyReachable(page, connectorCard, `${entry.label} connector card`)
    const connectorDetailsButton = page.getByTestId('details-connector-pubmed')
    await connectorCard.hover()
    await connectorDetailsButton.click()
    const connectorDetails = page.getByTestId('connector-details-pubmed')
    await expect(connectorDetails).toBeVisible()
    await expect(connectorDetails).toContainText(
      'Enabling only allows Agent calls. It does not mean authorization or external service connection testing has passed.'
    )
    await expectHorizontallyReachable(page, connectorDetails, `${entry.label} connector details`)
    await page.getByRole('button', { name: 'Back to connectors', exact: true }).click()
    await expect(connectorDetails).toBeHidden()
    await expectNoHorizontalOverflow(page, `${entry.label} research databases`)

    if (SOMA_CASE_STORE_CLIENT_ENABLED) {
      await clickSomaNavigation(page, /Research case store/)
      await expect(
        page.getByRole('heading', { name: 'Research case store', exact: true })
      ).toBeVisible({ timeout: 60_000 })
      await page.getByRole('tab', { name: 'All cases', exact: true }).click()
      const caseCard = page.locator('[data-case-key="pubmed-evidence-map-001@1.0.0"]')
      await expect(caseCard).toBeVisible({ timeout: 60_000 })
      await expectHorizontallyReachable(page, caseCard, `${entry.label} case card`)
      await expectNoHorizontalOverflow(page, `${entry.label} case store`)
    }

    const settings = await openSettingsFromSomaNavigation(page, 'General')
    await expect(settings.getByRole('heading', { name: 'Appearance', exact: true })).toBeVisible()
    const settingsNavigation = settings.locator('nav[aria-label="Settings"]')
    const settingsSearch = settings.getByPlaceholder('Search settings')
    if ((await settingsNavigation.getAttribute('aria-hidden')) === 'true') {
      await settings.getByRole('button', { name: 'Open settings navigation' }).click()
    }
    await expect(settingsNavigation).not.toHaveAttribute('aria-hidden', 'true')
    await expectHorizontallyReachable(page, settingsSearch, `${entry.label} settings search`)
    await expectNoHorizontalOverflow(page, `${entry.label} settings`)
    await page.screenshot({
      path: testInfo.outputPath(`g3-window-matrix-${entry.label}-settings.png`),
      fullPage: true
    })
    await settings.getByRole('button', { name: /^(Close settings|Back to app)$/ }).click()
    await expect(settings).toBeHidden()
  }
})

test('G3 keeps a real executed case workbench usable across the Windows window matrix', async ({
  app
}, testInfo) => {
  test.skip(
    !SOMA_CASE_STORE_CLIENT_ENABLED,
    'Research case store is disabled by the current GA client kill switch.'
  )
  test.setTimeout(600_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(1440, 900)
  await app.setMainWindowZoomFactor(1)
  await setTheme(page, 'Light')

  await clickSomaNavigation(page, /Research case store/)
  await expect(page.getByRole('heading', { name: 'Research case store', exact: true })).toBeVisible(
    { timeout: 60_000 }
  )
  await page.getByRole('tab', { name: 'All cases', exact: true }).click()
  const card = page.locator('[data-case-key="pubmed-evidence-map-001@1.0.0"]')
  await expect(card).toBeVisible({ timeout: 60_000 })
  await card.locator('[data-case-action="import"]').click()
  await expect(page.getByRole('heading', { name: 'TP53-结直肠癌跨源文献证据地图' })).toBeVisible({
    timeout: 90_000
  })

  await page.locator('[data-case-action="run-case"]').click()
  // The bundled content-addressed snapshots make the default case independent of live upstream
  // revisions. A failed terminal state here is a product regression, not an acceptable outcome.
  await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible({
    timeout: 180_000
  })
  await expect(page.getByText('Execution timeline', { exact: true })).toBeVisible()

  let currentTheme: Theme = 'Light'
  for (const entry of WINDOW_MATRIX) {
    currentTheme = await applyWindowCase(page, app, entry, currentTheme)
    testInfo.annotations.push({
      type: 'workbench-matrix',
      description: `${entry.label}: ${entry.width}x${entry.height} @ ${entry.zoom * 100}%`
    })

    await expect(page.getByRole('heading', { name: 'TP53-结直肠癌跨源文献证据地图' })).toBeVisible()
    await expectHorizontallyReachable(
      page,
      page.getByRole('button', { name: 'Back to case store', exact: true }),
      `${entry.label} back to case store`
    )
    await expectHorizontallyReachable(
      page,
      page.locator('[data-case-action="run-case"]'),
      `${entry.label} run case`
    )
    const timeline = page.getByText('Execution timeline', { exact: true })
    await expectHorizontallyReachable(page, timeline, `${entry.label} execution timeline`)
    const resultFile = page.locator('[data-artifact-path="results/summary.md"]')
    await expectHorizontallyReachable(page, resultFile, `${entry.label} result file`)
    await expectNoHorizontalOverflow(page, `${entry.label} case workbench`)

    await resultFile.click()
    await expect(page.locator('pre').filter({ hasText: 'PubMed' }).first()).toBeVisible()
    await expectNoHorizontalOverflow(page, `${entry.label} case artifact preview`)
    await page.screenshot({
      path: testInfo.outputPath(`g3-workbench-matrix-${entry.label}.png`),
      fullPage: true
    })
  }
})
