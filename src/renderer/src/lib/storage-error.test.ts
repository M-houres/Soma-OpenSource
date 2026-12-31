import { describe, expect, it, vi } from 'vitest'

import { storageErrorMessage } from './storage-error'

describe('storageErrorMessage', () => {
  it('translates a known main-process storage message instead of showing English', () => {
    const t = vi.fn((key: string) => `translated:${key}`)

    expect(storageErrorMessage('The selected folder does not exist.', t)).toBe(
      'translated:The selected folder does not exist.'
    )
    expect(t).toHaveBeenCalledWith('The selected folder does not exist.')
  })

  it('translates the data folder change sentinel', () => {
    const t = vi.fn((key: string) => `translated:${key}`)

    expect(
      storageErrorMessage('The selected data folder changed. Check the location and confirm it again.', t)
    ).toBe(
      'translated:The selected data folder changed. Check the location and confirm it again.'
    )
  })

  it('keeps diagnostics with paths or codes intact for logs and technical detail', () => {
    const t = vi.fn((key: string) => `translated:${key}`)
    const diagnostic = 'ENOENT: no such file or directory, stat D:\\Soma'

    expect(storageErrorMessage(diagnostic, t)).toBe(diagnostic)
    expect(t).not.toHaveBeenCalled()
    expect(storageErrorMessage(undefined, t)).toBeUndefined()
  })
})
