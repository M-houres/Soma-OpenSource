import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const registry = new Map<string, string>()
let reachable = true

vi.mock('node:child_process', () => ({
  execFile: (
    _file: string,
    arguments_: readonly string[],
    _options: unknown,
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): void => {
    const valueIndex = arguments_.indexOf('/v') + 1
    const name = valueIndex > 0 ? arguments_[valueIndex] : ''
    const value = registry.get(name)
    if (value === undefined) {
      callback(new Error('registry value not found'), '', '')
      return
    }
    callback(null, `    ${name}    REG_SZ    ${value}\r\n`, '')
  }
}))

vi.mock('node:net', () => ({
  default: {
    connect: (): EventEmitter & { destroy: () => void; setTimeout: () => void } => {
      const socket = Object.assign(new EventEmitter(), {
        destroy: vi.fn(),
        setTimeout: vi.fn()
      })
      queueMicrotask(() => {
        if (reachable) socket.emit('connect')
        else socket.emit('error', new Error('connection refused'))
      })
      return socket
    }
  }
}))

const originalPlatform = process.platform
const originalNoProxy = process.env.NO_PROXY
const originalLowerNoProxy = process.env.no_proxy

const setPlatform = (platform: NodeJS.Platform): void => {
  Object.defineProperty(process, 'platform', { configurable: true, value: platform })
}

const load = async () => {
  vi.resetModules()
  return import('./system-proxy')
}

describe('system proxy bypass', () => {
  beforeEach(() => {
    registry.clear()
    reachable = true
    delete process.env.NO_PROXY
    delete process.env.no_proxy
    setPlatform('win32')
  })

  afterEach(() => {
    setPlatform(originalPlatform)
    if (originalNoProxy === undefined) delete process.env.NO_PROXY
    else process.env.NO_PROXY = originalNoProxy
    if (originalLowerNoProxy === undefined) delete process.env.no_proxy
    else process.env.no_proxy = originalLowerNoProxy
  })

  it('does not bypass when WinINET has no enabled static proxy', async () => {
    registry.set('ProxyEnable', '0x0')

    const { shouldBypassSystemProxy, systemProxyDiagnostic } = await load()

    await expect(shouldBypassSystemProxy()).resolves.toBe(false)
    expect(systemProxyDiagnostic()).toEqual({ bypass: false, reason: 'proxy-disabled' })
    expect(process.env.NO_PROXY).toBeUndefined()
  })

  it('keeps PAC evaluation with the platform resolver', async () => {
    registry.set('ProxyEnable', '0x1')
    registry.set('AutoConfigURL', 'https://proxy.example/pac.js')

    const { shouldBypassSystemProxy, systemProxyDiagnostic } = await load()

    await expect(shouldBypassSystemProxy()).resolves.toBe(false)
    expect(systemProxyDiagnostic()).toEqual({ bypass: false, reason: 'pac-configured' })
  })

  it('bypasses a provably unreachable static proxy and restores user no-proxy values', async () => {
    registry.set('ProxyEnable', '0x1')
    registry.set('ProxyServer', '127.0.0.1:9')
    reachable = false
    process.env.NO_PROXY = 'corp.example'
    process.env.no_proxy = 'corp.example'

    const { shouldBypassSystemProxy, systemProxyDiagnostic } = await load()

    await expect(shouldBypassSystemProxy()).resolves.toBe(true)
    expect(systemProxyDiagnostic()).toEqual({ bypass: true, reason: 'proxy-unreachable' })
    expect(process.env.NO_PROXY).toBe('*')
    expect(process.env.no_proxy).toBe('*')
  })

  it('keeps a reachable static proxy', async () => {
    registry.set('ProxyEnable', '0x1')
    registry.set('ProxyServer', 'proxy.example:8080')

    const { shouldBypassSystemProxy, systemProxyDiagnostic } = await load()

    await expect(shouldBypassSystemProxy()).resolves.toBe(false)
    expect(systemProxyDiagnostic()).toEqual({ bypass: false, reason: 'proxy-reachable' })
    expect(process.env.NO_PROXY).toBeUndefined()
  })

  it('never probes registry settings outside Windows', async () => {
    setPlatform('linux')
    registry.set('ProxyEnable', '0x1')

    const { shouldBypassSystemProxy, systemProxyDiagnostic } = await load()

    await expect(shouldBypassSystemProxy()).resolves.toBe(false)
    expect(systemProxyDiagnostic()).toBeUndefined()
  })
})
