import { ErrorNotice } from '@/components/error-notice'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DownloadProgressLine } from '@/components/DownloadProgressLine'
import type { ProvisionUiState } from '@/lib/notebook-provisioning'

type ProvisionErrorUi = Extract<ProvisionUiState, { kind: 'error' }>

const provisionErrorKey = (ui: ProvisionErrorUi): string =>
  JSON.stringify([ui.message, ui.scope ?? null, ui.sessionId ?? null, ui.recoveryBlocked ?? false])

// Keep diagnostics available without making the technical payload the global announcement.
// Stable failure content preserves dismissal across status refreshes; a changed failure or a
// non-error transition mounts a fresh notice.
const EnvironmentErrorBanner = ({
  ui,
  onRetry,
  onOpenRuntimes,
  onResetRecovery,
  statusError
}: {
  ui: ProvisionErrorUi
  onRetry?: () => void | Promise<void>
  onOpenRuntimes?: () => void
  onResetRecovery?: () => void | Promise<void>
  statusError?: string
}): React.JSX.Element | null => {
  const { t } = useTranslation()
  const [dismissed, setDismissed] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const retryInFlight = useRef(false)
  if (dismissed) return null

  const recoveryBlocked = ui.recoveryBlocked
  // Writes are the first thing to fail when the system drive fills up, and the raw ENOSPC text is not
  // something a reader can act on. Name the real cause and the one step that fixes it.
  const diskFull = /ENOSPC|no space left on device/i.test(ui.message ?? '')
  const preflightBlocked = /INSUFFICIENT_DISK_SPACE/i.test(ui.message ?? '')
  const runtimeMissing = /micromamba was not found|notebook runtime is unavailable/i.test(
    ui.message ?? ''
  )
  // An archive-unconfirmed interruption cannot be cleared by Recheck. The only safe path is an
  // explicit reset of the app-managed environment, so offer that action directly instead of sending
  // the user to a Recheck button that will keep reporting the same block.
  const canReset = recoveryBlocked && onResetRecovery !== undefined
  const opensSettings = recoveryBlocked && !canReset ? onOpenRuntimes : undefined
  const onAction = canReset ? onResetRecovery : (opensSettings ?? onRetry)
  const runAction = async (): Promise<void> => {
    if (!onAction || retryInFlight.current) return
    if (opensSettings) {
      opensSettings()
      return
    }
    retryInFlight.current = true
    setRetrying(true)
    try {
      await onAction()
    } catch {
      // The recovery owner keeps the failure available; dismissal never changes its state.
    } finally {
      retryInFlight.current = false
      setRetrying(false)
    }
  }

  return (
    <div
      data-testid="env-status-banner"
      data-bottom-notice
      className="pointer-events-auto fixed right-3 bottom-3 z-toast w-[min(420px,calc(100vw-24px))] rounded-2xl bg-card text-left shadow-dialog"
    >
      <ErrorNotice
        role="alert"
        title={
          statusError
            ? t('Could not re-check runtimes.')
            : recoveryBlocked
              ? t('Runtime recovery blocked')
              : runtimeMissing
                ? t('Notebook environment unavailable')
                : t('Environment update failed')
        }
        description={
          recoveryBlocked
            ? canReset
              ? t(
                  'Preparation was interrupted, so Soma locked this analysis environment. Reset it to rebuild; your projects and literature are not affected.'
                )
              : t(
                  'Use Recheck to retry safe recovery. Only confirmed stopped operations can be reconciled; permissions and repair requirements remain in force.'
                )
            : preflightBlocked
              ? t(
                  'This computer needs more free disk space before Soma can prepare the analysis environment. Free up some space on the system drive, then retry.'
                )
              : diskFull
                ? t(
                    'Not enough disk space. Free space on the system drive, then retry. Downloaded parts are kept.'
                  )
                : runtimeMissing
                  ? t(
                      'The notebook runtime could not start because its package manager is missing. Open Settings to repair the runtime, then retry.'
                    )
                  : t(
                      'The Notebook environment needs attention. You can continue using other features.'
                    )
        }
        className="[&_pre]:max-h-40 [&_pre]:overflow-y-auto"
        errorCode={ui.message}
        diagnosticsLabel={t('Diagnostics')}
        secondaryButton={
          onOpenRuntimes && (!recoveryBlocked || canReset)
            ? { label: t('Open Settings'), onClick: onOpenRuntimes }
            : undefined
        }
        dismissButton={{
          label: t('Close'),
          onClick: () => setDismissed(true),
          testId: 'env-status-banner-dismiss'
        }}
        primaryButton={
          onAction
            ? {
                label: recoveryBlocked
                  ? canReset
                    ? t('Reset runtime')
                    : onOpenRuntimes
                      ? t('Open Settings')
                      : t('Recheck')
                  : t('Retry'),
                onClick: runAction,
                loading: retrying,
                testId: 'env-status-banner-retry'
              }
            : undefined
        }
      />
    </div>
  )
}

