// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type {
  SomaCommerceCampaign,
  SomaCommerceCampaignSubmission
} from '../../../../shared/soma-commerce'

import { SomaActivityCenterDialog } from './SomaActivityCenterDialog'

const publicConfig = vi.hoisted(() => ({
  value: {
    features: { campaigns: true, invitations: true },
    site: { baseUrl: 'https://soma.restin.top' }
  }
}))

vi.mock('./soma-public-config-context', () => ({
  useSomaPublicConfig: () => ({
    config: publicConfig.value,
    loading: false,
    error: undefined,
    refresh: async () => undefined
  })
}))

const now = Date.now()
const campaignBase = {
  description: '用 Soma 完成真实任务，发布作品后提交链接，审核通过按点赞数领取奖励。',
  participationMode: 'manual_review' as const,
  evidenceRequired: true,
  maxSubmissionsPerUser: 3,
  startsAt: new Date(now - 86_400_000).toISOString(),
  endsAt: new Date(now + 7 * 86_400_000).toISOString(),
  rewardPoints: 5000,
  perUserLimit: 1
}

const shareCampaign: SomaCommerceCampaign = {
  ...campaignBase,
  id: '22222222-2222-4222-8222-222222222222',
  code: 'SHARE_REWARD_2026',
  name: '创作有礼运营活动',
  category: 'share',
  taskInstructions: '发布真实作品并提交作品链接。',
  rewardTiers: [
    { minLikes: 10, points: 5000 },
    { minLikes: 30, points: 12000 },
    { minLikes: 50, points: 25000 }
  ]
}

const likeCampaign: SomaCommerceCampaign = {
  ...campaignBase,
  id: '55555555-5555-4555-8555-555555555555',
  code: 'LIKE_REWARD_2026',
  name: '转发集赞',
  description: '转发活动文章，集赞后联系客服领取兑换码。',
  category: 'likes',
  articleUrl: 'https://mp.weixin.qq.com/s/soma-like-reward',
  taskInstructions: '转发活动文章并集赞，把截图发给客服领取兑换码。',
  rewardTiers: [
    { minLikes: 10, points: 2000 },
    { minLikes: 30, points: 5000 },
    { minLikes: 50, points: 10000 }
  ]
}

const legacyLikeCampaign: SomaCommerceCampaign = {
  ...campaignBase,
  id: '33333333-3333-4333-8333-333333333333',
  code: 'LEGACY_LIKE_REWARD',
  name: '旧版集赞活动',
  category: 'likes',
  participationMode: 'instant',
  evidenceRequired: false,
  rewardPoints: 180
}

const freeModelCampaign: SomaCommerceCampaign = {
  ...campaignBase,
  id: '44444444-4444-4444-8444-444444444444',
  code: 'FREE-MODEL',
  name: '免费模型活动',
  category: 'free_model'
}

const invite = {
  code: 'SOMAINV',
  inviteUrl: 'https://soma.restin.top/invite/SOMAINV',
  inviteeRewardPoints: 2000,
  inviterRewardPoints: 1000,
  startsAt: new Date(now - 86_400_000).toISOString(),
  redeemedCount: 0,
  shareText: '加入 Soma'
}

let container: HTMLDivElement
let root: Root

const render = async (): Promise<void> => {
  await act(async () =>
    root.render(<SomaActivityCenterDialog open onOpenChange={() => undefined} />)
  )
}

const buttonWithText = (text: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => {
    const tabLabel = candidate.querySelector('[data-soma-activity-tab-label]')
    return tabLabel ? tabLabel.textContent === text : candidate.textContent === text
  })

