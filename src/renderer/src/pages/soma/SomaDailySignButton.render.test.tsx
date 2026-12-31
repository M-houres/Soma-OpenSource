// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type {
  SomaCommerceDailySignResult,
  SomaCommerceDailySignStatus
} from '../../../../shared/soma-commerce'

import { SomaDailySignButton } from './SomaDailySignButton'

const status = (
  overrides: Partial<SomaCommerceDailySignStatus> = {}
): SomaCommerceDailySignStatus => ({
  enabled: true,
  rewardPoints: 75,
  timezone: 'Asia/Shanghai',
  signedToday: false,
  signedAt: null,
  totalSignDays: 4,
  ...overrides
})

let container: HTMLDivElement
let root: Root

const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

const render = async (
  props: React.ComponentProps<typeof SomaDailySignButton> = {}
): Promise<void> => {
  await act(async () => root.render(<SomaDailySignButton variant="card" {...props} />))
  await flush()
}

const railButton = (): HTMLButtonElement | null =>
  container.querySelector<HTMLButtonElement>('[data-testid="soma-daily-sign-rail"]')

const hasAutoPromptKey = (): boolean =>
  Array.from({ length: window.localStorage.length }, (_, index) =>
    window.localStorage.key(index)
  ).some((key) => key?.startsWith('soma.dailySignAutoPrompt:account-1:'))

describe('SomaDailySignButton', () => {
  beforeEach(() => {
    initI18n('zh-Hans')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.localStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows the server-configured reward and credits the server-returned amount', async () => {
    const signedStatus = status({
      signedToday: true,
      signedAt: '2026-11-05T08:00:00.000Z',
      totalSignDays: 5
    })
    const getDailySignStatus = vi
      .fn()
      .mockResolvedValueOnce(status())
      .mockResolvedValue(signedStatus)
    const claimDailySign = vi.fn().mockResolvedValue({
      status: signedStatus,
      pointsGranted: 75,
      alreadySigned: false
    } satisfies SomaCommerceDailySignResult)
    window.api = {
      somaCommerce: { getDailySignStatus, claimDailySign }
    } as unknown as typeof window.api
    const onClaimed = vi.fn()

    await render({ onClaimed })
    expect(document.body.textContent).toContain('今日签到可领取 75 点')
    expect(document.body.textContent).toContain('累计签到 4 次')

    const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent === '签到'
    )
    expect(button).toBeDefined()
    await act(async () => button?.click())
    await flush()

    expect(document.body.textContent).toContain('签到成功，已到账 75 点。')
    expect(claimDailySign).toHaveBeenCalledOnce()
    expect(onClaimed).toHaveBeenCalledWith(
      expect.objectContaining({ pointsGranted: 75, alreadySigned: false })
    )
    expect(document.body.textContent).toContain('今日已签到')
  })

  it('auto-opens once for an unsigned account, then hides after fifteen seconds', async () => {
    vi.useFakeTimers()
    const getDailySignStatus = vi.fn().mockResolvedValue(status())
    window.api = {
      somaCommerce: { getDailySignStatus }
    } as unknown as typeof window.api

    await render({ variant: 'rail', accountId: 'account-1' })
    await flush()
    expect(railButton()).not.toBeNull()
    expect(container.textContent).toContain('签到领取 75 点')
    expect(hasAutoPromptKey()).toBe(true)

    await act(async () => {
      vi.advanceTimersByTime(15_000)
    })
    expect(railButton()).toBeNull()

    await act(async () => root.unmount())
    root = createRoot(container)
    await render({ variant: 'rail', accountId: 'account-1' })
    expect(railButton()).toBeNull()
  })

  it('never auto-opens an account that already checked in today', async () => {
    const getDailySignStatus = vi.fn().mockResolvedValue(status({ signedToday: true }))
    window.api = {
      somaCommerce: { getDailySignStatus }
    } as unknown as typeof window.api

    await render({ variant: 'rail', accountId: 'account-1' })

    expect(railButton()).toBeNull()
    expect(container.querySelector('[data-testid="soma-daily-sign-card"]')).toBeNull()
    expect(hasAutoPromptKey()).toBe(false)
  })

  it('shows the checked-in state briefly after a successful rail check-in', async () => {
    vi.useFakeTimers()
    const signedStatus = status({ signedToday: true })
    const getDailySignStatus = vi
      .fn()
      .mockResolvedValueOnce(status())
      .mockResolvedValue(signedStatus)
    const claimDailySign = vi.fn().mockResolvedValue({
      status: signedStatus,
      pointsGranted: 75,
      alreadySigned: false
    } satisfies SomaCommerceDailySignResult)
    window.api = {
      somaCommerce: { getDailySignStatus, claimDailySign }
    } as unknown as typeof window.api

    await render({ variant: 'rail', accountId: 'account-1' })
    await flush()
    expect(railButton()).not.toBeNull()
    await act(async () => railButton()?.click())
    await flush()

    const card = container.querySelector('[data-testid="soma-daily-sign-card"]')
    expect(card?.textContent).toContain('今日已签到')
    expect(railButton()).toBeNull()

    await act(async () => {
      vi.advanceTimersByTime(1_499)
    })
    expect(container.querySelector('[data-testid="soma-daily-sign-card"]')).not.toBeNull()

    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    expect(container.querySelector('[data-testid="soma-daily-sign-card"]')).toBeNull()
  })

  it('checks in directly from the account menu row', async () => {
    const signedStatus = status({ signedToday: true })
    const getDailySignStatus = vi.fn().mockResolvedValue(status())
    const claimDailySign = vi.fn().mockResolvedValue({
      status: signedStatus,
      pointsGranted: 75,
      alreadySigned: false
    } satisfies SomaCommerceDailySignResult)
    window.api = {
      somaCommerce: { getDailySignStatus, claimDailySign }
    } as unknown as typeof window.api

    await render({ variant: 'menu', accountId: 'account-1' })
    const menu = container.querySelector('[data-testid="soma-daily-sign-menu"]')
    expect(menu?.textContent).toContain('每日签到')
    expect(menu?.textContent).toContain('签到')

    const button = menu?.querySelector<HTMLButtonElement>('button')
    await act(async () => button?.click())
    await flush()

    expect(claimDailySign).toHaveBeenCalledOnce()
    expect(menu?.textContent).toContain('已签到')
    expect(railButton()).toBeNull()
  })

  it.each([
    ['disabled', status({ enabled: false })],
    ['zero reward', status({ rewardPoints: 0 })]
  ])('stays hidden when the server configuration has %s', async (_label, configuredStatus) => {
    const getDailySignStatus = vi.fn().mockResolvedValue(configuredStatus)
    window.api = {
      somaCommerce: { getDailySignStatus }
    } as unknown as typeof window.api

    await render()
    expect(getDailySignStatus).toHaveBeenCalledOnce()
    expect(container.textContent).toBe('')
  })

  it('reports an operations failure without claiming success', async () => {
    const getDailySignStatus = vi.fn().mockResolvedValue(status())
    const claimDailySign = vi.fn().mockRejectedValue(new Error('operations unavailable'))
    window.api = {
      somaCommerce: { getDailySignStatus, claimDailySign }
    } as unknown as typeof window.api

    await render()
    expect(document.body.textContent).toContain('每日签到')
    const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent === '签到'
    )
    await act(async () => button?.click())
    await flush()

    expect(document.querySelector('[role="alert"]')).not.toBeNull()
    expect(document.body.textContent).not.toContain('签到成功')
  })
})
