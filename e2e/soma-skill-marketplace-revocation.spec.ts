import { expect } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import {
  createSkillMarketplaceTestSigner,
  startRevocableSkillMarketplaceFixture
} from './fixtures/skill-marketplace'

const SKILL_ID = 'revocation-boundary-fixture'
const DRAFT = 'Summarize the signed revocation boundary without sending this draft automatically.'
const INFLIGHT_PROMPT = 'Run revocation inflight boundary acceptance.'
const signer = createSkillMarketplaceTestSigner()

test.use({ marketplaceSource: signer.source })

const openResearchSkills = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: /Research skills/ }).click()
  await expect(page.getByRole('heading', { name: 'Research skills', exact: true })).toBeVisible()
}

const confirmMarketplaceInstall = async (page: Page, skillId: string): Promise<void> => {
  await page.getByTestId(`add-marketplace-skill-${skillId}`).click()
  const confirmation = page.getByRole('dialog', { name: 'Install', exact: true })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Install', exact: true }).click()
}

const addInstalledSkill = async (page: Page): Promise<void> => {
  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-add-skill').click()
  const popup = page.getByRole('listbox', { name: 'Skill suggestions' })
  await page.getByLabel('Search skills to add').fill(SKILL_ID)
  await popup.getByRole('option').first().click()
  await expect(
    page.locator(`[data-mention-type="skill"][data-skill-id="imported-${SKILL_ID}"]`)
  ).toBeVisible()
}

test('enforces signed Marketplace revocation at the task boundary, persists it across restart, and permits a verified rollback', async ({
  app
}, testInfo) => {
  test.setTimeout(480_000)
  const marketplace = await startRevocableSkillMarketplaceFixture(signer, SKILL_ID)
  try {
    let page = await app.completeOnboarding()
    await app.routeMarketplaceRequests(marketplace.origin)
    page = await app.configureFakeAgent()

    const catalog = await page.evaluate(async () =>
      window.api.settings.listSkillMarketplace({ forceRefresh: true })
    )
    if (!catalog.ok) throw new Error(`Marketplace catalog failed: ${catalog.error}`)
    expect(catalog).toMatchObject({ ok: true })
    expect(catalog.value.entries.some((entry) => entry.id === SKILL_ID)).toBe(true)

    await openResearchSkills(page)
    await page.getByLabel('Search research Skills').fill(SKILL_ID)
    await expect(page.getByTestId(`resource-marketplace-skill-${SKILL_ID}`)).toBeVisible({
      timeout: 60_000
    })
    await confirmMarketplaceInstall(page, SKILL_ID)
    await expect(page.getByTestId(`resource-skill-imported-${SKILL_ID}`)).toBeVisible({
      timeout: 120_000
    })

    await marketplace.setVersion('1.1.0')
    const update = await page.evaluate(async (id) => {
      const catalog = await window.api.settings.listSkillMarketplace({ forceRefresh: true })
      if (!catalog.ok) return { catalog }
      const result = await window.api.settings.installSkillMarketplace({
        snapshotId: catalog.value.snapshotId,
        id,
        expectedVersion: '1.0.0'
      })
      return { version: catalog.value.entries.find((entry) => entry.id === id)?.version, result }
    }, SKILL_ID)
    expect(update).toMatchObject({
      version: '1.1.0',
      result: { ok: true, value: { status: 'updated', version: '1.1.0' } }
    })

    await marketplace.setVersion('1.1.0', '1.1.0')
    page = await app.restart()
    const restartedCatalog = await page.evaluate(async () =>
      window.api.settings.listSkillMarketplace({ forceRefresh: true })
    )
    if (!restartedCatalog.ok)
      throw new Error(`Marketplace catalog failed: ${restartedCatalog.error}`)
    expect(restartedCatalog).toMatchObject({ ok: true })
    expect(
      restartedCatalog.value.entries.some((entry) => entry.id === SKILL_ID),
      'the signed revocation must remove the withdrawn release from the remote catalog'
    ).toBe(false)
    const storageRoot = app.getStorageRoot()
    const localSkill = await page.evaluate(async (id) => {
      const skills = await window.api.settings.listSkills()
      return skills.find((skill) => skill.id === `imported-${id}`)
    }, SKILL_ID)
    expect(localSkill, 'the installed Skill must remain listed after restart').toBeDefined()
    if (!localSkill) throw new Error('Installed Skill disappeared after restart')
    const receipt = JSON.parse(
      await readFile(
        join(
          storageRoot,
          'skills',
          localSkill.source,
          localSkill.directoryName ?? SKILL_ID,
          '.source.json'
        ),
        'utf8'
      )
    ) as { marketplace?: { version?: string } }
    expect(receipt.marketplace?.version, 'the installed receipt must survive restart').toBe('1.1.0')
    await openResearchSkills(page)
    await page.getByLabel('Search research Skills').fill(SKILL_ID)
    await expect(page.getByTestId(`resource-skill-imported-${SKILL_ID}`)).toBeVisible({
      timeout: 60_000
    })

    await page.getByRole('button', { name: 'New research', exact: true }).click()
    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await editor.fill(DRAFT)
    await addInstalledSkill(page)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText('has been withdrawn by Soma', { exact: false })).toBeVisible({
      timeout: 60_000
    })
    await expect(editor).toContainText(DRAFT)
    expect(await app.readFakeAgentPrompts()).toHaveLength(0)

    const revokedInstall = await page.evaluate(async (id) => {
      const catalog = await window.api.settings.listSkillMarketplace({ forceRefresh: true })
      if (!catalog.ok) return { snapshotId: '', result: catalog }
      const result = await window.api.settings.installSkillMarketplace({
        snapshotId: catalog.value.snapshotId,
        id,
        expectedVersion: null
      })
      return { snapshotId: catalog.value.snapshotId, result }
    }, SKILL_ID)
    expect(revokedInstall).toMatchObject({ result: { ok: false, error: 'revoked' } })

    const rollback = await page.evaluate(
      async ({ id, snapshotId }) => {
        return window.api.settings.installSkillMarketplace({
          snapshotId,
          id,
          expectedVersion: '1.1.0',
          rollbackVersion: '1.0.0'
        })
      },
      { id: SKILL_ID, snapshotId: revokedInstall.snapshotId }
    )
    expect(rollback).toMatchObject({ ok: true, value: { version: '1.0.0' } })

    // Optional marketplace Skills are not pinned into a Project's core resource baseline. A
    // verified rollback to the prior installed release must therefore make the next turn usable
    // without forcing an unrelated Project resource-lock refresh.
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText('Deterministic reply', { exact: false })).toBeVisible({
      timeout: 180_000
    })
    await expect.poll(() => app.readFakeAgentPrompts().then((prompts) => prompts.length)).toBe(1)

    await page.screenshot({
      path: testInfo.outputPath('soma-marketplace-revocation-rollback.png'),
      fullPage: true
    })
  } finally {
    await marketplace.close()
  }
})

