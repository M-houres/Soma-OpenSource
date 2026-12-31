import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import { test } from './fixtures/electron-app'
import { submitPromptViaUi } from './fixtures/conversation'
import { createProjectViaUi } from './fixtures/project'
import { somaConnectorApprovalPrompt } from './fixtures/soma-connector-approval.mjs'

type PermissionProfile = 'ask' | 'auto' | 'full'
type ToolPermission = 'allow' | 'ask' | 'block'

const connectorId = 'pubmed'
const connectorToolId = 'pubmed/search_articles'
const completedReply = /Connector approval probe complete\. PMID \d{7,9}; total \d+\./u

const goHome = async (page: Page): Promise<void> => {
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'Projects', exact: true }).click()
}

const startResearch = async (page: Page, name: string): Promise<void> => {
  await goHome(page)
  await createProjectViaUi(page, name)
  await expect(page.getByRole('textbox', { name: 'Ask anything', exact: true })).toBeVisible({
    timeout: 30_000
  })
}

const applyConnectorPolicy = async (
  page: Page,
  policy: { autoAllow: boolean; enabled: boolean; toolPermission: ToolPermission }
): Promise<void> => {
  const detail = await page.evaluate(
    async ({ id, enabled, autoAllow, toolId, permission }) => {
      await window.api.settings.setConnectorEnabled({ id, enabled })
      await window.api.settings.setConnectorAutoAllow({ id, autoAllow })
      return window.api.settings.setToolPermission({ toolId, permission })
    },
    {
      id: connectorId,
      enabled: policy.enabled,
      autoAllow: policy.autoAllow,
      toolId: connectorToolId,
      permission: policy.toolPermission
    }
  )
  expect(detail.enabled).toBe(policy.enabled)
  expect(detail.autoAllow).toBe(policy.autoAllow)
  expect(detail.tools.find((tool) => tool.id === connectorToolId)?.permission).toBe(
    policy.toolPermission
  )
}

const sessionForPrompt = async (page: Page, prompt: string) =>
  page.evaluate(async (needle) => {
    const sessions = (await window.api.sessions.loadAll()).sessions
    return sessions.find((session) =>
      session.messages.some(
        (message) => message.role === 'user' && message.content.includes(needle)
      )
    )
  }, prompt)

const waitForCompletedProbe = async (page: Page): Promise<void> => {
  await expect(page.getByText(completedReply).last()).toBeVisible({ timeout: 90_000 })
}

const waitForFailedProbe = async (page: Page, expected: string): Promise<void> => {
  await expect(
    page.getByText(expected, { exact: false }).filter({ visible: true }).last()
  ).toBeVisible({ timeout: 90_000 })
}

for (const profile of ['ask', 'auto', 'full'] as const satisfies readonly PermissionProfile[]) {
  test(`Connector policy is independent from the ${profile} Agent permission profile`, async ({
    app
  }) => {
    test.setTimeout(360_000)
    await app.completeOnboarding()
    let page = await app.configureFakeAgent()
    await page.evaluate(
      ({ permissionProfile }) =>
        window.api.settings.setDefaultPermissionProfile({ profile: permissionProfile }),
      { permissionProfile: profile }
    )
    page = await app.restart()

    await test.step('tool ask without Skip approvals requires one explicit approval', async () => {
      await applyConnectorPolicy(page, {
        enabled: true,
        autoAllow: false,
        toolPermission: 'ask'
      })
      await startResearch(page, `Connector ${profile} ask`)
      await submitPromptViaUi(page, somaConnectorApprovalPrompt)

      const approval = page.getByRole('dialog', { name: 'Allow external request?' })
      await expect(approval).toBeVisible({ timeout: 30_000 })
      await expect(approval).toContainText('PubMed')
      await expect(approval).toContainText('search_articles')
      await approval
        .getByRole('button', { name: 'Allow for this conversation', exact: true })
        .click()

      await waitForCompletedProbe(page)
      await expect(approval).toHaveCount(0)
      const session = await sessionForPrompt(page, somaConnectorApprovalPrompt)
      expect(session?.permissionProfile).toBe(profile)
      expect(session?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
      expect(await app.readFakeAgentPrompts()).toHaveLength(1)
    })

    await test.step('Skip approvals bypasses ask without a prompt', async () => {
      await applyConnectorPolicy(page, {
        enabled: true,
        autoAllow: true,
        toolPermission: 'ask'
      })
      await startResearch(page, `Connector ${profile} skip`)
      await submitPromptViaUi(page, somaConnectorApprovalPrompt)

      await waitForCompletedProbe(page)
      await expect(page.getByRole('dialog', { name: 'Allow external request?' })).toHaveCount(0)
      expect(await app.readFakeAgentPrompts()).toHaveLength(2)
    })

    await test.step('the default allow policy runs without a prompt', async () => {
      await applyConnectorPolicy(page, {
        enabled: true,
        autoAllow: false,
        toolPermission: 'allow'
      })
      await startResearch(page, `Connector ${profile} allow`)
      await submitPromptViaUi(page, somaConnectorApprovalPrompt)

      await waitForCompletedProbe(page)
      await expect(page.getByRole('dialog', { name: 'Allow external request?' })).toHaveCount(0)
      expect(await app.readFakeAgentPrompts()).toHaveLength(3)
    })

    await test.step('Block fails closed without opening an approval prompt', async () => {
      await applyConnectorPolicy(page, {
        enabled: true,
        autoAllow: false,
        toolPermission: 'block'
      })
      await startResearch(page, `Connector ${profile} block`)
      await submitPromptViaUi(page, somaConnectorApprovalPrompt)

      await waitForFailedProbe(page, `tool blocked by policy: ${connectorToolId}`)
      await expect(page.getByRole('dialog', { name: 'Allow external request?' })).toHaveCount(0)
      expect(await app.readFakeAgentPrompts()).toHaveLength(4)
    })

    await test.step('a disabled Connector fails closed before policy prompting', async () => {
      await applyConnectorPolicy(page, {
        enabled: false,
        autoAllow: false,
        toolPermission: 'ask'
      })
      await startResearch(page, `Connector ${profile} disabled`)
      await submitPromptViaUi(page, somaConnectorApprovalPrompt)

      await waitForFailedProbe(page, 'Connector "pubmed" is disabled.')
      await expect(page.getByRole('dialog', { name: 'Allow external request?' })).toHaveCount(0)
      expect(await app.readFakeAgentPrompts()).toHaveLength(5)
    })
  })
}
