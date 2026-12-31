import { describe, expect, it } from 'vitest'
import { parseSystemSettingValue } from '../../src/db/settings.js'

const legacyCustomerService = {
  email: 'support@soma.test',
  wechat: 'soma-support',
  qq: null,
  phone: null,
  workingHours: '工作日 09:00-18:00',
  responseWindowHours: 24,
  helpUrl: null
}

describe('customer service settings', () => {
  it('keeps rows created before the WeChat group fields existed parseable', () => {
    expect(parseSystemSettingValue('customer_service', legacyCustomerService)).toMatchObject(
      legacyCustomerService
    )
  })

  it('accepts the operator-configured WeChat group QR code', () => {
    const parsed = parseSystemSettingValue('customer_service', {
      ...legacyCustomerService,
      wechatGroupQrUrl: 'https://cdn.soma.test/wechat-group.png',
      wechatGroupName: 'Soma 用户交流群',
      wechatGroupNote: '扫码加入微信群。'
    })

    expect(parsed).toMatchObject({
      wechatGroupQrUrl: 'https://cdn.soma.test/wechat-group.png',
      wechatGroupName: 'Soma 用户交流群',
      wechatGroupNote: '扫码加入微信群。'
    })
  })

  it('rejects a QR code URL that is not plain HTTP(S)', () => {
    expect(() =>
      parseSystemSettingValue('customer_service', {
        ...legacyCustomerService,
        wechatGroupQrUrl: 'javascript:alert(1)'
      })
    ).toThrow('System setting customer_service is invalid.')
  })

  it('rejects HTTP QR images because the client CSP only loads HTTPS images', () => {
    expect(() =>
      parseSystemSettingValue('customer_service', {
        ...legacyCustomerService,
        wechatGroupQrUrl: 'http://cdn.soma.test/wechat-group.png'
      })
    ).toThrow('System setting customer_service is invalid.')
  })
})
