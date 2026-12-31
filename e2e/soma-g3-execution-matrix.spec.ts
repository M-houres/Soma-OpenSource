import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import {
  somaG3DocumentMarker,
  somaG3DocumentPrompt,
  somaG3DocumentSkillName,
  somaG3ExpectedFailureMarker,
  somaG3FailurePrompt,
  somaG3NodeDocumentMarker,
  somaG3NodePrompt,
  somaG3NodeSkillName,
  somaG3RecoveryPrompt
} from './fixtures/soma-g3-execution-matrix.mjs'
import { createProjectViaUi } from './fixtures/project'

const nodeSkill = {
  name: somaG3NodeSkillName,
  description: 'G3 验收：通过生产 Node REPL 执行确定性计算。',
  body: [
    '# Node REPL Skill',
    '',
    somaG3NodeDocumentMarker,
    '',
    'Use the production Node REPL tool. Compute 19 multiplied by 23 and return the numeric result.',
    'Do not use Python or a Notebook kernel.'
  ].join('\n')
}

const documentSkill = {
  name: somaG3DocumentSkillName,
  description: 'G3 验收：只提供说明，不执行任何运行时工具。',
  body: [
    '# Document-only Skill',
    '',
    somaG3DocumentMarker,
    '',
    'Answer with the supplied guidance only.',
    'Do not call Notebook, Node REPL, Shell, Connector, or Artifact tools.'
  ].join('\n')
}

const selectSkill = async (page: Page, name: string): Promise<void> => {
  await page.getByTestId('composer-plus-trigger').click()
  await page.getByTestId('menu-add-skill').click()
  const search = page.getByRole('searchbox', { name: 'Search skills to add' })
  await search.fill(name)
  const option = page.getByRole('option').filter({ hasText: name }).first()
  await expect(option).toBeVisible()
  await option.click()
  await expect(search).toBeHidden()
  await expect(page.locator('[data-skill-id]')).toHaveCount(1)
}

const typeIntoComposer = async (page: Page, prompt: string): Promise<void> => {
  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText(prompt)
}

const sessionForPrompt = (page: Page, prompt: string) =>
  page.evaluate(async (needle) => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((session) =>
      session.messages.some(
        (message) => message.role === 'user' && message.content.includes(needle)
      )
    )
  }, prompt)

test('routes a Node Skill to the production REPL and keeps a document-only Skill tool-free', async ({
  app
}) => {
  test.setTimeout(300_000)
  await app.completeOnboarding()
  const page = await app.configureFakeAgent()

  await page.evaluate(
    async ({ nodeSkill, documentSkill }) => {
      const existing = await window.api.settings.listSkills()
      for (const skill of [nodeSkill, documentSkill]) {
        if (!existing.some((entry) => entry.name === skill.name)) {
          await window.api.settings.createSkill(skill)
        }
      }
      const current = await window.api.settings.listSkills()
      for (const name of [nodeSkill.name, documentSkill.name]) {
        const skill = current.find((entry) => entry.name === name)
        if (!skill) throw new Error(`Skill was not created: ${name}`)
        await window.api.settings.setSkillEnabled({ id: skill.id, enabled: true })
      }
    },
    { nodeSkill, documentSkill }
  )
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByText('Loading settings...').waitFor({ state: 'hidden', timeout: 60_000 })

  await createProjectViaUi(page, 'G3 Node REPL Skill')
  await selectSkill(page, nodeSkill.name)
  await typeIntoComposer(page, somaG3NodePrompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(
    page.getByText('Soma G3 Node REPL skill complete: 437.', { exact: true })
  ).toBeVisible({ timeout: 90_000 })

  const nodeSession = await sessionForPrompt(page, somaG3NodePrompt)
  expect(nodeSession).toBeDefined()
  const nodeActivities = nodeSession?.activities ?? []
  expect(nodeActivities.filter((activity) => activity.title === 'repl_execute')).toHaveLength(1)
  expect(nodeActivities.find((activity) => activity.title === 'repl_execute')?.status).toBe(
    'completed'
  )
  expect(nodeActivities.some((activity) => activity.title === 'notebook_execute')).toBe(false)

  const nodeProviderPrompt = (await app.readFakeAgentPrompts()).find((entry) =>
    entry.prompt.includes(somaG3NodePrompt)
  )
  expect(nodeProviderPrompt?.prompt).toContain(
    `Use the following skill(s) for this task: ${somaG3NodeSkillName}.`
  )
  expect(nodeProviderPrompt?.prompt).not.toContain(somaG3NodeDocumentMarker)

  await selectSkill(page, nodeSkill.name)
  await typeIntoComposer(page, somaG3FailurePrompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(
    page.getByText(
      `Soma G3 expected Node failure surfaced: ${somaG3ExpectedFailureMarker}.`,
      { exact: true }
    )
  ).toBeVisible({ timeout: 90_000 })

  const failedSession = await sessionForPrompt(page, somaG3FailurePrompt)
  expect(failedSession).toBeDefined()
  const failedActivities = (failedSession?.activities ?? []).filter(
    (activity) => {
      const rawInput = activity.rawInput
      return (
        activity.title === 'repl_execute' &&
        typeof rawInput === 'object' &&
        rawInput !== null &&
        'code' in rawInput &&
        typeof rawInput.code === 'string' &&
        rawInput.code.includes(somaG3ExpectedFailureMarker)
      )
    }
  )
  expect(failedActivities).toHaveLength(1)
  expect(failedActivities[0]?.status).toBe('failed')

  await selectSkill(page, nodeSkill.name)
  await typeIntoComposer(page, somaG3RecoveryPrompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(
    page.getByText('Soma G3 Node REPL recovery complete: 437.', { exact: true })
  ).toBeVisible({ timeout: 90_000 })

  const recoveredSession = await sessionForPrompt(page, somaG3RecoveryPrompt)
  expect(recoveredSession).toBeDefined()
  const recoveredActivities = recoveredSession?.activities ?? []
  const replActivities = recoveredActivities.filter(
    (activity) => activity.title === 'repl_execute'
  )
  expect(replActivities.map((activity) => activity.status)).toEqual([
    'completed',
    'failed',
    'completed'
  ])
  expect(recoveredActivities.some((activity) => activity.title === 'notebook_execute')).toBe(false)

  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await navigation.getByRole('button', { name: 'Projects', exact: true }).click()
  await createProjectViaUi(page, 'G3 document-only Skill')
  await selectSkill(page, documentSkill.name)
  await typeIntoComposer(page, somaG3DocumentPrompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(
    page.getByText(
      'Soma G3 document-only skill complete: guidance returned without tool execution.',
      { exact: true }
    )
  ).toBeVisible({ timeout: 90_000 })

  const documentSession = await sessionForPrompt(page, somaG3DocumentPrompt)
  expect(documentSession).toBeDefined()
  expect(documentSession?.activities ?? []).toHaveLength(0)

  const documentProviderPrompt = (await app.readFakeAgentPrompts()).find((entry) =>
    entry.prompt.includes(somaG3DocumentPrompt)
  )
  expect(documentProviderPrompt?.prompt).toContain(
    `Use the following skill(s) for this task: ${somaG3DocumentSkillName}.`
  )
  expect(documentProviderPrompt?.prompt).not.toContain(somaG3DocumentMarker)
  expect(documentProviderPrompt?.prompt).not.toContain(somaG3NodeDocumentMarker)
})
