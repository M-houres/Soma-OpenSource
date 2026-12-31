import { describe, expect, it, vi, type Mock } from 'vitest'

import {
  selectCredentialIdentity,
  type CredentialIdentity,
  type IdentityProbeResult
} from './selection'

const result = (status: IdentityProbeResult['status']): IdentityProbeResult => ({ status })
const choose = (
  statuses: IdentityProbeResult['status'][],
  packaged = true
): { selection: CredentialIdentity; probe: Mock<() => IdentityProbeResult> } => {
  const probe = vi.fn(() => result(statuses.shift() ?? 'not-found'))
  return { selection: selectCredentialIdentity({ platform: 'darwin', packaged, probe }), probe }
}

describe('credential identity selection', () => {
  it.each([true, false])('prefers the current Soma identity (packaged=%s)', (packaged) => {
    const suffix = packaged ? '' : ' (DEV)'
    const { selection, probe } = choose(['exists'], packaged)
    expect(selection).toEqual({
      backend: 'mac-keychain',
      appName: `Soma${suffix}`,
      exists: true
    })
    expect(probe.mock.calls).toEqual([[`Soma${suffix}`]])
  })

  it.each(['Open-Science', 'Open Science'] as const)(
    'falls back to the existing legacy identity %s',
    (legacy) => {
      const probe = vi.fn((appName: string) => result(appName === legacy ? 'exists' : 'not-found'))
      const selection = selectCredentialIdentity({ platform: 'darwin', packaged: true, probe })
      expect(selection).toEqual({ backend: 'mac-keychain', appName: legacy, exists: true })
      expect(probe.mock.calls.map(([appName]) => appName)).toEqual(
        legacy === 'Open-Science'
          ? ['Soma', 'Open-Science']
          : ['Soma', 'Open-Science', 'Open Science']
      )
    }
  )

  it('continues past blocked and errored probes before selecting a legacy identity', () => {
    const probe = vi
      .fn<(appName: string) => IdentityProbeResult>()
      .mockReturnValueOnce({ status: 'access-blocked' })
      .mockReturnValueOnce({ status: 'error', reason: 'probe-failed' })
      .mockReturnValueOnce({ status: 'exists' })
    expect(selectCredentialIdentity({ platform: 'darwin', packaged: true, probe })).toEqual({
      backend: 'mac-keychain',
      appName: 'Open Science',
      exists: true
    })
    expect(probe.mock.calls.map(([appName]) => appName)).toEqual([
      'Soma',
      'Open-Science',
      'Open Science'
    ])
  })

  it('continues after thrown probes without exposing their messages', () => {
    const probe = vi.fn<(appName: string) => IdentityProbeResult>(() => {
      throw new Error('password=PRIVATE-ERROR')
    })
    expect(selectCredentialIdentity({ platform: 'darwin', packaged: true, probe })).toEqual({
      backend: 'mac-keychain',
      appName: 'Soma',
      exists: false
    })
    expect(probe.mock.calls.map(([appName]) => appName)).toEqual([
      'Soma',
      'Open-Science',
      'Open Science'
    ])
  })

  it('does not cache a legacy selection across launches', () => {
    expect(choose(['not-found', 'exists']).selection.appName).toBe('Open-Science')
    expect(choose(['exists']).selection.appName).toBe('Soma')
  })

  it('keeps Windows on the same profile-scoped DPAPI backend without macOS item queries', () => {
    const probe = vi.fn()
    const selection = selectCredentialIdentity({ platform: 'win32', packaged: true, probe })
    expect(selection).toEqual({ backend: 'windows-dpapi', appName: 'Soma' })
    expect(probe).not.toHaveBeenCalled()
  })

  it('requires a Linux metadata adapter without calling the macOS probe, and preserves file mode', () => {
    const probe = vi.fn()
    expect(() => selectCredentialIdentity({ platform: 'linux', packaged: true, probe })).toThrow(
      /credential/i
    )
    expect(
      selectCredentialIdentity({
        platform: 'linux',
        packaged: true,
        credentialStore: 'file',
        probe
      })
    ).toEqual({ backend: 'file', appName: 'Soma' })
    const linuxProbe = vi.fn(() => ({ status: 'exists' as const }))
    expect(
      selectCredentialIdentity({ platform: 'linux', packaged: true, probe, linuxProbe })
    ).toEqual({ backend: 'linux-secret-service', appName: 'Soma', exists: true })
    expect(linuxProbe).toHaveBeenCalledExactlyOnceWith('Soma')
    expect(probe).not.toHaveBeenCalled()
  })

  it('migrates a Linux secret-service item only after Soma is absent', () => {
    const linuxProbe = vi.fn((appName: string) =>
      appName === 'Open Science' ? { status: 'exists' as const } : { status: 'not-found' as const }
    )
    expect(
      selectCredentialIdentity({
        platform: 'linux',
        packaged: true,
        probe: vi.fn(),
        linuxProbe
      })
    ).toEqual({ backend: 'linux-secret-service', appName: 'Open Science', exists: true })
    expect(linuxProbe.mock.calls.map(([appName]) => appName)).toEqual([
      'Soma',
      'Open-Science',
      'Open Science'
    ])
  })

  it('keeps Soma as the KWallet identity for a fresh wallet and uses the legacy identity for an existing key', () => {
    const fresh = vi.fn(() => ({ status: 'not-found' as const, wallet: 'kdewallet' }))
    expect(
      selectCredentialIdentity({
        platform: 'linux',
        packaged: true,
        probe: vi.fn(),
        linuxProbe: fresh,
        linuxBackend: 'kwallet6'
      })
    ).toMatchObject({ appName: 'Soma', exists: false, wallet: 'kdewallet' })

    const existing = vi.fn(() => ({ status: 'exists' as const, wallet: 'kdewallet' }))
    expect(
      selectCredentialIdentity({
        platform: 'linux',
        packaged: true,
        probe: vi.fn(),
        linuxProbe: existing,
        linuxBackend: 'kwallet6'
      })
    ).toMatchObject({ appName: 'Open Science', exists: true, wallet: 'kdewallet' })
  })
})
