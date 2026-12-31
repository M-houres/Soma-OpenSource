import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { openProjectFiles } from './fixtures/project'
import {
  SOMA_ACCOUNT_SERVICE_EXPIRES_AT,
  SOMA_ACCOUNT_SERVICE_TOKEN,
  startSomaAccountService
} from './fixtures/soma-account-service'

const captureEvidence = process.env.SOMA_CAPTURE_GA_P0 === '1'
const captureLocale = (process.env.SOMA_CAPTURE_GA_P0_LOCALE === 'en' ? 'en' : 'zh-Hans') as
  'en' | 'zh-Hans'
const evidenceDir = resolve(
  process.cwd(),
  process.env.SOMA_CAPTURE_GA_P0_DIR ?? '.artifacts/ga-p0-desktop-20261030'
)

test.skip(
  !captureEvidence,
  'Set SOMA_CAPTURE_GA_P0=1 to refresh the GA desktop P0 visual evidence.'
)

test.use({ windowMode: 'normal' })

type BoxMetrics = { width: number; left: number; right: number }
type LayoutMetrics = {
  viewportWidth: number
  viewportHeight: number
  navigationWidth: number | null
  conversationWidth: number | null
  previewWidth: number | null
  conversationShare: number | null
  previewShare: number | null
  userBubble: BoxMetrics | null
  userBubbleRow: BoxMetrics | null
  userBubbleClipped: boolean
  documentOverflow: number
  theme: 'dark' | 'light'
}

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

const measureLayout = async (page: Page): Promise<LayoutMetrics> => {
  return page.evaluate((): LayoutMetrics => {
    const metrics = (selector: string): BoxMetrics | null => {
      const element = document.querySelector<HTMLElement>(selector)
      if (!element) return null
      const rect = element.getBoundingClientRect()
      return {
        width: Math.round(rect.width),
        left: Math.round(rect.left),
        right: Math.round(rect.right)
      }
    }
    const width = (selector: string): number | null => metrics(selector)?.width ?? null
    const conversationWidth = width('[data-testid="workspace-file-drop-zone"]')
    const previewWidth = width('#right-panel')
    const userBubble = metrics('[data-slot="user-message-bubble"]')
    const userBubbleRow = metrics('[data-slot="user-bubble-row"]')
    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      navigationWidth: width('nav[aria-label^="Soma"]'),
      conversationWidth,
      previewWidth,
      conversationShare:
        conversationWidth === null ? null : +(conversationWidth / window.innerWidth).toFixed(3),
      previewShare: previewWidth === null ? null : +(previewWidth / window.innerWidth).toFixed(3),
      userBubble,
      userBubbleRow,
      userBubbleClipped:
        userBubble !== null && (userBubble.left < 0 || userBubble.right > window.innerWidth),
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    }
  })
}

