import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

import type { DownloadItem, Session as ElectronSession, WebContents } from 'electron'

import type {
  ResearchBrowserDownloadReceipt,
  ResearchBrowserPage
} from './research-browser'
import {
  assertSafeResearchBrowserFilename,
  isResearchBrowserNavigationAllowed,
  isResearchBrowserSubresourceAllowed
} from './research-browser-policy'

const DOWNLOAD_START_TIMEOUT_MS = 90_000
const DOWNLOAD_TOTAL_TIMEOUT_MS = 15 * 60 * 1000
const MAX_DOWNLOAD_BYTES = 2 * 1024 * 1024 * 1024

const abortError = (): Error => {
  const error = new Error('Research Browser operation was aborted.')
  error.name = 'AbortError'
  return error
}

const hashFile = async (path: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })

const clickRefScript = (ref: string): string => `(() => {
  const ref = ${JSON.stringify(ref)};
  const element = document.querySelector('[data-soma-browser-ref="' + ref + '"]');
  if (!element) throw new Error('The download ref is no longer present. Take a new snapshot_page.');
  if (element instanceof HTMLAnchorElement && element.target) element.removeAttribute('target');
  element.scrollIntoView({ block: 'center', inline: 'nearest' });
  element.click();
  return true;
})()`

const waitForDownload = (options: {
  session: ElectronSession
  webContents: WebContents
  directory: string
  signal?: AbortSignal
}): {
  promise: Promise<ResearchBrowserDownloadReceipt>
  cancel: () => void
} => {
  let cancelled = false
  let item: DownloadItem | undefined
  let startTimer: ReturnType<typeof setTimeout> | undefined
  let totalTimer: ReturnType<typeof setTimeout> | undefined
  let settled = false
  let resolveReceipt: (value: ResearchBrowserDownloadReceipt) => void = () => undefined
  let rejectReceipt: (error: Error) => void = () => undefined

  const cleanup = (): void => {
    if (startTimer) clearTimeout(startTimer)
    if (totalTimer) clearTimeout(totalTimer)
    options.session.removeListener('will-download', onWillDownload)
    options.signal?.removeEventListener('abort', onAbort)
  }

  const fail = (error: Error): void => {
    if (settled) return
    settled = true
    cleanup()
    rejectReceipt(error)
  }

  const onAbort = (): void => {
    cancelled = true
    item?.cancel()
    fail(abortError())
  }

  const onWillDownload = (
    _event: Electron.Event,
    currentItem: DownloadItem,
    sourceContents: WebContents
  ): void => {
    if (sourceContents !== options.webContents || item) return
    item = currentItem
    if (startTimer) clearTimeout(startTimer)
    try {
      const sourceUrl = currentItem.getURL()
      if (!isResearchBrowserNavigationAllowed(sourceUrl)) {
        currentItem.cancel()
        throw new Error('The download URL is outside the approved research sources.')
      }
      const filename = assertSafeResearchBrowserFilename(currentItem.getFilename())
      const savedPath = join(
        options.directory,
        `${Date.now()}-${createHash('sha1').update(sourceUrl).digest('hex').slice(0, 8)}-${filename}`
      )
      currentItem.setSavePath(savedPath)
      totalTimer = setTimeout(() => {
        currentItem.cancel()
        fail(new Error('Research Browser download exceeded the 15-minute deadline.'))
      }, DOWNLOAD_TOTAL_TIMEOUT_MS)
      totalTimer.unref?.()
      currentItem.once('done', (_doneEvent, state) => {
        void (async () => {
          if (settled) return
          if (state !== 'completed' || cancelled) {
            await rm(savedPath, { force: true }).catch(() => undefined)
            fail(
              cancelled
                ? abortError()
                : new Error(`Research Browser download did not complete (${state}).`)
            )
            return
          }
          try {
            const file = await stat(savedPath)
            if (file.size > MAX_DOWNLOAD_BYTES) {
              await rm(savedPath, { force: true })
              throw new Error('Research Browser download exceeded the 2 GiB size limit.')
            }
            const sha256 = await hashFile(savedPath)
            if (settled) return
            settled = true
            cleanup()
            resolveReceipt({
              sourceUrl,
              filename,
              savedPath,
              sizeBytes: file.size,
              sha256
            })
          } catch (error) {
            await rm(savedPath, { force: true }).catch(() => undefined)
            fail(error instanceof Error ? error : new Error('Research Browser download failed.'))
          }
        })()
      })
    } catch (error) {
      currentItem.cancel()
      fail(error instanceof Error ? error : new Error('Research Browser download failed.'))
    }
  }

  const promise = new Promise<ResearchBrowserDownloadReceipt>((resolve, reject) => {
    resolveReceipt = resolve
    rejectReceipt = reject
    options.session.on('will-download', onWillDownload)
    options.signal?.addEventListener('abort', onAbort, { once: true })
    startTimer = setTimeout(
      () => fail(new Error('No download started after clicking the selected element.')),
      DOWNLOAD_START_TIMEOUT_MS
    )
    startTimer.unref?.()
  })

  return {
    promise,
    cancel: () => {
      cancelled = true
      item?.cancel()
      fail(abortError())
    }
  }
}

