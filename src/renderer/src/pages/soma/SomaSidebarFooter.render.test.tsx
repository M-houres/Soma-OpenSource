// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import { createInitialNotebookEnvState, useNotebookEnvStore } from '@/stores/notebook-env-store'
import { useSettingsStore } from '@/stores/settings-store'

import type { SomaCommerceStatus } from '../../../../shared/soma-commerce'
import { SOMA_ACCOUNT_BALANCE_CHANGED_EVENT } from './soma-account-events'
import { SomaAccountGateProvider } from './soma-account-gate'
import { SomaSidebarFooter } from './SomaSidebarFooter'

vi.mock('@/components/UpdateCapsule', () => ({
  UpdateCapsule: ({ variant }: { variant?: string }) => (
    <div data-testid="update-capsule" data-variant={variant} />
  )
}))

vi.mock('@/components/NetworkStatusIndicator', () => ({
  NetworkStatusIndicator: () => null
}))

const capturedDialogProps = vi.hoisted(() => ({
  value: undefined as { returnFocusRef?: { current: HTMLElement | null } } | undefined
}))

vi.mock('./SomaAccountDialog', () => ({
  SomaAccountDialog: (props: { returnFocusRef?: { current: HTMLElement | null } }) => {
    capturedDialogProps.value = props
    return null
  }
}))

vi.mock('./SomaLoginGate', () => ({
  SomaLoginDialog: () => null,
  SomaLoginGate: () => null
}))

vi.mock('./SomaAnnouncementsDialog', () => ({
  SomaAnnouncementsDialog: () => null
}))

const newUserGuideDialog = vi.hoisted(() => ({ open: false }))

vi.mock('./SomaNewUserGuideDialog', () => ({
  SomaNewUserGuideDialog: (props: { open: boolean }) => {
    newUserGuideDialog.open = props.open
    return null
  }
}))

const wechatGroupDialog = vi.hoisted(() => ({
  open: false,
  qrUrl: undefined as string | undefined,
  groupName: undefined as string | undefined
}))

vi.mock('./SomaWechatGroupDialog', () => ({
  SomaWechatGroupDialog: (props: {
    open: boolean
    qrUrl?: string | null
    groupName?: string | null
  }) => {
    wechatGroupDialog.open = props.open
    wechatGroupDialog.qrUrl = props.qrUrl ?? undefined
    wechatGroupDialog.groupName = props.groupName ?? undefined
    return null
  }
}))

const publicConfig = vi.hoisted(() => ({
  value: {
    features: { campaigns: true, invitations: true },
    customerService: {
      wechatGroupQrUrl: 'https://cdn.soma.test/wechat-group.png',
      wechatGroupName: 'Soma 用户交流群',
      wechatGroupNote: '扫码加入微信群。'
    }
  } as {
    features: { campaigns: boolean; invitations: boolean }
    customerService?: {
      wechatGroupQrUrl: string
      wechatGroupName?: string
      wechatGroupNote?: string
    }
  }
}))

vi.mock('./soma-public-config-context', () => ({
  useSomaPublicConfig: () => ({ config: publicConfig.value })
}))

let container: HTMLDivElement
let root: Root
let getStatus: ReturnType<typeof vi.fn>
let listAnnouncements: ReturnType<typeof vi.fn>

const renderFooter = async (
  locale: 'en' | 'zh-Hans',
  props: React.ComponentProps<typeof SomaSidebarFooter> = {},
  gateStatus?: SomaCommerceStatus
): Promise<void> => {
  initI18n(locale)
  await act(async () => {
    root.render(
      <SomaAccountGateProvider
        phase="authenticated"
        status={gateStatus}
        refresh={async () => undefined}
      >
        <SomaSidebarFooter {...props} />
      </SomaAccountGateProvider>
    )
  })
}

