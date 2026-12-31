import { expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'

const evidenceDir = resolve(process.cwd(), 'docs/evidence/2026-10-26/e2e-resources')
const captureEvidence = process.env.SOMA_CAPTURE_EVIDENCE === '1'

test.skip(
  !captureEvidence,
  'Set SOMA_CAPTURE_EVIDENCE=1 to refresh the V18 resource evidence bundle.'
)

const applyDocumentTheme = async (page: Page, theme: 'light' | 'dark'): Promise<void> => {
  await page.evaluate((nextTheme) => {
    localStorage.setItem('open-science-theme', nextTheme)
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'open-science-theme', storageArea: localStorage })
    )
  }, theme)
  if (theme === 'dark') {
    await expect(page.locator('html')).toHaveClass(/dark/)
  } else {
    await expect(page.locator('html')).not.toHaveClass(/dark/)
  }
}

const clickResourceNavigation = async (page: Page, name: RegExp): Promise<void> => {
  const direct = page.getByRole('button', { name })
  if (await direct.isVisible().catch(() => false)) {
    await direct.click()
    return
  }
  await page.getByRole('button', { name: /打开导航|Open navigation/ }).click()
  await page.getByRole('button', { name }).click()
}

const waitForFirstRowImages = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('[data-soma-resource-card="true"]')]
    const firstTop = cards[0]?.getBoundingClientRect().top
    const firstRow = cards.filter(
      (card) => Math.abs(card.getBoundingClientRect().top - (firstTop ?? 0)) < 2
    )
    return firstRow.every((card) =>
      [...card.querySelectorAll<HTMLImageElement>('img')].every((image) => image.complete)
    )
  })
}

const measureResourcePage = async (
  page: Page,
  view: 'skills' | 'connectors' | 'sources'
): Promise<Record<string, unknown>> =>
  page.evaluate((resourceView) => {
    const grid = document.querySelector<HTMLElement>('[data-testid="resource-results-grid"]')
    if (!grid) throw new Error('Resource grid is not rendered.')
    const cards = [...grid.querySelectorAll<HTMLElement>('[data-soma-resource-card="true"]')]
    const rects = cards.map((card) => card.getBoundingClientRect())
    const firstTop = rects[0]?.top ?? 0
    const firstRow = rects.filter((rect) => Math.abs(rect.top - firstTop) < 2)
    const firstRowCards = cards.filter(
      (card) => Math.abs(card.getBoundingClientRect().top - firstTop) < 2
    )
    const identitySelector =
      resourceView === 'sources' ? '[data-soma-database-source-logo]' : '[data-soma-resource-logo]'
    const identities = firstRowCards
      .map((card) => card.querySelector<HTMLElement>(identitySelector))
      .filter((identity): identity is HTMLElement => identity !== null)
    const identityValues = identities.map((identity) =>
      identity.getAttribute(
        resourceView === 'sources' ? 'data-soma-database-source-logo' : 'data-soma-resource-logo'
      )
    )
    return {
      view: resourceView,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio
      },
      documentOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      cardCount: cards.length,
      firstRowCount: firstRow.length,
      cardWidths: firstRow.map((rect) => Number(rect.width.toFixed(2))),
      cardHeights: [...new Set(rects.map((rect) => Number(rect.height.toFixed(2))))],
      contentWidth: Number(grid.getBoundingClientRect().width.toFixed(2)),
      gridTemplateColumns: getComputedStyle(grid).gridTemplateColumns,
      columnGap: getComputedStyle(grid).columnGap,
      rowGap: getComputedStyle(grid).rowGap,
      firstRowIdentities: identityValues,
      officialIdentityCount: identityValues.filter(
        (value) => value && value !== 'soma' && !value.startsWith('soma:')
      ).length,
      fallbackIdentityCount: identityValues.filter(
        (value) => value === 'soma' || value?.startsWith('soma:')
      ).length,
      firstCardTitle: firstRowCards[0]
        ?.querySelector<HTMLElement>('h4, [title]')
        ?.textContent?.trim(),
      firstCardText: firstRowCards[0]?.textContent?.trim()
    }
  }, view)

