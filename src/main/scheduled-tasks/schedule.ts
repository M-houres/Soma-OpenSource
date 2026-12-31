import type { ScheduledTask } from '../../shared/scheduled-tasks'
import { cronMatchesDay, parseCronExpression } from '../../shared/cron-expression'
import {
  addZonedDays,
  dayOfWeekOf,
  isValidTimeZone,
  resolveSystemTimeZone,
  zonedDateTimeParts,
  zonedWallTimeCandidates
} from '../../shared/schedule-time'

const MAX_SEARCH_DAYS = 370

type ScheduleShape = Pick<
  ScheduledTask,
  'cadence' | 'timeOfDay' | 'weekday' | 'runAt' | 'timeZone' | 'cronExpression'
>

const parseTimeOfDay = (
  timeOfDay: string | undefined
): { hours: number; minutes: number } | undefined => {
  if (!timeOfDay) return undefined
  const match = /^(?:[01]\d|2[0-3]):([0-5]\d)$/u.exec(timeOfDay)
  if (!match) return undefined
  return { hours: Number(timeOfDay.slice(0, 2)), minutes: Number(match[1]) }
}

const scheduleTimeZone = (timeZone: string | undefined): string =>
  timeZone && isValidTimeZone(timeZone) ? timeZone : resolveSystemTimeZone()

const nextWallClockRunAt = (
  afterMs: number,
  timeZone: string,
  hours: readonly number[],
  minutes: readonly number[],
  matchesDay: (day: { month: number; dayOfMonth: number; dayOfWeek: number }) => boolean
): number | undefined => {
  const start = zonedDateTimeParts(afterMs + 1_000, timeZone)
  for (let dayOffset = 0; dayOffset <= MAX_SEARCH_DAYS; dayOffset += 1) {
    const day = addZonedDays(start, dayOffset)
    const dayOfWeek = dayOfWeekOf(day)
    if (!matchesDay({ month: day.month, dayOfMonth: day.day, dayOfWeek })) continue
    for (const hour of hours) {
      for (const minute of minutes) {
        for (const candidate of zonedWallTimeCandidates({ ...day, hour, minute }, timeZone)) {
          if (candidate > afterMs) return candidate
        }
      }
    }
  }
  return undefined
}

export const nextScheduledRunAt = (
  schedule: ScheduleShape,
  afterMs: number
): number | undefined => {
  if (schedule.cadence === 'once') {
    return schedule.runAt !== undefined && schedule.runAt > afterMs ? schedule.runAt : undefined
  }

  if (schedule.cadence === 'cron') {
    if (!schedule.cronExpression) return undefined
    let expression
    try {
      expression = parseCronExpression(schedule.cronExpression)
    } catch {
      return undefined
    }
    return nextWallClockRunAt(
      afterMs,
      scheduleTimeZone(schedule.timeZone),
      expression.hours,
      expression.minutes,
      (day) =>
        cronMatchesDay(expression, {
          month: day.month,
          dayOfMonth: day.dayOfMonth,
          dayOfWeek: day.dayOfWeek
        })
    )
  }

  const time = parseTimeOfDay(schedule.timeOfDay)
  if (!time) return undefined
  const weekday = schedule.weekday
  return nextWallClockRunAt(
    afterMs,
    scheduleTimeZone(schedule.timeZone),
    [time.hours],
    [time.minutes],
    (day) => {
      if (schedule.cadence === 'weekdays') {
        return day.dayOfWeek !== 0 && day.dayOfWeek !== 6
      }
      if (schedule.cadence === 'weekly') {
        return weekday !== undefined && day.dayOfWeek === weekday
      }
      return true
    }
  )
}

export const supportsRecurringSchedule = (cadence: ScheduledTask['cadence']): boolean =>
  cadence !== 'once'
