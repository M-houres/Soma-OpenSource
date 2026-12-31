import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/lib/errors.js'
import {
  constantTimeEqualHex,
  formatRecoveryCode,
  generateOtp,
  generateRecoveryCode,
  hashOtp,
  hashPassword,
  hashRecoveryCode,
  hashToken,
  normalizeRecoveryCode,
  verifyPassword
} from '../../src/lib/hash.js'
import { normalizePhone } from '../../src/lib/phone.js'
import { UnconfiguredPaymentProvider } from '../../src/providers/payment.js'
import { UnconfiguredSmsSender } from '../../src/providers/sms.js'

describe('security primitives', () => {
  it('stores only deterministic hashes for opaque session tokens', () => {
    const hash = hashToken('opaque-test-token')
    expect(hash).toMatch(/^[a-f0-9]{64}$/)
    expect(hash).toBe(hashToken('opaque-test-token'))
    expect(hash).not.toContain('opaque-test-token')
  })

  it('generates six-digit OTPs and compares hashes in constant time', () => {
    const code = generateOtp()
    expect(code).toMatch(/^\d{6}$/)
    const hash = hashOtp('pepper', 'verification-id', '+8613800138000', code)
    expect(constantTimeEqualHex(hash, hash)).toBe(true)
    expect(
      constantTimeEqualHex(hash, hashOtp('pepper', 'verification-id', '+8613800138001', code))
    ).toBe(false)
  })

  it('generates high-entropy recovery codes that hash to a peppered digest', () => {
    const code = generateRecoveryCode()
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{16}$/u)
    expect(generateRecoveryCode()).not.toBe(code)

    const formatted = formatRecoveryCode(code.toLowerCase())
    expect(formatted).toBe(code.replace(/(.{4})(?=.)/gu, '$1-'))
    expect(normalizeRecoveryCode(formatted)).toBe(code)

    const hash = hashRecoveryCode('pepper', formatted)
    expect(hash).toMatch(/^[a-f0-9]{64}$/u)
    expect(hash).toBe(hashRecoveryCode('pepper', code))
    expect(hash).not.toBe(hashRecoveryCode('other-pepper', code))
    expect(hash).not.toContain(code)
  })

  it('hashes and verifies administrator passwords with scrypt', async () => {
    const encoded = await hashPassword('a-long-test-password-123')
    expect(encoded).toMatch(/^scrypt\$/)
    expect(encoded).not.toContain('a-long-test-password-123')
    await expect(verifyPassword('a-long-test-password-123', encoded)).resolves.toBe(true)
    await expect(verifyPassword('wrong-password', encoded)).resolves.toBe(false)
  })

  it('normalizes mainland China and E.164 phone numbers', () => {
    expect(normalizePhone('138 0013 8000')).toBe('+8613800138000')
    expect(normalizePhone('8613800138000')).toBe('+8613800138000')
    expect(normalizePhone('+1 (415) 555-2671')).toBe('+14155552671')
    expect(() => normalizePhone('12345')).toThrow(AppError)
  })

  it('fails closed when production SMS and payment are not configured', async () => {
    const smsError = await new UnconfiguredSmsSender()
      .sendVerificationCode({ phone: '+8613800138000', code: '123456', ttlSeconds: 300 })
      .catch((error: unknown) => error)
    expect(smsError).toBeInstanceOf(AppError)
    expect(smsError).toMatchObject({ statusCode: 503, code: 'sms_not_configured' })

    const paymentError = await new UnconfiguredPaymentProvider()
      .createPayment({
        orderNo: 'SO-TEST',
        amountCents: 100n,
        expiresAt: new Date(Date.now() + 60_000),
        description: 'test',
        userId: '00000000-0000-0000-0000-000000000000',
        kind: 'credit_package',
        metadata: {}
      })
      .catch((error: unknown) => error)
    expect(paymentError).toBeInstanceOf(AppError)
    expect(paymentError).toMatchObject({ statusCode: 503, code: 'payment_not_configured' })
  })
})
