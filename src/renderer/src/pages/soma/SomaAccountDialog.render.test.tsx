// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type {
  SomaCommerceAccountDeletion,
  SomaCommerceBalanceSummary,
  SomaCommerceStatus,
  SomaCommerceWallet
} from '../../../../shared/soma-commerce'

import {
  SOMA_ACCOUNT_BALANCE_CHANGED_EVENT,
  SOMA_ACCOUNT_CHANGED_EVENT
} from './soma-account-events'

const publicConfig = vi.hoisted(() => ({
  config: undefined,
  loading: false,
  error: undefined,
  refresh: vi.fn(async () => undefined)
}))

vi.mock('./soma-public-config-context', () => ({
  useSomaPublicConfig: () => publicConfig
}))

import { SomaAccountDialog } from './SomaAccountDialog'

const account = {
  id: '11111111-1111-4111-8111-111111111111',
  phone: '138****8000',
  status: 'active' as const,
  displayName: 'Researcher',
  phoneVerifiedAt: '2026-10-01T00:00:00.000Z',
  createdAt: '2026-10-01T00:00:00.000Z',
  balance: 1200,
  balanceUnit: 'SOMA_POINTS' as const
}

const authenticatedStatus: SomaCommerceStatus = {
  configured: true,
  reachable: true,
  authenticated: true,
  account
}

const signedOutStatus: SomaCommerceStatus = {
  configured: true,
  reachable: true,
  authenticated: false
}

const wallet: SomaCommerceWallet = {
  account,
  packages: [],
  ledger: [
    {
      id: 'ledger-1',
      entryType: 'model_usage',
      amount: -17,
      balanceAfter: 1200,
      description: '模型调用',
      createdAt: '2026-10-22T12:00:00.000Z'
    }
  ],
  orders: [],
  entitlements: [],
  usage: [
    {
      id: 'usage-1',
      modelKey: 'deepseek-chat',
      inputTokens: 1200,
      cachedInputTokens: 300,
      outputTokens: 800,
      chargedPoints: 17,
      createdAt: '2026-10-22T12:00:00.000Z'
    }
  ]
}

const balanceSummary: SomaCommerceBalanceSummary = {
  balance: 1200,
  reservedPoints: 0,
  availableBalance: 1200,
  unit: 'SOMA_POINTS',
  pointsPerYuan: 100,
  currency: 'CNY',
  trial: null
}

const deletion: SomaCommerceAccountDeletion = {
  requestId: '22222222-2222-4222-8222-222222222222',
  status: 'pending',
  requestedAt: '2026-10-22T00:00:00.000Z',
  finalizeAt: '2026-10-29T00:00:00.000Z',
  cancelledAt: null,
  finalizedAt: null,
  forfeitedPoints: 1200,
  deletionId: null,
  retention: { financial: 'retained' }
}

let container: HTMLDivElement
let root: Root
let getStatus: ReturnType<typeof vi.fn>
let exportAccount: ReturnType<typeof vi.fn>
let deleteAccount: ReturnType<typeof vi.fn>
let getAccountDeletion: ReturnType<typeof vi.fn>
let requestAccountDeletionCode: ReturnType<typeof vi.fn>
let cancelAccountDeletion: ReturnType<typeof vi.fn>
let listDevices: ReturnType<typeof vi.fn>
let revokeDevice: ReturnType<typeof vi.fn>
let revokeOtherSessions: ReturnType<typeof vi.fn>
let logout: ReturnType<typeof vi.fn>
let saveBlobFile: ReturnType<typeof vi.fn>
let getWallet: ReturnType<typeof vi.fn>
let getBalanceSummary: ReturnType<typeof vi.fn>

const buttonWithText = (text: string): HTMLButtonElement => {
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]')
  const dialog = dialogs[dialogs.length - 1]
  const button = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
    candidate.textContent?.includes(text)
  )
  if (!button) throw new Error(`Button not found: ${text}`)
  return button
}

const accountSectionButton = (text: string): HTMLButtonElement => {
  const navigation = document.querySelector<HTMLElement>('[data-testid="soma-account-nav"]')
  if (!navigation) throw new Error('Account navigation not found')
  const button = [...navigation.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
    candidate.textContent?.includes(text)
  )
  if (!button) throw new Error(`Account section not found: ${text}`)
  return button
}

