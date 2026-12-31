import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { parseIndependentAlertRoutes, type OpsAlertRoute } from './lib/alert-routes.js'
import type { DesktopHealthConfig } from './services/desktop-health-service.js'

const boolText = z.enum(['true', 'false']).transform((value) => value === 'true')

const modelGatewayCostRatesSchema = z
  .object({
    inputMicrosPerMillion: z.union([z.string(), z.number()]),
    cachedInputMicrosPerMillion: z.union([z.string(), z.number()]),
    outputMicrosPerMillion: z.union([z.string(), z.number()])
  })
  .strict()

const modelGatewayUpstreamSchema = z
  .object({
    name: z.string().trim().min(1).max(64),
    baseUrl: z.string().url(),
    apiKey: z.string().min(1),
    models: z.record(z.string().trim().min(1), z.string().trim().min(1)).optional(),
    responseTimeoutMs: z.coerce.number().int().min(1000).max(600_000).optional(),
    maxConcurrentRequests: z.coerce.number().int().min(1).max(10_000).optional(),
    requestsPerMinute: z.coerce.number().int().min(0).max(1_000_000).optional(),
    tokensPerMinute: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
    rateLimitOutputTokens: z.coerce.number().int().min(1).max(1_000_000).optional(),
    queueTimeoutMs: z.coerce.number().int().min(0).max(600_000).optional(),
    providerCostRates: modelGatewayCostRatesSchema.optional()
  })
  .strict()

const modelGatewayUpstreamsSchema = z
  .array(modelGatewayUpstreamSchema)
  .min(1)
  .max(8)
  .superRefine((upstreams, context) => {
    const names = new Set<string>()
    for (const [index, upstream] of upstreams.entries()) {
      const normalized = upstream.name.toLowerCase()
      if (names.has(normalized)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'name'],
          message: 'Model gateway upstream names must be unique.'
        })
      }
      names.add(normalized)
    }
  })

const rawSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(8088),
    DATABASE_URL: z.string().min(1),
    DATABASE_SSL: boolText.default(false),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(20),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    TRUST_PROXY: boolText.default(false),
    COOKIE_SECURE: boolText.optional(),
    COOKIE_DOMAIN: z.string().min(1).optional(),
    USER_SESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(300)
      .default(30 * 24 * 60 * 60),
    ADMIN_SESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(300)
      .default(12 * 60 * 60),
    ADMIN_MFA_ENCRYPTION_KEY: z.string().min(32).optional(),
    ADMIN_MFA_REQUIRED: boolText.default(true),
    OTP_PEPPER: z.string().min(32).optional(),
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(1800).default(300),
    OTP_RESEND_SECONDS: z.coerce.number().int().min(30).max(600).default(60),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_MAX_REQUESTS_PER_PHONE_PER_HOUR: z.coerce.number().int().min(1).max(60).default(10),
    OTP_MAX_REQUESTS_PER_IP_PER_HOUR: z.coerce.number().int().min(1).max(600).default(30),
    ORDER_RECONCILE_INTERVAL_MS: z.coerce.number().int().min(10_000).max(3_600_000).default(60_000),
    ORDER_RECONCILE_MIN_AGE_SECONDS: z.coerce.number().int().min(30).max(3_600).default(120),
    ORDER_RECONCILE_MAX_AGE_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    ACCOUNT_DELETION_SWEEP_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(60_000)
      .max(86_400_000)
      .default(300_000),
    ORDER_RECONCILE_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(20),
    OPS_ALERT_PRIMARY_WEBHOOK_URL: z.string().url().optional(),
    OPS_ALERT_SECONDARY_WEBHOOK_URL: z.string().url().optional(),
    OPS_ALERT_INTERVAL_MS: z.coerce.number().int().min(15_000).max(3_600_000).default(60_000),
    OPS_ALERT_FAILURE_THRESHOLD: z.coerce.number().int().min(1).max(10).default(2),
    OPS_ALERT_REPEAT_MS: z.coerce.number().int().min(60_000).max(86_400_000).default(900_000),
    OPS_ALERT_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(5_000),
    DESKTOP_HEALTH_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(15 * 60_000)
      .max(7 * 24 * 60 * 60_000)
      .default(24 * 60 * 60_000),
    DESKTOP_HEALTH_UPDATE_SETTLE_MS: z.coerce
      .number()
      .int()
      .min(60_000)
      .max(60 * 60_000)
      .default(10 * 60_000),
    DESKTOP_HEALTH_ALERT_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(60_000)
      .max(3_600_000)
      .default(5 * 60_000),
    DESKTOP_HEALTH_MIN_UPDATE_ATTEMPTS: z.coerce.number().int().min(1).max(10_000).default(20),
    DESKTOP_HEALTH_MIN_STARTUP_ATTEMPTS: z.coerce.number().int().min(1).max(10_000).default(20),
    DESKTOP_HEALTH_UPDATE_SUCCESS_THRESHOLD_PERCENT: z.coerce.number().min(0).max(100).default(95),
    DESKTOP_HEALTH_STARTUP_FAILURE_THRESHOLD_PERCENT: z.coerce.number().min(0).max(100).default(5),
    SMS_PROVIDER: z.enum(['http', 'aliyun']).default('http'),
    SMS_PROVIDER_NAME: z.string().min(1).default('http-gateway'),
    SMS_PROVIDER_URL: z.string().url().optional(),
    SMS_PROVIDER_TOKEN: z.string().min(1).optional(),
    ALIYUN_SMS_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    ALIYUN_SMS_ACCESS_KEY_SECRET: z.string().min(1).optional(),
    ALIYUN_SMS_SIGN_NAME: z.string().trim().min(1).optional(),
    ALIYUN_SMS_TEMPLATE_CODE: z.string().trim().min(1).optional(),
    ALIYUN_SMS_REGION_ID: z.string().trim().min(1).default('cn-hangzhou'),
    ALIYUN_SMS_ENDPOINT: z.string().url().default('https://dysmsapi.aliyuncs.com'),
    ALIYUN_SMS_SECURITY_TOKEN: z.string().min(1).optional(),
    WECHAT_MCH_ID: z.string().min(1).optional(),
    WECHAT_APP_ID: z.string().min(1).optional(),
    WECHAT_MCH_SERIAL_NO: z.string().min(1).optional(),
    WECHAT_MCH_PRIVATE_KEY_PATH: z.string().min(1).optional(),
    WECHAT_PLATFORM_CERT_PATH: z.string().min(1).optional(),
    WECHAT_PLATFORM_SERIAL_NO: z.string().min(1).optional(),
    WECHAT_API_V3_KEY: z.string().length(32).optional(),
    WECHAT_NOTIFY_URL: z.string().url().optional(),
    WECHAT_API_BASE_URL: z.string().url().default('https://api.mch.weixin.qq.com'),
    WECHAT_LOGIN_APP_ID: z.string().trim().min(1).optional(),
    WECHAT_LOGIN_APP_SECRET: z.string().min(1).optional(),
    WECHAT_LOGIN_REDIRECT_URI: z.string().url().optional(),
    WECHAT_LOGIN_API_BASE_URL: z.string().url().default('https://api.weixin.qq.com'),
    WECHAT_LOGIN_AUTHORIZE_URL: z
      .string()
      .url()
      .default('https://open.weixin.qq.com/connect/qrconnect'),
    WECHAT_LOGIN_CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    INTERNAL_API_TOKEN: z.string().min(32).optional(),
    MODEL_GATEWAY_MAX_ACTIVE_RESERVATIONS_PER_USER: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(16),
    MODEL_GATEWAY_LOW_BALANCE_CONCURRENCY_ENABLED: boolText.default(true),
    MODEL_GATEWAY_LOW_BALANCE_THRESHOLD_POINTS: z.coerce
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .default(1000),
    MODEL_GATEWAY_LOW_BALANCE_MAX_ACTIVE_RESERVATIONS: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(1),
    MODEL_GATEWAY_RESERVATION_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(900),
    MODEL_GATEWAY_ORPHANED_SETTLEMENT_GRACE_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(86_400)
      .default(600),
    MODEL_GATEWAY_RESERVATION_SWEEP_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(5000)
      .max(3_600_000)
      .default(60_000),
    MODEL_GATEWAY_UPSTREAMS: z.string().trim().min(1).optional(),
    MODEL_GATEWAY_UPSTREAM_BASE_URL: z.string().url().optional(),
    MODEL_GATEWAY_UPSTREAM_API_KEY: z.string().min(1).optional(),
    MODEL_GATEWAY_UPSTREAM_NAME: z.string().trim().min(1).max(128).default('openai-compatible'),
    MODEL_GATEWAY_UPSTREAM_RESPONSE_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(600_000)
      .default(30_000),
    MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS: z.coerce.number().int().min(1).max(10_000).default(64),
    MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS_PER_USER: z.coerce
      .number()
      .int()
      .min(1)
      .max(1_000)
      .default(8),
    MODEL_GATEWAY_MAX_QUEUED_REQUESTS: z.coerce.number().int().min(0).max(100_000).default(128),
    MODEL_GATEWAY_MAX_QUEUED_REQUESTS_PER_USER: z.coerce
      .number()
      .int()
      .min(0)
      .max(10_000)
      .default(8),
    MODEL_GATEWAY_QUEUE_TIMEOUT_MS: z.coerce.number().int().min(0).max(120_000).default(15_000),
    MODEL_GATEWAY_CIRCUIT_FAILURE_THRESHOLD: z.coerce.number().int().min(1).max(100).default(3),
    MODEL_GATEWAY_CIRCUIT_COOLDOWN_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(3_600_000)
      .default(30_000),
    MODEL_GATEWAY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).optional(),
    MODEL_GATEWAY_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(3_600_000).optional(),
    MODEL_GATEWAY_MAX_DURATION_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(3_600_000)
      .default(900_000),
    MODEL_GATEWAY_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(240),
    MODEL_GATEWAY_IP_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(6000),
    MODEL_GATEWAY_BODY_LIMIT_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(32 * 1024 * 1024)
      // Nginx (24 MiB) stays the stricter layer. A larger app limit means
      // an oversized body is answered here with structured JSON instead of an HTML ingress page.
      .default(16 * 1024 * 1024),
    MODEL_GATEWAY_MAX_RESPONSE_BYTES: z.coerce
      .number()
      .int()
      .min(64 * 1024)
      .max(64 * 1024 * 1024)
      .default(16 * 1024 * 1024),
    MODEL_GATEWAY_STREAM_DRAIN_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(300_000)
      .default(30_000),
    MODEL_GATEWAY_DEFAULT_MAX_OUTPUT_TOKENS: z.coerce
      .number()
      .int()
      .min(1)
      .max(1_000_000)
      .default(2048),
    MODEL_GATEWAY_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(1).max(1_000_000).default(32_768),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
    RATE_LIMIT_WINDOW: z.string().min(1).default('1 minute'),
    BODY_LIMIT_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(5 * 1024 * 1024)
      .default(1024 * 1024),
    CASE_PACKAGE_STORAGE_DIR: z.string().trim().min(1).optional(),
    CASE_PACKAGE_PUBLIC_BASE_URL: z.string().url().optional(),
    CASE_PACKAGE_SIGNING_PUBLIC_KEY: z.string().trim().min(1).optional(),
    CASE_PACKAGE_SIGNING_KEY_ID: z.string().trim().min(1).max(128).optional(),
    CASE_PACKAGE_PREVIOUS_SIGNING_PUBLIC_KEY: z.string().trim().min(1).optional(),
    CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID: z.string().trim().min(1).max(128).optional(),
    SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY: z.string().trim().min(1).optional(),
    SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY_FILE: z.string().trim().min(1).optional(),
    SKILL_MARKETPLACE_SIGNING_KEY_ID: z.string().trim().min(1).max(128).optional(),
    CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY: z.string().trim().min(1).optional(),
    CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY_FILE: z.string().trim().min(1).optional(),
    CONNECTOR_CATALOG_SIGNING_KEY_ID: z.string().trim().min(1).max(128).optional()
  })
  .superRefine((value, context) => {
    if (value.SMS_PROVIDER === 'http') {
      if (Boolean(value.SMS_PROVIDER_URL) !== Boolean(value.SMS_PROVIDER_TOKEN)) {
        context.addIssue({
          code: 'custom',
          path: ['SMS_PROVIDER_URL'],
          message: 'The HTTP SMS gateway URL and token must be configured together.'
        })
      }
    } else {
      const aliyunRequired = [
        value.ALIYUN_SMS_ACCESS_KEY_ID,
        value.ALIYUN_SMS_ACCESS_KEY_SECRET,
        value.ALIYUN_SMS_SIGN_NAME,
        value.ALIYUN_SMS_TEMPLATE_CODE
      ]
      if (!aliyunRequired.every(Boolean)) {
        context.addIssue({
          code: 'custom',
          path: ['ALIYUN_SMS_ACCESS_KEY_ID'],
          message:
            'Aliyun SMS requires access key id, access key secret, sign name, and template code.'
        })
      }
    }
    const wechatValues = [
      value.WECHAT_MCH_ID,
      value.WECHAT_APP_ID,
      value.WECHAT_MCH_SERIAL_NO,
      value.WECHAT_MCH_PRIVATE_KEY_PATH,
      value.WECHAT_PLATFORM_CERT_PATH,
      value.WECHAT_API_V3_KEY,
      value.WECHAT_NOTIFY_URL
    ]
    if (wechatValues.some(Boolean) && !wechatValues.every(Boolean)) {
      context.addIssue({
        code: 'custom',
        path: ['WECHAT_MCH_ID'],
        message: 'All WeChat merchant credential variables must be configured together.'
      })
    }
    if (value.NODE_ENV === 'production' && wechatValues.every(Boolean)) {
      if (!value.WECHAT_PLATFORM_SERIAL_NO) {
        context.addIssue({
          code: 'custom',
          path: ['WECHAT_PLATFORM_SERIAL_NO'],
          message:
            'WECHAT_PLATFORM_SERIAL_NO is required in production to pin the WeChat platform key.'
        })
      }
      if (value.WECHAT_NOTIFY_URL && !value.WECHAT_NOTIFY_URL.startsWith('https://')) {
        context.addIssue({
          code: 'custom',
          path: ['WECHAT_NOTIFY_URL'],
          message: 'WECHAT_NOTIFY_URL must use HTTPS in production.'
        })
      }
    }
    if (
      value.NODE_ENV === 'production' &&
      value.SMS_PROVIDER === 'aliyun' &&
      !value.ALIYUN_SMS_ENDPOINT.startsWith('https://')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['ALIYUN_SMS_ENDPOINT'],
        message: 'ALIYUN_SMS_ENDPOINT must use HTTPS in production.'
      })
    }
    if (value.NODE_ENV === 'production' && !value.OTP_PEPPER) {
      context.addIssue({
        code: 'custom',
        path: ['OTP_PEPPER'],
        message: 'OTP_PEPPER is required in production.'
      })
    }
    if (value.NODE_ENV === 'production' && !value.ADMIN_MFA_ENCRYPTION_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['ADMIN_MFA_ENCRYPTION_KEY'],
        message: 'ADMIN_MFA_ENCRYPTION_KEY is required in production.'
      })
    }
    if (value.NODE_ENV === 'production' && value.COOKIE_SECURE === false) {
      context.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must not be false in production.'
      })
    }
    const alertUrls = [value.OPS_ALERT_PRIMARY_WEBHOOK_URL, value.OPS_ALERT_SECONDARY_WEBHOOK_URL]
    if (alertUrls.some(Boolean) && !alertUrls.every(Boolean)) {
      context.addIssue({
        code: 'custom',
        path: ['OPS_ALERT_PRIMARY_WEBHOOK_URL'],
        message: 'Both Ops alert webhook URLs must be configured together.'
      })
    } else if (alertUrls.every(Boolean)) {
      try {
        parseIndependentAlertRoutes(alertUrls[0]!, alertUrls[1]!)
      } catch (error) {
        context.addIssue({
          code: 'custom',
          path: ['OPS_ALERT_PRIMARY_WEBHOOK_URL'],
          message: error instanceof Error ? error.message : 'Invalid Ops alert routes.'
        })
      }
    }
    const skillKeySources = [
      value.SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY,
      value.SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY_FILE
    ].filter(Boolean)
    if (skillKeySources.length > 1) {
      context.addIssue({
        code: 'custom',
        path: ['SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY'],
        message: 'Skill Marketplace signing must use exactly one private key source.'
      })
    }
    if (Boolean(skillKeySources.length) !== Boolean(value.SKILL_MARKETPLACE_SIGNING_KEY_ID)) {
      context.addIssue({
        code: 'custom',
        path: ['SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY'],
        message: 'Skill Marketplace signing key and key id must be configured together.'
      })
    }
    const connectorKeySources = [
      value.CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY,
      value.CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY_FILE
    ].filter(Boolean)
    if (connectorKeySources.length > 1) {
      context.addIssue({
        code: 'custom',
        path: ['CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY'],
        message: 'Connector catalog signing must use exactly one private key source.'
      })
    }
    if (Boolean(connectorKeySources.length) !== Boolean(value.CONNECTOR_CATALOG_SIGNING_KEY_ID)) {
      context.addIssue({
        code: 'custom',
        path: ['CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY'],
        message: 'Connector catalog signing key and key id must be configured together.'
      })
    }
    if (
      Boolean(value.MODEL_GATEWAY_UPSTREAM_BASE_URL) !==
      Boolean(value.MODEL_GATEWAY_UPSTREAM_API_KEY)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['MODEL_GATEWAY_UPSTREAM_BASE_URL'],
        message: 'Model gateway upstream URL and API key must be configured together.'
      })
    }
    if (
      value.MODEL_GATEWAY_UPSTREAMS &&
      (value.MODEL_GATEWAY_UPSTREAM_BASE_URL || value.MODEL_GATEWAY_UPSTREAM_API_KEY)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['MODEL_GATEWAY_UPSTREAMS'],
        message:
          'Use either MODEL_GATEWAY_UPSTREAMS or the legacy single-upstream variables, not both.'
      })
    }
    if (value.MODEL_GATEWAY_DEFAULT_MAX_OUTPUT_TOKENS > value.MODEL_GATEWAY_MAX_OUTPUT_TOKENS) {
      context.addIssue({
        code: 'custom',
        path: ['MODEL_GATEWAY_DEFAULT_MAX_OUTPUT_TOKENS'],
        message: 'The default model-gateway output limit must not exceed the maximum.'
      })
    }
    const idleTimeoutMs =
      value.MODEL_GATEWAY_IDLE_TIMEOUT_MS ?? value.MODEL_GATEWAY_TIMEOUT_MS ?? 180_000
    if (idleTimeoutMs > value.MODEL_GATEWAY_MAX_DURATION_MS) {
      context.addIssue({
        code: 'custom',
        path: ['MODEL_GATEWAY_IDLE_TIMEOUT_MS'],
        message: 'The model-gateway idle timeout must not exceed its maximum duration.'
      })
    }
    const casePackageValues = [
      value.CASE_PACKAGE_STORAGE_DIR,
      value.CASE_PACKAGE_PUBLIC_BASE_URL,
      value.CASE_PACKAGE_SIGNING_PUBLIC_KEY,
      value.CASE_PACKAGE_SIGNING_KEY_ID
    ]
    if (casePackageValues.some(Boolean) && !casePackageValues.every(Boolean)) {
      context.addIssue({
        code: 'custom',
        path: ['CASE_PACKAGE_STORAGE_DIR'],
        message: 'All case package storage and signing variables must be configured together.'
      })
    }
    const previousKeyValues = [
      value.CASE_PACKAGE_PREVIOUS_SIGNING_PUBLIC_KEY,
      value.CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID
    ]
    if (previousKeyValues.some(Boolean) && !previousKeyValues.every(Boolean)) {
      context.addIssue({
        code: 'custom',
        path: ['CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID'],
        message:
          'The previous case package signing key ID and public key must be configured together.'
      })
    }
    if (
      previousKeyValues.every(Boolean) &&
      value.CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID === value.CASE_PACKAGE_SIGNING_KEY_ID
    ) {
      context.addIssue({
        code: 'custom',
        path: ['CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID'],
        message: 'The previous case package signing key must use a different key ID.'
      })
    }
    const wechatLoginValues = [
      value.WECHAT_LOGIN_APP_ID,
      value.WECHAT_LOGIN_APP_SECRET,
      value.WECHAT_LOGIN_REDIRECT_URI
    ]
    if (wechatLoginValues.some(Boolean) && !wechatLoginValues.every(Boolean)) {
      context.addIssue({
        code: 'custom',
        path: ['WECHAT_LOGIN_APP_ID'],
        message: 'All WeChat website login variables must be configured together.'
      })
    }
    if (
      value.NODE_ENV === 'production' &&
      value.WECHAT_LOGIN_REDIRECT_URI &&
      !value.WECHAT_LOGIN_REDIRECT_URI.startsWith('https://')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['WECHAT_LOGIN_REDIRECT_URI'],
        message: 'WECHAT_LOGIN_REDIRECT_URI must use HTTPS in production.'
      })
    }
  })

