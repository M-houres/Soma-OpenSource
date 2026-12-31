import { useTranslation } from 'react-i18next'
import { ExternalLink } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useDateTimeFormat } from '@/hooks/useDateTimeFormat'
import type { ScheduledTask, ScheduledTaskRunRecord } from '../../../../shared/scheduled-tasks'

const STATUS_LABEL: Record<ScheduledTask['recentRuns'][number]['status'], string> = {
  running: 'Running',
  completed: 'Completed',
  blocked: 'Needs attention',
  failed: 'Failed',
  cancelled: 'Cancelled'
}

const BLOCKED_REASON_LABEL: Record<NonNullable<ScheduledTaskRunRecord['blockedReason']>, string> = {
  'waiting-for-user': 'Waiting for your response',
  'waiting-permission': 'Waiting for permission',
  'waiting-plan-approval': 'Waiting for plan approval'
}
export const SomaScheduledRunHistory = ({
  task,
  onOpenRun
}: Readonly<{
  task: ScheduledTask
  onOpenRun?: (run: ScheduledTaskRunRecord) => void
}>): React.JSX.Element | null => {
  const { t } = useTranslation()
  const formatDate = useDateTimeFormat()
  const runs = task.recentRuns ?? []
  if (runs.length === 0) return null
  return (
    <details className="mt-3 rounded-lg border border-border-300/50 bg-bg-100/40 px-3 py-2">
      <summary className="cursor-pointer text-xs font-medium text-text-200">
        {t('Recent runs')} ({runs.length})
      </summary>
      <ul className="mt-2 space-y-1.5">
        {runs.map((run, index) => (
          <li
            key={run.runId ?? String(run.startedAt) + '-' + index}
            className="text-xs leading-5 text-text-300"
          >
            <span className="font-medium text-text-200">{t(STATUS_LABEL[run.status])}</span>
            <span className="ml-2">{formatDate(run.startedAt, 'dateTime')}</span>
            {run.blockedReason ? (
              <span className="ml-2 rounded-full bg-status-warning/15 px-1.5 py-0.5 text-xs text-status-warning">
                {t(BLOCKED_REASON_LABEL[run.blockedReason])}
              </span>
            ) : null}
            {run.missed ? (
              <span className="ml-2 rounded-full bg-status-warning/15 px-1.5 py-0.5 text-xs text-status-warning">
                {t('Caught up after launch')}
              </span>
            ) : null}
            {run.missed && run.scheduledAt !== undefined ? (
              <span className="ml-2 text-text-300">
                {t('Scheduled for {{time}}', {
                  time: formatDate(run.scheduledAt, 'dateTime')
                })}
              </span>
            ) : null}
            {run.retryScheduled ? (
              <span className="ml-2 rounded-full bg-bg-200/70 px-1.5 py-0.5 text-xs text-text-200">
                {t('Retry scheduled')}
              </span>
            ) : null}
            {run.error ? (
              <span className="mt-0.5 block text-status-failure/90">{run.error}</span>
            ) : null}
            {run.summary ? (
              <span className="mt-0.5 block whitespace-pre-wrap text-text-200/90">
                {run.summary}
              </span>
            ) : null}
            {run.outputFiles?.length ? (
              <span className="mt-1 block text-text-300">
                <span className="font-medium text-text-200">{t('Output files')}: </span>
                {run.outputFiles.map((file) => file.name).join(', ')}
              </span>
            ) : null}
            {run.artifacts?.length ? (
              <span className="mt-1 block text-text-300">
                <span className="font-medium text-text-200">{t('Artifacts')}: </span>
                {run.artifacts.map((artifact) => artifact.name).join(', ')}
              </span>
            ) : null}
            {run.logEvidence ? (
              <details className="mt-1 rounded-md border border-border-300/40 bg-bg-000/40 px-2 py-1">
                <summary className="cursor-pointer font-medium text-text-200">
                  {t('Log evidence')}
                </summary>
                <div className="mt-1 space-y-1.5">
                  {run.logEvidence.stdout ? (
                    <div>
                      <span className="block font-medium text-text-200">{t('Stdout')}</span>
                      <pre className="mt-0.5 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-bg-100/60 p-1.5 text-xs text-text-300">
                        {run.logEvidence.stdout}
                      </pre>
                    </div>
                  ) : null}
                  {run.logEvidence.stderr ? (
                    <div>
                      <span className="block font-medium text-text-200">{t('Stderr')}</span>
                      <pre className="mt-0.5 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-bg-100/60 p-1.5 text-xs text-text-300">
                        {run.logEvidence.stderr}
                      </pre>
                    </div>
                  ) : null}
                  {run.logEvidence.traceback ? (
                    <div>
                      <span className="block font-medium text-text-200">{t('Traceback')}</span>
                      <pre className="mt-0.5 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-bg-100/60 p-1.5 text-xs text-text-300">
                        {run.logEvidence.traceback}
                      </pre>
                    </div>
                  ) : null}
                  {run.logEvidence.truncated ? (
                    <span className="block text-text-300">{t('Log evidence was truncated.')}</span>
                  ) : null}
                </div>
              </details>
            ) : null}
            {run.sessionId && onOpenRun ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="mt-1"
                onClick={() => onOpenRun(run)}
              >
                <ExternalLink className="size-3" aria-hidden="true" />
                {t('Open run')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  )
}
