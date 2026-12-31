import { describe, expect, it } from 'vitest'

import type { SessionPermissionRuntimeContext } from '../../../../shared/session-persistence'
import type { NotebookRunRecord } from '../../../../shared/notebook'
import type { ToolActivity } from '@/stores/session-store'
import { getRecoveredActivityIds, getToolExecutionPhase } from './tool-execution-phase'

const activity = (overrides: Partial<ToolActivity> = {}): ToolActivity => ({
  id: 'tool-1',
  kind: 'tool',
  title: 'mcp__open-science-notebook__notebook_execute',
  providerToolName: 'mcp__open-science-notebook__notebook_execute',
  promptMessageId: 'prompt-1',
  status: 'in_progress',
  eventIds: ['event-1'],
  sortIndex: 1,
  createdAt: 1,
  updatedAt: 1,
  ...overrides
})

const permission = (
  overrides: Partial<SessionPermissionRuntimeContext> = {}
): SessionPermissionRuntimeContext => ({
  state: 'pending',
  request: {
    requestId: 'permission-1',
    sessionId: 'session-1',
    toolCallId: 'tool-1',
    title: 'Run code',
    options: []
  },
  originatingPromptMessageId: 'prompt-1',
  fingerprint: 'fingerprint-1',
  createdAt: 1,
  ...overrides
})

const run = (overrides: Partial<NotebookRunRecord> = {}): NotebookRunRecord => ({
  runId: 'run-1',
  executionInvocationId: 'invocation-1',
  cellId: 'cell-1',
  source: 'agent',
  kernelKind: 'python',
  script: 'print(1)',
  status: 'running',
  startedAt: 1,
  text: { stdout: '', stderr: '', traceback: '', plain: [] },
  outputs: [],
  artifacts: [],
  workingFiles: [],
  ...overrides
})

describe('getToolExecutionPhase', () => {
  it('separates prepared code from a matching durable approval wait', () => {
    expect(getToolExecutionPhase(activity(), undefined)).toBe('prepared')
    expect(getToolExecutionPhase(activity(), permission())).toBe('awaiting-approval')
  })

  it('moves one approved Notebook activity from approval preview into Run execution', () => {
    const authorizedActivity = activity({ executionInvocationId: 'invocation-1' })

    expect([
      getToolExecutionPhase(activity(), permission()),
      getToolExecutionPhase(authorizedActivity, undefined),
      getToolExecutionPhase(
        authorizedActivity,
        undefined,
        new Map([['run-1', run({ status: 'running' })]])
      ),
      getToolExecutionPhase(
        authorizedActivity,
        undefined,
        new Map([['run-1', run({ status: 'completed', endedAt: 2 })]])
      )
    ]).toEqual(['awaiting-approval', 'prepared', 'executing', 'completed'])
  })

  it('skips approval preview when Notebook execution is already authorized', () => {
    const authorizedActivity = activity({ executionInvocationId: 'invocation-1' })

    expect([
      getToolExecutionPhase(authorizedActivity, undefined),
      getToolExecutionPhase(
        authorizedActivity,
        undefined,
        new Map([['run-1', run({ status: 'running' })]])
      )
    ]).toEqual(['prepared', 'executing'])
  })

  it('fails closed when permission identity does not match the active activity', () => {
    expect(
      getToolExecutionPhase(
        activity(),
        permission({ request: { ...permission().request, toolCallId: 'other-tool' } })
      )
    ).toBe('prepared')
    expect(
      getToolExecutionPhase(activity(), permission({ originatingPromptMessageId: 'other-prompt' }))
    ).toBe('prepared')
  })

  it('keeps explicit rejection and permission closure distinct from observer failure', () => {
    expect(
      getToolExecutionPhase(
        activity({ status: 'completed', toolDisposition: 'declined' }),
        undefined
      )
    ).toBe('declined')
    expect(
      getToolExecutionPhase(
        activity({ status: 'in_progress', toolDisposition: 'permission-closed' }),
        undefined
      )
    ).toBe('prepared')
    expect(getToolExecutionPhase(activity({ status: 'failed' }), undefined)).toBe('prepared')
  })

  it('closes an ordinary tool row when its permission settles without execution', () => {
    expect(
      getToolExecutionPhase(
        activity({
          title: 'Run shell command',
          providerToolName: 'Bash',
          toolDisposition: 'permission-closed'
        }),
        undefined
      )
    ).toBe('closed')
  })

  it('requires an exact app-owned invocation identity before showing Notebook execution', () => {
    const runs = new Map([['run-1', run()]])
    expect(getToolExecutionPhase(activity({ status: 'completed' }), undefined, runs)).toBe(
      'prepared'
    )
    expect(
      getToolExecutionPhase(activity({ executionInvocationId: 'invocation-1' }), undefined, runs)
    ).toBe('executing')
    expect(
      getToolExecutionPhase(
        activity({ status: 'completed', executionInvocationId: 'stale-invocation' }),
        undefined,
        runs
      )
    ).toBe('prepared')
  })

  it.each(['Claude Code', 'OpenCode', 'Codex Responses', 'Codex Bridge'])(
    'does not let a %s observer limit terminate or relabel an admitted Run',
    () => {
      const runs = new Map([['run-1', run()]])
      expect(
        getToolExecutionPhase(
          activity({ status: 'failed', executionInvocationId: 'invocation-1' }),
          undefined,
          runs
        )
      ).toBe('executing')

      runs.set('run-1', run({ status: 'completed', endedAt: 2 }))
      expect(
        getToolExecutionPhase(
          activity({ status: 'failed', executionInvocationId: 'invocation-1' }),
          undefined,
          runs
        )
      ).toBe('completed')
    }
  )

  it.each([
    ['failed', 'failed'],
    ['timeout', 'limit-reached'],
    ['interrupted', 'interrupted'],
    ['cancelled', 'cancelled'],
    ['completed', 'completed']
  ] as const)('preserves the correlated Run terminal status %s', (status, phase) => {
    const runs = new Map([['run-1', run({ status, endedAt: 2 })]])

    expect(
      getToolExecutionPhase(
        activity({ status: 'completed', executionInvocationId: 'invocation-1' }),
        undefined,
        runs
      )
    ).toBe(phase)
  })

  it.each([
    ['failed', 'failed'],
    ['timeout', 'limit-reached'],
    ['interrupted', 'interrupted'],
    ['cancelled', 'cancelled'],
    ['completed', 'completed']
  ] as const)(
    'restores the compact historical Run terminal status %s outside the hydrated window',
    (status, phase) => {
      const historicalActivity = activity({
        status: 'completed',
        executionInvocationId: 'invocation-old',
        toolContent: [
          {
            type: 'content',
            content: {
              type: 'text',
              text: JSON.stringify({
                runId: 'run-old',
                executionInvocationId: 'invocation-old',
                status
              })
            }
          }
        ]
      })

      expect(getToolExecutionPhase(historicalActivity, undefined)).toBe(phase)
      expect(
        getToolExecutionPhase(
          { ...historicalActivity, executionInvocationId: undefined },
          undefined
        )
      ).toBe('prepared')
    }
  )

  it('fails closed when the compact Run result belongs to another invocation', () => {
    expect(
      getToolExecutionPhase(
        activity({
          status: 'completed',
          executionInvocationId: 'invocation-current',
          toolContent: [
            {
              type: 'content',
              content: {
                type: 'text',
                text: JSON.stringify({
                  runId: 'run-stale',
                  executionInvocationId: 'invocation-stale',
                  status: 'completed'
                })
              }
            }
          ]
        }),
        undefined
      )
    ).toBe('prepared')
  })
})

