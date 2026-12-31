import { CheckCircle2, LoaderCircle, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DiagnosticDetails } from '@/components/diagnostic-details'
import { Button } from '@/components/ui/button'
import { presentOperationError, type UserFacingError } from '@/lib/user-facing-error'

import type { SomaCommerceOrder } from '../../../../shared/soma-commerce'
import { orderStatusLabel } from './soma-order-status'

const terminalStatuses = new Set([
  'paid',
  'refund_review',
  'refunded',
  'expired',
  'cancelled',
  'payment_failed'
])

const latePaymentStatuses = new Set(['expired', 'cancelled'])
const latePaymentReconciliationWindowMs = 15 * 60 * 1000

const paymentCodeUrl = (order: SomaCommerceOrder): string | undefined => {
  const payload = order.payPayload
  if (!payload || typeof payload !== 'object') return undefined
  const value = payload.codeUrl
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export const SomaPaymentOrderPanel = ({
  order,
  onOrderChanged,
  onPaid
}: {
  order: SomaCommerceOrder
  onOrderChanged?: (order: SomaCommerceOrder) => void
  onPaid?: (order: SomaCommerceOrder) => void | Promise<void>
}): React.JSX.Element => {
  const { t } = useTranslation()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<UserFacingError>()
  const [localOrder, setLocalOrder] = useState(order)
  const [lastOrderProp, setLastOrderProp] = useState(order)
  const lastNotifiedPaidId = useRef<string | undefined>(undefined)
  const codeUrl = paymentCodeUrl(localOrder)
  const terminal = terminalStatuses.has(localOrder.status)
  const expiresAt = localOrder.expiresAt ? Date.parse(localOrder.expiresAt) : Number.NaN
  const lateReconciliation =
    latePaymentStatuses.has(localOrder.status) &&
    (!Number.isFinite(expiresAt) || Date.now() < expiresAt + latePaymentReconciliationWindowMs)
  const showsPaymentCode = !terminal

  if (order !== lastOrderProp) {
    setLastOrderProp(order)
    setLocalOrder(order)
  }

  const refresh = useCallback(async (): Promise<void> => {
    if (checking || (terminalStatuses.has(localOrder.status) && !lateReconciliation)) return
    setChecking(true)
    setError(undefined)
    try {
      const next = await window.api.somaCommerce.getOrder(localOrder.id)
      setLocalOrder(next)
      onOrderChanged?.(next)
      if (next.status === 'paid' && lastNotifiedPaidId.current !== next.id) {
        lastNotifiedPaidId.current = next.id
        await onPaid?.(next)
      }
    } catch (refreshError) {
      setError(presentOperationError(refreshError, t('Could not refresh the payment status.')))
    } finally {
      setChecking(false)
    }
  }, [checking, lateReconciliation, localOrder.id, localOrder.status, onOrderChanged, onPaid, t])

  useEffect(() => {
    if (terminal && !lateReconciliation) return
    const timer = window.setInterval(() => void refresh(), 4_000)
    return () => window.clearInterval(timer)
  }, [refresh, lateReconciliation, terminal])

  return (
    <div className="rounded-xl border border-border-300 bg-bg-100 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-text-300">
            {t('Order {{orderNo}}', { orderNo: localOrder.orderNo })}
          </p>
          <p className="mt-1 text-sm font-semibold text-text-000">
            {orderStatusLabel(localOrder.status, t)} · ¥{(localOrder.amountCents / 100).toFixed(2)}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={checking || (terminal && !lateReconciliation)}
          onClick={() => void refresh()}
        >
          {checking ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
          {t('Refresh status')}
        </Button>
      </div>

      {codeUrl && showsPaymentCode ? (
        <div className="mt-4 flex flex-col items-center rounded-lg bg-white p-4">
          <QRCodeSVG value={codeUrl} size={184} level="M" marginSize={2} />
          <p className="mt-3 flex items-center gap-1.5 text-xs text-neutral-700">
            <QrCode className="size-3.5" aria-hidden="true" />
            {t(
              'Scan with WeChat to pay. The operations service confirms payment; this page never marks an order as paid on its own.'
            )}
          </p>
        </div>
      ) : showsPaymentCode ? (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-amber-800 dark:text-amber-200">
          {t(
            'The operations service did not return a WeChat payment QR code. Check whether payment is configured, or try again later.'
          )}
        </p>
      ) : null}

      {localOrder.status === 'paid' ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          {t('The operations service confirmed payment.')}
        </p>
      ) : null}
      {error ? (
        <div className="mt-3">
          <p className="text-xs text-destructive">{error.message}</p>
          {error.detail ? <DiagnosticDetails detail={error.detail} /> : null}
        </div>
      ) : null}
    </div>
  )
}
