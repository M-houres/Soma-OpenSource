// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import { SomaWechatGroupDialog } from './SomaWechatGroupDialog'

let container: HTMLDivElement
let root: Root

const render = async (props: {
  qrUrl?: string | null
  groupName?: string | null
  note?: string | null
}): Promise<void> => {
  await act(async () =>
    root.render(<SomaWechatGroupDialog open onOpenChange={() => undefined} {...props} />)
  )
}

describe('SomaWechatGroupDialog', () => {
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

  it('shows the operator-configured group name, QR code, and note', async () => {
    await render({
      qrUrl: 'https://cdn.soma.test/wechat-group.png',
      groupName: 'Soma 用户交流群',
      note: '扫码加入微信群，遇到问题也可以在群里反馈。'
    })

    expect(document.body.textContent).toContain('Soma 用户交流群')
    expect(document.body.textContent).toContain('使用微信扫码加入群聊。')
    expect(document.body.textContent).toContain('扫码加入微信群，遇到问题也可以在群里反馈。')
    const image = document.querySelector('img')
    expect(image?.getAttribute('src')).toBe('https://cdn.soma.test/wechat-group.png')
    expect(image?.getAttribute('alt')).toBe('微信群二维码')
  })

  it('shows a configuration notice when the QR URL is missing or unsafe', async () => {
    await render({ qrUrl: 'javascript:alert(1)', groupName: 'Soma 用户交流群' })

    expect(document.querySelector('img')).toBeNull()
    expect(document.body.textContent).toContain('Soma 用户交流群')
    expect(document.body.textContent).toContain('微信群二维码暂未配置，请稍后重试。')
    expect(document.body.textContent).not.toContain('使用微信扫码加入群聊。')
  })

  it('replaces the scan prompt with an actionable retry when the image fails', async () => {
    await render({ qrUrl: 'https://cdn.soma.test/wechat-group.png' })

    await act(async () => {
      document.querySelector('img')?.dispatchEvent(new Event('error'))
    })

    expect(document.body.textContent).toContain('微信群二维码加载失败，请稍后重试。')
    expect(document.body.textContent).not.toContain('使用微信扫码加入群聊。')
    const retry = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === '重试'
    )
    expect(retry).toBeDefined()

    await act(async () => retry?.click())

    expect(document.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.soma.test/wechat-group.png'
    )
    expect(document.body.textContent).toContain('使用微信扫码加入群聊。')
  })
})
