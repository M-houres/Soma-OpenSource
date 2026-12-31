import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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

test.use({ windowMode: 'normal' })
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

const login = async (page: Page, phone: string, code: string): Promise<void> => {
  const result = await page.evaluate(
    async ({ phone: loginPhone, code: loginCode }) =>
      window.api.somaCommerce.verifyPhoneCode({ phone: loginPhone, code: loginCode }),
    { phone, code }
  )
  expect(result.account.phone).toBe(phone)
}

const logout = async (page: Page): Promise<void> => {
  await page.evaluate(async () => window.api.somaCommerce.logout())
}

const importedProjectId = (page: Page): Promise<string | undefined> =>
  page.evaluate(
    async ({ caseId, version }) => {
      const entries = await window.api.somaCases.listCatalog()
      return entries.find((entry) => entry.id === caseId && entry.version === version)
        ?.importedProjectId
    },
    { caseId: REMOTE_CASE_ID, version: REMOTE_CASE_VERSION }
  )

const assertMachineLocalDataBoundary = async (
  page: Page,
  screenshotPath: string
): Promise<void> => {
  const accountButton = page.locator('[data-soma-account-button="true"]')
  await expect(accountButton).toBeVisible({ timeout: 30_000 })
  await accountButton.click()

  const boundary = page.locator('[data-testid="soma-local-data-boundary"]')
  await expect(boundary).toBeVisible({ timeout: 15_000 })
  await expect(boundary).toContainText(
    '普通研究项目、会话、设置和本机技能缓存保存在这台电脑'
  )
  await expect(boundary).toContainText('退出登录或切换账号不会删除')
  await expect(boundary).toContainText('不会自动同步到其他设备')
  await page.screenshot({ path: screenshotPath, fullPage: true })

  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(boundary).toBeHidden({ timeout: 10_000 })
}

test('isolates an imported paid-case Project across real Soma accounts', async ({
  app
}, testInfo) => {
  test.setTimeout(900_000)
  let page = await app.completeOnboarding()
  const fixture = await buildRemoteCasePackage(signing)
  const server = await startRemoteCaseOpsServer(fixture)
  const exportParent = await mkdtemp(join(tmpdir(), 'soma-account-isolation-export-'))
  const blockedExportDirectory = join(exportParent, 'account-b-export')
  process.env.SOMA_OPS_URL = server.origin
  try {
    await app.routeMarketplaceRequests(server.origin)
    page = await app.restart()
    await expect(
      page
        .getByRole('navigation', { name: 'Soma navigation' })
        .getByRole('button', { name: 'Research case store' })
    ).toBeVisible({ timeout: 60_000 })

    await login(page, '+8613800000000', '123456')
    await openCaseStore(page)
    const card = page.locator(`[data-case-key="${REMOTE_CASE_ID}@${REMOTE_CASE_VERSION}"]`)
    await expect(card).toBeVisible({ timeout: 60_000 })
    await card.locator('[data-case-action="claim-free"]').click()
    await expect(card.locator('[data-case-action="import"]')).toBeVisible({ timeout: 60_000 })
    await card.locator('[data-case-action="import"]').click()
    await expect(
      page.getByRole('heading', { name: REMOTE_CASE_TITLE, exact: true, level: 1 })
    ).toBeVisible({ timeout: 180_000 })
    const projectId = await importedProjectId(page)
    expect(projectId).toBeTruthy()
    await page.screenshot({
      path: testInfo.outputPath('account-a-imported-case.png'),
      fullPage: true
    })

    await logout(page)
    await login(page, '+8613900000000', '654321')
    page = await app.restart()
    await openCaseStore(page)
    await assertMachineLocalDataBoundary(
      page,
      testInfo.outputPath('account-b-local-data-boundary.png')
    )

    const secondCard = page.locator(
      `[data-case-key="${REMOTE_CASE_ID}@${REMOTE_CASE_VERSION}"]`
    )
    await expect(secondCard).toBeVisible({ timeout: 60_000 })
    await expect(secondCard.locator('[data-case-action="workbench"]')).toHaveCount(0)
    await expect(secondCard.locator('[data-case-action="open"]')).toHaveCount(0)
    await expect(secondCard.getByText('Last run passed')).toHaveCount(0)
    expect(await importedProjectId(page)).toBeUndefined()

    const blocked = await page.evaluate(
      async ({ projectId: blockedProjectId, exportDirectory }) => {
        const capture = async (operation: () => Promise<unknown>): Promise<string> => {
          try {
            await operation()
            return 'allowed'
          } catch (error) {
            return error instanceof Error ? error.message : String(error)
          }
        }
        return {
          workbench: await capture(() =>
            window.api.somaCases.getWorkbench(blockedProjectId)
          ),
          latestRun: await capture(() =>
            window.api.somaCases.getLatestRun(blockedProjectId)
          ),
          artifact: await capture(() =>
            window.api.somaCases.readArtifact({
              projectId: blockedProjectId,
              projectPath: 'results/summary.md'
            })
          ),
          export: await capture(() =>
            window.api.somaCases.exportProject({
              projectId: blockedProjectId,
              targetDirectory: exportDirectory
            })
          )
        }
      },
      { projectId: projectId!, exportDirectory: blockedExportDirectory }
    )
    for (const result of Object.values(blocked)) expect(result).not.toBe('allowed')
    expect(existsSync(blockedExportDirectory)).toBe(false)
    await page.screenshot({
      path: testInfo.outputPath('account-b-blocked-from-account-a-case.png'),
      fullPage: true
    })

    await logout(page)
    await login(page, '+8613800000000', '123456')
    page = await app.restart()
    await openCaseStore(page)
    const restoredCard = page.locator(
      `[data-case-key="${REMOTE_CASE_ID}@${REMOTE_CASE_VERSION}"]`
    )
    await expect(restoredCard.locator('[data-case-action="workbench"]')).toBeVisible({
      timeout: 60_000
    })
    await restoredCard.locator('[data-case-action="workbench"]').click()
    await expect(
      page.getByRole('heading', { name: REMOTE_CASE_TITLE, exact: true, level: 1 })
    ).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('No run has been recorded for this case.')).toBeVisible()
    expect(server.downloadCount()).toBe(1)
    await page.screenshot({
      path: testInfo.outputPath('account-a-restored-case.png'),
      fullPage: true
    })
  } finally {
    await server.close().catch(() => undefined)
    await fixture.cleanup()
    await rm(exportParent, { recursive: true, force: true }).catch(() => undefined)
    if (previousOpsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOpsUrl
  }
})
