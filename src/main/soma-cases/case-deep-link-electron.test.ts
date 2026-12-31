import { describe, expect, it, vi } from 'vitest'

import { SOMA_CASE_DEEP_LINK_EVENT_CHANNEL } from '../../shared/soma-case-deep-link'
import {
  createSomaCaseDeepLinkDelivery,
  type SomaCaseDeepLinkDeliveryItem
} from './case-deep-link-delivery'
import {
  createSomaCaseDeepLinkMainBridge,
  registerSomaCaseProtocol,
  type SomaCaseDeepLinkWindow
} from './case-deep-link-electron'

type Send = (channel: string, payload: SomaCaseDeepLinkDeliveryItem) => void

const createWindow = (send: Send) => {
  let destroyed = false
  const window: SomaCaseDeepLinkWindow = {
    isDestroyed: () => destroyed,
    webContents: {
      isDestroyed: () => destroyed,
      send
    }
  }
  return {
    window,
    destroy: () => {
      destroyed = true
    }
  }
}

describe('Soma case deep link Electron bridge', () => {
  it('waits for the renderer handshake and then sends queued links in FIFO order', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const send = vi.fn<Send>()
    const { window } = createWindow(send)
    const showMainWindow = vi.fn(() => window)
    const bridge = createSomaCaseDeepLinkMainBridge({ delivery, showMainWindow })

    delivery.enqueueFromArgv([
      'soma://case/geo-first?version=1.0.0',
      'soma://case/geo-second?version=2.0.0'
    ])

    expect(send).not.toHaveBeenCalled()
    bridge.rendererReady()

    expect(showMainWindow).toHaveBeenCalledTimes(2)
    expect(send.mock.calls.map(([channel, payload]) => [channel, payload.caseId])).toEqual([
      [SOMA_CASE_DEEP_LINK_EVENT_CHANNEL, 'geo-first'],
      [SOMA_CASE_DEEP_LINK_EVENT_CHANNEL, 'geo-second']
    ])
    expect(send.mock.calls[0]?.[1]).toEqual({
      caseId: 'geo-first',
      version: '1.0.0',
      url: 'soma://case/geo-first?version=1.0.0'
    })

    bridge.dispose()
  })

  it('shows the window before a delivery that arrives after the renderer is ready', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const send = vi.fn<Send>()
    const { window } = createWindow(send)
    const calls: string[] = []
    const bridge = createSomaCaseDeepLinkMainBridge({
      delivery,
      showMainWindow: () => {
        calls.push('show')
        return window
      }
    })
    send.mockImplementation(() => calls.push('send'))

    bridge.rendererReady()
    expect(calls).toEqual([])

    delivery.enqueueFromArgv(['soma://case/geo-ready?version=1.0.0'])

    expect(calls).toEqual(['show', 'send'])
    bridge.dispose()
  })

  it('retains an emitted link while the window is unavailable and drains it on the next handshake', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const send = vi.fn<Send>()
    const first = createWindow(send)
    let current = first
    const bridge = createSomaCaseDeepLinkMainBridge({
      delivery,
      showMainWindow: () => current.window
    })

    delivery.enqueueFromArgv(['soma://case/geo-recover?version=1.0.0'])
    first.destroy()
    bridge.rendererReady()

    expect(send).not.toHaveBeenCalled()

    const second = createWindow(send)
    current = second
    bridge.rendererReady()

    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[1]).toMatchObject({
      caseId: 'geo-recover',
      version: '1.0.0'
    })

    bridge.dispose()
  })

  it('does not deliver after disposal', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const send = vi.fn<Send>()
    const { window } = createWindow(send)
    const bridge = createSomaCaseDeepLinkMainBridge({
      delivery,
      showMainWindow: () => window
    })

    bridge.rendererReady()
    bridge.dispose()
    delivery.enqueueFromArgv(['soma://case/geo-after-close?version=1.0.0'])

    expect(send).not.toHaveBeenCalled()
  })
})

describe('Soma case protocol registration', () => {
  it('uses the packaged executable identity directly', () => {
    const setAsDefaultProtocolClient = vi.fn(() => true)

    expect(
      registerSomaCaseProtocol(
        { setAsDefaultProtocolClient },
        {
          packaged: true,
          defaultApp: false,
          execPath: 'C:\\Program Files\\Soma\\soma.exe',
          argv: ['soma.exe', 'soma://case/geo-packaged?version=1.0.0'],
          resolvePath: (path) => path
        }
      )
    ).toBe(true)
    expect(setAsDefaultProtocolClient).toHaveBeenCalledWith('soma')
  })

  it('records the application entry point when Electron runs unpackaged', () => {
    const setAsDefaultProtocolClient = vi.fn(() => true)
    const resolvePath = vi.fn((path: string) => `resolved:${path}`)

    registerSomaCaseProtocol(
      { setAsDefaultProtocolClient },
      {
        packaged: false,
        defaultApp: true,
        execPath: 'C:\\dev\\node_modules\\electron\\electron.exe',
        argv: ['electron.exe', 'out\\main\\index.js', 'soma://case/geo-dev?version=1.0.0'],
        resolvePath
      }
    )

    expect(resolvePath).toHaveBeenCalledWith('out\\main\\index.js')
    expect(setAsDefaultProtocolClient).toHaveBeenCalledWith(
      'soma',
      'C:\\dev\\node_modules\\electron\\electron.exe',
      ['resolved:out\\main\\index.js']
    )
  })

  it('refuses an unpackaged registration without an application entry point', () => {
    const setAsDefaultProtocolClient = vi.fn(() => true)

    expect(
      registerSomaCaseProtocol(
        { setAsDefaultProtocolClient },
        {
          packaged: false,
          defaultApp: true,
          execPath: 'electron.exe',
          argv: ['electron.exe'],
          resolvePath: (path) => path
        }
      )
    ).toBe(false)
    expect(setAsDefaultProtocolClient).not.toHaveBeenCalled()
  })
})
