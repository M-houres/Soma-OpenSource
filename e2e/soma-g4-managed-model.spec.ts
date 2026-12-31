import { readFile } from 'node:fs/promises'

import { expect, type Page } from '@playwright/test'

import type { Preflight } from '../src/shared/settings'
import type { SomaCommerceLedgerEntry, SomaCommerceUsage } from '../src/shared/soma-commerce'
import { test } from './fixtures/electron-app'
import {
  startSomaOpsG4FailureProxy,
  type SomaOpsG4FailureProxy
} from './fixtures/soma-ops-g4-failure-proxy'
import {
  startSomaOpsG4FailureOps,
  type SomaOpsG4FailureOps
} from './fixtures/soma-ops-g4-failure-ops'

test.use({ windowMode: 'normal' })

const sessionFile = process.env.SOMA_E2E_G4_SESSION_FILE ?? '.scratch/g4-e2e-session.json'

type SeededSession = {
  token: string
  expiresAt: string
  accountId: string
}

type SeededSessions = {
  success: SeededSession
  failure: SeededSession
  insufficient: SeededSession
}

const readSeededSessions = async (): Promise<SeededSessions | undefined> => {
  try {
    const value = JSON.parse(await readFile(sessionFile, 'utf8')) as Record<string, unknown>
    for (const name of ['success', 'failure', 'insufficient'] as const) {
      const session = value[name] as Partial<SeededSession> | undefined
      if (
        !session ||
        typeof session.token !== 'string' ||
        typeof session.expiresAt !== 'string' ||
        typeof session.accountId !== 'string'
      ) {
        throw new Error(`The seeded Soma E2E session "${name}" is malformed.`)
      }
    }
    return value as SeededSessions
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
      {
        timeout: 120_000,
        intervals: [1_000, 2_000, 5_000]
      }
    )
    .toBe(true)
}

type ConfiguredManagedProvider = Preflight & { validationUsageDelta: number }

type WalletSnapshot = {
  accountId: string
  balance: number
  availableBalance: number
  reservedPoints: number
  usage: SomaCommerceUsage[]
  ledger: SomaCommerceLedgerEntry[]
}

const configureManagedProvider = async (page: Page): Promise<ConfiguredManagedProvider> =>
  page.evaluate(async () => {
    const usageBeforeValidation = (await window.api.somaCommerce.getWallet()).usage.length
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
    const usageAfterValidation = (await window.api.somaCommerce.getWallet()).usage.length
    return {
      ...(await window.api.settings.getPreflight()),
      validationUsageDelta: usageAfterValidation - usageBeforeValidation
    }
  })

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

