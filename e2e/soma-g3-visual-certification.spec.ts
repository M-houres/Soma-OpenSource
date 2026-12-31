import { writeFile } from 'node:fs/promises'

import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { submitPromptViaUi } from './fixtures/conversation'
import { openProjectFiles } from './fixtures/project'
import { openSettingsPage, setTheme } from './fixtures/settings-preferences'

test.use({ windowMode: 'normal' })

const expectNoHorizontalOverflow = async (page: Page): Promise<void> => {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
      )
    )
    .toBe(true)
}

const typeChineseComposition = async (page: Page, editor: Locator): Promise<void> => {
  const cdp = await page.context().newCDPSession(page)
  const text = '中文研究输入验证'
  try {
    await editor.click()
    await cdp.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length
    })
    await expect(editor).toContainText(text)
    await cdp.send('Input.insertText', { text })
  } finally {
    await cdp.detach()
  }
  await expect(editor).toContainText(text)
}

for (const theme of ['Light', 'Dark'] as const) {
  test(`G3 completes the 100 percent ${theme.toLowerCase()} research journey`, async ({
    app
  }, testInfo) => {
    test.setTimeout(240_000)
    let page = await app.completeOnboarding()
    page = await app.configureFakeAgent()
    await app.setMainWindowSize(1440, 900)
    await app.setMainWindowZoomFactor(1)
    await setTheme(page, theme)

    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await expect(navigation).toBeVisible({ timeout: 60_000 })
    await navigation.getByRole('button', { name: 'New research', exact: true }).click()

    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await expect(editor).toBeVisible()
    await expect(editor).toBeFocused()
    const question = `Verify the ${theme.toLowerCase()} 100 percent research journey exactly once.`
    await submitPromptViaUi(page, question)

    const conversation = page.getByRole('region', { name: 'Conversation' })
    await expect(conversation.getByText(question, { exact: true })).toBeVisible()
    await expect(
      conversation.getByText('Deterministic reply: Summarize the deterministic fixture.', {
        exact: true
      })
    ).toBeVisible({ timeout: 60_000 })

    const projects = await page.evaluate(async () => window.api.projects.list())
    expect(projects).toHaveLength(1)
    expect(projects[0]?.name).toBe('My research')
    const sessions = (await page.evaluate(async () => window.api.sessions.loadAll())).sessions
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.projectId).toBe(projects[0]?.id)
    expect(sessions[0]?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    expect(sessions[0]?.messages.filter((message) => message.role === 'agent')).toHaveLength(1)
    expect(await app.readFakeAgentPrompts()).toHaveLength(1)

    await openProjectFiles(page)
    await expect(page.getByTestId('files-view')).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await page.screenshot({
      path: testInfo.outputPath(`g3-100-percent-${theme.toLowerCase()}-workspace.png`),
      fullPage: true
    })

    await navigation.getByRole('button', { name: 'Projects', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible()

    const settings = await openSettingsPage(page, 'General')
    await expect(settings.getByRole('heading', { name: 'Appearance', exact: true })).toBeVisible()
    await settings.getByRole('button', { name: /^(Close settings|Back to app)$/ }).click()
    await expect(settings).toBeHidden()
    await expect(navigation).toBeVisible()
    await expectNoHorizontalOverflow(page)

    await navigation.getByRole('button', { name: 'New research', exact: true }).click()
    await expect(editor).toBeVisible()
    await typeChineseComposition(page, editor)
    await expectNoHorizontalOverflow(page)

    await page.screenshot({
      path: testInfo.outputPath(`g3-100-percent-${theme.toLowerCase()}-settings-return.png`),
      fullPage: true
    })
  })
}

test('G3 moves the real window to a second display and restores it', async ({ app }, testInfo) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(1360, 860)

  const displays = await app.getDisplays()
  testInfo.annotations.push({ type: 'displays', description: JSON.stringify(displays) })
  if (displays.length < 2) test.skip(true, 'This acceptance requires at least two active displays.')

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await editor.fill('Cross-display draft must remain editable.')
  await expect(editor).toContainText('Cross-display draft must remain editable.')

  const originalBounds = await app.getMainWindowBounds()
  const originalDisplayId = await app.getMainWindowDisplayId()
  const targetDisplay = displays.find((display) => display.id !== originalDisplayId)
  if (!targetDisplay) {
    test.skip(true, 'Electron did not report a second usable display.')
    return
  }

  const width = Math.min(1280, Math.max(800, targetDisplay.workArea.width - 80))
  const height = Math.min(820, Math.max(640, targetDisplay.workArea.height - 120))
  const targetBounds = {
    x: targetDisplay.workArea.x + Math.round((targetDisplay.workArea.width - width) / 2),
    y: targetDisplay.workArea.y + Math.round((targetDisplay.workArea.height - height) / 2),
    width,
    height
  }

  try {
    await app.setMainWindowBounds(targetBounds)
    await expect
      .poll(() => app.getMainWindowDisplayId(), { timeout: 30_000 })
      .toBe(targetDisplay.id)
    const movedBounds = await app.getMainWindowBounds()
    await writeFile(
      testInfo.outputPath('display-evidence.json'),
      `${JSON.stringify(
        {
          displays,
          originalBounds,
          originalDisplayId,
          targetDisplayId: targetDisplay.id,
          requestedBounds: targetBounds,
          movedBounds
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    expect(movedBounds.x).toBeGreaterThanOrEqual(targetDisplay.workArea.x - 8)
    expect(movedBounds.y).toBeGreaterThanOrEqual(targetDisplay.workArea.y - 8)
    expect(movedBounds.x + movedBounds.width).toBeLessThanOrEqual(
      targetDisplay.workArea.x + targetDisplay.workArea.width + 8
    )
    expect(movedBounds.y + movedBounds.height).toBeLessThanOrEqual(
      targetDisplay.workArea.y + targetDisplay.workArea.height + 8
    )
    expect(movedBounds.width).toBeGreaterThanOrEqual(800)
    expect(movedBounds.height).toBeGreaterThanOrEqual(560)
    await expect(navigation).toBeVisible()
    await expect(editor).toContainText('Cross-display draft must remain editable.')
    await editor.click()
    await expect(editor).toBeFocused()
    await expectNoHorizontalOverflow(page)
    await page.screenshot({
      path: testInfo.outputPath('g3-second-display.png'),
      fullPage: true
    })
  } finally {
    await app.setMainWindowBounds(originalBounds)
    await expect
      .poll(() => app.getMainWindowDisplayId(), { timeout: 30_000 })
      .toBe(originalDisplayId)
  }

  await expect(navigation).toBeVisible()
  await expect(editor).toContainText('Cross-display draft must remain editable.')
  await expectNoHorizontalOverflow(page)
})
