import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadConfig } from '../../src/config.js'

const productionBase = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://soma:test@127.0.0.1:5432/soma_ops',
  OTP_PEPPER: 'test-only-production-otp-pepper-with-32-characters',
  ADMIN_MFA_ENCRYPTION_KEY: 'test-only-production-mfa-key-with-32-characters'
} satisfies NodeJS.ProcessEnv

describe('production security configuration', () => {
  it('requires the administrator MFA encryption key in production', () => {
    const env = { ...productionBase }
    delete (env as Partial<typeof env>).ADMIN_MFA_ENCRYPTION_KEY

    expect(() => loadConfig(env)).toThrow('ADMIN_MFA_ENCRYPTION_KEY')
  })

  it('does not silently fall back to a development MFA key in production', () => {
    const config = loadConfig(productionBase)

    expect(config.adminMfaEncryptionKey).toBe(productionBase.ADMIN_MFA_ENCRYPTION_KEY)
    expect(config.cookieSecure).toBe(true)
  })

  it('requires signed case package settings to be configured as one complete group', () => {
    expect(() =>
      loadConfig({ ...productionBase, CASE_PACKAGE_STORAGE_DIR: '/data/case-packages' })
    ).toThrow('case package')

    const config = loadConfig({
      ...productionBase,
      CASE_PACKAGE_STORAGE_DIR: '/data/case-packages',
      CASE_PACKAGE_PUBLIC_BASE_URL: 'https://soma.restin.top/v1/case-packages/',
      CASE_PACKAGE_SIGNING_PUBLIC_KEY: 'public-key',
      CASE_PACKAGE_SIGNING_KEY_ID: 'case-release-1'
    })
    expect(config.casePackageStorageDir).toBe('/data/case-packages')
    expect(config.casePackageSigningKeyId).toBe('case-release-1')
  })

  it('accepts an overlapping previous case package key but rejects a partial or duplicate rotation', () => {
    const base = {
      ...productionBase,
      CASE_PACKAGE_STORAGE_DIR: '/data/case-packages',
      CASE_PACKAGE_PUBLIC_BASE_URL: 'https://soma.restin.top/v1/case-packages/',
      CASE_PACKAGE_SIGNING_PUBLIC_KEY: 'current-public-key',
      CASE_PACKAGE_SIGNING_KEY_ID: 'case-release-2'
    }
    expect(() =>
      loadConfig({ ...base, CASE_PACKAGE_PREVIOUS_SIGNING_PUBLIC_KEY: 'previous-public-key' })
    ).toThrow('previous case package')
    expect(() =>
      loadConfig({
        ...base,
        CASE_PACKAGE_PREVIOUS_SIGNING_PUBLIC_KEY: 'previous-public-key',
        CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID: 'case-release-2'
      })
    ).toThrow('different key ID')

    const config = loadConfig({
      ...base,
      CASE_PACKAGE_PREVIOUS_SIGNING_PUBLIC_KEY: 'previous-public-key',
      CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID: 'case-release-1'
    })
    expect(config.casePackagePreviousSigningKeyId).toBe('case-release-1')
    expect(config.casePackagePreviousSigningPublicKey).toBe('previous-public-key')
  })

  it('requires Skill Marketplace signing credentials as one complete group', () => {
    expect(() =>
      loadConfig({
        ...productionBase,
        SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY: 'private-key'
      })
    ).toThrow('Skill Marketplace signing')

    const config = loadConfig({
      ...productionBase,
      SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY: 'private-key',
      SKILL_MARKETPLACE_SIGNING_KEY_ID: 'soma-skills-prod-2'
    })
    expect(config.skillMarketplaceSigning).toEqual({
      privateKeyPem: 'private-key',
      keyId: 'soma-skills-prod-2'
    })
  })

  it('loads an Aliyun SMS provider only with every required credential', () => {
    expect(() =>
      loadConfig({
        ...productionBase,
        SMS_PROVIDER: 'aliyun',
        ALIYUN_SMS_ACCESS_KEY_ID: 'access-key-id'
      })
    ).toThrow('Aliyun SMS')

    const config = loadConfig({
      ...productionBase,
      SMS_PROVIDER: 'aliyun',
      ALIYUN_SMS_ACCESS_KEY_ID: 'access-key-id',
      ALIYUN_SMS_ACCESS_KEY_SECRET: 'access-key-secret',
      ALIYUN_SMS_SIGN_NAME: 'Soma',
      ALIYUN_SMS_TEMPLATE_CODE: 'SMS_123456789'
    })

    expect(config.sms).toMatchObject({
      kind: 'aliyun',
      providerName: 'aliyun',
      signName: 'Soma',
      templateCode: 'SMS_123456789',
      regionId: 'cn-hangzhou',
      endpoint: 'https://dysmsapi.aliyuncs.com'
    })
  })

  it('requires the HTTP SMS gateway URL and token together', () => {
    expect(() =>
      loadConfig({ ...productionBase, SMS_PROVIDER_URL: 'https://sms.example.test/send' })
    ).toThrow('URL and token')
  })

  it('pins the WeChat platform key and requires TLS in production', () => {
    const directory = mkdtempSync(join(tmpdir(), 'soma-ops-wechat-config-'))
    const merchantKeyPath = join(directory, 'apiclient_key.pem')
    const platformKeyPath = join(directory, 'pub_key.pem')
    writeFileSync(merchantKeyPath, 'merchant-private-key\n', { mode: 0o600 })
    writeFileSync(platformKeyPath, 'platform-public-key\n', { mode: 0o600 })
    const base = {
      ...productionBase,
      WECHAT_MCH_ID: '1900000001',
      WECHAT_APP_ID: 'wx-test-app',
      WECHAT_MCH_SERIAL_NO: 'MERCHANT-SERIAL',
      WECHAT_MCH_PRIVATE_KEY_PATH: merchantKeyPath,
      WECHAT_PLATFORM_CERT_PATH: platformKeyPath,
      WECHAT_API_V3_KEY: 'x'.repeat(32),
      WECHAT_NOTIFY_URL: 'https://soma.example/v1/webhooks/wechat/pay'
    }
    try {
      expect(() => loadConfig(base)).toThrow('WECHAT_PLATFORM_SERIAL_NO')
      expect(() =>
        loadConfig({
          ...base,
          WECHAT_PLATFORM_SERIAL_NO: 'PUB_KEY_ID_TEST',
          WECHAT_NOTIFY_URL: 'http://soma.example/v1/webhooks/wechat/pay'
        })
      ).toThrow('HTTPS')

      const config = loadConfig({ ...base, WECHAT_PLATFORM_SERIAL_NO: 'PUB_KEY_ID_TEST' })
      expect(config.wechat?.platformSerialNo).toBe('PUB_KEY_ID_TEST')
      expect(config.wechat?.merchantPrivateKeyPem).toBe('merchant-private-key\n')
      expect(config.wechat?.platformCertificatePem).toBe('platform-public-key\n')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('loads WeChat website login only with a complete HTTPS configuration', () => {
    expect(() =>
      loadConfig({
        ...productionBase,
        WECHAT_LOGIN_APP_ID: 'wx-website-app'
      })
    ).toThrow('WeChat website login')
    expect(() =>
      loadConfig({
        ...productionBase,
        WECHAT_LOGIN_APP_ID: 'wx-website-app',
        WECHAT_LOGIN_APP_SECRET: 'website-secret',
        WECHAT_LOGIN_REDIRECT_URI: 'http://soma.example/v1/auth/wechat/callback'
      })
    ).toThrow('HTTPS')

    const config = loadConfig({
      ...productionBase,
      WECHAT_LOGIN_APP_ID: 'wx-website-app',
      WECHAT_LOGIN_APP_SECRET: 'website-secret',
      WECHAT_LOGIN_REDIRECT_URI: 'https://soma.example/v1/auth/wechat/callback'
    })
    expect(config.wechatLogin).toMatchObject({
      appId: 'wx-website-app',
      redirectUri: 'https://soma.example/v1/auth/wechat/callback',
      apiBaseUrl: 'https://api.weixin.qq.com',
      authorizeUrl: 'https://open.weixin.qq.com/connect/qrconnect',
      challengeTtlSeconds: 300
    })
  })

  it('loads signing keys from read-only files without accepting two key sources', () => {
    const directory = mkdtempSync(join(tmpdir(), 'soma-ops-config-'))
    const keyPath = join(directory, 'marketplace.pem')
    writeFileSync(keyPath, 'file-private-key\n', { mode: 0o600 })
    try {
      const config = loadConfig({
        ...productionBase,
        SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY_FILE: keyPath,
        SKILL_MARKETPLACE_SIGNING_KEY_ID: 'soma-skills-prod-2',
        CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY_FILE: keyPath,
        CONNECTOR_CATALOG_SIGNING_KEY_ID: 'soma-skills-prod-2'
      })

      expect(config.skillMarketplaceSigning).toEqual({
        privateKeyPem: 'file-private-key\n',
        keyId: 'soma-skills-prod-2'
      })
      expect(config.connectorCatalogSigning).toEqual({
        privateKeyPem: 'file-private-key\n',
        keyId: 'soma-skills-prod-2'
      })
      expect(() =>
        loadConfig({
          ...productionBase,
          SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY: 'inline-key',
          SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY_FILE: keyPath,
          SKILL_MARKETPLACE_SIGNING_KEY_ID: 'soma-skills-prod-2'
        })
      ).toThrow('exactly one private key source')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('loads an ordered model-gateway failover list with model maps and cost overrides', () => {
    const config = loadConfig({
      ...productionBase,
      MODEL_GATEWAY_UPSTREAMS: JSON.stringify([
        {
          name: 'deepseek',
          baseUrl: 'https://api.deepseek.com/v1/',
          apiKey: 'primary-server-key',
          models: { 'deepseek-flash': 'deepseek-flash' }
        },
        {
          name: 'backup',
          baseUrl: 'https://backup.example.com/v1',
          apiKey: 'backup-server-key',
          models: { 'deepseek-flash': 'backup-chat' },
          responseTimeoutMs: 12_000,
          providerCostRates: {
            inputMicrosPerMillion: '1000',
            cachedInputMicrosPerMillion: 200,
            outputMicrosPerMillion: 3000
          }
        }
      ]),
      MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS: '32',
      MODEL_GATEWAY_MAX_QUEUED_REQUESTS: '64',
      MODEL_GATEWAY_QUEUE_TIMEOUT_MS: '5000'
    })

    expect(config.modelGateway?.upstreams).toHaveLength(2)
    expect(config.modelGateway?.upstreams[0]).toMatchObject({
      name: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      models: { 'deepseek-flash': 'deepseek-flash' }
    })
    expect(config.modelGateway?.upstreams[1]?.providerCostRates).toEqual({
      inputMicrosPerMillion: 1000n,
      cachedInputMicrosPerMillion: 200n,
      outputMicrosPerMillion: 3000n
    })
    expect(config.modelGateway).toMatchObject({
      upstreamName: 'deepseek',
      maxConcurrentRequests: 32,
      maxConcurrentRequestsPerUser: 8,
      maxQueuedRequests: 64,
      maxQueuedRequestsPerUser: 8,
      queueTimeoutMs: 5000
    })
  })

  it('caps gateway concurrency at the narrowest upstream and loads stream safety limits', () => {
    const config = loadConfig({
      ...productionBase,
      MODEL_GATEWAY_UPSTREAMS: JSON.stringify([
        {
          name: 'primary',
          baseUrl: 'https://primary.example.com/v1',
          apiKey: 'primary-key',
          maxConcurrentRequests: 10
        },
        {
          name: 'backup',
          baseUrl: 'https://backup.example.com/v1',
          apiKey: 'backup-key',
          maxConcurrentRequests: 24
        }
      ]),
      MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS: '64',
      MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS_PER_USER: '4',
      MODEL_GATEWAY_MAX_QUEUED_REQUESTS: '32',
      MODEL_GATEWAY_MAX_QUEUED_REQUESTS_PER_USER: '6',
      MODEL_GATEWAY_MAX_RESPONSE_BYTES: '2097152',
      MODEL_GATEWAY_STREAM_DRAIN_TIMEOUT_MS: '12000',
      MODEL_GATEWAY_IP_RATE_LIMIT_MAX: '9000'
    })

    expect(config.modelGateway).toMatchObject({
      maxConcurrentRequests: 10,
      maxConcurrentRequestsPerUser: 4,
      maxQueuedRequests: 32,
      maxQueuedRequestsPerUser: 6,
      maxResponseBytes: 2_097_152,
      streamDrainTimeoutMs: 12_000,
      ipRateLimitMax: 9_000
    })
    expect(
      config.modelGateway?.upstreams.map((upstream) => upstream.maxConcurrentRequests)
    ).toEqual([10, 24])
  })

  it('loads a bounded output reservation for each upstream TPM window', () => {
    const config = loadConfig({
      ...productionBase,
      MODEL_GATEWAY_UPSTREAMS: JSON.stringify([
        {
          name: 'primary',
          baseUrl: 'https://primary.example.com/v1',
          apiKey: 'primary-key',
          rateLimitOutputTokens: 1536
        },
        {
          name: 'backup',
          baseUrl: 'https://backup.example.com/v1',
          apiKey: 'backup-key'
        }
      ])
    })

    expect(
      config.modelGateway?.upstreams.map((upstream) => upstream.rateLimitOutputTokens)
    ).toEqual([1_536, 4_096])
    expect(() =>
      loadConfig({
        ...productionBase,
        MODEL_GATEWAY_UPSTREAMS: JSON.stringify([
          {
            name: 'primary',
            baseUrl: 'https://primary.example.com/v1',
            apiKey: 'primary-key',
            rateLimitOutputTokens: 0
          }
        ])
      })
    ).toThrow()
  })

  it('rejects ambiguous, duplicate, or malformed model-gateway failures lists', () => {
    expect(() =>
      loadConfig({
        ...productionBase,
        MODEL_GATEWAY_UPSTREAM_BASE_URL: 'https://api.deepseek.com/v1',
        MODEL_GATEWAY_UPSTREAM_API_KEY: 'legacy-key',
        MODEL_GATEWAY_UPSTREAMS: JSON.stringify([
          { name: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'key' }
        ])
      })
    ).toThrow('not both')

    expect(() =>
      loadConfig({
        ...productionBase,
        MODEL_GATEWAY_UPSTREAMS: JSON.stringify([
          { name: 'same', baseUrl: 'https://a.example.com/v1', apiKey: 'a' },
          { name: 'SAME', baseUrl: 'https://b.example.com/v1', apiKey: 'b' }
        ])
      })
    ).toThrow('unique')

    expect(() => loadConfig({ ...productionBase, MODEL_GATEWAY_UPSTREAMS: '{not-json' })).toThrow(
      'JSON array'
    )
  })
})
