import type { SessionPermissionRuntimeContext } from '../../../../shared/session-persistence'
import type { NotebookRunRecord } from '../../../../shared/notebook'
import type { ToolActivity } from '@/stores/session-store'

import { readNotebookCodeReview, notebookInput } from './notebook-tool-presentation'
import { isNotebookExecuteToolName, matchNotebookControlTool } from './notebook-tool-names'
import {
  getNotebookRunStatusFromActivity,
  getNotebookRunIdFromActivity,
  isArtifactWriteActivity,
  readArtifactWriteFilename
} from './workspace-tool-activity-details'

type ToolExecutionPhase =
  | 'prepared'
  | 'awaiting-approval'
  | 'executing'
  | 'completed'
  | 'declined'
  | 'closed'
  | 'failed'
  | 'limit-reached'
  | 'cancelled'
  | 'interrupted'

const isNotebookExecutionActivity = (activity: ToolActivity): boolean =>
  isNotebookExecuteToolName(activity.providerToolName) || isNotebookExecuteToolName(activity.title)

const isNotebookPackageInspectionActivity = (activity: ToolActivity): boolean =>
  matchNotebookControlTool(activity.providerToolName) === 'inspect_packages' ||
  matchNotebookControlTool(activity.title) === 'inspect_packages'

const isNotebookCodeReviewActivity = (activity: ToolActivity): boolean =>
  activity.appOwned === true &&
  activity.id.startsWith('app-approval:') &&
  activity.providerToolName === 'Open-Science' &&
  readNotebookCodeReview(activity.rawInput) !== undefined
const isPendingNotebookCodeReview = (activity: ToolActivity): boolean =>
  isNotebookCodeReviewActivity(activity) &&
  !activity.toolDisposition &&
  (activity.status === 'pending' || activity.status === 'in_progress')

const getCorrelatedNotebookRun = (
  activity: ToolActivity,
  notebookRunsById?: ReadonlyMap<string, NotebookRunRecord>
): NotebookRunRecord | undefined =>
  activity.executionInvocationId
    ? Array.from(notebookRunsById?.values() ?? []).find(
        (run) => run.executionInvocationId === activity.executionInvocationId
      )
    : undefined

// A failed Notebook attempt is recovered only when a later Notebook attempt in the same
// transcript group actually completes. inspect_packages is a read-only probe that can fail by
// design for an external runtime; it is recovered only when the agent follows its guidance and a
// later Notebook execution completes. A stale success before the failure cannot mask either case.
const getRecoveredActivityIds = (
  activities: readonly ToolActivity[],
  permission?: SessionPermissionRuntimeContext,
  notebookRunsById?: ReadonlyMap<string, NotebookRunRecord>
): ReadonlySet<string> => {
  const recovered = new Set<string>()

  activities.forEach((activity, index) => {
    if (getToolExecutionPhase(activity, permission, notebookRunsById) !== 'failed') return
    if (isArtifactWriteActivity(activity)) {
      const filename = readArtifactWriteFilename(activity)
      const hasLaterCompletedRetry =
        filename !== undefined &&
        activities
          .slice(index + 1)
          .some(
            (candidate) =>
              isArtifactWriteActivity(candidate) &&
              readArtifactWriteFilename(candidate) === filename &&
              getToolExecutionPhase(candidate, permission, notebookRunsById) === 'completed'
          )
      if (hasLaterCompletedRetry) recovered.add(activity.id)
      return
    }
    if (!isNotebookExecutionActivity(activity) && !isNotebookPackageInspectionActivity(activity)) {
      return
    }
    const hasLaterCompletedAttempt = activities
      .slice(index + 1)
      .some(
        (candidate) =>
          isNotebookExecutionActivity(candidate) &&
          getToolExecutionPhase(candidate, permission, notebookRunsById) === 'completed'
      )
    if (hasLaterCompletedAttempt) recovered.add(activity.id)
  })

  return recovered
}

const getToolExecutionPhase = (
  activity: ToolActivity,
  permission: SessionPermissionRuntimeContext | undefined,
  notebookRunsById?: ReadonlyMap<string, NotebookRunRecord>
): ToolExecutionPhase => {
  if (activity.toolDisposition === 'declined') return 'declined'
  if (isPendingNotebookCodeReview(activity)) return 'awaiting-approval'
  const correlatedRun = isNotebookExecutionActivity(activity)
    ? getCorrelatedNotebookRun(activity, notebookRunsById)
    : undefined
  const notebookRunStatus =
    correlatedRun?.status ??
    (isNotebookExecutionActivity(activity) ? getNotebookRunStatusFromActivity(activity) : undefined)
  const reviewRequest = permission?.state === 'pending' ? permission.request : undefined
  if (
    reviewRequest?.appOwned &&
    readNotebookCodeReview(reviewRequest.rawInput) &&
    permission?.originatingPromptMessageId === activity.promptMessageId &&
    (notebookRunStatus === 'queued' || notebookRunStatus === 'running')
  ) {
    const runId = correlatedRun?.runId ?? getNotebookRunIdFromActivity(activity)
    if (
      runId &&
      notebookInput(notebookInput(reviewRequest.rawInput).notebookCodeRisk).runId === runId
    )
      return 'awaiting-approval'
  }
  // Notebook owns execution truth. An outer ACP observer failure/closure cannot stop or relabel a
  // Run that the authenticated bridge has already admitted, including multi-hour executions. A
  // compact transcript result restores the same truth when the full historical Run is not loaded.
  switch (notebookRunStatus) {
    case 'queued':
    case 'running':
      return 'executing'
    case 'completed':
      return 'completed'
    case 'failed':
      return 'failed'
    case 'timeout':
      return 'limit-reached'
    case 'cancelled':
      return 'cancelled'
    case 'interrupted':
      return 'interrupted'
  }

  if (activity.toolDisposition === 'permission-closed') {
    return isNotebookExecutionActivity(activity) ? 'prepared' : 'closed'
  }
  if (
    permission?.state === 'pending' &&
    permission.request.toolCallId === activity.id &&
    permission.originatingPromptMessageId === activity.promptMessageId
  ) {
    return 'awaiting-approval'
  }

  if (isNotebookExecutionActivity(activity)) {
    // ACP status describes the outer tool observer, not Notebook execution. Without an exact
    // app-owned Run join, even a terminal observer stays fail-closed at prepared (static code).
    return 'prepared'
  }
  if (activity.status === 'failed') return 'failed'
  if (activity.status === 'completed') return 'completed'
  return 'executing'
}

export {
  getCorrelatedNotebookRun,
  getRecoveredActivityIds,
  getToolExecutionPhase,
  isNotebookExecutionActivity,
  isNotebookCodeReviewActivity,
  isPendingNotebookCodeReview
}
export type { ToolExecutionPhase }
