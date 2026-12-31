import { describe, expect, it, vi } from 'vitest'
import type pg from 'pg'

import { DesktopHealthMonitor } from '../../src/monitoring/desktop-health-monitor.js'
import type { OpsAlertEvent } from '../../src/monitoring/ops-alerting.js'
import {
  DesktopHealthService,
  type DesktopHealthConfig,
  type DesktopHealthMetrics
} from '../../src/services/desktop-health-service.js'

const config: DesktopHealthConfig = {
  windowMs: 24 * 60 * 60 * 1_000,
  updateSettleMs: 10 * 60 * 1_000,
  alertIntervalMs: 5 * 60 * 1_000,
  minUpdateAttempts: 20,
  minStartupAttempts: 20,
  updateSuccessThresholdPercent: 95,
  startupFailureThresholdPercent: 5
}

const metrics = (
  overrides: {
    update?: Partial<DesktopHealthMetrics['update']>
    startup?: Partial<DesktopHealthMetrics['startup']>
  } = {}
): DesktopHealthMetrics => ({
  generatedAt: '2026-11-28T12:00:00.000Z',
  windowStart: '2026-11-27T12:00:00.000Z',
  windowEnd: '2026-11-28T12:00:00.000Z',
  update: {
    attempts: 100,
    confirmed: 90,
    failed: 10,
    pending: 0,
    successRatePercent: 90,
    minAttempts: 20,
    thresholdPercent: 95,
    ...overrides.update
  },
  startup: {
    attempts: 100,
    ready: 90,
    failed: 10,
    failureRatePercent: 10,
    minAttempts: 20,
    thresholdPercent: 5,
    ...overrides.startup
  }
})

const delivered = async (_event: OpsAlertEvent) => ({
  eventId: 'event',
  delivered: true,
  anyDelivered: true,
  allDelivered: true,
  deliveries: []
})

const healthyUpdate = { confirmed: 96, failed: 4, pending: 0, successRatePercent: 96 }
const healthyStartup = { ready: 98, failed: 2, failureRatePercent: 2 }

describe('DesktopHealthService', () => {
  it('records only the anonymous allowlisted columns and deduplicates attempts', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ id: '1' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
    const service = new DesktopHealthService({ query } as unknown as Pick<pg.Pool, 'query'>, config)
    const event = {
      installationId: '11111111-1111-4111-8111-111111111111',
      attemptId: '22222222-2222-4222-8222-222222222222',
      eventKind: 'startup-failed' as const,
      appVersion: '4.0.3',
      errorCode: 'backend_startup_failed',
      platform: 'win32' as const,
      arch: 'x64' as const
    }

    await expect(service.record(event)).resolves.toBe(true)
    await expect(service.record(event)).resolves.toBe(false)

    const [sql, params] = query.mock.calls[0] as [string, unknown[]]
    expect(sql).toMatch(/ON CONFLICT \(installation_id, attempt_id, event_kind\) DO NOTHING/u)
    expect(params).toEqual([
      event.installationId,
      event.attemptId,
      event.eventKind,
      event.appVersion,
      null,
      null,
      event.errorCode,
      event.platform,
      event.arch
    ])
  })

  it('computes settled update success and startup failure rates from the window', async () => {
    const now = Date.UTC(2026, 10, 28, 12, 0, 0)
    const query = vi.fn(async (sql: string, params: Date[]) => {
      if (sql.includes('WITH started')) {
        expect(params).toEqual([
          new Date(now - config.windowMs),
          new Date(now - config.updateSettleMs)
        ])
        return { rows: [{ attempts: '40', confirmed: '36', failed: '2' }] }
      }
      expect(params).toEqual([new Date(now - config.windowMs), new Date(now)])
      return { rows: [{ ready: '190', failed: '10' }] }
    })
    const service = new DesktopHealthService(
      { query } as unknown as Pick<pg.Pool, 'query'>,
      config,
      () => now
    )

    const result = await service.metrics()

    expect(result.update).toEqual({
      attempts: 40,
      confirmed: 36,
      failed: 2,
      pending: 2,
      successRatePercent: 90,
      minAttempts: 20,
      thresholdPercent: 95
    })
    expect(result.startup).toEqual({
      attempts: 200,
      ready: 190,
      failed: 10,
      failureRatePercent: 5,
      minAttempts: 20,
      thresholdPercent: 5
    })
    expect(result.windowStart).toBe(new Date(now - config.windowMs).toISOString())
    expect(result.windowEnd).toBe(new Date(now).toISOString())
  })

  it('returns null rates for empty samples and prunes expired receipts', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('WITH started'))
        return { rows: [{ attempts: '0', confirmed: '0', failed: '0' }] }
      if (sql.includes('WITH expired')) return { rows: [{ deleted: '7' }] }
      return { rows: [{ ready: '0', failed: '0' }] }
    })
    const service = new DesktopHealthService({ query } as unknown as Pick<pg.Pool, 'query'>, config)

    const result = await service.metrics()
    expect(result.update.successRatePercent).toBeNull()
    expect(result.startup.failureRatePercent).toBeNull()
    await expect(service.pruneExpired(1_000)).resolves.toBe(7)
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/interval '90 days'/u), [1_000])
  })
})

