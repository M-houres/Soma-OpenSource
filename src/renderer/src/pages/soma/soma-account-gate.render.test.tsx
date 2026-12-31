// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SomaCommerceLoginResult, SomaCommerceStatus } from '../../../../shared/soma-commerce'
import { SomaAccountGateProvider } from './soma-account-gate'
import { useSomaAccountGate } from './soma-account-gate-context'

const dialogs = vi.hoisted(() => ({
  login: {
    open: false,
    onOpenChange: (open: boolean): void => {
      void open
    },
    onSignedIn: undefined as ((result: SomaCommerceLoginResult) => void | Promise<void>) | undefined
  },
  account: {
    open: false,
    onOpenChange: (open: boolean): void => {
      void open
    }
  },
  announcements: {
    open: false,
    authenticated: false,
    autoPopupSuppressed: false,
    onOpenChange: (open: boolean): void => {
      void open
    }
  },
  wechat: {
    open: false,
    onOpenChange: (open: boolean): void => {
      void open
    }
  }
}))

vi.mock('./SomaAccountDialog', () => ({
  SomaAccountDialog: (props: { open: boolean; onOpenChange: (open: boolean) => void }) => {
    dialogs.account.open = props.open
    dialogs.account.onOpenChange = props.onOpenChange
    return null
  }
}))

vi.mock('./SomaLoginGate', () => ({
  SomaLoginDialog: (props: {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSignedIn: (result: SomaCommerceLoginResult) => void | Promise<void>
  }) => {
    dialogs.login.open = props.open
    dialogs.login.onOpenChange = props.onOpenChange
    dialogs.login.onSignedIn = props.onSignedIn
    return null
  }
}))

vi.mock('./SomaAnnouncementsDialog', () => ({
  SomaAnnouncementsDialog: (props: {
    open: boolean
    authenticated: boolean
    autoPopupSuppressed: boolean
    onOpenChange: (open: boolean) => void
  }) => {
    dialogs.announcements.open = props.open
    dialogs.announcements.authenticated = props.authenticated
    dialogs.announcements.autoPopupSuppressed = props.autoPopupSuppressed
    dialogs.announcements.onOpenChange = props.onOpenChange
    return null
  }
}))

vi.mock('./SomaWechatGroupDialog', () => ({
  SomaWechatGroupDialog: (props: { open: boolean; onOpenChange: (open: boolean) => void }) => {
    dialogs.wechat.open = props.open
    dialogs.wechat.onOpenChange = props.onOpenChange
    return null
  }
}))

const authenticatedStatus: SomaCommerceStatus = {
  configured: true,
  reachable: true,
  authenticated: true,
  account: {
    id: '11111111-1111-4111-8111-111111111111',
    phone: '138****8000',
    status: 'active',
    createdAt: '2026-10-01T00:00:00.000Z',
    balance: 100,
    balanceUnit: 'SOMA_POINTS'
  }
}

const loginResult: SomaCommerceLoginResult = {
  account: authenticatedStatus.account!,
  isNewUser: false,
  trialPointsGranted: 0
}

let container: HTMLDivElement
let root: Root

const Probe = ({
  resultRef,
  onAuthenticated
}: {
  resultRef: { current: boolean | undefined }
  onAuthenticated?: () => void
}): React.JSX.Element => {
  const { ensureAuthenticated, openAccount, openAnnouncements, openWechatGroup } =
    useSomaAccountGate()
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          resultRef.current = ensureAuthenticated(onAuthenticated)
        }}
      >
        Continue
      </button>
      <button type="button" onClick={() => openAccount()}>
        Open account
      </button>
      <button type="button" onClick={() => openAnnouncements()}>
        Open announcements
      </button>
      <button type="button" onClick={() => openWechatGroup()}>
        Open WeChat group
      </button>
    </div>
  )
}

const renderGate = async (
  phase: 'authenticated' | 'signed-out',
  resultRef: { current?: boolean },
  onAuthenticated?: () => void,
  refresh: () => Promise<void> = async () => undefined
): Promise<void> => {
  await act(async () => {
    root.render(
      <SomaAccountGateProvider phase={phase} refresh={refresh}>
        <Probe
          resultRef={resultRef as { current: boolean | undefined }}
          onAuthenticated={onAuthenticated}
        />
      </SomaAccountGateProvider>
    )
  })
}

const click = async (label: string): Promise<void> => {
  await act(async () =>
    [...container.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === label)
      ?.click()
  )
}

