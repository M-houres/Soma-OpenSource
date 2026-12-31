import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { InlineNotice } from '@/components/ui/inline-notice'
import type {
  EvidenceIntegrityRepairResult,
  EvidenceIntegrityReport
} from '../../../../shared/storage'
import { SettingsSection } from './SettingsLayout'

const formatBytes = (bytes: number): string => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1000 && unitIndex < units.length - 1) {
    value /= 1000
    unitIndex += 1
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

const IDLE_ERROR = 'EVIDENCE_REPAIR_REQUIRES_IDLE'

const Metric = ({ label, value }: { label: string; value: string }): React.JSX.Element => (
  <div className="flex items-baseline justify-between gap-4 border-b border-border/50 py-1.5 last:border-b-0">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="font-mono text-sm tabular-nums text-foreground">{value}</dd>
  </div>
)

// Evidence integrity is a maintenance surface, not a live dashboard: scanning hashes every
// unlinked candidate, so it runs only when the user asks and never on panel mount.
export const EvidenceIntegritySection = (): React.JSX.Element => {
  const { t } = useTranslation()
  const [report, setReport] = useState<EvidenceIntegrityReport | null>(null)
  const [repair, setRepair] = useState<EvidenceIntegrityRepairResult | null>(null)
  const [busy, setBusy] = useState<'scan' | 'repair' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const isIdleError = (cause: unknown): boolean =>
    cause instanceof Error && cause.message.includes(IDLE_ERROR)

  const scan = async (): Promise<void> => {
    setBusy('scan')
    setError(null)
    setRepair(null)
    try {
      setReport(await window.api.storage.inspectEvidenceIntegrity())
    } catch (cause) {
      setError(
        isIdleError(cause)
          ? t('Stop running Notebook runs before repairing evidence links.')
          : t('Could not check evidence integrity.')
      )
    } finally {
      setBusy(null)
    }
  }

  const repairLinks = async (): Promise<void> => {
    setBusy('repair')
    setError(null)
    try {
      setRepair(await window.api.storage.repairEvidenceIntegrity())
      setReport(await window.api.storage.inspectEvidenceIntegrity())
    } catch (cause) {
      setError(
        isIdleError(cause)
          ? t('Stop running Notebook runs before repairing evidence links.')
          : t('Could not repair evidence links.')
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <SettingsSection
      data-settings-anchor="storage.evidence-integrity"
      title={t('Evidence integrity')}
      description={t(
        'Soma stores each execution-evidence file once and links it into every Run that used it. Copy-based backups and plain folder copies turn those links into full copies. Check here, then repair links whose checksum still matches.'
      )}
      action={
        <Button variant="outline" size="sm" onClick={() => void scan()} disabled={busy !== null}>
          {busy === 'scan' ? t('Checking…') : t('Check evidence')}
        </Button>
      }
    >
      {error ? <InlineNotice level="error">{error}</InlineNotice> : null}

      {report ? (
        <dl className="mt-4 rounded-lg border border-border bg-muted/40 px-4 py-2">
          <Metric label={t('Evidence size')} value={formatBytes(report.canonicalBytes)} />
          <Metric label={t('Linked entries')} value={String(report.healthyLinks)} />
          <Metric label={t('Repairable entries')} value={String(report.repairableEntries)} />
          <Metric label={t('Reclaimable space')} value={formatBytes(report.reclaimableBytes)} />
          {report.issues.some((issue) => issue.kind === 'checksum-mismatch') ? (
            <Metric
              label={t('Damaged entries')}
              value={String(
                report.issues.filter((issue) => issue.kind === 'checksum-mismatch').length
              )}
            />
          ) : null}
          <Metric
            label={t('Partial evidence (last 30 days)')}
            value={String(report.recentRuns.incompleteRuns)}
          />
          <Metric
            label={t('Evidence capture failures (last 30 days)')}
            value={String(report.recentRuns.captureFailureRuns)}
          />
          <Metric
            label={t('Stopped by the evidence budget')}
            value={String(report.recentRuns.budgetExceededRuns)}
          />
        </dl>
      ) : null}

      {report ? (
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          {t(
            'Partial coverage is expected when a Run reads files through a subprocess: Soma cannot observe those reads. It does not mean an output is missing. Capture failures are the cases Soma itself failed to record.'
          )}
        </p>
      ) : null}

      {report && report.truncated ? (
        <InlineNotice level="warning" className="mt-3">
          {t('The scan stopped early. Results cover part of the evidence store.')}
        </InlineNotice>
      ) : null}

      {report && report.repairableEntries > 0 ? (
        <InlineNotice level="warning" className="mt-3">
          {t(
            'Some evidence entries are full copies instead of links. Repairing re-links verified files and frees the duplicate space. It requires no running Notebook tasks.'
          )}
        </InlineNotice>
      ) : null}

      {report && report.repairableEntries === 0 && report.issues.length === 0 ? (
        <InlineNotice level="success" className="mt-3">
          {t('Evidence links are healthy.')}
        </InlineNotice>
      ) : null}

      {report && report.recentRuns.budgetExceededRuns > 0 ? (
        <InlineNotice level="warning" className="mt-3">
          {t(
            'Some recent Runs reached the per-project evidence budget, so their file evidence is incomplete. Nothing was deleted; the budget only stops new captures.'
          )}
        </InlineNotice>
      ) : null}

      {report && report.recentRuns.captureFailureRuns > report.recentRuns.budgetExceededRuns ? (
        <InlineNotice level="warning" className="mt-3">
          {t(
            'Some recent Runs failed to record evidence. The files they produced are intact; only the recorded evidence is incomplete. Open the Run to see which capture step stopped.'
          )}
        </InlineNotice>
      ) : null}

      {repair ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {t('Re-linked')}: <span className="font-mono tabular-nums">{repair.repairedEntries}</span>
          {' · '}
          {t('Reclaimed')}:{' '}
          <span className="font-mono tabular-nums">{formatBytes(repair.reclaimedBytes)}</span>
          {repair.failed > 0 ? (
            <>
              {' · '}
              {t('Skipped')}:{' '}
              <span className="font-mono tabular-nums">{repair.skipped.length}</span>
            </>
          ) : null}
        </p>
      ) : null}

      {report && report.repairableEntries > 0 ? (
        <Button
          className="mt-3"
          size="sm"
          onClick={() => void repairLinks()}
          disabled={busy !== null}
        >
          {busy === 'repair' ? t('Repairing…') : t('Repair evidence links')}
        </Button>
      ) : null}
    </SettingsSection>
  )
}
