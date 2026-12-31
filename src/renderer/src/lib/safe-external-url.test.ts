import { describe, expect, it } from 'vitest'

import { safeExternalHttpUrl, safeExternalHttpsUrl } from './safe-external-url'

describe('safeExternalHttpUrl', () => {
  it('normalizes HTTP(S) links', () => {
    expect(safeExternalHttpUrl(' https://soma.restin.top/docs.html ')).toBe(
      'https://soma.restin.top/docs.html'
    )
    expect(safeExternalHttpUrl('http://127.0.0.1:8080/help')).toBe('http://127.0.0.1:8080/help')
  })

  it.each([
    undefined,
    null,
    '',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///C:/Windows/System32/drivers/etc/hosts',
    'mailto:support@soma.local',
    'https://user:secret@example.com/'
  ])('rejects unsafe links: %s', (value) => {
    expect(safeExternalHttpUrl(value)).toBeUndefined()
  })
})

describe('safeExternalHttpsUrl', () => {
  it('accepts normalized HTTPS links and rejects HTTP images blocked by the renderer CSP', () => {
    expect(safeExternalHttpsUrl(' https://cdn.soma.test/wechat-group.png ')).toBe(
      'https://cdn.soma.test/wechat-group.png'
    )
    expect(safeExternalHttpsUrl('http://cdn.soma.test/wechat-group.png')).toBeUndefined()
    expect(safeExternalHttpsUrl('javascript:alert(1)')).toBeUndefined()
  })
})