export const createElectronResearchBrowserPage = async (
  sessionKey: string
): Promise<ResearchBrowserPage> => {
  const { BrowserWindow, session } = await import('electron')
  const partition = `soma-research-browser-${createHash('sha256')
    .update(sessionKey)
    .digest('hex')
    .slice(0, 24)}`
  const partitionSession = session.fromPartition(partition, { cache: false })
  partitionSession.setPermissionCheckHandler(() => false)
  partitionSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  partitionSession.webRequest.onBeforeRequest((details, callback) => {
    const allowed =
      details.resourceType === 'mainFrame'
        ? isResearchBrowserNavigationAllowed(details.url)
        : isResearchBrowserSubresourceAllowed(details.url)
    callback({ cancel: !allowed })
  })

  const window = new BrowserWindow({
    show: false,
    width: 1440,
    height: 1000,
    skipTaskbar: true,
    webPreferences: {
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webviewTag: false,
      allowRunningInsecureContent: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
      navigateOnDragDrop: false
    }
  })
  const contents = window.webContents
  contents.setAudioMuted(true)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.on('will-navigate', (event, url) => {
    if (!isResearchBrowserNavigationAllowed(url)) event.preventDefault()
  })
  contents.on('will-redirect', (event, url) => {
    if (!isResearchBrowserNavigationAllowed(url)) event.preventDefault()
  })

  let closed = false

  const assertOpen = (): void => {
    if (closed || window?.isDestroyed() || contents.isDestroyed()) {
      throw new Error('Research Browser session is closed.')
    }
  }

  return {
    async load(url, signal) {
      assertOpen()
      signal?.throwIfAborted()
      const onAbort = (): void => {
        if (!contents.isDestroyed()) contents.stop()
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      try {
        await contents.loadURL(url)
      } catch (error) {
        if (signal?.aborted) throw abortError()
        throw error
      } finally {
        signal?.removeEventListener('abort', onAbort)
      }
    },
    async evaluate<T>(script: string, signal?: AbortSignal): Promise<T> {
      assertOpen()
      signal?.throwIfAborted()
      return contents.executeJavaScript(script, true) as Promise<T>
    },
    async capturePng() {
      assertOpen()
      const image = await contents.capturePage()
      return image.toPNG()
    },
    async download(ref, directory, signal) {
      assertOpen()
      signal?.throwIfAborted()
      await mkdir(directory, { recursive: true })
      const pending = waitForDownload({
        session: partitionSession,
        webContents: contents,
        directory,
        signal
      })
      try {
        await contents.executeJavaScript(clickRefScript(ref), true)
      } catch (error) {
        pending.cancel()
        throw error
      }
      return pending.promise
    },
    async close() {
      if (closed) return
      closed = true
      partitionSession.webRequest.onBeforeRequest(null)
      await partitionSession.clearStorageData().catch(() => undefined)
      await partitionSession.clearCache().catch(() => undefined)
      if (window && !window.isDestroyed()) window.destroy()
    }
  }
}
