import { describe, expect, it } from 'vitest'
import {
  assessAlertResponse,
  buildAlertPayload,
  detectAlertProvider,
  parseAlertRoutes,
  redactAlertRoute,
  registrableDomain
} from './lib/soma-alert-routes.mjs'

const validConfig = {
  routes: [
    { id: 'primary', url: 'https://alerts.soma-monitoring.example.net/hook' },
    { id: 'secondary', url: 'https://paging.soma-backup.example.org/hook' }
  ]
}

describe('alert route validation', () => {
  it('accepts two independent https routes', () => {
    const routes = parseAlertRoutes(validConfig)
    expect(routes).toHaveLength(2)
    expect(routes[0]).toMatchObject({ id: 'primary', host: 'alerts.soma-monitoring.example.net' })
  })

  it('rejects fewer than two routes', () => {
    expect(() => parseAlertRoutes({ routes: [validConfig.routes[0]] })).toThrow(/two alert routes/)
  })

  it('rejects two routes on the same registrable domain', () => {
    expect(() =>
      parseAlertRoutes({
        routes: [
          { id: 'primary', url: 'https://a.example.com/hook' },
          { id: 'secondary', url: 'https://b.example.com/hook' }
        ]
      })
    ).toThrow(/independent registrable domains/)
  })

  it('rejects insecure, credentialed and private destinations', () => {
    expect(() =>
      parseAlertRoutes({
        routes: [
          { id: 'primary', url: 'http://a.example.com/hook' },
          { id: 'secondary', url: 'https://b.example.org/hook' }
        ]
      })
    ).toThrow(/https/)
    expect(() =>
      parseAlertRoutes({
        routes: [
          { id: 'primary', url: 'https://user:pass@a.example.com/hook' },
          { id: 'secondary', url: 'https://b.example.org/hook' }
        ]
      })
    ).toThrow(/credentials/)
    expect(() =>
      parseAlertRoutes({
        routes: [
          { id: 'primary', url: 'https://localhost/hook' },
          { id: 'secondary', url: 'https://b.example.org/hook' }
        ]
      })
    ).toThrow(/private host/)
  })

  it('requires unique route ids', () => {
    expect(() =>
      parseAlertRoutes({
        routes: [
          { id: 'primary', url: 'https://a.example.com/hook' },
          { id: 'primary', url: 'https://b.example.org/hook' }
        ]
      })
    ).toThrow(/unique/)
  })

  it('redacts the path and query from evidence', () => {
    const [route] = parseAlertRoutes(validConfig)
    const redacted = redactAlertRoute(route)
    expect(redacted.host).toBe('alerts.soma-monitoring.example.net')
    expect(redacted.urlSha256Prefix).toMatch(/^[a-f0-9]{12}$/)
    expect(JSON.stringify(redacted)).not.toContain('/hook')
  })

  it('treats two-label public suffixes as one registrable domain', () => {
    expect(registrableDomain('alerts.example.co.uk')).toBe('example.co.uk')
    expect(registrableDomain('a.example.co.uk')).toBe('example.co.uk')
    expect(registrableDomain('alerts.example.org')).toBe('example.org')
  })

  it('detects native webhook providers and formats their payloads', () => {
    expect(detectAlertProvider('qyapi.weixin.qq.com')).toBe('wecom')
    expect(detectAlertProvider('open.feishu.cn')).toBe('feishu')
    expect(detectAlertProvider('oapi.dingtalk.com')).toBe('dingtalk')
    expect(detectAlertProvider('hooks.slack.com')).toBe('slack')
    expect(detectAlertProvider('alerts.example.com')).toBe('generic')
    const payload = JSON.parse(
      buildAlertPayload('wecom', {
        eventId: 'event-1',
        sentAt: '2026-10-28T00:00:00.000Z',
        incidentId: 'check',
        event: 'firing',
        severity: 'test',
        title: 'Route check',
        message: 'No customer impact.'
      })
    )
    expect(payload.msgtype).toBe('text')
    expect(payload.text.content).toContain('Route check')
    expect(payload.source).toBeUndefined()
  })

  it('fails delivery when a provider returns HTTP 200 with a business error', async () => {
    await expect(
      assessAlertResponse(
        'wecom',
        new Response(JSON.stringify({ errcode: 93000, errmsg: 'invalid webhook url' }), {
          status: 200
        })
      )
    ).resolves.toMatchObject({ accepted: false, providerCode: 93000 })
    await expect(
      assessAlertResponse('feishu', new Response(JSON.stringify({ code: 0 }), { status: 200 }))
    ).resolves.toMatchObject({ accepted: true, providerCode: 0 })
    await expect(
      assessAlertResponse('generic', new Response(null, { status: 204 }))
    ).resolves.toMatchObject({ accepted: true })
  })
})
