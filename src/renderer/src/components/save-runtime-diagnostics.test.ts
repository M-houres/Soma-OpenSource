// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'

import { RUNTIME_DIAGNOSTICS_FILENAME, saveRuntimeDiagnostics } from './save-runtime-diagnostics'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('saveRuntimeDiagnostics', () => {
  it('downloads the reviewed diagnostics under the Soma filename', () => {
    vi.useFakeTimers()
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:soma-diagnostics')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      expect(this.download).toBe('soma-runtime-diagnostics.txt')
      expect(this.href).toBe('blob:soma-diagnostics')
    })

    saveRuntimeDiagnostics('Runtime diagnostics')

    expect(RUNTIME_DIAGNOSTICS_FILENAME).toBe('soma-runtime-diagnostics.txt')
    expect(click).toHaveBeenCalledOnce()
    expect(createObjectURL).toHaveBeenCalledOnce()
    const blob = createObjectURL.mock.calls[0][0]
    expect(blob.type).toBe('text/plain;charset=utf-8')
    expect(revokeObjectURL).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(revokeObjectURL).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:soma-diagnostics')
  })
})
