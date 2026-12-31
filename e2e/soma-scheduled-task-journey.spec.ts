import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

import { expect } from '@playwright/test'

import { somaReleaseFeatures } from '../src/shared/soma-release-features'
import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { setViewport } from './fixtures/viewport'

test.skip(
  !somaReleaseFeatures.scheduledTasks,
  'Scheduled tasks are disabled in this public release build.'
)

test('creates, runs, and restores a scheduled research task', async ({ app }, testInfo) => {
  test.setTimeout(240_000)
  await app.completeOnboarding()
  let page = await app.configureFakeAgent()
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
  page = await app.restart()

  const projectName = 'Scheduled research journey'
  const taskName = 'Morning literature review'
  await createProjectViaUi(page, projectName)

  await page.getByRole('button', { name: 'Scheduled tasks', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Scheduled tasks', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'New scheduled task', exact: true }).first().click()
  await page.locator('#scheduled-task-name').fill(taskName)
  await page
    .locator('#scheduled-task-prompt')
    .fill('Summarize the strongest new evidence in this project and list the next experiment.')
  await page.getByRole('button', { name: 'Create task', exact: true }).click()

  const card = page.locator('article').filter({ hasText: taskName }).first()
  await expect(card).toBeVisible({ timeout: 60_000 })
  await card.getByRole('button', { name: 'Run now', exact: true }).click()
  await expect(card.getByText('Completed', { exact: true }).first()).toBeVisible({
    timeout: 120_000
  })
  await expect(card.getByText('Recent runs (1)', { exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: 'Open conversation', exact: true })).toBeVisible()

  const evidenceDir = resolve('.artifacts/soma-1.3-user-audit')
  await mkdir(evidenceDir, { recursive: true })
  await page.screenshot({
    path: resolve(evidenceDir, 'scheduled-task-completed.png'),
    animations: 'disabled'
  })

  page = await app.restart()
  await page.getByRole('button', { name: 'Scheduled tasks', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Scheduled tasks', exact: true })).toBeVisible()
  const restoredCard = page.locator('article').filter({ hasText: taskName }).first()
  await expect(restoredCard).toBeVisible({ timeout: 60_000 })
  await expect(restoredCard.getByText('Completed', { exact: true }).first()).toBeVisible()
  await expect(restoredCard.getByText('Recent runs (1)', { exact: true })).toBeVisible()
  await restoredCard.getByRole('button', { name: 'Open conversation', exact: true }).click()
  await expect(page.getByTestId('conversation-header')).toBeVisible({ timeout: 60_000 })
  await page.screenshot({
    path: resolve(evidenceDir, 'scheduled-task-restored-conversation.png'),
    animations: 'disabled'
  })
  await testInfo.attach('scheduled-task-journey', {
    body: JSON.stringify({ projectName, taskName }, null, 2),
    contentType: 'application/json'
  })
})

test('shows recommended templates in an empty task workspace and prefills the editor', async ({
  app
}) => {
  await app.completeOnboarding()
  let page = await app.configureFakeAgent()
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
  page = await app.restart()

  await createProjectViaUi(page, 'Template launch project')
  await page.getByRole('button', { name: 'Scheduled tasks', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Recommended templates' })).toBeVisible()
  await expect(page.locator('[data-testid^="scheduled-task-template-"]')).toHaveCount(8)

  const evidenceDir = resolve('.artifacts/soma-1.3-user-audit')
  await mkdir(evidenceDir, { recursive: true })
  await page.screenshot({
    path: resolve(evidenceDir, 'scheduled-task-templates.png'),
    animations: 'disabled'
  })

  await setViewport(page, 767, 900)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    .toBe(true)
  await page.screenshot({
    path: resolve(evidenceDir, 'scheduled-task-templates-narrow.png'),
    animations: 'disabled'
  })
  await setViewport(page, 1280, 900)

  await page.getByTestId('scheduled-task-template-new-literature').click()
  await expect(page.locator('#scheduled-task-name')).toHaveValue('Watch new literature')
  await expect(page.locator('#scheduled-task-prompt')).toHaveValue(
    /Search for new papers and preprints on this topic/
  )
})
