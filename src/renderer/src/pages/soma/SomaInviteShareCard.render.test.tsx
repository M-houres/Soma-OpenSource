// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type { SomaCommerceInviteCode } from '../../../../shared/soma-commerce'

vi.mock('qrcode.react', () => ({
  QRCodeCanvas: () => <canvas data-testid="invite-qr" />,
  QRCodeSVG: () => <svg data-testid="invite-qr-svg" />
}))

import { SomaInviteShareCard } from './SomaInviteShareCard'

const invite: SomaCommerceInviteCode = {
  code: 'SOMA-ABC123',
  inviteUrl: 'https://soma.restin.top/invite.html?code=SOMA-ABC123',
  inviteeRewardPoints: 100,
  inviterRewardPoints: 200,
  startsAt: '2026-10-01T00:00:00.000Z',
  redeemedCount: 2,
  shareText: '加入 Soma，注册后输入邀请码 SOMA-ABC123，双方各得点数。'
}

let container: HTMLDivElement
let root: Root
let writeText: ReturnType<typeof vi.fn>

const buttonWithText = (text: string): HTMLButtonElement => {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
    candidate.textContent?.includes(text)
  )
  if (!button) throw new Error(`Button not found: ${text}`)
  return button
}

describe('SomaInviteShareCard', () => {
  beforeEach(() => {
    initI18n('zh-Hans')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('copies the tracked invite URL rather than only the code', async () => {
    const onShared = vi.fn()
    await act(async () => root.render(<SomaInviteShareCard invite={invite} onShared={onShared} />))

    await act(async () => buttonWithText('复制邀请链接').click())

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(invite.inviteUrl))
    expect(document.body.textContent).toContain('邀请链接已复制。')
    expect(document.querySelector('[data-testid="invite-qr"]')).toBeTruthy()
    expect(onShared).toHaveBeenCalledWith('link')
  })

  it('copies the full share text without pretending a link exists', async () => {
    const onShared = vi.fn()
    await act(async () =>
      root.render(
        <SomaInviteShareCard invite={{ ...invite, inviteUrl: null }} onShared={onShared} />
      )
    )

    expect(document.body.textContent).toContain('尚未配置官网地址，因此只能分享邀请码。')
    expect(buttonWithText('下载邀请海报').disabled).toBe(true)

    await act(async () => buttonWithText('复制分享文本').click())
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(invite.shareText))
    expect(onShared).toHaveBeenCalledWith('text')
  })

  it('surfaces clipboard refusal without claiming success', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    await act(async () => root.render(<SomaInviteShareCard invite={invite} />))

    await act(async () => buttonWithText('复制邀请链接').click())

    await waitFor(() => expect(document.body.textContent).toContain('无法复制邀请链接。'))
    expect(document.body.textContent).not.toContain('邀请链接已复制。')
  })
})
