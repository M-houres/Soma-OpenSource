import { describe, expect, it } from 'vitest'

import { nextScheduledRunAt } from './schedule'

const localTime = (year: number, month: number, day: number, hours: number, minutes = 0): number =>
  new Date(year, month - 1, day, hours, minutes, 0, 0).getTime()

const utc = (year: number, month: number, day: number, hours: number, minutes = 0): number =>
  Date.UTC(year, month - 1, day, hours, minutes, 0, 0)

describe('nextScheduledRunAt', () => {
  it('keeps a one-time task only while its date is still in the future', () => {
    const runAt = localTime(2026, 1, 8, 14, 30)

    expect(nextScheduledRunAt({ cadence: 'once', runAt }, runAt - 1)).toBe(runAt)
    expect(nextScheduledRunAt({ cadence: 'once', runAt }, runAt)).toBeUndefined()
  })

  it("moves a daily task to tomorrow after today's time has passed", () => {
    const schedule = { cadence: 'daily' as const, timeOfDay: '09:00' }

    expect(nextScheduledRunAt(schedule, localTime(2026, 1, 5, 8, 30))).toBe(
      localTime(2026, 1, 5, 9)
    )
    expect(nextScheduledRunAt(schedule, localTime(2026, 1, 5, 9, 0))).toBe(localTime(2026, 1, 6, 9))
  })

  it('skips the weekend for weekday tasks', () => {
    expect(
      nextScheduledRunAt({ cadence: 'weekdays', timeOfDay: '09:00' }, localTime(2026, 1, 9, 10))
    ).toBe(localTime(2026, 1, 12, 9))
  })

  it('selects the requested weekday for weekly tasks', () => {
    expect(
      nextScheduledRunAt(
        { cadence: 'weekly', weekday: 1, timeOfDay: '09:00' },
        localTime(2026, 1, 5, 10)
      )
    ).toBe(localTime(2026, 1, 12, 9))
  })

  it('rolls across midnight', () => {
    expect(
      nextScheduledRunAt({ cadence: 'daily', timeOfDay: '00:15' }, localTime(2026, 1, 5, 23, 30))
    ).toBe(localTime(2026, 1, 6, 0, 15))
  })

  it('runs cron every fifteen minutes in the configured zone', () => {
    expect(
      nextScheduledRunAt(
        { cadence: 'cron', cronExpression: '*/15 * * * *', timeZone: 'Asia/Shanghai' },
        utc(2026, 1, 5, 1, 7)
      )
    ).toBe(utc(2026, 1, 5, 1, 15))
  })

  it('honours the IANA zone for daily times', () => {
    expect(
      nextScheduledRunAt(
        { cadence: 'daily', timeOfDay: '09:00', timeZone: 'Asia/Tokyo' },
        utc(2026, 1, 5, 0, 1)
      )
    ).toBe(utc(2026, 1, 6, 0, 0))
    expect(
      nextScheduledRunAt(
        { cadence: 'daily', timeOfDay: '09:00', timeZone: 'America/New_York' },
        utc(2026, 1, 5, 13, 0)
      )
    ).toBe(utc(2026, 1, 5, 14, 0))
  })

  it('skips a cron time that does not exist during the DST spring gap', () => {
    expect(
      nextScheduledRunAt(
        { cadence: 'cron', cronExpression: '30 2 * * *', timeZone: 'America/New_York' },
        utc(2026, 3, 8, 5, 0)
      )
    ).toBe(utc(2026, 3, 9, 6, 30))
  })

  it('uses OR semantics when both day fields are restricted', () => {
    expect(
      nextScheduledRunAt(
        { cadence: 'cron', cronExpression: '0 9 1 * 1', timeZone: 'Asia/Shanghai' },
        utc(2026, 1, 2, 2, 0)
      )
    ).toBe(utc(2026, 1, 5, 1, 0))
  })

  it('returns undefined for an impossible or invalid cron expression', () => {
    expect(
      nextScheduledRunAt(
        { cadence: 'cron', cronExpression: '0 9 31 2 *', timeZone: 'UTC' },
        utc(2026, 1, 1, 0, 0)
      )
    ).toBeUndefined()
    expect(
      nextScheduledRunAt(
        { cadence: 'cron', cronExpression: 'not a cron', timeZone: 'UTC' },
        utc(2026, 1, 1, 0, 0)
      )
    ).toBeUndefined()
  })
})
