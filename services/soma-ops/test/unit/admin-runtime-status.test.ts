import { describe, expect, it } from 'vitest'
import type { AppConfig } from '../../src/config.js'
import { parseIndependentAlertRoutes } from '../../src/lib/alert-routes.js'
import { serializedAdminRuntimeStatus } from '../../src/routes/admin-users.js'

type RuntimeConfig = Pick<AppConfig, 'alerting' | 'sms' | 'wechat' | 'modelGateway'>

const smsToken = 'test-sms-token-placeholder'
const smsProviderUrl = 'https://sms-provider.example.com/send'
const upstreamApiKey = 'test-upstream-key-placeholder'
const apiV3Key = 'test-api-v3-key-placeholder'
const privateKey = 'test-merchant-private-key-placeholder'
const paymentNotifyUrl = 'https://api.example.com/v1/webhooks/wechat-pay/private'
const primaryAlertUrl = 'https://alerts.primary-example.com/hook/private'
const secondaryAlertUrl = 'https://paging.secondary-example.org/hook/private'

const configuredRuntime: RuntimeConfig = {
  sms: {
    kind: 'http',
    providerName: 'sms-gateway',
    url: smsProviderUrl,
    token: smsToken
  },
  wechat: {
    mchId: '1900000001',
    appId: 'wx0000000000000001',
    merchantSerialNo: 'merchant-serial',
    merchantPrivateKeyPem: privateKey,
    platformCertificatePem: 'test-platform-certificate-placeholder',
    platformSerialNo: 'platform-serial',
    apiV3Key,
    notifyUrl: paymentNotifyUrl,
    apiBaseUrl: 'https://api.mch.weixin.qq.com'
  },
  modelGateway: {
    upstreamBaseUrl: 'https://gateway-provider.example.com/v1',
    upstreamApiKey,
    upstreamName: 'primary-provider',
    upstreams: [
      {
        name: 'primary-provider',
        baseUrl: 'https://gateway-provider.example.com/v1',
        apiKey: upstreamApiKey,
        models: {},
        responseTimeoutMs: 30_000,
        maxConcurrentRequests: 64,
        requestsPerMinute: 0,
        tokensPerMinute: 0,
        queueTimeoutMs: 15_000,
        providerCostRates: null
      }
    ],
    idleTimeoutMs: 180_000,
    maxDurationMs: 600_000,
    defaultMaxOutputTokens: 8_192,
    maxOutputTokens: 32_768,
    maxConcurrentRequests: 64,
    maxConcurrentRequestsPerUser: 8,
    maxQueuedRequests: 128,
    maxQueuedRequestsPerUser: 8,
    queueTimeoutMs: 15_000,
    upstreamResponseTimeoutMs: 30_000,
    circuitFailureThreshold: 3,
    circuitCooldownMs: 30_000,
    maxResponseBytes: 16 * 1024 * 1024,
    streamDrainTimeoutMs: 30_000,
    ipRateLimitMax: 6000
  },
  alerting: {
    routes: parseIndependentAlertRoutes(primaryAlertUrl, secondaryAlertUrl),
    intervalMs: 60_000,
    failureThreshold: 2,
    repeatMs: 900_000,
    timeoutMs: 5_000
  }
}

describe('admin runtime status serialization', () => {
  it('fails closed when optional production integrations are absent', () => {
    expect(
      serializedAdminRuntimeStatus({
        alerting: null,
        sms: null,
        wechat: null,
        modelGateway: null
      })
    ).toEqual({
      smsConfigured: false,
      paymentConfigured: false,
      modelGatewayConfigured: false,
      alertingConfigured: false,
      alertRouteCount: 0
    })
  })

  it('reports integration readiness and the exact independent alert route count', () => {
    expect(serializedAdminRuntimeStatus(configuredRuntime)).toEqual({
      smsConfigured: true,
      paymentConfigured: true,
      modelGatewayConfigured: true,
      alertingConfigured: true,
      alertRouteCount: 2
    })
  })

  it('never exposes credentials, webhook URLs, or provider endpoints to the admin UI', () => {
    const serialized = JSON.stringify(serializedAdminRuntimeStatus(configuredRuntime))

    for (const secret of [
      smsToken,
      upstreamApiKey,
      apiV3Key,
      privateKey,
      primaryAlertUrl,
      secondaryAlertUrl,
      smsProviderUrl,
      paymentNotifyUrl,
      configuredRuntime.modelGateway?.upstreamBaseUrl
    ]) {
      if (secret) expect(serialized).not.toContain(secret)
    }
  })
})
