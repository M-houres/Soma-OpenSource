import { describe, expect, it } from 'vitest'
import {
  buildSecurityTxt,
  normalizeSecurityContact,
  securityTxtPublication,
  validateSecurityTxt
} from './security-txt.mjs'

const now = new Date('2026-10-28T00:00:00.000Z')
const expires = '2027-04-28T00:00:00.000Z'

describe('security.txt generation', () => {
  it('writes the RFC 9116 fields in a stable order', () => {
    const text = buildSecurityTxt(
      {
        contacts: ['mailto:security@soma.restin.top', 'https://soma.restin.top/security-report'],
        expires,
        policy: 'https://soma.restin.top/security-policy.html',
        preferredLanguages: 'zh-CN, en'
      },
      now
    )
    expect(text).toContain('Contact: mailto:security@soma.restin.top')
    expect(text).toContain('Contact: https://soma.restin.top/security-report')
    expect(text).toContain('Expires: ' + expires)
    expect(text).toContain('Canonical: https://soma.restin.top/.well-known/security.txt')
    expect(text).toContain('Policy: https://soma.restin.top/security-policy.html')
    expect(text).toContain('Preferred-Languages: zh-CN, en')
    expect(text.endsWith('\n')).toBe(true)
  })

  it('accepts a single mailto contact without an array', () => {
    const text = buildSecurityTxt({ contacts: 'mailto:security@soma.restin.top', expires }, now)
    expect(text).toContain('Contact: mailto:security@soma.restin.top')
  })

  it('rejects placeholder contacts instead of publishing a template', () => {
    for (const contact of [
      'mailto:security@example.com',
      'mailto:your-email@soma.restin.top',
      'https://localhost/security',
      'https://127.0.0.1/security'
    ]) {
      expect(() => normalizeSecurityContact(contact)).toThrow(/placeholder/)
    }
  })

  it('rejects contacts that are neither mailto nor https', () => {
    expect(() => normalizeSecurityContact('security@soma.restin.top')).toThrow(/mailto/)
    expect(() => normalizeSecurityContact('http://soma.restin.top/security')).toThrow(/mailto/)
  })

  it('requires a future expiry within one year', () => {
    const contact = 'mailto:security@soma.restin.top'
    expect(() => buildSecurityTxt({ contacts: contact, expires: '' }, now)).toThrow(/Expires/)
    expect(() =>
      buildSecurityTxt({ contacts: contact, expires: '2026-10-27T00:00:00.000Z' }, now)
    ).toThrow(/past/)
    expect(() =>
      buildSecurityTxt({ contacts: contact, expires: '2028-01-01T00:00:00.000Z' }, now)
    ).toThrow(/one year/)
  })

  it('rejects a non-https canonical URL', () => {
    expect(() =>
      buildSecurityTxt(
        {
          contacts: 'mailto:security@soma.restin.top',
          expires,
          canonical: 'http://soma.restin.top/.well-known/security.txt'
        },
        now
      )
    ).toThrow(/https/)
  })
})

describe('security.txt publication gate', () => {
  it('stays unpublished when no real contact is configured', () => {
    const result = securityTxtPublication({}, now)
    expect(result.publish).toBe(false)
    expect(result.reason).toMatch(/SOMA_SECURITY_CONTACT/)
  })

  it('publishes once a real contact and expiry are configured', () => {
    const result = securityTxtPublication(
      {
        SOMA_SECURITY_CONTACT: 'mailto:security@soma.restin.top',
        SOMA_SECURITY_EXPIRES: expires
      },
      now
    )
    expect(result.publish).toBe(true)
    expect(result.content).toContain('Contact: mailto:security@soma.restin.top')
  })

  it('fails closed when a contact is configured without a valid expiry', () => {
    expect(() =>
      securityTxtPublication({ SOMA_SECURITY_CONTACT: 'mailto:security@soma.restin.top' }, now)
    ).toThrow(/Expires/)
  })
})

describe('security.txt validation', () => {
  it('accepts a generated file', () => {
    const text = buildSecurityTxt({ contacts: 'mailto:security@soma.restin.top', expires }, now)
    expect(validateSecurityTxt(text, now)).toMatchObject({ ok: true, errors: [] })
  })

  it('reports missing fields and placeholder contacts', () => {
    const result = validateSecurityTxt(
      ['Contact: mailto:security@example.com', 'Canonical: http://soma.restin.top'].join('\n'),
      now
    )
    expect(result.ok).toBe(false)
    expect(result.errors.join(' ')).toMatch(/placeholder/)
    expect(result.errors.join(' ')).toMatch(/Expires is required/)
    expect(result.errors.join(' ')).toMatch(/https/)
  })
})
