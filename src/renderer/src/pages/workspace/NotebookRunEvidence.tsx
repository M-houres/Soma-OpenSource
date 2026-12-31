import { useTranslation } from 'react-i18next'
import type { NotebookRunRecord } from '../../../../shared/notebook'
import { formatBytes } from '../../../../shared/update'
import { formatDuration } from '../../components/remote-job-badge-utils'

const signedBytes = (bytes: number): string =>
  `${bytes >= 0 ? '+' : '−'}${formatBytes(Math.abs(bytes))}`

const durationLabel = (ms: number): string =>
  ms < 1_000 ? `${Math.round(ms)}ms` : formatDuration(ms)

// Show only evidence saved with this Run. Never substitute today's interpreter or package inventory.
export const NotebookRunEvidence = ({
  run,
  showEnvironmentCaptureWarning = true
}: {
  run: NotebookRunRecord
  showEnvironmentCaptureWarning?: boolean
}): React.JSX.Element => {
  const { t } = useTranslation()
  const target = run.frozenRuntimeTarget
  const capture = run.environmentCapture
  const usage = run.resourceUsage
  const coverageLabel =
    usage?.coverage === 'complete'
      ? t('Complete sample')
      : usage?.coverage === 'partial'
        ? t('Partial sample')
        : usage
          ? t('Not sampled')
          : undefined
  const resourceMetrics = usage
    ? [
        usage.peakProcessTreeRssBytes !== undefined
          ? `${t('Peak memory (process tree)')}: ${formatBytes(usage.peakProcessTreeRssBytes)}`
          : usage.peakRssBytes !== undefined
            ? `${t('Peak memory (process tree)')}: ${formatBytes(usage.peakRssBytes)}`
            : undefined,
        usage.peakCpuPercent !== undefined
          ? `${t('Peak CPU')}: ${Math.round(usage.peakCpuPercent)}%`
          : undefined,
        usage.cpuTimeMs !== undefined
          ? `${t('CPU time')}: ${durationLabel(usage.cpuTimeMs)}`
          : undefined,
        usage.diskDeltaBytes !== undefined
          ? `${t('Disk change')}: ${signedBytes(usage.diskDeltaBytes)}`
          : undefined,
        `${t('Duration')}: ${durationLabel(usage.durationMs)}`
      ].filter((metric): metric is string => metric !== undefined)
    : []
  return (
    <details className="mt-2 text-xs text-text-300" data-testid="notebook-run-evidence">
      <summary className="cursor-pointer">{t('Execution evidence')}</summary>
      <p className="mt-1">
        {t(
          'These are saved execution facts. Executing code again uses the currently selected environment; exact reproduction is not guaranteed.'
        )}
      </p>
      <code className="block break-all">{run.runId}</code>
      {target ? (
        <code className="block break-all">
          {target.runtimeId ?? target.environment}
          {target.interpreterPath ? ` · ${target.interpreterPath}` : ''}
        </code>
      ) : null}
      {run.environmentManifestChecksum ? (
        <code className="block break-all">{run.environmentManifestChecksum}</code>
      ) : null}
      {usage ? (
        <div className="mt-1" data-testid="notebook-run-resource-usage">
          <p>
            {t('Resource usage')} · {coverageLabel}
          </p>
          <p>{resourceMetrics.join(' · ')}</p>
        </div>
      ) : null}
      {showEnvironmentCaptureWarning && (!capture || capture.state !== 'available') ? (
        <p>
          {t(
            'Environment evidence is incomplete or unavailable. Current packages cannot fill historical gaps.'
          )}
        </p>
      ) : null}
      {run.environmentManifest ? (
        <>
          <p>
            {t('Packages')} · {Math.min(100, run.environmentManifest.packages.length)} /{' '}
            {run.environmentManifest.packages.length}
          </p>
          {run.environmentManifest.packages.slice(0, 100).map((pkg, index) => (
            <code key={index} className="block break-all">
              {pkg.name} · {pkg.version}
            </code>
          ))}
        </>
      ) : null}
      {run.kernelEpochId ? <code className="block break-all">{run.kernelEpochId}</code> : null}
      {run.helperEvidenceStatus?.state === 'incomplete' ? (
        <p>{t('Loaded helper evidence is incomplete.')}</p>
      ) : null}
      {run.helperModules?.map((helper) => (
        <code key={helper.helperId} className="block break-all">
          {helper.helperId} · {helper.sourceDigest}
        </code>
      ))}
    </details>
  )
}
