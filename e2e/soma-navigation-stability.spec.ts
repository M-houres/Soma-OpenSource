import { join } from 'node:path'

import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'

// Width assertions intentionally wait for the real 200ms transition; a hidden Electron window
// throttles compositor frames and can leave a correctly-sized sidebar visually mid-transition.
test.use({ windowMode: 'normal' })

type SidebarGeometry = {
  navLeft: number
  navTop: number
  navWidth: number
  navHeight: number
  asideLeft: number
  asideWidth: number
  asideRight: number
  logoLeft: number
  logoTop: number
}

const measureSidebar = async (page: Page): Promise<SidebarGeometry> =>
  page.evaluate(() => {
    const navigation = document.querySelector<HTMLElement>('nav[aria-label^="Soma"]')
    if (!navigation) throw new Error('Soma navigation is missing')
    const aside = navigation.closest('aside')
    if (!aside) throw new Error('Soma navigation is not inside the desktop sidebar')
    const navRect = navigation.getBoundingClientRect()
    const asideRect = aside.getBoundingClientRect()
    const brand = aside.querySelector<HTMLElement>('[data-soma-brand], a, button')
    const brandRect = brand?.getBoundingClientRect()
    return {
      navLeft: Math.round(navRect.left),
      navTop: Math.round(navRect.top),
      navWidth: Math.round(navRect.width),
      navHeight: Math.round(navRect.height),
      asideLeft: Math.round(asideRect.left),
      asideWidth: Math.round(asideRect.width),
      asideRight: Math.round(asideRect.right),
      logoLeft: brandRect ? Math.round(brandRect.left) : -1,
      logoTop: brandRect ? Math.round(brandRect.top) : -1
    }
  })

test('keeps the primary navigation fixed across research surfaces', async ({ app }) => {
  test.setTimeout(240_000)
  let page = app.page
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
  page = await app.completeOnboarding()
  await page.evaluate(() => {
    window.localStorage.setItem(
      'soma.product.navigation.v1',
      JSON.stringify({
        page: 'projects',
        resourceView: 'connectors',
        sidebarCollapsed: false,
        sidebarWidth: 320
      })
    )
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await app.setMainWindowSize(1280, 900)
  await app.setMainWindowZoomFactor(1)

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 120_000 })
  // The desktop brand moved to the native window title bar when navigation branding was removed.
  // Keep the sidebar geometry checks below; the gene mark is asserted at its current owner.
  const brandMark = page.getByTestId('windows-titlebar').locator('img').first()
  await expect(brandMark).toBeVisible()
  const expandedBrand = await brandMark.evaluate((element) => {
    const image = element as HTMLImageElement
    return { src: image.currentSrc || image.src, width: image.naturalWidth }
  })
  expect(expandedBrand.src).toMatch(/(?:gene-mark(?:-[^/]+)?\.svg|^data:image\/svg\+xml)/u)
  expect(expandedBrand.width).toBeGreaterThan(0)

  const steps = [
    { button: 'Research skills', heading: 'Research skills' },
    { button: 'Research databases', heading: 'Research databases' },
    { button: 'New research', heading: 'Start building your research' },
    { button: 'Library', heading: 'Literature library' }
  ] as const

  const samples: Array<SidebarGeometry & { surface: string }> = []
  for (const step of steps) {
    await navigation.getByRole('button', { name: step.button, exact: true }).click()
    await expect(
      page.getByRole('heading', { name: step.heading, exact: true }).first()
    ).toBeVisible({ timeout: 90_000 })
    if (step.button === 'Library') {
      await expect(navigation.getByRole('button', { name: 'Library', exact: true })).toBeVisible()
      await expect(navigation.locator('[data-soma-active-indicator="true"]')).toHaveCSS(
        'opacity',
        '1'
      )
      // Literature now owns a nested view switcher and collections panel inside the content
      // area. The Soma navigation remains the outer shell; verify that shell still reaches the
      // fixed account footer without the old literature-specific sidebar DOM.
      await expect(page.getByRole('navigation', { name: 'Literature views' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Literature library' })).toBeVisible()
      await page.screenshot({
        path: join(process.cwd(), '.artifacts', 'soma-library-sidebar-20261031.png'),
        animations: 'disabled'
      })
      const literatureLayout = await page.evaluate(() => {
        const navList = document.querySelector<HTMLElement>('nav[aria-label="Soma navigation"]')
        const footer = document.querySelector<HTMLElement>('[data-soma-sidebar-footer="true"]')
        if (!navList || !footer) throw new Error('Literature navigation layout is incomplete')
        return {
          navBottom: Math.round(navList.getBoundingClientRect().bottom),
          navHeight: Math.round(navList.getBoundingClientRect().height),
          footerTop: Math.round(footer.getBoundingClientRect().top)
        }
      })
      expect(literatureLayout.navHeight).toBeGreaterThan(300)
      expect(Math.abs(literatureLayout.navBottom - literatureLayout.footerTop)).toBeLessThanOrEqual(
        12
      )
    }
    await page.waitForTimeout(300)
    samples.push({ surface: step.heading, ...(await measureSidebar(page)) })
  }

  const baseline = samples[0]
  expect(baseline.asideWidth).toBe(320)
  for (const sample of samples.slice(1)) {
    expect(sample, `${sample.surface} moved the sidebar`).toMatchObject({
      navLeft: baseline.navLeft,
      navTop: baseline.navTop,
      navHeight: baseline.navHeight,
      asideLeft: baseline.asideLeft,
      asideWidth: baseline.asideWidth,
      asideRight: baseline.asideRight,
      logoTop: baseline.logoTop
    })
    expect(Math.abs(sample.navWidth - baseline.navWidth)).toBeLessThanOrEqual(1)
    expect(Math.abs(sample.logoLeft - baseline.logoLeft)).toBeLessThanOrEqual(1)
  }

  await navigation.getByRole('button', { name: 'Collapse sidebar', exact: true }).click()
  const expand = navigation.getByRole('button', { name: 'Expand sidebar', exact: true })
  await expect(expand).toBeVisible()
  await expect(brandMark).toBeVisible()
  await expect(navigation.getByTestId('soma-brand-mark')).toHaveCount(0)
  await page.screenshot({
    path: join(process.cwd(), '.artifacts', 'soma-library-sidebar-collapsed-20261031.png'),
    animations: 'disabled'
  })
  await expand.click()
  await expect(navigation.getByRole('button', { name: 'Library', exact: true })).toBeVisible()
  await expect.poll(async () => (await measureSidebar(page)).asideWidth).toBe(baseline.asideWidth)

  // An explicit resize still unlocks the full range; its chosen width must then remain stable.
  const separator = page.getByRole('separator', { name: 'Resize sidebar' })
  await separator.focus()
  for (let step = 0; step < 4; step += 1) await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(350)
  const resized = await measureSidebar(page)
  expect(resized.asideWidth).toBeGreaterThan(baseline.asideWidth + 10)
  await navigation.getByRole('button', { name: 'Research skills', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Research skills', exact: true }).first()
  ).toBeVisible({ timeout: 90_000 })
  await page.waitForTimeout(300)
  const afterNavigation = await measureSidebar(page)
  expect(Math.abs(afterNavigation.asideWidth - resized.asideWidth)).toBeLessThanOrEqual(1)

  // The navigation is a single stable layer: no per-surface transition or transform.
  const transition = await navigation.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      transition: style.transition,
      transitionDuration: style.transitionDuration,
      transform: style.transform
    }
  })
  expect(transition.transform).toBe('none')
  expect(transition.transitionDuration).toBe('0s')
})
