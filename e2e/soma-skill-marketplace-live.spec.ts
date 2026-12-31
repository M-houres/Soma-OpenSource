import { expect } from '@playwright/test'
import { createServer } from 'node:http'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import {
  SKILL_MARKETPLACE_FIXTURE_SKILL_ID,
  startSignedSkillMarketplaceFixture
} from './fixtures/skill-marketplace'

test.use({ windowMode: 'normal' })

const openResearchSkills = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: /Research skills/ }).click()
  await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()
}

const searchForSkill = async (page: Page, skillId: string): Promise<void> => {
  await page.getByLabel('Search research Skills').fill(skillId)
  await expect(page.getByTestId(`resource-marketplace-skill-${skillId}`)).toBeVisible({
    timeout: 60_000
  })
}

const confirmMarketplaceInstall = async (page: Page, skillId: string): Promise<void> => {
  await page.getByTestId(`add-marketplace-skill-${skillId}`).click()
  const confirmation = page.getByRole('dialog', { name: 'Install', exact: true })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Install', exact: true }).click()
}

const restartWhileBackgroundSetupRuns = async (
  app: { restart: () => Promise<Page> },
  page: Page
): Promise<Page> => {
  const restarting = app.restart()
  const pauseSetup = page
    .getByRole('button', { name: 'Quit and pause setup', exact: true })
    .click({ timeout: 15_000 })
    .catch(() => undefined)
  const restarted = await restarting
  await pauseSetup
  return restarted
}

const startUnavailableMarketplaceTransport = async (): Promise<{
  origin: string
  close: () => Promise<void>
}> => {
  const server = createServer((_request, response) => {
    response.writeHead(503, { 'content-type': 'text/plain' })
    response.end('Marketplace unavailable')
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Test transport has no port')
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: async () => {
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
    }
  }
}

test('installs a signed official Marketplace Skill through the Soma UI and keeps it after restart', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  const marketplace = await startSignedSkillMarketplaceFixture()
  try {
    let page = await app.completeOnboarding()
    await app.routeMarketplaceRequests(marketplace.origin)
    // The backend owns Marketplace transport. Restart after installing the route so its startup
    // revocation check and the catalog request both use the signed fixture from the first byte.
    page = await app.restart()
    await openResearchSkills(page)
    await searchForSkill(page, SKILL_MARKETPLACE_FIXTURE_SKILL_ID)

    await confirmMarketplaceInstall(page, SKILL_MARKETPLACE_FIXTURE_SKILL_ID)
    const installedCard = page.getByTestId(
      `resource-skill-imported-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`
    )
    await expect(installedCard).toBeVisible({ timeout: 120_000 })
    await expect(
      page.getByTestId(`marketplace-error-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`)
    ).toHaveCount(0)

    const installed = await page.evaluate(async (skillName) => {
      const skills = await window.api.settings.listSkills()
      return skills.find((skill) => skill.name === skillName)
    }, SKILL_MARKETPLACE_FIXTURE_SKILL_ID)
    expect(installed).toMatchObject({ name: SKILL_MARKETPLACE_FIXTURE_SKILL_ID, enabled: true })

    await page.screenshot({
      path: testInfo.outputPath('soma-marketplace-installed.png'),
      fullPage: true
    })

    page = await restartWhileBackgroundSetupRuns(app, page)
    await openResearchSkills(page)
    await page.getByLabel('Search research Skills').fill(SKILL_MARKETPLACE_FIXTURE_SKILL_ID)
    await expect(
      page.getByTestId(`resource-skill-imported-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`)
    ).toBeVisible({ timeout: 60_000 })
    await expect(
      page.getByTestId(`resource-marketplace-skill-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`)
    ).toHaveCount(0)
    expect(marketplace.requests()).toBeGreaterThan(0)
  } finally {
    await marketplace.close()
  }
})

test('shows a real Marketplace network failure with a retry that completes the signed install', async ({
  app
}, testInfo) => {
  test.setTimeout(300_000)
  test.skip(
    Boolean(process.env.OPEN_SCIENCE_E2E_EXECUTABLE),
    'Packaged E2E cannot inject the Marketplace transport; this journey runs from the source build.'
  )
  const unavailable = await startUnavailableMarketplaceTransport()
  const marketplace = await startSignedSkillMarketplaceFixture()
  try {
    await app.routeMarketplaceRequests(marketplace.origin)
    await app.restart()
    const page = await app.completeOnboarding()
    await openResearchSkills(page)
    await searchForSkill(page, SKILL_MARKETPLACE_FIXTURE_SKILL_ID)
    await app.routeMarketplaceRequests(unavailable.origin)
    await confirmMarketplaceInstall(page, SKILL_MARKETPLACE_FIXTURE_SKILL_ID)

    const alert = page.getByTestId(`marketplace-error-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`)
    await expect(alert).toBeVisible({ timeout: 60_000 })
    await expect(alert).toContainText('The resource service is unavailable.')
    await expect(
      page.getByTestId(`retry-marketplace-skill-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`)
    ).toBeVisible()

    await app.routeMarketplaceRequests(marketplace.origin)
    await page.getByTestId(`retry-marketplace-skill-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`).click()
    await expect(
      page.getByTestId(`resource-skill-imported-${SKILL_MARKETPLACE_FIXTURE_SKILL_ID}`)
    ).toBeVisible({ timeout: 120_000 })

    await page.screenshot({
      path: testInfo.outputPath('soma-marketplace-retry-installed.png'),
      fullPage: true
    })
  } finally {
    await marketplace.close()
    await unavailable.close()
  }
})

const PRODUCTION_MARKETPLACE_SKILL_ID = '01-genome-alignment'

test('installs a signed Skill from the production Marketplace origin', async ({
  app
}, testInfo) => {
  test.skip(
    process.env.SOMA_LIVE_MARKETPLACE !== '1',
    'Set SOMA_LIVE_MARKETPLACE=1 to exercise the production Marketplace origin.'
  )
  test.setTimeout(360_000)
  const page = await app.completeOnboarding()

  await openResearchSkills(page)
  await searchForSkill(page, PRODUCTION_MARKETPLACE_SKILL_ID)
  await confirmMarketplaceInstall(page, PRODUCTION_MARKETPLACE_SKILL_ID)
  await expect(
    page.getByTestId(`resource-skill-imported-${PRODUCTION_MARKETPLACE_SKILL_ID}`)
  ).toBeVisible({ timeout: 240_000 })
  await expect(page.getByTestId('resource-error')).toHaveCount(0)

  const installed = await page.evaluate(async (skillName) => {
    const skills = await window.api.settings.listSkills()
    return skills.find((skill) => skill.name === skillName)
  }, PRODUCTION_MARKETPLACE_SKILL_ID)
  expect(installed).toMatchObject({ name: PRODUCTION_MARKETPLACE_SKILL_ID, enabled: true })

  await page.screenshot({
    path: testInfo.outputPath('soma-production-marketplace-installed.png'),
    fullPage: true
  })
  const mainLog = await app.captureMainLog('marketplace-production.log')
  await testInfo.attach('marketplace-production-main-log', {
    path: mainLog,
    contentType: 'text/plain'
  })
})
