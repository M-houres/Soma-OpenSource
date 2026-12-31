import {
  SOMA_CASE_DEEP_LINK_EVENT_CHANNEL,
  SOMA_CASE_PROTOCOL
} from '../../shared/soma-case-deep-link'
import type {
  SomaCaseDeepLinkDelivery,
  SomaCaseDeepLinkDeliveryItem
} from './case-deep-link-delivery'

export type SomaCaseDeepLinkWindow = Readonly<{
  isDestroyed(): boolean
  webContents: Readonly<{
    isDestroyed?(): boolean
    send(channel: string, payload: SomaCaseDeepLinkDeliveryItem): void
  }>
}>

export type SomaCaseDeepLinkMainBridgeLog = Readonly<{
  warn(message: string, details?: Readonly<Record<string, unknown>>): void
}>

export type SomaCaseDeepLinkMainBridge = Readonly<{
  rendererReady(): void
  dispose(): void
}>

export type SomaCaseDeepLinkMainBridgeOptions = Readonly<{
  delivery: SomaCaseDeepLinkDelivery
  showMainWindow: () => SomaCaseDeepLinkWindow | undefined
  log?: SomaCaseDeepLinkMainBridgeLog
}>

const hasLiveWebContents = (window: SomaCaseDeepLinkWindow): boolean =>
  !window.isDestroyed() && (window.webContents.isDestroyed?.() ?? false) === false

// The FIFO queue only knows whether a renderer handshake arrived. This adapter owns the second
// half: a window must still be alive when the item is emitted. Failed sends stay in a per-URL retry
// map so a renderer reload can drain them on the next handshake instead of silently dropping the
// deep link.
export const createSomaCaseDeepLinkMainBridge = ({
  delivery,
  showMainWindow,
  log
}: SomaCaseDeepLinkMainBridgeOptions): SomaCaseDeepLinkMainBridge => {
  const deferred = new Map<string, SomaCaseDeepLinkDeliveryItem>()
  let disposed = false

  const attempt = (item: SomaCaseDeepLinkDeliveryItem): boolean => {
    if (disposed) return false

    let window: SomaCaseDeepLinkWindow | undefined
    try {
      window = showMainWindow()
    } catch (error) {
      deferred.set(item.url, item)
      log?.warn('Soma case deep link could not reveal the main window', {
        caseId: item.caseId,
        version: item.version,
        error: error instanceof Error ? error.message : String(error)
      })
      return false
    }

    if (!window || !hasLiveWebContents(window)) {
      deferred.set(item.url, item)
      return false
    }

    try {
      window.webContents.send(SOMA_CASE_DEEP_LINK_EVENT_CHANNEL, item)
      deferred.delete(item.url)
      return true
    } catch (error) {
      deferred.set(item.url, item)
      log?.warn('Soma case deep link could not reach the renderer', {
        caseId: item.caseId,
        version: item.version,
        error: error instanceof Error ? error.message : String(error)
      })
      return false
    }
  }

  const flushDeferred = (): void => {
    for (const item of [...deferred.values()]) attempt(item)
  }

  const unsubscribe = delivery.subscribe(attempt)

  return Object.freeze({
    rendererReady: () => {
      if (disposed) return
      // Older deferred items predate the queue's pending items, so retry them first.
      flushDeferred()
      delivery.markReady()
      flushDeferred()
    },
    dispose: () => {
      if (disposed) return
      disposed = true
      unsubscribe()
      deferred.clear()
    }
  })
}

export type SomaCaseProtocolApp = Readonly<{
  setAsDefaultProtocolClient(protocol: string, executable?: string, args?: string[]): boolean
}>

export type SomaCaseProtocolRuntime = Readonly<{
  packaged: boolean
  defaultApp: boolean
  execPath: string
  argv: readonly string[]
  resolvePath(path: string): string
}>

const SOMA_PROTOCOL_NAME = SOMA_CASE_PROTOCOL.endsWith(':')
  ? SOMA_CASE_PROTOCOL.slice(0, -1)
  : SOMA_CASE_PROTOCOL

// Electron can only associate an unpackaged executable when it also records the application entry
// point. Packaged builds use the executable's registered identity directly.
export const registerSomaCaseProtocol = (
  app: SomaCaseProtocolApp,
  runtime: SomaCaseProtocolRuntime
): boolean => {
  if (runtime.packaged || !runtime.defaultApp)
    return app.setAsDefaultProtocolClient(SOMA_PROTOCOL_NAME)

  const entry = runtime.argv[1]
  if (!entry) return false
  return app.setAsDefaultProtocolClient(SOMA_PROTOCOL_NAME, runtime.execPath, [
    runtime.resolvePath(entry)
  ])
}
