// Standard five-field cron parsing shared by the application schema and the scheduler.
// Supported syntax: `*`, lists, ranges, steps (`*/5`, `1-10/2`), month/day names, and 0 or 7
// for Sunday. Seconds and the non-standard six-field form are intentionally rejected so the UI
// and persisted data stay unambiguous.

export class CronExpressionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CronExpressionError'
  }
}

export type ParsedCronExpression = Readonly<{
  source: string
  minutes: readonly number[]
  hours: readonly number[]
  daysOfMonth: readonly number[]
  months: readonly number[]
  daysOfWeek: readonly number[]
  dayOfMonthRestricted: boolean
  dayOfWeekRestricted: boolean
}>

type CronFieldSpec = Readonly<{
  label: string
  min: number
  max: number
  names?: Readonly<Record<string, number>>
}>

const MONTH_NAMES: Readonly<Record<string, number>> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12
}

const WEEKDAY_NAMES: Readonly<Record<string, number>> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6
}

const FIELD_SPECS = [
  { label: 'minute', min: 0, max: 59 },
  { label: 'hour', min: 0, max: 23 },
  { label: 'day of month', min: 1, max: 31 },
  { label: 'month', min: 1, max: 12, names: MONTH_NAMES },
  { label: 'day of week', min: 0, max: 7, names: WEEKDAY_NAMES }
] as const satisfies readonly CronFieldSpec[]

const parseValue = (raw: string, spec: CronFieldSpec): number => {
  const normalized = raw.trim().toUpperCase()
  const named = spec.names?.[normalized]
  if (named !== undefined) return named
  if (!/^\d+$/u.test(normalized)) {
    throw new CronExpressionError(`Invalid ${spec.label} value: ${raw}`)
  }
  const value = Number(normalized)
  if (!Number.isSafeInteger(value) || value < spec.min || value > spec.max) {
    throw new CronExpressionError(
      `${spec.label} must be between ${spec.min} and ${spec.max}: ${raw}`
    )
  }
  return value
}

const parseField = (
  raw: string,
  spec: CronFieldSpec
): { values: number[]; restricted: boolean } => {
  const source = raw.trim()
  if (!source) throw new CronExpressionError(`Missing ${spec.label} field.`)
  const values = new Set<number>()
  for (const term of source.split(',')) {
    if (!term) throw new CronExpressionError(`Empty term in ${spec.label} field.`)
    const slashIndex = term.indexOf('/')
    const rangeSource = slashIndex >= 0 ? term.slice(0, slashIndex) : term
    const stepSource = slashIndex >= 0 ? term.slice(slashIndex + 1) : undefined
    let step = 1
    if (stepSource !== undefined) {
      if (!/^\d+$/u.test(stepSource)) {
        throw new CronExpressionError(`Invalid step in ${spec.label} field: ${term}`)
      }
      step = Number(stepSource)
      if (step < 1) throw new CronExpressionError(`Step must be positive: ${term}`)
    }
    let start: number
    let end: number
    if (rangeSource === '*') {
      start = spec.min
      end = spec.max
    } else if (rangeSource.includes('-')) {
      const [startSource, endSource, ...rest] = rangeSource.split('-')
      if (!startSource || !endSource || rest.length > 0) {
        throw new CronExpressionError(`Invalid range in ${spec.label} field: ${term}`)
      }
      start = parseValue(startSource, spec)
      end = parseValue(endSource, spec)
      if (start > end) {
        throw new CronExpressionError(`Range start is after its end: ${term}`)
      }
    } else {
      start = parseValue(rangeSource, spec)
      end = stepSource === undefined ? start : spec.max
    }
    for (let value = start; value <= end; value += step) values.add(value)
  }
  return {
    values: [...values].sort((left, right) => left - right),
    restricted: source !== '*'
  }
}

export const parseCronExpression = (source: string): ParsedCronExpression => {
  const fields = source.trim().split(/\s+/u)
  if (fields.length !== 5) {
    throw new CronExpressionError('A cron expression needs exactly five fields.')
  }
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = fields.map((field, index) =>
    parseField(field, FIELD_SPECS[index])
  )
  const normalizedDaysOfWeek = [...new Set(daysOfWeek.values.map((value) => value % 7))].sort(
    (left, right) => left - right
  )
  return {
    source: source.trim(),
    minutes: minutes.values,
    hours: hours.values,
    daysOfMonth: daysOfMonth.values,
    months: months.values,
    daysOfWeek: normalizedDaysOfWeek,
    dayOfMonthRestricted: daysOfMonth.restricted,
    dayOfWeekRestricted: daysOfWeek.restricted
  }
}

export const isValidCronExpression = (source: string): boolean => {
  try {
    parseCronExpression(source)
    return true
  } catch {
    return false
  }
}

// Cron treats day-of-month and day-of-week as an OR when both are restricted, and as an AND when
// either is `*`. This is the historical Vixie-cron rule and what users expect from five fields.
export const cronMatchesDay = (
  expression: ParsedCronExpression,
  day: Readonly<{ month: number; dayOfMonth: number; dayOfWeek: number }>
): boolean => {
  if (!expression.months.includes(day.month)) return false
  const dayOfMonthMatches = expression.daysOfMonth.includes(day.dayOfMonth)
  const dayOfWeekMatches = expression.daysOfWeek.includes(day.dayOfWeek)
  return expression.dayOfMonthRestricted && expression.dayOfWeekRestricted
    ? dayOfMonthMatches || dayOfWeekMatches
    : dayOfMonthMatches && dayOfWeekMatches
}
