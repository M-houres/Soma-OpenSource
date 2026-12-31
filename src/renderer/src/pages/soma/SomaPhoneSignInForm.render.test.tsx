// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import { SomaPhoneSignInForm } from './SomaPhoneSignInForm'

const account = {
  id: '11111111-1111-4111-8111-111111111111',
  phone: '138****8000',
  status: 'active' as const,
  createdAt: '2026-10-01T00:00:00.000Z',
  balance: 100,
  balanceUnit: 'SOMA_POINTS' as const
}

let container: HTMLDivElement
let root: Root
let requestPhoneCode: ReturnType<typeof vi.fn>
let verifyPhoneCode: ReturnType<typeof vi.fn>

const input = (testId: string, value: string): void => {
  const element = container.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`)
  if (!element) throw new Error(`Input not found: ${testId}`)
  fireEvent.change(element, { target: { value } })
}

const button = (testId: string): HTMLButtonElement => {
  const element = container.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)
  if (!element) throw new Error(`Button not found: ${testId}`)
  return element
}

beforeEach(() => {
  initI18n('zh-Hans')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  requestPhoneCode = vi.fn().mockResolvedValue({
    accepted: true,
    expiresInSeconds: 300,
    resendInSeconds: 60
  })
  verifyPhoneCode = vi.fn().mockResolvedValue({
    account,
    isNewUser: false,
    trialPointsGranted: 0
  })
  window.api = {
    somaCommerce: { requestPhoneCode, verifyPhoneCode }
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

describe('SomaPhoneSignInForm', () => {
  it('requests an SMS code and signs in with the verified phone and code', async () => {
    const authenticated = vi.fn()
    await act(async () => root.render(<SomaPhoneSignInForm onAuthenticated={authenticated} />))

    input('soma-login-phone', '13800138000')
    await act(async () => button('soma-login-send-code').click())

    await waitFor(() => expect(requestPhoneCode).toHaveBeenCalledWith('13800138000'))
    expect(container.textContent).toContain('验证码已发送，300 秒内有效。')
    expect(button('soma-login-send-code').disabled).toBe(true)

    input('soma-login-code', '123456')
    await act(async () => button('soma-login-submit').click())

    await waitFor(() =>
      expect(verifyPhoneCode).toHaveBeenCalledWith({
        phone: '13800138000',
        code: '123456'
      })
    )
    expect(authenticated).toHaveBeenCalledWith(
      expect.objectContaining({ account: expect.objectContaining({ phone: '138****8000' }) })
    )
  })

  it('keeps an expired or incorrect code actionable', async () => {
    verifyPhoneCode.mockRejectedValue(new Error('401 Unauthorized'))
    await act(async () => root.render(<SomaPhoneSignInForm onAuthenticated={vi.fn()} />))

    input('soma-login-phone', '13800138000')
    input('soma-login-code', '000000')
    await act(async () => button('soma-login-submit').click())

    await waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        '验证码错误或已过期，请重新获取验证码后重试。'
      )
    )
  })

  it('distinguishes a missing SMS provider from a network failure', async () => {
    requestPhoneCode.mockRejectedValue({
      code: 'soma-commerce-sms-not-configured',
      message: 'sms_not_configured'
    })
    await act(async () => root.render(<SomaPhoneSignInForm onAuthenticated={vi.fn()} />))

    input('soma-login-phone', '13800138000')
    await act(async () => button('soma-login-send-code').click())

    await waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        '短信登录暂未开通，请联系管理员。'
      )
    )
  })

  it('reads the stable error code sent through the IPC boundary', async () => {
    verifyPhoneCode.mockRejectedValue({
      code: 'soma-commerce-invalid-code',
      message: 'Invalid verification code.'
    })
    await act(async () => root.render(<SomaPhoneSignInForm onAuthenticated={vi.fn()} />))

    input('soma-login-phone', '13800138000')
    input('soma-login-code', '000000')
    await act(async () => button('soma-login-submit').click())

    await waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        '验证码错误或已过期，请重新获取验证码后重试。'
      )
    )
  })

  it('maps the coded rate limit to the resend guidance', async () => {
    requestPhoneCode.mockRejectedValue({
      code: 'soma-commerce-rate-limited',
      message: 'Too many requests.'
    })
    await act(async () => root.render(<SomaPhoneSignInForm onAuthenticated={vi.fn()} />))

    input('soma-login-phone', '13800138000')
    await act(async () => button('soma-login-send-code').click())

    await waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        '验证码请求次数过多，请稍后再试。'
      )
    )
  })

  it('surfaces rate limiting without presenting it as a bad code', async () => {
    requestPhoneCode.mockRejectedValue(new Error('429 Too many requests'))
    await act(async () => root.render(<SomaPhoneSignInForm onAuthenticated={vi.fn()} />))

    input('soma-login-phone', '13800138000')
    await act(async () => button('soma-login-send-code').click())

    await waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        '验证码请求次数过多，请稍后再试。'
      )
    )
  })
})
