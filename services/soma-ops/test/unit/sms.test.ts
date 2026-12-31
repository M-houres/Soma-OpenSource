import { createHmac } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

import type { SmsConfig } from '../../src/config.js'
import { AppError } from '../../src/lib/errors.js'
import { AliyunSmsSender, SmsDeliveryError } from '../../src/providers/sms.js'

const config: Extract<SmsConfig, { kind: 'aliyun' }> = {
  kind: 'aliyun',
  providerName: 'aliyun',
  accessKeyId: 'test-access-key-id',
  accessKeySecret: 'test-access-key-secret',
  signName: 'Soma',
  templateCode: 'SMS_123456789',
  regionId: 'cn-hangzhou',
  endpoint: 'https://dysmsapi.aliyuncs.com'
}

const encode = (value: string): string =>
  encodeURIComponent(value).replace(/[!'()*]/gu, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  )

const expectedSignature = (parameters: Readonly<Record<string, string>>): string => {
  const canonical = Object.keys(parameters)
    .sort()
    .map((key) => `${encode(key)}=${encode(parameters[key] ?? '')}`)
    .join('&')
  const stringToSign = `POST&${encode('/')}&${encode(canonical)}`
  return createHmac('sha1', `${config.accessKeySecret}&`).update(stringToSign).digest('base64')
}

describe('AliyunSmsSender', () => {
  it('sends a correctly signed SendSms request and returns the BizId', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ Code: 'OK', BizId: 'biz-123', RequestId: 'request-123' })
    )
    const sender = new AliyunSmsSender(config, fetchImpl)

    await expect(
      sender.sendVerificationCode({ phone: '13800138000', code: '246810', ttlSeconds: 300 })
    ).resolves.toEqual({ providerMessageId: 'biz-123' })

    const call = fetchImpl.mock.calls[0]
    expect(call?.[0]).toBe(config.endpoint)
    const body = new URLSearchParams(String(call?.[1]?.body))
    const parameters = Object.fromEntries(body.entries())
    expect(parameters).toMatchObject({
      AccessKeyId: config.accessKeyId,
      Action: 'SendSms',
      PhoneNumbers: '13800138000',
      SignName: 'Soma',
      TemplateCode: 'SMS_123456789',
      TemplateParam: '{"code":"246810"}',
      Version: '2017-05-25'
    })
    const { Signature, ...unsignedParameters } = parameters
    expect(Signature).toBe(expectedSignature(unsignedParameters))
  })

  it('turns a provider rejection or invalid response into a safe delivery error', async () => {
    const rejected = new AliyunSmsSender(
      config,
      vi.fn<typeof fetch>(async () => Response.json({ Code: 'isv.BUSINESS_LIMIT_CONTROL' }))
    )
    await expect(
      rejected.sendVerificationCode({ phone: '13800138000', code: '111111', ttlSeconds: 300 })
    ).rejects.toMatchObject({
      statusCode: 502,
      code: 'sms_send_failed',
      failureCode: 'isv.BUSINESS_LIMIT_CONTROL'
    })

    const invalid = new AliyunSmsSender(
      config,
      vi.fn<typeof fetch>(async () => new Response('not json', { status: 200 }))
    )
    await expect(
      invalid.sendVerificationCode({ phone: '13800138000', code: '111111', ttlSeconds: 300 })
    ).rejects.toMatchObject({ failureCode: 'invalid_response' })
    expect(new SmsDeliveryError('safe', 'network_unavailable')).toBeInstanceOf(AppError)
  })
})
