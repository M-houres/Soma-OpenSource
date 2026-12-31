import { describe, expect, it } from 'vitest'

import { backendStartupStatusSchema, classifyBackendStartupFailure } from './backend-startup'

const base = {
  protocolVersion: 1 as const,
  attemptId: '9706f945-efc7-4fe8-b52e-cd1978a126a7',
  stage: 'storage' as const
}

describe('backend startup failure classification', () => {
  it.each([
    [Object.assign(new Error('disk full'), { code: 'ENOSPC' }), 'disk-space'],
    [new Error('ENOSPC: no space left on device'), 'disk-space'],
    [Object.assign(new Error('denied'), { code: 'EACCES' }), 'permission'],
    [new Error('EPERM: operation not permitted'), 'permission'],
    [new Error('database is locked'), 'unknown']
  ])('maps %s to %s', (error, expected) => {
    expect(classifyBackendStartupFailure(error)).toBe(expected)
  })

  it('accepts a fixed failure family only on a non-credential failure', () => {
    expect(
      backendStartupStatusSchema.safeParse({
        ...base,
        kind: 'failed',
        code: 'startup-failed',
        failure: 'disk-space'
      }).success
    ).toBe(true)
    expect(
      backendStartupStatusSchema.safeParse({
        ...base,
        kind: 'progress',
        failure: 'disk-space'
      }).success
    ).toBe(false)
    expect(
      backendStartupStatusSchema.safeParse({
        ...base,
        kind: 'failed',
        code: 'credential-unavailable',
        reason: 'decryption-failed',
        failure: 'disk-space'
      }).success
    ).toBe(false)
  })
})
