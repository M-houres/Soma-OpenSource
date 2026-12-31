import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CircleCheck, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  ClaudeInstallFailureReason,
  ClaudeInstallProgressEvent
} from '../../../../shared/settings'
import { Notice } from '@/components/notice'
import { cn } from '@/lib/utils'

type RuntimePreparationNoticeProps = {
  ready: boolean
  isPreparing: boolean
  autoRetrying: boolean
  installProgress: ClaudeInstallProgressEvent | null
  installError: string | undefined
  failureReason: ClaudeInstallFailureReason | undefined
  canAutoInstall: boolean
  hasBlockingEnvironmentFailure: boolean
  onRetry: () => void | Promise<void>
  variant?: 'floating' | 'inline'
  noticeMode?: 'full' | 'errors-only'
}

const downloadPercent = (progress: ClaudeInstallProgressEvent | null): number | undefined => {
  if (!progress || progress.phase !== 'downloading') return undefined
  if (progress.receivedBytes == null || progress.totalBytes == null || progress.totalBytes <= 0) {
    return undefined
  }
  return Math.min(100, Math.round((progress.receivedBytes / progress.totalBytes) * 100))
}

// First-run preparation is deliberately product-shaped: no vendor names, package versions, paths,
// byte counts, or installer logs. The user sees one calm status while Soma prepares the engine.
const RuntimePreparationNotice = ({
  ready,
  isPreparing,
  autoRetrying,
  installProgress,
  installError,
  failureReason,
  canAutoInstall,
  hasBlockingEnvironmentFailure,
  onRetry,
  variant = 'floating',
  noticeMode = 'full'
}: RuntimePreparationNoticeProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const previousReady = useRef<boolean | undefined>(undefined)
  const [showReady, setShowReady] = useState(false)
  const [dismissedFailureKey, setDismissedFailureKey] = useState<string | undefined>(undefined)
  const [retrying, setRetrying] = useState(false)
  const percent = downloadPercent(installProgress)
  const preparing = isPreparing || autoRetrying
  const showProgress = noticeMode === 'full'
  const [highWater, setHighWater] = useState({ preparing: false, percent: 0 })

  useEffect(() => {
    if (previousReady.current === false && ready) setShowReady(true)
    previousReady.current = ready
  }, [ready])

  useEffect(() => {
    if (!showReady) return
    const timer = setTimeout(() => setShowReady(false), 4_000)
    return () => clearTimeout(timer)
  }, [showReady])

  // A registry switch or an automatic retry restarts the byte count. Report the high-water mark
  // within one preparation so the bar never jumps backwards while the user is watching it. Adjust
  // state during render so a progress update cannot cause a cascading effect render.
  if (highWater.preparing !== preparing) {
    setHighWater({ preparing, percent: preparing ? (percent ?? 0) : 0 })
  } else if (preparing && percent !== undefined && percent > highWater.percent) {
    setHighWater({ preparing: true, percent })
  }
  const shownPercent = percent === undefined ? undefined : Math.max(highWater.percent, percent)
  const failed = !ready && !preparing && (Boolean(installError) || hasBlockingEnvironmentFailure)
  const failureKey = failed
    ? `${failureReason ?? 'environment'}:${installError ?? 'blocked'}`
    : undefined
  const runRetry = async (): Promise<void> => {
    if (retrying) return
    setRetrying(true)
    try {
      await onRetry()
      setDismissedFailureKey(undefined)
    } finally {
      setRetrying(false)
    }
  }

  if (variant === 'inline') {
    // The inline notice sits next to the composer. Even in errors-only mode it must explain why
    // Send is disabled while the runtime is still being prepared; otherwise the first message looks
    // silently blocked.
    if (!preparing && (!failed || failureKey === dismissedFailureKey)) return null
    return (
      <div
        data-testid="runtime-preparation-inline"
        data-bottom-notice
        role="status"
        aria-live="polite"
        className="mb-1 flex h-9 items-center gap-2 rounded-md px-1.5 text-[12.5px] text-text-300"
      >
        {preparing ? (
          <LoaderCircle
            className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <AlertCircle className="size-4 shrink-0 text-status-failure" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1 truncate">
          {preparing
            ? shownPercent === undefined
              ? t('Preparing the research environment…')
              : t('Preparing the research environment… {{percent}}%', { percent: shownPercent })
            : t('The research environment is not ready yet.')}
        </span>
        {preparing ? null : (
          <button
            type="button"
            onClick={() => void runRetry()}
            disabled={retrying}
            className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-text-200 hover:bg-bg-300 disabled:opacity-60"
          >
            {retrying ? t('Retrying…') : t('Retry')}
          </button>
        )}
      </div>
    )
  }

  if (showProgress && showReady) {
    return (
      <div
        data-testid="runtime-preparation-ready"
        data-bottom-notice
        role="status"
        aria-live="polite"
        className="pointer-events-auto fixed bottom-12 left-2 z-toast flex h-10 w-[min(360px,calc(100vw-16px))] items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm text-foreground shadow-dialog"
      >
        <CircleCheck
          className="size-4 shrink-0 text-status-success-foreground"
          aria-hidden="true"
        />
        <span>{t('The research environment is ready.')}</span>
      </div>
    )
  }

  if (showProgress && preparing) {
    return (
      <div
        data-testid="runtime-preparation-progress"
        data-bottom-notice
        role="status"
        aria-live="polite"
        className="pointer-events-auto fixed bottom-12 left-2 z-toast w-[min(360px,calc(100vw-16px))] overflow-hidden rounded-xl border border-border bg-card text-sm shadow-dialog"
      >
        <div className="flex h-10 items-center gap-2 px-3">
          <LoaderCircle
            className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
            {shownPercent === undefined
              ? t('Preparing the research environment…')
              : t('Preparing the research environment… {{percent}}%', { percent: shownPercent })}
          </span>
          <span className="sr-only">
            {autoRetrying
              ? t('The connection was interrupted. Retrying in a moment…')
              : t(
                  'First-time setup downloads about 300 MB. You can keep browsing, and interrupted downloads continue where they stopped.'
                )}
          </span>
        </div>
        <div
          className="h-0.5 w-full overflow-hidden bg-muted"
          role="progressbar"
          aria-label={t('Research environment preparation progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shownPercent}
        >
          <div
            className={cn(
              'h-full origin-left bg-primary transition-transform duration-150 ease-out motion-reduce:transition-none',
              shownPercent === undefined ? 'w-1/3 animate-pulse' : 'w-full'
            )}
            style={
              shownPercent === undefined
                ? undefined
                : { transform: `scaleX(${shownPercent / 100})` }
            }
          />
        </div>
      </div>
    )
  }

  if (!failed || failureKey === dismissedFailureKey) return null

  const description = (() => {
    if (failureReason === 'disk-space') {
      return t(
        'There is not enough free disk space. Free some space, then retry. Downloaded parts are kept.'
      )
    }
    if (failureReason === 'integrity') {
      return t(
        'The download could not be verified. Please retry; downloaded parts are kept when possible.'
      )
    }
    if (failureReason === 'network') {
      return t(
        'The network connection was interrupted. Check your connection and retry. Downloaded parts are kept.'
      )
    }
    if (failureReason === 'unsupported-platform') {
      return t(
        'This computer cannot prepare the research environment automatically. Choose another engine in Settings.'
      )
    }
    if (!canAutoInstall) {
      return t(
        'Check your network connection, then retry. You can also choose another engine in Settings.'
      )
    }
    return t('Please retry. If it still fails, open Settings to see what needs attention.')
  })()

  return (
    <div
      data-testid="runtime-preparation-failed"
      data-bottom-notice
      className="pointer-events-auto fixed bottom-3 left-3 z-toast w-[min(420px,calc(100vw-24px))] rounded-2xl bg-card shadow-dialog"
    >
      <Notice
        role="alert"
        level="error"
        title={t('The research environment is not ready yet.')}
        description={description}
        primaryButton={{
          label: retrying ? t('Retrying…') : t('Retry'),
          onClick: () => void runRetry(),
          loading: retrying,
          testId: 'runtime-preparation-retry'
        }}
        dismissButton={{
          label: t('Close'),
          onClick: () => setDismissedFailureKey(failureKey),
          testId: 'runtime-preparation-dismiss'
        }}
      />
    </div>
  )
}

export { RuntimePreparationNotice }
