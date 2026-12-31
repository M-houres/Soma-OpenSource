import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readAdminPasswordFile, validateAdminPassword } from '../../src/lib/admin-credentials.js'

const roots: string[] = []

function passwordFile(contents: string): string {
  const root = mkdtempSync(join(tmpdir(), 'soma-admin-credentials-'))
  roots.push(root)
  const path = join(root, 'admin-password')
  writeFileSync(path, contents, { encoding: 'utf8', mode: 0o600 })
  return path
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('administrator credential input', () => {
  it('requires at least twelve characters', () => {
    expect(() => validateAdminPassword('short-pass')).toThrow(/at least 12 characters/u)
    expect(validateAdminPassword('twelve-chars-ok')).toBe('twelve-chars-ok')
  })

  it('enforces the byte limit for non-ASCII passwords', () => {
    expect(() => validateAdminPassword('密'.repeat(342))).toThrow(/at most 1024 bytes/u)
  })

  it('reads one password line without exposing surrounding whitespace semantics', () => {
    expect(readAdminPasswordFile(passwordFile('  strong-password-123  \n'))).toBe(
      '  strong-password-123  '
    )
    expect(readAdminPasswordFile(passwordFile('strong-password-123\r\n'))).toBe(
      'strong-password-123'
    )
  })

  it('rejects empty files, multiple lines and NUL bytes', () => {
    expect(() => readAdminPasswordFile(passwordFile('\n'))).toThrow(/empty/u)
    expect(() => readAdminPasswordFile(passwordFile('strong-password-123\nextra\n'))).toThrow(
      /exactly one password line/u
    )
    expect(() => readAdminPasswordFile(passwordFile('strong-password-123\0'))).toThrow(
      /exactly one password line/u
    )
  })
})
