import { RuntimeUpdateDialog } from './RuntimeUpdateDialog'
import { ErrorNotice } from '@/components/error-notice'
import { presentOperationError } from '@/lib/user-facing-error'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Download, ExternalLink, LoaderCircle, RefreshCw, X } from 'lucide-react'
import * as Dialog from '@/components/ui/dialog'
import { useTranslation } from 'react-i18next'

import { DownloadProgressLine } from '@/components/DownloadProgressLine'
import { ExternalTextLink } from '@/components/ExternalTextLink'
import { Button } from '@/components/ui/button'
import { ConfirmActionDialog } from '@/components/ui/confirm-action-dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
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
import { useRetainedDialogValue } from '@/components/ui/use-retained-dialog-value'
import { UpdateReleaseNotes } from './UpdateReleaseNotes'
import { SOMA_MANAGED_MODELS_ONLY } from '@/lib/product-mode'
import { cn } from '@/lib/utils'
import { useUpdateStore } from '@/stores/update-store'
import { APP } from '../../../shared/app-config'
import { formatBytes, UPDATE_INSTALLATION_REQUIRED } from '../../../shared/update'

const UPDATE_BACKGROUND_PROCESS_ERROR =
  'Could not stop background processes before updating. Please try again.'
const UPDATE_BACKGROUND_PROCESS_DEGRADED_ERROR =
  'Could not fully stop background processes before updating. Please try again.'
const UPDATE_SETTINGS_INSTALL_ERROR =
  'An Agent Runtime is still installing. Wait for it to finish before restarting to update.'

// Update confirmation dialog: shows the target version and release notes so the user can decide
// before a large download. Opened from the external capsule and the settings About section. When the
// manifest carries no notes, internal builds can still open the matching GitHub release. Customer
// builds stay on Soma's own Help Center and never expose the upstream repository.
type UpdateDialogProps = {
  active?: boolean
  customerFacing?: boolean
}