export type SmsConfig =
  | {
      kind: 'http'
      providerName: string
      url: string
      token: string
    }
  | {
      kind: 'aliyun'
      providerName: string
      accessKeyId: string
      accessKeySecret: string
      signName: string
      templateCode: string
      regionId: string
      endpoint: string
      securityToken?: string
    }

export interface WechatConfig {
  mchId: string
  appId: string
  merchantSerialNo: string
  merchantPrivateKeyPem: string
  platformCertificatePem: string
  platformSerialNo?: string
  apiV3Key: string
  notifyUrl: string
  apiBaseUrl: string
}

export interface WechatLoginConfig {
  appId: string
  appSecret: string
  redirectUri: string
  apiBaseUrl: string
  authorizeUrl: string
  challengeTtlSeconds: number
}

export interface ModelGatewayProviderCostRates {
  inputMicrosPerMillion: bigint
  cachedInputMicrosPerMillion: bigint
  outputMicrosPerMillion: bigint
}

export interface ModelGatewayUpstream {
  name: string
  baseUrl: string
  apiKey: string
  models: Record<string, string>
  responseTimeoutMs: number
  maxConcurrentRequests: number
  requestsPerMinute: number
  tokensPerMinute: number
  rateLimitOutputTokens?: number
  queueTimeoutMs: number
  providerCostRates: ModelGatewayProviderCostRates | null
}

