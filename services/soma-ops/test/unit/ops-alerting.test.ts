import { describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../../src/config.js'
import { parseIndependentAlertRoutes } from '../../src/lib/alert-routes.js'
import {
  assessAlertResponse,
  buildAlertPayload,
  detectAlertProvider
} from '../../src/monitoring/alert-payload.js'
import {
  OpsAlertingService,
  OpsHealthMonitor,
  type OpsAlertEvent
} from '../../src/monitoring/ops-alerting.js'

const productionBase = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://soma:test@127.0.0.1:5432/soma_ops',
  OTP_PEPPER: 'test-only-production-otp-pepper-with-32-characters',
  ADMIN_MFA_ENCRYPTION_KEY: 'test-only-production-mfa-key-with-32-characters'
} satisfies NodeJS.ProcessEnv

const alertingConfig = {
  routes: parseIndependentAlertRoutes(
    'https://alerts.primary-example.com/hook',
    'https://paging.secondary-example.org/hook'
  ),
  intervalMs: 60_000,
  failureThreshold: 2,
  repeatMs: 900_000,
  timeoutMs: 5_000
}

const firingEvent: OpsAlertEvent = {
  incidentId: 'soma-ops-health',
  event: 'firing',
  severity: 'critical',
  title: 'Soma Ops health check failed',
  message: 'The Ops database health check failed.'
}

describe('Ops alert route configuration', () => {
  it('rejects configuring only one webhook URL', () => {
    expect(() =>
      loadConfig({
        ...productionBase,
        OPS_ALERT_PRIMARY_WEBHOOK_URL: 'https://alerts.primary-example.com/hook'
      })
    ).toThrow('Both Ops alert webhook URLs must be configured together')
  })

  it('rejects two routes on the same registrable domain', () => {
    expect(() =>
      parseIndependentAlertRoutes(
        'https://alerts.primary-example.com/hook',
        'https://paging.primary-example.com/hook'
      )
    ).toThrow('two independent registrable domains')
  })

  it('accepts two independent HTTPS routes', () => {
    const config = loadConfig({
      ...productionBase,
      OPS_ALERT_PRIMARY_WEBHOOK_URL: 'https://alerts.primary-example.com/hook',
      OPS_ALERT_SECONDARY_WEBHOOK_URL: 'https://paging.secondary-example.org/hook'
    })
    expect(config.alerting?.routes.map((route) => route.host)).toEqual([
      'alerts.primary-example.com',
      'paging.secondary-example.org'
    ])
  })
})

describe('OpsAlertingService delivery semantics', () => {
  it('reports success only when both channels accept the alert', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }))
    const service = new OpsAlertingService(alertingConfig, fetcher)

    const result = await service.send(firingEvent)

    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(result).toMatchObject({
      delivered: true,
      anyDelivered: true,
      allDelivered: true
    })
    expect(result.deliveries.every((delivery) => delivery.delivered)).toBe(true)
    expect(result.eventId).toBeTruthy()
  })

  it('does not report success when only one channel delivers', async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const target = String(url)
      return target.includes('secondary')
        ? new Response('unavailable', { status: 503 })
        : new Response(null, { status: 204 })
    })
    const service = new OpsAlertingService(alertingConfig, fetcher)

    const result = await service.send(firingEvent)

    expect(result.delivered).toBe(false)
    expect(result.anyDelivered).toBe(true)
    expect(result.allDelivered).toBe(false)
    expect(result.deliveries.map((delivery) => delivery.delivered)).toEqual([true, false])
  })

  it('reports total delivery failure when both channels fail', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const service = new OpsAlertingService(alertingConfig, fetcher)

    const result = await service.send(firingEvent)

    expect(result).toMatchObject({
      delivered: false,
      anyDelivered: false,
      allDelivered: false
    })
    expect(result.deliveries.map((delivery) => delivery.errorName)).toEqual([
      'TypeError',
      'TypeError'
    ])
  })

  it('fails closed when alerting is not configured', async () => {
    const fetcher = vi.fn()
    const service = new OpsAlertingService(null, fetcher)

    await expect(service.send(firingEvent)).resolves.toMatchObject({
      delivered: false,
      anyDelivered: false,
      allDelivered: false,
      deliveries: []
    })
    expect(fetcher).not.toHaveBeenCalled()
  })
})

