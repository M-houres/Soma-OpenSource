import { readFile, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'

const newResearchHeading = (page: Page): Locator =>
  page.getByRole('heading', { name: 'New research', exact: true })

const somaProjectButton = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Soma navigation' }).getByRole('button', {
    name,
    exact: true
  })

for (const mode of ['fresh', 'legacy', 'custom'] as const) {
  test(`keeps ${mode} data and displays the new brand through onboarding and relaunch`, async ({
    app
  }, testInfo) => {
    if (mode !== 'fresh') {
      await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
      const priorPage = await app.completeOnboarding()
      await createProjectViaUi(priorPage, 'Historical research')
      await expect(newResearchHeading(priorPage)).toBeVisible()
      await app.restartWithBrandFixture(mode)
    }
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const state = await app.captureBrandState()
    const initial = await app.page.evaluate(() => window.api.storage.getInfo())
    expect(basename(initial.dataRoot)).toBe(
      mode === 'fresh'
        ? state.packaged
          ? 'Soma'
          : 'Soma-DEV'
        : mode === 'legacy'
          ? state.packaged
            ? 'OpenScience'
            : 'OpenScience-DEV'
          : 'My OpenScience research'
    )
    expect(state.name).toBe(state.packaged ? 'Soma' : 'Soma (DEV)')
    expect(state.title).toContain('Soma')
    expect(state.menus.join(' ')).not.toMatch(/Open[-\s]?Science/i)
    expect(await realpath(state.logs)).toBe(await realpath(join(state.profile, 'desktop-logs')))
    await app.page.screenshot({ path: testInfo.outputPath(`${mode}-onboarding.png`) })
    let page = await app.completeOnboarding()
    if (mode !== 'fresh') await expect(somaProjectButton(page, 'Historical research')).toBeVisible()
    const projectName = `${mode} retained research`
    await createProjectViaUi(page, projectName)
    await expect(newResearchHeading(page)).toBeVisible()
    // This journey checks brand and data-location persistence across a normal relaunch.
    // Crash recovery is exercised by the dedicated startup and delegation journeys.
    page = await app.restart()
    expect((await page.evaluate(() => window.api.storage.getInfo())).dataRoot).toBe(
      initial.dataRoot
    )
    expect((await app.captureBrandState()).profile).toBe(state.profile)
    await expect(somaProjectButton(page, projectName)).toBeVisible()
    await app.restartWithBrandFixture('onboarding')
    page = await app.completeOnboarding()
    expect((await page.evaluate(() => window.api.storage.getInfo())).dataRoot).toBe(
      initial.dataRoot
    )
    await expect(somaProjectButton(page, projectName)).toBeVisible()
    if (mode !== 'fresh')
      expect(
        await readFile(join(initial.dataRoot, 'workspaces', 'historical', 'evidence.txt'), 'utf8')
      ).toBe('Historical research data retained verbatim')
    if (mode === 'fresh') {
      const created = await readdir(dirname(state.profile), { recursive: true })
      expect(
        created.filter((path) =>
          path.split(/[\\/]/).some((part) => /OpenScience|Open Science|^openscience$/.test(part))
        )
      ).toEqual([])
    }
    await testInfo.attach('brand-state', {
      body: JSON.stringify({ mode, ...state, dataRoot: initial.dataRoot }, null, 2),
      contentType: 'application/json'
    })
    await page.screenshot({ path: testInfo.outputPath(`${mode}-retained-project.png`) })
  })
}

test('upgrades a completed client with research in config root and no saved dataRoot', async ({
  app
}) => {
  await app.completeOnboarding()
  await app.restartWithBrandFixture('legacy-config')
  await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
  const initial = await app.page.evaluate(() => window.api.storage.getInfo())
  const settingsPath = join(initial.dataRoot, 'settings.json')
  const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
  expect(settings.dataRoot).toBe(initial.dataRoot)
  expect(settings.onboardingCompletedAt).toBeDefined()
  expect(await readFile(join(initial.dataRoot, 'workspaces/historical/evidence.txt'), 'utf8')).toBe(
    'Historical research data retained verbatim'
  )
  // Existing clients can keep their location through the optional migration prompt.
  const migration = app.page.getByRole('alertdialog', {
    name: 'Move your data to a visible folder?'
  })
  await expect(migration.getByLabel('Current data location')).toHaveText(initial.dataRoot)
  await migration.getByRole('button', { name: 'Keep it in the current folder' }).click()
  await expect(migration).toBeHidden()
  // The client reaches the workspace without repeating onboarding or manually editing settings.
  await createProjectViaUi(app.page, 'Upgraded research')
  await expect(newResearchHeading(app.page)).toBeVisible()
  const page = await app.restartAfterCrash()
  expect((await page.evaluate(() => window.api.storage.getInfo())).dataRoot).toBe(initial.dataRoot)
  await expect(somaProjectButton(page, 'Upgraded research')).toBeVisible()
})