describe('SomaActivityCenterDialog', () => {
  beforeEach(() => {
    initI18n('zh-Hans')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    publicConfig.value = {
      features: { campaigns: true, invitations: true },
      site: { baseUrl: 'https://soma.restin.top' }
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('opens on the invite layout and binds a friend invite code', async () => {
    const getMyInviteCode = vi.fn().mockResolvedValue(invite)
    const redeemInvite = vi.fn().mockResolvedValue({
      redemptionId: '66666666-6666-4666-8666-666666666666',
      inviteCode: 'FRIEND2026',
      inviteeRewardPoints: 2000,
      inviterRewardPoints: 1000,
      pointsGranted: 2000
    })
    window.api = {
      somaCommerce: {
        listCampaigns: vi
          .fn()
          .mockResolvedValue([shareCampaign, legacyLikeCampaign, freeModelCampaign]),
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        getMyInviteCode,
        redeemInvite
      }
    } as unknown as typeof window.api

    await render()
    await waitFor(() => expect(document.body.textContent).toContain('邀请好友，一起获得点数'))
    expect(document.body.textContent).toContain('我的专属邀请码')
    expect(document.body.textContent).toContain('SOMAINV')
    expect(document.body.textContent).toContain('邀请记录 · 0 人')
    expect(document.body.textContent).toContain('暂无邀请记录')
    expect(buttonWithText('邀请有礼')?.getAttribute('aria-selected')).toBe('true')
    expect(
      buttonWithText('创作有礼')?.querySelector('[data-soma-activity-tab-badge]')?.textContent
    ).toBe('新')

    const input = document.querySelector<HTMLInputElement>('#soma-invite-code-input')
    expect(input).not.toBeNull()
    expect(input?.maxLength).toBe(64)
    await act(async () => {
      fireEvent.change(input!, { target: { value: 'friend2026' } })
    })
    const bind = buttonWithText('绑定')
    expect(bind?.disabled).toBe(false)
    await act(async () => bind?.click())

    await waitFor(() => expect(redeemInvite).toHaveBeenCalledWith('FRIEND2026'))
    await waitFor(() =>
      expect(document.body.textContent).toContain(
        '邀请码兑换成功。你获得 2000 点，邀请人获得 1000 点。'
      )
    )
  })

  it('submits the configured share campaign proof from the share reward page', async () => {
    const submission: SomaCommerceCampaignSubmission = {
      id: '77777777-7777-4777-8777-777777777777',
      campaignId: shareCampaign.id,
      campaignCode: shareCampaign.code,
      campaignName: shareCampaign.name,
      submissionSequence: 1,
      status: 'pending',
      evidenceText: '作品链接：https://www.xiaohongshu.com/explore/soma-demo',
      proofUrl: 'https://www.xiaohongshu.com/explore/soma-demo',
      riskScore: 0,
      riskReasons: [],
      reviewNote: null,
      reviewedAt: null,
      hasScreenshot: false,
      rewardId: null,
      likeCount: null,
      rewardPoints: 0,
      tierMinLikes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
    const submitCampaignProof = vi.fn().mockResolvedValue(submission)
    window.api = {
      somaCommerce: {
        listCampaigns: vi
          .fn()
          .mockResolvedValue([shareCampaign, legacyLikeCampaign, freeModelCampaign]),
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        submitCampaignProof,
        getMyInviteCode: vi.fn().mockResolvedValue(invite)
      }
    } as unknown as typeof window.api

    await render()
    await waitFor(() => expect(buttonWithText('创作有礼')).toBeDefined())
    expect(document.body.textContent).not.toContain('旧版集赞活动')
    expect(document.body.textContent).not.toContain('免费模型活动')

    await act(async () => buttonWithText('创作有礼')?.click())
    await waitFor(() => expect(document.body.textContent).toContain('10+ 赞'))
    expect(document.body.textContent).not.toContain('发帖即送')
    expect(document.body.textContent).toContain('10+ 赞')
    expect(document.body.textContent).toContain('30+ 赞')
    expect(document.body.textContent).toContain('50+ 赞')

    const input = document.querySelector<HTMLInputElement>('input[aria-label="作品链接"]')
    expect(input).not.toBeNull()
    await act(async () => {
      fireEvent.change(input!, {
        target: { value: 'https://www.xiaohongshu.com/explore/soma-demo' }
      })
    })
    const submit = buttonWithText('提交链接')
    expect(submit?.disabled).toBe(false)
    await act(async () => submit?.click())

    await waitFor(() =>
      expect(submitCampaignProof).toHaveBeenCalledWith(shareCampaign.id, {
        evidenceText: '作品链接：https://www.xiaohongshu.com/explore/soma-demo',
        proofUrl: 'https://www.xiaohongshu.com/explore/soma-demo',
        screenshotDataUrl: undefined
      })
    )
    await waitFor(() => expect(document.body.textContent).toContain('材料已提交，等待运营审核。'))
    expect(document.body.textContent).toContain('提交记录')
    expect(document.body.textContent).toContain('小红书')
    expect(document.body.textContent).toContain('等待审核')

    const refreshHistory = document.querySelector<HTMLButtonElement>(
      'button[aria-label="刷新提交记录"]'
    )
    expect(refreshHistory).not.toBeNull()
    const listCampaignSubmissions = window.api.somaCommerce.listCampaignSubmissions as ReturnType<
      typeof vi.fn
    >
    expect(listCampaignSubmissions).toHaveBeenCalledTimes(1)
    await act(async () => refreshHistory?.click())
    await waitFor(() => expect(listCampaignSubmissions).toHaveBeenCalledTimes(2))
  })

  it('shows the like campaign and redeems an inline code', async () => {
    const redeemCode = vi.fn().mockResolvedValue({
      redemptionId: '77777777-7777-4777-8777-777777777777',
      code: 'LIKE2026',
      name: '转发集赞',
      pointsGranted: 5000,
      balance: 12000
    })
    window.api = {
      somaCommerce: {
        listCampaigns: vi.fn().mockResolvedValue([shareCampaign, likeCampaign]),
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        getMyInviteCode: vi.fn().mockResolvedValue(invite),
        redeemCode
      }
    } as unknown as typeof window.api

    await render()
    await waitFor(() => expect(buttonWithText('转发集赞')).toBeDefined())

    await act(async () => buttonWithText('转发集赞')?.click())
    await waitFor(() =>
      expect(document.body.textContent).toContain('转发活动文章并集赞，把截图发给客服领取兑换码。')
    )
    expect(document.body.textContent).toContain('10+ 赞')
    expect(document.body.textContent).toContain('30+ 赞')
    expect(document.body.textContent).toContain('50+ 赞')
    expect(document.body.textContent).toContain('用微信扫码打开活动文章')
    expect(document.querySelector('svg[role="img"]')).not.toBeNull()

    const input = document.querySelector<HTMLInputElement>('input[aria-label="兑换码"]')
    expect(input).not.toBeNull()
    await act(async () => {
      fireEvent.change(input!, { target: { value: ' like2026 ' } })
    })
    expect(buttonWithText('兑换')?.disabled).toBe(false)
    await act(async () => buttonWithText('兑换')?.click())

    await waitFor(() => expect(redeemCode).toHaveBeenCalledWith('LIKE2026'))
    await waitFor(() => expect(document.body.textContent).toContain('兑换成功'))
    expect(document.body.textContent).toContain('5,000 点已到账。')
  })

  it('keeps the inline redemption code when the like campaign post is not published yet', async () => {
    window.api = {
      somaCommerce: {
        listCampaigns: vi
          .fn()
          .mockResolvedValue([shareCampaign, { ...likeCampaign, articleUrl: undefined }]),
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        getMyInviteCode: vi.fn().mockResolvedValue(invite),
        redeemCode: vi.fn()
      }
    } as unknown as typeof window.api

    await render()
    await waitFor(() => expect(buttonWithText('转发集赞')).toBeDefined())
    await act(async () => buttonWithText('转发集赞')?.click())
    await waitFor(() =>
      expect(document.body.textContent).toContain('活动文章尚未发布，请稍后再来。')
    )
    expect(document.querySelector('svg[role="img"]')).toBeNull()
    expect(document.querySelector('input[aria-label="兑换码"]')).not.toBeNull()
  })

  it('keeps the inline redemption code scoped to the likes campaign', async () => {
    window.api = {
      somaCommerce: {
        listCampaigns: vi.fn().mockResolvedValue([shareCampaign]),
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        getMyInviteCode: vi.fn().mockResolvedValue(invite),
        redeemCode: vi.fn()
      }
    } as unknown as typeof window.api

    await render()
    await waitFor(() => expect(document.body.textContent).toContain('我的专属邀请码'))
    expect(document.querySelector('input[aria-label="兑换码"]')).toBeNull()
    expect(document.querySelector('[data-testid="soma-activity-redemption-code"]')).toBeNull()

    await act(async () => buttonWithText('创作有礼')?.click())
    await waitFor(() => expect(document.body.textContent).toContain('10+ 赞'))
    expect(document.querySelector('input[aria-label="兑换码"]')).toBeNull()
    expect(document.querySelector('[data-testid="soma-activity-redemption-code"]')).toBeNull()
  })

  it.each([
    { campaigns: true, invitations: true },
    { campaigns: true, invitations: false },
    { campaigns: false, invitations: true },
    { campaigns: false, invitations: false }
  ])('honors feature flags: %o', async ({ campaigns, invitations }) => {
    publicConfig.value.features.campaigns = campaigns
    publicConfig.value.features.invitations = invitations
    const listCampaigns = vi.fn().mockResolvedValue([shareCampaign])
    const getMyInviteCode = vi.fn().mockResolvedValue(invite)
    window.api = {
      somaCommerce: {
        listCampaigns,
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        getMyInviteCode
      }
    } as unknown as typeof window.api

    await render()
    await act(async () => undefined)

    expect(buttonWithText('邀请有礼') !== undefined).toBe(invitations)
    expect(buttonWithText('创作有礼') !== undefined).toBe(campaigns)
    expect(listCampaigns).toHaveBeenCalledTimes(campaigns ? 1 : 0)
    expect(getMyInviteCode).toHaveBeenCalledTimes(invitations ? 1 : 0)
    if (campaigns && !invitations) {
      await waitFor(() => expect(document.body.textContent).toContain('10+ 赞'))
    } else if (!campaigns && invitations) {
      await waitFor(() => expect(document.body.textContent).toContain('我的专属邀请码'))
    } else if (!campaigns && !invitations) {
      expect(document.body.textContent).toContain('当前没有可参与的活动。')
      expect(document.body.textContent).not.toContain('签到')
    }
  })

  it('lists each invited friend with the registration date', async () => {
    const joinedAt = new Date(now - 86_400_000).toISOString()
    const getMyInviteCode = vi.fn().mockResolvedValue({
      ...invite,
      redeemedCount: 1,
      invitees: [{ displayName: '林同学', phoneSuffix: '4821', joinedAt }]
    })
    window.api = {
      somaCommerce: {
        listCampaigns: vi.fn().mockResolvedValue([shareCampaign]),
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        getMyInviteCode
      }
    } as unknown as typeof window.api

    await render()
    await waitFor(() => expect(document.body.textContent).toContain('邀请记录 · 1 人'))
    expect(document.body.textContent).toContain('林同学')
    const expectedDate = new Intl.DateTimeFormat('zh-Hans', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(joinedAt))
    expect(document.body.textContent).toContain(expectedDate)
    expect(document.body.textContent).not.toContain('暂无邀请记录')
  })

  it('falls back to the invite summary when records are not available', async () => {
    const getMyInviteCode = vi.fn().mockResolvedValue({ ...invite, redeemedCount: 2 })
    window.api = {
      somaCommerce: {
        listCampaigns: vi.fn().mockResolvedValue([shareCampaign]),
        listCampaignSubmissions: vi.fn().mockResolvedValue([]),
        getMyInviteCode
      }
    } as unknown as typeof window.api

    await render()
    await waitFor(() => expect(document.body.textContent).toContain('邀请记录 · 2 人'))
    expect(document.body.textContent).toContain('已有 2 位好友通过你的邀请码加入。')
    expect(document.body.textContent).not.toContain('暂无邀请记录')
  })
})
