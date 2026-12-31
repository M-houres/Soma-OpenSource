import { CheckCircle2, LoaderCircle, Ticket, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogDescriptionClassName,
  dialogFormInputClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { Input } from '@/components/ui/input'

import type { SomaCommerceRedemptionCodeResult } from '../../../../shared/soma-commerce'
import { emitSomaAccountChanged } from './soma-account-events'
import { somaCommerceOperationsError } from './soma-commerce-errors'

export const SomaRedemptionCodeDialog = ({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const showServerMessage = i18n.language.startsWith('zh')
  const [code, setCode] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [error, setError] = useState<string>()
  const [result, setResult] = useState<SomaCommerceRedemptionCodeResult>()

  useEffect(() => {
    if (open) return
    setCode('')
    setError(undefined)
    setResult(undefined)
    setRedeeming(false)
  }, [open])

  const redeem = async (): Promise<void> => {
    const normalized = code.trim().toUpperCase()
    if (normalized.length < 4 || redeeming) return
    const redeemCode = window.api?.somaCommerce?.redeemCode
    if (typeof redeemCode !== 'function') {
      setError(t('Redemption codes are unavailable in this build.'))
      return
    }
    setRedeeming(true)
    setError(undefined)
    setResult(undefined)
    try {
      const next = await redeemCode(normalized)
      setResult(next)
      setCode('')
      emitSomaAccountChanged()
    } catch (redeemError) {
      setError(somaCommerceOperationsError(redeemError, t, showServerMessage))
    } finally {
      setRedeeming(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          className={dialogPanelClassName('w-[min(92vw,520px)] overflow-hidden p-0')}
          aria-describedby={undefined}
        >
          <div className={dialogHeaderClassName}>
            <div className="flex items-center gap-2">
              <Ticket className="size-4 text-primary" aria-hidden="true" />
              <Dialog.Title className={dialogTitleClassName}>{t('Redeem code')}</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('Close')}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          <div className="p-5">
            <p className={dialogDescriptionClassName}>
              {t(
                'Enter a redemption code from a Soma campaign or partner. The reward is validated and credited by the operations service.'
              )}
            </p>
            <form
              className="mt-4 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                void redeem()
              }}
            >
              <Input
                aria-label={t('Redemption code')}
                className={dialogFormInputClassName}
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                autoComplete="off"
                spellCheck={false}
                placeholder={t('Enter redemption code')}
                disabled={redeeming}
              />
              <Button type="submit" disabled={redeeming || code.trim().length < 4}>
                {redeeming ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Ticket className="size-3.5" aria-hidden="true" />
                )}
                {t('Redeem')}
              </Button>
            </form>

            {error ? (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs leading-5 text-destructive"
              >
                {error}
              </p>
            ) : null}

            {result ? (
              <div
                role="status"
                className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.055] p-4"
              >
                <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  {t('Code redeemed')}
                </p>
                <p className="mt-1.5 text-xs leading-5 text-text-200">
                  {t('{{points}} points were added to your balance.', {
                    points: result.pointsGranted.toLocaleString(i18n.language)
                  })}
                </p>
                <p className="mt-1 text-xs text-text-300">
                  {t('Current balance: {{balance}} points', {
                    balance: result.balance.toLocaleString(i18n.language)
                  })}
                </p>
              </div>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
