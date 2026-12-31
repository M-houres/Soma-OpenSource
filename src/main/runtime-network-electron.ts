import { session } from 'electron'
import { configureRuntimeNetwork } from './runtime-network'
import { netFetchStandard, netFetchWithManualRedirect } from './network-fetch-electron'
import { shouldBypassSystemProxy } from './system-proxy'

export async function installElectronNetwork(): Promise<void> {
  configureRuntimeNetwork({
    fetch: netFetchStandard,
    fetchWithManualRedirect: netFetchWithManualRedirect,
    resolveProxy: (url) => session.defaultSession.resolveProxy(url),
    setProxy: (config) => session.defaultSession.setProxy(config)
  })
  // net.fetch honors Chromium's system proxy before any settings document is loaded. If WinINET
  // still points at an uninstalled VPN/client, the first runtime-manifest request would fail before
  // the user can open Settings. Use Chromium's direct mode for that one provably-dead static proxy;
  // reachable proxies and PAC scripts keep their normal system behavior.
  if (await shouldBypassSystemProxy()) {
    await session.defaultSession.setProxy({ mode: 'direct' })
  }
}
