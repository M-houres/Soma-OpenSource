// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import { SomaRedemptionCodeDialog } from './SomaRedemptionCodeDialog'

let container: HTMLDivElement
let root: Root

const render = async (): Promise<void> => {
  await act(async () =>
    root.render(<SomaRedemptionCodeDialog open onOpenChange={() => undefined} />)
  )
}

describe('SomaRedemptionCodeDialog', () => {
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

  it('submits a normalized code and displays only the server-returned points and balance', async () => {
    const redeemCode = vi.fn().mockResolvedValue({
      redemptionId: '11111111-1111-4111-8111-111111111111',
      code: 'SOMA-2026',
      name: '运营活动兑换码',
      pointsGranted: 345,
      balance: 1200
    })
    window.api = {
      somaCommerce: { redeemCode }
    } as unknown as typeof window.api

    await render()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="兑换码"]')
    expect(input).not.toBeNull()
    await act(async () => {
      fireEvent.change(input!, { target: { value: ' soma-2026 ' } })
    })
    const submit = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent === '兑换'
    )
    expect(submit).toBeDefined()
    await act(async () => submit?.click())

    await waitFor(() => expect(document.body.textContent).toContain('兑换成功'))
    expect(redeemCode).toHaveBeenCalledWith('SOMA-2026')
    expect(document.body.textContent).toContain('345 点已到账。')
    expect(document.body.textContent).toContain('当前余额：1,200 点')
  })

  it('keeps the dialog usable and reports an invalid-code failure', async () => {
    const redeemCode = vi.fn().mockRejectedValue(new Error('redemption code is invalid'))
    window.api = {
      somaCommerce: { redeemCode }
    } as unknown as typeof window.api

    await render()
    const input = document.querySelector<HTMLInputElement>('input[aria-label="兑换码"]')
    await act(async () => {
      fireEvent.change(input!, { target: { value: 'BADCODE' } })
    })
    const submit = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent === '兑换'
    )
    await act(async () => submit?.click())

    await waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull())
    expect(document.body.textContent).not.toContain('兑换成功')
    expect(input?.disabled).toBe(false)
  })
})