export interface ModelGatewayConfig {
  upstreams: ModelGatewayUpstream[]
  /** @deprecated Use upstreams[0]. Kept for configuration-status compatibility. */
  upstreamBaseUrl: string
  /** @deprecated Use upstreams[0]. Never serialize this value. */
  upstreamApiKey: string
  /** @deprecated Use upstreams[0]. */
  upstreamName: string
  idleTimeoutMs: number
  maxDurationMs: number
  defaultMaxOutputTokens: number
  maxOutputTokens: number
  maxConcurrentRequests: number
  maxConcurrentRequestsPerUser: number
  maxQueuedRequests: number
  maxQueuedRequestsPerUser: number
  queueTimeoutMs: number
  upstreamResponseTimeoutMs: number
  circuitFailureThreshold: number
  circuitCooldownMs: number
  maxResponseBytes: number
  streamDrainTimeoutMs: number
  ipRateLimitMax: number
}

export interface OpsAlertingConfig {
  routes: [OpsAlertRoute, OpsAlertRoute]
  intervalMs: number
  failureThreshold: number
  repeatMs: number
  timeoutMs: number
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production'
  host: string
  port: number
  databaseUrl: string
  databaseSsl: boolean
  dbPoolMax: number
  logLevel: string
  trustProxy: boolean
  cookieSecure: boolean
  cookieDomain?: string
  userSessionTtlSeconds: number
  adminSessionTtlSeconds: number
  adminMfaEncryptionKey: string
  adminMfaRequired: boolean
  otpPepper: string
  otpTtlSeconds: number
  otpResendSeconds: number
  otpMaxAttempts: number
  otpMaxRequestsPerPhonePerHour: number
  otpMaxRequestsPerIpPerHour: number
  orderReconcileIntervalMs: number
  orderReconcileMinAgeSeconds: number
  orderReconcileMaxAgeHours: number
  orderReconcileBatchSize: number
  accountDeletionSweepIntervalMs: number
  alerting: OpsAlertingConfig | null
  desktopHealth: DesktopHealthConfig
  sms: SmsConfig | null
  wechat: WechatConfig | null
  wechatLogin: WechatLoginConfig | null
  internalApiToken: string | null
  modelGatewayMaxActiveReservationsPerUser: number
  modelGatewayLowBalanceConcurrencyEnabled: boolean
  modelGatewayLowBalanceThresholdPoints: number
  modelGatewayLowBalanceMaxActiveReservations: number
  modelGatewayReservationTtlSeconds: number
  modelGatewayOrphanedSettlementGraceSeconds: number
  modelGatewaySweepIntervalMs: number
  modelGateway: ModelGatewayConfig | null
  modelGatewayRateLimitMax: number
  modelGatewayBodyLimitBytes: number
  rateLimitMax: number
  rateLimitWindow: string
  bodyLimitBytes: number
  casePackageStorageDir: string | null
  casePackagePublicBaseUrl: string | null
  casePackageSigningPublicKey: string | null
  casePackageSigningKeyId: string | null
  casePackagePreviousSigningPublicKey: string | null
  casePackagePreviousSigningKeyId: string | null
  skillMarketplaceSigning: { privateKeyPem: string; keyId: string } | null
  connectorCatalogSigning: { privateKeyPem: string; keyId: string } | null
}

