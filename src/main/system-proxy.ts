import { execFile } from 'node:child_process'
import net from 'node:net'

// A stale WinINET proxy is common on developer and research machines: a VPN client or local proxy
// was uninstalled, but HKCU still points at 127.0.0.1:<closed port>. PowerShell, Python's urllib, and
// git then fail every outbound request before a Skill gets a chance to run. Probe the configured
// endpoint cheaply and, when it is unreachable, tell child processes to connect directly.
const PROXY_REGISTRY_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
const PROBE_TIMEOUT_MS = 300
const CACHE_TTL_MS = 60_000

type ProbeResult = { bypass: boolean; reason: string }

let cached: { at: number; result: ProbeResult } | undefined
const originalNoProxy = {
  upper: process.env.NO_PROXY,
  lower: process.env.no_proxy
}

const registryValue = (name: string): Promise<string | undefined> =>
  new Promise((resolve) => {
    execFile(
      'reg.exe',
      ['query', PROXY_REGISTRY_KEY, '/v', name],
      { windowsHide: true, timeout: 2_000, encoding: 'utf8' },
      (error, stdout) => {
        if (error) {
          resolve(undefined)
          return
        }
        const match = stdout.match(new RegExp(`^\\s*${name}\\s+REG_(?:SZ|DWORD)\\s+(.+)$`, 'mi'))
        resolve(match?.[1]?.trim())
      }
    )
  })

const proxyEndpoint = (server: string): { host: string; port: number } | undefined => {
  const entries = server
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const candidate =
    entries.find((entry) => /^https?=/i.test(entry)) ??
    entries.find((entry) => !entry.includes('=')) ??
    entries[0]
  if (!candidate) return undefined
  const endpoint = candidate.includes('=') ? candidate.slice(candidate.indexOf('=') + 1) : candidate
  const match = endpoint.match(/^(?:\[([^\]]+)\]|([^:]+))(?::(\d+))?$/)
  if (!match) return undefined
  const host = match[1] ?? match[2]
  const port = match[3] ? Number(match[3]) : 80
  return host && Number.isInteger(port) && port > 0 && port <= 65_535 ? { host, port } : undefined
}

const canConnect = (host: string, port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect({ host, port })
    let settled = false
    const finish = (reachable: boolean): void => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(reachable)
    }
    socket.setTimeout(PROBE_TIMEOUT_MS, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })

const probeSystemProxy = async (): Promise<ProbeResult> => {
  if (process.platform !== 'win32') return { bypass: false, reason: 'not-windows' }
  const enabled = await registryValue('ProxyEnable')
  if (!enabled || !/0x0*1$/i.test(enabled)) return { bypass: false, reason: 'proxy-disabled' }
  // A PAC script is evaluated by the platform resolver; we cannot prove it dead without executing it.
  if (await registryValue('AutoConfigURL')) return { bypass: false, reason: 'pac-configured' }
  const server = await registryValue('ProxyServer')
  const endpoint = server ? proxyEndpoint(server) : undefined
  if (!endpoint) return { bypass: false, reason: 'no-static-endpoint' }
  const reachable = await canConnect(endpoint.host, endpoint.port)
  return reachable
    ? { bypass: false, reason: 'proxy-reachable' }
    : { bypass: true, reason: 'proxy-unreachable' }
}

export const shouldBypassSystemProxy = async (): Promise<boolean> => {
  if (process.platform !== 'win32') return false
  if (!cached || Date.now() - cached.at >= CACHE_TTL_MS) {
    cached = { at: Date.now(), result: await probeSystemProxy() }
  }
  const bypass = cached.result.bypass
  if (bypass) {
    process.env.NO_PROXY = '*'
    process.env.no_proxy = '*'
  } else if (process.env.NO_PROXY === '*' || process.env.no_proxy === '*') {
    // Restore a user-supplied value if the proxy becomes reachable again; otherwise leave it absent.
    if (originalNoProxy.upper === undefined) delete process.env.NO_PROXY
    else process.env.NO_PROXY = originalNoProxy.upper
    if (originalNoProxy.lower === undefined) delete process.env.no_proxy
    else process.env.no_proxy = originalNoProxy.lower
  }
  return bypass
}

export const systemProxyDiagnostic = (): ProbeResult | undefined => cached?.result
