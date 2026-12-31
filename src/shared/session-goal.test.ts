import { describe, expect, it } from 'vitest'

import {
  SESSION_GOAL_OBJECTIVE_MAX_LENGTH,
  SESSION_GOAL_TEXT_MAX_LENGTH,
  parseSessionGoalCriteria,
  sanitizeSessionGoal,
  sanitizeSessionGoalContext,
  sessionGoalContext
} from './session-goal'

describe('session goal contract', () => {
  it('trims and preserves a complete active goal', () => {
    expect(
      sanitizeSessionGoal({
        objective: '  Identify a reproducible biomarker.  ',
        successCriteria: '  Two independent cohorts agree. ',
        constraints: ' Use public data only. ',
        status: 'active',
        createdAt: 10,
        updatedAt: 20
      })
    ).toEqual({
      objective: 'Identify a reproducible biomarker.',
      successCriteria: 'Two independent cohorts agree.',
      constraints: 'Use public data only.',
      status: 'active',
      createdAt: 10,
      updatedAt: 20
    })
  })

  it('rejects empty, malformed, and oversized goals at the boundary', () => {
    expect(sanitizeSessionGoal(undefined)).toBeUndefined()
    expect(sanitizeSessionGoal('goal')).toBeUndefined()
    expect(sanitizeSessionGoal({ objective: '   ', createdAt: 1, updatedAt: 1 })).toBeUndefined()
    expect(
      sanitizeSessionGoal({
        objective: 'x'.repeat(SESSION_GOAL_OBJECTIVE_MAX_LENGTH + 1),
        createdAt: 1,
        updatedAt: 1
      })
    ).toBeUndefined()
    expect(
      sanitizeSessionGoal({
        objective: 'Valid objective',
        successCriteria: 'x'.repeat(SESSION_GOAL_TEXT_MAX_LENGTH + 1),
        createdAt: 1,
        updatedAt: 1
      })
    ).toEqual(
      expect.objectContaining({
        objective: 'Valid objective',
        status: 'active'
      })
    )
  })

  it('keeps completed and cancelled goals durable while excluding them from active context', () => {
    const completed = sanitizeSessionGoal({
      objective: 'Complete the analysis.',
      status: 'completed',
      createdAt: 1,
      updatedAt: 2
    })
    const cancelled = sanitizeSessionGoal({
      objective: 'Abandoned analysis.',
      status: 'cancelled',
      createdAt: 1,
      updatedAt: 2
    })

    expect(completed?.status).toBe('completed')
    expect(cancelled?.status).toBe('cancelled')
    expect(sessionGoalContext(completed)).toBeUndefined()
    expect(sessionGoalContext(cancelled)).toBeUndefined()
  })

  it('splits free-form success criteria into verifiable items', () => {
    expect(parseSessionGoalCriteria(undefined)).toEqual([])
    expect(parseSessionGoalCriteria('Two cohorts agree')).toEqual(['Two cohorts agree'])
    expect(
      parseSessionGoalCriteria('- Two cohorts agree\n2) Use public data only; 3. Report is written')
    ).toEqual(['Two cohorts agree', 'Use public data only', 'Report is written'])
    expect(parseSessionGoalCriteria('Same criterion;Same criterion')).toEqual(['Same criterion'])
  })

  it('keeps a completion record only when every criterion has evidence', () => {
    const completed = sanitizeSessionGoal({
      objective: 'Complete the analysis.',
      status: 'completed',
      completion: {
        verifiedAt: 5,
        criteria: [
          { criterion: 'Two cohorts agree', evidence: 'Cohort A and B both met the cutoff.' }
        ]
      },
      createdAt: 1,
      updatedAt: 2
    })
    expect(completed?.completion).toEqual({
      verifiedAt: 5,
      criteria: [
        { criterion: 'Two cohorts agree', evidence: 'Cohort A and B both met the cutoff.' }
      ]
    })

    const missingEvidence = sanitizeSessionGoal({
      objective: 'Complete the analysis.',
      status: 'completed',
      completion: {
        verifiedAt: 5,
        criteria: [{ criterion: 'Two cohorts agree', evidence: '   ' }]
      },
      createdAt: 1,
      updatedAt: 2
    })
    expect(missingEvidence?.status).toBe('completed')
    expect(missingEvidence?.completion).toBeUndefined()

    const emptyCriteria = sanitizeSessionGoal({
      objective: 'Complete the analysis.',
      status: 'completed',
      completion: { verifiedAt: 5, criteria: [] },
      createdAt: 1,
      updatedAt: 2
    })
    expect(emptyCriteria?.completion).toBeUndefined()
  })

  it('returns only the active goal fields that belong in prompt context', () => {
    expect(
      sessionGoalContext({
        objective: 'Find a target.',
        successCriteria: 'Target is validated.',
        constraints: 'No new samples.',
        status: 'active',
        createdAt: 1,
        updatedAt: 2
      })
    ).toEqual({
      objective: 'Find a target.',
      successCriteria: 'Target is validated.',
      constraints: 'No new samples.'
    })
    expect(
      sanitizeSessionGoalContext({
        objective: 'Find a target.',
        status: 'completed',
        createdAt: 1,
        updatedAt: 2
      })
    ).toEqual({ objective: 'Find a target.' })
  })
})
