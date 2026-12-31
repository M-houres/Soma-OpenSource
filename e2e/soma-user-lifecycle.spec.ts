import { expect, type Locator, type Page } from '@playwright/test'

import type {
  SomaCommerceAnnouncement,
  SomaCommerceCampaign,
  SomaCommerceCreditPackage,
  SomaCommerceLedgerEntry,
  SomaCommerceWallet
} from '../src/shared/soma-commerce'
import { test } from './fixtures/electron-app'
import { createProjectViaUi } from './fixtures/project'
import { startSomaAccountService } from './fixtures/soma-account-service'

test.use({ windowMode: 'normal' })

const STARTER_PACKAGE: SomaCommerceCreditPackage = {
  id: '67599cbe-8582-4ca6-8c25-99896f7b3fd5',
  code: 'SOMA_CREDITS_29000',
  name: 'Starter pack',
  description: '29,000 points for a first research project.',
  priceCents: 2900,
  currency: 'CNY',
  points: 29000,
  isActive: true,
  sortOrder: 10,
  metadata: {}
}

const ANNOUNCEMENTS: SomaCommerceAnnouncement[] = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    title: 'Soma 1.2 is available',
    message: 'Projects now keep their research environment and recovery state across restarts.',
    level: 'info',
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: null,
    dismissible: true,
    linkUrl: null,
    audience: 'all',
    newUserWindowDays: 30,
    dismissed: false,
    createdAt: '2026-01-01T00:00:00.000Z'
  }
]

const CAMPAIGNS: SomaCommerceCampaign[] = [
  {
    id: '55555555-5555-4555-8555-555555555555',
    code: 'SHARE-SOMA-2026',
    name: 'Share your Soma workflow',
    description: 'Publish a reproducible Soma workflow and submit the public post link.',
    category: 'share',
    participationMode: 'manual_review',
    evidenceRequired: true,
    taskInstructions: 'Publish a public post with #Soma and submit its link.',
    maxSubmissionsPerUser: 3,
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: '2099-01-01T00:00:00.000Z',
    rewardPoints: 0,
    rewardTiers: [
      { minLikes: 0, points: 25 },
      { minLikes: 50, points: 80 },
      { minLikes: 100, points: 200 }
    ],
    perUserLimit: 1,
    rules: { rewardBasis: 'likes_at_review' }
  }
]

type AccountState = {
  account: { balance: number }
  ledger: SomaCommerceLedgerEntry[]
  campaignSubmissions: Array<{
    id: string
    status: 'pending' | 'approved' | 'rejected' | 'revoked'
    likeCount?: number | null
    rewardPoints?: number
  }>
  growthEvents: Array<{ eventName: string }>
  dailySign: { signedToday: boolean; totalSignDays: number }
  announcements: Array<{ id: string; dismissed: boolean }>
  redeemedCodes: string[]
}

const accountButtonFor = (page: Page): Locator => page.locator('[data-soma-account-button="true"]')

const signIn = async (page: Page): Promise<void> => {
  const accountButton = accountButtonFor(page)
  await expect(accountButton).toBeVisible({ timeout: 60_000 })
  await expect
    .poll(async () => page.evaluate(() => window.api.somaCommerce.getStatus()), {
      timeout: 60_000,
      intervals: [250, 500, 1_000, 2_000],
      message: 'The account fixture should be reachable before signing in.'
    })
    .toMatchObject({ configured: true, reachable: true })
  await accountButton.click()
  const dialog = page.getByTestId('soma-login-dialog')
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  await page.getByTestId('soma-login-terms').check()
  await page.getByTestId('soma-login-phone').fill('13800138000')
  await page.getByTestId('soma-login-send-code').click()
  await expect(dialog.getByRole('status')).toContainText('expires in 300 seconds')
  await page.getByTestId('soma-login-code').fill('123456')
  await page.getByTestId('soma-login-submit').click()
  await expect(dialog).toHaveCount(0, { timeout: 60_000 })
  await expect(accountButton).toHaveAttribute('aria-label', /8000/u, { timeout: 60_000 })
}

const closeAutoOpenedAccountDialog = async (page: Page): Promise<void> => {
  const accountDialog = page.getByRole('dialog', { name: 'My Soma' })
  await accountDialog.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => undefined)
  if (!(await accountDialog.isVisible().catch(() => false))) return
  await accountDialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(accountDialog).toHaveCount(0)
}

const readAccountState = async (origin: string): Promise<AccountState> =>
  (await fetch(`${origin}/__test/state`).then((response) => response.json())) as AccountState

