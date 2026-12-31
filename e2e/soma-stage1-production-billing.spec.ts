import { readFile } from 'node:fs/promises'

import { expect, type Page } from '@playwright/test'

import type {
  SomaCommerceLedgerEntry,
  SomaCommerceUsage
} from '../src/shared/soma-commerce'
import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

const PRODUCTION_OPS_URL = 'https://soma.restin.top'
const DEFAULT_SESSION_FILE = '.scratch/stage1-production-billing-session.json'

type ProductionSession = Readonly<{
  token: string
  expiresAt: string
  accountId: string
}>

const sessionFile = process.env.SOMA_E2E_STAGE1_SESSION_FILE ?? DEFAULT_SESSION_FILE

const readProductionSession = async (): Promise<ProductionSession | undefined> => {
  try {
    const value = JSON.parse(await readFile(sessionFile, 'utf8')) as Partial<ProductionSession>
    for (const field of ['token', 'expiresAt', 'accountId'] as const) {
      if (typeof value[field] !== 'string' || value[field].length === 0) {
        throw new Error(`The Stage 1 production session field "${field}" is malformed.`)
      }
    }
    return value as ProductionSession
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

const ensureManagedClaude = async (page: Page): Promise<void> => {
  const result = await page.evaluate(async () => {
    await window.api.settings.detectClaude()
    const existing = await window.api.settings.getPreflight()
    if (existing.claudeReady) return { ok: true, error: undefined }

    let lastError = 'The managed Claude Code installation did not finish.'
    for (let attempt = 0; attempt < 45; attempt += 1) {
      try {
        const installed = await window.api.settings.installClaude({
          source: 'managed',
          managedRegistry: 'npmmirror'
        })
        if (installed.ok) return { ok: true, error: undefined }
        lastError = installed.error ?? lastError
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error)
      }
      if (!/in progress|retry|wait/i.test(lastError)) break
      await new Promise((resolve) => setTimeout(resolve, 2_000))
    }
    return { ok: false, error: lastError }
  })
  expect(result.ok, result.error).toBe(true)

  await expect
    .poll(
      async () => page.evaluate(async () => (await window.api.settings.getPreflight()).claudeReady),
      { timeout: 120_000, intervals: [1_000, 2_000, 5_000] }
    )
    .toBe(true)
}

type WalletSnapshot = {
  accountId: string
  balance: number
  availableBalance: number
  reservedPoints: number
  usage: SomaCommerceUsage[]
  ledger: SomaCommerceLedgerEntry[]
}

const walletSnapshot = async (page: Page): Promise<WalletSnapshot> =>
  page.evaluate(async () => {
    const [wallet, summary] = await Promise.all([
      window.api.somaCommerce.getWallet(),
      window.api.somaCommerce.getBalanceSummary()
    ])
    return {
      accountId: wallet.account.id,
      balance: summary.balance,
      availableBalance: summary.availableBalance,
      reservedPoints: summary.reservedPoints,
      usage: wallet.usage,
      ledger: wallet.ledger
    }
  })

const configureManagedProvider = async (page: Page): Promise<void> => {
  const preflight = await page.evaluate(async () => {
    const snapshot = await window.api.settings.upsertProvider({
      type: 'soma-managed',
      model: 'deepseek-flash'
    })
    const provider = snapshot.providers.find((item) => item.type === 'soma-managed')
    if (!provider) throw new Error('The Soma managed provider was not persisted.')

    await window.api.settings.setAgentFramework({ id: 'claude-code' })
    const validation = await window.api.settings.validateProvider({
      providerId: provider.id,
      model: 'deepseek-flash'
    })
    if (!validation.ok) {
      throw new Error(
        `Managed provider validation failed (${validation.category}): ${
          validation.message ?? 'no message'
        }`
      )
    }
    await window.api.settings.setActiveProvider({ id: provider.id, model: 'deepseek-flash' })
    await window.api.settings.setDefaultPermissionProfile({ profile: 'auto' })
    return window.api.settings.getPreflight()
  })
  expect(preflight).toMatchObject({
    claudeReady: true,
    agentFrameworkId: 'claude-code',
    activeProviderReady: true
  })
}

const submitPrompt = async (page: Page, prompt: string): Promise<void> => {
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(editor).toBeVisible()
  await editor.fill(prompt)
  // The composer stays disabled while the managed runtime finishes preparing. Waiting for the
  // real enabled state avoids racing the first production turn against environment startup.
  const send = page.getByRole('button', { name: 'Send message', exact: true })
  await expect(send).toBeEnabled({ timeout: 180_000 })
  await send.click()
}

test('completes a real managed-model turn against production and reconciles usage, ledger and balance', async ({
  app
}, testInfo) => {
  const session = await readProductionSession()
  test.skip(!session, 'Requires a seeded Stage 1 production account session.')
  if (!session) throw new Error('The Stage 1 production session is missing.')
  if ((process.env.SOMA_OPS_URL ?? '').replace(/\/$/u, '') !== PRODUCTION_OPS_URL) {
    throw new Error('SOMA_OPS_URL must point to the production Soma operations service.')
  }
  test.setTimeout(900_000)

  let page = await app.completeOnboarding()
  await app.writeSomaCommerceSession(session)
  page = await app.restart()
  await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
    timeout: 60_000
  })

  const status = await page.evaluate(() => window.api.somaCommerce.getStatus())
  expect(status).toMatchObject({
    configured: true,
    reachable: true,
    authenticated: true,
    account: { id: session.accountId }
  })

  await ensureManagedClaude(page)
  await configureManagedProvider(page)

  const before = await walletSnapshot(page)
  expect(before.accountId).toBe(session.accountId)
  expect(before.reservedPoints).toBe(0)
  const beforeUsageIds = new Set(before.usage.map((item) => item.id))
  const beforeLedgerIds = new Set(before.ledger.map((item) => item.id))

  const prompt = 'Reply with exactly SOMA_STAGE1_DESKTOP_OK and nothing else.'
  await submitPrompt(page, prompt)
  await expect(page.getByText('SOMA_STAGE1_DESKTOP_OK', { exact: true })).toBeVisible({
    timeout: 600_000
  })

  // Wallet history is deliberately bounded, so a new charge replaces the oldest row instead of
  // growing the list. Detect the new ledger-backed usage id rather than a length delta.
  await expect
    .poll(
      async () =>
        (await walletSnapshot(page)).usage.some((usage) => !beforeUsageIds.has(usage.id)),
      {
        timeout: 120_000,
        intervals: [500, 1_000, 2_000, 5_000]
      }
    )
    .toBe(true)

  const after = await walletSnapshot(page)
  expect(after.accountId).toBe(session.accountId)
  expect(after.reservedPoints).toBe(0)
  const addedUsage = after.usage.filter((item) => !beforeUsageIds.has(item.id))
  const addedLedger = after.ledger.filter((item) => !beforeLedgerIds.has(item.id))

  expect(addedUsage.length).toBeGreaterThan(0)
  for (const usage of addedUsage) {
    expect(usage.modelKey).toBe('deepseek-flash')
    expect(usage.callId).toBeTruthy()
    expect(usage.chargedPoints).toBeGreaterThan(0)
    expect(
      addedLedger.find(
        (entry) => entry.referenceType === 'usage' && entry.referenceId === usage.id
      )
    ).toMatchObject({ entryType: 'usage_charge', amount: -usage.chargedPoints })
  }
  const charged = addedUsage.reduce((total, usage) => total + usage.chargedPoints, 0)
  expect(before.balance - after.balance).toBe(charged)
  expect(after.availableBalance).toBe(after.balance)

  // The ledger is the source of truth, but the user must also see the settled balance without
  // reopening the app. Focusing the window exercises the same refresh path as returning to Soma.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const accountButton = page.locator('[data-soma-account-button="true"]')
  await expect
    .poll(
      async () => {
        const label = (await accountButton.getAttribute('aria-label')) ?? ''
        const match = label.match(/Points:\s*([\d,]+)/u)
        return match ? Number(match[1].replaceAll(',', '')) : undefined
      },
      { timeout: 30_000, intervals: [500, 1_000, 2_000, 5_000] }
    )
    .toBe(after.balance)

  await page.screenshot({
    path: testInfo.outputPath('stage1-production-managed-model.png'),
    fullPage: true
  })
  await testInfo.attach('stage1-production-managed-model', {
    path: testInfo.outputPath('stage1-production-managed-model.png'),
    contentType: 'image/png'
  })
})