const developmentOtpPepper = 'development-only-otp-pepper-change-before-deploying-32'
const developmentAdminMfaKey = 'development-only-admin-mfa-key-change-before-deploying'

type ParsedModelGatewayUpstream = z.infer<typeof modelGatewayUpstreamSchema>

function parseMicros(value: string | number, field: string): bigint {
  const text = typeof value === 'number' ? String(value) : value.trim()
  if (!/^(0|[1-9][0-9]*)$/u.test(text)) {
    throw new Error(`${field} must be a non-negative whole number of micros.`)
  }
  return BigInt(text)
}

function normalizeModelGatewayUpstream(
  input: ParsedModelGatewayUpstream,
  defaultResponseTimeoutMs: number,
  defaultMaxConcurrentRequests: number
): ModelGatewayUpstream {
  return {
    name: input.name,
    baseUrl: input.baseUrl.replace(/\/+$/u, ''),
    apiKey: input.apiKey,
    models: { ...(input.models ?? {}) },
    responseTimeoutMs: input.responseTimeoutMs ?? defaultResponseTimeoutMs,
    maxConcurrentRequests: input.maxConcurrentRequests ?? defaultMaxConcurrentRequests,
    requestsPerMinute: input.requestsPerMinute ?? 0,
    tokensPerMinute: input.tokensPerMinute ?? 0,
    rateLimitOutputTokens: input.rateLimitOutputTokens ?? 4_096,
    queueTimeoutMs: input.queueTimeoutMs ?? 15_000,
    providerCostRates: input.providerCostRates
      ? {
          inputMicrosPerMillion: parseMicros(
            input.providerCostRates.inputMicrosPerMillion,
            'providerCostRates.inputMicrosPerMillion'
          ),
          cachedInputMicrosPerMillion: parseMicros(
            input.providerCostRates.cachedInputMicrosPerMillion,
            'providerCostRates.cachedInputMicrosPerMillion'
          ),
          outputMicrosPerMillion: parseMicros(
            input.providerCostRates.outputMicrosPerMillion,
            'providerCostRates.outputMicrosPerMillion'
          )
        }
      : null
  }
}

