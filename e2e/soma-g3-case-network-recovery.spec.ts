import { expect } from '@playwright/test'
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'

import { test } from './fixtures/electron-app'
import { SOMA_CASE_STORE_CLIENT_ENABLED } from '../src/renderer/src/pages/soma/soma-case-store-gate'

test.use({ windowMode: 'normal' })

test.skip(
  !SOMA_CASE_STORE_CLIENT_ENABLED,
  'Research case store is disabled by the current GA client kill switch.'
)

const CASE_ID = 'pubmed-evidence-map-001'
const CASE_VERSION = '1.0.0'
const CASE_KEY = `${CASE_ID}@${CASE_VERSION}`
const CASE_TITLE = 'TP53-结直肠癌跨源文献证据地图'

const importBundledCase = async (
  page: import('playwright').Page
): Promise<{ dataRoot: string; projectId: string }> => {
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await navigation.getByRole('button', { name: 'Research case store' }).click()
  await expect(page.getByRole('heading', { name: 'Research case store', exact: true })).toBeVisible(
    { timeout: 60_000 }
  )

  await page.getByRole('tab', { name: 'All cases', exact: true }).click()
  const card = page.locator(`[data-case-key="${CASE_KEY}"]`)
  await expect(card).toBeVisible({ timeout: 30_000 })
  await card.locator('[data-case-action="import"]').click()
  await expect(page.getByRole('heading', { name: CASE_TITLE, exact: true })).toBeVisible({
    timeout: 90_000
  })
  await expect(page.locator('[data-case-action="run-case"]')).toBeVisible({ timeout: 90_000 })

  const imported = await page.evaluate(
    async ({ caseId, version }) => {
      const entries = await window.api.somaCases.listCatalog()
      const entry = entries.find(
        (candidate) =>
          candidate.id === caseId &&
          candidate.version === version &&
          candidate.importedProjectId !== undefined
      )
      if (!entry?.importedProjectId) return null
      const info = await window.api.storage.getInfo()
      return { dataRoot: info.dataRoot, projectId: entry.importedProjectId }
    },
    { caseId: CASE_ID, version: CASE_VERSION }
  )
  if (!imported) throw new Error('The bundled case did not expose an imported Project.')
  return imported
}

const readNetworkGuardEvents = async (
  storageRoot: string
): Promise<Array<{ event: string; operation?: string; script?: string }>> => {
  const content = await readFile(join(storageRoot, 'case-network-guard.log'), 'utf8')
  return content
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { event: string; operation?: string; script?: string })
}

test('G3 replays the bundled case with all workflow network access denied and recovers after a corrupted snapshot', async ({
  app
}, testInfo) => {
  test.setTimeout(360_000)
  const page = await app.completeOnboarding()
  const { dataRoot, projectId } = await importBundledCase(page)
  const snapshotPath = join(
    dataRoot,
    'projects',
    projectId,
    'data',
    'snapshots',
    'pubmed-esearch.json'
  )
  const backupPath = join(dataRoot, 'e2e-pubmed-esearch.backup.json')
  await copyFile(snapshotPath, backupPath)

  try {
    await page.locator('[data-case-action="run-case"]').click()
    await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible({
      timeout: 180_000
    })

    const events = await readNetworkGuardEvents(app.getStorageRoot())
    expect(events.filter(({ event }) => event === 'armed').length).toBeGreaterThanOrEqual(8)
    expect(
      events.filter(({ event }) => event === 'self-test-enforced').length
    ).toBeGreaterThanOrEqual(8)
    expect(events.filter(({ event }) => event === 'self-test-failed')).toEqual([])
    expect(events.filter(({ event }) => event === 'blocked')).toEqual([])
    const guardLog = await readFile(join(app.getStorageRoot(), 'case-network-guard.log'))
    testInfo.attach('case-network-guard.log', {
      body: guardLog,
      contentType: 'application/jsonl'
    })
    await writeFile(testInfo.outputPath('case-network-guard.log'), guardLog)

    // The run must fail closed when a declared bundled snapshot no longer matches its manifest.
    await writeFile(snapshotPath, '{"tampered":true}\n', 'utf8')
    await page.locator('[data-case-action="run-case"]').click()
    await expect(page.getByRole('alert')).toContainText(
      'bundled snapshot does not match its declared size and SHA-256',
      { timeout: 60_000 }
    )
    await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible()

    // Restoring the exact imported snapshot is enough to return to a real passing replay.
    await copyFile(backupPath, snapshotPath)
    await page.locator('[data-case-action="run-case"]').click()
    await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible({
      timeout: 180_000
    })
    await expect
      .poll(
        () =>
          page.evaluate(
            async (id) => (await window.api.somaCases.getLatestRun(id))?.status,
            projectId
          ),
        { timeout: 20_000 }
      )
      .toBe('passed')
    await page.screenshot({
      path: testInfo.outputPath('g3-case-offline-recovered.png'),
      fullPage: true
    })
  } finally {
    await copyFile(backupPath, snapshotPath).catch(() => undefined)
    await rm(backupPath, { force: true }).catch(() => undefined)
  }
})