test('captures and measures the GA desktop P0 surfaces', async ({ app }, testInfo) => {
  test.setTimeout(420_000)
  await mkdir(evidenceDir, { recursive: true })

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  const results: Array<Record<string, unknown>> = []

  try {
    let page = await app.restartWithBrandFixture('onboarding')
    await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
      timeout: 180_000
    })
    await app.writeSomaCommerceSession({
      token: SOMA_ACCOUNT_SERVICE_TOKEN,
      expiresAt: SOMA_ACCOUNT_SERVICE_EXPIRES_AT
    })
    page = await app.restart()
    page = await app.completeOnboarding()
    page = await app.configureFakeAgent()
    await page.evaluate(
      (preference) => window.api.locale.setPreference({ preference }),
      captureLocale
    )
    await page.waitForTimeout(500)

    const navigation = page.getByRole('navigation', { name: /Soma (navigation|\u5bfc\u822a)/u })
    await expect(navigation).toBeVisible({ timeout: 60_000 })
    await navigation.getByRole('button', { name: /^(New research|新建研究)$/u }).click()
    const editor = page.locator('[contenteditable="true"]').first()
    await expect(editor).toBeVisible({ timeout: 30_000 })
    await editor.fill('核对 GA 会话执行页的预览面板宽度与状态文案。')
    await page.getByRole('button', { name: /^(Send message|\u53d1\u9001\u6d88\u606f)$/u }).click()
    await expect(
      page.getByText('Deterministic reply: Summarize the deterministic fixture.')
    ).toBeVisible({
      timeout: 60_000
    })

    await openProjectFiles(page)
    await expect(page.getByTestId('files-view')).toBeVisible()
    await applyTheme(page, 'light')

    const captures: Array<{ label: string; width: number; height: number; zoom: number }> = [
      { label: '1280-light', width: 1280, height: 900, zoom: 1 },
      { label: '1024-light', width: 1024, height: 768, zoom: 1 },
      { label: '1280-150pct', width: 1280, height: 800, zoom: 1.5 }
    ]

    for (const capture of captures) {
      await app.setMainWindowZoomFactor(capture.zoom)
      await app.setMainWindowSize(capture.width, capture.height)
      await page.waitForTimeout(500)
      const metrics = await measureLayout(page)
      const composer = page.getByTestId('ordinary-composer-form')
      await expect(composer).toBeVisible()
      const composerLayout = await composer.evaluate((element) => {
        const composer = element as HTMLElement
        const rect = composer.getBoundingClientRect()
        const style = getComputedStyle(composer)
        const centerX = rect.left + rect.width / 2
        const centerY = rect.top + rect.height / 2
        const hit = document.elementFromPoint(centerX, centerY)
        return {
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          height: Math.round(rect.height),
          display: style.display,
          visibility: style.visibility,
          opacity: style.opacity,
          pointerEvents: style.pointerEvents,
          centerHit: Boolean(hit && (hit === composer || composer.contains(hit))),
          centerHitTag:
            hit instanceof HTMLElement
              ? `${hit.tagName.toLowerCase()}[data-testid=${hit.dataset.testid ?? ''}]`
              : null,
          viewportHeight: window.innerHeight,
          documentScrollHeight: document.documentElement.scrollHeight,
          bodyScrollHeight: document.body.scrollHeight
        }
      })
      await page.screenshot({
        path: join(evidenceDir, `session-${capture.label}.png`),
        animations: 'disabled'
      })
      results.push({ screen: 'session', ...capture, ...metrics, composer: composerLayout })
      if (
        !composerLayout ||
        composerLayout.top < 0 ||
        composerLayout.bottom > composerLayout.viewportHeight + 1 ||
        !composerLayout.centerHit
      ) {
        throw new Error(
          `Session ${capture.label} composer is outside the viewport: ${JSON.stringify(composerLayout)}`
        )
      }
      if (metrics.documentOverflow !== 0) {
        throw new Error(
          `Session ${capture.label} has horizontal overflow ${metrics.documentOverflow}px`
        )
      }
      const previewShare = metrics.previewShare
      if (metrics.viewportWidth >= 900 && previewShare === null) {
        throw new Error(`Session ${capture.label} did not expose the open preview panel`)
      }
      if (metrics.viewportWidth >= 900 && previewShare !== null && previewShare > 0.32) {
        throw new Error(
          `Session ${capture.label} preview takes ${previewShare * 100}% of the workspace`
        )
      }
      if (metrics.viewportWidth >= 900 && metrics.conversationShare! < 0.42) {
        throw new Error(
          `Session ${capture.label} conversation only takes ${metrics.conversationShare! * 100}% of the viewport`
        )
      }
    }

    await app.setMainWindowZoomFactor(1)
    await app.setMainWindowSize(1280, 900)
    await applyTheme(page, 'dark')
    await page.waitForTimeout(400)
    const darkMetrics = await measureLayout(page)
    if (darkMetrics.navigationWidth === null || darkMetrics.navigationWidth < 200) {
      throw new Error(
        `Navigation did not return after resizing back to desktop: ${darkMetrics.navigationWidth}px`
      )
    }
    await page.screenshot({
      path: join(evidenceDir, 'session-1280-dark.png'),
      animations: 'disabled'
    })
    results.push({ screen: 'session', label: '1280-dark', ...darkMetrics })

    await applyTheme(page, 'light')
    await app.setMainWindowZoomFactor(1)
    await app.setMainWindowSize(1440, 900)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(
      page.getByRole('navigation', { name: /Soma (navigation|\u5bfc\u822a)/u })
    ).toBeVisible({
      timeout: 120_000
    })
    const accountButton = page.locator('[data-soma-account-button="true"]')
    await expect(accountButton).toBeVisible()
    await expect(accountButton).toHaveAttribute('aria-label', /Account ending|尾号/u, {
      timeout: 30_000
    })
    const hitTest = await accountButton.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return Boolean(hit && (hit === element || element.contains(hit)))
    })
    if (hitTest) await accountButton.click()
    else await accountButton.evaluate((element) => (element as HTMLButtonElement).click())
    const popover = page.getByTestId('soma-account-popover')
    await expect(popover).toBeVisible()
    const popoverBox = await popover.boundingBox()
    await page.screenshot({
      path: join(evidenceDir, 'account-popover-1280-light.png'),
      animations: 'disabled'
    })
    results.push({
      screen: 'account-popover',
      width: popoverBox ? Math.round(popoverBox.width) : null,
      hitTest,
      text: (await popover.textContent())?.replace(/\s+/gu, ' ').trim() ?? null
    })
    if (popoverBox && Math.round(popoverBox.width) !== 336) {
      throw new Error(`Account popover width is ${popoverBox.width}, expected 336`)
    }

    const accountCenterAction = popover.getByRole('button', { name: /账户中心|Account center/u })
    await expect(accountCenterAction).toBeVisible()
    await accountCenterAction.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 30_000 })
    await dialog.getByRole('button', { name: /点数充值|Point top-up/u }).click()
    const topUpSection = dialog.getByTestId('soma-topup-section')
    await expect(topUpSection).toBeVisible()
    const topUpClosed = topUpSection
      .getByText(/Top-up is not open yet|\u5145\u503c\u6682\u672a\u5f00\u653e/u)
      .first()
    const topUpState = (await topUpClosed.isVisible()) ? 'closed' : 'open'
    await page.waitForTimeout(500)
    const accountText = (await dialog.textContent())?.replace(/\s+/gu, ' ').trim() ?? ''
    await page.screenshot({
      path: join(evidenceDir, 'account-center-1280-light.png'),
      animations: 'disabled'
    })
    results.push({
      screen: 'account-center',
      textLength: accountText.length,
      topUpState,
      hasTopup: /点数充值|Points top-up|Point top-up/u.test(accountText),
      hasLedger: /点数流水|流水|Ledger|Points history|Points activity/u.test(accountText),
      hasRawLedgerCode: /usage_charge|free_claim|trial_grant|refund_reversal/u.test(accountText),
      documentOverflow: await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    })

    const accountCaptures: Array<{ label: string; width: number; height: number; zoom: number }> = [
      { label: '1024-light', width: 1024, height: 768, zoom: 1 },
      { label: '1280-150pct', width: 1280, height: 800, zoom: 1.5 },
      { label: '1280-dark', width: 1280, height: 900, zoom: 1 }
    ]
    for (const capture of accountCaptures) {
      if (capture.label.endsWith('dark')) await applyTheme(page, 'dark')
      else await applyTheme(page, 'light')
      await app.setMainWindowZoomFactor(capture.zoom)
      await app.setMainWindowSize(capture.width, capture.height)
      await page.waitForTimeout(350)
      const layout = await dialog.evaluate((node) => {
        const rect = node.getBoundingClientRect()
        return {
          documentOverflow:
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
          dialogOverflow: node.scrollWidth - node.clientWidth,
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight
        }
      })
      if (
        layout.documentOverflow !== 0 ||
        layout.dialogOverflow !== 0 ||
        layout.left < 0 ||
        layout.top < 0 ||
        layout.right > layout.viewportWidth ||
        layout.bottom > layout.viewportHeight
      ) {
        throw new Error(`Account center ${capture.label} is clipped: ${JSON.stringify(layout)}`)
      }
      await page.screenshot({
        path: join(evidenceDir, `account-center-${capture.label}.png`),
        animations: 'disabled'
      })
      results.push({ screen: 'account-center', ...capture, ...layout })
    }

    await writeFile(
      join(evidenceDir, 'metrics.json'),
      `${JSON.stringify({ capturedAt: new Date().toISOString(), results }, null, 2)}\n`,
      'utf8'
    )
    await testInfo.attach('metrics', {
      path: join(evidenceDir, 'metrics.json'),
      contentType: 'application/json'
    })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    operations.server.closeAllConnections()
    await new Promise<void>((resolveClose) => operations.server.close(() => resolveClose()))
  }
})
