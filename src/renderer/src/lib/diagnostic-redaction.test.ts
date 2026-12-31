import { describe, expect, it } from 'vitest'

import { redactDiagnosticText } from './diagnostic-redaction'

describe('redactDiagnosticText', () => {
  it('hides local account names in Windows and POSIX home paths', () => {
    expect(redactDiagnosticText('C:\\Users\\Alice\\Soma\\project.json')).toBe(
      'C:\\Users\\[redacted]\\Soma\\project.json'
    )
    expect(redactDiagnosticText('/Users/alice/Soma/project.json')).toBe(
      '/Users/[redacted]/Soma/project.json'
    )
  })

  it('hides credentials in connection strings, headers and assignments', () => {
    expect(
      redactDiagnosticText(
        'postgresql://soma:secret@db.example.test/soma\nAuthorization: Bearer abcdefghijk\napi_key=sk-live-123456789'
      )
    ).toBe(
      'postgresql://[redacted]@db.example.test/soma\nAuthorization: Bearer [redacted]\napi_key=[redacted]'
    )
  })

  it('redacts private key blocks', () => {
    const value = redactDiagnosticText(
      'before\n-----BEGIN RSA PRIVATE KEY-----\nsecret\n-----END RSA PRIVATE KEY-----\nafter'
    )
    expect(value).not.toContain('secret')
    expect(value).toContain('[redacted]')
  })
})
