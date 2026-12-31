// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import type { SomaCommerceAccount } from '../../../../shared/soma-commerce'
import { SomaAccountGateContext, type SomaAccountGateValue } from './soma-account-gate-context'
import { SomaAccountMenu } from './SomaAccountMenu'

const account: SomaCommerceAccount = {
  id: '11111111-1111-4111-8111-111111111111',
  phone: '138****8000',
  status: 'active',
  createdAt: '2026-10-01T00:00:00.000Z',
  balance: 1200,
  balanceUnit: 'SOMA_POINTS'
}

const gateValue = (announcements: SomaAccountGateValue['announcements']): SomaAccountGateValue => ({
  phase: 'authenticated',
  announcements,
  ensureAuthenticated: () => true,
  openAccount: vi.fn(),
  openActivityCenter: vi.fn(),
  openAnnouncements: vi.fn(),
  openNewUserGuide: vi.fn(),
  openRedemptionCode: vi.fn(),
  openWechatGroup: vi.fn(),
  refreshStatus: async () => undefined
})

let container: HTMLDivElement
let root: Root

describe('SomaAccountMenu service states', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    initI18n('en')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    delete (window as { api?: Window['api'] }).api
  })

  it('surfaces announcement load failures and hides a closed top-up action', async () => {
    const listPackages = vi.fn().mockResolvedValue([])
    window.api = {
      somaCommerce: { listPackages }
    } as unknown as Window['api']

    await act(async () =>
      root.render(
        <SomaAccountGateContext.Provider value={gateValue({ unreadCount: 0, state: 'error' })}>
          <SomaAccountMenu
            account={account}
            onLogout={async () => undefined}
            logoutPending={false}
          />
        </SomaAccountGateContext.Provider>
      )
    )

    const button = container.querySelector<HTMLButtonElement>('[data-soma-account-button="true"]')
    expect(
      container.querySelector('[data-testid="soma-account-announcement-warning"]')
    ).not.toBeNull()
    await act(async () => button?.click())

    const popover = await waitFor(() => {
      const element = document.body.querySelector<HTMLElement>(
        '[data-testid="soma-account-popover"]'
      )
      expect(element).not.toBeNull()
      return element!
    })
    expect(listPackages).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(popover.textContent).toContain('Top-up is not open yet'))
    expect(popover.textContent).toContain('Could not load · Open to retry')
    expect(popover.textContent).not.toContain('Point top-up')
  })
})
