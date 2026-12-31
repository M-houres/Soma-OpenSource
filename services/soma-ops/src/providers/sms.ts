import { createHmac, randomUUID } from 'node:crypto'
import { AppError } from '../lib/errors.js'
import type { SmsConfig } from '../config.js'

export interface SmsMessage {
  phone: string
  code: string
  ttlSeconds: number
}

export interface SmsSendResult {
  providerMessageId?: string
}

export interface SmsSender {
  readonly name: string
  isConfigured(): boolean
  sendVerificationCode(message: SmsMessage): Promise<SmsSendResult>
}

export class SmsDeliveryError extends AppError {
  constructor(
    message: string,
    readonly failureCode: string,
    readonly providerRequestId?: string
  ) {
    super(502, 'sms_send_failed', message)
  }
}

export class UnconfiguredSmsSender implements SmsSender {
  readonly name = 'unconfigured'

  isConfigured(): boolean {
    return false
  }

  async sendVerificationCode(message: SmsMessage): Promise<SmsSendResult> {
    void message
    throw new AppError(
      503,
      'sms_not_configured',
      'SMS delivery is not configured. Production codes are never exposed by the API.'
    )
  }
}

/**
 * Real HTTP gateway adapter. The gateway contract is intentionally small:
 * POST { to, templateId, templateParams: { code, ttlSeconds } } with a bearer token.
 * The deployment must point this at an approved SMS vendor proxy.
 */
export class HttpSmsSender implements SmsSender {
  readonly name: string

  constructor(private readonly config: Extract<SmsConfig, { kind: 'http' }>) {
    this.name = config.providerName
  }

  isConfigured(): boolean {
    return true
  }

  async sendVerificationCode(message: SmsMessage): Promise<SmsSendResult> {
    let response: Response
    try {
      response = await fetch(this.config.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.config.token}`,
          'content-type': 'application/json',
          accept: 'application/json'
        },
        body: JSON.stringify({
          to: message.phone,
          templateId: 'soma_login_code',
          templateParams: {
            code: message.code,
            ttlSeconds: message.ttlSeconds
          }
        }),
        signal: AbortSignal.timeout(10_000)
      })
    } catch {
      throw new SmsDeliveryError('The SMS gateway could not be reached.', 'network_unavailable')
    }

    if (!response.ok) {
      throw new SmsDeliveryError('The SMS gateway rejected the message.', 'gateway_rejected')
    }

    let providerMessageId: string | undefined
    try {
      const payload = (await response.json()) as { messageId?: unknown }
      if (typeof payload.messageId === 'string') providerMessageId = payload.messageId
    } catch {
      // A 2xx response with no JSON body is accepted; the gateway contract does not require one.
    }
    return providerMessageId ? { providerMessageId } : {}
  }
}

const ALIYUN_SMS_API_VERSION = '2017-05-25'

const aliyunPercentEncode = (value: string): string =>
  encodeURIComponent(value).replace(
    /[!'()*]/gu,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  )

const aliyunCanonicalQuery = (parameters: Readonly<Record<string, string>>): string =>
  Object.keys(parameters)
    .sort()
    .map((key) => `${aliyunPercentEncode(key)}=${aliyunPercentEncode(parameters[key] ?? '')}`)
    .join('&')

const aliyunSignature = (
  parameters: Readonly<Record<string, string>>,
  accessKeySecret: string
): string => {
  const stringToSign = `POST&${aliyunPercentEncode('/')}&${aliyunPercentEncode(
    aliyunCanonicalQuery(parameters)
  )}`
  return createHmac('sha1', `${accessKeySecret}&`).update(stringToSign).digest('base64')
}

/**
 * Native Aliyun Cloud SMS SendSms adapter. It uses the signed RPC API directly so production does
 * not need an extra gateway service or dependency. The approved sign name and template code are
 * deployment configuration; the template itself must contain a `${code}`-equivalent variable that
 * Aliyun renders from the TemplateParam JSON.
 */
export class AliyunSmsSender implements SmsSender {
  readonly name = 'aliyun'

  constructor(
    private readonly config: Extract<SmsConfig, { kind: 'aliyun' }>,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  isConfigured(): boolean {
    return true
  }

  async sendVerificationCode(message: SmsMessage): Promise<SmsSendResult> {
    const parameters: Record<string, string> = {
      AccessKeyId: this.config.accessKeyId,
      Action: 'SendSms',
      Format: 'JSON',
      PhoneNumbers: message.phone,
      RegionId: this.config.regionId,
      SignName: this.config.signName,
      SignatureMethod: 'HMAC-SHA1',
      SignatureNonce: randomUUID().replace(/-/gu, ''),
      SignatureVersion: '1.0',
      TemplateCode: this.config.templateCode,
      TemplateParam: JSON.stringify({ code: message.code }),
      Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/u, 'Z'),
      Version: ALIYUN_SMS_API_VERSION
    }
    if (this.config.securityToken) parameters.SecurityToken = this.config.securityToken
    parameters.Signature = aliyunSignature(parameters, this.config.accessKeySecret)

    let response: Response
    try {
      response = await this.fetchImpl(this.config.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded; charset=utf-8',
          accept: 'application/json'
        },
        body: aliyunCanonicalQuery(parameters),
        signal: AbortSignal.timeout(10_000)
      })
    } catch {
      throw new SmsDeliveryError('The SMS provider could not be reached.', 'network_unavailable')
    }

    let payload: { Code?: unknown; BizId?: unknown; RequestId?: unknown } = {}
    try {
      payload = (await response.json()) as typeof payload
    } catch {
      throw new SmsDeliveryError(
        'The SMS provider returned an invalid response.',
        'invalid_response'
      )
    }
    if (!response.ok || payload.Code !== 'OK') {
      throw new SmsDeliveryError(
        'The SMS provider rejected the message.',
        typeof payload.Code === 'string' && payload.Code.length > 0
          ? payload.Code.slice(0, 128)
          : 'provider_rejected',
        typeof payload.RequestId === 'string' && payload.RequestId.length > 0
          ? payload.RequestId.slice(0, 128)
          : undefined
      )
    }
    const providerMessageId =
      typeof payload.BizId === 'string' && payload.BizId.length > 0
        ? payload.BizId
        : typeof payload.RequestId === 'string' && payload.RequestId.length > 0
          ? payload.RequestId
          : undefined
    return providerMessageId ? { providerMessageId } : {}
  }
}
