// @vitest-environment jsdom
import { waitFor, fireEvent } from '@testing-library/react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type { SomaCommerceCampaign } from '../../../../shared/soma-commerce'

import { SomaCampaignCard } from './SomaCampaignCard'

const campaign: SomaCommerceCampaign = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'TEST-CAMPAIGN',
  name: '测试集赞活动',
  description: '提交公开原帖和完成说明后等待审核。',
  category: 'likes',
  participationMode: 'manual_review',
  evidenceRequired: false,
  taskInstructions: '发布原帖后提交链接和截图。',
  maxSubmissionsPerUser: 3,
  startsAt: new Date(Date.now() - 86_400_000).toISOString(),
  endsAt: new Date(Date.now() + 86_400_000).toISOString(),
  rewardPoints: 100,
  perUserLimit: 1
}

let container: HTMLDivElement
let root: Root

const buttonWithText = (text: string): HTMLButtonElement => {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
    candidate.textContent?.includes(text)
  )
  if (!button) throw new Error(`Button not found: ${text}`)
  return button
}

describe('SomaCampaignCard', () => {
  beforeEach(() => {
    initI18n('zh-Hans')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('shows an actionable error when a manual-review submission fails', async () => {
    const onSubmit = vi.fn(async () => {
      throw new Error('operations unavailable')
    })
    await act(async () =>
      root.render(
        <SomaCampaignCard
          campaign={campaign}
          submissions={[]}
          busy={false}
          onClaim={async () => undefined}
          onSubmit={onSubmit}
        />
      )
    )

    await act(async () => buttonWithText('提交材料').click())
    const textarea = document.querySelector('textarea')
    if (!textarea) throw new Error('Evidence textarea not found')
    await act(async () => {
      fireEvent.change(textarea, { target: { value: '已完成公开原帖发布并提交证据。' } })
    })
    await act(async () => buttonWithText('提交审核').click())

    await waitFor(() => expect(document.body.textContent).toContain('无法提交此活动，请重试。'))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('shows every operator-configured reward tier in ascending order', async () => {
    const tieredCampaign: SomaCommerceCampaign = {
      ...campaign,
      category: 'share',
      rewardPoints: 5000,
      rewardTiers: [
        { minLikes: 20, points: 20000 },
        { minLikes: 0, points: 5000 },
        { minLikes: 10, points: 10000 }
      ]
    }

    await act(async () =>
      root.render(
        <SomaCampaignCard
          campaign={tieredCampaign}
          submissions={[]}
          busy={false}
          onClaim={async () => undefined}
          onSubmit={async () => undefined}
        />
      )
    )

    const text = document.body.textContent ?? ''
    expect(text).toContain('奖励：+5000 点')
    expect(text).toContain('10+ 赞：+10,000 点')
    expect(text).toContain('20+ 赞：+20,000 点')
    expect(text).toContain('奖励按审核时的点赞数定档，审核通过后到账。')
    expect(text.indexOf('奖励：+5000 点')).toBeLessThan(text.indexOf('10+ 赞：+10,000 点'))
    expect(text.indexOf('10+ 赞：+10,000 点')).toBeLessThan(text.indexOf('20+ 赞：+20,000 点'))
  })

  it('disables manual-review submission before the campaign starts and after it ends', async () => {
    const now = Date.now()
    const notStarted = {
      ...campaign,
      startsAt: new Date(now + 86_400_000).toISOString(),
      endsAt: new Date(now + 172_800_000).toISOString()
    }
    await act(async () =>
      root.render(
        <SomaCampaignCard
          campaign={notStarted}
          submissions={[]}
          busy={false}
          onClaim={async () => undefined}
          onSubmit={async () => undefined}
        />
      )
    )
    expect(buttonWithText('活动未开始').disabled).toBe(true)
    expect(() => buttonWithText('提交材料')).toThrow('Button not found: 提交材料')

    const ended = {
      ...campaign,
      startsAt: new Date(now - 172_800_000).toISOString(),
      endsAt: new Date(now - 86_400_000).toISOString()
    }
    await act(async () =>
      root.render(
        <SomaCampaignCard
          campaign={ended}
          submissions={[]}
          busy={false}
          onClaim={async () => undefined}
          onSubmit={async () => undefined}
        />
      )
    )
    expect(buttonWithText('活动已结束').disabled).toBe(true)
  })

  it('copies the campaign share text and reports the share channel', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })
    const onShared = vi.fn()

    await act(async () =>
      root.render(
        <SomaCampaignCard
          campaign={campaign}
          submissions={[]}
          busy={false}
          shareUrl="https://soma.restin.top"
          onShared={onShared}
          onClaim={async () => undefined}
          onSubmit={async () => undefined}
        />
      )
    )

    await act(async () => buttonWithText('复制活动文案').click())

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0]?.[0]).toContain('测试集赞活动')
    expect(document.body.textContent).toContain('活动分享文案已复制。')
    expect(onShared).toHaveBeenCalledWith('text')
  })

  it('surfaces campaign clipboard refusal without claiming success', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })

    await act(async () =>
      root.render(
        <SomaCampaignCard
          campaign={campaign}
          submissions={[]}
          busy={false}
          shareUrl="https://soma.restin.top"
          onShared={vi.fn()}
          onClaim={async () => undefined}
          onSubmit={async () => undefined}
        />
      )
    )

    await act(async () => buttonWithText('复制活动文案').click())

    await waitFor(() => expect(document.body.textContent).toContain('无法复制活动分享文案。'))
    expect(document.body.textContent).not.toContain('活动分享文案已复制。')
  })
})
