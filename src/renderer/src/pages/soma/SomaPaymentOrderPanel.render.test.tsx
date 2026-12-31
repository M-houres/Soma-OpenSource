// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type { SomaCommerceOrder } from '../../../../shared/soma-commerce'

import { SomaPaymentOrderPanel } from './SomaPaymentOrderPanel'

const order: SomaCommerceOrder = {
  id: '11111111-1111-4111-8111-111111111111',
  orderNo: 'SO20261031TEST0001',
  kind: 'credit_package',
  status: 'payment_created',
  amountCents: 2900,
  currency: 'CNY',
  createdAt: '2026-10-31T00:00:00.000Z',
  payPayload: { codeUrl: 'weixin://wxpay/bizpayurl?pr=soma-test' }
}

let container: HTMLDivElement
let root: Root
let getOrder: ReturnType<typeof vi.fn>

describe('SomaPaymentOrderPanel localization', () => {
  beforeEach(() => {
    initI18n('en')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    getOrder = vi.fn().mockResolvedValue({
      ...order,
      status: 'paid',
      paidAt: '2026-10-31T00:01:00.000Z'
    })
    window.api = {
      somaCommerce: { getOrder }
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

  it('uses English order, payment, and server-confirmation copy without CJK text', async () => {
    const onPaid = vi.fn()
    await act(async () => root.render(<SomaPaymentOrderPanel order={order} onPaid={onPaid} />))

    expect(container.textContent).toContain('Order SO20261031TEST0001')
    expect(container.textContent).toContain('Payment created, awaiting confirmation · ¥29.00')
    expect(container.textContent).toContain('Scan with WeChat to pay.')
    expect(container.querySelector('svg[role="img"]')).not.toBeNull()

    const refresh = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('Refresh status')
    )
    expect(refresh).toBeDefined()
    await act(async () => refresh?.click())

    await waitFor(() => expect(container.textContent).toContain('Paid · ¥29.00'))
    expect(container.textContent).toContain('The operations service confirmed payment.')
    expect(onPaid).toHaveBeenCalledWith(expect.objectContaining({ status: 'paid' }))
    expect(container.textContent).not.toMatch(/[\u3400-\u9fff]/u)
  })

  it('hides an expired QR code but still reconciles a late confirmed payment', async () => {
    const onPaid = vi.fn()
    const expired: SomaCommerceOrder = {
      ...order,
      status: 'expired',
      expiresAt: new Date().toISOString()
    }
    getOrder.mockResolvedValue({
      ...expired,
      status: 'paid',
      paidAt: '2026-10-31T00:02:00.000Z'
    })

    await act(async () => root.render(<SomaPaymentOrderPanel order={expired} onPaid={onPaid} />))

    expect(container.querySelector('svg[role="img"]')).toBeNull()
    const refresh = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('Refresh status')
    )
    expect(refresh?.disabled).toBe(false)
    await act(async () => refresh?.click())

    await waitFor(() => expect(container.textContent).toContain('Paid · ¥29.00'))
    expect(onPaid).toHaveBeenCalledWith(expect.objectContaining({ status: 'paid' }))
  })
})
