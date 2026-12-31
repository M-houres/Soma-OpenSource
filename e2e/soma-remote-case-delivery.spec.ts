import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { SOMA_CASE_STORE_CLIENT_ENABLED } from '../src/renderer/src/pages/soma/soma-case-store-gate'
import {
  REMOTE_CASE_ID,
  REMOTE_CASE_TITLE,
  REMOTE_CASE_VERSION,
  buildRemoteCasePackage,
  createSomaRemoteCaseSigning,
  startRemoteCaseOpsServer
} from './fixtures/soma-remote-case-marketplace'

const signing = createSomaRemoteCaseSigning()
const previousTrustKeyId = process.env.SOMA_CASE_PACKAGE_KEY_ID
const previousTrustPublicKey = process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY
const previousOpsUrl = process.env.SOMA_OPS_URL

process.env.SOMA_CASE_PACKAGE_KEY_ID = signing.keyId
process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY = signing.publicKeyBase64

test.use({ windowMode: 'normal', caseNetworkAccess: 'allowed' })
test.skip(
  !SOMA_CASE_STORE_CLIENT_ENABLED,
  'Research case store is disabled by the current GA client kill switch.'
)

test.afterAll(() => {
  if (previousTrustKeyId === undefined) delete process.env.SOMA_CASE_PACKAGE_KEY_ID
  else process.env.SOMA_CASE_PACKAGE_KEY_ID = previousTrustKeyId
  if (previousTrustPublicKey === undefined) delete process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY
  else process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY = previousTrustPublicKey
  if (previousOpsUrl === undefined) delete process.env.SOMA_OPS_URL
  else process.env.SOMA_OPS_URL = previousOpsUrl
})

const openCaseStore = async (page: Page): Promise<void> => {
  await page
    .getByRole('navigation', { name: 'Soma navigation' })
    .getByRole('button', { name: 'Research case store' })
    .click()
  await expect(page.getByRole('heading', { name: 'Research case store' })).toBeVisible({
    timeout: 60_000
  })
}

const completePhoneSignInIfRequired = async (page: Page): Promise<void> => {
  const phone = page.getByTestId('soma-login-phone')
  const navigation = page
    .getByRole('navigation', { name: 'Soma navigation' })
    .getByRole('button', { name: 'Research case store' })

  // A relaunch can render the login gate a few frames after the window is created. Wait for either
  // surface before deciding whether sign-in is still required; an immediate isVisible() check can
  // skip the form and then wait forever for navigation.
  await Promise.race([
    phone.waitFor({ state: 'visible', timeout: 15_000 }),
    navigation.waitFor({ state: 'visible', timeout: 15_000 })
  ]).catch(() => undefined)

  if (await phone.isVisible().catch(() => false)) {
    await phone.fill('+8613800000000')
    await page.getByTestId('soma-login-send-code').click()
    await expect(page.getByRole('status')).toContainText('expires in 300 seconds')
    await page.getByTestId('soma-login-code').fill('123456')
    await page.getByTestId('soma-login-submit').click()
  }
  await expect(navigation).toBeVisible({ timeout: 60_000 })
}

test('delivers, verifies, runs and restores a signed remote case through Electron', async ({
  app
}, testInfo) => {
  test.setTimeout(900_000)
  let page = await app.completeOnboarding()
  const fixture = await buildRemoteCasePackage(signing)
  const server = await startRemoteCaseOpsServer(fixture)
  process.env.SOMA_OPS_URL = server.origin
  try {
    await app.routeMarketplaceRequests(server.origin)
    // The operations base URL is a launch input. Relaunch after injecting the local service so
    // authentication cannot accidentally reach the production host.
    page = await app.restart()
    await completePhoneSignInIfRequired(page)

    await openCaseStore(page)
    const card = page.locator(`[data-case-key="${REMOTE_CASE_ID}@${REMOTE_CASE_VERSION}"]`)
    await expect(card).toBeVisible({ timeout: 60_000 })
    await expect(card.getByText(REMOTE_CASE_TITLE, { exact: true })).toBeVisible()
    await card.locator('[data-case-detail]').click()
    const detailPage = page.getByTestId('case-detail-page')
    await expect(detailPage).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('remote-case-detail-page.png'),
      fullPage: true
    })

    const claim = detailPage.locator('[data-case-action="claim-free"]')
    await expect(claim).toBeVisible({ timeout: 60_000 })
    await claim.click()

    const workbench = page.getByTestId('case-workbench')
    await expect(workbench).toBeVisible({ timeout: 180_000 })
    await expect(workbench.getByText('No run has been recorded for this case.')).toBeVisible()
    expect(server.downloadCount()).toBe(1)

    await page.getByRole('button', { name: 'Run case', exact: true }).click()
    await expect(page.getByText('Last run passed')).toBeVisible({ timeout: 300_000 })
    await expect(page.getByText('Execution timeline')).toBeVisible()
    await expect(page.getByText('fetch-sources', { exact: true })).toBeVisible()

    const resultFile = page.locator('[data-artifact-path="results/summary.md"]')
    await expect(resultFile).toBeVisible()
    await resultFile.click()
    await expect(page.locator('pre').filter({ hasText: 'EGFR' }).first()).toBeVisible()
    await expect(page.locator('img[alt="summary.md"]')).toHaveCount(0)
    await page.screenshot({
      path: testInfo.outputPath('remote-case-run-passed.png'),
      fullPage: true
    })

    page = await app.restart()
    await completePhoneSignInIfRequired(page)
    await openCaseStore(page)
    const restoredCard = page.locator(`[data-case-key="${REMOTE_CASE_ID}@${REMOTE_CASE_VERSION}"]`)
    await expect(restoredCard).toBeVisible({ timeout: 60_000 })
    await restoredCard.locator('[data-case-detail]').click()
    const restoredDetailPage = page.getByTestId('case-detail-page')
    await expect(restoredDetailPage.getByText('Last run passed')).toBeVisible({ timeout: 60_000 })
    await expect(restoredDetailPage.locator('[data-case-action="workbench"]')).toBeVisible()
    expect(server.downloadCount()).toBe(1)

    await restoredDetailPage.locator('[data-case-action="workbench"]').click()
    await expect(page.getByTestId('case-workbench')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('Last run passed')).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('remote-case-restored.png'),
      fullPage: true
    })

    expect(server.requests.some((request) => request.startsWith('POST /v1/cases/'))).toBe(true)
    expect(
      server.requests.filter((request) =>
        request.startsWith(`POST /v1/cases/${fixture.product.id}/claim-free`)
      )
    ).toHaveLength(1)
    expect(
      server.requests.filter((request) => request === 'GET /v1/me/cases').length
    ).toBeGreaterThanOrEqual(1)
    expect(
      server.requests.filter((request) => request.startsWith('GET /v1/case-packages/')).length
    ).toBe(1)
  } finally {
    await server.close().catch(() => undefined)
    await fixture.cleanup()
    if (previousOpsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOpsUrl
  }
})
