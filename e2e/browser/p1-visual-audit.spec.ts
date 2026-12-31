import { expect, test, type Page } from '@playwright/test'

test.setTimeout(180_000)

type SettingsMetrics = {
  textSizes: number[]
  gradients: number
  borderColors: string[]
  navWidth: number | null
  contentWidth: number | null
}

type SurfaceMetrics = {
  textSizes: number[]
  gradients: number
  borderColors: string[]
  scrollWidth: number
  clientWidth: number
}

const auditSettings = async (page: Page, label: string): Promise<SettingsMetrics> => {
  const surface = page.locator('[data-slot="settings-surface"]')
  await expect(surface).toBeVisible()
  const metrics = await surface.evaluate((root): SettingsMetrics => {
    const visible = Array.from(root.querySelectorAll<HTMLElement>('*')).filter((node) => {
      const box = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      return (
        box.width > 0 &&
        box.height > 0 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none'
      )
    })
    const textSizes = Array.from(
      new Set(
        visible
          .filter((node) => node.childElementCount === 0 && (node.textContent || '').trim())
          .map((node) => Number.parseFloat(getComputedStyle(node).fontSize))
          .filter((value) => Number.isFinite(value))
      )
    ).sort((a, b) => a - b)
    const gradients = visible.filter((node) =>
      getComputedStyle(node).backgroundImage.includes('gradient')
    ).length
    const borders = Array.from(
      new Set(
        visible.flatMap((node) => {
          const style = getComputedStyle(node)
          return ['top', 'right', 'bottom', 'left'].flatMap((side) => {
            const width = Number.parseFloat(style.getPropertyValue('border-' + side + '-width'))
            const color = style.getPropertyValue('border-' + side + '-color')
            return width > 0 && color !== 'rgba(0, 0, 0, 0)' ? [color] : []
          })
        })
      )
    )
    const nav = document.querySelector('nav[aria-label="Settings"]')
    const column = document.querySelector('[data-slot="settings-content-column"]')
    return {
      textSizes,
      gradients,
      borderColors: borders,
      navWidth: nav ? Math.round(nav.getBoundingClientRect().width) : null,
      contentWidth: column ? Math.round(column.getBoundingClientRect().width) : null
    }
  })
  await page.screenshot({
    path: 'D:/Documents/ChatGPT/Soma-vNext/.artifacts/p1-settings-' + label + '.png'
  })
  return metrics
}

for (const configuration of [
  { width: 1280, height: 900, label: '1280' },
  { width: 1024, height: 768, label: '1024' }
] as const) {
  for (const dark of [false, true]) {
    test(
      'settings ' + configuration.label + (dark ? ' dark' : ' light'),
      async ({ page }) => {
        await page.setViewportSize({ width: configuration.width, height: configuration.height })
        await page.goto('/?undo')
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        if (dark) await page.evaluate(() => document.documentElement.classList.add('dark'))
        const settings = page.locator('[data-slot="settings-surface"]')
        const nav = settings.getByRole('navigation', { name: 'Settings', exact: true })
        const general = await auditSettings(page, 'general-' + configuration.label + (dark ? '-dark' : ''))
        await nav.getByRole('button', { name: 'Permissions', exact: true }).click()
        await expect(page.getByRole('heading', { name: 'Permissions', exact: true })).toBeVisible()
        const permissionRows = page.locator('[data-slot="permission-row"]')
        await expect(permissionRows).toHaveCount(3)
        const revoke = permissionRows.getByRole('button', { name: /^Revoke / }).first()
        await expect(revoke).toBeVisible()
        await expect(revoke).toContainText('Revoke')
        const permissions = await auditSettings(
          page,
          'permissions-' + configuration.label + (dark ? '-dark' : '')
        )
        console.log(JSON.stringify({ configuration: configuration.label, dark, general, permissions }))
        expect(general.navWidth).toBeGreaterThanOrEqual(199)
        expect(general.navWidth).toBeLessThanOrEqual(200)
        expect(general.contentWidth).toBeGreaterThanOrEqual(716)
        expect(general.contentWidth).toBeLessThanOrEqual(720)
        expect(general.gradients).toBe(0)
        expect(permissions.gradients).toBe(0)
        expect(general.borderColors.length).toBeLessThanOrEqual(2)
        expect(permissions.borderColors.length).toBeLessThanOrEqual(2)
        expect(general.textSizes.every((size) => size >= 12)).toBe(true)
        expect(permissions.textSizes.every((size) => size >= 12)).toBe(true)
      }
    )
  }
}

