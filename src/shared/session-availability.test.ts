import { describe, expect, it } from 'vitest'
import {
  isMissingSessionError,
  isMissingSessionErrorMessage,
  SESSION_UNAVAILABLE_MESSAGE
} from './session-availability'

describe('session availability errors', () => {
  it.each([
    'Cannot read runtime context for a missing Session.',
    'Cannot patch runtime context for a missing Session.',
    'Cannot read active Message Branch for a missing Session.',
    'Cannot use a Session whose Project owner is unavailable.',
    'Cannot prepare a durable continuation for a missing Session.',
    'Delegated Work Session is unavailable.'
  ])('recognizes the missing-session error %s', (message) => {
    expect(isMissingSessionErrorMessage(message)).toBe(true)
    expect(isMissingSessionError(new Error(message))).toBe(true)
  })

  it('recognizes the stable public error code and copy', () => {
    expect(isMissingSessionError({ code: 'session-unavailable' })).toBe(true)
    expect(isMissingSessionErrorMessage(SESSION_UNAVAILABLE_MESSAGE)).toBe(true)
  })

  it.each([
    'Cannot read runtime context because its durable JSON is unreadable.',
    'Session does not belong to the requested Project.',
    'The Session Plan revision changed concurrently.',
    ''
  ])('does not misclassify unrelated failures as missing sessions: %s', (message) => {
    expect(isMissingSessionErrorMessage(message)).toBe(false)
  })
})
