import { expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

import { test } from './fixtures/electron-app'
import { submitPromptViaUi } from './fixtures/conversation'
import { createProjectViaUi, openProjectFiles } from './fixtures/project'

test.use({ windowMode: 'normal' })

async function typeChineseComposition(
  page: import('@playwright/test').Page,
  editor: import('@playwright/test').Locator
): Promise<void> {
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

async function startResearchFromResponsiveNavigation(page: import('@playwright/test').Page) {
  const drawerTrigger = page.getByRole('button', { name: 'Open navigation', exact: true })
  if (await drawerTrigger.isVisible()) {
    await drawerTrigger.click()
    const drawer = page.getByRole('dialog', { name: /^(Soma|Workspace) navigation$/ })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('button', { name: 'New research', exact: true }).click()
    await expect(drawer).toBeHidden()
    return
  }

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible()
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
}

test('keeps the sidebar usable across resize, collapse and restart, and opens Settings on General', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  let page = await app.completeOnboarding()

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  const sidebar = page.locator('aside').first()
  const resizeHandle = page.getByRole('separator', { name: 'Resize left panel' })
  await expect(resizeHandle).toBeVisible()
  await expect
    .poll(() => sidebar.evaluate((element) => element.clientWidth))
    .toBeGreaterThanOrEqual(279)
  expect(
    await navigation
      .locator('button > span.truncate')
      .evaluateAll((labels) =>
        labels
          .filter((label) => label.scrollWidth > label.clientWidth + 1)
          .map((label) => label.textContent)
      )
  ).toEqual([])
  await page.screenshot({ path: testInfo.outputPath('soma-shell-default.png'), fullPage: true })

  const handleBox = await resizeHandle.boundingBox()
  expect(handleBox).not.toBeNull()
  await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + 80)
  await page.mouse.down()
  await page.mouse.move(handleBox!.x + handleBox!.width / 2 + 80, handleBox!.y + 80, {
    steps: 4
  })
  await page.mouse.up()
  await expect
    .poll(() => sidebar.evaluate((element) => element.clientWidth))
    .toBeGreaterThanOrEqual(359)

  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect.poll(() => sidebar.evaluate((element) => element.clientWidth)).toBeLessThan(70)
  const expand = page.getByTestId('workspace-sidebar-toggle')
  await expect(expand).toHaveAccessibleName('Expand sidebar panel')
  await expand.click()
  await expect
    .poll(() => sidebar.evaluate((element) => element.clientWidth))
    .toBeGreaterThanOrEqual(359)

  const settingsTrigger = page.getByRole('button', { name: 'Settings', exact: true })
  await settingsTrigger.click()
  const settingsNavigation = page.getByRole('navigation', { name: 'Settings' })
  await expect(settingsNavigation).toBeVisible()
  await expect(settingsNavigation.locator('[aria-current="page"]')).toContainText('General')
  for (const retiredPanel of ['Skills', 'Connectors']) {
    await expect(
      settingsNavigation.getByRole('button', { name: retiredPanel, exact: true })
    ).toHaveCount(0)
  }
  const settingsSearch = page.getByPlaceholder('Search settings')
  await expect(settingsSearch).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Appearance', exact: true })).toBeVisible({
    timeout: 30_000
  })
  await page.screenshot({ path: testInfo.outputPath('soma-settings-general.png'), fullPage: true })
  await page.keyboard.press('Control+K')
  await expect(settingsSearch).toBeFocused()
  await expect(page.getByRole('button', { name: 'Back to app' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to app' }).click()
  await expect(navigation).toBeVisible()
  await expect(settingsTrigger).toBeFocused()

  await settingsTrigger.click()
  await expect(page.getByRole('navigation', { name: 'Settings' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(navigation).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Settings' })).toBeHidden()
  await expect(settingsTrigger).toBeFocused()

  await page.screenshot({ path: testInfo.outputPath('soma-shell-expanded.png'), fullPage: true })

  page = await app.restart()
  const restoredNavigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(restoredNavigation).toBeVisible({ timeout: 60_000 })
  const restoredSidebar = page.locator('aside').first()
  await expect
    .poll(() => restoredSidebar.evaluate((element) => element.clientWidth))
    .toBeGreaterThanOrEqual(359)
})

test('keeps the research entry usable in a narrow window at 150% zoom', async ({
  app
}, testInfo) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(900, 700)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(1_000)
  await expect
    .poll(async () => {
      const drawerTrigger = page.getByRole('button', { name: 'Open navigation', exact: true })
      const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
      return (await drawerTrigger.isVisible()) || (await navigation.isVisible())
    })
    .toBe(true)
  await startResearchFromResponsiveNavigation(page)
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(editor).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
    )
  ).toBe(true)

  await app.setMainWindowSize(1440, 900)
  await app.setMainWindowZoomFactor(1.5)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(1_100)
  await expect
    .poll(async () => {
      const drawerTrigger = page.getByRole('button', { name: 'Open navigation', exact: true })
      const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
      return (await drawerTrigger.isVisible()) || (await navigation.isVisible())
    })
    .toBe(true)
  await startResearchFromResponsiveNavigation(page)
  await expect(editor).toBeVisible()
  await editor.scrollIntoViewIfNeeded()
  await editor.focus()
  await expect(editor).toBeInViewport()
  await expect(editor).toBeFocused()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
    )
  ).toBe(true)
  const narrowLayout = await page.evaluate(() => {
    const rect = (element: Element | null) => {
      if (!element) return null
      const box = element.getBoundingClientRect()
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width
      }
    }
    const metrics = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector)
      if (!element) return null
      const style = getComputedStyle(element)
      return {
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        whiteSpace: style.whiteSpace,
        overflowX: style.overflowX
      }
    }
    return {
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio,
        visualWidth: window.visualViewport?.width,
        visualHeight: window.visualViewport?.height,
        visualScale: window.visualViewport?.scale,
        scrollX: window.scrollX,
        documentWidth: document.documentElement.clientWidth,
        bodyScrollWidth: document.body.scrollWidth
      },
      startTitle: rect(document.querySelector('[data-testid="new-conversation-intro"] h2')),
      startPageLabel: rect(document.querySelector('[data-testid="research-start-page"]')),
      editor: rect(document.querySelector('[role="textbox"][aria-label="Ask anything"]')),
      start: rect(document.querySelector('[data-testid="new-conversation-start"]')),
      composerDock: rect(document.querySelector('[data-testid="conversation-composer-dock"]')),
      pageLabelMetrics: metrics('[data-testid="research-start-page"]'),
      startMetrics: metrics('[data-testid="new-conversation-start"]')
    }
  })
  await writeFile(
    testInfo.outputPath('narrow-150-layout.json'),
    JSON.stringify(narrowLayout, null, 2)
  )
  await testInfo.attach('narrow-150-layout.json', {
    body: JSON.stringify(narrowLayout, null, 2),
    contentType: 'application/json'
  })
  expect(narrowLayout.editor).not.toBeNull()
  expect(narrowLayout.editor!.left).toBeGreaterThanOrEqual(0)
  expect(narrowLayout.editor!.right).toBeLessThanOrEqual(narrowLayout.viewport.width + 1)
  expect(narrowLayout.editor!.width).toBeGreaterThanOrEqual(240)
  expect(narrowLayout.startTitle).not.toBeNull()
  expect(narrowLayout.startTitle!.right).toBeLessThanOrEqual(narrowLayout.viewport.width + 1)
  expect(narrowLayout.startPageLabel).not.toBeNull()
  expect(narrowLayout.startPageLabel!.right).toBeLessThanOrEqual(narrowLayout.viewport.width + 1)
  expect(narrowLayout.viewport.bodyScrollWidth).toBeLessThanOrEqual(narrowLayout.viewport.width + 1)
  for (const metrics of [narrowLayout.pageLabelMetrics, narrowLayout.startMetrics]) {
    expect(metrics).not.toBeNull()
    expect(metrics!.scrollWidth).toBeLessThanOrEqual(metrics!.clientWidth + 1)
  }
  await typeChineseComposition(page, editor)
  await page.screenshot({
    path: testInfo.outputPath('soma-narrow-150.png'),
    clip: {
      x: 0,
      y: 0,
      width: narrowLayout.viewport.width,
      height: narrowLayout.viewport.height
    },
    scale: 'css'
  })
  await writeFile(testInfo.outputPath('soma-narrow-150-native.png'), await app.captureMainWindow())
})

