import { describe, expect, it } from 'vitest'

import {
  isSomaScheduledTasksEnabled,
  resolveScheduledTasksEnabled
} from './soma-scheduled-tasks-gate'

describe('isSomaScheduledTasksEnabled', () => {
  it('enables the local scheduler in this desktop build', () => {
    expect(isSomaScheduledTasksEnabled()).toBe(true)
  })

  it('keeps the build-time gate authoritative', () => {
    expect(resolveScheduledTasksEnabled(true)).toBe(true)
    expect(resolveScheduledTasksEnabled(false)).toBe(false)
  })
})
