import { LoaderCircle, LogIn, RefreshCw, ShieldCheck, UserRound, Wallet, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogBodyClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'

import type {
  SomaCommerceBalanceSummary,
  SomaCommerceAccountDeletion,
  SomaCommerceDevice,
  SomaCommerceInvoiceRequest,
  SomaCommerceOrder,
  SomaCommerceRefundRequest,
  SomaCommerceStatus,
  SomaCommerceWallet
} from '../../../../shared/soma-commerce'
import { SomaAccountCenter } from './SomaAccountCenter'
import { orderStatusLabel } from './soma-order-status'
import { emitSomaAccountBalanceChanged, emitSomaAccountChanged } from './soma-account-events'
import { SomaPhoneSignInForm } from './SomaPhoneSignInForm'
import { useSomaPublicConfig } from './soma-public-config-context'
import { isSomaCaseStoreEnabled } from './soma-case-store-gate'
import { confirmsAccountDeletion } from './soma-delete-confirmation'
import { somaCommerceOperationsError } from './soma-commerce-errors'

export const SomaAccountDialog = ({
  open,
  onOpenChange,
  onStatusChanged,
  returnFocusRef,
  initialSection
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onStatusChanged?: (status: SomaCommerceStatus) => void
  returnFocusRef?: React.RefObject<HTMLElement | null>
  initialSection?: 'topup' | 'usage'
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const showServerMessage = i18n.language.startsWith('zh')
  const { config, refresh: refreshPublicConfig } = useSomaPublicConfig()
  const [status, setStatus] = useState<SomaCommerceStatus>()
  const [wallet, setWallet] = useState<SomaCommerceWallet>()
  const [balanceSummary, setBalanceSummary] = useState<SomaCommerceBalanceSummary>()
  const [devices, setDevices] = useState<SomaCommerceDevice[]>([])
  const [refunds, setRefunds] = useState<SomaCommerceRefundRequest[]>([])
  const [invoices, setInvoices] = useState<SomaCommerceInvoiceRequest[]>([])
  const [deviceError, setDeviceError] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [activeOrder, setActiveOrder] = useState<SomaCommerceOrder>()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteCode, setDeleteCode] = useState('')
  const [deleteCodeExpiresAt, setDeleteCodeExpiresAt] = useState<number>()
  const [deleteCodeResendAt, setDeleteCodeResendAt] = useState<number>()
  const [deletion, setDeletion] = useState<SomaCommerceAccountDeletion>()
  const accountIdRef = useRef<string | undefined>(undefined)
  const accountIdInitializedRef = useRef(false)
  const onStatusChangedRef = useRef(onStatusChanged)

  useEffect(() => {
    onStatusChangedRef.current = onStatusChanged
  }, [onStatusChanged])

  const applyStatus = useCallback((next: SomaCommerceStatus) => {
    setStatus(next)
    onStatusChangedRef.current?.(next)
  }, [])

  const load = useCallback(async () => {
    const api = window.api?.somaCommerce
    if (!api) {
      setError(
        t('This build does not provide the Soma account API. Restart the app and try again.')
      )
      return
    }
    setBusy('status')
    setError(undefined)
    let accountChanged = false
    try {
      const next = await api.getStatus()
      const nextAccountId = next.authenticated ? next.account?.id : undefined
      if (!accountIdInitializedRef.current) {
        accountIdInitializedRef.current = true
        accountIdRef.current = nextAccountId
      } else if (nextAccountId !== accountIdRef.current) {
        accountIdRef.current = nextAccountId
        accountChanged = true
        setActiveOrder(undefined)
      }
      applyStatus(next)
      if (next.authenticated) {
        const [nextWallet, nextBalanceSummary] = await Promise.all([
          api.getWallet(),
          api.getBalanceSummary()
        ])
        setWallet(nextWallet)
        setBalanceSummary(nextBalanceSummary)
        try {
          setDevices(await api.listDevices())
          setDeviceError(undefined)
        } catch (deviceLoadError) {
          setDevices([])
          setDeviceError(somaCommerceOperationsError(deviceLoadError, t, showServerMessage))
        }
        try {
          setDeletion((await api.getAccountDeletion()) ?? undefined)
        } catch {
          setDeletion(undefined)
        }
        try {
          setRefunds(
            typeof api.listRefundRequests === 'function' ? await api.listRefundRequests() : []
          )
        } catch {
          setRefunds([])
        }
        try {
          setInvoices(
            typeof api.listInvoiceRequests === 'function' ? await api.listInvoiceRequests() : []
          )
        } catch {
          setInvoices([])
        }
      } else {
        setWallet(undefined)
        setBalanceSummary(undefined)
        setDevices([])
        setDeviceError(undefined)
        setDeletion(undefined)
        setRefunds([])
        setInvoices([])
      }
    } catch (loadError) {
      setError(somaCommerceOperationsError(loadError, t, showServerMessage))
    } finally {
      setBusy(undefined)
      if (accountChanged) emitSomaAccountChanged()
      // Account Center has just read status, wallet and balance. Publish that fact so the
      // sidebar footer refreshes now instead of showing an older balance beside this panel.
      emitSomaAccountBalanceChanged()
    }
  }, [applyStatus, showServerMessage, t])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void Promise.resolve().then(() => {
      if (cancelled) return
      void refreshPublicConfig()
      void load()
    })
    return () => {
      cancelled = true
    }
  }, [load, open, refreshPublicConfig])

  const run = async (name: string, operation: () => Promise<void>): Promise<void> => {
    setBusy(name)
    setError(undefined)
    setNotice(undefined)
    try {
      await operation()
    } catch (operationError) {
      setError(somaCommerceOperationsError(operationError, t, showServerMessage))
    } finally {
      setBusy(undefined)
    }
  }

  const refreshWalletSnapshot = async (): Promise<void> => {
    const [nextWallet, nextBalanceSummary] = await Promise.all([
      window.api.somaCommerce.getWallet(),
      window.api.somaCommerce.getBalanceSummary()
    ])
    setWallet(nextWallet)
    setBalanceSummary(nextBalanceSummary)
  }

  const cancelOrder = (orderId: string): Promise<void> =>
    run('order-cancel', async () => {
      await window.api.somaCommerce.cancelOrder(orderId)
      setActiveOrder(undefined)
      await refreshWalletSnapshot()
      setNotice(t('Order cancelled.'))
    })

  const logout = (): Promise<void> =>
    run('logout', async () => {
      await window.api.somaCommerce.logout()
      setActiveOrder(undefined)
      setWallet(undefined)
      setBalanceSummary(undefined)
      setDevices([])
      setDeviceError(undefined)
      setNotice(t('Signed out of Soma.'))
      await load()
    })

  const exportAccount = (): Promise<void> =>
    run('export', async () => {
      const data = await window.api.somaCommerce.exportAccount()
      const result = await window.api.saveBlobFile({
        suggestedName: `soma-account-export-${new Date().toISOString().slice(0, 10)}.json`,
        mimeType: 'application/json',
        data: new TextEncoder().encode(JSON.stringify(data, null, 2)).buffer as ArrayBuffer
      })
      setNotice(
        result.saved
          ? t('Account data was saved to the location you chose.')
          : t('Export cancelled. No account data was written.')
      )
    })

  const deleteAccount = (): Promise<void> =>
    run('delete-account', async () => {
      if (!confirmsAccountDeletion(deleteConfirmation, t)) return
      if (!/^\d{6}$/u.test(deleteCode)) return
      const requested = await window.api.somaCommerce.deleteAccount(deleteCode)
      setDeletion(requested)
      setActiveOrder(undefined)
      setDeleteOpen(false)
      setDeleteConfirmation('')
      setDeleteCode('')
      setDeleteCodeExpiresAt(undefined)
      setDeleteCodeResendAt(undefined)
      setNotice(
        t(
          'Account deletion is scheduled for {{date}}. Sign in again before then to cancel; after that date the account and {{points}} unused points are permanently deleted.',
          {
            date: new Date(requested.finalizeAt).toLocaleString(i18n.language),
            points: requested.forfeitedPoints.toLocaleString(i18n.language)
          }
        )
      )
      await load()
    })

  const requestDeleteCode = (): Promise<void> =>
    run('delete-code', async () => {
      const issued = await window.api.somaCommerce.requestAccountDeletionCode()
      setDeleteCodeExpiresAt(Date.now() + issued.expiresInSeconds * 1000)
      setDeleteCodeResendAt(Date.now() + issued.resendInSeconds * 1000)
      setNotice(
        t('Verification code sent to {{phone}}. It expires in {{minutes}} minutes.', {
          phone: issued.maskedPhone,
          minutes: Math.max(1, Math.round(issued.expiresInSeconds / 60))
        })
      )
    })

  const cancelDeletion = (): Promise<void> =>
    run('delete-cancel', async () => {
      await window.api.somaCommerce.cancelAccountDeletion()
      setDeletion(undefined)
      setNotice(t('Account deletion cancelled. Your account and unused points are active again.'))
      await load()
    })

  const revokeDevice = (deviceId: string): Promise<void> =>
    run(`device:${deviceId}`, async () => {
      const revocation = await window.api.somaCommerce.revokeDevice(deviceId)
      setNotice(
        revocation.alreadyRevoked
          ? t(
              'The device was already revoked; {{sessions}} more active sign-in sessions were revoked.',
              { sessions: revocation.revokedSessions }
            )
          : t('Device revoked, along with {{sessions}} sign-in sessions.', {
              sessions: revocation.revokedSessions
            })
      )
      await load()
    })

  const revokeOtherSessions = (): Promise<void> =>
    run('revoke-other-sessions', async () => {
      const result = await window.api.somaCommerce.revokeOtherSessions()
      setNotice(
        t('Revoked {{sessions}} other sign-in sessions. This session stays signed in.', {
          sessions: result.revokedSessions
        })
      )
      await load()
    })

  const createPackageOrder = (packageId: string): Promise<void> =>
    run(`package:${packageId}`, async () => {
      const order = await window.api.somaCommerce.createPackageOrder(packageId)
      setActiveOrder(order)
      setNotice(
        t(
          'Order {{orderNo}} created: {{status}}. Points are added only after the operations service confirms payment.',
          { orderNo: order.orderNo, status: orderStatusLabel(order.status, t) }
        )
      )
    })

  const onPaymentConfirmed = async (order: SomaCommerceOrder): Promise<void> => {
    setActiveOrder(order)
    setNotice(
      t(
        'The operations service confirmed payment for order {{orderNo}}. Refreshing points and history.',
        { orderNo: order.orderNo }
      )
    )
    await refreshWalletSnapshot()
  }

  // Every growth and trial surface is opt-in from server-side feature flags. A missing config
  // must not expose controls that operations has not enabled.
  const trialEnabled = config?.features.trial === true
  const customerService = config?.customerService
  const customerServiceRows = customerService
    ? [
        { label: t('Email'), value: customerService.email },
        { label: t('WeChat'), value: customerService.wechat },
        { label: t('QQ'), value: customerService.qq },
        { label: t('Phone'), value: customerService.phone },
        { label: t('Working hours'), value: customerService.workingHours }
      ].filter((row): row is { label: string; value: string } => Boolean(row.value))
    : []

  const showAccountSkeleton = open && !wallet && !error && (!status || status.authenticated)
  const expandedAccountSurface = Boolean(wallet || showAccountSkeleton || status?.authenticated)

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          className={dialogPanelClassName(
            expandedAccountSurface
              ? 'w-[min(94vw,960px)] overflow-hidden p-0'
              : 'w-[min(92vw,760px)] p-0'
          )}
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            const target = returnFocusRef?.current
            if (!target?.isConnected) return
            event.preventDefault()
            target.focus()
          }}
        >
          <div className={dialogHeaderClassName}>
            <div className="flex items-center gap-2">
              <UserRound className="size-4 text-primary" aria-hidden="true" />
              <Dialog.Title className={dialogTitleClassName}>{t('My Soma')}</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('Close')}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          <div
            className={
              expandedAccountSurface
                ? 'flex h-[min(72vh,680px)] min-h-[480px] min-w-0 flex-col overflow-hidden [overflow-wrap:anywhere]'
                : `${dialogBodyClassName} ${
                    status?.configured && status.reachable && !status.authenticated
                      ? 'overflow-visible'
                      : 'max-h-[70vh] overflow-y-auto'
                  }`
            }
          >
            {showAccountSkeleton ? (
              <div
                data-testid="soma-account-loading"
                aria-busy="true"
                className="flex h-full min-h-0 bg-bg-000"
              >
                <aside className="flex w-[224px] shrink-0 flex-col border-r border-border-300/90 bg-bg-100/55 p-3">
                  <div className="flex items-center gap-2.5 px-1">
                    <div className="size-9 shrink-0 animate-pulse rounded-[11px] bg-bg-300" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="h-3 w-24 animate-pulse rounded bg-bg-300" />
                      <div className="h-2.5 w-16 animate-pulse rounded bg-bg-200" />
                    </div>
                  </div>
                  <div className="mt-3 rounded-[10px] border border-border-300 bg-bg-000 p-3">
                    <div className="h-2.5 w-20 animate-pulse rounded bg-bg-200" />
                    <div className="mt-2.5 h-6 w-16 animate-pulse rounded bg-bg-300" />
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="h-2.5 w-20 animate-pulse rounded bg-bg-200" />
                      <div className="h-6 w-14 animate-pulse rounded-md bg-bg-300" />
                    </div>
                  </div>
                  <div className="mt-5 space-y-2">
                    {Array.from({ length: 6 }, (_, index) => (
                      <div key={index} className="h-8 animate-pulse rounded-md bg-bg-200/80" />
                    ))}
                  </div>
                </aside>
                <div className="min-w-0 flex-1 overflow-y-auto">
                  <div className="mx-auto w-full max-w-[760px] px-7 py-6">
                    <p className="flex items-center gap-2 text-xs text-text-300" role="status">
                      <LoaderCircle
                        className="size-3.5 animate-spin text-primary"
                        aria-hidden="true"
                      />
                      {t('Connecting to the Soma operations service...')}
                    </p>
                    <div className="mt-6 space-y-4">
                      <div className="h-5 w-40 animate-pulse rounded bg-bg-300" />
                      <div className="h-3 w-80 max-w-full animate-pulse rounded bg-bg-200" />
                      <div className="mt-6 grid gap-3 sm:grid-cols-3">
                        {Array.from({ length: 3 }, (_, index) => (
                          <div
                            key={index}
                            className="h-24 animate-pulse rounded-[12px] border border-border-300 bg-bg-100/60"
                          />
                        ))}
                      </div>
                      <div className="h-48 animate-pulse rounded-[12px] border border-border-300 bg-bg-100/60" />
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className={`rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive ${
                  expandedAccountSurface ? 'mx-5 mt-4 shrink-0' : 'mb-4'
                }`}
              >
                <p>{error}</p>
                <Button
                  className="mt-2"
                  variant="outline"
                  size="sm"
                  disabled={busy === 'status'}
                  onClick={() => void load()}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" /> {t('Retry')}
                </Button>
              </div>
            ) : null}
            {notice ? (
              <div
                className={`rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300 ${
                  expandedAccountSurface ? 'mx-5 mt-4 shrink-0' : 'mb-4'
                }`}
              >
                {notice}
              </div>
            ) : null}

            {status && (!status.configured || !status.reachable) ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm leading-6 text-amber-800 dark:text-amber-200">
                <p className="font-medium">{t('The Soma operations service is unavailable')}</p>
                <p className="mt-1">
                  {somaCommerceOperationsError(
                    status.error ?? t('The Soma operations service is unavailable.'),
                    t,
                    showServerMessage
                  )}{' '}
                  {t('Sign-in and orders are never faked while offline.')}
                </p>
                <Button className="mt-3" variant="outline" size="sm" onClick={() => void load()}>
                  <RefreshCw className="size-3.5" aria-hidden="true" /> {t('Retry')}
                </Button>
              </div>
            ) : null}

            {status?.configured && status.reachable && !status.authenticated ? (
              <div className="-m-5 overflow-hidden">
                <div className="grid sm:grid-cols-[260px_minmax(0,1fr)]">
                  <aside className="relative hidden overflow-hidden border-r border-border-300/70 bg-bg-100/65 p-6 sm:flex sm:flex-col">
                    <div
                      className="absolute inset-x-0 top-0 h-32 bg-primary/[0.035]"
                      aria-hidden="true"
                    />
                    <div className="relative">
                      <div className="grid size-11 place-items-center rounded-[13px] border border-primary/20 bg-bg-000 text-primary shadow-sm">
                        <LogIn className="size-[18px]" aria-hidden="true" />
                      </div>
                      <h2 className="mt-5 text-[20px] font-semibold tracking-[-0.035em] text-text-000">
                        {t('Sign in to Soma')}
                      </h2>
                      <p className="mt-2 text-xs leading-5 text-text-200">
                        {t(
                          'Sign in to sync points, orders and devices on the Soma desktop. Verification codes are sent by the operations service.'
                        )}
                      </p>
                      <div className="mt-5 space-y-2.5 text-xs text-text-200">
                        <p className="flex items-center gap-2">
                          <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
                          {t('Research data stays on this device')}
                        </p>
                        <p className="flex items-center gap-2">
                          <Wallet className="size-3.5 text-primary" aria-hidden="true" />
                          {t('Points and usage history sync with your account')}
                        </p>
                        <p className="flex items-center gap-2">
                          <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
                          {t('Review and revoke signed-in devices at any time')}
                        </p>
                      </div>
                    </div>
                  </aside>
                  <div className="flex min-w-0 flex-col justify-center p-6 sm:p-8">
                    <div className="mb-5">
                      <p className="text-[13px] font-semibold text-text-000">
                        {t('Sign in with your phone number')}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-text-300">
                        {t(
                          'Enter your phone number and the verification code to sign in and use the Soma account service.'
                        )}
                      </p>
                    </div>
                    <SomaPhoneSignInForm
                      onAuthenticated={async () => {
                        setWallet(undefined)
                        setBalanceSummary(undefined)
                        setNotice(t('Signed in.'))
                        await load()
                      }}
                    />
                  </div>
                </div>
                <div
                  data-testid="soma-local-data-boundary"
                  className="border-t border-border-300/70 bg-bg-100/35 px-6 py-3.5 text-xs leading-[17px] text-text-300"
                >
                  <p className="flex items-center gap-1.5 font-medium text-text-200">
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    {t('Account and local data boundary')}
                  </p>
                  <p className="mt-1">
                    {t(
                      isSomaCaseStoreEnabled(config)
                        ? 'Soma accounts cover only sign-in, points, orders, and case entitlements. Research projects, sessions, settings, and the local skill cache stay on this device; signing out or switching accounts does not delete them or sync them to another device.'
                        : 'Soma accounts cover only sign-in, points, and orders. Research projects, sessions, settings, and the local skill cache stay on this device; signing out or switching accounts does not delete them or sync them to another device.'
                    )}
                  </p>
                </div>
              </div>
            ) : null}

            {wallet ? (
              <div className="min-h-0 flex-1">
                <SomaAccountCenter
                  initialSection={initialSection}
                  wallet={wallet}
                  balanceSummary={balanceSummary}
                  devices={devices}
                  refunds={refunds}
                  invoices={invoices}
                  deviceError={deviceError}
                  busy={busy}
                  caseStoreEnabled={isSomaCaseStoreEnabled(config)}
                  trialEnabled={trialEnabled}
                  customerService={customerService}
                  customerServiceRows={customerServiceRows}
                  activeOrder={activeOrder}
                  deleteOpen={deleteOpen}
                  deleteConfirmation={deleteConfirmation}
                  deleteCode={deleteCode}
                  deleteCodeExpiresAt={deleteCodeExpiresAt}
                  deleteCodeResendAt={deleteCodeResendAt}
                  deletion={deletion}
                  onCreatePackageOrder={createPackageOrder}
                  onPaymentOrderChanged={setActiveOrder}
                  onPaymentConfirmed={onPaymentConfirmed}
                  onLogout={logout}
                  onExportAccount={exportAccount}
                  onToggleDelete={() => setDeleteOpen((value) => !value)}
                  onDeleteConfirmationChange={setDeleteConfirmation}
                  onDeleteCodeChange={setDeleteCode}
                  onRequestDeleteCode={requestDeleteCode}
                  onCancelDeletion={cancelDeletion}
                  onDeleteAccount={deleteAccount}
                  onRevokeDevice={revokeDevice}
                  onRevokeOtherSessions={revokeOtherSessions}
                  onCancelOrder={cancelOrder}
                />
              </div>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