describe('SomaAccountGateProvider', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    dialogs.login.open = false
    dialogs.login.onSignedIn = undefined
    dialogs.account.open = false
    dialogs.announcements.open = false
    dialogs.announcements.authenticated = false
    dialogs.announcements.autoPopupSuppressed = false
    dialogs.wechat.open = false
    window.api = { somaCommerce: {} } as unknown as typeof window.api
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
  })

  it('lets an authenticated action continue without opening either modal', async () => {
    const resultRef: { current?: boolean } = {}
    await renderGate('authenticated', resultRef)

    await click('Continue')

    expect(resultRef.current).toBe(true)
    expect(dialogs.login.open).toBe(false)
    expect(dialogs.account.open).toBe(false)
  })

  it('opens the sign-in modal, not the account center, for an account-backed action', async () => {
    const resultRef: { current?: boolean } = {}
    await renderGate('signed-out', resultRef)

    await click('Continue')

    expect(resultRef.current).toBe(false)
    expect(dialogs.login.open).toBe(true)
    expect(dialogs.account.open).toBe(false)
  })

  it('closes sign-in, refreshes the account, and resumes the original intent', async () => {
    const resultRef: { current?: boolean } = {}
    const onAuthenticated = vi.fn()
    const refresh = vi.fn(async () => undefined)
    await renderGate('signed-out', resultRef, onAuthenticated, refresh)

    await click('Continue')
    await act(async () => dialogs.login.onSignedIn?.(loginResult))

    expect(dialogs.login.open).toBe(false)
    expect(refresh).toHaveBeenCalledOnce()
    await act(async () => undefined)
    expect(onAuthenticated).toHaveBeenCalledTimes(1)
    expect(dialogs.account.open).toBe(false)
  })

  it('resumes a pending action when the background account check finishes signed in', async () => {
    const resultRef: { current?: boolean } = {}
    const onAuthenticated = vi.fn()
    await renderGate('signed-out', resultRef, onAuthenticated)
    await click('Continue')
    expect(dialogs.login.open).toBe(true)

    await act(async () =>
      root.render(
        <SomaAccountGateProvider phase="authenticated" refresh={async () => undefined}>
          <Probe
            resultRef={resultRef as { current: boolean | undefined }}
            onAuthenticated={onAuthenticated}
          />
        </SomaAccountGateProvider>
      )
    )
    await act(async () => undefined)

    expect(dialogs.login.open).toBe(false)
    expect(onAuthenticated).toHaveBeenCalledOnce()
  })

  it('opens account after sign-in when the user originally chose My account', async () => {
    const resultRef: { current?: boolean } = {}
    await renderGate('signed-out', resultRef)

    await click('Open account')
    expect(dialogs.login.open).toBe(true)
    expect(dialogs.account.open).toBe(false)

    await act(async () => dialogs.login.onSignedIn?.(loginResult))
    await act(async () => undefined)

    expect(dialogs.login.open).toBe(false)
    expect(dialogs.account.open).toBe(true)
  })

  it('opens the WeChat group dialog for signed-out visitors', async () => {
    const resultRef: { current?: boolean } = {}
    await renderGate('signed-out', resultRef)

    await click('Open WeChat group')

    expect(dialogs.wechat.open).toBe(true)
    expect(dialogs.login.open).toBe(false)
  })

  it('drops the pending intent when the user closes sign-in', async () => {
    const resultRef: { current?: boolean } = {}
    const onAuthenticated = vi.fn()
    await renderGate('signed-out', resultRef, onAuthenticated)

    await click('Continue')
    await act(async () => dialogs.login.onOpenChange(false))
    expect(dialogs.login.open).toBe(false)

    await act(async () => dialogs.login.onSignedIn?.(loginResult))
    await act(async () => undefined)
    expect(onAuthenticated).not.toHaveBeenCalled()
  })

  it('lets the announcement center own automatic delivery after authentication', async () => {
    const resultRef: { current?: boolean } = {}

    await renderGate('authenticated', resultRef)

    expect(dialogs.announcements.authenticated).toBe(true)
    expect(dialogs.announcements.open).toBe(false)
    expect(dialogs.announcements.autoPopupSuppressed).toBe(false)
  })

  it('opens the announcement board through the account menu action', async () => {
    const resultRef: { current?: boolean } = {}
    await renderGate('authenticated', resultRef)

    await click('Open announcements')

    expect(dialogs.announcements.open).toBe(true)
  })

  it('suppresses automatic announcements while another account surface is open', async () => {
    const resultRef: { current?: boolean } = {}
    await renderGate('authenticated', resultRef)

    await click('Open account')

    expect(dialogs.account.open).toBe(true)
    expect(dialogs.announcements.autoPopupSuppressed).toBe(true)
  })
})
