import { expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'

const evidenceDir = resolve(process.cwd(), 'docs/evidence/2026-10-26/e2e-shell')
const captureEvidence = process.env.SOMA_CAPTURE_EVIDENCE === '1'

test.skip(!captureEvidence, 'Set SOMA_CAPTURE_EVIDENCE=1 to refresh the A2 evidence bundle.')

const measureResourcePage = async (
  page: Page,
  kind: 'skills' | 'connectors'
): Promise<Record<string, unknown>> =>
  page.evaluate((resourceKind) => {
    const grid = document.querySelector<HTMLElement>('[data-testid="resource-results-grid"]')
    if (!grid) throw new Error('Resource grid is not rendered.')
    const domainFilter = document.querySelector<HTMLElement>(
      '[data-testid="resource-domain-filter"]'
    )
    const domainChips = domainFilter
      ? [...domainFilter.querySelectorAll<HTMLElement>('button')]
      : []
    const cards = [...grid.querySelectorAll<HTMLElement>('[data-soma-resource-card="true"]')]
    const rects = cards.map((card) => card.getBoundingClientRect())
    const firstTop = rects[0]?.top ?? 0
    const firstRow = rects.filter((rect) => Math.abs(rect.top - firstTop) < 2)
    const firstCard = cards[0]
    const title = firstCard?.querySelector<HTMLElement>('h4')
    const description = firstCard?.querySelector<HTMLElement>('p')
    const icon = firstCard?.querySelector<HTMLElement>('[data-soma-resource-icon]')
    const logo = firstCard?.querySelector<HTMLElement>('[data-soma-resource-logo]')
    const logoImage = logo?.querySelector<HTMLImageElement>('img')
    const status = firstCard?.querySelector<HTMLElement>('span[class*="bg-bg-200"]')
    const style = firstCard ? getComputedStyle(firstCard) : undefined
    const iconStyle = icon ? getComputedStyle(icon) : undefined
    const surfaceStyle = getComputedStyle(grid)
    const domainChipRects = domainChips.map((chip) => chip.getBoundingClientRect())
    const domainRight = domainFilter?.getBoundingClientRect().right ?? 0
    return {
      kind: resourceKind,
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
      domainFilter: domainFilter
        ? {
            width: Number(domainFilter.getBoundingClientRect().width.toFixed(2)),
            clientWidth: domainFilter.clientWidth,
            scrollWidth: domainFilter.scrollWidth,
            display: getComputedStyle(domainFilter).display,
            flexWrap: getComputedStyle(domainFilter).flexWrap,
            overflowX: getComputedStyle(domainFilter).overflowX,
            rowCount: new Set(
              domainChips.map((chip) => Number(chip.getBoundingClientRect().top.toFixed(1)))
            ).size,
            maxItemRight: domainChipRects.length
              ? Number(Math.max(...domainChipRects.map((rect) => rect.right)).toFixed(2))
              : null,
            overflowsContainer: domainChipRects.some((rect) => rect.right > domainRight + 0.5),
            items: domainChips.map((chip) => {
              const rect = chip.getBoundingClientRect()
              return {
                text: chip.textContent,
                left: Number(rect.left.toFixed(2)),
                right: Number(rect.right.toFixed(2)),
                width: Number(rect.width.toFixed(2)),
                top: Number(rect.top.toFixed(2))
              }
            })
          }
        : null,
      columnGap: getComputedStyle(grid).columnGap,
      rowGap: getComputedStyle(grid).rowGap,
      gridClass: grid.className,
      gridTemplateColumns: getComputedStyle(grid).gridTemplateColumns,
      gridColumnCount: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length,
      titleFontSizes: title ? [getComputedStyle(title).fontSize] : [],
      descriptionFontSizes: description ? [getComputedStyle(description).fontSize] : [],
      statusFontSizes: status ? [getComputedStyle(status).fontSize] : [],
      icon: icon
        ? {
            size: Number(icon.getBoundingClientRect().width.toFixed(2)),
            backgroundImage: iconStyle?.backgroundImage,
            borderColor: iconStyle?.borderColor,
            color: iconStyle?.color
          }
        : null,
      logo: logo
        ? {
            key: logo.getAttribute('data-soma-resource-logo'),
            size: Number(logo.getBoundingClientRect().width.toFixed(2)),
            imageSize: logoImage
              ? Number(logoImage.getBoundingClientRect().width.toFixed(2))
              : null,
            asset: logoImage?.getAttribute('src')?.split('/').at(-1) ?? null
          }
        : null,
      card: style
        ? {
            borderRadius: style.borderRadius,
            borderColor: style.borderColor,
            boxShadow: style.boxShadow,
            backgroundColor: style.backgroundColor
          }
        : null,
      resultSurface: {
        borderRadius: surfaceStyle.borderRadius,
        borderColor: surfaceStyle.borderColor,
        boxShadow: surfaceStyle.boxShadow,
        backgroundColor: surfaceStyle.backgroundColor
      },
      firstRowTitles: firstRow.map((_, index) => cards[index]?.querySelector('h4')?.textContent)
    }
  }, kind)

test('captures A2 resource-directory and account-entry acceptance evidence', async ({ app }) => {
  test.setTimeout(240_000)
  await mkdir(evidenceDir, { recursive: true })

  const page = await app.completeOnboarding()
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  await app.setMainWindowSize(1440, 900)
  await page.waitForTimeout(400)

  const accountButton = page.locator('[data-soma-account-button="true"]')
  await expect(accountButton).toBeVisible()
  await expect(accountButton).toContainText('我的')

  await page.getByRole('button', { name: /科研技能库/ }).click()
  await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
  await page.waitForTimeout(400)

  const skills1440 = await measureResourcePage(page, 'skills')
  await page.screenshot({
    path: join(evidenceDir, '03-skills-1440.png'),
    animations: 'disabled'
  })
  await page.locator('[data-soma-sidebar-footer="true"]').screenshot({
    path: join(evidenceDir, '01-footer-expanded-1440.png'),
    animations: 'disabled'
  })

  const firstSkillCard = page.locator('[data-resource-kind="skill"]').first()
  await firstSkillCard.hover()
  await firstSkillCard.getByRole('button', { name: '详情', exact: true }).click()
  await expect(page.getByTestId('resource-detail-sheet')).toBeVisible()
  await page.screenshot({
    path: join(evidenceDir, '04-skill-detail-1440.png'),
    animations: 'disabled'
  })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('resource-detail-sheet')).toBeHidden()

  await page.getByRole('button', { name: '收起侧边栏', exact: true }).click()
  await page.waitForTimeout(250)
  await page.locator('[data-soma-sidebar-footer="true"]').screenshot({
    path: join(evidenceDir, '02-footer-collapsed-1440.png'),
    animations: 'disabled'
  })
  await page.getByRole('button', { name: '展开侧边栏', exact: true }).click()
  await page.waitForTimeout(250)

  await page.getByRole('button', { name: /科研数据库/ }).click()
  await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
  await page.waitForTimeout(400)
  const connectors1440 = await measureResourcePage(page, 'connectors')
  await page.screenshot({
    path: join(evidenceDir, '05-connectors-1440.png'),
    animations: 'disabled'
  })

  const firstConnectorCard = page.locator('[data-resource-kind="connector"]').first()
  await firstConnectorCard.hover()
  await firstConnectorCard.getByRole('button', { name: '详情', exact: true }).click()
  await expect(page.getByTestId('resource-detail-sheet')).toBeVisible()
  await page.screenshot({
    path: join(evidenceDir, '06-connector-detail-1440.png'),
    animations: 'disabled'
  })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('resource-detail-sheet')).toBeHidden()

  await app.setMainWindowSize(1920, 1080)
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /科研技能库/ }).click()
  await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
  await page.waitForTimeout(400)
  const skills1920 = await measureResourcePage(page, 'skills')
  await page.screenshot({
    path: join(evidenceDir, '07-skills-1920.png'),
    animations: 'disabled'
  })

  await page.getByRole('button', { name: /科研数据库/ }).click()
  await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
  await page.waitForTimeout(400)
  const connectors1920 = await measureResourcePage(page, 'connectors')
  await page.screenshot({
    path: join(evidenceDir, '08-connectors-1920.png'),
    animations: 'disabled'
  })

  const footer = await page.evaluate(() => {
    const footerElement = document.querySelector<HTMLElement>('[data-soma-sidebar-footer="true"]')
    const row = document.querySelector<HTMLElement>('[data-testid="soma-sidebar-utility-row"]')
    const settings = document.querySelector<HTMLButtonElement>('[data-soma-settings-button="true"]')
    const account = document.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    const footerRect = footerElement?.getBoundingClientRect()
    const rowRect = row?.getBoundingClientRect()
    const settingsRect = settings?.getBoundingClientRect()
    const accountRect = account?.getBoundingClientRect()
    return {
      footer: footerRect
        ? {
            width: footerRect.width,
            height: footerRect.height,
            left: footerRect.left,
            top: footerRect.top
          }
        : null,
      utilityRow: rowRect
        ? {
            width: rowRect.width,
            height: rowRect.height,
            left: rowRect.left,
            top: rowRect.top
          }
        : null,
      settings: settingsRect
        ? {
            width: settingsRect.width,
            height: settingsRect.height,
            left: settingsRect.left,
            top: settingsRect.top
          }
        : null,
      account: accountRect
        ? {
            width: accountRect.width,
            height: accountRect.height,
            left: accountRect.left,
            top: accountRect.top
          }
        : null,
      sameRow: Boolean(settingsRect && accountRect && settingsRect.top === accountRect.top),
      visibleAccountText: account?.textContent,
      settingsTitle: settings?.getAttribute('title'),
      accountTitle: account?.getAttribute('title')
    }
  })

  await writeFile(
    join(evidenceDir, 'measurements.json'),
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        locale: 'zh-Hans',
        zoomFactor: 1,
        footer,
        skills1440,
        connectors1440,
        skills1920,
        connectors1920
      },
      null,
      2
    ) + '\n',
    'utf8'
  )
})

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

