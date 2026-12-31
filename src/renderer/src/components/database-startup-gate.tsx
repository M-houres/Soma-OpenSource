import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CircleArrowUp,
  Cpu,
  FileText,
  Lock,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldX,
  Unplug,
  type LucideIcon
} from 'lucide-react'

import { ErrorNotice, type ErrorNoticeTone } from '@/components/error-notice'
import { DiagnosticDetails } from '@/components/diagnostic-details'
import { OpenScienceLogoLoader } from '@/components/OpenScienceLogoLoader'
import { StartupIssueDialog } from '@/components/startup-issue-dialog'
import * as AlertDialog from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  dialogBodyClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import type {
  DatabaseStartupErrorCode,
  DatabaseStartupState
} from '../../../shared/database-startup'

type DatabaseStartupGateProps = { children: ReactNode }

const UNAVAILABLE_STARTUP_MESSAGE = 'Soma could not finish checking its database.'

const STARTUP_SLOW_THRESHOLD_MS = 60_000
const STARTUP_HARD_TIMEOUT_MS = 120_000
// A migration writes the user's database and can legitimately take longer than service startup.
// It still needs a bounded failure state: an indefinite spinner is not recoverable.
const MIGRATION_HARD_TIMEOUT_MS = 300_000

const unavailableStartupState: DatabaseStartupState = {
  phase: 'blocked',
  error: {
    code: 'database_startup_unavailable',
    message: UNAVAILABLE_STARTUP_MESSAGE,
    retryable: true
  }
}

const applyUnavailableStartupFallback = (current: DatabaseStartupState): DatabaseStartupState =>
  current.phase === 'checking' ? unavailableStartupState : current

const restoreUnavailableUnlessReady = (current: DatabaseStartupState): DatabaseStartupState =>
  current.phase === 'ready' ? current : unavailableStartupState

// Per-error-code presentation: semantic tone, icon, and the self-help guidance block. Copy lives
// here as English source text; the catalogs translate it by exact-match key (see AGENTS.md i18n).
type BlockedGuidance = {
  tone: ErrorNoticeTone
  icon: LucideIcon
  why: string
  how: string
}

const BLOCKED_GUIDANCE: Partial<Record<DatabaseStartupErrorCode, BlockedGuidance>> = {
  database_newer_than_app: {
    tone: 'teal',
    icon: CircleArrowUp,
    why: "This data folder was last written by a newer release. Older builds can't safely read its newer format.",
    how: 'Update Soma to the latest version, then relaunch. Your data is intact and will open in the newer version.'
  },
  database_history_invalid: {
    tone: 'red',
    icon: ShieldX,
    why: "This data folder was written by a different Soma build. Its migration record includes steps this version doesn't recognize, so Soma stopped before changing any of your data.",
    how: "Don't delete or rename the database. Copy your whole data folder somewhere safe first. Then either open the Soma build that created it, or restore the backup you made before switching builds. If you're unsure, send the error code and migration ID to support."
  },
  database_validation_failed: {
    tone: 'red',
    icon: ShieldAlert,
    why: "Part of the stored data doesn't match the structure this version requires — usually left behind by an interrupted update.",
    how: "Make sure you're on the latest version and relaunch. If it persists, create an issue below with the error code."
  },
  database_runtime_unavailable: {
    tone: 'red',
    icon: Cpu,
    why: 'The database engine bundled with this app failed to load — the installation is usually incomplete or damaged.',
    how: "Reinstall Soma. Your data folder is stored separately and won't be touched."
  },
  database_open_failed: {
    tone: 'amber',
    icon: Lock,
    why: "The database file couldn't be opened — it's often locked by another copy of the app, a full disk, or a read-only location.",
    how: 'Quit other copies of Soma, check free disk space and folder permissions, then retry.'
  },
  database_migration_failed: {
    tone: 'amber',
    icon: RefreshCw,
    why: 'A database update was interrupted — usually by a full disk, a locked file, or a permissions issue. Your existing data was not reset.',
    how: 'Free up disk space and close other copies of the app, then retry — the update resumes safely from where it stopped.'
  },
  database_startup_unavailable: {
    tone: 'amber',
    icon: Unplug,
    why: "The background service that owns the database didn't respond in time — this is usually transient.",
    how: 'Retry. If it keeps happening, fully quit Soma and start it again.'
  }
}

