import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'

const enabled = process.env.SOMA_PREVIEW === '1'

test.skip(!enabled, 'Set SOMA_PREVIEW=1 to open the latest Soma build with demo data.')

test.use({ windowMode: 'normal' })

test('opens the latest home empty state in an isolated profile', async ({ app }) => {
  test.setTimeout(0)
  let page = await app.restartWithBrandFixture('onboarding')
  await app.completeOnboarding()
  await expect(page.getByRole('navigation', { name: /Soma (navigation|导航)/u })).toBeVisible({
    timeout: 120_000
  })

  page = await app.configureFakeAgent()
  await expect(page.getByRole('navigation', { name: /Soma (navigation|导航)/u })).toBeVisible({
    timeout: 120_000
  })

  const intro = page.getByTestId('new-conversation-intro')
  if ((await intro.count()) === 0) {
    await page
      .getByRole('button', { name: /^(New project|新建项目)$/u })
      .first()
      .click()
    await page.locator('#project-form-name').fill('Soma gene research')
    await page.getByRole('button', { name: /^(Create project|创建项目)$/u }).click()
  }
  await expect(intro).toBeVisible({ timeout: 60_000 })
  await app.setMainWindowZoomFactor(1)
  await app.setMainWindowSize(1280, 900)

  const evidenceDir = resolve('.artifacts/latest-preview')
  await mkdir(evidenceDir, { recursive: true })
  await page.waitForTimeout(1_000)
  const notices = page.locator('[data-bottom-notice-stack="true"]')
  const dismissNotice = notices.getByRole('button', { name: /Close|关闭/u }).first()
  if (await dismissNotice.count()) {
    await dismissNotice.click()
    await page.waitForTimeout(400)
  }
  await page.screenshot({
    path: resolve(evidenceDir, 'home-empty.png'),
    animations: 'disabled'
  })

  const editor = page.locator('[role="textbox"][contenteditable="true"]').first()
  await editor.click()
  const draftLines = [
    'Assemble my short-read data with a published pipeline.',
    'Check contamination and report assembly quality metrics.',
    'Compare the result with the reference assembly.',
    'Build a reproducible report with commands and versions.',
    'Explain every filtering threshold and why it was chosen.',
    'List the assumptions that still need my confirmation.'
  ]
  for (const [index, line] of draftLines.entries()) {
    await page.keyboard.type(line)
    if (index < draftLines.length - 1) await page.keyboard.press('Shift+Enter')
  }
  await page.waitForTimeout(400)
  const editorHeight = (await editor.boundingBox())?.height ?? 0
  expect(editorHeight).toBeGreaterThan(140)
  await page.screenshot({
    path: resolve(evidenceDir, 'home-empty-multiline.png'),
    animations: 'disabled'
  })

  await page
    .getByRole('button', { name: /Research skills|科研技能库/u })
    .first()
    .click()
  await expect(page.getByTestId('skill-domain-overview')).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'research-fields.png'),
    animations: 'disabled'
  })

  await page.getByTestId('skill-domain-card-research-computing-data-engineering').click()
  await expect(page.getByTestId('skill-components-view')).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'research-skills.png'),
    animations: 'disabled'
  })

  await page
    .getByRole('button', { name: /Research databases|科研数据库/u })
    .first()
    .click()
  await expect(
    page.getByRole('heading', { name: /Research databases|科研数据库/u }).first()
  ).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'research-resource-library.png'),
    animations: 'disabled'
  })

  await page
    .getByRole('button', { name: /Scheduled tasks|定时任务/u })
    .first()
    .click()
  await expect(page.getByRole('heading', { name: /Scheduled tasks|定时任务/u })).toBeVisible({
    timeout: 60_000
  })
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'scheduled-tasks.png'),
    animations: 'disabled'
  })

  const newScheduledTask = page
    .getByRole('button', { name: /New scheduled task|新建定时任务/u })
    .first()
  if (await newScheduledTask.isDisabled()) {
    await page
      .getByRole('button', { name: /New project|新建项目/u })
      .first()
      .click()
    const projectDialog = page.getByRole('dialog', { name: /New project|新建项目/u })
    await page.locator('#project-form-name').fill('Scheduled task preview project')
    await projectDialog.getByRole('button', { name: /Create project|创建项目/u }).click()
    await page
      .getByRole('button', { name: /Scheduled tasks|定时任务/u })
      .first()
      .click()
    await expect(page.getByRole('heading', { name: /Scheduled tasks|定时任务/u })).toBeVisible({
      timeout: 60_000
    })
  }
  await newScheduledTask.click()
  await page.locator('#scheduled-task-name').fill('Preview scheduled task')
  await page
    .locator('#scheduled-task-prompt')
    .fill('Summarize the strongest new evidence from this project every morning.')
  await page.getByRole('button', { name: /Create task|创建任务/u }).click()
  await expect(page.getByText('Preview scheduled task').first()).toBeVisible({ timeout: 60_000 })
  await page.screenshot({
    path: resolve(evidenceDir, 'scheduled-task-created.png'),
    animations: 'disabled'
  })

  await page
    .getByRole('button', { name: /^(New research|新建研究)$/u })
    .first()
    .click()
  await expect(page.getByTestId('new-conversation-intro')).toBeVisible({ timeout: 60_000 })
  const laterNotices = page.locator('[data-bottom-notice-stack="true"]')
  const dismissLaterNotice = laterNotices.getByRole('button', { name: /Close|关闭/u }).first()
  if (await dismissLaterNotice.count()) {
    await dismissLaterNotice.click()
    await page.waitForTimeout(300)
  }
  await page.waitForTimeout(500)
  await page.screenshot({
    path: resolve(evidenceDir, 'workspace-white.png'),
    animations: 'disabled'
  })

  await page
    .getByRole('button', { name: /^(Library|文献库)$/u })
    .first()
    .click()
  await expect(
    page.getByRole('heading', { name: /Literature library|文献库/u }).first()
  ).toBeVisible({ timeout: 60_000 })
  const collectionsToggle = page.getByTestId('literature-toggle-collections')
  if ((await collectionsToggle.getAttribute('aria-expanded')) !== 'true') {
    await collectionsToggle.click()
  }
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'literature-library-white.png'),
    animations: 'disabled'
  })

  await page
    .getByRole('button', { name: /^(New research|新建研究)$/u })
    .first()
    .click()
  await expect(page.getByTestId('new-conversation-intro')).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'composer-actions.png'),
    animations: 'disabled'
  })

  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-add-skill').click()
  await expect(page.getByRole('searchbox', { name: 'Search skills to add' })).toBeVisible({
    timeout: 60_000
  })
  await expect(page.getByText('Enter / Tab', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Esc', { exact: true })).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'composer-skills-picker.png'),
    animations: 'disabled'
  })
  await page.getByTestId('skill-package-close').click()
  await expect(page.getByRole('searchbox', { name: 'Search skills to add' })).toHaveCount(0)

  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-research-data').click()
  const databasePicker = page.getByTestId('soma-connector-picker')
  await expect(databasePicker).toBeVisible({ timeout: 60_000 })
  const genomicsGroup = databasePicker.getByTestId('database-picker-group-database:genomics-omics')
  await expect(genomicsGroup).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Enter / Tab', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Esc', { exact: true })).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'composer-database-groups.png'),
    animations: 'disabled'
  })

  await databasePicker.getByTestId('database-picker-group-database:literature-repositories').click()
  await expect(
    databasePicker.locator('[data-testid^="database-source-picker-"]').first()
  ).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(400)
  await page.screenshot({
    path: resolve(evidenceDir, 'composer-database-group.png'),
    animations: 'disabled'
  })
  await databasePicker.getByTestId('connector-picker-back').click()
  await expect(genomicsGroup).toBeVisible()

  // Interactive previews stay open for inspection; automated capture runs set SOMA_PREVIEW_HOLD=0.
  if (process.env.SOMA_PREVIEW_HOLD !== '0') {
    await page.waitForEvent('close', { timeout: 0 })
  }
})