describe('DesktopHealthMonitor', () => {
  it('alerts on update success below threshold, suppresses repeats, and recovers', async () => {
    let now = 1_000_000
    let sample = metrics({ startup: healthyStartup })
    const alert = vi.fn(delivered)
    const monitor = new DesktopHealthMonitor({
      provider: { metrics: async () => sample },
      alert,
      intervalMs: 60_000,
      repeatMs: 900_000,
      now: () => now
    })

    await monitor.tick()
    expect(alert).toHaveBeenCalledOnce()
    expect(alert.mock.calls[0]?.[0]).toMatchObject({
      incidentId: 'desktop-update-success',
      event: 'firing',
      severity: 'critical',
      details: { successRatePercent: 90 }
    })

    now += 60_000
    await monitor.tick()
    expect(alert).toHaveBeenCalledOnce()

    now += 900_000
    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(2)

    sample = metrics({ update: healthyUpdate, startup: healthyStartup })
    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(3)
    expect(alert.mock.calls[2]?.[0]).toMatchObject({
      incidentId: 'desktop-update-success',
      event: 'recovered',
      severity: 'info'
    })
  })

  it('alerts on startup failures above threshold and recovers at the boundary', async () => {
    let sample = metrics({
      update: healthyUpdate,
      startup: { ready: 94, failed: 6, failureRatePercent: 6 }
    })
    const alert = vi.fn(delivered)
    const monitor = new DesktopHealthMonitor({
      provider: { metrics: async () => sample },
      alert,
      intervalMs: 60_000,
      repeatMs: 900_000
    })

    await monitor.tick()
    expect(alert.mock.calls[0]?.[0]).toMatchObject({
      incidentId: 'desktop-startup-failure',
      event: 'firing',
      severity: 'critical'
    })

    sample = metrics({
      update: healthyUpdate,
      startup: { ready: 95, failed: 5, failureRatePercent: 5 }
    })
    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(2)
    expect(alert.mock.calls[1]?.[0]).toMatchObject({
      incidentId: 'desktop-startup-failure',
      event: 'recovered'
    })
  })

  it('does not alert before the minimum sample size', async () => {
    const alert = vi.fn(delivered)
    const monitor = new DesktopHealthMonitor({
      provider: {
        metrics: async () =>
          metrics({
            update: {
              attempts: 19,
              confirmed: 0,
              failed: 19,
              pending: 0,
              successRatePercent: 0
            },
            startup: {
              attempts: 19,
              ready: 0,
              failed: 19,
              failureRatePercent: 100
            }
          })
      },
      alert,
      intervalMs: 60_000,
      repeatMs: 900_000
    })

    await monitor.tick()
    expect(alert).not.toHaveBeenCalled()
  })

  it('keeps retrying a firing incident until delivery succeeds', async () => {
    const alert = vi.fn(async (event: OpsAlertEvent) => ({
      eventId: 'event',
      delivered: event.event === 'recovered',
      anyDelivered: true,
      allDelivered: event.event === 'recovered',
      deliveries: []
    }))
    let sample = metrics({
      update: healthyUpdate,
      startup: { ready: 90, failed: 10, failureRatePercent: 10 }
    })
    const monitor = new DesktopHealthMonitor({
      provider: { metrics: async () => sample },
      alert,
      intervalMs: 60_000,
      repeatMs: 900_000
    })

    await monitor.tick()
    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(2)

    sample = metrics({
      update: healthyUpdate,
      startup: { ready: 100, failed: 0, failureRatePercent: 0 }
    })
    await monitor.tick()
    await monitor.tick()
    expect(alert.mock.calls.filter(([event]) => event.event === 'recovered')).toHaveLength(1)
  })

  it('prunes expired receipts at most once per hour', async () => {
    let now = 4_000_000
    const pruneExpired = vi.fn(async () => 0)
    const monitor = new DesktopHealthMonitor({
      provider: {
        metrics: async () => metrics({ update: healthyUpdate, startup: healthyStartup }),
        pruneExpired
      },
      alert: vi.fn(delivered),
      intervalMs: 60_000,
      repeatMs: 900_000,
      now: () => now
    })

    await monitor.tick()
    expect(pruneExpired).toHaveBeenCalledOnce()
    now += 59 * 60 * 1_000
    await monitor.tick()
    expect(pruneExpired).toHaveBeenCalledOnce()
    now += 60 * 1_000
    await monitor.tick()
    expect(pruneExpired).toHaveBeenCalledTimes(2)
  })
})