test.describe('G3 active case cancellation', () => {
  // Keep each real workflow process active long enough for a user-driven cancel. This only
  // delays the fixture's case scripts; production execution and assertions remain unchanged.
  test.use({ caseStepDelayMs: 700 })

  test('cancels an active run, records cancellation, releases the Project lock and reruns', async ({
    app
  }, testInfo) => {
    test.setTimeout(300_000)
    const page = await app.completeOnboarding()
    const { dataRoot, projectId } = await importBundledCase(page)
    const lockPath = join(dataRoot, 'projects', projectId, '.soma-case', 'run.lock')

    await page.locator('[data-case-action="run-case"]').click()
    const cancelButton = page.locator('[data-case-action="cancel-run"]')
    await expect(cancelButton).toBeVisible({ timeout: 10_000 })
    // The control appears as soon as the renderer begins the request, before main-process
    // validation has created the durable run record. Wait for that real active state so the
    // cancellation assertion exercises an active run rather than the pre-start request window.
    await expect
      .poll(
        () =>
          page.evaluate(
            async (id) => (await window.api.somaCases.getLatestRun(id))?.status,
            projectId
          ),
        { timeout: 20_000 }
      )
      .toBe('running')
    await cancelButton.click()
    await expect(
      page.getByText(
        'Run cancelled. Completed outputs remain available; unfinished steps were skipped.'
      )
    ).toBeVisible({ timeout: 90_000 })
    await expect
      .poll(
        () =>
          page.evaluate(
            async (id) => (await window.api.somaCases.getLatestRun(id))?.status,
            projectId
          ),
        { timeout: 20_000 }
      )
      .toBe('cancelled')
    await expect
      .poll(
        async () =>
          readFile(lockPath, 'utf8')
            .then(() => true)
            .catch(() => false),
        { intervals: [100, 250, 500], timeout: 20_000 }
      )
      .toBe(false)

    await expect(page.locator('[data-case-action="run-case"]')).toBeEnabled()
    await page.locator('[data-case-action="run-case"]').click()
    await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible({
      timeout: 180_000
    })
    await page.screenshot({
      path: testInfo.outputPath('g3-case-cancel-recovered.png'),
      fullPage: true
    })
  })
})

