import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { expect } from '@playwright/test'

import type { PersistedChatSession } from '../src/shared/session-persistence'

import { test } from './fixtures/electron-app'
import {
  SOMA_ACCOUNT_SERVICE_EXPIRES_AT,
  SOMA_ACCOUNT_SERVICE_TOKEN,
  startSomaAccountService
} from './fixtures/soma-account-service'

const captureEvidence = process.env.SOMA_CAPTURE_C6 === '1'
const evidenceDir = resolve(
  process.cwd(),
  process.env.SOMA_CAPTURE_C6_DIR ?? '.artifacts/ui-accept-c6'
)
const PROMPT = 'Stream the long scroll journey.'
const COMPLETED = 'Segment 3 paragraph 7.'

test.skip(!captureEvidence, 'Set SOMA_CAPTURE_C6=1 to refresh the C6 goal recovery evidence.')

test.use({ windowMode: 'normal' })

test('restores an interrupted signed-in session with its active goal intact', async ({ app }) => {
  test.setTimeout(240_000)
  await mkdir(evidenceDir, { recursive: true })

  const operations = await startSomaAccountService()
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    let page = await app.restartWithBrandFixture('onboarding')
    await app.completeOnboarding()
    await expect(
      page.getByRole('navigation', { name: /Soma (navigation|导航)/u })
    ).toBeVisible({ timeout: 120_000 })
    await expect(page.getByText('Loading...', { exact: true })).toHaveCount(0, {
      timeout: 120_000
    })
    await app.writeSomaCommerceSession({
      token: SOMA_ACCOUNT_SERVICE_TOKEN,
      expiresAt: SOMA_ACCOUNT_SERVICE_EXPIRES_AT
    })
    page = await app.restart()
    await expect(
      page.getByRole('navigation', { name: /Soma (navigation|导航)/u })
    ).toBeVisible({ timeout: 120_000 })
    const accountButton = page.locator('[data-soma-account-button="true"]')
    await expect(accountButton).toHaveAttribute('aria-label', /8000/u, { timeout: 60_000 })
    page = await app.configureFakeAgent()
    await expect(
      page.getByRole('navigation', { name: /Soma (navigation|导航)/u })
    ).toBeVisible({ timeout: 120_000 })

    const project = await page.evaluate(async () =>
      window.api.projects.create({ name: 'C6 goal recovery' })
    )
    const now = Date.now()
    const session: PersistedChatSession = {
      id: 'c6-goal-session',
      projectId: project.id,
      title: 'C6 interrupted goal',
      cwd: process.cwd(),
      status: 'running',
      messages: [
        {
          id: 'prompt-1',
          role: 'user',
          content: PROMPT,
          status: 'complete',
          interrupted: true,
          eventIds: [],
          createdAt: now - 2_000,
          updatedAt: now - 2_000,
          turnOutcome: {
            kind: 'interrupted',
            settledAt: now - 2_000,
            cause: 'app-restart',
            recovery: 'resume'
          }
        }
      ],
      createdAt: now - 2_000,
      updatedAt: now - 1_000,
      activeRun: { promptMessageId: 'prompt-1', startedAt: now - 2_000 },
      resumeRecovery: {
        kind: 'resume-required',
        cause: 'app-restart',
        promptMessageId: 'prompt-1'
      },
      goal: {
        objective: 'Validate the biomarker before resuming',
        successCriteria: 'Two cohorts agree',
        constraints: 'Public data only',
        status: 'active',
        createdAt: now - 2_000,
        updatedAt: now - 1_000
      }
    }

    page = await app.restartWithSessionFixture(session)
    await expect(
      page.getByRole('navigation', { name: /Soma (navigation|导航)/u })
    ).toBeVisible({ timeout: 120_000 })
    await expect(page.locator('[data-soma-account-button="true"]')).toHaveAttribute(
      'aria-label',
      /8000/u,
      { timeout: 60_000 }
    )
    const projects = page.getByRole('region', { name: /Projects|项目/u })
    await projects
      .getByRole('button', {
        name: /Session status:.*C6 interrupted goal|^C6 interrupted goal$/u
      })
      .first()
      .click()

    await expect(
      page.getByRole('button', { name: /Resume session|恢复会话/u, exact: true })
    ).toBeVisible({ timeout: 30_000 })
    const goalChip = page.locator('[data-testid="composer-goal-mode-chip"]')
    await expect(goalChip).toBeVisible()
    await page.screenshot({
      path: join(evidenceDir, '01-interrupted-goal-before-resume.png'),
      animations: 'disabled'
    })

    await goalChip.click()
    await expect(
      page.locator('[data-testid="goal-objective-input"]')
    ).toHaveValue('Validate the biomarker before resuming')
    await page.screenshot({
      path: join(evidenceDir, '02-interrupted-goal-panel.png'),
      animations: 'disabled'
    })

    await page.getByTestId('goal-close').click()
    await expect(page.locator('[data-testid="goal-objective-input"]')).toHaveCount(0)

    const environmentNotices = page.locator('[data-bottom-notice-stack="true"]')
    const dismissNotice = environmentNotices.getByRole('button', { name: /Close|关闭/u }).first()
    if (await dismissNotice.count()) await dismissNotice.click()

    await page
      .getByRole('button', { name: /Resume session|恢复会话/u, exact: true })
      .click()
    await expect(page.getByText(COMPLETED, { exact: false })).toBeVisible({ timeout: 120_000 })
    await expect(
      page.getByRole('button', { name: /Resume session|恢复会话/u, exact: true })
    ).toHaveCount(0)
    await expect(goalChip).toBeVisible()
    const resumedGoalStatus = await page.evaluate(async (sessionId) => {
      const loaded = await window.api.sessions.loadAll()
      return loaded.sessions.find((candidate) => candidate.id === sessionId)?.goal?.status
    }, session.id)
    expect(resumedGoalStatus).toBe('active')
    await page.screenshot({
      path: join(evidenceDir, '03-resumed-goal-active.png'),
      animations: 'disabled'
    })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    await operations.server.close()
  }
})