describe('SomaSidebarFooter account label', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.localStorage.clear()
    capturedDialogProps.value = undefined
    wechatGroupDialog.open = false
    newUserGuideDialog.open = false
    wechatGroupDialog.qrUrl = undefined
    wechatGroupDialog.groupName = undefined
    publicConfig.value = {
      features: { campaigns: true, invitations: true },
      customerService: {
        wechatGroupQrUrl: 'https://cdn.soma.test/wechat-group.png',
        wechatGroupName: 'Soma 用户交流群',
        wechatGroupNote: '扫码加入微信群。'
      }
    }
    getStatus = vi.fn().mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: false
    })
    listAnnouncements = vi.fn().mockResolvedValue([
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: 'Scheduled maintenance',
        message: 'Soma will be unavailable briefly.',
        level: 'info',
        startsAt: '2026-11-05T00:00:00.000Z',
        endsAt: null,
        dismissible: true,
        linkUrl: null,
        audience: 'all',
        newUserWindowDays: 7,
        dismissed: false,
        createdAt: '2026-11-05T00:00:00.000Z'
      }
    ])
    window.api = {
      somaCommerce: { getStatus, listAnnouncements }
    } as unknown as typeof window.api

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('uses the active locale for a signed-out account', async () => {
    await renderFooter('en')
    await waitFor(() => expect(container.textContent).toContain('Sign in'))

    await renderFooter('zh-Hans')
    await waitFor(() => expect(container.textContent).toContain('登录'))
  })

  it('opens the community QR from the signed-out footer', async () => {
    await renderFooter('en')
    const group = await waitFor(() => {
      const button = container.querySelector<HTMLButtonElement>(
        '[data-testid="soma-signed-out-wechat-group"]'
      )
      expect(button).not.toBeNull()
      return button!
    })

    await act(async () => group.click())
    expect(wechatGroupDialog.open).toBe(true)
    expect(wechatGroupDialog.qrUrl).toBe('https://cdn.soma.test/wechat-group.png')
  })

  it('opens the new-user guide from the signed-out footer', async () => {
    await renderFooter('en')
    const guide = await waitFor(() => {
      const button = container.querySelector<HTMLButtonElement>(
        '[data-testid="soma-signed-out-guide"]'
      )
      expect(button).not.toBeNull()
      return button!
    })

    await act(async () => guide.click())
    expect(newUserGuideDialog.open).toBe(true)
  })

  it('renders a real loading state while account status is pending', async () => {
    getStatus.mockReturnValue(new Promise(() => undefined))
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    expect(account?.textContent).toContain('Sign in')
    expect(account?.getAttribute('aria-busy')).toBe('true')
  })

  it('localizes balance and does not force a Chinese number locale', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: {
        phone: '138****8000',
        balance: 1200
      }
    })
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('8000'))
    expect(account?.getAttribute('title')).toContain('Points:')
    expect(account?.getAttribute('aria-label')).toMatch(/^Account ending in 8000 · Points:/u)
    expect(account?.textContent).toContain('Account ending in 8000')
    expect(account?.getAttribute('title')).toContain('1200')
  })

  it('refreshes the visible balance after a managed-model usage is settled', async () => {
    getStatus
      .mockResolvedValueOnce({
        configured: true,
        reachable: true,
        authenticated: true,
        account: { phone: '138****8000', balance: 1200 }
      })
      .mockResolvedValueOnce({
        configured: true,
        reachable: true,
        authenticated: true,
        account: { phone: '138****8000', balance: 900 }
      })
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('1200'))
    await act(async () => window.dispatchEvent(new Event('focus')))
    await waitFor(() => expect(account?.getAttribute('title')).toContain('900'))
    expect(getStatus).toHaveBeenCalledTimes(2)
  })

  it('refreshes the visible balance when Account Center reports a settled balance', async () => {
    getStatus
      .mockResolvedValueOnce({
        configured: true,
        reachable: true,
        authenticated: true,
        account: { phone: '138****8000', balance: 1200 }
      })
      .mockResolvedValueOnce({
        configured: true,
        reachable: true,
        authenticated: true,
        account: { phone: '138****8000', balance: 900 }
      })
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('1200'))
    await act(async () => window.dispatchEvent(new Event(SOMA_ACCOUNT_BALANCE_CHANGED_EVENT)))
    await waitFor(() => expect(account?.getAttribute('title')).toContain('900'))
  })

  it('does not show lapsed trial points as spendable balance', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '138****8000',
        balance: 1200
      }
    })
    window.api = {
      somaCommerce: {
        getStatus,
        getBalanceSummary: vi.fn().mockResolvedValue({
          balance: 1200,
          reservedPoints: 0,
          availableBalance: 1200,
          unit: 'SOMA_POINTS',
          pointsPerYuan: 100,
          currency: 'CNY',
          trial: {
            pointsGranted: 1200,
            pointsRemaining: 1200,
            expiresAt: '2026-10-31T06:52:32Z',
            eligibleModelKeys: [],
            active: false
          }
        })
      }
    } as unknown as typeof window.api
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('8000'))
    expect(account?.getAttribute('title')).toContain('Points: 0')
    expect(container.querySelector('[data-testid="soma-trial-reminder"]')).toBeNull()
  })

  it('shows an active trial expiry before the user runs out of points', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '138****8000',
        balance: 10_000
      }
    })
    window.api = {
      somaCommerce: {
        getStatus,
        getBalanceSummary: vi.fn().mockResolvedValue({
          balance: 10_000,
          reservedPoints: 0,
          availableBalance: 10_000,
          unit: 'SOMA_POINTS',
          pointsPerYuan: 100,
          currency: 'CNY',
          trial: {
            pointsGranted: 10_000,
            pointsRemaining: 10_000,
            expiresAt: '2026-10-31T06:52:32Z',
            eligibleModelKeys: ['deepseek-flash'],
            active: true
          }
        })
      }
    } as unknown as typeof window.api
    await renderFooter('en')

    const reminder = container.querySelector<HTMLElement>('[data-testid="soma-trial-reminder"]')
    await waitFor(() => expect(reminder?.getAttribute('data-state')).toBe('active'))
    expect(reminder?.textContent).toContain('10,000 of 10,000 trial points remaining')
    expect(reminder?.textContent).toContain('Expires Oct 31, 2026')
  })

  it('overrides a stale gate balance with the summary-adjusted balance', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '138****8000',
        balance: 1200
      }
    })
    window.api = {
      somaCommerce: {
        getStatus,
        getBalanceSummary: vi.fn().mockResolvedValue({
          balance: 1200,
          reservedPoints: 0,
          availableBalance: 1200,
          unit: 'SOMA_POINTS',
          pointsPerYuan: 100,
          currency: 'CNY',
          trial: {
            pointsGranted: 1200,
            pointsRemaining: 1200,
            expiresAt: '2026-10-31T06:52:32Z',
            eligibleModelKeys: [],
            active: false
          }
        })
      }
    } as unknown as typeof window.api
    const staleGateStatus = {
      configured: true,
      reachable: true,
      authenticated: true,
      account: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '138****8000',
        status: 'active',
        displayName: null,
        phoneVerifiedAt: '2026-10-01T00:00:00.000Z',
        createdAt: '2026-10-01T00:00:00.000Z',
        balance: 1200,
        balanceUnit: 'SOMA_POINTS'
      }
    } as SomaCommerceStatus
    await renderFooter('en', {}, staleGateStatus)

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('8000'))
    expect(account?.getAttribute('title')).toContain('Points: 0')
  })

  it('localizes a reachable service failure in Chinese', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: false,
      authenticated: false
    })
    await renderFooter('zh-Hans')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('账号服务不可用'))
    expect(account?.textContent).toContain('登录')
  })

  it('shows account service failure when status loading rejects', async () => {
    getStatus.mockRejectedValue(new Error('offline'))
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() =>
      expect(account?.getAttribute('title')).toContain('Account service unavailable')
    )
  })

  it('keeps Settings and account in one utility row and forwards both actions', async () => {
    const onOpenSettings = vi.fn()
    const onNavigate = vi.fn()
    await renderFooter('en', { onOpenSettings, onNavigate })
    await waitFor(() => expect(container.textContent).toContain('Sign in'))

    const settings = container.querySelector<HTMLButtonElement>(
      '[data-soma-settings-button="true"]'
    )
    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    expect(settings).not.toBeNull()
    expect(account).not.toBeNull()
    expect(settings?.parentElement).toBe(account?.parentElement)
    expect(settings?.closest('[data-testid="soma-sidebar-utility-row"]')?.lastElementChild).toBe(
      settings
    )

    await act(async () => settings?.click())
    expect(onOpenSettings).toHaveBeenCalledOnce()
    expect(onNavigate).toHaveBeenCalledOnce()
  })

  it('opens an account popover with top-up as the primary action', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: { phone: '138****8000', balance: 1200 }
    })
    const getDailySignStatus = vi.fn().mockResolvedValue({
      enabled: true,
      rewardPoints: 120,
      timezone: 'Asia/Shanghai',
      signedToday: true,
      signedAt: '2026-11-05T08:00:00.000Z',
      totalSignDays: 7
    })
    window.api = {
      somaCommerce: { getStatus, listAnnouncements, getDailySignStatus }
    } as unknown as typeof window.api
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('8000'))
    await act(async () => account?.click())

    await waitFor(() =>
      expect(document.querySelector('[data-testid="soma-account-popover"]')).not.toBeNull()
    )
    const popover = document.querySelector('[data-testid="soma-account-popover"]')
    expect(popover?.className).toContain('w-[336px]')
    expect(popover?.textContent).toContain('Point top-up')
    expect(popover?.textContent).toContain('Account center')
    expect(popover?.textContent).toContain('Daily check-in')
    expect(popover?.textContent).toContain('Checked in')
    expect(popover?.textContent).toContain('Activity center')
    expect(popover?.textContent).toContain('Announcements')
    expect(popover?.textContent).toContain('New user guide')
    expect(popover?.textContent).toContain('Redeem code')
    expect(popover?.textContent).toContain('Join community')
    const joinCommunity = [...(popover?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Join community')
    )
    expect(joinCommunity).toBeDefined()
    await act(async () => joinCommunity?.click())
    expect(wechatGroupDialog.open).toBe(true)
    expect(wechatGroupDialog.qrUrl).toBe('https://cdn.soma.test/wechat-group.png')
    expect(wechatGroupDialog.groupName).toBe('Soma 用户交流群')
    expect(popover?.textContent).toContain('Sign out')
  })

  it('keeps the community entry visible when operations has not configured a WeChat QR code', async () => {
    publicConfig.value = { features: { campaigns: true, invitations: true } }
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: { phone: '138****8000', balance: 1200 }
    })
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('8000'))
    await act(async () => account?.click())

    await waitFor(() =>
      expect(document.querySelector('[data-testid="soma-account-popover"]')).not.toBeNull()
    )
    const popover = document.querySelector('[data-testid="soma-account-popover"]')
    expect(popover?.textContent).toContain('Join community')
    const joinCommunity = [...(popover?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Join community')
    )
    expect(joinCommunity).toBeDefined()
    await act(async () => joinCommunity?.click())
    expect(wechatGroupDialog.open).toBe(true)
    expect(wechatGroupDialog.qrUrl).toBeUndefined()
  })

  it('keeps daily check-in anchored above the sidebar footer and lets the user dismiss it', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: { phone: '138****8000', balance: 1200 }
    })
    const getDailySignStatus = vi.fn().mockResolvedValue({
      enabled: true,
      rewardPoints: 120,
      timezone: 'Asia/Shanghai',
      signedToday: false,
      signedAt: null,
      totalSignDays: 4
    })
    window.api = {
      somaCommerce: { getStatus, listAnnouncements, getDailySignStatus }
    } as unknown as typeof window.api

    await renderFooter('en')
    await waitFor(() =>
      expect(container.querySelector('[data-testid="soma-daily-sign-rail"]')).not.toBeNull()
    )

    const rail = container.querySelector<HTMLButtonElement>('[data-testid="soma-daily-sign-rail"]')
    const card = rail?.closest('aside')
    expect(card).not.toBeNull()
    expect(card?.closest('[data-soma-sidebar-footer="true"]')).not.toBeNull()
    expect(card?.className).toContain('bottom-[calc(100%_+_8px)]')
    expect(card?.textContent).toContain('Daily check-in')

    const dismiss = card?.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')
    await act(async () => dismiss?.click())
    expect(container.querySelector('[data-testid="soma-daily-sign-rail"]')).toBeNull()
  })

  it('opens the standalone redemption-code dialog from the account menu', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: { phone: '138****8000', balance: 1200 }
    })
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('8000'))
    await act(async () => account?.click())

    const popover = await waitFor(() => {
      const value = document.querySelector<HTMLElement>('[data-testid="soma-account-popover"]')
      expect(value).not.toBeNull()
      return value!
    })
    const redeemButton = [...popover.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('Redeem code')
    )
    expect(redeemButton).toBeDefined()
    await act(async () => redeemButton?.click())

    await waitFor(() => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
      expect(dialog?.textContent).toContain('Redeem code')
      expect(dialog?.querySelector('input[aria-label="Redemption code"]')).not.toBeNull()
    })
  })

  it('keeps announcements available even when there are no active notices', async () => {
    listAnnouncements.mockResolvedValue([])
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: { phone: '138****8000', balance: 1200 }
    })
    await renderFooter('en')

    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    await waitFor(() => expect(account?.getAttribute('title')).toContain('8000'))
    await act(async () => account?.click())

    const popover = await waitFor(() => {
      const value = document.querySelector('[data-testid="soma-account-popover"]')
      expect(value).not.toBeNull()
      return value
    })
    expect(popover?.textContent).toContain('Announcements')
  })

  it('passes the account trigger, not Settings, as the dialog return focus target', async () => {
    await renderFooter('en')
    await waitFor(() => expect(capturedDialogProps.value).toBeDefined())

    const settings = container.querySelector<HTMLButtonElement>(
      '[data-soma-settings-button="true"]'
    )
    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    expect(settings).not.toBeNull()
    expect(account).not.toBeNull()
    account?.focus()
    await act(async () => account?.click())
    expect(capturedDialogProps.value?.returnFocusRef?.current).toBe(account)
    expect(capturedDialogProps.value?.returnFocusRef?.current).not.toBe(settings)
  })

  it('keeps Settings and account as focusable icon actions when collapsed', async () => {
    await renderFooter('en', { collapsed: true })
    await waitFor(() => expect(getStatus).toHaveBeenCalledOnce())

    const settings = container.querySelector<HTMLButtonElement>(
      '[data-soma-settings-button="true"]'
    )
    const account = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    expect(settings).not.toBeNull()
    expect(account).not.toBeNull()
    expect(settings?.getAttribute('title')).toBe('Settings')
    expect(account?.getAttribute('title')).toBe('Sign in')
    expect(settings?.closest('[data-testid="soma-sidebar-utility-row"]')).toBe(
      account?.closest('[data-testid="soma-sidebar-utility-row"]')
    )

    settings?.focus()
    expect(document.activeElement).toBe(settings)
    account?.focus()
    expect(document.activeElement).toBe(account)
  })

  it('keeps the update entry reachable when the sidebar is collapsed', async () => {
    await renderFooter('en', { collapsed: true })
    expect(
      container.querySelector('[data-testid="update-capsule"]')?.getAttribute('data-variant')
    ).toBe('icon')
  })

  it('uses the full session update row when the sidebar is expanded', async () => {
    await renderFooter('en', { collapsed: false })
    expect(
      container.querySelector('[data-testid="update-capsule"]')?.getAttribute('data-variant')
    ).toBe('session')
  })

  it('centers the collapsed activity shortcut with the other footer actions', async () => {
    getStatus.mockResolvedValue({
      configured: true,
      reachable: true,
      authenticated: true,
      account: { phone: '138****8000', balance: 1200 }
    })
    await renderFooter('en', { collapsed: true })
    await waitFor(() =>
      expect(
        container.querySelector('[data-testid="soma-activity-center-shortcut"]')
      ).not.toBeNull()
    )

    const activity = container.querySelector<HTMLButtonElement>(
      '[data-testid="soma-activity-center-shortcut"]'
    )
    const utility = container.querySelector('[data-testid="soma-sidebar-utility-row"]')
    const footer = container.querySelector('[data-soma-sidebar-footer="true"]')
    expect(footer?.className).toContain('items-center')
    expect(activity?.className).not.toContain('mx-auto')
    expect(activity?.nextElementSibling).toBe(utility)
  })
})