describe('provider-specific alert payloads', () => {
  it('detects supported webhook providers from the host', () => {
    expect(detectAlertProvider('qyapi.weixin.qq.com')).toBe('wecom')
    expect(detectAlertProvider('open.feishu.cn')).toBe('feishu')
    expect(detectAlertProvider('open.larksuite.com')).toBe('feishu')
    expect(detectAlertProvider('oapi.dingtalk.com')).toBe('dingtalk')
    expect(detectAlertProvider('hooks.slack.com')).toBe('slack')
    expect(detectAlertProvider('alerts.example.com')).toBe('generic')
  })

  it('builds native WeCom text payloads instead of a generic JSON body', () => {
    const payload = buildAlertPayload('wecom', {
      eventId: 'event-1',
      sentAt: '2026-10-28T00:00:00.000Z',
      ...firingEvent
    })
    const body = JSON.parse(payload.body)

    expect(body.msgtype).toBe('text')
    expect(body.text.content).toContain('Soma Ops health check failed')
    expect(body.text.content).toContain('eventId: event-1')
    expect(body.source).toBeUndefined()
  })

  it('builds generic JSON with the stable Soma envelope', () => {
    const payload = buildAlertPayload('generic', {
      eventId: 'event-1',
      sentAt: '2026-10-28T00:00:00.000Z',
      ...firingEvent
    })
    expect(JSON.parse(payload.body)).toMatchObject({
      source: 'soma-ops',
      eventId: 'event-1',
      event: 'firing',
      incidentId: 'soma-ops-health'
    })
  })

  it('rejects provider HTTP 200 responses that carry a business error', async () => {
    await expect(
      assessAlertResponse(
        'wecom',
        new Response(JSON.stringify({ errcode: 93000, errmsg: 'invalid webhook url' }), {
          status: 200
        })
      )
    ).resolves.toMatchObject({ accepted: false, providerCode: 93000 })
    await expect(
      assessAlertResponse(
        'dingtalk',
        new Response(JSON.stringify({ errcode: 310000, errmsg: 'sign not match' }), { status: 200 })
      )
    ).resolves.toMatchObject({ accepted: false, providerCode: 310000 })
  })

  it('accepts successful provider responses and rejects malformed bodies', async () => {
    await expect(
      assessAlertResponse('wecom', new Response(JSON.stringify({ errcode: 0 }), { status: 200 }))
    ).resolves.toMatchObject({ accepted: true, providerCode: 0 })
    await expect(
      assessAlertResponse('feishu', new Response(JSON.stringify({ code: 0 }), { status: 200 }))
    ).resolves.toMatchObject({ accepted: true, providerCode: 0 })
    await expect(
      assessAlertResponse(
        'dingtalk',
        new Response(JSON.stringify({ StatusCode: 0 }), { status: 200 })
      )
    ).resolves.toMatchObject({ accepted: true, providerCode: 0 })
    await expect(
      assessAlertResponse('wecom', new Response('not-json', { status: 200 }))
    ).resolves.toMatchObject({ accepted: false })
  })
})

describe('OpsHealthMonitor incident lifecycle', () => {
  it('waits for the failure threshold, suppresses repeats and emits recovery', async () => {
    let now = 1_000_000
    let healthy = false
    const alert = vi.fn(async (_event: OpsAlertEvent) => ({
      eventId: 'event',
      delivered: true,
      anyDelivered: true,
      allDelivered: true,
      deliveries: []
    }))
    const monitor = new OpsHealthMonitor({
      check: async () => {
        if (!healthy) throw new Error('database unavailable')
      },
      alert,
      intervalMs: 60_000,
      failureThreshold: 2,
      repeatMs: 900_000,
      now: () => now
    })

    await monitor.tick()
    expect(alert).not.toHaveBeenCalled()
    expect(monitor.getState().consecutiveFailures).toBe(1)

    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(1)
    expect(alert.mock.calls[0]?.[0]).toMatchObject({
      event: 'firing',
      incidentId: 'soma-ops-health'
    })
    expect(monitor.getState()).toMatchObject({ firing: true, lastAlertedAt: now })

    now += 60_000
    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(1)

    now += 900_000
    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(2)
    expect(alert.mock.calls[1]?.[0]).toMatchObject({ event: 'firing' })

    healthy = true
    await monitor.tick()
    expect(alert).toHaveBeenCalledTimes(2)
    await monitor.tick()

    expect(alert).toHaveBeenCalledTimes(3)
    expect(alert.mock.calls[2]?.[0]).toMatchObject({ event: 'recovered' })
    expect(monitor.getState()).toMatchObject({
      firing: false,
      consecutiveFailures: 0,
      consecutiveSuccesses: 2,
      lastAlertedAt: null
    })
  })

  it('keeps an incident firing and retries when delivery only partially succeeds', async () => {
    const alert = vi.fn(async (_event: OpsAlertEvent) => ({
      eventId: 'event',
      delivered: false,
      anyDelivered: true,
      allDelivered: false,
      deliveries: []
    }))
    const monitor = new OpsHealthMonitor({
      check: async () => {
        throw new Error('database unavailable')
      },
      alert,
      intervalMs: 60_000,
      failureThreshold: 1,
      repeatMs: 900_000
    })

    await monitor.tick()
    await monitor.tick()

    expect(alert).toHaveBeenCalledTimes(2)
    expect(monitor.getState().firing).toBe(true)
    expect(monitor.getState().lastAlertedAt).toBeNull()
  })

  it('does not clear a firing incident when the recovery notice is not delivered', async () => {
    let healthy = false
    const alert = vi.fn(async (event: OpsAlertEvent) => ({
      eventId: 'event',
      delivered: event.event === 'firing',
      anyDelivered: true,
      allDelivered: event.event === 'firing',
      deliveries: []
    }))
    const monitor = new OpsHealthMonitor({
      check: async () => {
        if (!healthy) throw new Error('database unavailable')
      },
      alert,
      intervalMs: 60_000,
      failureThreshold: 1,
      repeatMs: 900_000
    })

    await monitor.tick()
    healthy = true
    await monitor.tick()
    expect(monitor.getState().firing).toBe(true)

    await monitor.tick()

    expect(alert.mock.calls.filter(([event]) => event.event === 'recovered')).toHaveLength(2)
    expect(monitor.getState().firing).toBe(true)
    expect(monitor.getState().lastAlertedAt).not.toBeNull()
  })
})
