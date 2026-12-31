import * as AlertDialog from '@/components/ui/alert-dialog'
import { AlertTriangle, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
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

type FullAccessConfirmationDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  disabled: boolean
  onConfirm: () => void
}

const FullAccessConfirmationDialog = ({
  open,
  onOpenChange,
  disabled,
  onConfirm
}: FullAccessConfirmationDialogProps): React.JSX.Element => {
  const { t } = useTranslation()

  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={dialogOverlayClassName} />
        <AlertDialog.Content
          className={dialogPanelClassName('w-[min(440px,calc(100vw-2rem))] overscroll-contain p-0')}
        >
          <div className={dialogHeaderClassName}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-status-warning-surface text-status-warning-foreground dark:bg-status-warning-dark-surface dark:text-status-warning-dark-foreground dark:bg-status-warning-dark-surface/40">
                <AlertTriangle className="size-5" strokeWidth={2} aria-hidden="true" />
              </span>
              <AlertDialog.Title className={dialogTitleClassName}>
                {t('Enable Full access?')}
              </AlertDialog.Title>
            </div>
            <AlertDialog.Cancel asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('Close')}
                className={dialogCloseButtonClassName}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </AlertDialog.Cancel>
          </div>
          <div className={dialogBodyClassName}>
            <AlertDialog.Description className={dialogDescriptionClassName}>
              {t(
                'The agent can run commands, change files, execute notebook code, and make network requests without asking first. Connector Block policies, Specialist capability scopes, missing credentials, and execution errors can still stop the run.'
              )}
            </AlertDialog.Description>
          </div>
          <div className={dialogFooterClassName}>
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="ghost" className={dialogCancelButtonClassName}>
                {t('Cancel')}
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button
                type="button"
                disabled={disabled}
                className="bg-status-warning-surface text-status-warning-foreground hover:bg-status-warning-surface/80 dark:bg-status-warning-dark-surface dark:text-status-warning-dark-foreground dark:hover:bg-status-warning-dark-surface/80"
                onClick={onConfirm}
              >
                {t('Enable')}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

export { FullAccessConfirmationDialog }