test('captures the V18 source directory and desktop-grade resource catalog', async ({ app }) => {
  test.setTimeout(360_000)
  await mkdir(evidenceDir, { recursive: true })

  const page = await app.completeOnboarding()
  await applyDocumentTheme(page, 'light')
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  await app.setMainWindowZoomFactor(1)
  await app.setMainWindowSize(1440, 900)
  await page.waitForTimeout(500)

  await clickResourceNavigation(page, /科研技能库/)
  await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
  await waitForFirstRowImages(page)
  const skills1440 = await measureResourcePage(page, 'skills')
  await page.screenshot({ path: join(evidenceDir, '01-skills-1440.png'), animations: 'disabled' })

  await clickResourceNavigation(page, /科研数据库/)
  await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
  await waitForFirstRowImages(page)
  const connectors1440 = await measureResourcePage(page, 'connectors')
  await page.screenshot({
    path: join(evidenceDir, '02-connectors-1440.png'),
    animations: 'disabled'
  })

  await page.getByTestId('database-view-sources').click()
  await expect(page.getByTestId('database-source-SOMA-DB-0001')).toBeVisible()
  await waitForFirstRowImages(page)
  const sources1440 = await measureResourcePage(page, 'sources')
  await page.screenshot({ path: join(evidenceDir, '03-sources-1440.png'), animations: 'disabled' })

  const search = page.locator('input[aria-label="搜索数据库"]')
  await search.fill('NHANES')
  await expect(page.getByTestId('database-source-SOMA-DB-0001')).toBeVisible()
  await expect(page.getByTestId('database-source-SOMA-DB-0001')).toHaveAttribute(
    'data-access-state',
    'direct'
  )
  await page.getByTestId('database-source-SOMA-DB-0001').click()
  await expect(page.getByTestId('resource-detail-page')).toContainText('NHANES')
  await expect(page.getByTestId('database-source-details-SOMA-DB-0001')).toContainText('资源类型')
  await expect(page.getByTestId('database-source-details-SOMA-DB-0001')).toContainText('使用边界')
  await expect(page.getByTestId('database-source-details-SOMA-DB-0001')).toContainText('直取')
  await page.screenshot({
    path: join(evidenceDir, '04-source-detail-1440.png'),
    animations: 'disabled'
  })
  await page.getByTestId('resource-detail-close').click()
  await expect(page.getByTestId('resource-detail-page')).toHaveCount(0)

  for (const [query, id, state] of [
    ['SEER', 'SOMA-DB-0002', 'application'],
    ['UK Biobank', 'SOMA-DB-0006', 'paid'],
    ['CHARLS', 'SOMA-DB-0008', 'login'],
    ['bioRxiv', 'SOMA-DB-0022', 'directory']
  ] as const) {
    await search.fill(query)
    await expect(page.getByTestId(`database-source-${id}`)).toHaveAttribute(
      'data-access-state',
      state
    )
  }

  await search.fill('')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

  await app.setMainWindowSize(1920, 1080)
  await page.waitForTimeout(500)
  await waitForFirstRowImages(page)
  const sources1920 = await measureResourcePage(page, 'sources')
  await page.screenshot({ path: join(evidenceDir, '05-sources-1920.png'), animations: 'disabled' })

  await applyDocumentTheme(page, 'dark')
  await app.setMainWindowSize(1440, 900)
  await page.waitForTimeout(500)
  await waitForFirstRowImages(page)
  const sourcesDark = await measureResourcePage(page, 'sources')
  await page.screenshot({
    path: join(evidenceDir, '06-sources-dark-1440.png'),
    animations: 'disabled'
  })

  await applyDocumentTheme(page, 'light')
  await app.setMainWindowZoomFactor(1.5)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(965)
  await page.waitForTimeout(800)
  await waitForFirstRowImages(page)
  const sources150 = await measureResourcePage(page, 'sources')
  await app.captureMainWindow()
  await page.waitForTimeout(250)
  await writeFile(join(evidenceDir, '07-sources-150-light-1440.png'), await app.captureMainWindow())

  await writeFile(
    join(evidenceDir, 'measurements.json'),
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        locale: 'zh-Hans',
        sourceDirectoryTotal: 240,
        callableConnectorTotal: 37,
        sources1440,
        connectors1440,
        skills1440,
        sources1920,
        sourcesDark,
        sources150
      },
      null,
      2
    ) + '\n',
    'utf8'
  )
})
