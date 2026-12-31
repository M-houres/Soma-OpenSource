import { describe, expect, it } from 'vitest'

import { parseCronExpression } from './cron-expression'

describe('parseCronExpression', () => {
  it('expands lists, ranges, steps, and names', () => {
    const expression = parseCronExpression('*/15 8-10 * JAN,MAR MON-FRI')

    expect(expression.minutes).toEqual([0, 15, 30, 45])
    expect(expression.hours).toEqual([8, 9, 10])
    expect(expression.months).toEqual([1, 3])
    expect(expression.daysOfWeek).toEqual([1, 2, 3, 4, 5])
  })

  it('treats 7 as Sunday and deduplicates it with 0', () => {
    expect(parseCronExpression('0 9 * * 0,7').daysOfWeek).toEqual([0])
  })

  it('rejects seconds, six fields, and out-of-range values', () => {
    expect(() => parseCronExpression('0 0 9 * * *')).toThrow()
    expect(() => parseCronExpression('60 * * * *')).toThrow()
    expect(() => parseCronExpression('* 24 * * *')).toThrow()
    expect(() => parseCronExpression('* * 0 * *')).toThrow()
    expect(() => parseCronExpression('*/0 * * * *')).toThrow()
  })

  it('marks restricted day fields for OR semantics', () => {
    expect(parseCronExpression('0 9 1 * *').dayOfMonthRestricted).toBe(true)
    expect(parseCronExpression('0 9 1 * *').dayOfWeekRestricted).toBe(false)
    expect(parseCronExpression('0 9 1 * 1').dayOfWeekRestricted).toBe(true)
  })
})