describe('SomaSidebarFooter startup preparation noise', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.api = {
      somaCommerce: {
        getStatus: vi
          .fn()
          .mockResolvedValue({ configured: true, reachable: true, authenticated: false })
      }
    } as unknown as typeof window.api
    useNotebookEnvStore.setState({
      status: { pythonReady: false, rReady: false, version: 0, provisioning: true },
      ui: { kind: 'preparing', scope: 'python', phase: 'fetch-python', progress: 42 }
    })
    useSettingsStore.setState({
      preflight: { ...useSettingsStore.getState().preflight, claudeReady: true }
    })

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    useNotebookEnvStore.setState(createInitialNotebookEnvState())
    vi.restoreAllMocks()
  })

  it('does not surface runtime or agent preparation in the normal app chrome', async () => {
    await renderFooter('en')

    const notice = container.querySelector('[data-testid="runtime-environment-progress"]')
    const utility = container.querySelector('[data-testid="soma-sidebar-utility-row"]')
    expect(notice).toBeNull()
    expect(container.querySelector('[data-testid="runtime-environment-ready"]')).toBeNull()
    expect(container.querySelector('[data-testid="runtime-preparation-inline"]')).toBeNull()
    expect(utility).not.toBeNull()
    expect(container.textContent).not.toContain('Preparing the research environment')
    expect(container.textContent).not.toContain('The research environment is ready.')
  })

  it('keeps preparation hidden when the sidebar is collapsed', async () => {
    await renderFooter('en', { collapsed: true })

    expect(container.querySelector('[data-testid="runtime-environment-progress"]')).toBeNull()
    expect(container.querySelector('[data-testid="runtime-preparation-inline"]')).toBeNull()
    expect(container.textContent).not.toContain('Preparing the research environment')
  })

  it('keeps a real background preparation failure actionable', async () => {
    useSettingsStore.setState((state) => ({
      preflight: { ...state.preflight, claudeReady: false },
      installStates: {
        ...state.installStates,
        'claude-code': {
          ...state.installStates['claude-code'],
          installError: 'network unavailable',
          installFailureReason: 'network'
        }
      }
    }))

    await renderFooter('en')

    await waitFor(() =>
      expect(container.querySelector('[data-testid="runtime-preparation-inline"]')).not.toBeNull()
    )
    expect(container.textContent).toContain('The research environment is not ready yet.')
    expect(
      Array.from(container.querySelectorAll('button')).some(
        (button) => button.textContent?.trim() === 'Retry'
      )
    ).toBe(true)
  })
})
