import { describe, expect, it } from 'vitest'
import { localSignDate } from '../../src/services/daily-sign-service.js'

describe('daily sign local date', () => {
  it('uses the operator-configured IANA timezone at the midnight boundary', () => {
    expect(localSignDate(new Date('2026-11-05T15:59:59.999Z'), 'Asia/Shanghai')).toBe('2026-11-05')
    expect(localSignDate(new Date('2026-11-05T16:00:00.000Z'), 'Asia/Shanghai')).toBe('2026-11-06')
  })

  it('does not use the server host timezone', () => {
    expect(localSignDate(new Date('2026-11-05T07:59:59.999Z'), 'America/Los_Angeles')).toBe(
      '2026-11-04'
    )
    expect(localSignDate(new Date('2026-11-05T08:00:00.000Z'), 'America/Los_Angeles')).toBe(
      '2026-11-05'
    )
    expect(localSignDate(new Date('2026-11-05T07:00:00.000Z'), 'Asia/Tokyo')).toBe('2026-11-05')
    expect(localSignDate(new Date('2026-11-05T23:30:00.000Z'), 'America/Los_Angeles')).toBe(
      '2026-11-05'
    )
  })
})
