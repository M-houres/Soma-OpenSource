import { describe, expect, it, vi } from 'vitest'
import type { ConsoleMessage, Page } from 'playwright'

import { RendererFailureGate } from '../e2e/fixtures/renderer-failure-gate'

const consoleError = (text: string, url?: string): ConsoleMessage =>
  ({
    type: () => 'error',
    text: () => text,
    location: () => ({ url: url ?? '', lineNumber: 0, columnNumber: 0 })
  }) as ConsoleMessage

const observablePage = (...messages: ConsoleMessage[]): Pick<Page, 'consoleMessages' | 'on' | 'pageErrors'> =>
  ({
    on: vi.fn(),
    consoleMessages: async () => messages,
    pageErrors: async () => []
  }) as unknown as Pick<Page, 'consoleMessages' | 'on' | 'pageErrors'>

describe('RendererFailureGate', () => {
  it('ignores a failed remote citation subresource', async () => {
    const gate = new RendererFailureGate()
    await gate.observe(
      observablePage(
        consoleError(
          'Failed to load resource: the server responded with a status of 404 ()',
          'https://www.doi.org/favicon.ico'
        )
      )
    )

    expect(() => gate.assertNoFailures()).not.toThrow()
  })

  it('keeps application resource failures fatal', async () => {
    const gate = new RendererFailureGate()
    await gate.observe(
      observablePage(
        consoleError(
          'Failed to load resource: the server responded with a status of 404 ()',
          'http://127.0.0.1:44000/assets/missing.js'
        )
      )
    )

    expect(() => gate.assertNoFailures()).toThrow('Renderer emitted errors during Electron E2E.')
  })
})
