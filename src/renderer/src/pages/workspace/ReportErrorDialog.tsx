import * as Dialog from '@/components/ui/dialog'
import { Check, Copy, ExternalLink, FolderOpen, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { APP } from '../../../../shared/app-config'
import { Button } from '@/components/ui/button'
import {
  dialogBodyClassName,
  dialogCloseButtonClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { useUpdateStore } from '@/stores/update-store'
import {
  buildEnvironmentBlock,
  buildErrorReportText,
  resolveSessionSubject,
  type ErrorReportContext,
  type SessionReportSubject
} from './error-report'

type ReportErrorDialogProps = {
  open: boolean
  error: string
  // Session-level identifiers and run model snapshot used to attribute the report to the configuration
  // that was active when the run failed, rather than the current global settings.
  subject: SessionReportSubject
  onClose: () => void
}

// Reviewable diagnostic bundle assembled locally from the settings and update stores plus the preload
// bridge. Nothing is transmitted automatically, and the runtime log is never inlined; users can copy
// the reviewed text, reveal the local log, or continue at the Soma Help Center.
const ReportErrorDialog = ({
  open,
  error,
  subject,
  onClose
}: ReportErrorDialogProps): React.JSX.Element => {
  const { t } = useTranslation()
  const appVersion = useUpdateStore((state) => state.appInfo?.version)
  const providers = useSettingsStore((state) => state.providers)
  const agentFrameworks = useSettingsStore((state) => state.agentFrameworks)

  // Derive environment facts live, while the failed session supplies framework/backend identifiers and
  // its run model snapshot. The bridge is read defensively so the dialog renders where the preload
  // surface is absent (tests, early boot); the helpers tolerate every missing field.
  const context = useMemo<ErrorReportContext>(() => {
    const resolved = resolveSessionSubject(subject, providers, agentFrameworks)
    return {
      error,
      appVersion,
      platform: window.api?.platform,
      frameworkName: resolved.frameworkName,
      providerName: resolved.providerName,
      model: resolved.model,
      runtimeVersions: window.api?.getRuntimeVersions?.()
    }
    // Depend on the primitive subject fields, not the object identity (a fresh literal each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    error,
    appVersion,
    providers,
    agentFrameworks,
    subject.agentFrameworkId,
    subject.agentBackendId,
    subject.model
  ])

  const [copied, setCopied] = useState(false)
  const [revealMessage, setRevealMessage] = useState<string | null>(null)
  // Only the error text is editable — it is the unpredictable, possibly-sensitive part users may need
  // to redact. Environment facts are non-sensitive and shown read-only below. Seeded lazily from the
  // current error; the parent remounts this dialog on each open, so it stays fresh.
  const [editedError, setEditedError] = useState(error)

  // The edited error flows into every output so redactions are reflected everywhere it is shared.
  const editedContext = useMemo<ErrorReportContext>(
    () => ({ ...context, error: editedError }),
    [context, editedError]
  )
  const environmentBlock = useMemo(() => buildEnvironmentBlock(context), [context])
  // Copies the full bundle (error + environment) with the redacted error; the write stays local.
  const handleCopy = (): void => {
    void navigator.clipboard
      .writeText(buildErrorReportText(editedContext))
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      })
      .catch(() => {
        setRevealMessage(t('Could not write to clipboard.'))
      })
  }

  // Reveals the on-device log so the user can attach it themselves; the log is never sent for them.
  // Defensive: `window.api` may be absent in tests or early boot (mirrors the useMemo guard above),
  // and the IPC call itself can reject — both surface inline rather than throwing (matches GeneralPanel).
  const handleRevealLog = async (): Promise<void> => {
    if (!window.api?.logs?.revealInFolder) {
      setRevealMessage(t('Log reveal is not available in this environment.'))
      return
    }
    try {
      const result = await window.api.logs.revealInFolder()
      if (!result.revealed) setRevealMessage(result.error ?? t('Could not reveal the log file.'))
    } catch (error) {
      setRevealMessage(error instanceof Error ? error.message : t('Could not reveal the log file.'))
    }
  }

  // Reset transient state whenever the dialog closes so a re-open starts from a clean view.
  const handleOpenChange = (next: boolean): void => {
    if (!next) onClose()
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          onInteractOutside={(event) => event.preventDefault()}
          className={dialogPanelClassName(
            'flex max-h-[min(640px,calc(100vh-2rem))] w-[min(560px,calc(100vw-2rem))] flex-col p-0'
          )}
        >
          <div className={dialogHeaderClassName}>
            <div className="min-w-0">
              <Dialog.Title className={dialogTitleClassName}>{t('Report this error')}</Dialog.Title>
              <Dialog.Description className={dialogDescriptionClassName}>
                <Trans
                  i18nKey="Something not working? <docsLink>Open the Soma help center</docsLink> and follow the support steps. The log stays on this device and is never sent automatically; it may contain local file paths, so review it before sharing."
                  components={{
                    docsLink: (
                      <a
                        href={APP.links.docs}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2 hover:text-foreground"
                        onClick={(event) => event.stopPropagation()}
                      />
                    )
                  }}
                />
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={dialogCloseButtonClassName}
                aria-label={t('Close')}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          <div className={cn(dialogBodyClassName, 'min-h-0 flex flex-1 flex-col')}>
            <label className="text-xs font-medium uppercase tracking-wide text-text-300">
              {t('Error details')}
            </label>
            <textarea
              className="mt-1 min-h-0 flex-1 resize-none overflow-auto rounded-lg border border-input bg-bg-100 px-3 py-2.5 font-mono text-[12px] leading-5 text-text-100 focus:outline-none focus:ring-1 focus:ring-primary/50"
              aria-label={t('Error details')}
              value={editedError}
              onChange={(event) => setEditedError(event.target.value)}
            />

            <p className="mt-3 text-xs font-medium uppercase tracking-wide text-text-300">
              {t('Also included')}
            </p>
            <pre
              className="mt-1 max-h-28 shrink-0 overflow-auto whitespace-pre-wrap rounded-lg border border-border-200 bg-bg-100 px-3 py-2 font-mono text-xs leading-5 text-text-200"
              aria-label={t('Report environment')}
            >
              {environmentBlock}
            </pre>

            {revealMessage ? (
              <p className="mt-2 text-xs text-red-700 dark:text-red-400" role="alert">
                {revealMessage}
              </p>
            ) : null}
          </div>

          <div className={cn(dialogFooterClassName, 'flex-wrap items-center')}>
            <button
              type="button"
              className="mr-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-200 bg-bg-000 px-2.5 text-sm font-medium text-text-100 hover:bg-bg-200 hover:text-text-000"
              onClick={() => void handleRevealLog()}
            >
              <FolderOpen className="size-4" aria-hidden="true" />
              {t('Reveal log file')}
            </button>
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-200 bg-bg-000 px-2.5 text-sm font-medium text-text-100 hover:bg-bg-200 hover:text-text-000"
              onClick={handleCopy}
            >
              <span key={String(copied)} className="button-feedback">
                {copied ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
                {copied ? t('Copied') : t('Copy details')}
              </span>
            </button>
            <Button asChild>
              <a href={APP.links.docs} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" aria-hidden="true" />
                {t('Help Center')}
              </a>
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export { ReportErrorDialog }