test('keeps an admitted release running when withdrawal is published mid-turn and applies it to the next task boundary', async ({
  app
}, testInfo) => {
  test.setTimeout(480_000)
  const marketplace = await startRevocableSkillMarketplaceFixture(signer, SKILL_ID)
  try {
    await app.completeOnboarding()
    await app.routeMarketplaceRequests(marketplace.origin)
    const page = await app.configureFakeAgent()

    const catalog = await page.evaluate(async () =>
      window.api.settings.listSkillMarketplace({ forceRefresh: true })
    )
    if (!catalog.ok) throw new Error(`Marketplace catalog failed: ${catalog.error}`)
    expect(catalog).toMatchObject({ ok: true })

    await openResearchSkills(page)
    await page.getByLabel('Search research Skills').fill(SKILL_ID)
    await expect(page.getByTestId(`resource-marketplace-skill-${SKILL_ID}`)).toBeVisible({
      timeout: 60_000
    })
    await confirmMarketplaceInstall(page, SKILL_ID)
    await expect(page.getByTestId(`resource-skill-imported-${SKILL_ID}`)).toBeVisible({
      timeout: 120_000
    })

    await page.getByRole('button', { name: 'New research', exact: true }).click()
    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await editor.fill(INFLIGHT_PROMPT)
    await addInstalledSkill(page)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()

    const storageRoot = app.getStorageRoot()
    const admissionsPath = join(storageRoot, '.e2e-revocation-inflight-admissions.jsonl')
    const readAdmissions = async (): Promise<{ prompt: string }[]> => {
      const content = await readFile(admissionsPath, 'utf8').catch(() => '')
      return content
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { prompt: string })
    }
    await expect.poll(async () => (await readAdmissions()).length, { timeout: 180_000 }).toBe(1)
    const admittedPrompt = (await readAdmissions())[0]
    expect(admittedPrompt?.prompt).toContain(INFLIGHT_PROMPT)

    await marketplace.setVersion('1.1.0', '1.0.0')
    await writeFile(join(storageRoot, '.e2e-revocation-inflight-release'), 'release', 'utf8')
    await expect(
      page.getByText('Revocation inflight task completed', { exact: false })
    ).toBeVisible({
      timeout: 120_000
    })

    expect(await readAdmissions()).toHaveLength(1)
    const localSkill = await page.evaluate(async (id) => {
      const skills = await window.api.settings.listSkills()
      return skills.find((skill) => skill.id === `imported-${id}`)
    }, SKILL_ID)
    expect(localSkill).toBeDefined()
    if (!localSkill) throw new Error('Installed Skill disappeared during the running task')
    const receipt = JSON.parse(
      await readFile(
        join(
          storageRoot,
          'skills',
          localSkill.source,
          localSkill.directoryName ?? SKILL_ID,
          '.source.json'
        ),
        'utf8'
      )
    ) as { marketplace?: { version?: string } }
    expect(receipt.marketplace?.version).toBe('1.0.0')

    await editor.fill(`${INFLIGHT_PROMPT} next boundary`)
    await addInstalledSkill(page)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText('has been withdrawn by Soma', { exact: false })).toBeVisible({
      timeout: 60_000
    })
    await expect(editor).toContainText(`${INFLIGHT_PROMPT} next boundary`)
    expect(await readAdmissions()).toHaveLength(1)

    await page.screenshot({
      path: testInfo.outputPath('soma-marketplace-revocation-inflight.png'),
      fullPage: true
    })
  } finally {
    await marketplace.close()
  }
})
