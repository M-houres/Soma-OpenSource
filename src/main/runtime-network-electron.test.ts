import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  setProxy: vi.fn().mockResolvedValue(undefined),
  resolveProxy: vi.fn().mockResolvedValue('DIRECT'),
  shouldBypassSystemProxy: vi.fn()
}))

vi.mock('electron', () => ({
  net: {},
  session: {
    defaultSession: {
      resolveProxy: mocks.resolveProxy,
      setProxy: mocks.setProxy
    }
  }
}))

vi.mock('./system-proxy', () => ({
  shouldBypassSystemProxy: mocks.shouldBypassSystemProxy
}))

beforeEach(() => {
  vi.resetModules()
  mocks.setProxy.mockClear()
  mocks.shouldBypassSystemProxy.mockReset()
})

describe('installElectronNetwork', () => {
  it('switches Chromium to direct mode when the system proxy is provably dead', async () => {
    mocks.shouldBypassSystemProxy.mockResolvedValue(true)
    const { installElectronNetwork } = await import('./runtime-network-electron')

    await installElectronNetwork()

    expect(mocks.setProxy).toHaveBeenCalledTimes(1)
    expect(mocks.setProxy).toHaveBeenCalledWith({ mode: 'direct' })
  })

  it('preserves a reachable system proxy', async () => {
    mocks.shouldBypassSystemProxy.mockResolvedValue(false)
    const { installElectronNetwork } = await import('./runtime-network-electron')

    await installElectronNetwork()

    expect(mocks.setProxy).not.toHaveBeenCalled()
  })
})