const DatabaseStartupGate = ({ children }: DatabaseStartupGateProps): React.JSX.Element => {
  const { t } = useTranslation()
  const databaseStartup = (window.api as Partial<Window['api']> | undefined)?.databaseStartup
  const logs = (window.api as Partial<Window['api']> | undefined)?.logs
  const [state, setState] = useState<DatabaseStartupState>(
    databaseStartup ? { phase: 'checking' } : { phase: 'ready' }
  )
  const [retrying, setRetrying] = useState(false)
  const [issueDraftOpen, setIssueDraftOpen] = useState(false)
  const [showSlowStartup, setShowSlowStartup] = useState(false)
  const [openingLogs, setOpeningLogs] = useState(false)
  const [logOpenFailed, setLogOpenFailed] = useState(false)
  const [recoveryConfirmOpen, setRecoveryConfirmOpen] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [recoveryError, setRecoveryError] = useState<string | undefined>(undefined)
  const startupStartedAt = useRef<number | undefined>(undefined)
  const previousPhase = useRef<DatabaseStartupState['phase']>(state.phase)
  const subscription = useRef<{ events: number } | null>(null)

  useEffect(() => {
    if (state.phase === 'blocked') {
      startupStartedAt.current = undefined
      return
    }
    if (state.phase === 'ready') return
    startupStartedAt.current ??= Date.now()
    const remaining = STARTUP_SLOW_THRESHOLD_MS - (Date.now() - startupStartedAt.current)
    const timer = window.setTimeout(() => setShowSlowStartup(true), Math.max(0, remaining))
    const hardTimeout =
      state.phase === 'migrating' ? MIGRATION_HARD_TIMEOUT_MS : STARTUP_HARD_TIMEOUT_MS
    const remainingHard = hardTimeout - (Date.now() - startupStartedAt.current)
    const hardTimer = window.setTimeout(
      () => {
        // Own the state from here on: a slow initial snapshot must not overwrite the fallback.
        if (subscription.current) subscription.current.events += 1
        setState((current) =>
          current.phase === 'ready' || current.phase === 'blocked'
            ? current
            : unavailableStartupState
        )
      },
      Math.max(0, remainingHard)
    )
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(hardTimer)
    }
  }, [state.phase])

  useEffect(() => {
    if (!databaseStartup) return
    const owner = { events: 0 }
    subscription.current = owner
    const unsubscribe = databaseStartup.onStateChanged((next) => {
      owner.events += 1
      if (subscription.current === owner) {
        if (previousPhase.current === 'blocked' && next.phase !== 'blocked') {
          startupStartedAt.current = undefined
          setShowSlowStartup(false)
        }
        previousPhase.current = next.phase
        setState(next)
      }
    })
    void databaseStartup
      .getState()
      .then((current) => {
        if (subscription.current === owner && owner.events === 0) {
          setState(current)
        }
      })
      .catch(() => {
        if (subscription.current === owner && owner.events === 0)
          setState(applyUnavailableStartupFallback)
      })
    return () => {
      if (subscription.current === owner) subscription.current = null
      unsubscribe()
    }
  }, [databaseStartup])

  if (state.phase === 'ready') return <>{children}</>

  const retry = (): void => {
    const owner = subscription.current
    if (!databaseStartup || !owner) return
    const events = owner.events
    startupStartedAt.current = undefined
    setShowSlowStartup(false)
    setRetrying(true)
    void databaseStartup
      .retry()
      .then((next) => {
        if (subscription.current === owner && owner.events === events) setState(next)
      })
      .catch(() => {
        if (subscription.current !== owner) return
        // A retry may publish checking before failing. Recover that pending attempt, but keep
        // newer starting/blocked/ready events authoritative over an obsolete rejection.
        setState(
          owner.events === events ? restoreUnavailableUnlessReady : applyUnavailableStartupFallback
        )
      })
      .finally(() => {
        if (subscription.current === owner) setRetrying(false)
      })
  }

  const openIssueDraft = (): void => {
    if (state.phase !== 'blocked') return
    setIssueDraftOpen(true)
  }

  const openLogs = (): void => {
    if (!logs || openingLogs) return
    setOpeningLogs(true)
    setLogOpenFailed(false)
    void logs
      .openFile()
      .then((result) => {
        if (!result.opened) setLogOpenFailed(true)
      })
      .catch(() => setLogOpenFailed(true))
      .finally(() => setOpeningLogs(false))
  }

  const recoverForeignDatabase = (): void => {
    const owner = subscription.current
    if (!databaseStartup || !owner || typeof databaseStartup.recoverForeignDatabase !== 'function')
      return
    const events = owner.events
    setRecovering(true)
    setRecoveryError(undefined)
    void databaseStartup
      .recoverForeignDatabase()
      .then((next) => {
        if (subscription.current === owner && owner.events === events) setState(next)
        setRecoveryConfirmOpen(false)
      })
      .catch(() => {
        if (subscription.current !== owner) return
        setRecoveryError(
          t(
            "Soma couldn't back up the database. Nothing was deleted. Check free disk space and folder permissions, then try again."
          )
        )
      })
      .finally(() => {
        if (subscription.current === owner) setRecovering(false)
      })
  }

  if (state.phase !== 'blocked') {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background px-6 text-foreground">
        <section className="flex w-full max-w-md flex-col items-center text-center">
          <div className="flex flex-col items-center gap-14">
            <OpenScienceLogoLoader />
            <span role="status" className="sr-only">
              {t('Starting Soma…')}
            </span>
          </div>
          {showSlowStartup ? (
            <div
              aria-live="polite"
              className="mt-8 w-full rounded-xl border border-border/80 bg-card/80 p-4 text-left shadow-sm"
            >
              <p className="text-sm font-medium text-foreground">
                {t('Soma is taking longer than expected')}
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {state.phase === 'migrating'
                  ? t('Keep Soma open while this finishes.')
                  : t(
                      'Soma is still preparing. Open the local log for details, or quit and reopen Soma if this keeps happening.'
                    )}
              </p>
              {logOpenFailed ? (
                <p role="alert" className="mt-2 text-xs leading-5 text-destructive">
                  {t(
                    "Soma couldn't open the log file. After startup, use Settings → General → Diagnostics."
                  )}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openLogs}
                  disabled={!logs || openingLogs}
                >
                  <FileText aria-hidden="true" />
                  {t('Open logs')}
                </Button>
                {state.phase !== 'migrating' ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void databaseStartup?.quit()}
                  >
                    <Power aria-hidden="true" />
                    {t('Quit', { context: 'verb', ns: 'common' })}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>
      </main>
    )
  }

  const { error } = state
  const guidance = BLOCKED_GUIDANCE[error.code]

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-background px-6"
      aria-live="polite"
    >
      <ErrorNotice
        fullPage
        icon={guidance?.icon}
        tone={guidance?.tone}
        title={t("Soma couldn't start")}
        description={t(error.message)}
        content={
          <DiagnosticDetails
            detail={[error.code, error.migrationId].filter(Boolean).join(' · ')}
            copyable
          />
        }
        help={
          guidance
            ? {
                whyLabel: t('Why this happened'),
                why: t(guidance.why),
                howLabel: t('How to fix'),
                how: t(guidance.how)
              }
            : undefined
        }
        issueLink={{
          label: t('View diagnostics'),
          tooltip: t('Save a local diagnostic copy for support.'),
          onClick: openIssueDraft
        }}
        secondaryButton={{
          label: t('Quit', { context: 'verb', ns: 'common' }),
          onClick: () => void databaseStartup?.quit()
        }}
        primaryButton={
          error.code === 'database_history_invalid' &&
          typeof databaseStartup?.recoverForeignDatabase === 'function'
            ? {
                label: recovering ? t('Preparing a new database…') : t('Start with a new database'),
                onClick: () => {
                  setRecoveryError(undefined)
                  setRecoveryConfirmOpen(true)
                },
                loading: recovering
              }
            : error.retryable
              ? {
                  label: retrying ? t('Retrying…') : t('Retry'),
                  onClick: retry,
                  loading: retrying
                }
              : undefined
        }
      />
      <AlertDialog.Root
        open={recoveryConfirmOpen}
        onOpenChange={(open) => {
          if (!recovering) setRecoveryConfirmOpen(open)
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className={dialogOverlayClassName} />
          <AlertDialog.Content
            className={dialogPanelClassName('w-[min(500px,calc(100vw-2rem))] p-0')}
          >
            <div className={dialogHeaderClassName}>
              <AlertDialog.Title className={dialogTitleClassName}>
                {t('Start with a new database?')}
              </AlertDialog.Title>
            </div>
            <div className={dialogBodyClassName}>
              <AlertDialog.Description className={dialogDescriptionClassName}>
                {t(
                  'Soma will move the current database files into a timestamped backup folder, then create a new, empty database. Nothing is deleted. Your previous conversations and projects will not appear until you switch back to the original build.'
                )}
              </AlertDialog.Description>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                {t(
                  'The backup stays in the same folder as the current database. Soma will reopen automatically after the new database is ready.'
                )}
              </p>
              {recoveryError ? (
                <p role="alert" className="mt-3 text-xs leading-5 text-destructive">
                  {recoveryError}
                </p>
              ) : null}
            </div>
            <div className={dialogFooterClassName}>
              <Button
                type="button"
                variant="ghost"
                disabled={recovering}
                onClick={() => setRecoveryConfirmOpen(false)}
              >
                {t('Cancel', { ns: 'common' })}
              </Button>
              <Button type="button" disabled={recovering} onClick={recoverForeignDatabase}>
                {recovering ? t('Preparing a new database…') : t('Move files and continue')}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      {issueDraftOpen ? (
        <StartupIssueDialog error={error} onClose={() => setIssueDraftOpen(false)} />
      ) : null}
    </main>
  )
}

export { DatabaseStartupGate }
