import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { startSomaAccountService } from './fixtures/soma-account-service'

const captureEvidence = process.env.SOMA_CAPTURE_RESOURCE_DETAIL === '1'
const evidenceDir = resolve(
  process.cwd(),
  process.env.SOMA_CAPTURE_RESOURCE_DETAIL_DIR ?? '.artifacts/resource-detail-20261031'
)

test.skip(
  !captureEvidence,
  'Set SOMA_CAPTURE_RESOURCE_DETAIL=1 to refresh resource detail visual evidence.'
)

test.use({ windowMode: 'normal' })

const applyTheme = async (page: Page, theme: 'light' | 'dark'): Promise<void> => {
  await page.evaluate((nextTheme) => {
    localStorage.setItem('open-science-theme', nextTheme)
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'open-science-theme', storageArea: localStorage })
    )
  }, theme)
  if (theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
  else await expect(page.locator('html')).not.toHaveClass(/dark/)
}

const openResourcePage = async (page: Page, name: RegExp): Promise<void> => {
  // The start surface repeats these labels in its resource rail; scope to the primary navigation.
  const navigation = page.getByRole('navigation', { name: 'Soma 导航' })
  await navigation.getByRole('button', { name }).click()
}

const capture = async (
  page: Page,
  label: string,
  metrics: Array<Record<string, unknown>>
): Promise<void> => {
  await page.waitForTimeout(300)
  const layout = await page.evaluate(() => {
    const detail = document.querySelector<HTMLElement>('[data-testid="resource-detail-page"]')
    const heading = detail?.querySelector<HTMLElement>('h1')
    const rect = detail?.getBoundingClientRect()
    return {
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      detail: rect
        ? {
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            width: Math.round(rect.width)
          }
        : null,
      headingFontSize: heading ? getComputedStyle(heading).fontSize : null,
      headingLineHeight: heading ? getComputedStyle(heading).lineHeight : null,
      dark: document.documentElement.classList.contains('dark')
    }
  })
  await page.screenshot({ path: join(evidenceDir, `${label}.png`), animations: 'disabled' })
  metrics.push({ label, ...layout })
}

test('captures skill and database detail surfaces', async ({ app }) => {
  test.setTimeout(420_000)
  await mkdir(evidenceDir, { recursive: true })
  const metrics: Array<Record<string, unknown>> = []

  const operations = await startSomaAccountService({
    modelKey: 'soma-research',
    modelDisplayName: 'Soma Research'
  })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
    const page = await app.restartWithBrandFixture('onboarding')
    await app.setMainWindowSize(1440, 900)
    await app.setMainWindowZoomFactor(1)
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
    await applyTheme(page, 'light')

    await openResourcePage(page, /科研技能库/)
    await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
    await page.getByTestId('skill-domain-card-research-computing-data-engineering').click()
    await expect(page.getByTestId('skill-components-view')).toBeVisible()
    const skillCard = page.locator('[data-soma-resource-card="true"]').first()
    await expect(skillCard).toBeVisible()
    await skillCard.locator('button').first().click()
    await expect(page.getByTestId('resource-detail-page')).toBeVisible()
    await capture(page, 'skill-detail-1440-light', metrics)

    await app.setMainWindowSize(1024, 768)
    await capture(page, 'skill-detail-1024-light', metrics)

    await app.setMainWindowSize(1440, 900)
    await applyTheme(page, 'dark')
    await capture(page, 'skill-detail-1440-dark', metrics)

    await applyTheme(page, 'light')
    await page.getByTestId('resource-detail-close').click()
    await openResourcePage(page, /科研数据库/)
    await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
    const sourceCard = page.locator('[data-resource-kind="database-source"]').first()
    await expect(sourceCard).toBeVisible()
    await sourceCard.getByRole('button').first().click()
    await expect(page.getByTestId('resource-detail-page')).toBeVisible()
    await capture(page, 'database-detail-1440-light', metrics)

    await app.setMainWindowSize(1024, 768)
    await capture(page, 'database-detail-1024-light', metrics)

    await app.setMainWindowSize(1440, 900)
    await applyTheme(page, 'dark')
    await capture(page, 'database-detail-1440-dark', metrics)

    await writeFile(
      join(evidenceDir, 'metrics.json'),
      `${JSON.stringify({ metrics }, null, 2)}\n`,
      'utf8'
    )
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolveClose, reject) =>
      operations.server.close((error) => (error ? reject(error) : resolveClose()))
    )
  }
})