test('protects an unsaved Settings draft when leaving the surface', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()

  const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
  await expect(settings).toBeVisible()
  await settings.getByPlaceholder('Search settings').fill('Notebook network access')
  await settings.getByRole('option', { name: /^Notebook network access/u }).click()
  await settings.getByRole('button', { name: 'Manage access', exact: true }).click()

  const hostname = settings.getByRole('textbox', { name: 'Domain hostname', exact: true })
  await expect(hostname).toBeVisible({ timeout: 30_000 })
  await hostname.fill('research.example.org')
  const back = settings.getByRole('button', { name: 'Back to app', exact: true })
  await back.click()

  const confirmation = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' })
  await expect(confirmation).toBeVisible()
  await expect(confirmation).toContainText('network rules have not been saved')
  await confirmation.getByRole('button', { name: 'Keep editing', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(settings).toBeVisible()
  await expect(hostname).toHaveValue('research.example.org')
  await expect(back).toBeFocused()

  await back.click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Discard changes', exact: true }).click()
  await expect(settings).toBeHidden()
  await expect(navigation).toBeVisible()
})

test('protects an unsaved Preview edit when closing the preview', async ({ app }) => {
  test.setTimeout(180_000)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  await createProjectViaUi(page, 'Preview draft guard')
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })

  const fileName = 'preview-draft.md'
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: fileName,
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Preview draft\n\nOriginal content.')
  })
  await submitPromptViaUi(page, 'Preview the attached notes.')
  await expect(
    page.getByText('Deterministic reply: Summarize the deterministic fixture.', { exact: true })
  ).toBeVisible({ timeout: 60_000 })
  await expect(
    page.getByRole('button', { name: `Preview uploaded attachment ${fileName}` })
  ).toBeVisible()
  await page.getByRole('button', { name: `Preview uploaded attachment ${fileName}` }).click()

  await page.getByRole('button', { name: `Edit ${fileName}`, exact: true }).click()
  const editor = page.getByRole('textbox', { name: `Edit ${fileName} source` })
  await expect(editor).toBeVisible()
  await editor.fill('# Preview draft\n\nUnsaved research edit.')

  const closePreview = page.getByRole('button', {
    name: `Close preview of ${fileName}`,
    exact: true
  })
  await closePreview.last().click()
  const confirmation = page.getByTestId('discard-preview-changes-confirmation')
  await expect(confirmation).toBeVisible()
  await expect(confirmation).toContainText('unsaved edits to this file will be lost')
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(editor).toBeVisible()
  await expect(editor).toHaveValue('# Preview draft\n\nUnsaved research edit.')

  await closePreview.last().click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Discard changes', exact: true }).click()
  await expect(editor).toBeHidden()
})

