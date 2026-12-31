import { describe, expect, it } from 'vitest'

import {
  BACKGROUND_EXECUTION_TIMEOUT_ENV,
  DEFAULT_BACKGROUND_EXECUTION_TIMEOUT_MS,
  DEFAULT_FOREGROUND_EXECUTION_TIMEOUT_MS,
  FOREGROUND_EXECUTION_TIMEOUT_ENV,
  resolveExecutionTimeoutMs
} from './execution-timeout-policy'

const env = (values: Record<string, string>): ((name: string) => string | undefined) => {
  return (name) => values[name]
}

describe('resolveExecutionTimeoutMs', () => {
  it('defaults foreground and background runs to generous wall-clock deadlines', () => {
    expect(resolveExecutionTimeoutMs({ background: false }, env({}))).toBe(
      DEFAULT_FOREGROUND_EXECUTION_TIMEOUT_MS
    )
    expect(resolveExecutionTimeoutMs({ background: true }, env({}))).toBe(
      DEFAULT_BACKGROUND_EXECUTION_TIMEOUT_MS
    )
  })

  it('lets the caller override either default', () => {
    expect(
      resolveExecutionTimeoutMs({ requestedTimeoutMs: 1_500, background: true }, env({}))
    ).toBe(1_500)
    expect(
      resolveExecutionTimeoutMs(
        { requestedTimeoutMs: 1_500, background: false },
        env({
          [FOREGROUND_EXECUTION_TIMEOUT_ENV]: '900000'
        })
      )
    ).toBe(1_500)
  })

  it('applies environment overrides per execution mode', () => {
    expect(
      resolveExecutionTimeoutMs(
        { background: false },
        env({ [FOREGROUND_EXECUTION_TIMEOUT_ENV]: '900000' })
      )
    ).toBe(900_000)
    expect(
      resolveExecutionTimeoutMs(
        { background: true },
        env({ [BACKGROUND_EXECUTION_TIMEOUT_ENV]: '1800000' })
      )
    ).toBe(1_800_000)
  })

  it('treats 0 as an explicit opt-out and keeps the mode defaults independent', () => {
    expect(
      resolveExecutionTimeoutMs(
        { background: false },
        env({ [FOREGROUND_EXECUTION_TIMEOUT_ENV]: '0' })
      )
    ).toBeUndefined()
    expect(
      resolveExecutionTimeoutMs(
        { background: true },
        env({ [FOREGROUND_EXECUTION_TIMEOUT_ENV]: '0' })
      )
    ).toBe(DEFAULT_BACKGROUND_EXECUTION_TIMEOUT_MS)
  })

  it('ignores malformed overrides instead of disabling the deadline', () => {
    expect(
      resolveExecutionTimeoutMs(
        { background: false },
        env({ [FOREGROUND_EXECUTION_TIMEOUT_ENV]: 'not-a-number' })
      )
    ).toBe(DEFAULT_FOREGROUND_EXECUTION_TIMEOUT_MS)
    expect(
      resolveExecutionTimeoutMs(
        { background: false },
        env({ [FOREGROUND_EXECUTION_TIMEOUT_ENV]: '-1' })
      )
    ).toBe(DEFAULT_FOREGROUND_EXECUTION_TIMEOUT_MS)
  })
})
