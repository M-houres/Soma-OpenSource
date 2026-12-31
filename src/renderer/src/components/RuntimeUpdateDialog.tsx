import { useNavigationStore } from '@/stores/navigation-store'
import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, LoaderCircle, RefreshCw, X } from 'lucide-react'
import { ErrorNotice } from '@/components/error-notice'
import { Button } from '@/components/ui/button'
import {
  dialogBodyClassName,
  dialogCloseButtonClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { useUpdateStore } from '@/stores/update-store'
import { runtimeUpdateCopy } from './runtime-update-copy'
import { progressStates, recoveryStates, runtimeUpdateState } from './runtime-update-view'
import { UpdateReleaseNotes } from './UpdateReleaseNotes'

export const RuntimeUpdateDialog = ({
  active = true,
  customerFacing = false
}: {
  active?: boolean
  customerFacing?: boolean
}): React.JSX.Element => {
  const { t } = useTranslation()
  const { status, isDialogOpen, apply, cancel, recheck, recover } = useUpdateStore()
  const [legacyToken, setLegacyToken] = useState<string>()
  const [forceConfirmation, setForceConfirmation] = useState(false)
  const forceIntent = useRef(false)
  const [cancelPending, setCancelPending] = useState(false)
  const [dismissedCliToken, setDismissedCliToken] = useState<string>()
  const [requestPending, setRequestPending] = useState(false)
  const [recoveryAttempted, setRecoveryAttempted] = useState(false)
  useEffect(
    () =>
      useUpdateStore.subscribe((next, previous) => {
        if (
          next.isDialogOpen !== previous.isDialogOpen ||
          next.status.outcome ||
          (next.status.state === 'applying' && previous.status.state !== 'applying')
        ) {
          setRecoveryAttempted(false)
        }
      }),
    []
  )
  const pendingRef = useRef(false)
  const cancelRef = useRef(false)
  const id = runtimeUpdateState(status)
  const recovery = recoveryStates.has(id)
  const progress = progressStates.has(id)
  const busy = requestPending || status.state === 'applying' || id === 'S25' || id === 'S29'
  const cli = status.cliConfirmation
  const cliOpen = Boolean(cli && cli.token !== dismissedCliToken)
  const legacyOpen = Boolean(legacyToken && legacyToken === status.legacyShellRecovery?.token)
  const confirming = cliOpen || forceConfirmation || legacyOpen
  const completed = ['S15', 'S27', 'S28'].includes(id)
  useEffect(() => {
    if (!isDialogOpen || completed) forceIntent.current = false
  }, [isDialogOpen, completed])
  const copy = runtimeUpdateCopy(id, t, status.recovery?.detail === 'occupancy-unknown')
  const canCancel = !['S23', 'S24', 'S25'].includes(id) && (status.recovery?.canCancel ?? !busy)
  const blocked = Boolean(status.reason && status.reason !== 'user-cancelled' && id !== 'S10')
  const legacyRecords = Boolean(status.legacyShellRecovery && !recovery && !progress)
  const readyForRestart = status.state === 'ready' && !recovery && !blocked
  const open = active && (isDialogOpen || recovery || progress)
  const request = async (action: () => Promise<void>): Promise<void> => {
    if (pendingRef.current) return
    pendingRef.current = true
    setRequestPending(true)
    try {
      await action()
    } finally {
      pendingRef.current = false
      setRequestPending(false)
    }
  }
  const cancelUpdate = (): void => {
    if (!canCancel || cancelRef.current) return
    cancelRef.current = true
    setCancelPending(true)
    forceIntent.current = false
    void (async () => {
      try {
        await cancel()
        const next = useUpdateStore.getState().status
        // A stopped service cannot expose the workspace until main confirms recovery.
        if (
          !next.recovery ||
          (next.recovery.runtime === 'running' && next.recovery.installation === 'unchanged')
        ) {
          useUpdateStore.setState({ isDialogOpen: false })
        }
      } finally {
        cancelRef.current = false
        setCancelPending(false)
      }
    })()
  }
  const cancelConfirmation = (): void => {
    setForceConfirmation(false)
    setLegacyToken(undefined)
    if (cliOpen && cli) {
      setDismissedCliToken(cli.token)
      cancelUpdate()
    }
  }
  const quit = (): void => {
    void window.api.runtimeStartup?.quit()
  }
  if (!active) return <></>
  if (completed) return <></>
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !recovery && !cliOpen && !forceConfirmation) cancelUpdate()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={`${dialogOverlayClassName} z-[60]`} />
        <Dialog.Content
          data-testid="runtime-update-dialog"
          data-runtime-update-state={id}
          className={dialogPanelClassName(
            'z-[60] flex max-h-[calc(100svh-2rem)] w-[min(460px,calc(100vw-2rem))] flex-col overflow-hidden p-0'
          )}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            event.preventDefault()
            if (confirming) {
              cancelConfirmation()
              return
            }
            if (!recovery) cancelUpdate()
          }}
        >
          <div className={dialogHeaderClassName}>
            <div>
              <Dialog.Title className={dialogTitleClassName}>
                {confirming
                  ? t('Update Soma now?')
                  : ['S01', 'S10', 'S30'].includes(id)
                    ? t('Update ready')
                    : progress
                      ? t('Updating…')
                      : recovery || blocked
                        ? t('Update failed')
                        : t('Update')}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-muted-foreground tabular-nums">
                {t('v{{current}} → v{{latest}}', {
                  current: status.current,
                  latest: status.latest ?? status.current
                })}
              </Dialog.Description>
            </div>
            {!confirming && !recovery && !progress ? (
              <Dialog.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Close')}
                  disabled={busy}
                  className={dialogCloseButtonClassName}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </Dialog.Close>
            ) : null}
          </div>
          <div className={`${dialogBodyClassName} min-h-0 overflow-y-auto`}>
            {confirming ? (
              <section
                data-runtime-update-state={
                  cliOpen ? (cli?.source === 'this-installation' ? 'S03' : 'S02') : undefined
                }
                data-testid={forceConfirmation ? 'runtime-force-confirmation-S05' : undefined}
                className="space-y-3 text-sm"
              >
                <p>
                  {legacyOpen
                    ? t(
                        'Soma cannot verify whether commands from an earlier session are still running. If they are, their results may be lost during the update. Back up the old launch records and retry?'
                      )
                    : t(
                        'Updating will interrupt running tasks. Unsaved work may be lost. Interrupted tasks will not restart automatically.'
                      )}
                </p>
                {cliOpen ? (
                  <>
                    <p>
                      {t(
                        'Other connections will close. After updating, closing this app will also stop background work. Your settings and data locations will be kept.'
                      )}
                    </p>
                    {cli?.source === 'another-installation' ? (
                      <p>
                        {t(
                          'Your separate installation will not be updated. Check data compatibility before using it again.'
                        )}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </section>
            ) : (
              <>
                {id === 'S01' ? (
                  <section className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 px-3 py-3">
                    <RefreshCw className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{t('Ready to update')}</p>
                      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                        {t('Soma will close, install the update, and reopen automatically.')}
                      </p>
                    </div>
                  </section>
                ) : (
                  <ErrorNotice
                    role={blocked || recovery ? 'alert' : 'status'}
                    level={recovery ? 'warning' : blocked ? 'warning' : 'info'}
                    icon={busy ? LoaderCircle : AlertTriangle}
                    iconClassName={busy ? 'animate-spin motion-reduce:animate-none' : undefined}
                    title={
                      legacyRecords
                        ? t('Old Shell launch records are blocking this update.')
                        : copy.title
                    }
                    description={
                      legacyRecords
                        ? t(
                            'Soma cannot verify whether commands from an earlier session are still running. If they are, their results may be lost during the update. Back up the old launch records and retry?'
                          )
                        : copy.description
                    }
                  />
                )}
                {id === 'S01' && status.notes ? (
                  <details className="mt-3 rounded-lg border border-border bg-muted/20">
                    <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-foreground">
                      {t('Release notes')}
                    </summary>
                    <div className="border-t border-border/60 p-2">
                      <UpdateReleaseNotes
                        className="border-0 bg-transparent"
                        notes={status.notes}
                        localizedNotes={status.localizedNotes}
                        latest={status.latest}
                        customerFacing={customerFacing}
                      />
                    </div>
                  </details>
                ) : null}
                {recoveryAttempted && recovery && !busy && !status.error ? (
                  <p role="status" className="mt-3 text-sm">
                    {t('The app is not ready yet. Try again after completing the action above.')}
                  </p>
                ) : null}
                {id === 'S04' && status.blockedTasks?.length ? (
                  <ul className="mt-3 space-y-2">
                    {status.blockedTasks.map((task) => (
                      <li
                        key={`${task.kind}:${task.sessionId}`}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="min-w-0 break-words">{task.title}</span>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            useNavigationStore
                              .getState()
                              .openSession(task.projectId, task.sessionId, 'user', () =>
                                useUpdateStore.setState({ isDialogOpen: false })
                              )
                          }}
                        >
                          {t('View task')}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {id === 'S04' && status.canForce === true ? (
                  <details className="mt-4 text-sm">
                    <summary>{t('More options')}</summary>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setForceConfirmation(true)}
                    >
                      {t('Force update…')}
                    </Button>
                  </details>
                ) : null}
              </>
            )}
          </div>
          {confirming ? (
            <div className={`${dialogFooterClassName} shrink-0`}>
              <Button variant="ghost" onClick={cancelConfirmation}>
                {t('Cancel')}
              </Button>
              <Button
                onClick={() => {
                  if (cliOpen && cli) {
                    setDismissedCliToken(cli.token)
                    const force = forceIntent.current
                    forceIntent.current = false
                    void request(() => apply({ force, cliConsentToken: cli.token }))
                  } else if (legacyOpen && legacyToken) {
                    const token = legacyToken
                    setLegacyToken(undefined)
                    void request(() => apply({ legacyShellRecoveryToken: token }))
                  } else if (forceConfirmation) {
                    setForceConfirmation(false)
                    forceIntent.current = true
                    void request(async () => {
                      await apply({ force: true })
                      if (!useUpdateStore.getState().status.cliConfirmation)
                        forceIntent.current = false
                    })
                  }
                }}
              >
                {t('Update')}
              </Button>
            </div>
          ) : !busy || canCancel ? (
            <div className={`${dialogFooterClassName} shrink-0 flex-wrap`}>
              {recovery && !busy ? (
                <>
                  {status.recovery?.canRecover ? (
                    <Button variant="ghost" onClick={quit}>
                      {t('Quit', { context: 'verb', ns: 'common' })}
                    </Button>
                  ) : null}
                  <Button
                    disabled={busy}
                    onClick={() => {
                      if (!status.recovery?.canRecover) {
                        quit()
                        return
                      }
                      setRecoveryAttempted(true)
                      void request(recover)
                    }}
                  >
                    {!status.recovery?.canRecover
                      ? t('Quit', { context: 'verb', ns: 'common' })
                      : t('Retry')}
                  </Button>
                </>
              ) : (
                <>
                  {canCancel && !recovery ? (
                    <Button variant="ghost" disabled={cancelPending} onClick={cancelUpdate}>
                      {readyForRestart ? t('Close') : t('Cancel')}
                    </Button>
                  ) : null}
                  {!progress && !recovery && id !== 'S29' ? (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        if (status.legacyShellRecovery)
                          setLegacyToken(status.legacyShellRecovery.token)
                        else if (blocked && !cli) void request(recheck)
                        else void request(() => apply())
                      }}
                    >
                      {busy
                        ? t('Checking…')
                        : status.legacyShellRecovery
                          ? t('Continue')
                          : blocked && !cli
                            ? t('Retry')
                            : t('Restart to update')}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
