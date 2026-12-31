import { createHash } from 'node:crypto'
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { expect, type Page } from '@playwright/test'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal', caseNetworkAccess: 'allowed' })

const PRODUCTION_OPS_URL = 'https://soma.restin.top'
const DEFAULT_SESSION_FILE = '.scratch/g5-production-case-session.json'
const REMOTE_ONLY_CASE_ID = 'semaglutide-hfpef-replication-001'
const packagedExecutable = process.env.OPEN_SCIENCE_E2E_EXECUTABLE

let isolatedCaseCatalogRoot: string | undefined
const previousIsolateHome = process.env.OPEN_SCIENCE_E2E_ISOLATE_HOME

test.beforeAll(async () => {
  process.env.OPEN_SCIENCE_E2E_ISOLATE_HOME = '1'
  // Packaged acceptance must exercise the real shipped resources. The product intentionally
  // rejects the source-only catalog override in packaged processes.
  if (packagedExecutable) return
  isolatedCaseCatalogRoot = await mkdtemp(join(tmpdir(), 'soma-g5-production-case-catalog-'))
  const shippedCatalogRoot = resolve('resources', 'cases')
  await cp(shippedCatalogRoot, isolatedCaseCatalogRoot, {
    recursive: true,
    filter: (source) => resolve(source) !== resolve(shippedCatalogRoot, REMOTE_ONLY_CASE_ID)
  })
  process.env.OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT = isolatedCaseCatalogRoot
})

test.afterAll(async () => {
  delete process.env.OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT
  if (previousIsolateHome === undefined) delete process.env.OPEN_SCIENCE_E2E_ISOLATE_HOME
  else process.env.OPEN_SCIENCE_E2E_ISOLATE_HOME = previousIsolateHome
  if (isolatedCaseCatalogRoot) {
    await rm(isolatedCaseCatalogRoot, { recursive: true, force: true })
  }
})

type ProductionCaseSession = Readonly<{
  token: string
  expiresAt: string
  accountId: string
  caseId: string
  version: string
  expectedSource: string
}>

const sessionFile = process.env.SOMA_E2E_G5_PRODUCTION_SESSION_FILE ?? DEFAULT_SESSION_FILE

const readSession = async (): Promise<ProductionCaseSession | undefined> => {
  try {
    const value = JSON.parse(await readFile(sessionFile, 'utf8')) as Partial<ProductionCaseSession>
    for (const field of [
      'token',
      'expiresAt',
      'accountId',
      'caseId',
      'version',
      'expectedSource'
    ] as const) {
      if (typeof value[field] !== 'string' || value[field].length === 0) {
        throw new Error(`The production case session field "${field}" is malformed.`)
      }
    }
    return value as ProductionCaseSession
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const findDownloadedPackages = async (
  directory: string
): Promise<Array<{ path: string; bytes: number; sha256: string; mtimeMs: number }>> => {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  const found: Array<{ path: string; bytes: number; sha256: string; mtimeMs: number }> = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      found.push(...(await findDownloadedPackages(path)))
      continue
    }
    if (!entry.isFile() || !entry.name.endsWith('.zip')) continue
    const bytes = await readFile(path)
    const details = await stat(path)
    found.push({ path, bytes: bytes.byteLength, sha256: sha256(bytes), mtimeMs: details.mtimeMs })
  }
  return found
}

const openCaseStore = async (page: Page): Promise<void> => {
  await page
    .getByRole('navigation', { name: 'Soma navigation' })
    .getByRole('button', { name: 'Research case store' })
    .click()
  await expect(page.getByRole('heading', { name: 'Research case store' })).toBeVisible({
    timeout: 60_000
  })
}