const submitPrompt = async (page: Page, prompt: string): Promise<void> => {
  const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
  await expect(navigation).toBeVisible({ timeout: 60_000 })
  await navigation.getByRole('button', { name: 'New research', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
  await expect(editor).toBeVisible()
  await editor.fill(prompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
}

test('authenticates the isolated Electron profile against the local Soma operations service', async ({
  app
}) => {
  const sessions = await readSeededSessions()
  test.skip(!sessions, 'Requires the seeded local Soma operations sessions.')
  if (!sessions) throw new Error('The seeded Soma E2E sessions are missing.')
  test.setTimeout(180_000)

  const page = await app.completeOnboarding()
  await app.writeSomaCommerceSession(sessions.success)

  const status = await page.evaluate(() => window.api.somaCommerce.getStatus())
  expect(status).toMatchObject({
    configured: true,
    reachable: true,
    authenticated: true
  })

  const models = await page.evaluate(() => window.api.somaCommerce.listManagedModels())
  expect(models.some((model) => model.modelKey === 'deepseek-flash')).toBe(true)
})

test('settles a real managed-model turn and proves failure, insufficient balance, and restart idempotency', async ({
  app
}, testInfo) => {
  const sessions = await readSeededSessions()
  test.skip(!sessions, 'Requires the seeded local Soma operations sessions.')
  if (!sessions) throw new Error('The seeded Soma E2E sessions are missing.')
  const directOpsUrl = process.env.SOMA_OPS_URL
  if (!directOpsUrl)
    throw new Error('SOMA_OPS_URL must point to the isolated local operations service.')
  test.setTimeout(1_800_000)

  let proxy: SomaOpsG4FailureProxy | undefined
  let failureOps: SomaOpsG4FailureOps | undefined
  try {
    let page = await app.completeOnboarding()
    await app.writeSomaCommerceSession(sessions.success)
    await ensureManagedClaude(page)

    page = await app.restart()
    await app.writeSomaCommerceSession(sessions.success)
    const configured = await configureManagedProvider(page)
    expect(configured).toMatchObject({
      claudeReady: true,
      agentFrameworkId: 'claude-code',
      agentReady: true,
      activeProviderReady: true,
      validationUsageDelta: 0
    })

    const before = await walletSnapshot(page)
    expect(before.accountId).toBe(sessions.success.accountId)
    await submitPrompt(page, 'Reply with exactly SOMA_G4_ELECTRON_OK and nothing else.')
    await expect(page.getByText('SOMA_G4_ELECTRON_OK', { exact: true })).toBeVisible({
      timeout: 600_000
    })

    const persisted = await page.evaluate(async () => {
      const sessions = (await window.api.sessions.loadAll()).sessions
      return sessions.find((candidate) =>
        candidate.messages.some((message) =>
          message.content.includes('Reply with exactly SOMA_G4_ELECTRON_OK')
        )
      )
    })
    expect(persisted).toBeTruthy()
    expect(persisted?.agentFrameworkId).toBe('claude-code')
    expect(persisted?.agentModel?.endsWith('deepseek-flash')).toBe(true)
    expect(persisted?.messages.filter((message) => message.role === 'user')).toHaveLength(1)
    const agentMessages = persisted?.messages.filter((message) => message.role === 'agent') ?? []
    expect(agentMessages).toHaveLength(1)
    expect(agentMessages[0]?.content.trim()).toBe('SOMA_G4_ELECTRON_OK')
    const promptMessage = persisted?.messages.find((message) => message.role === 'user')
    const mainModelCalls = agentMessages[0]?.modelCallUsage ?? promptMessage?.modelCallUsage ?? []
    const mainModelCallIds = new Set(
      mainModelCalls.flatMap((call) => (call.sourceInvocationId ? [call.sourceInvocationId] : []))
    )
    expect(mainModelCalls.length).toBeGreaterThan(0)
    expect(mainModelCallIds.size).toBe(mainModelCalls.length)

    await expect
      .poll(
        async () =>
          page.evaluate(async (sessionId) => {
            const sessions = (await window.api.sessions.loadAll()).sessions
            return sessions.find((candidate) => candidate.id === sessionId)
              ?.sessionDetailsGeneration?.status
          }, persisted!.id),
        { timeout: 120_000, intervals: [500, 1_000, 2_000, 5_000] }
      )
      .toBe('succeeded')

    await expect
      .poll(
        async () => {
          const wallet = await walletSnapshot(page)
          return wallet.reservedPoints === 0 && wallet.usage.length >= before.usage.length + 2
        },
        { timeout: 120_000, intervals: [500, 1_000, 2_000, 5_000] }
      )
      .toBe(true)

    const after = await walletSnapshot(page)
    const beforeUsageIds = new Set(before.usage.map((item) => item.id))
    const beforeLedgerIds = new Set(before.ledger.map((item) => item.id))
    const addedUsage = after.usage.filter((item) => !beforeUsageIds.has(item.id))
    const addedLedger = after.ledger.filter((item) => !beforeLedgerIds.has(item.id))

    expect(addedUsage.length).toBeGreaterThanOrEqual(2)
    expect(after.reservedPoints).toBe(0)
    expect(addedLedger).toHaveLength(addedUsage.length)
    for (const usage of addedUsage) {
      expect(usage).toMatchObject({
        modelKey: 'deepseek-flash',
        projectId: persisted!.projectId,
        sessionId: persisted!.id,
        caseId: null
      })
      expect(usage.chargedPoints).toBeGreaterThan(0)
      const ledger = addedLedger.find(
        (entry) => entry.referenceType === 'usage' && entry.referenceId === usage.id
      )
      expect(ledger).toMatchObject({
        entryType: 'usage_charge',
        amount: -usage.chargedPoints
      })
    }
    const totalCharged = addedUsage.reduce((total, usage) => total + usage.chargedPoints, 0)
    expect(totalCharged).toBeGreaterThan(0)
    expect(before.balance - after.balance).toBe(totalCharged)

    const latestLedgerEntry = [...addedLedger]
      .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
      .at(-1)
    expect(latestLedgerEntry?.balanceAfter).toBe(after.balance)
    const mainTurnUsage = addedUsage.filter(
      (usage) =>
        usage.callId !== undefined && usage.callId !== null && mainModelCallIds.has(usage.callId)
    )
    expect(mainTurnUsage).toHaveLength(mainModelCallIds.size)
    const mainTurnUsageIds = new Set(mainTurnUsage.map((usage) => usage.id))
    const mainTurnLedger = addedLedger.filter(
      (entry) =>
        entry.referenceType === 'usage' &&
        entry.referenceId !== undefined &&
        entry.referenceId !== null &&
        mainTurnUsageIds.has(entry.referenceId)
    )
    expect(mainTurnLedger).toHaveLength(mainTurnUsage.length)
    const mainTurnCharged = mainTurnUsage.reduce((total, usage) => total + usage.chargedPoints, 0)
    const mainTurnLatestLedger = [...mainTurnLedger]
      .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
      .at(-1)
    const points = page.locator('[data-slot="managed-turn-points"]').first()
    await expect(points).toBeVisible({ timeout: 120_000 })
    await expect
      .poll(() => points.getAttribute('data-charged-points'), {
        timeout: 120_000,
        intervals: [500, 1_000, 2_000, 5_000]
      })
      .toBe(String(mainTurnCharged))
    await expect
      .poll(() => points.getAttribute('data-balance-after'), {
        timeout: 120_000,
        intervals: [500, 1_000, 2_000, 5_000]
      })
      .toBe(String(mainTurnLatestLedger?.balanceAfter))

    await points.getByRole('button').click()
    const billingPopover = page.locator('[data-slot="managed-turn-points-popover"]')
    await expect(billingPopover).toBeVisible()
    await expect(billingPopover.locator('[data-slot="managed-turn-usage-entry"]')).toHaveCount(
      mainTurnUsage.length
    )
    await expect(billingPopover.locator('[data-slot="managed-turn-ledger-entry"]')).toHaveCount(
      mainTurnLedger.length
    )
    const billingScreenshot = testInfo.outputPath('g4-managed-model-billing.png')
    await page.screenshot({ path: billingScreenshot })
    await testInfo.attach('g4-managed-model-billing', {
      path: billingScreenshot,
      contentType: 'image/png'
    })

    page = await app.restart()
    await app.writeSomaCommerceSession(sessions.success)
    const afterRestart = await walletSnapshot(page)
    expect(afterRestart.balance).toBe(after.balance)
    expect(afterRestart.usage.length).toBe(after.usage.length)
    expect(afterRestart.ledger.length).toBe(after.ledger.length)

    failureOps = await startSomaOpsG4FailureOps(process.env.SOMA_OPS_ENV_FILE ?? '')
    proxy = await startSomaOpsG4FailureProxy(directOpsUrl, failureOps.origin)
    process.env.SOMA_OPS_URL = proxy.origin
    await app.writeSomaCommerceSession(sessions.failure)
    page = await app.restart()
    await app.writeSomaCommerceSession(sessions.failure)
    await configureManagedProvider(page)

    const failureBefore = await walletSnapshot(page)
    expect(failureBefore.accountId).toBe(sessions.failure.accountId)
    expect(failureBefore.balance).toBeGreaterThan(0)
    expect(failureBefore.reservedPoints).toBe(0)
    const completedBeforeFailure = proxy.completedGatewayRequests()
    const deterministicBeforeFailure = proxy.deterministicFailureRequests()
    const callsBeforeFailure = proxy.gatewayCalls().length
    await submitPrompt(page, 'Reply with exactly SOMA_G4_UPSTREAM_FAILURE and nothing else.')
    await expect
      .poll(() => proxy!.completedGatewayRequests(), {
        timeout: 600_000,
        intervals: [1_000, 2_000, 5_000]
      })
      .toBeGreaterThan(completedBeforeFailure)
    expect(proxy.deterministicFailureRequests()).toBeGreaterThan(deterministicBeforeFailure)
    expect(failureOps.triggeredRequests()).toBeGreaterThan(0)
    await expect
      .poll(async () => (await walletSnapshot(page)).reservedPoints, {
        timeout: 120_000,
        intervals: [1_000, 2_000, 5_000]
      })
      .toBe(0)

    const failureSession = await page.evaluate(async () => {
      const sessions = (await window.api.sessions.loadAll()).sessions
      return sessions.find((candidate) =>
        candidate.messages.some((message) =>
          message.content.includes('Reply with exactly SOMA_G4_UPSTREAM_FAILURE')
        )
      )
    })
    expect(failureSession).toBeTruthy()
    await expect
      .poll(
        async () =>
          page.evaluate(async (sessionId) => {
            const sessions = (await window.api.sessions.loadAll()).sessions
            return sessions.find((candidate) => candidate.id === sessionId)
              ?.sessionDetailsGeneration?.status
          }, failureSession!.id),
        { timeout: 120_000, intervals: [500, 1_000, 2_000, 5_000] }
      )
      .toMatch(/^(succeeded|failed)$/u)

    const failureAfter = await walletSnapshot(page)
    const beforeFailureUsageIds = new Set(failureBefore.usage.map((item) => item.id))
    const beforeFailureLedgerIds = new Set(failureBefore.ledger.map((item) => item.id))
    const addedFailureUsage = failureAfter.usage.filter(
      (item) => !beforeFailureUsageIds.has(item.id)
    )
    const addedFailureLedger = failureAfter.ledger.filter(
      (item) => !beforeFailureLedgerIds.has(item.id)
    )
    const newGatewayCalls = proxy.gatewayCalls().slice(callsBeforeFailure)
    const failedGatewayCalls = newGatewayCalls.filter((call) => call.deterministicFailure)
    expect(failedGatewayCalls.length).toBeGreaterThan(0)
    for (const call of failedGatewayCalls) {
      expect(call.status).toBe(502)
      expect(call.callId).not.toBeNull()
      expect(addedFailureUsage.some((usage) => usage.callId === call.callId)).toBe(false)
    }

    expect(addedFailureLedger).toHaveLength(addedFailureUsage.length)
    for (const usage of addedFailureUsage) {
      expect(usage.callId).toBeTruthy()
      const gatewayCall = newGatewayCalls.find((call) => call.callId === usage.callId)
      expect(gatewayCall).toMatchObject({ status: 200, deterministicFailure: false })
      const ledger = addedFailureLedger.find(
        (entry) => entry.referenceType === 'usage' && entry.referenceId === usage.id
      )
      expect(ledger).toMatchObject({
        entryType: 'usage_charge',
        amount: -usage.chargedPoints
      })
    }
    const totalFailureCharged = addedFailureUsage.reduce(
      (total, usage) => total + usage.chargedPoints,
      0
    )
    expect(failureBefore.balance - failureAfter.balance).toBe(totalFailureCharged)

    await expect
      .poll(
        async () =>
          page.evaluate(async (prompt) => {
            const sessions = (await window.api.sessions.loadAll()).sessions
            const session = sessions.find((candidate) =>
              candidate.messages.some((message) => message.content.includes(prompt))
            )
            return {
              activeRun: Boolean(session?.activeRun),
              status: session?.status,
              promptOutcome:
                session?.messages.find((message) => message.content.includes(prompt))
                  ?.turnOutcome ?? null
            }
          }, 'Reply with exactly SOMA_G4_UPSTREAM_FAILURE'),
        { timeout: 120_000, intervals: [500, 1_000, 2_000, 5_000] }
      )
      .toMatchObject({ activeRun: false, status: 'error' })
    const settledFailure = await page.evaluate(async (prompt) => {
      const sessions = (await window.api.sessions.loadAll()).sessions
      const session = sessions.find((candidate) =>
        candidate.messages.some((message) => message.content.includes(prompt))
      )
      return (
        session?.messages.find((message) => message.content.includes(prompt))?.turnOutcome ?? null
      )
    }, 'Reply with exactly SOMA_G4_UPSTREAM_FAILURE')
    expect(settledFailure).toMatchObject({ kind: 'failed' })
    if (!settledFailure || settledFailure.kind !== 'failed') {
      throw new Error('The failed managed-model turn did not persist a failed outcome.')
    }
    expect(settledFailure.settledAt).toEqual(expect.any(Number))
    expect(settledFailure.error).toMatch(/502|upstream/i)
    await expect(page.getByText('Response failed.', { exact: true }).first()).toBeVisible({
      timeout: 30_000
    })
    await expect(page.getByText('Thinking', { exact: true })).toHaveCount(0, {
      timeout: 120_000
    })

    await app.writeSomaCommerceSession(sessions.insufficient)
    page = await app.restart()
    await app.writeSomaCommerceSession(sessions.insufficient)
    await configureManagedProvider(page)
    const insufficientBefore = await walletSnapshot(page)
    expect(insufficientBefore.accountId).toBe(sessions.insufficient.accountId)
    expect(insufficientBefore.balance).toBe(0)
    const completedBeforeInsufficient = proxy.completedGatewayRequests()
    await submitPrompt(page, 'Reply with exactly SOMA_G4_INSUFFICIENT and nothing else.')
    await expect
      .poll(() => proxy!.completedGatewayRequests(), {
        timeout: 600_000,
        intervals: [1_000, 2_000, 5_000]
      })
      .toBeGreaterThan(completedBeforeInsufficient)
    await expect
      .poll(async () => (await walletSnapshot(page)).reservedPoints, {
        timeout: 120_000,
        intervals: [1_000, 2_000, 5_000]
      })
      .toBe(0)
    const insufficientAfter = await walletSnapshot(page)
    expect(insufficientAfter.balance).toBe(0)
    expect(insufficientAfter.usage).toHaveLength(0)
    expect(insufficientAfter.ledger).toHaveLength(0)

    const screenshot = testInfo.outputPath('g4-managed-model-paths.png')
    await page.screenshot({ path: screenshot, fullPage: true })
    await testInfo.attach('g4-managed-model-paths', {
      path: screenshot,
      contentType: 'image/png'
    })
  } finally {
    if (proxy) await proxy.close().catch(() => undefined)
    if (failureOps) await failureOps.close().catch(() => undefined)
    process.env.SOMA_OPS_URL = directOpsUrl
  }
})
