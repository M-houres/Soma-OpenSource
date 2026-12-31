import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createDesktopHealthReporter } from './desktop-health-reporter'

const roots: string[] = []

const makeRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-health-'))
  roots.push(root)
  return root
}

const id = (digit: number): string =>
  `${String(digit).repeat(8)}-${String(digit).repeat(4)}-4${String(digit).repeat(3)}-8${String(digit).repeat(3)}-${String(digit).repeat(12)}`

const reporter = (
  root: string,
  overrides: Partial<Parameters<typeof createDesktopHealthReporter>[0]> = {}
) =>
  createDesktopHealthReporter({
    configRoot: root,
    appVersion: '4.0.3',
    platform: 'win32',
    arch: 'x64',
    endpoint: 'https://soma.example/v1/desktop/health-events',
    now: () => new Date('2026-11-28T12:00:00.000Z'),
    ...overrides
  })

const acceptingFetch = () => vi.fn<typeof fetch>(async () => new Response(null, { status: 202 }))

type FetchMock = ReturnType<typeof acceptingFetch>

const bodies = (fetcher: FetchMock): Record<string, unknown>[] =>
  fetcher.mock.calls.map((_call, index) => {
    const [, init] = fetcher.mock.calls[index] as [unknown, RequestInit]
    return JSON.parse(String(init.body)) as Record<string, unknown>
  })

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('desktop health reporter', () => {
  it('persists one installation ID across launches and sends only allowlisted fields', async () => {
    const root = await makeRoot()
    let next = 2
    const fetcher = acceptingFetch()
    const first = reporter(root, { fetchImpl: fetcher, randomId: () => id(next++) })
    first.reportStartup('ready')
    await first.flush()

    const firstBody = bodies(fetcher)[0]!
    expect(Object.keys(firstBody).sort()).toEqual(
      ['appVersion', 'arch', 'attemptId', 'eventKind', 'installationId', 'platform'].sort()
    )
    expect(firstBody).toMatchObject({
      installationId: id(2),
      eventKind: 'startup-ready',
      appVersion: '4.0.3',
      platform: 'win32',
      arch: 'x64'
    })
    expect(JSON.stringify(firstBody)).not.toMatch(/hostname|path|message|token|ip/iu)

    const second = reporter(root, { fetchImpl: acceptingFetch(), randomId: () => id(9) })
    expect(second.installationId).toBe(id(2))
  })

  it('reports exactly one startup terminal event per process', async () => {
    const root = await makeRoot()
    const fetcher = acceptingFetch()
    let next = 2
    const health = reporter(root, { fetchImpl: fetcher, randomId: () => id(next++) })

    health.reportStartup('failed', 'backend_startup_failed')
    health.reportStartup('ready')
    health.reportStartup('failed', 'late_failure')
    await health.flush()

    expect(bodies(fetcher)).toHaveLength(1)
    expect(bodies(fetcher)[0]).toMatchObject({
      eventKind: 'startup-failed',
      errorCode: 'backend_startup_failed'
    })
  })

  it('confirms an update after the next launch reaches the target version', async () => {
    const root = await makeRoot()
    const fetcher = acceptingFetch()
    let next = 2
    const before = reporter(root, {
      appVersion: '4.0.2',
      fetchImpl: fetcher,
      randomId: () => id(next++)
    })
    before.recordUpdateInstallStarted({ fromVersion: '4.0.2', toVersion: '4.0.3' })
    await before.flush()
    const started = bodies(fetcher).find((event) => event.eventKind === 'update-install-started')!

    const afterFetcher = acceptingFetch()
    const after = reporter(root, {
      appVersion: '4.0.3',
      fetchImpl: afterFetcher,
      randomId: () => id(8)
    })
    await after.flush()
    expect(bodies(afterFetcher)[0]).toEqual({
      installationId: id(2),
      attemptId: started.attemptId,
      eventKind: 'update-install-confirmed',
      appVersion: '4.0.3',
      fromVersion: '4.0.2',
      toVersion: '4.0.3',
      platform: 'win32',
      arch: 'x64'
    })
    expect(existsSync(join(root, 'desktop-health', 'pending-update.json'))).toBe(false)
  })

  it('records an unchanged version as an install failure instead of guessing success', async () => {
    const root = await makeRoot()
    let next = 2
    const before = reporter(root, { fetchImpl: acceptingFetch(), randomId: () => id(next++) })
    before.recordUpdateInstallStarted({ fromVersion: '4.0.2', toVersion: '4.0.3' })
    await before.flush()

    const afterFetcher = acceptingFetch()
    const after = reporter(root, {
      appVersion: '4.0.2',
      fetchImpl: afterFetcher,
      randomId: () => id(next++)
    })
    await after.flush()
    expect(bodies(afterFetcher)[0]).toMatchObject({
      eventKind: 'update-install-failed',
      errorCode: 'version-unchanged',
      fromVersion: '4.0.2',
      toVersion: '4.0.3'
    })
  })

  it('keeps failed deliveries queued for the next launch', async () => {
    const root = await makeRoot()
    const failing = vi.fn<typeof fetch>(async () => {
      throw new TypeError('offline')
    })
    let next = 2
    const first = reporter(root, { fetchImpl: failing, randomId: () => id(next++) })
    first.reportStartup('ready')
    await first.flush()
    expect(existsSync(join(root, 'desktop-health', 'pending-events.json'))).toBe(true)

    const fetcher = acceptingFetch()
    const second = reporter(root, {
      appVersion: '4.0.3',
      fetchImpl: fetcher,
      randomId: () => id(next++)
    })
    await second.flush()
    expect(bodies(fetcher)).toHaveLength(1)
    expect(bodies(fetcher)[0]).toMatchObject({ installationId: id(2), eventKind: 'startup-ready' })
    expect(
      JSON.parse(await readFile(join(root, 'desktop-health', 'pending-events.json'), 'utf8'))
    ).toEqual([])
  })

  it('keeps queued events on server failure and drops a permanently rejected receipt', async () => {
    const root = await makeRoot()
    let next = 2
    const unavailable = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }))
    const first = reporter(root, { fetchImpl: unavailable, randomId: () => id(next++) })
    first.reportStartup('ready')
    await first.flush()

    const rejecting = vi.fn<typeof fetch>(async () => new Response(null, { status: 400 }))
    const second = reporter(root, { fetchImpl: rejecting, randomId: () => id(next++) })
    await second.flush()
    expect(bodies(rejecting)[0]).toMatchObject({ eventKind: 'startup-ready' })
    expect(
      JSON.parse(await readFile(join(root, 'desktop-health', 'pending-events.json'), 'utf8'))
    ).toEqual([])
  })
})
