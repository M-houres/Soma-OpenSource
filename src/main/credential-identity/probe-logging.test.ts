import { captureDiagnosticLogs } from '../diagnostics/integration-test-helpers'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({ spawn: vi.fn() }))
vi.mock('node:child_process', () => ({ spawnSync: fixture.spawn }))

beforeEach(() => {
  vi.resetModules()
  fixture.spawn.mockReset()
  vi.stubGlobal(
    'process',
    Object.defineProperties(Object.create(process), {
      platform: { value: 'darwin' },
      mas: { value: false }
    })
  )
})
afterEach(() => vi.unstubAllGlobals())

it.each([
  ['exists', 'not-found', 'not-found', 'Soma (DEV)', 'preferred-identity-present'],
  ['access-blocked', 'exists', 'not-found', 'Open-Science (DEV)', 'legacy-identity-present'],
  ['not-found', 'not-found', 'exists', 'Open Science (DEV)', 'legacy-identity-present'],
  ['not-found', 'not-found', 'not-found', 'Soma (DEV)', 'no-identity-confirmed'],
  ['error', 'unsupported', 'not-found', 'Soma (DEV)', 'no-identity-confirmed'],
  ['not-found', 'not-found', 'access-blocked', 'Soma (DEV)', 'no-identity-confirmed']
] as const)(
  'logs only executed probes and their original results: %s / %s / %s',
  async (current, legacyHyphen, legacySpace, selected, selectionReason) => {
    const statuses = new Map([
      ['Soma (DEV)', current],
      ['Open-Science (DEV)', legacyHyphen],
      ['Open Science (DEV)', legacySpace]
    ])
    fixture.spawn.mockImplementation((_executable: string, args: string[]) => {
      const identity = args[0]
      const status = statuses.get(identity) ?? 'not-found'
      return {
        status: 0,
        signal: null,
        stdout: JSON.stringify({
          schemaVersion: 1,
          platform: 'darwin',
          identity,
          status,
          reason:
            status === 'exists'
              ? 'account-metadata-found'
              : status === 'not-found'
                ? 'account-not-found'
                : 'keychain-locked',
          osStatus: status === 'not-found' ? -25300 : 0,
          secret: 'RAW-HELPER-SECRET',
          account: 'PRIVATE-ACCOUNT'
        })
      }
    })
    const { selectStartupCredentialIdentity } = await import('./bootstrap')
    const lines = await captureDiagnosticLogs(() => {
      expect(
        selectStartupCredentialIdentity({ platform: 'darwin', packaged: false })
      ).toMatchObject({
        appName: selected,
        exists: [current, legacyHyphen, legacySpace].includes('exists')
      })
    })
    const executed = [...statuses.entries()].slice(
      0,
      [current, legacyHyphen, legacySpace].findIndex((status) => status === 'exists') + 1 ||
        statuses.size
    )
    expect(fixture.spawn.mock.calls.map(([, args]) => args)).toEqual(
      executed.map(([name]) => [name])
    )
    const records = lines.map((line) => JSON.parse(line))
    expect(records.map(({ msg }) => msg)).toEqual([
      ...executed.flatMap(() => ['identity probe started', 'identity probe completed']),
      'identity selection completed'
    ])
    for (const [i, [appName, status]] of executed.entries()) {
      expect(records[i * 2].data).toEqual({
        appName,
        service: `${appName} Safe Storage`,
        accountOrder: [`${appName} Key`, appName]
      })
      expect(records[i * 2 + 1].data).toMatchObject({ appName, status })
    }
    const summary = records.at(-1).data
    expect(summary).toMatchObject({
      outcome: 'selected',
      appName: selected,
      reason: selectionReason,
      probes: executed.map(([appName, status], i) => ({ order: i + 1, appName, status }))
    })
    if (current === 'exists')
      expect(summary.skippedProbe).toEqual({
        appName: 'Open-Science (DEV)',
        reason: 'preferred-identity-present'
      })
    else expect(summary.skippedProbe).toBeUndefined()
    if (current === 'access-blocked') expect(summary.probes[0].reason).toBe('keychain-locked')
    expect(lines.join('\n')).not.toMatch(/RAW-HELPER-SECRET|PRIVATE-ACCOUNT|both-identities-absent/)
  }
)

it('filters injected diagnostics and thrown errors in the final selection log', async () => {
  const { selectCredentialIdentity } = await import('./selection')
  const probe = vi
    .fn()
    .mockImplementationOnce(() => {
      throw new Error('RAW-EXCEPTION-SECRET')
    })
    .mockReturnValueOnce({ status: 'access-blocked', reason: 'RAW-PRIVATE-REASON', osStatus: 1.5 })
    .mockReturnValue({ status: 'not-found' })
  const lines = await captureDiagnosticLogs(() => {
    expect(selectCredentialIdentity({ platform: 'darwin', packaged: true, probe })).toMatchObject({
      appName: 'Soma',
      exists: false
    })
  })
  const summary = JSON.parse(lines.at(-1)!).data
  expect(summary.probes).toEqual([
    { order: 1, appName: 'Soma', status: 'error', reason: 'probe-exception' },
    { order: 2, appName: 'Open-Science', status: 'access-blocked' },
    { order: 3, appName: 'Open Science', status: 'not-found' }
  ])
  expect(lines.join('\n')).not.toMatch(/RAW-/)
})
