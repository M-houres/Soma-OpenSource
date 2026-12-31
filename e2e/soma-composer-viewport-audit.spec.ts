import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

import { expect, type Locator } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { setTheme } from './fixtures/settings-preferences'

test.use({ windowMode: 'normal' })

type ViewportCase = Readonly<{
  height: number
  label: string
  theme: 'Dark' | 'Light'
  width: number
}>

const CASES: readonly ViewportCase[] = [
  { label: '1366x768-light', width: 1366, height: 768, theme: 'Light' },
  { label: '1366x768-dark', width: 1366, height: 768, theme: 'Dark' },
  { label: '1440x900-light', width: 1440, height: 900, theme: 'Light' },
  { label: '1920x1080-light', width: 1920, height: 1080, theme: 'Light' },
  { label: '1920x1080-dark', width: 1920, height: 1080, theme: 'Dark' }
]

const expectHitTarget = async (locator: Locator, label: string): Promise<void> => {
  await expect(locator, label).toBeVisible()
  await expect
    .poll(
      async () =>
        locator.evaluate((element) => {
          const rect = element.getBoundingClientRect()
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2
          )
          return Boolean(hit && (hit === element || element.contains(hit)))
        }),
      { message: `${label} must be reachable with the pointer` }
    )
    .toBe(true)
}

test('keeps the multiline composer and bottom controls reachable at release viewports', async ({
  app
}, testInfo) => {
  test.setTimeout(240_000)
  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  await createProjectViaUi(page, 'Composer viewport audit')

  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  const composer = page.getByTestId('ordinary-composer-form')
  const controls = page.getByTestId('composer-controls-trigger')
  const send = page.getByRole('button', { name: 'Send message', exact: true })
  const evidenceDir = resolve('.artifacts/soma-1.3-user-audit')
  await mkdir(evidenceDir, { recursive: true })

  for (const entry of CASES) {
    await app.setMainWindowZoomFactor(1)
    await app.setMainWindowSize(entry.width, entry.height)
    await setTheme(page, entry.theme)
    await expect
      .poll(() => page.evaluate(() => window.innerWidth), { message: entry.label })
      .toBeLessThanOrEqual(entry.width + 2)

    await editor.fill(
      [
        'Assemble the short-read dataset with the published pipeline.',
        'Check contamination and report assembly quality metrics.',
        'Compare the result against the reference assembly.',
        'Document every threshold and the reason it was chosen.',
        'List assumptions that still need my confirmation.'
      ].join('\n')
    )
    await expect(editor).toContainText('List assumptions that still need my confirmation.')
    await expect.poll(async () => (await editor.boundingBox())?.height ?? 0).toBeGreaterThan(100)

    const geometry = await composer.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return {
        top: rect.top,
        bottom: rect.bottom,
        viewportHeight: window.innerHeight,
        horizontalOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth
      }
    })
    expect(geometry.top).toBeGreaterThanOrEqual(0)
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight + 1)
    expect(geometry.horizontalOverflow).toBe(0)

    await expectHitTarget(controls, `${entry.label} composer controls`)
    await expectHitTarget(send, `${entry.label} send button`)
    await page.screenshot({
      path: resolve(evidenceDir, `composer-${entry.label}.png`),
      animations: 'disabled'
    })
    testInfo.annotations.push({
      type: 'viewport',
      description: `${entry.label}: composer ${Math.round(geometry.top)}-${Math.round(geometry.bottom)} of ${geometry.viewportHeight}`
    })
  }
})