test.describe('G3 case crash recovery', () => {
  test.use({ caseStepDelayMs: 1_500 })

  test('recovers a case run interrupted by a real Electron crash and allows a clean rerun', async ({
    app
  }, testInfo) => {
    test.setTimeout(360_000)
    let page = await app.completeOnboarding()
    const { dataRoot, projectId } = await importBundledCase(page)
    const lockPath = join(dataRoot, 'projects', projectId, '.soma-case', 'run.lock')
    const guardLog = join(app.getStorageRoot(), 'case-network-guard.log')

    await page.locator('[data-case-action="run-case"]').click()
    await expect
      .poll(
        () =>
          page.evaluate(
            async (id) => (await window.api.somaCases.getLatestRun(id))?.status,
            projectId
          ),
        { timeout: 20_000 }
      )
      .toBe('running')
    await expect
      .poll(
        () =>
          readFile(lockPath, 'utf8')
            .then(Boolean)
            .catch(() => false),
        { intervals: [100, 250, 500], timeout: 20_000 }
      )
      .toBe(true)
    // Crash only after a real case child process has loaded the guard, not merely after the UI
    // showed its optimistic running state.
    await expect
      .poll(
        () =>
          readFile(guardLog, 'utf8')
            .then((text) => text.includes('"armed"'))
            .catch(() => false),
        { timeout: 20_000 }
      )
      .toBe(true)
    const interruptedRun = await page.evaluate(
      async (id) => (await window.api.somaCases.getLatestRun(id))?.runId,
      projectId
    )
    if (!interruptedRun) throw new Error('The interrupted case run has no durable run ID.')

    page = await app.restartAfterCrash({ force: true })
    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await navigation.getByRole('button', { name: 'Research case store' }).click()
    await expect(
      page.getByRole('heading', { name: 'Research case store', exact: true })
    ).toBeVisible({ timeout: 60_000 })
    await page.getByRole('tab', { name: 'All cases', exact: true }).click()
    const card = page.locator(`[data-case-key="${CASE_KEY}"]`)
    await expect(card).toBeVisible({ timeout: 30_000 })
    await card.locator('[data-case-action="workbench"]').click()
    await expect(page.locator('[data-case-action="run-case"]')).toBeVisible({ timeout: 90_000 })

    await page.locator('[data-case-action="run-case"]').click()
    await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible({
      timeout: 180_000
    })
    await expect
      .poll(
        () =>
          page.evaluate(
            async (id) => (await window.api.somaCases.getLatestRun(id))?.status,
            projectId
          ),
        { timeout: 20_000 }
      )
      .toBe('passed')

    const interrupted = JSON.parse(
      await readFile(
        join(dataRoot, 'projects', projectId, '.soma-case', 'runs', interruptedRun, 'run.json'),
        'utf8'
      )
    ) as { status: string; message?: string; steps: Array<{ status: string }> }
    expect(interrupted.status).toBe('failed')
    expect(interrupted.message).toContain('stale run lock was recovered')
    expect(interrupted.steps.some(({ status }) => status === 'failed')).toBe(true)
    await expect
      .poll(
        () =>
          readFile(lockPath, 'utf8')
            .then(Boolean)
            .catch(() => false),
        { intervals: [100, 250, 500], timeout: 20_000 }
      )
      .toBe(false)
    await page.screenshot({
      path: testInfo.outputPath('g3-case-crash-recovered.png'),
      fullPage: true
    })
  })
})

test('G3 recovers an interrupted case run from a stale lock and allows a clean rerun', async ({
  app
}, testInfo) => {
  test.setTimeout(300_000)
  const page = await app.completeOnboarding()
  const { dataRoot, projectId } = await importBundledCase(page)
  const staleRunId = '33333333-3333-4333-8333-333333333333'
  const startedAt = new Date(Date.now() - 60_000).toISOString()
  const runDirectory = join(dataRoot, 'projects', projectId, '.soma-case', 'runs', staleRunId)
  const recordPath = join(runDirectory, 'run.json')
  const lockPath = join(dataRoot, 'projects', projectId, '.soma-case', 'run.lock')
  await mkdir(runDirectory, { recursive: true })
  await writeFile(
    recordPath,
    `${JSON.stringify(
      {
        runId: staleRunId,
        projectId,
        caseId: CASE_ID,
        version: CASE_VERSION,
        status: 'running',
        startedAt,
        steps: [
          {
            id: 'write-result',
            status: 'running',
            outputs: ['results/summary.json'],
            validation: 'pending'
          }
        ]
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  await writeFile(
    lockPath,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        projectId,
        runId: staleRunId,
        pid: 2_147_483_646,
        host: hostname(),
        startedAt
      },
      null,
      2
    )}\n`,
    'utf8'
  )

  await page.locator('[data-case-action="run-case"]').click()
  await expect(page.getByText('Last run passed', { exact: true }).first()).toBeVisible({
    timeout: 180_000
  })
  await expect
    .poll(
      () =>
        page.evaluate(
          async (id) => (await window.api.somaCases.getLatestRun(id))?.status,
          projectId
        ),
      { timeout: 20_000 }
    )
    .toBe('passed')

  const interrupted = JSON.parse(await readFile(recordPath, 'utf8')) as {
    status: string
    message?: string
    steps: Array<{ status: string }>
  }
  expect(interrupted.status).toBe('failed')
  expect(interrupted.message).toContain('stale run lock was recovered')
  expect(interrupted.steps[0]?.status).toBe('failed')
  await expect
    .poll(
      async () =>
        readFile(lockPath, 'utf8')
          .then(() => true)
          .catch(() => false),
      { intervals: [100, 250, 500], timeout: 20_000 }
    )
    .toBe(false)
  await page.screenshot({
    path: testInfo.outputPath('g3-case-stale-lock-recovered.png'),
    fullPage: true
  })
})