// Bottom-right notice for the launch-time upgrade gate (spec §6.2). First-run python preparation
// is surfaced by the onboarding step and the notebook pane gate instead, so this banner only shows for
// an in-progress background upgrade or a blocking failure — never for the initial python bootstrap.
// It overlays content instead of taking layout space: the pages below are h-screen with
// overflow-hidden, so an in-flow banner would push their bottom edge (the composer toolbar) out of
// the viewport and clip it (issue #244).
const EnvStatusBanner = ({
  ui,
  onRetry,
  onOpenRuntimes,
  onResetRecovery,
  statusError
}: {
  ui: ProvisionUiState
  onRetry?: () => void | Promise<void>
  onOpenRuntimes?: () => void
  onResetRecovery?: () => void | Promise<void>
  statusError?: string
}): React.JSX.Element | null => {
  const { t } = useTranslation()
  const previousKindRef = useRef<ProvisionUiState['kind'] | undefined>(undefined)
  const [announceReady, setAnnounceReady] = useState(false)
  useLayoutEffect(() => {
    const nextAnnounceReady = previousKindRef.current === 'preparing' && ui.kind === 'ready'
    setAnnounceReady((current) => (current === nextAnnounceReady ? current : nextAnnounceReady))
    previousKindRef.current = ui.kind
  }, [ui.kind])
  const show = (ui.kind === 'preparing' && ui.scope === 'upgrade') || ui.kind === 'error'
  const readyAnnouncement = (
    <span
      className="sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="env-status-ready-announcement"
    >
      {announceReady ? t('Notebook environment ready') : ''}
    </span>
  )
  if (!show) return readyAnnouncement

  if (ui.kind === 'error') {
    return (
      <>
        {readyAnnouncement}
        <EnvironmentErrorBanner
          key={JSON.stringify([provisionErrorKey(ui), Boolean(statusError)])}
          ui={ui}
          onRetry={onRetry}
          onOpenRuntimes={onOpenRuntimes}
          onResetRecovery={onResetRecovery}
          statusError={statusError}
        />
      </>
    )
  }

  // Preparing is a compact single-line pill; errors use the wider EnvironmentErrorBanner card.
  return (
    <>
      {readyAnnouncement}
      <div
        data-testid="env-status-banner"
        data-bottom-notice
        role="status"
        aria-live="polite"
        className="pointer-events-auto fixed right-3 bottom-3 z-toast flex w-[min(420px,calc(100vw-24px))] items-center justify-center gap-2 rounded-3xl border border-border bg-card px-4 py-2 text-center text-xs text-foreground shadow-dialog"
      >
        {ui.download ? (
          // Task 8: keep the existing overall provision phase text (with its percent), and render the
          // shared DownloadProgressLine (speed/ETA + resume bar) BELOW it — not a second overall bar.
          <div className="flex min-w-56 flex-col text-left">
            <span>
              {t('Updating the notebook environment… {{percent}}%', {
                percent: Math.round(ui.progress * 100)
              })}
            </span>
            <DownloadProgressLine progress={ui.download} />
          </div>
        ) : (
          <span>
            {t('Updating the notebook environment… {{percent}}%', {
              percent: Math.round(ui.progress * 100)
            })}
          </span>
        )}
      </div>
    </>
  )
}

export { EnvStatusBanner }