const wallet = async (page: Page): Promise<SomaCommerceWallet> =>
  page.evaluate(async () => window.api.somaCommerce.getWallet())

const closeOperations = async (server: import('node:http').Server): Promise<void> => {
  server.closeAllConnections()
  if (!server.listening) return
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
}

test('completes growth, reward, announcement, and redemption actions and keeps them after restart', async ({
  app
}, testInfo) => {
  test.setTimeout(420_000)
  const operations = await startSomaAccountService({
    balance: 0,
    features: { campaigns: true, invitations: true },
    announcements: ANNOUNCEMENTS,
    dailySign: { enabled: true, rewardPoints: 120 },
    invite: {
      code: 'SOMA-E2E',
      inviteeRewardPoints: 200,
      inviterRewardPoints: 500,
      redeemableCode: 'SOMA-FRIEND'
    },
    campaigns: CAMPAIGNS,
    redemptionCodes: [{ code: 'SOMA-WELCOME', name: 'Launch gift', points: 300 }]
  })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.configureFakeAgent()
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')
    await expect(page.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
      timeout: 60_000
    })
    await signIn(page)
    await expect(page.getByTestId('soma-daily-sign-card')).toContainText(
      'Check in for 120 points',
      { timeout: 15_000 }
    )
    await closeAutoOpenedAccountDialog(page)

    const announcements = page.getByRole('dialog', { name: 'Announcements' })
    await expect(announcements).toBeVisible({ timeout: 60_000 })
    await expect(announcements.getByText('Soma 1.2 is available', { exact: true })).toBeVisible()
    await announcements.getByTestId('soma-announcement-popup-close').click()
    await expect(announcements).toHaveCount(0)
    await expect
      .poll(
        async () =>
          (await readAccountState(operations.origin)).announcements.find(
            (item) => item.id === ANNOUNCEMENTS[0]!.id
          )?.dismissed,
        { timeout: 30_000, intervals: [250, 500, 1_000, 2_000] }
      )
      .toBe(true)

    const accountButton = page.locator('[data-soma-account-button="true"]')
    await accountButton.click()
    const dailySignMenu = page.getByTestId('soma-daily-sign-menu')
    await expect(dailySignMenu).toContainText('Check in')
    await dailySignMenu.getByRole('button').click()
    await expect(dailySignMenu).toContainText('Checked in')
    await expect(page.getByTestId('soma-daily-sign-card')).toHaveCount(0, { timeout: 5_000 })
    await page.keyboard.press('Escape')
    await expect(accountButton).toHaveAttribute('aria-label', /120/u, { timeout: 30_000 })

    await page.getByTestId('soma-activity-center-shortcut').click()
    let activity = page.getByRole('dialog', { name: 'Activity center' })
    await expect(activity).toBeVisible({ timeout: 30_000 })
    await expect(activity.getByRole('tab', { name: 'Invite rewards' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect(activity.getByText('SOMA-E2E', { exact: true })).toBeVisible()
    await expect(activity.getByText(/^\+500\s*points \/ person$/u)).toBeVisible()
    await expect(activity.getByText(/^\+200\s*points \/ person$/u)).toBeVisible()
    await expect(activity.getByRole('textbox', { name: 'Soma download link' })).toHaveValue(
      'https://soma.restin.top/download'
    )
    await page.evaluate(() => {
      const writes: string[] = []
      Object.defineProperty(window, '__somaInviteClipboardWrites', {
        configurable: true,
        value: writes
      })
      const clipboard = navigator.clipboard
      const writeText = clipboard.writeText.bind(clipboard)
      Object.defineProperty(clipboard, 'writeText', {
        configurable: true,
        value: async (value: string) => {
          await writeText(value)
          writes.push(value)
        }
      })
    })
    await activity.getByRole('button', { name: 'Copy invite code', exact: true }).click()
    await expect(activity.getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
    expect(
      await page.evaluate(
        () =>
          (window as Window & { __somaInviteClipboardWrites?: string[] })
            .__somaInviteClipboardWrites
      )
    ).toEqual(['SOMA-E2E'])

    await activity.getByPlaceholder('Enter invite code').fill('SOMA-FRIEND')
    await activity.getByRole('button', { name: 'Bind', exact: true }).click()
    await expect(
      activity.getByText(
        'Invite redeemed. You received 200 points; the inviter received 500 points.',
        { exact: true }
      )
    ).toBeVisible({ timeout: 30_000 })
    await expect(accountButton).toHaveAttribute('aria-label', /320/u, { timeout: 30_000 })

    await activity.getByRole('tab', { name: 'Creation rewards' }).click()
    await expect(activity.getByText('100+ likes', { exact: true })).toBeVisible()
    await expect(activity.getByText(/^\+200\s*points$/u)).toBeVisible()
    await activity
      .getByRole('textbox', { name: 'Work link' })
      .fill('https://www.xiaohongshu.com/explore/soma-e2e-post')
    await activity.getByRole('button', { name: 'Submit link', exact: true }).click()
    await expect(activity.getByText('Submission sent for review.', { exact: true })).toBeVisible()
    await expect(activity.getByText('Waiting for review', { exact: true })).toBeVisible()

    const pendingState = await readAccountState(operations.origin)
    expect(pendingState.campaignSubmissions).toHaveLength(1)
    expect(pendingState.campaignSubmissions[0]).toMatchObject({ status: 'pending' })
    const approval = await fetch(
      `${operations.origin}/__test/campaign-submissions/${encodeURIComponent(
        pendingState.campaignSubmissions[0]!.id
      )}/approve`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ likeCount: 120 })
      }
    )
    expect(approval.ok).toBe(true)

    await activity.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(activity).toHaveCount(0)
    await page.getByTestId('soma-activity-center-shortcut').click()
    activity = page.getByRole('dialog', { name: 'Activity center' })
    await activity.getByRole('tab', { name: 'Creation rewards' }).click()
    await expect(activity.getByText('Approved', { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(accountButton).toHaveAttribute('aria-label', /520/u, { timeout: 30_000 })
    await activity.getByRole('button', { name: 'Close', exact: true }).click()

    await accountButton.click()
    const accountPopover = page.getByTestId('soma-account-popover')
    await expect(accountPopover).toBeVisible()
    await accountPopover.getByRole('button', { name: 'Redeem code', exact: true }).click()
    const redemption = page.getByRole('dialog', { name: 'Redeem code' })
    await expect(redemption).toBeVisible()
    await redemption.getByRole('textbox', { name: 'Redemption code' }).fill('SOMA-WELCOME')
    await redemption.getByRole('button', { name: 'Redeem', exact: true }).click()
    await expect(redemption.getByText('Code redeemed', { exact: true })).toBeVisible({
      timeout: 30_000
    })
    await expect(
      redemption.getByText('300 points were added to your balance.', { exact: true })
    ).toBeVisible()
    await expect(redemption.getByText('Current balance: 820 points', { exact: true })).toBeVisible()
    await redemption.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(accountButton).toHaveAttribute('aria-label', /820/u, { timeout: 30_000 })

    const completedState = await readAccountState(operations.origin)
    expect(completedState.account.balance).toBe(820)
    expect(completedState.dailySign).toMatchObject({ signedToday: true, totalSignDays: 1 })
    expect(completedState.announcements[0]).toMatchObject({ dismissed: true })
    expect(completedState.campaignSubmissions[0]).toMatchObject({
      status: 'approved',
      likeCount: 120,
      rewardPoints: 200
    })
    expect(completedState.redeemedCodes).toEqual(['SOMA-WELCOME'])
    expect(completedState.ledger.map((entry) => entry.entryType)).toEqual(
      expect.arrayContaining([
        'daily_sign_reward',
        'invite_reward',
        'campaign_reward',
        'redemption_code_reward'
      ])
    )
    expect(completedState.growthEvents.map((event) => event.eventName)).toEqual(
      expect.arrayContaining(['campaign_viewed', 'campaign_submitted', 'invite_redeemed'])
    )

    await page.screenshot({
      path: testInfo.outputPath('growth-actions-completed.png'),
      fullPage: true
    })

    const restarted = await app.restart()
    await expect(restarted.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
      timeout: 60_000
    })
    await expect(restarted.getByTestId('soma-login-dialog')).toHaveCount(0)
    await expect(restarted.getByRole('dialog', { name: 'Announcements' })).toHaveCount(0)
    await expect(restarted.getByTestId('soma-daily-sign-card')).toHaveCount(0)
    await expect(restarted.getByTestId('soma-daily-sign-rail')).toHaveCount(0)
    const restartedAccountButton = restarted.locator('[data-soma-account-button="true"]')
    await expect(restartedAccountButton).toHaveAttribute('aria-label', /820/u, { timeout: 60_000 })
    await restartedAccountButton.click()
    await expect(restarted.getByTestId('soma-daily-sign-menu')).toContainText('Checked in')
    await restarted.keyboard.press('Escape')
    await restarted.getByTestId('soma-activity-center-shortcut').click()
    const restartedActivity = restarted.getByRole('dialog', { name: 'Activity center' })
    await restartedActivity.getByRole('tab', { name: 'Creation rewards' }).click()
    await expect(restartedActivity.getByText('Approved', { exact: true })).toBeVisible({
      timeout: 30_000
    })
    await restarted.screenshot({
      path: testInfo.outputPath('growth-actions-after-restart.png'),
      fullPage: true
    })
    expect((await wallet(restarted)).account.balance).toBe(820)
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    await closeOperations(operations.server)
  }
})

test('opens top-up instead of an error report for insufficient points and resumes work after payment', async ({
  app
}, testInfo) => {
  test.setTimeout(420_000)
  const operations = await startSomaAccountService({
    balance: 0,
    packages: [STARTER_PACKAGE]
  })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.configureFakeAgent()
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')
    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await expect(navigation).toBeVisible({ timeout: 60_000 })
    await signIn(page)
    await closeAutoOpenedAccountDialog(page)

    await navigation.getByRole('button', { name: 'New research', exact: true }).click()
    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await expect(editor).toBeFocused()
    const insufficientPrompt = 'Show the insufficient balance fixture.'
    await editor.fill(insufficientPrompt)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()

    const accountDialog = page.getByRole('dialog', { name: 'My Soma' })
    await expect(accountDialog).toBeVisible({ timeout: 90_000 })
    const topUp = accountDialog.getByTestId('soma-topup-section')
    await expect(topUp).toBeVisible({ timeout: 30_000 })
    await expect(topUp.getByText('Starter pack', { exact: true })).toBeVisible()
    await expect(
      page.getByText(
        'This run has stopped and queued messages are paused. After topping up, resend your message to continue.',
        { exact: true }
      )
    ).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('button', { name: 'Report this error', exact: true })).toHaveCount(
      0
    )

    await expect
      .poll(async () => (await wallet(page)).account.balance, {
        timeout: 30_000,
        intervals: [250, 500, 1_000, 2_000]
      })
      .toBe(0)
    await expect
      .poll(
        async () =>
          page.evaluate(async (prompt) => {
            const sessions = (await window.api.sessions.loadAll()).sessions
            const session = sessions.find((candidate) =>
              candidate.messages.some((message) => message.content === prompt)
            )
            return (
              session?.messages.find((message) => message.content === prompt)?.turnOutcome ?? null
            )
          }, insufficientPrompt),
        { timeout: 60_000, intervals: [500, 1_000, 2_000] }
      )
      .toMatchObject({ kind: 'failed', error: expect.stringContaining('credit balance') })

    await topUp
      .getByText('Starter pack', { exact: true })
      .locator('..')
      .getByRole('button', { name: 'Create order', exact: true })
      .click()
    await expect(topUp.getByText('Waiting for payment', { exact: true })).toBeVisible()
    const pendingWallet = await expect
      .poll(async () => page.evaluate(() => window.api.somaCommerce.getWallet()), {
        timeout: 30_000,
        intervals: [250, 500, 1_000, 2_000]
      })
      .toMatchObject({ orders: [{ status: 'payment_created' }] })
      .then(async () => page.evaluate(() => window.api.somaCommerce.getWallet()))
    const pendingOrder = pendingWallet.orders[0]!
    expect(pendingWallet.account.balance).toBe(0)
    expect(pendingOrder.pointsGranted).toBe(0)

    const payment = await fetch(
      `${operations.origin}/__test/orders/${encodeURIComponent(pendingOrder.id)}/pay`,
      { method: 'POST' }
    )
    expect(payment.ok).toBe(true)
    await topUp.getByRole('button', { name: 'Refresh status', exact: true }).click()
    await expect(
      topUp.getByText('The operations service confirmed payment.', { exact: true })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      accountDialog.getByTestId('soma-account-summary-balance').getByText('29,000', {
        exact: true
      })
    ).toBeVisible({ timeout: 30_000 })
    await accountDialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByText(/^API Error:\s*402/u)).toHaveCount(0)
    await expect(page.locator('[data-soma-account-button="true"]')).toHaveAttribute(
      'aria-label',
      /29[,\s]?000/u,
      { timeout: 30_000 }
    )

    const followUp = 'Summarize the deterministic fixture.'
    await page.getByRole('textbox', { name: 'Ask anything', exact: true }).fill(followUp)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText(`Deterministic reply: ${followUp}`, { exact: true })).toBeVisible({
      timeout: 60_000
    })

    const paidWallet = await wallet(page)
    expect(paidWallet.account.balance).toBe(29000)
    expect(paidWallet.orders[0]).toMatchObject({
      id: pendingOrder.id,
      status: 'paid',
      pointsGranted: 29000
    })
    expect(paidWallet.ledger[0]).toMatchObject({ entryType: 'recharge', amount: 29000 })
    await page.screenshot({
      path: testInfo.outputPath('insufficient-balance-to-paid-topup.png'),
      fullPage: true
    })

    const restarted = await app.restart()
    await expect(restarted.getByRole('navigation', { name: 'Soma navigation' })).toBeVisible({
      timeout: 60_000
    })
    await expect(restarted.getByRole('dialog', { name: 'My Soma' })).toHaveCount(0)
    await expect(restarted.locator('[data-soma-account-button="true"]')).toHaveAttribute(
      'aria-label',
      /29[,\s]?000/u,
      { timeout: 60_000 }
    )
    expect((await wallet(restarted)).account.balance).toBe(29000)
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    await closeOperations(operations.server)
  }
})

