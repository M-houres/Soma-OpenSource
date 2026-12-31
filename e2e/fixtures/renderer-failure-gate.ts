import type { ConsoleMessage, Page } from 'playwright'

type ObservablePage = Pick<Page, 'consoleMessages' | 'on' | 'pageErrors'>

const LOCAL_HOSTNAMES = new Set(['127.0.0.1', '::1', 'localhost'])

const isExternalResourceLoadError = (message: ConsoleMessage): boolean => {
  if (!message.text().startsWith('Failed to load resource:')) return false
  const locationUrl = message.location().url
  if (!locationUrl) return false

  try {
    const url = new URL(locationUrl)
    return (url.protocol === 'http:' || url.protocol === 'https:') && !LOCAL_HOSTNAMES.has(url.hostname)
  } catch {
    return false
  }
}

class RendererFailureGate {
  private readonly failures = new Map<string, Error>()
  private readonly allowedConsoleErrors = new Set<string>()

  allowConsoleError(text: string): void {
    this.allowedConsoleErrors.add(text)
    this.failures.delete(`console:${text}`)
  }

  async observe(page: ObservablePage): Promise<void> {
    const recordConsole = (message: ConsoleMessage): void => {
      if (message.type() !== 'error') return
      // Remote citations and their favicons are outside the application boundary. A failed
      // third-party subresource must not hide a real renderer error, but it must not fail the
      // research journey either. Local/application resource failures remain fatal.
      if (isExternalResourceLoadError(message)) return
      const text = message.text()
      if (this.allowedConsoleErrors.has(text)) return
      const { url, lineNumber, columnNumber } = message.location()
      const location = url ? ` (${url}:${lineNumber + 1}:${columnNumber + 1})` : ''
      this.failures.set(`console:${text}`, new Error(`[renderer console] ${text}${location}`))
    }
    const recordPageError = (error: Error): void => {
      this.failures.set(
        `pageerror:${error.message}`,
        new Error(`[renderer pageerror] ${error.message}`, { cause: error })
      )
    }

    // Attach live listeners first, then backfill Playwright's bounded history so errors emitted while
    // the initial Electron window was navigating cannot escape the gate.
    page.on('console', recordConsole)
    page.on('pageerror', recordPageError)
    const [consoleMessages, pageErrors] = await Promise.all([
      page.consoleMessages(),
      page.pageErrors()
    ])
    consoleMessages.forEach(recordConsole)
    pageErrors.forEach(recordPageError)
  }

  assertNoFailures(): void {
    if (this.failures.size === 0) return
    throw new AggregateError(this.failures.values(), 'Renderer emitted errors during Electron E2E.')
  }
}

export { RendererFailureGate }