test('keeps an empty workbench closed and opens project tools from the sidebar', async ({
  app
}) => {
  test.setTimeout(300_000)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  const projectName = 'Research context truth'
  await createProjectViaUi(page, projectName)

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  // No preview tab means no right column and no toggle to open an empty one.
  await expect(page.getByTestId('workspace-preview-toggle')).toHaveCount(0)
  await expect(page.getByTestId('preview-panel-top-bar')).toHaveCount(0)
  await expect(page.getByTestId('files-view')).toHaveCount(0)

  await submitPromptViaUi(page, 'Create preview context menu artifacts.')
  await expect(
    page.getByText('Preview context menu artifacts created.', { exact: true })
  ).toBeVisible({ timeout: 60_000 })

  await openProjectFiles(page)
  await expect(page.getByTestId('files-view')).toBeVisible()
  await expect(page.getByTestId('preview-tab-strip')).toBeVisible()
  await expect(page.getByTestId('workspace-preview-toggle')).toHaveAccessibleName(
    'Collapse preview panel'
  )
  await expect(
    page.getByRole('button', { name: 'Close preview of Files', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Close preview of Files', exact: true }).click()
  await expect(page.getByTestId('files-view')).toBeHidden()
  await expect(page.getByTestId('workspace-preview-toggle')).toHaveCount(0)
  await expect(page.getByTestId('preview-panel-top-bar')).toHaveCount(0)
})

test('contains focus in narrow navigation and restores the opener on close', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  await app.setMainWindowSize(960, 800)
  await app.setMainWindowZoomFactor(1.5)
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(768)

  const trigger = page.getByRole('button', { name: 'Open navigation', exact: true })
  await expect(trigger).toBeVisible()
  await trigger.focus()
  await trigger.press('Enter')

  const dialog = page.getByRole('dialog', { name: 'Workspace navigation', exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const drawer = document.querySelector<HTMLElement>(
          '[role="dialog"][aria-label="Workspace navigation"]'
        )
        return drawer?.contains(document.activeElement) ?? false
      })
    )
    .toBe(true)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const panelGroup = document.querySelector<HTMLElement>(
          'main [data-slot="resizable-panel-group"]'
        )
        return panelGroup?.hasAttribute('inert') === true || panelGroup?.inert === true
      })
    )
    .toBe(true)

  for (let index = 0; index < 30; index += 1) {
    await page.keyboard.press('Tab')
    const focusState = await page.evaluate(() => {
      const active = document.activeElement
      const drawer = document.querySelector<HTMLElement>(
        '[role="dialog"][aria-label="Workspace navigation"]'
      )
      return {
        insideDrawer: drawer?.contains(active) ?? false,
        tag: active?.tagName,
        label: active?.getAttribute('aria-label'),
        text: active?.textContent?.trim().slice(0, 80)
      }
    })
    expect(focusState.insideDrawer, `Tab ${index + 1}: ${JSON.stringify(focusState)}`).toBe(true)
  }

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.press('Enter')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Close navigation', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})
