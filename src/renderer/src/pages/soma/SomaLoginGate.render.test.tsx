// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type { SomaCommerceStatus } from '../../../../shared/soma-commerce'
import { SomaLoginDialog, SomaLoginGate } from './SomaLoginGate'

const signedOutStatus: SomaCommerceStatus = {
  configured: true,
  reachable: true,
  authenticated: false
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  initI18n('zh-Hans')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.api = {
    somaCommerce: {
      requestPhoneCode: vi.fn(),
      verifyPhoneCode: vi.fn(),
      startWechatLogin: vi.fn(),
      pollWechatLogin: vi.fn(),
      requestWechatBindingCode: vi.fn(),
      completeWechatBinding: vi.fn()
    }
  } as unknown as Window['api']
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

const query = <T extends Element>(selector: string): T | null => document.querySelector<T>(selector)

describe('SomaLoginGate', () => {
  it('renders a compact signed-out state without taking over the workspace', async () => {
    const onSignIn = vi.fn()
    await act(async () =>
      root.render(
        <SomaLoginGate
          phase="signed-out"
          status={signedOutStatus}
          onSignIn={onSignIn}
          onRetry={vi.fn()}
        />
      )
    )

    const state = query<HTMLElement>('[data-testid="soma-signed-out-state"]')
    expect(state).not.toBeNull()
    expect(state?.className).not.toContain('min-h-svh')
    expect(state?.textContent).toContain('只有发送消息、打开案例或使用账号功能时才需要登录。')

    await act(async () =>
      [...(state?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
        .find((button) => button.textContent?.includes('登录'))
        ?.click()
    )
    expect(onSignIn).toHaveBeenCalledOnce()
  })

  it('renders the sign-in modal at the intended desktop size with phone access only', async () => {
    await act(async () =>
      root.render(
        <SomaLoginDialog
          open
          onOpenChange={vi.fn()}
          phase="signed-out"
          status={signedOutStatus}
          onRetry={vi.fn()}
          onSignedIn={vi.fn()}
        />
      )
    )

    await waitFor(() => expect(query('[data-testid="soma-login-dialog"]')).not.toBeNull())
    const dialog = query<HTMLElement>('[data-testid="soma-login-dialog"]')
    expect(dialog?.className).toContain('w-[min(94vw,760px)]')
    expect(dialog?.className).toContain('sm:h-[520px]')
    expect(query('[data-testid="soma-login-phone"]')).not.toBeNull()
    expect(query('[data-testid="soma-login-wechat"]')).toBeNull()
  })

  it('requires the agreement before the phone verification form can submit', async () => {
    await act(async () =>
      root.render(
        <SomaLoginDialog
          open
          onOpenChange={vi.fn()}
          phase="signed-out"
          status={signedOutStatus}
          onRetry={vi.fn()}
          onSignedIn={vi.fn()}
        />
      )
    )

    const phone = query<HTMLInputElement>('[data-testid="soma-login-phone"]')
    const code = query<HTMLInputElement>('[data-testid="soma-login-code"]')
    const submit = query<HTMLButtonElement>('[data-testid="soma-login-submit"]')
    const terms = query<HTMLInputElement>('[data-testid="soma-login-terms"]')
    expect(phone).not.toBeNull()
    expect(code).not.toBeNull()
    expect(submit).not.toBeNull()
    expect(terms).not.toBeNull()
    expect(document.body.textContent).not.toContain('Read and accept the terms to continue.')

    await act(async () => {
      fireEvent.change(phone!, { target: { value: '13800138000' } })
      fireEvent.change(code!, { target: { value: '123456' } })
    })
    expect(submit?.disabled).toBe(true)

    await act(async () => fireEvent.click(terms!))
    expect(submit?.disabled).toBe(false)
  })

  it('closes with Escape while leaving the underlying page mounted', async () => {
    const onOpenChange = vi.fn()
    await act(async () =>
      root.render(
        <SomaLoginDialog
          open
          onOpenChange={onOpenChange}
          phase="signed-out"
          status={signedOutStatus}
          onRetry={vi.fn()}
          onSignedIn={vi.fn()}
        />
      )
    )

    expect(query('[data-testid="soma-login-dialog"]')).not.toBeNull()
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('reports an unavailable account service and offers retry', async () => {
    const onRetry = vi.fn()
    await act(async () =>
      root.render(
        <SomaLoginDialog
          open
          onOpenChange={vi.fn()}
          phase="unavailable"
          onRetry={onRetry}
          onSignedIn={vi.fn()}
        />
      )
    )

    expect(query('[data-testid="soma-login-phone"]')).toBeNull()
    expect(document.body.textContent).toContain('账号服务不可用')
    const retry = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (candidate) => candidate.textContent?.includes('重试')
    )
    await act(async () => retry?.click())
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