function parseModelGatewayUpstreams(
  raw: string,
  defaultResponseTimeoutMs: number,
  defaultMaxConcurrentRequests: number
): ModelGatewayUpstream[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('MODEL_GATEWAY_UPSTREAMS must be a JSON array.')
  }
  const result = modelGatewayUpstreamsSchema.safeParse(parsed)
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'upstream'}: ${issue.message}`)
      .join('; ')
    throw new Error(`MODEL_GATEWAY_UPSTREAMS is invalid: ${issues}`)
  }
  return result.data.map((upstream) =>
    normalizeModelGatewayUpstream(upstream, defaultResponseTimeoutMs, defaultMaxConcurrentRequests)
  )
}

function effectiveModelGatewayConcurrency(
  configuredMaxConcurrentRequests: number,
  upstreams: ModelGatewayUpstream[]
): number {
  return Math.min(
    configuredMaxConcurrentRequests,
    ...upstreams.map((upstream) => upstream.maxConcurrentRequests)
  )
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = rawSchema.safeParse(env)
  if (!parsed.success) {
    const fields = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ')
    throw new Error(`Invalid environment configuration: ${fields}`)
  }
  const value = parsed.data

  const wechat =
    value.WECHAT_MCH_ID &&
    value.WECHAT_APP_ID &&
    value.WECHAT_MCH_SERIAL_NO &&
    value.WECHAT_MCH_PRIVATE_KEY_PATH &&
    value.WECHAT_PLATFORM_CERT_PATH &&
    value.WECHAT_API_V3_KEY &&
    value.WECHAT_NOTIFY_URL
      ? {
          mchId: value.WECHAT_MCH_ID,
          appId: value.WECHAT_APP_ID,
          merchantSerialNo: value.WECHAT_MCH_SERIAL_NO,
          merchantPrivateKeyPem: readFileSync(value.WECHAT_MCH_PRIVATE_KEY_PATH, 'utf8'),
          platformCertificatePem: readFileSync(value.WECHAT_PLATFORM_CERT_PATH, 'utf8'),
          platformSerialNo: value.WECHAT_PLATFORM_SERIAL_NO,
          apiV3Key: value.WECHAT_API_V3_KEY,
          notifyUrl: value.WECHAT_NOTIFY_URL,
          apiBaseUrl: value.WECHAT_API_BASE_URL
        }
      : null

  const wechatLogin =
    value.WECHAT_LOGIN_APP_ID && value.WECHAT_LOGIN_APP_SECRET && value.WECHAT_LOGIN_REDIRECT_URI
      ? {
          appId: value.WECHAT_LOGIN_APP_ID,
          appSecret: value.WECHAT_LOGIN_APP_SECRET,
          redirectUri: value.WECHAT_LOGIN_REDIRECT_URI,
          apiBaseUrl: value.WECHAT_LOGIN_API_BASE_URL.replace(/\/+$/u, ''),
          authorizeUrl: value.WECHAT_LOGIN_AUTHORIZE_URL,
          challengeTtlSeconds: value.WECHAT_LOGIN_CHALLENGE_TTL_SECONDS
        }
      : null

  const sms: SmsConfig | null =
    value.SMS_PROVIDER === 'aliyun' &&
    value.ALIYUN_SMS_ACCESS_KEY_ID &&
    value.ALIYUN_SMS_ACCESS_KEY_SECRET &&
    value.ALIYUN_SMS_SIGN_NAME &&
    value.ALIYUN_SMS_TEMPLATE_CODE
      ? {
          kind: 'aliyun',
          providerName: 'aliyun',
          accessKeyId: value.ALIYUN_SMS_ACCESS_KEY_ID,
          accessKeySecret: value.ALIYUN_SMS_ACCESS_KEY_SECRET,
          signName: value.ALIYUN_SMS_SIGN_NAME,
          templateCode: value.ALIYUN_SMS_TEMPLATE_CODE,
          regionId: value.ALIYUN_SMS_REGION_ID,
          endpoint: value.ALIYUN_SMS_ENDPOINT,
          ...(value.ALIYUN_SMS_SECURITY_TOKEN
            ? { securityToken: value.ALIYUN_SMS_SECURITY_TOKEN }
            : {})
        }
      : value.SMS_PROVIDER === 'http' && value.SMS_PROVIDER_URL && value.SMS_PROVIDER_TOKEN
        ? {
            kind: 'http',
            providerName: value.SMS_PROVIDER_NAME,
            url: value.SMS_PROVIDER_URL,
            token: value.SMS_PROVIDER_TOKEN
          }
        : null

  let modelGateway: ModelGatewayConfig | null = null
  if (value.MODEL_GATEWAY_UPSTREAMS) {
    let upstreams: ModelGatewayUpstream[]
    try {
      upstreams = parseModelGatewayUpstreams(
        value.MODEL_GATEWAY_UPSTREAMS,
        value.MODEL_GATEWAY_UPSTREAM_RESPONSE_TIMEOUT_MS,
        value.MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS
      )
    } catch (error) {
      throw new Error(
        `Invalid environment configuration: ${
          error instanceof Error ? error.message : 'MODEL_GATEWAY_UPSTREAMS is invalid.'
        }`
      )
    }
    const primary = upstreams[0]!
    modelGateway = {
      upstreams,
      upstreamBaseUrl: primary.baseUrl,
      upstreamApiKey: primary.apiKey,
      upstreamName: primary.name,
      idleTimeoutMs:
        value.MODEL_GATEWAY_IDLE_TIMEOUT_MS ?? value.MODEL_GATEWAY_TIMEOUT_MS ?? 180_000,
      maxDurationMs: value.MODEL_GATEWAY_MAX_DURATION_MS,
      defaultMaxOutputTokens: value.MODEL_GATEWAY_DEFAULT_MAX_OUTPUT_TOKENS,
      maxOutputTokens: value.MODEL_GATEWAY_MAX_OUTPUT_TOKENS,
      maxConcurrentRequests: effectiveModelGatewayConcurrency(
        value.MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS,
        upstreams
      ),
      maxConcurrentRequestsPerUser: value.MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS_PER_USER,
      maxQueuedRequests: value.MODEL_GATEWAY_MAX_QUEUED_REQUESTS,
      maxQueuedRequestsPerUser: Math.min(
        value.MODEL_GATEWAY_MAX_QUEUED_REQUESTS,
        value.MODEL_GATEWAY_MAX_QUEUED_REQUESTS_PER_USER
      ),
      queueTimeoutMs: value.MODEL_GATEWAY_QUEUE_TIMEOUT_MS,
      upstreamResponseTimeoutMs: value.MODEL_GATEWAY_UPSTREAM_RESPONSE_TIMEOUT_MS,
      circuitFailureThreshold: value.MODEL_GATEWAY_CIRCUIT_FAILURE_THRESHOLD,
      circuitCooldownMs: value.MODEL_GATEWAY_CIRCUIT_COOLDOWN_MS,
      maxResponseBytes: value.MODEL_GATEWAY_MAX_RESPONSE_BYTES,
      streamDrainTimeoutMs: value.MODEL_GATEWAY_STREAM_DRAIN_TIMEOUT_MS,
      ipRateLimitMax: value.MODEL_GATEWAY_IP_RATE_LIMIT_MAX
    }
  } else if (value.MODEL_GATEWAY_UPSTREAM_BASE_URL && value.MODEL_GATEWAY_UPSTREAM_API_KEY) {
    const upstream: ModelGatewayUpstream = normalizeModelGatewayUpstream(
      {
        name: value.MODEL_GATEWAY_UPSTREAM_NAME,
        baseUrl: value.MODEL_GATEWAY_UPSTREAM_BASE_URL,
        apiKey: value.MODEL_GATEWAY_UPSTREAM_API_KEY,
        models: {}
      },
      value.MODEL_GATEWAY_UPSTREAM_RESPONSE_TIMEOUT_MS,
      value.MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS
    )
    modelGateway = {
      upstreams: [upstream],
      upstreamBaseUrl: upstream.baseUrl,
      upstreamApiKey: upstream.apiKey,
      upstreamName: upstream.name,
      idleTimeoutMs:
        value.MODEL_GATEWAY_IDLE_TIMEOUT_MS ?? value.MODEL_GATEWAY_TIMEOUT_MS ?? 180_000,
      maxDurationMs: value.MODEL_GATEWAY_MAX_DURATION_MS,
      defaultMaxOutputTokens: value.MODEL_GATEWAY_DEFAULT_MAX_OUTPUT_TOKENS,
      maxOutputTokens: value.MODEL_GATEWAY_MAX_OUTPUT_TOKENS,
      maxConcurrentRequests: effectiveModelGatewayConcurrency(
        value.MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS,
        [upstream]
      ),
      maxConcurrentRequestsPerUser: value.MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS_PER_USER,
      maxQueuedRequests: value.MODEL_GATEWAY_MAX_QUEUED_REQUESTS,
      maxQueuedRequestsPerUser: Math.min(
        value.MODEL_GATEWAY_MAX_QUEUED_REQUESTS,
        value.MODEL_GATEWAY_MAX_QUEUED_REQUESTS_PER_USER
      ),
      queueTimeoutMs: value.MODEL_GATEWAY_QUEUE_TIMEOUT_MS,
      upstreamResponseTimeoutMs: value.MODEL_GATEWAY_UPSTREAM_RESPONSE_TIMEOUT_MS,
      circuitFailureThreshold: value.MODEL_GATEWAY_CIRCUIT_FAILURE_THRESHOLD,
      circuitCooldownMs: value.MODEL_GATEWAY_CIRCUIT_COOLDOWN_MS,
      maxResponseBytes: value.MODEL_GATEWAY_MAX_RESPONSE_BYTES,
      streamDrainTimeoutMs: value.MODEL_GATEWAY_STREAM_DRAIN_TIMEOUT_MS,
      ipRateLimitMax: value.MODEL_GATEWAY_IP_RATE_LIMIT_MAX
    }
  }

  const alerting: OpsAlertingConfig | null =
    value.OPS_ALERT_PRIMARY_WEBHOOK_URL && value.OPS_ALERT_SECONDARY_WEBHOOK_URL
      ? {
          routes: parseIndependentAlertRoutes(
            value.OPS_ALERT_PRIMARY_WEBHOOK_URL,
            value.OPS_ALERT_SECONDARY_WEBHOOK_URL
          ),
          intervalMs: value.OPS_ALERT_INTERVAL_MS,
          failureThreshold: value.OPS_ALERT_FAILURE_THRESHOLD,
          repeatMs: value.OPS_ALERT_REPEAT_MS,
          timeoutMs: value.OPS_ALERT_TIMEOUT_MS
        }
      : null

  const desktopHealth: DesktopHealthConfig = {
    windowMs: value.DESKTOP_HEALTH_WINDOW_MS,
    updateSettleMs: value.DESKTOP_HEALTH_UPDATE_SETTLE_MS,
    alertIntervalMs: value.DESKTOP_HEALTH_ALERT_INTERVAL_MS,
    minUpdateAttempts: value.DESKTOP_HEALTH_MIN_UPDATE_ATTEMPTS,
    minStartupAttempts: value.DESKTOP_HEALTH_MIN_STARTUP_ATTEMPTS,
    updateSuccessThresholdPercent: value.DESKTOP_HEALTH_UPDATE_SUCCESS_THRESHOLD_PERCENT,
    startupFailureThresholdPercent: value.DESKTOP_HEALTH_STARTUP_FAILURE_THRESHOLD_PERCENT
  }

  return {
    nodeEnv: value.NODE_ENV,
    host: value.HOST,
    port: value.PORT,
    databaseUrl: value.DATABASE_URL,
    databaseSsl: value.DATABASE_SSL,
    dbPoolMax: value.DB_POOL_MAX,
    logLevel: value.LOG_LEVEL,
    trustProxy: value.TRUST_PROXY,
    cookieSecure: value.COOKIE_SECURE ?? value.NODE_ENV === 'production',
    cookieDomain: value.COOKIE_DOMAIN,
    userSessionTtlSeconds: value.USER_SESSION_TTL_SECONDS,
    adminSessionTtlSeconds: value.ADMIN_SESSION_TTL_SECONDS,
    adminMfaEncryptionKey: value.ADMIN_MFA_ENCRYPTION_KEY ?? developmentAdminMfaKey,
    adminMfaRequired: value.ADMIN_MFA_REQUIRED,
    otpPepper: value.OTP_PEPPER ?? developmentOtpPepper,
    otpTtlSeconds: value.OTP_TTL_SECONDS,
    otpResendSeconds: value.OTP_RESEND_SECONDS,
    otpMaxAttempts: value.OTP_MAX_ATTEMPTS,
    otpMaxRequestsPerPhonePerHour: value.OTP_MAX_REQUESTS_PER_PHONE_PER_HOUR,
    otpMaxRequestsPerIpPerHour: value.OTP_MAX_REQUESTS_PER_IP_PER_HOUR,
    orderReconcileIntervalMs: value.ORDER_RECONCILE_INTERVAL_MS,
    orderReconcileMinAgeSeconds: value.ORDER_RECONCILE_MIN_AGE_SECONDS,
    orderReconcileMaxAgeHours: value.ORDER_RECONCILE_MAX_AGE_HOURS,
    accountDeletionSweepIntervalMs: value.ACCOUNT_DELETION_SWEEP_INTERVAL_MS,
    orderReconcileBatchSize: value.ORDER_RECONCILE_BATCH_SIZE,
    alerting,
    desktopHealth,
    sms,
    wechat,
    wechatLogin,
    internalApiToken: value.INTERNAL_API_TOKEN ?? null,
    modelGatewayMaxActiveReservationsPerUser: value.MODEL_GATEWAY_MAX_ACTIVE_RESERVATIONS_PER_USER,
    modelGatewayLowBalanceConcurrencyEnabled: value.MODEL_GATEWAY_LOW_BALANCE_CONCURRENCY_ENABLED,
    modelGatewayLowBalanceThresholdPoints: value.MODEL_GATEWAY_LOW_BALANCE_THRESHOLD_POINTS,
    modelGatewayLowBalanceMaxActiveReservations:
      value.MODEL_GATEWAY_LOW_BALANCE_MAX_ACTIVE_RESERVATIONS,
    modelGatewayReservationTtlSeconds: value.MODEL_GATEWAY_RESERVATION_TTL_SECONDS,
    modelGatewayOrphanedSettlementGraceSeconds:
      value.MODEL_GATEWAY_ORPHANED_SETTLEMENT_GRACE_SECONDS,
    modelGatewaySweepIntervalMs: value.MODEL_GATEWAY_RESERVATION_SWEEP_INTERVAL_MS,
    modelGateway,
    modelGatewayRateLimitMax: value.MODEL_GATEWAY_RATE_LIMIT_MAX,
    modelGatewayBodyLimitBytes: value.MODEL_GATEWAY_BODY_LIMIT_BYTES,
    rateLimitMax: value.RATE_LIMIT_MAX,
    rateLimitWindow: value.RATE_LIMIT_WINDOW,
    bodyLimitBytes: value.BODY_LIMIT_BYTES,
    casePackageStorageDir: value.CASE_PACKAGE_STORAGE_DIR ?? null,
    casePackagePublicBaseUrl: value.CASE_PACKAGE_PUBLIC_BASE_URL ?? null,
    casePackageSigningPublicKey: value.CASE_PACKAGE_SIGNING_PUBLIC_KEY ?? null,
    casePackageSigningKeyId: value.CASE_PACKAGE_SIGNING_KEY_ID ?? null,
    casePackagePreviousSigningPublicKey: value.CASE_PACKAGE_PREVIOUS_SIGNING_PUBLIC_KEY ?? null,
    casePackagePreviousSigningKeyId: value.CASE_PACKAGE_PREVIOUS_SIGNING_KEY_ID ?? null,
    skillMarketplaceSigning:
      (value.SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY ||
        value.SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY_FILE) &&
      value.SKILL_MARKETPLACE_SIGNING_KEY_ID
        ? {
            privateKeyPem:
              value.SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY ??
              readFileSync(value.SKILL_MARKETPLACE_SIGNING_PRIVATE_KEY_FILE!, 'utf8'),
            keyId: value.SKILL_MARKETPLACE_SIGNING_KEY_ID
          }
        : null,
    connectorCatalogSigning:
      (value.CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY ||
        value.CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY_FILE) &&
      value.CONNECTOR_CATALOG_SIGNING_KEY_ID
        ? {
            privateKeyPem:
              value.CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY ??
              readFileSync(value.CONNECTOR_CATALOG_SIGNING_PRIVATE_KEY_FILE!, 'utf8'),
            keyId: value.CONNECTOR_CATALOG_SIGNING_KEY_ID
          }
        : null
  }
}