const openAccountSection = async (text: string): Promise<void> => {
  await act(async () => accountSectionButton(text).click())
}

describe('SomaAccountDialog account lifecycle', () => {
  beforeEach(() => {
    initI18n('zh-Hans')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    getStatus = vi
      .fn()
      .mockResolvedValueOnce(authenticatedStatus)
      .mockResolvedValue(signedOutStatus)
    exportAccount = vi.fn().mockResolvedValue({ account: { id: account.id } })
    deleteAccount = vi.fn().mockResolvedValue(deletion)
    getAccountDeletion = vi.fn().mockResolvedValue(null)
    requestAccountDeletionCode = vi.fn().mockResolvedValue({
      accepted: true,
      maskedPhone: '138****0000',
      expiresInSeconds: 300,
      resendInSeconds: 60
    })
    cancelAccountDeletion = vi.fn().mockResolvedValue({
      ...deletion,
      status: 'cancelled',
      cancelledAt: '2026-10-22T01:00:00.000Z'
    })
    listDevices = vi.fn().mockResolvedValue([])
    revokeDevice = vi.fn().mockResolvedValue({
      deviceId: '66666666-6666-4666-8666-666666666666',
      revokedSessions: 1,
      alreadyRevoked: false
    })
    revokeOtherSessions = vi.fn().mockResolvedValue({ revokedSessions: 2 })
    logout = vi.fn().mockResolvedValue(undefined)
    getWallet = vi.fn().mockResolvedValue(wallet)
    getBalanceSummary = vi.fn().mockResolvedValue(balanceSummary)
    publicConfig.config = undefined
    saveBlobFile = vi.fn().mockResolvedValue({
      saved: true,
      filePath: 'C:\\Users\\researcher\\Downloads\\soma-account-export.json'
    })

    window.api = {
      saveBlobFile,
      somaCommerce: {
        getStatus,
        getWallet,
        getBalanceSummary,
        listDevices,
        revokeDevice,
        revokeOtherSessions,
        logout,
        exportAccount,
        deleteAccount,
        getAccountDeletion,
        requestAccountDeletionCode,
        cancelAccountDeletion,
        requestPhoneChangeCode: vi.fn().mockResolvedValue({
          accepted: true,
          expiresInSeconds: 300,
          resendInSeconds: 60
        }),
        changePhone: vi.fn().mockResolvedValue({ phone: '+8613800000000' }),
        getRecoveryCodeStatus: vi.fn().mockResolvedValue({ active: false, createdAt: null }),
        issueRecoveryCode: vi.fn().mockResolvedValue({
          code: 'ABCD-EFGH-JKLM-NPQR',
          createdAt: '2026-10-22T00:00:00.000Z'
        }),
        requestRecoveryCode: vi.fn().mockResolvedValue({
          accepted: true,
          expiresInSeconds: 300,
          resendInSeconds: 60
        }),
        completeRecovery: vi.fn().mockResolvedValue({
          account,
          isNewUser: false,
          trialPointsGranted: 0
        })
      }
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

  it('renders the account shell immediately while wallet data is loading', async () => {
    let resolveWallet: ((value: SomaCommerceWallet) => void) | undefined
    getWallet.mockReturnValue(
      new Promise<SomaCommerceWallet>((resolve) => {
        resolveWallet = resolve
      })
    )

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(getWallet).toHaveBeenCalled())
    expect(document.querySelector('[data-testid="soma-account-loading"]')).not.toBeNull()

    await act(async () => resolveWallet?.(wallet))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    expect(document.querySelector('[data-testid="soma-account-loading"]')).toBeNull()
  })

  it('does not expose a standalone profile section', async () => {
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))

    const navigation = document.querySelector<HTMLElement>('[data-testid="soma-account-nav"]')
    expect(navigation).not.toBeNull()
    expect(
      [...navigation!.querySelectorAll('button')].some((button) =>
        button.textContent?.includes('个人资料')
      )
    ).toBe(false)
    expect(document.body.textContent).not.toContain('管理你在 Soma 中显示的名称')
  })

  it('saves account data through the native save boundary without inventing success', async () => {
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    await openAccountSection('设备与账号')
    await waitFor(() => expect(document.body.textContent).toContain('账号数据与注销'))

    await act(async () => buttonWithText('导出账号数据').click())

    await waitFor(() => expect(exportAccount).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(saveBlobFile).toHaveBeenCalledTimes(1))
    expect(document.body.textContent).toContain('账号数据已保存到你选择的位置')
    const request = saveBlobFile.mock.calls[0]?.[0] as {
      suggestedName: string
      mimeType: string
      data: ArrayBuffer
    }
    expect(request.suggestedName).toMatch(/^soma-account-export-\d{4}-\d{2}-\d{2}\.json$/u)
    expect(request.mimeType).toBe('application/json')
    expect(JSON.parse(new TextDecoder().decode(request.data))).toMatchObject({
      account: { id: account.id }
    })
  })

  it('uses English account copy and an explicit DELETE confirmation phrase', async () => {
    initI18n('en')
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('Usage and activity'))

    await act(async () => buttonWithText('Devices and account').click())
    await waitFor(() => expect(document.body.textContent).toContain('Account data and deletion'))
    await act(async () => buttonWithText('Delete account').click())

    const confirmation = document.querySelector<HTMLInputElement>(
      'input[aria-label="Account deletion confirmation"]'
    )
    const code = document.querySelector<HTMLInputElement>(
      '[data-testid="soma-account-delete-code"]'
    )
    expect(confirmation?.placeholder).toBe('DELETE')
    expect(code).toBeTruthy()
    expect(buttonWithText('Schedule deletion').disabled).toBe(true)

    await act(async () => {
      fireEvent.change(confirmation!, { target: { value: '注销' } })
    })
    expect(buttonWithText('Schedule deletion').disabled).toBe(true)

    await act(async () => {
      fireEvent.change(confirmation!, { target: { value: 'DELETE' } })
    })
    expect(buttonWithText('Schedule deletion').disabled).toBe(true)

    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('[data-testid="soma-account-delete-send-code"]')!
        .click()
    )
    await waitFor(() => expect(requestAccountDeletionCode).toHaveBeenCalledTimes(1))
    await act(async () => {
      fireEvent.change(code!, { target: { value: '654321' } })
    })
    expect(
      document.querySelector<HTMLButtonElement>('[data-testid="soma-account-delete-submit"]')!
        .disabled
    ).toBe(false)
  })

  it('does not claim a saved export when the native save dialog is cancelled', async () => {
    saveBlobFile.mockResolvedValue({ saved: false })
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    await openAccountSection('设备与账号')
    await waitFor(() => expect(document.body.textContent).toContain('账号数据与注销'))

    await act(async () => buttonWithText('导出账号数据').click())

    await waitFor(() => expect(saveBlobFile).toHaveBeenCalledTimes(1))
    expect(document.body.textContent).toContain('已取消导出，未写入任何账号数据')
    expect(document.body.textContent).not.toContain('账号数据已保存到你选择的位置')
  })

  it('states that ordinary research data and settings remain machine-local across account switches', async () => {
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    await openAccountSection('设备与账号')

    await waitFor(() =>
      expect(document.querySelector('[data-testid="soma-local-data-boundary"]')).toBeTruthy()
    )
    const boundary = document.querySelector('[data-testid="soma-local-data-boundary"]')?.textContent
    expect(boundary).toContain('普通研究项目、会话、设置和本机技能缓存保存在这台电脑')
    expect(boundary).toContain('退出登录或切换账号不会删除')
    expect(boundary).toContain('不会自动同步到其他设备')
  })

  it('shows the server-authoritative points balance and model usage', async () => {
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))

    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    const text = document.body.textContent ?? ''
    expect(text).not.toContain('预留中')
    expect(text).not.toContain('可用余额')
    expect(text).toContain('1,200')
    await openAccountSection('用量与流水')

    await waitFor(() => expect(document.body.textContent).toContain('模型使用记录'))
    const usageText = document.body.textContent ?? ''
    expect(usageText).toContain('deepseek-chat')
    expect(usageText).toContain('输入 1,200 · 缓存 300 · 输出 800')
    expect(usageText).toContain('-17 点')
    expect(usageText).toContain('模型使用记录')

    // The top-up section stays discoverable as a first-class account surface, but it must not
    // offer a purchasable action when the operations catalog is intentionally closed.
    await openAccountSection('点数充值')
    await waitFor(() =>
      expect(document.querySelector('[data-testid="soma-topup-section"]')).not.toBeNull()
    )
    const topUp = document.querySelector('[data-testid="soma-topup-section"]')
    expect(topUp).not.toBeNull()
    const topUpText = topUp?.textContent ?? ''
    expect(topUpText).toContain('点数充值')
    expect(topUpText).toContain('点数余额')
    // The closed state has one dedicated panel and explains itself only once.
    expect((topUpText.match(/充值暂未开放/g) ?? []).length).toBe(1)
    expect(document.querySelector('[data-testid="soma-topup-closed"]')).not.toBeNull()
    expect(text).not.toContain('每元 100 点')
  })

  it('keeps top-up as a first-class action when the catalog offers packages', async () => {
    getWallet.mockResolvedValue({
      ...wallet,
      packages: [
        {
          id: '99999999-9999-4999-8999-999999999999',
          code: 'starter',
          name: '起步包',
          priceCents: 3000,
          currency: 'CNY',
          points: 3000,
          isActive: true,
          sortOrder: 1
        }
      ]
    })
    await act(async () =>
      root.render(<SomaAccountDialog open initialSection="topup" onOpenChange={vi.fn()} />)
    )

    await waitFor(() => expect(document.body.textContent).toContain('起步包'))
    const topUp = document.querySelector('[data-testid="soma-topup-section"]')
    expect(topUp).not.toBeNull()
    expect(topUp?.textContent).toContain('点数充值')
    expect(topUp?.textContent).not.toContain('每日签到')
    expect(document.querySelector('[data-testid="soma-daily-sign-card"]')).toBeNull()
    const details = document.querySelectorAll('details')
    expect([...details].every((node) => !node.textContent?.includes('点数充值'))).toBe(true)
  })

  it('summarizes the signed-in balance in the sidebar and opens usage from it', async () => {
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))

    const summary = document.querySelector('[data-testid="soma-account-summary"]')
    expect(summary).not.toBeNull()
    const summaryText = summary?.textContent ?? ''
    expect(summaryText).toContain('Researcher')
    expect(summaryText).toContain('点数余额')
    expect(summaryText).toContain('1,200')
    expect(summaryText).not.toContain('可用余额')
    expect(summaryText).not.toContain('预留中')
    expect(summaryText).toContain('用量分析')

    const topUp = document.querySelector<HTMLButtonElement>(
      '[data-testid="soma-account-summary-topup"]'
    )
    expect(topUp?.disabled).toBe(true)

    const usage = document.querySelector<HTMLButtonElement>(
      '[data-testid="soma-account-summary-usage"]'
    )
    expect(usage).not.toBeNull()
    await act(async () => usage!.click())

    await waitFor(() => expect(document.body.textContent).toContain('模型使用记录'))
    expect(document.body.textContent).toContain('deepseek-chat')
  })

  it('shows the same spendable balance in the sidebar and top-up page after a trial lapses', async () => {
    getBalanceSummary.mockResolvedValue({
      ...balanceSummary,
      balance: 1200,
      reservedPoints: 0,
      availableBalance: 1200,
      trial: {
        pointsGranted: 1200,
        pointsRemaining: 1200,
        expiresAt: '2026-10-31T06:52:32Z',
        eligibleModelKeys: ['deepseek-flash'],
        active: false
      }
    })
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))

    const sidebarBalance = document.querySelector('[data-testid="soma-account-summary-balance"]')
    expect(sidebarBalance?.textContent?.trim()).toBe('0')
    const summaryText = document.querySelector('[data-testid="soma-account-summary"]')?.textContent
    expect(summaryText).toContain('点数余额')
    expect(summaryText).not.toContain('可用余额')

    await openAccountSection('点数充值')
    const topUp = document.querySelector('[data-testid="soma-topup-section"]')
    expect(topUp).not.toBeNull()
    expect(topUp?.textContent).toContain('点数余额')
    expect(topUp?.textContent).toContain('0')
  })

  it('enables the sidebar top-up shortcut only when packages are available', async () => {
    getWallet.mockResolvedValue({
      ...wallet,
      packages: [
        {
          id: '99999999-9999-4999-8999-999999999999',
          code: 'starter',
          name: '起步包',
          priceCents: 3000,
          currency: 'CNY',
          points: 3000,
          isActive: true,
          sortOrder: 1
        }
      ]
    })
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))

    const topUp = document.querySelector<HTMLButtonElement>(
      '[data-testid="soma-account-summary-topup"]'
    )
    expect(topUp).not.toBeNull()
    expect(topUp?.disabled).toBe(false)
    await act(async () => topUp!.click())

    await waitFor(() =>
      expect(document.querySelector('[data-testid="soma-topup-section"]')).not.toBeNull()
    )
    expect(document.body.textContent).toContain('起步包')
  })

  it('requires the confirmation word and an SMS code before scheduling deletion', async () => {
    getStatus.mockResolvedValue(authenticatedStatus)
    getAccountDeletion.mockResolvedValueOnce(null).mockResolvedValue(deletion)
    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    await openAccountSection('设备与账号')
    await waitFor(() => expect(document.body.textContent).toContain('账号数据与注销'))

    await act(async () => buttonWithText('注销账号').click())
    const confirmation = document.querySelector<HTMLInputElement>('input[aria-label="注销确认"]')
    const code = document.querySelector<HTMLInputElement>(
      '[data-testid="soma-account-delete-code"]'
    )
    expect(confirmation).toBeTruthy()
    expect(code).toBeTruthy()
    const submit = document.querySelector<HTMLButtonElement>(
      '[data-testid="soma-account-delete-submit"]'
    )!
    expect(submit.disabled).toBe(true)

    await act(async () => {
      fireEvent.change(confirmation!, { target: { value: '删除' } })
    })
    expect(submit.disabled).toBe(true)

    await act(async () => {
      fireEvent.change(confirmation!, { target: { value: '注销' } })
    })
    expect(submit.disabled).toBe(true)

    const sendCode = document.querySelector<HTMLButtonElement>(
      '[data-testid="soma-account-delete-send-code"]'
    )!
    expect(sendCode.disabled).toBe(false)
    await act(async () => sendCode.click())
    await waitFor(() => expect(requestAccountDeletionCode).toHaveBeenCalledTimes(1))

    await act(async () => {
      fireEvent.change(code!, { target: { value: '123456' } })
    })
    expect(submit.disabled).toBe(false)

    await act(async () => submit.click())

    await waitFor(() => expect(deleteAccount).toHaveBeenCalledTimes(1))
    expect(deleteAccount).toHaveBeenCalledWith('123456')
    expect(document.body.textContent).toContain('账号已安排在')
    expect(document.body.textContent).toContain('取消注销')
    expect(getStatus.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('shows real device session counts and revokes a selected device', async () => {
    getStatus.mockResolvedValue(authenticatedStatus)
    const deviceId = '66666666-6666-4666-8666-666666666666'
    listDevices.mockResolvedValue([
      {
        id: deviceId,
        platform: 'windows',
        appVersion: '1.0.0',
        lastSeenAt: '2026-10-22T00:00:00.000Z',
        createdAt: '2026-10-20T00:00:00.000Z',
        activeSessionCount: 1
      }
    ])

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    await openAccountSection('设备与账号')
    await waitFor(() => expect(document.body.textContent).toContain('Windows · Soma 1.0.0'))
    expect(document.body.textContent).toContain('1 个活动会话')

    await act(async () => buttonWithText('撤销此设备').click())

    await waitFor(() => expect(revokeDevice).toHaveBeenCalledWith(deviceId))
    expect(document.body.textContent).toContain('设备已撤销，同时撤销了 1 个登录会话')
  })

  it('announces an account identity change but not the first status load', async () => {
    const accountChanges = vi.fn()
    window.addEventListener(SOMA_ACCOUNT_CHANGED_EVENT, accountChanges)

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    await openAccountSection('设备与账号')
    await waitFor(() => expect(document.body.textContent).toContain('退出登录'))
    expect(accountChanges).not.toHaveBeenCalled()

    await act(async () => buttonWithText('退出登录').click())

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(accountChanges).toHaveBeenCalledTimes(1))
    expect(document.body.textContent).toContain('使用手机号登录')

    window.removeEventListener(SOMA_ACCOUNT_CHANGED_EVENT, accountChanges)
  })

  it('announces a balance refresh after loading current usage', async () => {
    const balanceChanges = vi.fn()
    window.addEventListener(SOMA_ACCOUNT_BALANCE_CHANGED_EVENT, balanceChanges)

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))
    await waitFor(() => expect(balanceChanges).toHaveBeenCalled())

    window.removeEventListener(SOMA_ACCOUNT_BALANCE_CHANGED_EVENT, balanceChanges)
  })

  it('turns operations-service rate limiting into an actionable Chinese message', async () => {
    getStatus.mockReset().mockRejectedValue(new Error('429 Too many requests'))

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))

    await waitFor(() => expect(document.body.textContent).toContain('当前请求较多，请稍后重试。'))
    expect(document.body.textContent).not.toContain('Too many requests')
  })

  it('retries a failed status load from the error state', async () => {
    getStatus
      .mockReset()
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockResolvedValueOnce(signedOutStatus)

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))

    await waitFor(() =>
      expect(document.body.textContent).toContain('暂时无法连接运营服务，请检查网络后重试。')
    )
    expect(document.querySelector('[role="alert"]')).not.toBeNull()

    await act(async () => buttonWithText('重试').click())

    await waitFor(() => expect(getStatus).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(document.body.textContent).toContain('使用手机号登录'))
  })

  it('shows a loading status while the operations service is still connecting', async () => {
    getStatus.mockReset().mockReturnValue(new Promise(() => undefined))

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))

    await waitFor(() =>
      expect(document.querySelector('[role="status"]')?.textContent).toContain(
        '正在连接 Soma 运营服务'
      )
    )
  })

  it('shows explicit empty states for point activity, model usage, and orders', async () => {
    getWallet.mockResolvedValue({ ...wallet, ledger: [], usage: [], orders: [] })

    await act(async () => root.render(<SomaAccountDialog open onOpenChange={vi.fn()} />))
    await waitFor(() => expect(document.body.textContent).toContain('用量与流水'))

    await openAccountSection('用量与流水')
    await waitFor(() => expect(document.body.textContent).toContain('暂无点数流水。'))
    expect(document.body.textContent).toContain('暂无真实的模型调用记录。')

    await openAccountSection('订单')
    await waitFor(() => expect(document.body.textContent).toContain('暂无订单。'))
  })

  it('does not reload when the parent recreates its status callback', async () => {
    getStatus.mockResolvedValue(signedOutStatus)

    const AccountHarness = (): React.JSX.Element => {
      const [, setParentStatus] = useState<SomaCommerceStatus>()
      return (
        <SomaAccountDialog
          open
          onOpenChange={vi.fn()}
          onStatusChanged={(nextStatus) => setParentStatus(nextStatus)}
        />
      )
    }

    await act(async () => root.render(<AccountHarness />))
    await waitFor(() => expect(getStatus).toHaveBeenCalledTimes(1))

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    expect(getStatus).toHaveBeenCalledTimes(1)
  })

  it('restores focus to the account trigger after closing', async () => {
    getStatus.mockResolvedValue(signedOutStatus)
    const trigger = document.createElement('button')
    trigger.textContent = 'Account trigger'
    document.body.appendChild(trigger)
    trigger.focus()
    const returnFocusRef = { current: trigger }

    const AccountHarness = (): React.JSX.Element => {
      const [open, setOpen] = useState(true)
      return (
        <SomaAccountDialog open={open} onOpenChange={setOpen} returnFocusRef={returnFocusRef} />
      )
    }

    await act(async () => root.render(<AccountHarness />))
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeTruthy())

    const closeButton = document.querySelector<HTMLButtonElement>(
      '[role="dialog"] button[aria-label="关闭"]'
    )
    expect(closeButton).toBeTruthy()
    await act(async () => closeButton?.click())

    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })
})
