import { UsersRound, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogDescriptionClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { safeExternalHttpsUrl } from '@/lib/safe-external-url'

export const SomaWechatGroupDialog = ({
  open,
  onOpenChange,
  qrUrl,
  groupName,
  note
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  qrUrl?: string | null
  groupName?: string | null
  note?: string | null
}): React.JSX.Element => {
  const { t } = useTranslation()
  const safeQrUrl = safeExternalHttpsUrl(qrUrl)
  const hasQrUrl = Boolean(safeQrUrl)
  const [failedQrUrl, setFailedQrUrl] = useState<string | null>(null)
  const imageFailed = Boolean(safeQrUrl) && failedQrUrl === safeQrUrl
  const trimmedName = groupName?.trim()
  const trimmedNote = note?.trim()
  const handleOpenChange = (next: boolean): void => {
    if (!next) setFailedQrUrl(null)
    onOpenChange(next)
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          className={dialogPanelClassName('w-[min(92vw,380px)] overflow-hidden p-0')}
          aria-describedby={undefined}
        >
          <div className={dialogHeaderClassName}>
            <div className="flex items-center gap-2">
              <UsersRound className="size-4 text-primary" aria-hidden="true" />
              <Dialog.Title className={dialogTitleClassName}>
                {trimmedName || t('WeChat group')}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('Close')}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          <div className="flex flex-col items-center gap-4 p-5 text-center">
            {safeQrUrl && !imageFailed ? (
              <img
                src={safeQrUrl}
                alt={t('WeChat group QR code')}
                className="size-56 rounded-xl bg-white p-2.5 shadow-sm"
                onError={() => setFailedQrUrl(safeQrUrl ?? null)}
              />
            ) : (
              <p
                role={hasQrUrl ? 'alert' : 'status'}
                className="flex size-56 items-center justify-center rounded-xl border border-border-300 bg-bg-100/40 px-6 text-sm text-text-300"
              >
                {hasQrUrl
                  ? t('The WeChat group QR code could not be loaded. Please try again later.')
                  : t('The WeChat group QR code is not configured yet. Please try again later.')}
              </p>
            )}
            <div className="space-y-1">
              {imageFailed ? (
                <Button variant="outline" size="sm" onClick={() => setFailedQrUrl(null)}>
                  {t('Retry')}
                </Button>
              ) : hasQrUrl ? (
                <p className="text-sm font-medium text-text-000">
                  {t('Scan the QR code with WeChat to join the group.')}
                </p>
              ) : null}
              {trimmedNote ? <p className={dialogDescriptionClassName}>{trimmedNote}</p> : null}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
