// Time-zone arithmetic used by the scheduler. Intl is the only dependency so the same code works in
// the Electron main process and in tests without a native date library. All conversions are
// minute-granular because schedules never carry seconds.

const MINUTE_MS = 60_000
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export type ZonedDateTimeParts = Readonly<{
  year: number
  month: number
  day: number
  hour: number
  minute: number
  dayOfWeek: number
}>

const formatterCache = new Map<string, Intl.DateTimeFormat>()

const getFormatter = (timeZone: string): Intl.DateTimeFormat => {
  const cached = formatterCache.get(timeZone)
  if (cached) return cached
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23'
  })
  formatterCache.set(timeZone, formatter)
  return formatter
}

export const isValidTimeZone = (timeZone: string): boolean => {
  if (!timeZone || timeZone.length > 64) return false
  try {
    getFormatter(timeZone)
    return true
  } catch {
    return false
  }
}

export const resolveSystemTimeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export const zonedDateTimeParts = (epochMs: number, timeZone: string): ZonedDateTimeParts => {
  const parts = getFormatter(timeZone).formatToParts(new Date(epochMs))
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? ''
  const weekdayName = read('weekday')
  const rawHour = Number(read('hour'))
  return {
    year: Number(read('year')),
    month: Number(read('month')),
    day: Number(read('day')),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(read('minute')),
    dayOfWeek: Math.max(0, WEEKDAY_NAMES.indexOf(weekdayName as (typeof WEEKDAY_NAMES)[number]))
  }
}

const offsetAtMinute = (epochMs: number, timeZone: string): number => {
  const parts = zonedDateTimeParts(epochMs, timeZone)
  const wallAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  return wallAsUtc - Math.floor(epochMs / MINUTE_MS) * MINUTE_MS
}

// Converts one wall-clock time in `timeZone` to epoch milliseconds. A DST gap has no candidate;
// a DST fold can have two, and both are returned in ascending order.
export const zonedWallTimeCandidates = (
  parts: Pick<ZonedDateTimeParts, 'year' | 'month' | 'day' | 'hour' | 'minute'>,
  timeZone: string
): number[] => {
  const wallAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  const offsets = new Set<number>()
  for (const probe of [
    wallAsUtc - 36 * 60 * MINUTE_MS,
    wallAsUtc - 12 * 60 * MINUTE_MS,
    wallAsUtc,
    wallAsUtc + 12 * 60 * MINUTE_MS,
    wallAsUtc + 36 * 60 * MINUTE_MS
  ]) {
    offsets.add(offsetAtMinute(probe, timeZone))
  }
  const candidates = new Set<number>()
  for (const offset of offsets) {
    const candidate = wallAsUtc - offset
    const candidateParts = zonedDateTimeParts(candidate, timeZone)
    if (
      candidateParts.year === parts.year &&
      candidateParts.month === parts.month &&
      candidateParts.day === parts.day &&
      candidateParts.hour === parts.hour &&
      candidateParts.minute === parts.minute
    ) {
      candidates.add(candidate)
    }
  }
  return [...candidates].sort((left, right) => left - right)
}

export const addZonedDays = (
  day: Pick<ZonedDateTimeParts, 'year' | 'month' | 'day'>,
  days: number
): Pick<ZonedDateTimeParts, 'year' | 'month' | 'day'> => {
  const shifted = new Date(Date.UTC(day.year, day.month - 1, day.day + days, 12))
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate()
  }
}

export const dayOfWeekOf = (day: Pick<ZonedDateTimeParts, 'year' | 'month' | 'day'>): number =>
  new Date(Date.UTC(day.year, day.month - 1, day.day, 12)).getUTCDay()