test('keeps local projects and conversation history usable when the account service is offline after restart', async ({
  app
}, testInfo) => {
  test.setTimeout(420_000)
  const operations = await startSomaAccountService({ balance: 50_000 })
  const previousOperationsUrl = process.env.SOMA_OPS_URL
  process.env.SOMA_OPS_URL = operations.origin

  try {
    await app.configureFakeAgent()
    await app.page.evaluate(() => window.api.locale.setPreference({ preference: 'en' }))
    const page = await app.restartWithBrandFixture('onboarding')
    const navigation = page.getByRole('navigation', { name: 'Soma navigation' })
    await expect(navigation).toBeVisible({ timeout: 60_000 })
    await signIn(page)
    await closeAutoOpenedAccountDialog(page)

    const projectName = 'Offline continuity project'
    await createProjectViaUi(page, projectName)
    const projectId = await page.evaluate(async (name) => {
      const project = (await window.api.projects.list()).find(
        (candidate) => candidate.name === name
      )
      if (!project) throw new Error('The offline continuity project was not persisted.')
      return project.id
    }, projectName)
    // Creating a project does not make its composer the active surface in every navigation state.
    // Enter the project explicitly so this test proves the newly created Session, not a global draft.
    await navigation
      .getByRole('button', { name: `New research: ${projectName}`, exact: true })
      .click()
    await expect(page.getByRole('textbox', { name: 'Ask anything', exact: true })).toBeVisible()

    const prompt = 'Record the offline continuity marker.'
    const deterministicReply = 'Deterministic reply: Summarize the deterministic fixture.'
    const editor = page.getByRole('textbox', { name: 'Ask anything', exact: true })
    await editor.fill(prompt)
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    await expect(page.getByText(deterministicReply, { exact: true })).toBeVisible({
      timeout: 60_000
    })

    await closeOperations(operations.server)

    const restarted = await app.restart()
    const restartedNavigation = restarted.getByRole('navigation', { name: 'Soma navigation' })
    await expect(restartedNavigation).toBeVisible({ timeout: 60_000 })
    await expect
      .poll(async () => restarted.evaluate(() => window.api.somaCommerce.getStatus()), {
        timeout: 60_000,
        intervals: [250, 500, 1_000, 2_000]
      })
      .toMatchObject({ configured: true, reachable: false })
    await expect(restarted.locator('[data-soma-account-button="true"]')).toHaveAttribute(
      'aria-label',
      'Account service unavailable'
    )

    const restoredProjectRow = restartedNavigation.locator(`[data-project-id="${projectId}"]`)
    const restoredProject = restoredProjectRow.getByRole('button', {
      name: projectName,
      exact: true
    })
    await expect(restoredProject).toBeVisible({ timeout: 60_000 })
    if ((await restoredProject.getAttribute('aria-expanded')) !== 'true') {
      await restoredProject.click()
    }
    const restoredSessionButton = restoredProjectRow
      .locator('button[data-slot="session-open-button"]')
      .first()
    await expect(restoredSessionButton).toBeVisible({ timeout: 60_000 })
    await restoredSessionButton.click()
    await expect(restarted.getByText(deterministicReply, { exact: true })).toBeVisible({
      timeout: 60_000
    })

    const offlineDraft = 'Keep this local draft editable while the service is offline.'
    const restoredEditor = restarted.getByRole('textbox', { name: 'Ask anything', exact: true })
    await restoredEditor.fill(offlineDraft)
    await expect(restoredEditor).toHaveText(offlineDraft)
    await restarted.screenshot({
      path: testInfo.outputPath('offline-account-project-history.png'),
      fullPage: true
    })
  } finally {
    if (previousOperationsUrl === undefined) delete process.env.SOMA_OPS_URL
    else process.env.SOMA_OPS_URL = previousOperationsUrl
    await closeOperations(operations.server)
  }
})
