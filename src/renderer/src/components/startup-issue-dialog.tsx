import * as Dialog from '@/components/ui/dialog'
import { ExternalLink, X } from 'lucide-react'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { APP } from '../../../shared/app-config'
import type { DatabaseStartupError } from '../../../shared/database-startup'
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
import { saveRuntimeDiagnostics } from './save-runtime-diagnostics'

type StartupIssueDetails = Omit<DatabaseStartupError, 'code'> & { code: string }

type StartupIssueDialogProps = {
  error: StartupIssueDetails
  onClose: () => void
}

const StartupIssueDialog = ({ error, onClose }: StartupIssueDialogProps): React.JSX.Element => {
  const { t } = useTranslation()
  const [diagnostics, setDiagnostics] = useState(error.diagnostics ?? '')
  const [saved, setSaved] = useState(false)

  const save = (): void => {
    saveRuntimeDiagnostics(diagnostics)
    setSaved(true)
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          onInteractOutside={(event) => event.preventDefault()}
          className={dialogPanelClassName(
            'flex max-h-[min(680px,calc(100vh-2rem))] w-[min(620px,calc(100vw-2rem))] flex-col p-0'
          )}
        >
          <div className={dialogHeaderClassName}>
            <div className="min-w-0">
              <Dialog.Title className={dialogTitleClassName}>{t('Save diagnostics')}</Dialog.Title>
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

          <div className={cn(dialogBodyClassName, 'min-h-0 flex-1 overflow-auto')}>
            <p className="mb-2 break-words font-mono text-xs text-muted-foreground">
              {error.code}
              {error.migrationId ? ` · ${error.migrationId}` : ''}
            </p>
            <label className="text-xs font-medium uppercase tracking-wide text-text-300">
              {t('Error details')}
            </label>
            <textarea
              className="mt-1 min-h-32 w-full resize-y rounded-lg border border-input bg-bg-100 px-3 py-2.5 font-mono text-[12px] leading-5 text-text-100 focus:outline-none focus:ring-1 focus:ring-primary/50"
              aria-label={t('Error details')}
              value={diagnostics}
              onChange={(event) => {
                setDiagnostics(event.target.value)
                setSaved(false)
              }}
            />
          </div>

          <div className={dialogFooterClassName}>
            <Button asChild variant="outline" className="mr-auto">
              <a href={APP.links.docs} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden="true" />
                {t('Help Center')}
              </a>
            </Button>
            {saved ? (
              <span role="status" className="self-center text-sm text-muted-foreground">
                {t('Saved')}
              </span>
            ) : null}
            <Button type="button" onClick={save}>
              {t('Save diagnostics')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export { StartupIssueDialog }
