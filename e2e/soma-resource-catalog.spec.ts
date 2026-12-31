import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { setTheme } from './fixtures/settings-preferences'
import { setViewport } from './fixtures/viewport'

test('M2 exposes one localized resource catalog across navigation and the composer', async ({
  app
}, testInfo) => {
  const page = await app.completeOnboarding()
  await setViewport(page, 1282, 962)

  await page.getByRole('button', { name: /Research skills/ }).click()
  await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()
  await expect(page.getByTestId('skill-domain-overview')).toBeVisible()
  await expect(page.getByTestId('skill-view-all')).toHaveCount(0)
  await page.getByLabel('Search research Skills').fill('Literature review')
  await expect(page.getByTestId('resource-skill-literature-review')).toBeVisible()
  await page.getByTestId('resource-skill-literature-review').hover()
  await page.getByTestId('details-skill-literature-review').click()
  await expect(page.getByTestId('resource-detail-page')).toBeVisible()
  await expect(page.getByTestId('skill-details-literature-review')).toContainText('What it does')
  await expect(page.getByTestId('skill-details-literature-review')).toContainText(
    'grounding claims in real retrieved sources'
  )
  await expect(page.getByTestId('resource-detail-overview')).toHaveCount(0)
  await page
    .getByTestId('resource-detail-close')
    .getByText('Back to skills', { exact: true })
    .click()
  await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()

  await page.getByRole('button', { name: /Research databases/ }).click()
  await expect(page.getByRole('heading', { name: 'Research databases', exact: true })).toBeVisible()
  await expect(page.getByTestId('resource-library-group-connector:core')).toContainText(
    'Research connectors'
  )
  await page.getByLabel('Search research data sources').fill('Europe PMC')
  await expect(page.getByTestId('resource-connector-pubmed')).toBeVisible()
  await expect(page.getByTestId('resource-connector-pubmed')).not.toContainText('Connected')
  await page.getByTestId('resource-connector-pubmed').hover()
  await page.getByTestId('details-connector-pubmed').click()
  await expect(page.getByTestId('resource-detail-page')).toBeVisible()
  await expect(page.getByTestId('connector-details-pubmed')).toContainText(
    'Enabling only allows Agent calls. It does not mean authorization or external service connection testing has passed.'
  )
  await page.screenshot({
    path: testInfo.outputPath('m2-resource-catalog-desktop.png'),
    fullPage: true
  })
  await page
    .getByTestId('resource-detail-close')
    .getByText('Back to connectors', { exact: true })
    .click()
  await expect(page.getByRole('heading', { name: 'Research databases', exact: true })).toBeVisible()

  await setViewport(page, 600, 900)
  await expect
    .poll(() =>
      page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      }))
    )
    .toEqual({ scrollWidth: 600, innerWidth: 600 })
  await page.screenshot({
    path: testInfo.outputPath('m2-resource-catalog-narrow.png'),
    fullPage: true
  })

  await setViewport(page, 1282, 962)
  await page.getByRole('button', { name: 'New project', exact: true }).first().click()
  const projectDialog = page.getByRole('dialog', { name: 'New project', exact: true })
  await projectDialog.getByLabel('Name', { exact: true }).fill('M2 resource catalog')
  await projectDialog.getByRole('button', { name: 'Create project', exact: true }).click()

  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-research-data').click()
  const picker = page.getByTestId('soma-connector-picker')
  await expect(picker).toBeVisible()
  await picker.getByLabel('Search research data sources').fill('Europe PMC')
  await expect(picker.getByTestId('connector-picker-pubmed')).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('m2-composer-connector-picker.png'),
    fullPage: true
  })
  await picker.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(picker).toBeHidden()
})

test('keeps the resource catalog usable in dark mode at 150% zoom', async ({ app }, testInfo) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(1440, 900)
  await app.setMainWindowZoomFactor(1.5)
  await setTheme(page, 'Dark')

  const researchSkills = page.getByRole('button', { name: /Research skills/ })
  if (!(await researchSkills.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
  }
  await researchSkills.click()
  await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    )
    .toBe(true)

  await page.getByLabel('Search research Skills').fill('文献综述')
  await expect(page.getByTestId('resource-skill-literature-review')).toBeVisible()
  await page.getByTestId('resource-skill-literature-review').hover()
  await page.getByTestId('details-skill-literature-review').click()
  await expect(page.getByTestId('skill-details-literature-review')).toContainText(
    'grounding claims in real retrieved sources'
  )
  await expect(page.getByTestId('skill-details-literature-review')).toContainText('可用文献连接器')
  const detailOverflow = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>('main')
    const detail = document.querySelector<HTMLElement>('[data-testid="resource-detail-page"]')
    const bounds = main?.getBoundingClientRect()
    const offenders = detail
      ? Array.from(detail.querySelectorAll<HTMLElement>('*'))
          .filter((element) => {
            const rect = element.getBoundingClientRect()
            return bounds !== undefined && rect.right > bounds.right + 1
          })
          .slice(0, 5)
          .map((element) => ({
            tag: element.tagName,
            testId: element.dataset.testid ?? null,
            className: element.className.toString().slice(0, 160),
            right: Math.round(element.getBoundingClientRect().right)
          }))
      : []
    return {
      mainClientWidth: main?.clientWidth ?? 0,
      mainScrollWidth: main?.scrollWidth ?? 0,
      mainRight: bounds ? Math.round(bounds.right) : 0,
      detailRight: detail ? Math.round(detail.getBoundingClientRect().right) : 0,
      offenders
    }
  })
  expect(
    detailOverflow.mainScrollWidth,
    'detail page width: ' + JSON.stringify(detailOverflow)
  ).toBeLessThanOrEqual(detailOverflow.mainClientWidth + 1)
  await expect(page.getByTestId('resource-detail-close')).toBeVisible()
  await page.getByTestId('resource-detail-close').click()
  await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()

  await page.getByLabel('Search research Skills').fill('研究')
  const visibleCards = page.locator(
    '[data-testid^="resource-skill-"], [data-testid^="resource-marketplace-skill-"]'
  )
  await expect.poll(() => visibleCards.count()).toBeGreaterThan(0)
  await expect(page.getByTestId('load-more-skills')).toHaveCount(0)

  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    )
    .toBe(true)
  await page.screenshot({
    path: testInfo.outputPath('m2-resource-catalog-dark-150.png'),
    fullPage: true
  })
})
