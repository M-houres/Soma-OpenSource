import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'

const PROJECT_NAME = 'Permission keyboard project'
const PROMPT = 'Request fixture skill permission.'
const SKILL_BODY = [
  '# Fixture Skill',
  '',
  'Review fixture evidence carefully.',
  '',
  '## Steps',
  '',
  ...Array.from({ length: 18 }, (_, index) => `${index + 1}. Check fixture detail ${index + 1}.`)
].join('\n')

test.use({ windowMode: 'normal' })

test('focuses the blocking permission decision and restores the composer after keyboard denial and approval', async ({
  app
}) => {
  test.setTimeout(240_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()
  await page.evaluate(async (body) => {
    await window.api.settings.createSkill({
      name: 'fixture-skill',
      description: 'Fixture skill for permission keyboard behavior.',
      body
    })
  }, SKILL_BODY)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByText('Loading settings...').waitFor({ state: 'hidden', timeout: 60_000 })
  await createProjectViaUi(page, PROJECT_NAME)

  const composer = page.getByRole('textbox', { name: 'Ask anything' })
  await expect(composer).toBeVisible()
  await composer.fill(PROMPT)
  await page.getByRole('button', { name: 'Send message' }).click()

  const card = page.getByTestId('permission-card')
  await expect(card).toBeVisible({ timeout: 60_000 })
  const allow = page.getByTestId('allow-primary')
  const deny = page.getByTestId('deny-button')
  await expect(allow).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(deny).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(allow).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(card).toBeVisible({ timeout: 60_000 })
  await expect(allow).toBeFocused()

  await deny.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Fixture skill permission denied.', { exact: true })).toBeVisible()
  await expect(card).toBeHidden()
  await expect(composer).toBeFocused()

  await composer.fill(PROMPT)
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(card).toBeVisible()
  await expect(allow).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Fixture skill permission allowed.', { exact: true })).toBeVisible()
  await expect(card).toBeHidden()
  await expect(composer).toBeFocused()
})