test('delivers and runs a published production case through Soma Electron', async ({
  app
}, testInfo) => {
  const session = await readSession()
  test.skip(!session, 'Requires a seeded production case session.')
  if (!session) throw new Error('The production case session is missing.')
  if ((process.env.SOMA_OPS_URL ?? '').replace(/\/$/u, '') !== PRODUCTION_OPS_URL) {
    throw new Error('SOMA_OPS_URL must point to the production Soma operations service.')
  }
  test.setTimeout(900_000)

  const previousKeyId = process.env.SOMA_CASE_PACKAGE_KEY_ID
  const previousPublicKey = process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY
  delete process.env.SOMA_CASE_PACKAGE_KEY_ID
  delete process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY

  try {
    let page = await app.completeOnboarding()
    await app.writeSomaCommerceSession({
      token: session.token,
      expiresAt: session.expiresAt,
      accountId: session.accountId
    })
    page = await app.restart()
    await expect(
      page.getByRole('navigation', { name: 'Soma navigation' }).getByRole('button', {
        name: 'Research case store'
      })
    ).toBeVisible({ timeout: 60_000 })
    await openCaseStore(page)

    const card = page.locator(`[data-case-key="${session.caseId}@${session.version}"]`)
    await expect(card).toBeVisible({ timeout: 60_000 })
    await card.locator('[data-case-detail]').click()
    const detail = page.getByTestId('case-detail-page')
    await expect(detail).toBeVisible({ timeout: 60_000 })
    const acquire = detail.locator('[data-case-action="claim-free"], [data-case-action="import"]')
    await expect(acquire).toBeVisible({ timeout: 120_000 })
    await acquire.click()

    // Acquiring a free case is one customer action: claim when needed, check entitlement,
    // download the signed package and import it locally, then open the workbench.
    await expect(page.locator('[data-case-action="run-case"]')).toBeVisible({ timeout: 180_000 })
    await expect(page.getByRole('heading', { name: 'STEP-HFpEF 登记结果核对' })).toBeVisible()
    await expect(page.getByText(/No run has been recorded for this case/u)).toBeVisible()

    const descriptorResponse = await fetch(
      `${PRODUCTION_OPS_URL}/v1/me/cases/${encodeURIComponent(session.caseId)}/package?version=${encodeURIComponent(session.version)}`,
      { headers: { authorization: `Bearer ${session.token}` }, signal: AbortSignal.timeout(30_000) }
    )
    const descriptorBody = await descriptorResponse.text()
    expect(descriptorResponse.status, descriptorBody).toBe(200)
    const descriptor = JSON.parse(descriptorBody) as {
      case?: {
        metadata?: {
          casePackageArtifact?: { sha256?: string; bytes?: number; signingKeyId?: string }
        }
      }
    }
    const artifact = descriptor.case?.metadata?.casePackageArtifact
    expect(artifact).toMatchObject({
      signingKeyId: 'soma-cases-production-2026-10-r1'
    })
    expect(artifact?.sha256).toMatch(/^[a-f0-9]{64}$/u)
    expect(artifact?.bytes).toBeGreaterThan(0)

    const storage = await page.evaluate(async () => (await window.api.storage.getInfo()).dataRoot)
    const packagesAfterImport = await findDownloadedPackages(join(storage, 'case-packages'))
    expect(packagesAfterImport).toHaveLength(1)
    expect(packagesAfterImport[0]).toMatchObject({
      bytes: artifact?.bytes,
      sha256: artifact?.sha256
    })

    await page.locator('[data-case-action="run-case"]').click()
    await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible({
      timeout: 300_000
    })
    await expect(page.getByText('Execution timeline', { exact: true })).toBeVisible()
    await expect(page.getByText('fetch-study', { exact: true })).toBeVisible()
    await expect(page.getByText('build-outcome-report', { exact: true })).toBeVisible()
    await expect(page.getByText('validate-results', { exact: true })).toBeVisible()

    const summaryFile = page.locator('[data-artifact-path="results/summary.md"]')
    await expect(summaryFile).toBeVisible()
    await summaryFile.click()
    await expect(page.locator('pre').filter({ hasText: 'NCT04788511' }).first()).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('production-case-run-passed.png'),
      fullPage: true
    })

    const packageBeforeRestart = packagesAfterImport[0]
    page = await app.restart()
    await openCaseStore(page)
    const restoredCard = page.locator(`[data-case-key="${session.caseId}@${session.version}"]`)
    await expect(restoredCard).toBeVisible({ timeout: 60_000 })
    await restoredCard.locator('[data-case-detail]').click()
    const restoredDetail = page.getByTestId('case-detail-page')
    await expect(restoredDetail).toBeVisible({ timeout: 60_000 })
    await expect(restoredDetail.getByText('Last run passed')).toBeVisible({ timeout: 60_000 })
    await expect(restoredDetail.locator('[data-case-action="workbench"]')).toBeVisible()

    const packagesAfterRestart = await findDownloadedPackages(join(storage, 'case-packages'))
    expect(packagesAfterRestart).toHaveLength(1)
    expect(packagesAfterRestart[0]).toMatchObject({
      bytes: packageBeforeRestart.bytes,
      sha256: packageBeforeRestart.sha256,
      mtimeMs: packageBeforeRestart.mtimeMs
    })

    await restoredDetail.locator('[data-case-action="workbench"]').click()
    await expect(page.getByRole('heading', { name: 'STEP-HFpEF 登记结果核对' })).toBeVisible({
      timeout: 60_000
    })
    await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('production-case-restored.png'),
      fullPage: true
    })

    const mainLogPath = await app.captureMainLog('production-case-main.log')
    await testInfo.attach('production-case-main-log', {
      path: mainLogPath,
      contentType: 'text/plain'
    })

    await writeFile(
      testInfo.outputPath('g5-production-electron-case.json'),
      `${JSON.stringify(
        {
          schema: 'soma-g5-production-electron-case/v1',
          generatedAt: new Date().toISOString(),
          operationsBase: PRODUCTION_OPS_URL,
          source: session.expectedSource,
          caseId: session.caseId,
          version: session.version,
          artifact: {
            signingKeyId: artifact?.signingKeyId,
            bytes: artifact?.bytes,
            sha256: artifact?.sha256
          },
          downloaded: {
            files: packagesAfterRestart.length,
            bytes: packagesAfterRestart[0]?.bytes,
            sha256: packagesAfterRestart[0]?.sha256,
            unchangedAfterRestart:
              packagesAfterRestart[0]?.mtimeMs === packageBeforeRestart.mtimeMs &&
              packagesAfterRestart[0]?.sha256 === packageBeforeRestart.sha256
          },
          run: {
            imported: true,
            passed: true,
            steps: ['fetch-study', 'build-outcome-report', 'validate-results'],
            summaryPreview: 'NCT04788511'
          },
          restart: {
            runVisible: true,
            workbenchVisible: true,
            packageNotRedownloaded: true
          },
          boundaries: [
            'The account session was seeded for this isolated acceptance run; SMS OTP was not exercised.',
            'The case is a published free production case, not a draft or a pending-license artifact.',
            'This proves desktop delivery and execution of the published Semaglutide case only.'
          ]
        },
        null,
        2
      )}\n`,
      'utf8'
    )
  } finally {
    if (previousKeyId === undefined) delete process.env.SOMA_CASE_PACKAGE_KEY_ID
    else process.env.SOMA_CASE_PACKAGE_KEY_ID = previousKeyId
    if (previousPublicKey === undefined) delete process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY
    else process.env.SOMA_CASE_PACKAGE_PUBLIC_KEY = previousPublicKey
  }
})