describe('correlated host-owned code review', () => {
  it('pauses only the exact Notebook Run awaiting review', () => {
    const notebook = activity({
      providerToolName: 'mcp__open-science-notebook__notebook_execute',
      promptMessageId: 'prompt',
      executionInvocationId: 'invocation',
      rawOutput: { runId: 'run-1', status: 'running', executionInvocationId: 'invocation' }
    })
    const permission = {
      state: 'pending',
      fingerprint: 'review-run-1',
      createdAt: 1,
      originatingPromptMessageId: 'prompt',
      request: {
        requestId: 'review',
        sessionId: 's',
        toolCallId: 'app-approval:review',
        title: 'Review',
        appOwned: true,
        rawInput: {
          code: 'os.unlink(path)',
          notebookCodeRisk: {
            runId: 'run-1',
            language: 'python',
            risks: [{ operation: 'os.unlink', source: 'os.unlink(path)', line: 1 }]
          }
        },
        options: []
      }
    } satisfies SessionPermissionRuntimeContext
    expect(
      getToolExecutionPhase({ ...notebook, executionInvocationId: undefined }, permission)
    ).toBe('prepared')
    expect(
      getToolExecutionPhase(
        {
          ...notebook,
          rawOutput: { runId: 'run-1', executionInvocationId: 'invocation', status: 'completed' }
        },
        permission
      )
    ).toBe('completed')
    expect(getToolExecutionPhase(notebook, permission)).toBe('awaiting-approval')
    expect(
      getToolExecutionPhase(
        {
          ...notebook,
          rawOutput: { runId: 'other', status: 'running', executionInvocationId: 'invocation' }
        },
        permission
      )
    ).toBe('executing')
    expect(
      getToolExecutionPhase({ ...notebook, promptMessageId: 'other-branch-prompt' }, permission)
    ).toBe('executing')
  })
})

