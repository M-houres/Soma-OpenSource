import { describe, expect, it } from 'vitest'
import {
  httpUrlStringSchema,
  isHttpUrl,
  isHttpsUrl,
  safeHttpsUrlOrNull
} from '../../src/lib/safe-url.js'

describe('safe HTTP URLs', () => {
  it.each([
    'https://soma.restin.top/docs.html',
    'https://cdn.soma.test/help',
    'http://100.128.0.1/help'
  ])('accepts %s', (value) => {
    expect(isHttpUrl(value)).toBe(true)
    expect(httpUrlStringSchema.safeParse(value).success).toBe(true)
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///C:/Windows/System32/drivers/etc/hosts',
    'mailto:support@soma.local',
    'https://user:secret@example.com/',
    'http://127.0.0.1:8080/help',
    'http://localhost:8080/',
    'http://10.0.0.5/internal',
    'http://100.64.0.1/',
    'http://100.127.255.255/',
    'http://192.0.0.1/',
    'http://192.0.2.1/',
    'http://192.168.1.10/',
    'http://169.254.169.254/latest/meta-data',
    'http://198.18.0.1/',
    'http://198.19.255.255/',
    'http://198.51.100.1/',
    'http://203.0.113.1/',
    'http://224.0.0.1/',
    'http://240.0.0.1/',
    'http://0.1.2.3/',
    'http://[::1]/',
    'http://[fd00::1]/',
    'https://printer.local/',
    ''
  ])('rejects %s', (value) => {
    expect(isHttpUrl(value)).toBe(false)
    expect(httpUrlStringSchema.safeParse(value).success).toBe(false)
  })
})

describe('safe HTTPS URLs', () => {
  it('keeps credential-free HTTPS URLs and drops everything else', () => {
    expect(isHttpsUrl('https://cdn.soma.test/wechat-group.png')).toBe(true)
    expect(safeHttpsUrlOrNull('https://cdn.soma.test/wechat-group.png')).toBe(
      'https://cdn.soma.test/wechat-group.png'
    )
    expect(isHttpsUrl('http://cdn.soma.test/wechat-group.png')).toBe(false)
    expect(safeHttpsUrlOrNull('http://cdn.soma.test/wechat-group.png')).toBeNull()
    expect(safeHttpsUrlOrNull('https://user:secret@cdn.soma.test/qr.png')).toBeNull()
    expect(safeHttpsUrlOrNull(null)).toBeNull()
  })
})