test('captures dark, 150% zoom, hover, and integrated source evidence', async ({ app }) => {
  test.setTimeout(360_000)
  await mkdir(evidenceDir, { recursive: true })

  const page = await app.completeOnboarding()
  await applyDocumentTheme(page, 'light')
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  await app.setMainWindowZoomFactor(1)
  await app.setMainWindowSize(1440, 900)
  await page.waitForTimeout(400)

  await clickResourceNavigation(page, /科研技能库/)
  await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
  await page.locator('[data-resource-kind="skill"]').first().hover()
  await page.waitForTimeout(200)
  await page.screenshot({
    path: join(evidenceDir, '13-skills-hover-1440.png'),
    animations: 'disabled'
  })

  await clickResourceNavigation(page, /科研数据库/)
  await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
  const search = page.locator('input[placeholder="搜索数据库、数据来源或连接器"]').first()
  await expect(search).toBeVisible()

  await search.fill('Semantic Scholar')
  await expect(page.getByTestId('resource-connector-literature')).toBeVisible()
  await page.getByTestId('resource-connector-literature').hover()
  await page.getByTestId('details-connector-literature').click()
  await expect(page.getByTestId('connector-details-literature')).toContainText('Semantic Scholar')
  await expect(page.getByTestId('connector-details-literature')).toContainText('OpenAlex')
  await page.screenshot({
    path: join(evidenceDir, '14-connector-literature-sources-1440.png'),
    animations: 'disabled'
  })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('resource-detail-sheet')).toBeHidden()

  await search.fill('Broad')
  await expect(page.getByTestId('resource-connector-cellxgene-discover')).toBeVisible()
  await page.getByTestId('resource-connector-cellxgene-discover').hover()
  await page.getByTestId('details-connector-cellxgene-discover').click()
  await expect(page.getByTestId('connector-details-cellxgene-discover')).toContainText(
    'Broad Single Cell Portal'
  )
  await page.screenshot({
    path: join(evidenceDir, '15-connector-broad-source-1440.png'),
    animations: 'disabled'
  })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('resource-detail-sheet')).toBeHidden()
  await search.fill('')

  await applyDocumentTheme(page, 'dark')
  await clickResourceNavigation(page, /科研技能库/)
  await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
  await page.waitForTimeout(300)
  const skillsDark = await measureResourcePage(page, 'skills')
  await page.screenshot({
    path: join(evidenceDir, '09-skills-dark-1440.png'),
    animations: 'disabled'
  })

  await clickResourceNavigation(page, /科研数据库/)
  await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
  await page.waitForTimeout(300)
  const connectorsDark = await measureResourcePage(page, 'connectors')
  await page.screenshot({
    path: join(evidenceDir, '10-connectors-dark-1440.png'),
    animations: 'disabled'
  })

  await applyDocumentTheme(page, 'light')
  await app.setMainWindowZoomFactor(1.5)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(965)
  await clickResourceNavigation(page, /科研技能库/)
  await expect(page.getByRole('heading', { name: '科研技能库', exact: true })).toBeVisible()
  await page.waitForTimeout(700)
  const skills150 = await measureResourcePage(page, 'skills')
  await app.captureMainWindow()
  await page.waitForTimeout(250)
  await writeFile(
    join(evidenceDir, '11-skills-150-light-1440.png'),
    await app.captureMainWindow()
  )

  await clickResourceNavigation(page, /科研数据库/)
  await expect(page.getByRole('heading', { name: '科研数据库', exact: true })).toBeVisible()
  await page.waitForTimeout(700)
  const connectors150 = await measureResourcePage(page, 'connectors')
  await app.captureMainWindow()
  await page.waitForTimeout(250)
  await writeFile(
    join(evidenceDir, '12-connectors-150-light-1440.png'),
    await app.captureMainWindow()
  )

  await writeFile(
    join(evidenceDir, 'measurements-extended.json'),
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        locale: 'zh-Hans',
        theme: 'light confirmed before 150% capture; dark captured at 100%',
        viewport: '1440x900 native window',
        skillsDark,
        connectorsDark,
        skills150,
        connectors150,
        integratedSources: {
          literature: ['OpenAlex', 'arXiv', 'Crossref', 'DataCite', 'Semantic Scholar'],
          singleCell: ['CELLxGENE Discover', 'Broad Single Cell Portal']
        }
      },
      null,
      2
    ) + '\n',
    'utf8'
  )
})
