import {
  Archive,
  FolderOpen,
  HardDriveDownload,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
  X
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { InlineNotice } from '@/components/ui/inline-notice'
import {
  dialogBodyClassName,
  dialogCancelButtonClassName,
  dialogCloseButtonClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import * as AlertDialog from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useDateTimeFormat } from '@/hooks/useDateTimeFormat'
import { cn } from '@/lib/utils'
import type { BackupArchiveSummary, BackupStatus } from '../../../../shared/backup'
import { SettingsRow, SettingsSection, SettingsToggle } from './SettingsLayout'

const formatBytes = (bytes: number): string => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let index = 0
  while (value >= 1000 && index < units.length - 1) {
    value /= 1000
    index += 1
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

const kindLabel = (kind: BackupArchiveSummary['kind']): string => {
  if (kind === 'automatic') return 'Automatic'
  if (kind === 'pre-restore') return 'Before restore'
  return 'Manual'
}

const BackupSettingsSection = (): React.JSX.Element => {
  const { t } = useTranslation()
  const { t: tCommon } = useTranslation()
  const formatDate = useDateTimeFormat()
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | undefined>()
  const [restoreTarget, setRestoreTarget] = useState<BackupArchiveSummary | null>(null)

  const load = useCallback(async (): Promise<void> => {
    try {
      setStatus(await window.api.storage.getBackupStatus())
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    let active = true
    void Promise.resolve()
      .then(() => window.api.storage.getBackupStatus())
      .then((result) => {
        if (!active) return
        setStatus(result)
        setLoadError(false)
      })
      .catch(() => {
        if (active) setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [])

  const runAction = async (operation: () => Promise<void>): Promise<void> => {
    if (busy) return
    setBusy(true)
    setActionError(undefined)
    try {
      await operation()
    } catch {
      setActionError(t('Could not update backups. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const toggleEnabled = (): void => {
    if (!status) return
    void runAction(async () => {
      const result = await window.api.storage.setBackupEnabled(!status.enabled)
      setStatus(result.status)
      if (!result.ok) setActionError(result.error)
    })
  }

  const changeDirectory = (): void => {
    void runAction(async () => {
      const picked = await window.api.storage.pickBackupDirectory()
      if (!picked) return
      const result = await window.api.storage.setBackupDirectory(picked)
      setStatus(result.status)
      if (!result.ok) setActionError(result.error)
    })
  }

  const runBackup = (): void => {
    void runAction(async () => {
      const result = await window.api.storage.runBackup()
      setStatus(result.status)
      if (!result.ok) setActionError(result.error)
    })
  }

  const revealDirectory = (): void => {
    void runAction(async () => {
      const result = await window.api.storage.revealBackupDirectory()
      if (!result.revealed) setActionError(result.error ?? t('Could not open the backup folder.'))
    })
  }

  const restore = (): void => {
    if (!restoreTarget) return
    const target = restoreTarget
    setRestoreTarget(null)
    void runAction(async () => {
      const result = await window.api.storage.restoreBackup({
        id: target.id,
        confirmation: 'RESTORE_MY_SOMA_DATA'
      })
      if (!result.ok) setActionError(result.error)
    })
  }

  return (
    <SettingsSection
      data-settings-anchor="storage.backups"
      title={t('Automatic backups')}
      description={t(
        'Keep a local copy of projects, sessions, research files, settings, and custom skills. Backups stay on this device unless you move the folder.'
      )}
      aria-label={t('Automatic backups')}
      className="border-t border-border pt-5"
    >
      {loadError ? (
        <InlineNotice level="error" role="alert" className="mb-3">
          <span>{t('Could not load backup settings.')}</span>{' '}
          <button type="button" className="underline" onClick={() => void load()}>
            {t('Retry')}
          </button>
        </InlineNotice>
      ) : null}
      {!status ? (
        <div
          className="flex min-h-20 items-center gap-2 text-sm text-muted-foreground"
          role="status"
        >
          <LoaderCircle
            className="size-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          {t('Loading backup settings…')}
        </div>
      ) : (
        <div className="space-y-3">
          <SettingsRow
            label={t('Back up automatically')}
            description={t(
              'Runs once a day and catches up after startup. Failed backups do not block Soma from opening.'
            )}
          >
            <SettingsToggle
              enabled={status.enabled}
              onToggle={toggleEnabled}
              disabled={busy}
              aria-label={t('Back up automatically')}
            />
          </SettingsRow>

          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">
                  {status.lastSuccessAt
                    ? t('Last backup: {{date}}', {
                        date: formatDate(status.lastSuccessAt, 'dateTime')
                      })
                    : t('No completed backup yet')}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {status.enabled && status.nextBackupAt
                    ? t('Next automatic backup: {{date}}', {
                        date: formatDate(status.nextBackupAt, 'dateTime')
                      })
                    : t('Automatic backups are off.')}
                </p>
              </div>
            </div>
            <p className="mt-2 break-all font-mono text-xs text-muted-foreground">
              {status.directory}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={changeDirectory}>
                <FolderOpen className="size-4" aria-hidden="true" />
                {t('Change backup folder')}
              </Button>
              <Button type="button" variant="outline" disabled={busy} onClick={revealDirectory}>
                {t('Open folder')}
              </Button>
              <Button type="button" disabled={busy} onClick={runBackup}>
                {busy ? (
                  <LoaderCircle
                    className="size-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <HardDriveDownload className="size-4" aria-hidden="true" />
                )}
                {t('Back up now')}
              </Button>
            </div>
            {status.warning === 'overdue' ? (
              <InlineNotice level="warning" className="mt-3" role="status">
                {t(
                  'The last successful backup is more than 48 hours old. Check the backup folder and run one now.'
                )}
              </InlineNotice>
            ) : null}
            {status.warning === 'failed' && status.lastError ? (
              <InlineNotice level="error" className="mt-3" role="alert">
                {t('The last backup did not finish: {{error}}', { error: status.lastError })}
              </InlineNotice>
            ) : null}
            {status.warning === 'directory-unavailable' ? (
              <InlineNotice level="warning" className="mt-3" role="status">
                {t('The backup folder is unavailable. Reconnect it or choose another folder.')}
              </InlineNotice>
            ) : null}
            {actionError ? (
              <InlineNotice level="error" className="mt-3" role="alert">
                {actionError}
              </InlineNotice>
            ) : null}
          </div>

          <div>
            <div className="mb-2 flex items-center gap-2">
              <Archive className="size-4 text-muted-foreground" aria-hidden="true" />
              <h4 className="text-sm font-medium text-foreground">{t('Recent backups')}</h4>
            </div>
            {status.archives.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('No backups yet.')}</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {status.archives.slice(0, 6).map((archive) => (
                  <li key={archive.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-foreground">
                        {formatDate(archive.createdAt, 'dateTime')}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {t(kindLabel(archive.kind))}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t('{{count}} files · {{size}}', {
                          count: archive.fileCount,
                          size: formatBytes(archive.sizeBytes),
                          defaultValue_one: '{{count}} file · {{size}}'
                        })}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy || status.pendingRestore}
                      onClick={() => setRestoreTarget(archive)}
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      {t('Restore')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {t(
                'Soma keeps the 7 newest daily backups and one backup from each of the last 4 weeks. Runtime environments, local model files, and rebuildable caches are not included.'
              )}
            </p>
          </div>
        </div>
      )}

      <AlertDialog.Root
        open={restoreTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRestoreTarget(null)
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className={dialogOverlayClassName} />
          <AlertDialog.Content
            className={dialogPanelClassName('w-[min(460px,calc(100vw-2rem))] p-0')}
          >
            <div className={dialogHeaderClassName}>
              <div className="min-w-0">
                <AlertDialog.Title className={dialogTitleClassName}>
                  {t('Restore this backup?')}
                </AlertDialog.Title>
              </div>
              <AlertDialog.Cancel asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={tCommon('Cancel')}
                  className={dialogCloseButtonClassName}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </AlertDialog.Cancel>
            </div>
            <div className={dialogBodyClassName}>
              <p className="text-sm text-foreground">
                {restoreTarget ? formatDate(restoreTarget.createdAt, 'dateTime') : ''}
              </p>
              <AlertDialog.Description className={cn(dialogDescriptionClassName, 'mt-3')}>
                {t(
                  'Soma will save a safety copy of the current data, then restore this backup for the next start. Active research work must be stopped; the app will restart.'
                )}
              </AlertDialog.Description>
              <div className="mt-3 flex items-start gap-2 rounded-md border border-status-warning-foreground/30 bg-status-warning-surface/5 p-2.5 text-xs text-muted-foreground">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  {t(
                    'Changes made after this backup will be replaced. The previous data folder and settings are kept as safety copies.'
                  )}
                </span>
              </div>
            </div>
            <div className={dialogFooterClassName}>
              <AlertDialog.Cancel asChild>
                <Button type="button" variant="ghost" className={dialogCancelButtonClassName}>
                  {tCommon('Cancel')}
                </Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button type="button" onClick={restore}>
                  {t('Restore and restart')}
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </SettingsSection>
  )
}

export { BackupSettingsSection }
