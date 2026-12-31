import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogCancelButtonClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import type { SaveArtifactLiteratureIntegrityBlock } from '../../../../shared/file-save'

type ArtifactLiteratureIntegrityDialogProps = {
  block: SaveArtifactLiteratureIntegrityBlock | undefined
  onCancel: () => void
  onConfirm: () => Promise<void>
}

const ArtifactLiteratureIntegrityDialog = ({
  block,
  ...props
}: ArtifactLiteratureIntegrityDialogProps): React.JSX.Element => (
  <ArtifactLiteratureIntegrityDialogSession key={block?.key ?? 'closed'} block={block} {...props} />
)

const ArtifactLiteratureIntegrityDialogSession = ({
  block,
  onCancel,
  onConfirm
}: ArtifactLiteratureIntegrityDialogProps): React.JSX.Element => {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const confirm = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await onConfirm()
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : t('Could not export this Artifact. Try again.')
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root
      open={Boolean(block)}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          className={dialogPanelClassName(
            'flex w-[min(560px,calc(100vw-2rem))] flex-col gap-4 p-5'
          )}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault()
          }}
          onInteractOutside={(event) => {
            if (busy) event.preventDefault()
          }}
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-danger-000/10 text-danger-000">
              <AlertTriangle className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <Dialog.Title className={dialogTitleClassName}>
                {t('Retracted or withdrawn references found')}
              </Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">
                {t(
                  'This Artifact cites {{count}} retracted or withdrawn reference(s). Exporting keeps the file bytes unchanged and records this acknowledgement.',
                  { count: block?.references.length ?? 0 }
                )}
              </Dialog.Description>
            </div>
          </div>

          {block ? (
            <div className="min-h-0 max-h-64 overflow-y-auto rounded-md border border-border-300/90 bg-bg-000/60">
              <p className="border-b border-border-300/90 px-3 py-2 text-xs font-medium text-text-100">
                {t('Review the retracted references before exporting:')}
              </p>
              <ul className="divide-y divide-border-300/70">
                {block.references.map((reference) => (
                  <li
                    key={`${reference.fileId}:${reference.versionId}:${reference.itemId}`}
                    className="space-y-1 px-3 py-2.5 text-xs"
                  >
                    <div className="font-medium text-text-000">
                      {t('{{name}} cites {{title}}', {
                        name: reference.suggestedName,
                        title: reference.title
                      })}
                    </div>
                    {reference.doi ? (
                      <div className="break-all font-mono text-xs text-muted-foreground">
                        {t('DOI')}: {reference.doi}
                      </div>
                    ) : null}
                    <div className="text-danger-000">
                      {reference.notices
                        .map((notice) =>
                          notice.date ? `${notice.type} (${notice.date})` : notice.type
                        )
                        .join(' · ')}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-danger-000">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className={dialogCancelButtonClassName}
              disabled={busy}
              data-testid="artifact-literature-export-cancel"
              onClick={onCancel}
            >
              {t('Cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              data-testid="artifact-literature-export-confirm"
              onClick={() => void confirm()}
            >
              {t('Export anyway')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export { ArtifactLiteratureIntegrityDialog }
export type { ArtifactLiteratureIntegrityDialogProps }
