import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { loadSiteSettingsPayload, runSiteSettings } from '../../scripts/apply-site-settings.js'

const settings = {
  site: {
    siteName: 'Example Site',
    baseUrl: 'https://soma.restin.top',
    downloadUrl: 'https://soma.restin.top/download.html',
    docsUrl: 'https://soma.restin.top/docs.html',
    termsUrl: 'https://soma.restin.top/terms.html',
    privacyUrl: 'https://soma.restin.top/privacy.html',
    maintenanceMode: false,
    maintenanceMessage: '',
    allowedPlatforms: ['windows']
  },
  support: { email: 'support@example.test', responseWindowHours: 24, refundPolicy: 'manual_review' },
  customer_service: {
    email: 'support@example.test',
    wechat: '10000000000',
    qq: null,
    phone: '10000000000',
    workingHours: '工作日 09:00-18:00',
    responseWindowHours: 24,
    helpUrl: 'https://soma.restin.top/docs-troubleshooting.html'
  },
  paid_sales: {
    enabled: false,
    operatorLegalName: 'Example Research Organization',
    operatorRegisteredAddress: '123 Example Street',
    refundPolicyUrl: 'https://soma.restin.top/refund.html',
    privacyRequestUrl: 'https://soma.restin.top/privacy.html#rights',
    disclosureReviewedAt: null,
    disclosureReviewedBy: null
  },
  feature_flags: {
    caseStore: false,
    skillMarketplace: true,
    invitations: true,
    campaigns: true,
    notifications: true,
    scheduledTasks: false,
    remoteSkillUpdates: true,
    computerUse: false,
    trial: true
  }
} as Awaited<ReturnType<typeof loadSiteSettingsPayload>>

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

describe('apply site settings', () => {
  it('keeps the tracked self-hosting template safe and paid-sales disabled', async () => {
    const path = fileURLToPath(
      new URL('../../config/site-settings.production.json', import.meta.url)
    )
    const payload = await loadSiteSettingsPayload(path)

    expect(payload.site).toMatchObject({
      siteName: 'Soma',
      baseUrl: 'https://example.com'
    })
    expect(payload.paid_sales).toMatchObject({
      enabled: false,
      operatorLegalName: 'Example Research Organization',
      disclosureReviewedBy: null
    })
    expect(payload.feature_flags).toMatchObject({ caseStore: false })
  })

  it('uses read-only comparison by default', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBeUndefined()
      return jsonResponse({
        items: [
          { key: 'site', value: settings.site },
          { key: 'support', value: settings.support },
          { key: 'customer_service', value: null },
          { key: 'paid_sales', value: settings.paid_sales },
          { key: 'feature_flags', value: settings.feature_flags }
        ]
      })
    })

    const result = await runSiteSettings({
      baseUrl: 'https://soma.restin.top/',
      token: 'token',
      payload: settings,
      apply: false,
      fetchImpl
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(result.mode).toBe('dry-run')
    expect(result.items.find((item) => item.key === 'customer_service')?.status).toBe('would-update')
    expect(result.items.filter((item) => item.status === 'unchanged')).toHaveLength(4)
  })

  it('applies changed keys with bearer auth and verifies the server echo', async () => {
    const puts: Array<{ url: string; body: Record<string, unknown>; headers: Headers }> = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (!init?.method) {
        return jsonResponse({
          items: [
            { key: 'site', value: settings.site },
            { key: 'support', value: settings.support },
            { key: 'customer_service', value: null },
            { key: 'paid_sales', value: settings.paid_sales },
            { key: 'feature_flags', value: settings.feature_flags }
          ]
        })
      }
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      puts.push({ url, body, headers: new Headers(init.headers) })
      return jsonResponse({ setting: { key: 'customer_service', value: body.value } })
    })

    const result = await runSiteSettings({
      baseUrl: 'https://soma.restin.top',
      token: 'token',
      payload: settings,
      apply: true,
      fetchImpl
    })

    expect(result.mode).toBe('apply')
    expect(puts).toHaveLength(1)
    expect(puts[0]?.url).toBe('https://soma.restin.top/v1/admin/settings/customer_service')
    expect(puts[0]?.headers.get('authorization')).toBe('Bearer token')
    expect(puts[0]?.headers.get('idempotency-key')).toMatch(/^ga-settings-customer_service-/u)
    expect(puts[0]?.body).toMatchObject({ value: settings.customer_service })
    expect(result.items.find((item) => item.key === 'customer_service')?.status).toBe('updated')
  })

  it('preserves an operator-configured WeChat group QR code when the payload leaves it empty', async () => {
    const customerService = settings.customer_service as Record<string, unknown>
    const previousCustomerService = {
      ...customerService,
      wechat: 'legacy-wechat',
      wechatGroupQrUrl: 'https://cdn.soma.test/wechat-group.png',
      wechatGroupName: '运营后台改过的群名',
      wechatGroupNote: '运营后台改过的入群提示'
    }
    const puts: Array<Record<string, unknown>> = []
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      if (!init?.method) {
        return jsonResponse({
          items: [
            { key: 'site', value: settings.site },
            { key: 'support', value: settings.support },
            { key: 'customer_service', value: previousCustomerService },
            { key: 'paid_sales', value: settings.paid_sales },
            { key: 'feature_flags', value: settings.feature_flags }
          ]
        })
      }
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      puts.push(body)
      return jsonResponse({ setting: { key: 'customer_service', value: body.value } })
    })

    const result = await runSiteSettings({
      baseUrl: 'https://soma.restin.top',
      token: 'token',
      payload: settings,
      apply: true,
      fetchImpl
    })

    expect(puts).toHaveLength(1)
    expect(puts[0]?.value).toMatchObject({
      wechat: customerService.wechat,
      wechatGroupQrUrl: 'https://cdn.soma.test/wechat-group.png',
      wechatGroupName: '运营后台改过的群名',
      wechatGroupNote: '运营后台改过的入群提示'
    })
    expect(result.items.find((item) => item.key === 'customer_service')?.status).toBe('updated')
  })
})
