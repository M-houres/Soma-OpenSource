import { describe, expect, it } from 'vitest'

import {
  assertSomaCaseCompatibility,
  checkSomaCaseCompatibility,
  SomaCaseCompatibilityError
} from './soma-case-compatibility'
import type { SomaCasePackage } from './soma-case-package'

const compatibility: SomaCasePackage['compatibility'] = {
  somaMinVersion: '1.2.0',
  operatingSystems: ['windows'],
  runtimes: ['node']
}

describe('Soma case compatibility', () => {
  it('accepts a supported Soma version and operating system', () => {
    expect(
      checkSomaCaseCompatibility({ compatibility }, { somaVersion: '1.2.0', platform: 'win32' })
    ).toEqual([])
  })

  it('rejects an older Soma version', () => {
    expect(
      checkSomaCaseCompatibility({ compatibility }, { somaVersion: '1.1.9', platform: 'win32' })
    ).toEqual([expect.objectContaining({ code: 'soma-version-too-old' })])
  })

  it('rejects a host operating system the case does not support', () => {
    expect(
      checkSomaCaseCompatibility({ compatibility }, { somaVersion: '1.2.0', platform: 'linux' })
    ).toEqual([expect.objectContaining({ code: 'operating-system-unsupported' })])
  })

  it('reports every incompatibility together for actionable remediation', () => {
    expect(() =>
      assertSomaCaseCompatibility({ compatibility }, { somaVersion: '1.0.0', platform: 'darwin' })
    ).toThrow(SomaCaseCompatibilityError)

    try {
      assertSomaCaseCompatibility({ compatibility }, { somaVersion: '1.0.0', platform: 'darwin' })
    } catch (error) {
      expect(error).toBeInstanceOf(SomaCaseCompatibilityError)
      expect((error as SomaCaseCompatibilityError).issues.map(({ code }) => code)).toEqual([
        'soma-version-too-old',
        'operating-system-unsupported'
      ])
    }
  })

  it('rejects runtimes this build cannot execute or verify', () => {
    expect(
      checkSomaCaseCompatibility(
        { compatibility: { ...compatibility, runtimes: ['python', 'r'] } },
        { somaVersion: '1.2.0', platform: 'win32' }
      )
    ).toEqual([
      expect.objectContaining({
        code: 'runtime-unsupported',
        message: expect.stringContaining('r')
      })
    ])
  })
})
