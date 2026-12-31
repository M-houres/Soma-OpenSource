import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { startSomaAccountService } from './fixtures/soma-account-service'

test.use({ windowMode: 'normal' })

type ResourceLayoutMeasurement = {
  viewportWidth: number
  documentOverflow: boolean
  firstRowCount: number
  gridTemplateColumns: string
  columnCount: number
  gridRight: number
  maxCardRight: number
  maxCardLeft: number
  cardWidths: number[]
  cardCount: number
}

const captureRoot = join(process.cwd(), '.artifacts', 'audit-r2', 'resource-layout')

const openNavigation = async (page: Page, name: RegExp): Promise<void> => {
  await page.getByRole('navigation', { name: 'Soma 导航' }).getByRole('button', { name }).click()
}

const measureResourceLayout = async (page: Page): Promise<ResourceLayoutMeasurement> =>
  page.evaluate(() => {
    const firstCard = document.querySelector<HTMLElement>('[data-soma-resource-card="true"]')
    const grid = firstCard?.parentElement
    if (!grid) throw new Error('Resource grid is not rendered.')
    const cards = [...grid.querySelectorAll<HTMLElement>('[data-soma-resource-card="true"]')]
    const rects = cards.map((card) => card.getBoundingClientRect())
    const firstTop = rects[0]?.top ?? 0
    const firstRow = rects.filter((rect) => Math.abs(rect.top - firstTop) < 2)
    const gridRect = grid.getBoundingClientRect()
    return {
      viewportWidth: window.innerWidth,
      documentOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      firstRowCount: firstRow.length,
      gridTemplateColumns: getComputedStyle(grid).gridTemplateColumns,
      columnCount: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      gridRight: Number(gridRect.right.toFixed(2)),
      maxCardRight: Number(Math.max(...rects.map((rect) => rect.right)).toFixed(2)),
      maxCardLeft: Number(Math.min(...rects.map((rect) => rect.left)).toFixed(2)),
      cardWidths: firstRow.map((rect) => Number(rect.width.toFixed(2))),
      cardCount: cards.length
    }
  })

test('keeps resource catalogs readable without horizontal overflow', async ({ app }) => {
  test.setTimeout(360_000)
  await mkdir(captureRoot, { recursive: true })

  const operations = await startSomaAccountService({
    modelKey: 'soma-research',
    modelDisplayName: 'Soma Research'
  })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    const page = await app.completeOnboarding()
    await page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
    await app.setMainWindowZoomFactor(1)

    const measurements: Record<string, unknown>[] = []

    for (const [width, height] of [
      [1280, 900],
      [1440, 900],
      [1920, 1080]
    ] as const) {
      await app.setMainWindowSize(width, height)
      await page.waitForTimeout(500)

      await openNavigation(page, /科研技能库/)
      await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
      await page.locator('[data-testid^="skill-domain-card-"]').first().click()
      await expect(page.getByTestId('skill-components-view')).toBeVisible()
      await expect(page.locator('[data-soma-resource-card="true"]').first()).toBeVisible()
      const skills = await measureResourceLayout(page)
      expect(skills.documentOverflow).toBe(false)
      // Skills use a two-column rhythm so titles and status stay readable.
      expect(skills.columnCount).toBe(2)
      expect(skills.maxCardRight).toBeLessThanOrEqual(skills.gridRight + 1)
      measurements.push({ view: 'skills', width, height, ...skills })
      await page.screenshot({
        path: join(captureRoot, `skills-${width}.png`),
        animations: 'disabled'
      })

      await openNavigation(page, /科研数据库/)
      await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
      await expect(page.locator('[data-soma-resource-card="true"]').first()).toBeVisible()
      const connectors = await measureResourceLayout(page)
      expect(connectors.documentOverflow).toBe(false)
      expect(connectors.columnCount).toBe(2)
      expect(connectors.maxCardRight).toBeLessThanOrEqual(connectors.gridRight + 1)
      measurements.push({ view: 'connectors', width, height, ...connectors })
      await page.screenshot({
        path: join(captureRoot, `connectors-${width}.png`),
        animations: 'disabled'
      })
    }

    await app.setMainWindowSize(1440, 900)
    await page.waitForTimeout(500)
    await page.getByRole('textbox', { name: '搜索科研数据库或数据源', exact: true }).fill('NHANES')
    await expect(page.getByTestId('database-source-SOMA-DB-0001')).toBeVisible()
    const sources = await measureResourceLayout(page)
    expect(sources.documentOverflow).toBe(false)
    expect(sources.maxCardRight).toBeLessThanOrEqual(sources.gridRight + 1)
    measurements.push({ view: 'sources', width: 1440, height: 900, ...sources })
    await page.screenshot({ path: join(captureRoot, 'sources-1440.png'), animations: 'disabled' })

    await page.getByTestId('database-source-SOMA-DB-0001').click()
    await expect(page.getByTestId('resource-detail-page')).toContainText('NHANES')
    await page.screenshot({
      path: join(captureRoot, 'source-detail-1440.png'),
      animations: 'disabled'
    })

    await writeFile(
      join(captureRoot, 'measurements.json'),
      `${JSON.stringify({ capturedAt: new Date().toISOString(), measurements }, null, 2)}\n`,
      'utf8'
    )
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolve, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