const auditSurface = async (
  page: Page,
  selector: string,
  label: string
): Promise<SurfaceMetrics> => {
  const surface = page.locator(selector).first()
  await expect(surface).toBeVisible()
  const metrics = await surface.evaluate((root): SurfaceMetrics => {
    const visible = Array.from(root.querySelectorAll<HTMLElement>('*')).filter((node) => {
      const box = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      return (
        box.width > 0 &&
        box.height > 0 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none'
      )
    })
    const textSizes = Array.from(
      new Set(
        visible
          .filter((node) => node.childElementCount === 0 && (node.textContent || '').trim())
          .map((node) => Number.parseFloat(getComputedStyle(node).fontSize))
          .filter((value) => Number.isFinite(value))
      )
    ).sort((a, b) => a - b)
    const gradients = visible.filter((node) =>
      getComputedStyle(node).backgroundImage.includes('gradient')
    ).length
    const borders = Array.from(
      new Set(
        visible.flatMap((node) => {
          const style = getComputedStyle(node)
          return ['top', 'right', 'bottom', 'left'].flatMap((side) => {
            const width = Number.parseFloat(style.getPropertyValue('border-' + side + '-width'))
            const color = style.getPropertyValue('border-' + side + '-color')
            return width > 0 && color !== 'rgba(0, 0, 0, 0)' ? [color] : []
          })
        })
      )
    )
    return {
      textSizes,
      gradients,
      borderColors: borders,
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth
    }
  })
  await page.screenshot({
    path: 'D:/Documents/ChatGPT/Soma-vNext/.artifacts/p1-' + label + '.png'
  })
  return metrics
}

for (const surfaceCase of [
  { path: '/resource-controls.html', selector: 'main', label: 'skills-list-1280' },
  {
    path: '/resource-controls.html?connectors',
    selector: 'main',
    label: 'connectors-list-1280'
  },
  { path: '/library-workbench.html', selector: 'body', label: 'library-preview-1280' }
] as const) {
  test('p1 surface ' + surfaceCase.label, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(surfaceCase.path)
    const metrics = await auditSurface(page, surfaceCase.selector, surfaceCase.label)
    console.log(JSON.stringify({ label: surfaceCase.label, metrics }))
    expect(metrics.gradients).toBe(0)
    expect(metrics.borderColors.length).toBeLessThanOrEqual(2)
    expect(metrics.textSizes.every((size) => size >= 12)).toBe(true)
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1)
  })
}

for (const detailCase of [
  {
    path: '/resource-controls.html',
    name: 'AlphaFold2',
    label: 'skills-detail-1280'
  },
  {
    path: '/resource-controls.html?connectors',
    name: 'Chemistry',
    label: 'connectors-detail-1280'
  }
] as const) {
  test('p1 surface ' + detailCase.label, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(detailCase.path)
    const row = page
      .locator('[data-slot="settings-list-row"]')
      .filter({
        has: page.getByRole('button', { name: new RegExp('^Manage access for ' + detailCase.name) })
      })
      .first()
    await row
      .getByRole('button', { name: new RegExp('^View details for ' + detailCase.name) })
      .click()
    const metrics = await auditSurface(page, 'main', detailCase.label)
    console.log(JSON.stringify({ label: detailCase.label, metrics }))
    expect(metrics.gradients).toBe(0)
    expect(metrics.borderColors.length).toBeLessThanOrEqual(2)
    expect(metrics.textSizes.every((size) => size >= 12)).toBe(true)
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1)
  })
}