describe('getRecoveredActivityIds', () => {
  it('marks a failed Notebook attempt when a later attempt in the group completes', () => {
    const failed = activity({ id: 'failed', executionInvocationId: 'invocation-failed' })
    const completed = activity({ id: 'completed', executionInvocationId: 'invocation-completed' })
    const runs = new Map([
      [
        'run-failed',
        run({
          runId: 'run-failed',
          executionInvocationId: 'invocation-failed',
          status: 'failed',
          endedAt: 2
        })
      ],
      [
        'run-completed',
        run({
          runId: 'run-completed',
          executionInvocationId: 'invocation-completed',
          status: 'completed',
          endedAt: 4
        })
      ]
    ])

    expect([...getRecoveredActivityIds([failed, completed], undefined, runs)]).toEqual(['failed'])
  })

  it('does not let a success before the failure mask a terminal failure', () => {
    const completed = activity({ id: 'completed', executionInvocationId: 'invocation-completed' })
    const failed = activity({ id: 'failed', executionInvocationId: 'invocation-failed' })
    const runs = new Map([
      [
        'run-completed',
        run({
          runId: 'run-completed',
          executionInvocationId: 'invocation-completed',
          status: 'completed',
          endedAt: 2
        })
      ],
      [
        'run-failed',
        run({
          runId: 'run-failed',
          executionInvocationId: 'invocation-failed',
          status: 'failed',
          endedAt: 4
        })
      ]
    ])

    expect([...getRecoveredActivityIds([completed, failed], undefined, runs)]).toEqual([])
  })

  it('keeps an isolated failure unrecovered', () => {
    const failed = activity({ id: 'failed', executionInvocationId: 'invocation-failed' })
    const runs = new Map([
      [
        'run-failed',
        run({
          runId: 'run-failed',
          executionInvocationId: 'invocation-failed',
          status: 'failed',
          endedAt: 2
        })
      ]
    ])

    expect([...getRecoveredActivityIds([failed], undefined, runs)]).toEqual([])
  })

  it('marks a failed external-runtime package inspection when Notebook execution succeeds later', () => {
    const inspection = activity({
      id: 'inspection',
      title: 'open_science_notebook_inspect_packages',
      providerToolName: 'open_science_notebook_inspect_packages',
      status: 'failed'
    })
    const completed = activity({ id: 'completed', executionInvocationId: 'invocation-completed' })
    const runs = new Map([
      [
        'run-completed',
        run({
          runId: 'run-completed',
          executionInvocationId: 'invocation-completed',
          status: 'completed',
          endedAt: 4
        })
      ]
    ])

    expect([...getRecoveredActivityIds([inspection, completed], undefined, runs)]).toEqual([
      'inspection'
    ])
  })

  it('keeps a package inspection failed when no later Notebook execution succeeds', () => {
    const inspection = activity({
      id: 'inspection',
      title: 'open_science_notebook_inspect_packages',
      providerToolName: 'open_science_notebook_inspect_packages',
      status: 'failed'
    })

    expect([...getRecoveredActivityIds([inspection], undefined)]).toEqual([])
  })

  it('marks a failed Artifact write when the same file is written successfully later', () => {
    const failed = activity({
      id: 'artifact-failed',
      title: 'open_science_artifacts_write_artifact_file',
      providerToolName: undefined,
      status: 'failed',
      rawInput: { filename: 'bp_paired_plot.svg' }
    })
    const completed = activity({
      id: 'artifact-completed',
      title: 'open_science_artifacts_write_artifact_file',
      providerToolName: undefined,
      status: 'completed',
      rawInput: { filename: 'bp_paired_plot.svg' }
    })

    expect([...getRecoveredActivityIds([failed, completed], undefined)]).toEqual([
      'artifact-failed'
    ])
  })

  it('keeps an Artifact write failure when the retry writes a different file', () => {
    const failed = activity({
      id: 'artifact-failed',
      title: 'open_science_artifacts_write_artifact_file',
      providerToolName: undefined,
      status: 'failed',
      rawInput: { filename: 'bp_paired_plot.svg' }
    })
    const completed = activity({
      id: 'artifact-completed',
      title: 'open_science_artifacts_write_artifact_file',
      providerToolName: undefined,
      status: 'completed',
      rawInput: { filename: 'report.md' }
    })

    expect([...getRecoveredActivityIds([failed, completed], undefined)]).toEqual([])
  })

  it('does not let an earlier Artifact success mask a later failure', () => {
    const completed = activity({
      id: 'artifact-completed',
      title: 'open_science_artifacts_write_artifact_file',
      providerToolName: undefined,
      status: 'completed',
      rawInput: { filename: 'bp_paired_plot.svg' }
    })
    const failed = activity({
      id: 'artifact-failed',
      title: 'open_science_artifacts_write_artifact_file',
      providerToolName: undefined,
      status: 'failed',
      rawInput: { filename: 'bp_paired_plot.svg' }
    })

    expect([...getRecoveredActivityIds([completed, failed], undefined)]).toEqual([])
  })

  it('does not recover an unrelated failed tool after a Notebook success', () => {
    const completed = activity({ id: 'completed', executionInvocationId: 'invocation-completed' })
    const unrelatedFailure = activity({
      id: 'unrelated-failure',
      title: 'Read file',
      providerToolName: 'Read',
      status: 'failed'
    })
    const runs = new Map([
      [
        'run-completed',
        run({
          runId: 'run-completed',
          executionInvocationId: 'invocation-completed',
          status: 'completed',
          endedAt: 4
        })
      ]
    ])

    expect([...getRecoveredActivityIds([completed, unrelatedFailure], undefined, runs)]).toEqual([])
  })
})