const LegacyUpdateDialog = ({
  active = true,
  customerFacing = false
}: UpdateDialogProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const status = useUpdateStore((state) => state.status)
  const isOpen = useUpdateStore((state) => state.isDialogOpen)
  const closeDialog = useUpdateStore((state) => state.closeDialog)
  const download = useUpdateStore((state) => state.download)
  const apply = useUpdateStore((state) => state.apply)
  const [requestPending, setRequestPending] = useState(false)
  const pendingRef = useRef(false)

  const open = Boolean(active && isOpen && status.latest)
  const dialogStatus = useRetainedDialogValue(open ? status : undefined)
  const unknownUpdateFailure = presentOperationError(
    dialogStatus?.error,
    t('The update could not be completed. Check your connection and try again.')
  )
  const failureNotice = useRef<HTMLDivElement>(null)
  const [recoveryToken, setRecoveryToken] = useState<string>()
  useEffect(() => {
    if (open && dialogStatus?.error) {
      failureNotice.current?.scrollIntoView({ block: 'start' })
    }
  }, [open, dialogStatus?.error])
  const isInstallationRequired = dialogStatus?.error === UPDATE_INSTALLATION_REQUIRED
  const isDownloading = dialogStatus?.state === 'downloading'
  const isReady = dialogStatus?.state === 'ready'
  const isApplying = dialogStatus?.state === 'applying'
  const legacyRecovery = dialogStatus?.legacyShellRecovery
  // Synchronous mirror of the confirmation state, set in the click handler and cleared wherever
  // the token clears: the Dialog root's onOpenChange below must not close the update dialog while
  // the recovery confirmation is modal on top, even when Radix's nested-layer listener races route
  // the Escape there before the onEscapeKeyDown guard's closure has caught up.
  const recoveryOpenRef = useRef(false)
  const closeRecoveryConfirmation = (): void => {
    recoveryOpenRef.current = false
    setRecoveryToken(undefined)
  }
  const recoverUpdate = (): void => {
    if (legacyRecovery) {
      recoveryOpenRef.current = true
      setRecoveryToken(legacyRecovery.token)
    }
  }
  const recoveryConfirmationOpen = Boolean(
    open && isReady && recoveryToken && recoveryToken === legacyRecovery?.token
  )
  // Radix can retain the initial Escape callback through forwardRef (facebook/react#34818).
  // Keep its guard current before the confirmation's autofocus and listener handoff.
  const recoveryConfirmationOpenRef = useRef(recoveryConfirmationOpen)
  useLayoutEffect(() => {
    recoveryConfirmationOpenRef.current = recoveryConfirmationOpen
  }, [recoveryConfirmationOpen])
  const isInstallerUnavailable =
    dialogStatus?.state === 'available' &&
    dialogStatus.applyKind === 'installer' &&
    !dialogStatus.download
  const showReleaseNotes =
    Boolean(dialogStatus?.latest) &&
    (dialogStatus?.state === 'available' || dialogStatus?.state === 'ready') &&
    !dialogStatus?.error
  const isForceableGateError =
    dialogStatus?.error ===
      'Research work is still running. Stop it before restarting to update.' ||
    dialogStatus?.error ===
      'Subagents are still running. Return to their tasks and stop them before restarting to update.' ||
    dialogStatus?.error === UPDATE_SETTINGS_INSTALL_ERROR
  const errorDescription = ((): string => {
    if (!dialogStatus?.error) return ''
    if (isInstallationRequired)
      return t(
        'Soma is running on a read-only disk. Drag it to Applications, quit this copy, and reopen it from Applications before updating.'
      )
    if (legacyRecovery) return t('Old Shell launch records are blocking this update.')
    if (dialogStatus.error === UPDATE_BACKGROUND_PROCESS_ERROR)
      return t('Could not stop background processes before updating. Please try again.')
    if (dialogStatus.error === UPDATE_BACKGROUND_PROCESS_DEGRADED_ERROR)
      return t('Could not fully stop background processes before updating. Please try again.')
    if (dialogStatus.error === UPDATE_SETTINGS_INSTALL_ERROR)
      return t(
        'An Agent Runtime is still installing. Wait for it to finish before restarting to update.'
      )
    if (
      dialogStatus.error === 'Research work is still running. Stop it before restarting to update.'
    )
      return t('Research work is still running. Stop it before restarting to update.')
    if (
      dialogStatus.error ===
      'Subagents are still running. Return to their tasks and stop them before restarting to update.'
    )
      return t(
        'Subagents are still running. Return to their tasks and stop them before restarting to update.'
      )
    if (
      dialogStatus.error === 'The installer is missing or has changed. Download the update again.'
    )
      return t('The installer is missing or has changed. Download the update again.')
    return unknownUpdateFailure.message
  })()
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
  const updateNow = (): void => {
    void request(async () => {
      await download()
      const next = useUpdateStore.getState().status
      if (next.state === 'ready' && !next.error) await apply()
    })
  }
  const forceUpdate = (): void => {
    if (
      window.confirm(
        t('Force update will interrupt active tasks and may lose unsaved work. Continue?')
      )
    ) {
      void apply({ force: true })
    }
  }
  const dialogTitle = isApplying
    ? t('Updating…')
    : isReady
      ? t('Update ready')
      : dialogStatus?.error
        ? t('Update failed')
        : isDownloading
          ? t('Updating…')
          : t('Update available')

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(open) => {
        if (!open && recoveryOpenRef.current) {
          // A dismissal while the recovery confirmation is open is the confirmation being escaped
          // (the nested layer's listener can lose the race that routes Escape to this root): close
          // only the confirmation and keep the update dialog open.
          closeRecoveryConfirmation()
          return
        }
        if (!open && !isApplying) {
          setRecoveryToken(undefined)
          // Radix's document Escape listener can still see the previous render immediately
          // after reopening confirmation. Recheck ownership at the controlled state boundary.
          if (!recoveryConfirmationOpen) closeDialog()
        }
      }}
    >
      {dialogStatus ? (
        <Dialog.Portal>
          <Dialog.Overlay className={cn(dialogOverlayClassName, 'z-[60]')} />
          <Dialog.Content
            onInteractOutside={(event) => event.preventDefault()}
            onEscapeKeyDown={(event) => {
              // The nested layer may not have registered its Escape listener yet.
              if (recoveryConfirmationOpenRef.current) {
                event.preventDefault()
                closeRecoveryConfirmation()
              }
            }}
            className={dialogPanelClassName(
              'z-[60] flex max-h-[calc(100svh-2rem)] flex-col w-[min(460px,calc(100vw-2rem))] overflow-hidden p-0'
            )}
          >
            <div className={cn(dialogHeaderClassName, 'shrink-0')}>
              <div>
                <Dialog.Title className={dialogTitleClassName}>{dialogTitle}</Dialog.Title>
                <Dialog.Description
                  className={cn(dialogDescriptionClassName, 'text-xs tabular-nums')}
                >
                  {t('v{{current}} → v{{latest}}', {
                    current: dialogStatus.current,
                    latest: dialogStatus.latest
                  })}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Close')}
                  disabled={isApplying}
                  className={dialogCloseButtonClassName}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </Dialog.Close>
            </div>

            <ScrollArea className="grid min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]]:h-auto [&>[data-slot=scroll-area-viewport]]:min-h-0">
              <div className={dialogBodyClassName}>
                {dialogStatus.error ? (
                  <div ref={failureNotice}>
                    <ErrorNotice
                      role="alert"
                      level="warning"
                      title={t('Update failed')}
                      primaryButton={
                        legacyRecovery && isReady
                          ? {
                              label: t('Back up records and retry'),
                              onClick: recoverUpdate
                            }
                          : undefined
                      }
                      description={errorDescription}
                    >
                      <ExternalTextLink href={APP.update.downloadPage} className="mt-1 text-xs">
                        {t('Download manually')}
                      </ExternalTextLink>
                      {isForceableGateError && isReady && dialogStatus?.canForce === true ? (
                        <button
                          type="button"
                          onClick={forceUpdate}
                          className="mt-2 block text-xs text-destructive underline"
                        >
                          {t('Continue with force update')}
                        </button>
                      ) : null}
                      {legacyRecovery ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {t(
                            'Recovery will back up old Shell launch records and retry the update. Project data and settings are preserved.'
                          )}
                        </p>
                      ) : null}
                    </ErrorNotice>
                  </div>
                ) : null}
                {isReady && !isApplying && !dialogStatus.error ? (
                  <section className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 px-3 py-3">
                    <RefreshCw className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{t('Ready to update')}</p>
                      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                        {t('Soma will close, install the update, and reopen automatically.')}
                      </p>
                    </div>
                  </section>
                ) : null}
                {showReleaseNotes ? (
                  <details className="mt-3 rounded-lg border border-border bg-muted/20">
                    <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-foreground">
                      {t('Release notes')}
                    </summary>
                    <div className="border-t border-border/60 p-2">
                      <UpdateReleaseNotes
                        notes={dialogStatus.notes}
                        localizedNotes={dialogStatus.localizedNotes}
                        latest={dialogStatus.latest}
                        customerFacing={customerFacing}
                        className="border-0 bg-transparent"
                      />
                    </div>
                  </details>
                ) : null}

                {isApplying ? (
                  <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                    <LoaderCircle
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    {dialogStatus.applyKind === 'installer'
                      ? t('Verifying installer…')
                      : t('Updating Soma… The app will reopen automatically.')}
                  </div>
                ) : null}

                {isDownloading ? (
                  <div className="mt-4 rounded-lg border border-border bg-muted/30 px-3 py-2">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-foreground">{t('Downloading')}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {Math.round(dialogStatus.progress ?? 0)}%
                      </span>
                    </div>
                    <DownloadProgressLine
                      progress={
                        dialogStatus.downloadProgress ?? {
                          phase: 'downloading',
                          transferred: dialogStatus.downloadedBytes ?? 0,
                          total: dialogStatus.totalBytes,
                          percent: dialogStatus.progress ?? 0,
                          bytesPerSecond: 0,
                          attempt: 0
                        }
                      }
                    />
                  </div>
                ) : null}

                {isInstallerUnavailable ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    {t(
                      'An installer is not available for this platform. Download manually to check other installation options.'
                    )}
                  </p>
                ) : null}
              </div>
            </ScrollArea>
            <div className={cn(dialogFooterClassName, 'shrink-0 flex-wrap')}>
              <button
                type="button"
                onClick={() => closeDialog()}
                disabled={isApplying}
                className={cn(
                  dialogCancelButtonClassName,
                  'rounded-lg px-3 py-1.5 text-sm font-medium text-foreground transition-colors'
                )}
              >
                {isReady ? t('Close') : t('Cancel')}
              </button>
              {isApplying ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground opacity-70"
                >
                  <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
                  {dialogStatus.applyKind === 'installer'
                    ? t('Verifying installer…')
                    : t('Preparing update…')}
                </button>
              ) : isInstallationRequired ? (
                <ExternalTextLink
                  href={APP.links.installGuide}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground no-underline transition-colors hover:bg-primary/90"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  {t('Show installation steps')}
                </ExternalTextLink>
              ) : isReady ? (
                <button
                  type="button"
                  onClick={() => void request(() => apply())}
                  disabled={requestPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  {dialogStatus.applyKind === 'restart' ? (
                    <>
                      <RefreshCw className="size-4" aria-hidden="true" />
                      {t('Restart to update')}
                    </>
                  ) : (
                    <>
                      <ExternalLink className="size-4" aria-hidden="true" />
                      {t('Open installer')}
                    </>
                  )}
                </button>
              ) : isInstallerUnavailable ? (
                <ExternalTextLink href={APP.update.downloadPage}>
                  {t('Download manually')}
                </ExternalTextLink>
              ) : (
                <button
                  type="button"
                  onClick={updateNow}
                  disabled={isDownloading || requestPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                >
                  <Download className="size-4" aria-hidden="true" />
                  {isDownloading
                    ? t('Downloading {{percent}}%', { percent: dialogStatus.progress ?? 0 })
                    : requestPending
                      ? t('Checking…')
                      : dialogStatus.error
                        ? t('Retry')
                        : dialogStatus.totalBytes
                          ? t('Download update ({{size}})', {
                              size: formatBytes(dialogStatus.totalBytes)
                            })
                          : t('Download update')}
                </button>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      ) : null}
      <ConfirmActionDialog
        open={recoveryConfirmationOpen}
        title={t('Back up records and retry')}
        description={t(
          'Soma cannot verify whether commands from an earlier session are still running. If they are, their results may be lost during the update. Back up the old launch records and retry?'
        )}
        cancelLabel={t('Cancel')}
        confirmLabel={t('Back up records and retry')}
        destructive
        onCancel={closeRecoveryConfirmation}
        onConfirm={() => {
          if (!recoveryConfirmationOpen) return
          closeRecoveryConfirmation()
          void apply({ legacyShellRecoveryToken: recoveryToken })
        }}
        onCloseAutoFocus={(event) => {
          const trigger = failureNotice.current?.querySelector('button')
          if (open && isReady && trigger) {
            event.preventDefault()
            trigger.focus()
          }
        }}
      />
    </Dialog.Root>
  )
}

const UpdateDialog = ({
  active = true,
  customerFacing = SOMA_MANAGED_MODELS_ONLY
}: UpdateDialogProps): React.JSX.Element | null => {
  const status = useUpdateStore((state) => state.status)
  return status.reason ||
    status.recovery ||
    status.cliConfirmation ||
    status.outcome ||
    (status.state === 'ready' &&
      status.applyKind === 'restart' &&
      !status.error &&
      !status.legacyShellRecovery) ? (
    <RuntimeUpdateDialog active={active} customerFacing={customerFacing} />
  ) : (
    <LegacyUpdateDialog active={active} customerFacing={customerFacing} />
  )
}

export { UpdateDialog }
