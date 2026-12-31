import { describe, expect, it } from 'vitest'

import {
  hashSomaCaseBuffer,
  isExportableSomaCaseFile,
  isSensitiveSomaCaseFile,
  isSomaCaseTextFile,
  parseSomaCaseRelativePath
} from './case-file-access'

describe('Soma case file access primitives', () => {
  it('accepts only safe relative POSIX paths', () => {
    expect(parseSomaCaseRelativePath('results/summary.md')).toEqual([
      'results',
      'summary.md'
    ])
    for (const value of [
      '',
      ' results/summary.md',
      'results/../summary.md',
      'results\\summary.md',
      'C:/results/summary.md',
      '/results/summary.md',
      '%2e%2e/results/summary.md',
      'results/.hidden.md'
    ]) {
      expect(() => parseSomaCaseRelativePath(value)).toThrow()
    }
  })

  it('classifies readable and safely exportable files', () => {
    expect(isSomaCaseTextFile('results/summary.md')).toBe(true)
    expect(isSomaCaseTextFile('results/table.csv')).toBe(true)
    expect(isExportableSomaCaseFile('results/figure.png')).toBe(true)
    expect(isExportableSomaCaseFile('LICENSE')).toBe(true)
    expect(isExportableSomaCaseFile('results/tool.exe')).toBe(false)
    expect(isSensitiveSomaCaseFile('.env')).toBe(true)
    expect(isSensitiveSomaCaseFile('results/private.pem')).toBe(true)
    expect(isSensitiveSomaCaseFile('results/run.log')).toBe(true)
  })

  it('hashes buffers with SHA-256', () => {
    expect(hashSomaCaseBuffer(Buffer.from('soma'))).toBe(
      '80d078c7dc84b0746fb0a3720b7b33052adf002842764723c04298b0f81bdafb'
    )
  })
})
