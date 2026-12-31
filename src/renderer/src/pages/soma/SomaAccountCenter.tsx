import {
  BadgeCheck,
  BarChart3,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  FileText,
  Gift,
  LogOut,
  Monitor,
  ReceiptText,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserRound,
  Wallet
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { dialogFormInputClassName } from '@/components/ui/dialog-chrome'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { safeExternalHttpUrl } from '@/lib/safe-external-url'

import type {
  SomaCommerceAccountDeletion,
  SomaCommerceBalanceSummary,
  SomaCommerceDevice,
  SomaCommerceInvoiceRequest,
  SomaCommerceOrder,
  SomaCommerceRefundRequest,
  SomaCommerceWallet
} from '../../../../shared/soma-commerce'
import { SomaPhoneSecurityPanel } from './SomaPhoneSecurityPanel'
import { orderStatusLabel } from './soma-order-status'
import { SomaPaymentOrderPanel } from './SomaPaymentOrderPanel'
import { useSomaPublicConfig } from './soma-public-config-context'
import { confirmsAccountDeletion } from './soma-delete-confirmation'
import { somaSpendablePoints, somaTrialState } from './soma-points'

const formatYuan = (cents: number): string => `¥${(cents / 100).toFixed(2)}`

const SUPPORT_FAQ = [
  {
    question: 'I did not receive a verification code. What should I do?',
    answer:
      'Check that the phone number is correct, then retry after confirming your network is working. If the code still does not arrive, contact support with your phone number and the time you tried.'
  },
  {
    question: 'What are points used for?',
    answer:
      'Points pay for hosted model calls. Every charge appears under Usage and activity, and you can buy more under Point top-up.'
  },
  {
    question: 'Where is my research data stored?',
    answer:
      'Projects, sessions, settings, and the skill cache stay on this computer. Your account only covers sign-in, points, orders, and case entitlements. Signing out or switching accounts does not delete local data.'
  },
  {
    question: 'How do research packages relate to Skills?',
    answer:
      'A research package groups Skills by research area. You can install a whole package or only the Skills you need, and manage everything under Research skills.'
  }
] as const

const maskPhone = (phone: string): string => {
  if (phone.includes('*')) return phone
  const digits = phone.replace(/\D/gu, '')
  if (digits.length < 7) return phone
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`
}

const formatNumber = (value: number, locale: string): string => value.toLocaleString(locale)

const formatDate = (value: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value)
  )

const refundStatusLabel = (status: string, t: Translate): string => {
  switch (status) {
    case 'pending':
      return t('Refund under review')
    case 'approved':
      return t('Refund approved, awaiting payout')
    case 'rejected':
      return t('Refund request rejected')
    case 'cancelled':
      return t('Refund request withdrawn')
    case 'completed':
      return t('Refund completed')
    default:
      return t('Refund request')
  }
}

const invoiceStatusLabel = (status: string, t: Translate): string => {
  switch (status) {
    case 'pending':
      return t('Invoice under review')
    case 'issued':
      return t('Invoice issued')
    case 'rejected':
      return t('Invoice request rejected')
    case 'cancelled':
      return t('Invoice request withdrawn')
    default:
      return t('Invoice request')
  }
}

type Translate = (key: string) => string

const devicePlatformLabel = (platform: SomaCommerceDevice['platform'], t: Translate): string => {
  switch (platform) {
    case 'windows':
      return 'Windows'
    case 'macos':
      return 'macOS'
    case 'linux':
      return 'Linux'
    default:
      return t('Unknown platform')
  }
}

const ledgerEntryLabel = (entryType: string, t: Translate): string => {
  switch (entryType) {
    case 'trial_grant':
      return t('Trial points credited')
    case 'recharge':
      return t('Points top-up')
    case 'usage_charge':
    case 'model_usage':
      return t('Model usage')
    case 'admin_adjustment':
      return t('Operations adjustment')
    case 'invitee_reward':
      return t('Invitee reward')
    case 'inviter_reward':
      return t('Inviter reward')
    case 'campaign_reward':
      return t('Campaign reward')
    case 'refund_reversal':
      return t('Refund reversal')
    case 'expiration':
      return t('Points expired')
    case 'account_deletion_forfeiture':
      return t('Account deletion forfeiture')
    case 'daily_sign_reward':
      return t('Daily check-in reward')
    case 'redemption_code_reward':
      return t('Redemption code reward')
    default:
      return t('Points change')
  }
}

type CustomerService = {
  helpUrl?: string | null
}

type SomaAccountSection = 'usage' | 'topup' | 'orders' | 'security' | 'support'

type AccountNavItem = {
  id: SomaAccountSection
  label: string
  icon: LucideIcon
}

const AccountNavButton = ({
  item,
  active,
  onClick
}: {
  item: AccountNavItem
  active: boolean
  onClick: () => void
}): React.JSX.Element => {
  const Icon = item.icon
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'border-border-300/80 bg-bg-000 font-medium text-text-000 shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
          : 'border-transparent text-text-300 hover:bg-bg-200/55 hover:text-text-000'
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{item.label}</span>
    </button>
  )
}

export type SomaAccountCenterProps = {
  wallet: SomaCommerceWallet
  balanceSummary?: SomaCommerceBalanceSummary
  devices: SomaCommerceDevice[]
  refunds?: SomaCommerceRefundRequest[]
  invoices?: SomaCommerceInvoiceRequest[]
  deviceError?: string
  busy?: string
  caseStoreEnabled: boolean
  trialEnabled: boolean
  customerService?: CustomerService | null
  customerServiceRows: Array<{ label: string; value: string }>
  activeOrder?: SomaCommerceOrder
  deleteOpen: boolean
  deleteConfirmation: string
  deleteCode: string
  deleteCodeExpiresAt?: number
  deleteCodeResendAt?: number
  deletion?: SomaCommerceAccountDeletion
  onCreatePackageOrder: (packageId: string) => Promise<void>
  onPaymentOrderChanged: (order: SomaCommerceOrder) => void
  onPaymentConfirmed: (order: SomaCommerceOrder) => Promise<void>
  onLogout: () => Promise<void>
  onExportAccount: () => Promise<void>
  onToggleDelete: () => void
  onDeleteConfirmationChange: (value: string) => void
  onDeleteCodeChange: (value: string) => void
  onRequestDeleteCode: () => Promise<void>
  onCancelDeletion: () => Promise<void>
  onDeleteAccount: () => Promise<void>
  onRevokeDevice: (deviceId: string) => Promise<void>
  onRevokeOtherSessions: () => Promise<void>
  onCancelOrder?: (orderId: string) => Promise<void>
  initialSection?: 'topup' | 'usage'
}

export const SomaAccountCenter = ({
  wallet,
  balanceSummary,
  devices,
  refunds = [],
  invoices = [],
  deviceError,
  busy,
  caseStoreEnabled,
  trialEnabled,
  customerService,
  customerServiceRows,
  activeOrder,
  deleteOpen,
  deleteConfirmation,
  deleteCode,
  deleteCodeExpiresAt,
  deleteCodeResendAt,
  deletion,
  onCreatePackageOrder,
  onPaymentOrderChanged,
  onPaymentConfirmed,
  onLogout,
  onExportAccount,
  onToggleDelete,
  onDeleteConfirmationChange,
  onDeleteCodeChange,
  onRequestDeleteCode,
  onCancelDeletion,
  onDeleteAccount,
  onRevokeDevice,
  onRevokeOtherSessions,
  onCancelOrder,
  initialSection
}: SomaAccountCenterProps): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const { config } = useSomaPublicConfig()
  const forfeitablePoints = wallet?.account.balance ?? balanceSummary?.balance ?? 0
  const [activeSection, setActiveSection] = useState<SomaAccountSection>(initialSection ?? 'usage')
  const [selectedOrder, setSelectedOrder] = useState<SomaCommerceOrder | undefined>(activeOrder)
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string>()
  const [resendNow, setResendNow] = useState<number>(() => Date.now())
  const [expandedLists, setExpandedLists] = useState<ReadonlySet<string>>(() => new Set())

  const isListExpanded = (key: string): boolean => expandedLists.has(key)
  const toggleList = (key: string): void => {
    setExpandedLists((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  useEffect(() => {
    setSelectedOrder(activeOrder)
  }, [activeOrder])

  useEffect(() => {
    if (!deleteCodeResendAt) return
    setResendNow(Date.now())
    const timer = window.setInterval(() => {
      const now = Date.now()
      setResendNow(now)
      if (now >= deleteCodeResendAt) window.clearInterval(timer)
    }, 1_000)
    return () => window.clearInterval(timer)
  }, [deleteCodeResendAt])

  const deleteCodeResendSeconds = deleteCodeResendAt
    ? Math.max(0, Math.ceil((deleteCodeResendAt - resendNow) / 1_000))
    : 0

  useEffect(() => {
    if (initialSection) setActiveSection(initialSection)
  }, [initialSection])

  const points = somaSpendablePoints(balanceSummary, wallet.account.balance)
  const trial = balanceSummary?.trial
  const trialState = trial ? somaTrialState(trial) : undefined
  const displayName = wallet.account.displayName?.trim()
  const maskedPhone = maskPhone(wallet.account.phone)
  const profileInitial = (displayName || maskedPhone).slice(0, 1).toUpperCase()

  // An empty package list is the server-s own statement that nothing can be bought right now:
  // paid sales are closed or the catalog is empty. Do not advertise an action we cannot fulfil.
  const topUpAvailable = wallet.packages.length > 0
  const packagePointRates = wallet.packages.map((item) =>
    item.priceCents > 0 ? Math.round(item.points / (item.priceCents / 100)) : 0
  )
  const recommendedPackageIndex = packagePointRates.reduce((bestIndex, rate, index) => {
    if (rate <= 0) return bestIndex
    if (bestIndex < 0) return index
    const bestRate = packagePointRates[bestIndex] ?? 0
    if (rate !== bestRate) return rate > bestRate ? index : bestIndex
    return wallet.packages[index]!.points > wallet.packages[bestIndex]!.points ? index : bestIndex
  }, -1)
  const trialProgress =
    trial && trialState === 'active' && trial.pointsGranted > 0
      ? Math.max(0, Math.min(100, (trial.pointsRemaining / trial.pointsGranted) * 100))
      : 0
  const accountItems: AccountNavItem[] = [
    { id: 'usage', label: t('Usage and activity'), icon: BarChart3 },
    { id: 'topup', label: t('Point top-up'), icon: Wallet },
    { id: 'orders', label: t('Orders'), icon: ReceiptText }
  ]
  const systemItems: AccountNavItem[] = [
    { id: 'security', label: t('Devices and account'), icon: ShieldCheck },
    { id: 'support', label: t('Help and support'), icon: CircleHelp }
  ]
  const navGroups = [
    { label: t('Account'), items: accountItems },
    { label: t('System'), items: systemItems }
  ]
  const sectionCopy = {
    usage: {
      title: t('Usage and activity'),
      description: t('Review model consumption and point ledger entries.')
    },
    topup: {
      title: t('Point top-up'),
      description: topUpAvailable
        ? t('Points are credited after the operations service confirms payment.')
        : t('Review your point balance, packages, and top-up history.')
    },
    orders: {
      title: t('Orders and entitlements'),
      description: caseStoreEnabled
        ? t('Review top-up orders and the case entitlements attached to this account.')
        : t('Review top-up orders and point credit records for this account.')
    },
    security: {
      title: t('Devices and account'),
      description: t('Manage signed-in devices, export account data, or close the account.')
    },
    support: {
      title: t('Help and support'),
      description: t('Contact the Soma operations team or open the help center.')
    }
  } satisfies Record<SomaAccountSection, { title: string; description: string }>
  const resolvedActiveSection = activeSection
  const activeCopy = sectionCopy[resolvedActiveSection]

  const sectionTestId = resolvedActiveSection === 'topup' ? 'soma-topup-section' : undefined

  return (
    <div className="flex h-full min-h-0 bg-bg-000">
      <aside className="flex w-[236px] shrink-0 flex-col border-r border-border-300/80 bg-bg-100/60">
        <div
          data-testid="soma-account-summary"
          className="shrink-0 border-b border-border-300/80 p-4"
        >
          <div className="flex items-center gap-2.5 px-1">
            <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-primary/12 text-sm font-semibold text-primary">
              {displayName ? profileInitial : <UserRound className="size-4" aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-text-000">
                {displayName || maskedPhone}
              </p>
              <p className="mt-0.5 truncate text-xs text-text-300">
                {displayName ? maskedPhone : t('Signed in')}
              </p>
            </div>
          </div>

          <div
            data-testid="soma-account-summary-card"
            className="mt-3 rounded-[10px] border border-primary/15 bg-gradient-to-br from-primary/10 via-bg-000 to-bg-100 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-300">{t('Points balance')}</span>
              <button
                type="button"
                data-testid="soma-account-summary-usage"
                className="inline-flex items-center gap-0.5 rounded-sm text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={t('Usage analysis')}
                onClick={() => setActiveSection('usage')}
              >
                {t('Usage analysis')}
                <ChevronRight className="size-3" aria-hidden="true" />
              </button>
            </div>
            <p
              data-testid="soma-account-summary-balance"
              className="mt-1.5 text-[24px] font-semibold leading-8 tabular-nums tracking-[-0.04em] text-text-000"
            >
              {formatNumber(points, i18n.language)}
            </p>
            <div className="mt-1.5 flex justify-end">
              <button
                type="button"
                data-testid="soma-account-summary-topup"
                disabled={!topUpAvailable}
                title={topUpAvailable ? undefined : t('Top-up is not open yet')}
                className="shrink-0 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-bg-300 disabled:text-text-300 disabled:opacity-100"
                onClick={() => setActiveSection('topup')}
              >
                {t('Top up')}
              </button>
            </div>
          </div>
        </div>
        <nav
          data-testid="soma-account-nav"
          aria-label={t('Account')}
          className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-4 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border-300/60"
        >
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-text-300/80">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <AccountNavButton
                    key={item.id}
                    item={item}
                    active={resolvedActiveSection === item.id}
                    onClick={() => setActiveSection(item.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      <section
        data-testid={sectionTestId}
        aria-labelledby="soma-account-section-title"
        className="min-w-0 flex-1 overflow-y-auto [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border-300/60"
      >
        <div className="mx-auto w-full max-w-[820px] px-8 py-7">
          <header className="border-b border-border-300/80 pb-5">
            <h2
              id="soma-account-section-title"
              className="text-[22px] font-semibold leading-7 tracking-[-0.03em] text-text-000"
            >
              {activeCopy.title}
            </h2>
            <p className="mt-1.5 max-w-[68ch] text-[13px] leading-5 text-text-300">
              {activeCopy.description}
            </p>
          </header>

          <div className="mt-5 space-y-5">
            {deletion?.status === 'pending' ? (
              <div
                data-testid="soma-account-deletion-pending"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-amber-500/25 bg-amber-500/5 px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-medium text-amber-800 dark:text-amber-200">
                    {t('Deletion pending')}
                  </p>
                  <p className="mt-0.5 text-amber-700/90 dark:text-amber-300/90">
                    {t('Scheduled for {{date}}', {
                      date: formatDate(deletion.finalizeAt, i18n.language)
                    })}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setActiveSection('security')}>
                  {t('Review details')}
                </Button>
              </div>
            ) : null}
            {resolvedActiveSection === 'usage' ? (
              <div className="space-y-7">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-text-000">{t('Points activity')}</h3>
                    <span className="text-xs text-text-300">{t('Server ledger')}</span>
                  </div>
                  <div className="mt-2 divide-y divide-border-300/80 overflow-hidden rounded-[14px] border border-border-300/80 bg-bg-000">
                    {(isListExpanded('ledger') ? wallet.ledger : wallet.ledger.slice(0, 8)).map(
                      (entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-4 px-4 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-text-000">
                              {ledgerEntryLabel(entry.entryType, t)}
                            </p>
                            <p className="mt-0.5 text-text-300">
                              {t('Balance {{balance}}', {
                                balance: formatNumber(entry.balanceAfter, i18n.language)
                              })}{' '}
                              · {formatDate(entry.createdAt, i18n.language)}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 font-semibold tabular-nums ${
                              entry.amount > 0 ? 'text-primary' : 'text-text-000'
                            }`}
                          >
                            {entry.amount > 0 ? '+' : ''}
                            {formatNumber(entry.amount, i18n.language)} {t('points')}
                          </span>
                        </div>
                      )
                    )}
                    {wallet.ledger.length === 0 ? (
                      <p className="px-4 py-8 text-center text-xs text-text-300">
                        {t('No point activity yet.')}
                      </p>
                    ) : null}
                    {wallet.ledger.length > 8 ? (
                      <button
                        type="button"
                        className="w-full px-4 py-2.5 text-center text-xs font-medium text-primary transition-colors hover:bg-bg-100/60"
                        onClick={() => toggleList('ledger')}
                      >
                        {isListExpanded('ledger')
                          ? t('Show less')
                          : `${t('Show all')} (${wallet.ledger.length})`}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-text-000">{t('Model usage')}</h3>
                  <div className="mt-2 divide-y divide-border-300/80 overflow-hidden rounded-[14px] border border-border-300/80 bg-bg-000">
                    {(isListExpanded('usage') ? wallet.usage : wallet.usage.slice(0, 8)).map(
                      (item) => (
                        <div key={item.id} className="px-4 py-3 text-xs">
                          <div className="flex items-center justify-between gap-4">
                            <span className="font-medium text-text-000">{item.modelKey}</span>
                            <span className="tabular-nums text-text-000">
                              -{formatNumber(item.chargedPoints, i18n.language)} {t('points')}
                            </span>
                          </div>
                          <p className="mt-1 text-text-300">
                            {t('Input {{input}} · cached {{cached}} · output {{output}}', {
                              input: formatNumber(item.inputTokens, i18n.language),
                              cached: formatNumber(item.cachedInputTokens, i18n.language),
                              output: formatNumber(item.outputTokens, i18n.language)
                            })}
                          </p>
                          <p className="mt-0.5 text-text-300">
                            {formatDate(item.createdAt, i18n.language)}
                          </p>
                        </div>
                      )
                    )}
                    {wallet.usage.length === 0 ? (
                      <p className="px-4 py-8 text-center text-xs text-text-300">
                        {t('No model calls yet.')}
                      </p>
                    ) : null}
                    {wallet.usage.length > 8 ? (
                      <button
                        type="button"
                        className="w-full px-4 py-2.5 text-center text-xs font-medium text-primary transition-colors hover:bg-bg-100/60"
                        onClick={() => toggleList('usage')}
                      >
                        {isListExpanded('usage')
                          ? t('Show less')
                          : `${t('Show all')} (${wallet.usage.length})`}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {resolvedActiveSection === 'topup' ? (
              <div className="space-y-5">
                <div
                  data-testid="soma-topup-balance"
                  className="flex flex-col gap-4 rounded-[16px] border border-border-300/80 bg-bg-100/55 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-primary/10 text-primary">
                      <Wallet className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-xs font-medium text-text-300">{t('Points balance')}</p>
                      <p className="mt-0.5 text-[28px] font-semibold leading-none tabular-nums tracking-[-0.045em] text-text-000">
                        {formatNumber(points, i18n.language)}
                      </p>
                    </div>
                  </div>
                  <p className="max-w-[360px] text-xs leading-5 text-text-300">
                    {t(
                      'Points pay for hosted model calls. Every charge appears under Usage and activity, and you can buy more under Point top-up.'
                    )}
                  </p>
                </div>

                {activeOrder &&
                (activeOrder.status === 'pending_payment' ||
                  activeOrder.status === 'payment_created') ? (
                  <p className="flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/[0.055] px-3 py-2 text-xs text-text-300">
                    <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                    {t('Waiting for payment')}
                  </p>
                ) : null}
                {activeOrder ? (
                  <SomaPaymentOrderPanel
                    order={activeOrder}
                    onOrderChanged={onPaymentOrderChanged}
                    onPaid={onPaymentConfirmed}
                  />
                ) : null}
                {topUpAvailable ? (
                  <div
                    data-testid="soma-topup-package-list"
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                  >
                    {wallet.packages.map((item, index) => {
                      const pointRate = packagePointRates[index] ?? 0
                      const isRecommended = index === recommendedPackageIndex
                      return (
                        <div
                          key={item.id}
                          data-package-code={item.code}
                          data-recommended={isRecommended ? 'true' : undefined}
                          className={cn(
                            'relative flex min-h-[220px] flex-col rounded-[18px] border p-4 transition-[border-color,box-shadow,background-color] duration-150',
                            isRecommended
                              ? 'border-primary/40 bg-primary/[0.04] shadow-[0_12px_32px_rgba(0,110,99,0.08)]'
                              : 'border-border-300/80 bg-bg-100 hover:border-primary/25'
                          )}
                        >
                          <div className="flex min-h-7 items-start justify-between gap-3">
                            <h3 className="text-[14px] font-semibold text-text-000">{item.name}</h3>
                            {isRecommended ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/20 bg-bg-000 px-2 py-0.5 text-xs font-semibold text-primary">
                                <BadgeCheck className="size-3" aria-hidden="true" />
                                {t('Best value')}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-3">
                            <span className="text-[34px] font-semibold leading-none tabular-nums tracking-[-0.055em] text-text-000">
                              {formatYuan(item.priceCents)}
                            </span>
                          </div>
                          <p className="mt-2 min-h-9 text-xs leading-5 text-text-300">
                            {item.description}
                          </p>
                          <div className="mt-2 flex flex-1 flex-wrap items-center gap-x-2 gap-y-1 border-t border-border-300/70 pt-2 text-xs leading-5">
                            <span className="inline-flex items-center gap-1.5 text-text-200">
                              <span
                                aria-hidden="true"
                                className="size-1.5 rounded-full bg-primary"
                              />
                              {formatNumber(item.points, i18n.language)} {t('points')}
                            </span>
                            {pointRate > 0 ? (
                              <span className="inline-flex items-center gap-1.5 text-text-300">
                                <span
                                  aria-hidden="true"
                                  className="size-1 rounded-full bg-border-300"
                                />
                                {t('Points per yuan: {{points}}', {
                                  points: formatNumber(pointRate, i18n.language)
                                })}
                              </span>
                            ) : null}
                          </div>
                          <Button
                            className="mt-3 h-9 w-full rounded-lg"
                            size="sm"
                            variant={isRecommended ? 'default' : 'outline'}
                            disabled={Boolean(busy)}
                            onClick={() => void onCreatePackageOrder(item.id)}
                          >
                            {t('Create order')}
                          </Button>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div
                    data-testid="soma-topup-closed"
                    className="overflow-hidden rounded-[18px] border border-border-300/80 bg-bg-100/55"
                  >
                    <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border-300/80 bg-bg-000 text-text-300">
                          <CircleHelp className="size-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-[13px] font-semibold text-text-000">
                            {t('Point top-up')}
                          </p>
                          <p className="mt-1 max-w-[52ch] text-xs leading-5 text-text-300">
                            {t('Top-up is not open yet. Your current points remain usable.')}
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 justify-self-start rounded-lg sm:justify-self-end"
                        onClick={() => setActiveSection('support')}
                      >
                        {t('Help and support')}
                      </Button>
                    </div>
                    {customerServiceRows.length > 0 ? (
                      <div className="border-t border-border-300/70 bg-bg-000/45 px-5 py-3 text-xs leading-5 text-text-300">
                        <p className="font-medium text-text-200">{t('Questions? Contact us:')}</p>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 [overflow-wrap:anywhere]">
                          {customerServiceRows.map((row) => (
                            <span key={`${row.label}:${row.value}`}>
                              {row.label} {row.value}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
                {trialEnabled && trial ? (
                  <div className="rounded-[14px] border border-border-300/70 bg-bg-100/40 px-4 py-3 text-xs">
                    <div className="flex items-start gap-2.5">
                      <Gift className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-medium text-text-000">{t('New-user trial')}</p>
                          <span className="tabular-nums text-text-300">
                            {Math.round(trialProgress)}%
                          </span>
                        </div>
                        <p className="mt-0.5 leading-5 text-text-300">
                          {trialState === 'active'
                            ? t('{{remaining}} of {{granted}} trial points remaining', {
                                remaining: formatNumber(trial.pointsRemaining, i18n.language),
                                granted: formatNumber(trial.pointsGranted, i18n.language)
                              })
                            : trialState === 'expired'
                              ? t('Expired {{date}}', {
                                  date: formatDate(trial.expiresAt, i18n.language)
                                })
                              : `${t('Trial points used up')} · ${t('Expires {{date}}', {
                                  date: formatDate(trial.expiresAt, i18n.language)
                                })}`}
                        </p>
                        <div
                          className="mt-2 h-1 overflow-hidden rounded-full bg-bg-300"
                          aria-hidden="true"
                        >
                          <span
                            className="block h-full rounded-full bg-primary transition-[width] duration-300"
                            style={{ width: `${trialProgress}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {resolvedActiveSection === 'orders' ? (
              <div className={caseStoreEnabled ? 'grid gap-6 lg:grid-cols-2' : ''}>
                <div>
                  <h3 className="text-sm font-semibold text-text-000">{t('Orders')}</h3>
                  <div className="mt-2 divide-y divide-border-300/80 overflow-hidden rounded-[14px] border border-border-300/80 bg-bg-000">
                    {(isListExpanded('orders') ? wallet.orders : wallet.orders.slice(0, 10)).map(
                      (order) => {
                        const openRefund = refunds.find(
                          (item) =>
                            item.orderId === order.id &&
                            (item.status === 'pending' || item.status === 'approved')
                        )
                        const openInvoice = invoices.find(
                          (item) =>
                            item.orderId === order.id &&
                            (item.status === 'pending' || item.status === 'issued')
                        )
                        const canContinue =
                          order.status === 'pending_payment' || order.status === 'payment_created'
                        const canCancel = [
                          'pending_payment',
                          'payment_created',
                          'payment_failed'
                        ].includes(order.status)
                        return (
                          <div
                            key={order.id}
                            className="px-4 py-3.5 text-xs transition-colors hover:bg-bg-100/45"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span className="truncate font-medium text-text-000">
                                {order.orderNo}
                              </span>
                              <span className="shrink-0 rounded-full bg-bg-200/70 px-2 py-0.5 text-xs font-medium text-text-300">
                                {orderStatusLabel(order.status, t)}
                              </span>
                            </div>
                            <p className="mt-1 text-text-300">
                              {formatYuan(order.amountCents)} ·{' '}
                              {order.kind === 'credit_package'
                                ? t('Point top-up')
                                : t('Case purchase')}{' '}
                              · {formatDate(order.createdAt, i18n.language)}
                            </p>
                            {openRefund ? (
                              <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                                {refundStatusLabel(openRefund.status, t)}
                              </p>
                            ) : null}
                            {openInvoice ? (
                              <p className="mt-2 text-xs text-sky-700 dark:text-sky-300">
                                {invoiceStatusLabel(openInvoice.status, t)}
                                {openInvoice.status === 'issued' && openInvoice.invoiceNumber
                                  ? ` · ${openInvoice.invoiceNumber}`
                                  : ''}
                              </p>
                            ) : null}
                            {canContinue || (canCancel && onCancelOrder) ? (
                              <div className="mt-2 flex flex-wrap gap-2">
                                {canContinue ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setSelectedOrder(order)}
                                  >
                                    {t('Continue payment')}
                                  </Button>
                                ) : null}
                                {canCancel && onCancelOrder ? (
                                  confirmCancelOrderId === order.id ? (
                                    <>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-destructive"
                                        disabled={Boolean(busy)}
                                        onClick={() => {
                                          void onCancelOrder(order.id).finally(() => {
                                            setConfirmCancelOrderId(undefined)
                                            setSelectedOrder(undefined)
                                          })
                                        }}
                                      >
                                        {t('Confirm cancellation')}
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => setConfirmCancelOrderId(undefined)}
                                      >
                                        {t('Keep order')}
                                      </Button>
                                    </>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setConfirmCancelOrderId(order.id)}
                                    >
                                      {t('Cancel order')}
                                    </Button>
                                  )
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        )
                      }
                    )}
                    {wallet.orders.length > 10 ? (
                      <button
                        type="button"
                        className="w-full px-4 py-2.5 text-center text-xs font-medium text-primary transition-colors hover:bg-bg-100/60"
                        onClick={() => toggleList('orders')}
                      >
                        {isListExpanded('orders')
                          ? t('Show less')
                          : `${t('Show all')} (${wallet.orders.length})`}
                      </button>
                    ) : null}
                    {wallet.orders.length === 0 ? (
                      <p className="px-4 py-8 text-center text-xs text-text-300">
                        {t('No orders yet.')}
                      </p>
                    ) : null}
                  </div>
                  {selectedOrder ? (
                    <div className="mt-4">
                      <SomaPaymentOrderPanel
                        order={selectedOrder}
                        onOrderChanged={(next) => {
                          setSelectedOrder(next)
                          onPaymentOrderChanged(next)
                        }}
                        onPaid={onPaymentConfirmed}
                      />
                    </div>
                  ) : null}
                </div>
                {caseStoreEnabled ? (
                  <div>
                    <h3 className="text-sm font-semibold text-text-000">
                      {t('Case entitlements')}
                    </h3>
                    <div className="mt-2 divide-y divide-border-300/80 overflow-hidden rounded-[14px] border border-border-300/80 bg-bg-000">
                      {(isListExpanded('entitlements')
                        ? wallet.entitlements
                        : wallet.entitlements.slice(0, 5)
                      ).map((item) => (
                        <div key={item.id} className="px-4 py-3 text-xs">
                          <p className="font-medium text-text-000">{item.caseTitle}</p>
                          <p className="mt-1 text-text-300">
                            v{item.caseVersion} · {t('Source')} {item.source}
                          </p>
                        </div>
                      ))}
                      {wallet.entitlements.length > 5 ? (
                        <button
                          type="button"
                          className="w-full px-4 py-2.5 text-center text-xs font-medium text-primary transition-colors hover:bg-bg-100/60"
                          onClick={() => toggleList('entitlements')}
                        >
                          {isListExpanded('entitlements')
                            ? t('Show less')
                            : `${t('Show all')} (${wallet.entitlements.length})`}
                        </button>
                      ) : null}
                      {wallet.entitlements.length === 0 ? (
                        <p className="px-4 py-8 text-center text-xs text-text-300">
                          {t('No case entitlements yet.')}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {resolvedActiveSection === 'security' ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-3 border-b border-border-300/80 pb-4">
                  <div>
                    <p className="text-sm font-medium text-text-000">{t('Signed in')}</p>
                    <p className="mt-0.5 text-xs text-text-300">{maskedPhone}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={Boolean(busy)}
                    onClick={() => void onLogout()}
                  >
                    <LogOut className="size-3.5" aria-hidden="true" />
                    {t('Sign out')}
                  </Button>
                </div>

                <SomaPhoneSecurityPanel
                  currentPhone={wallet.account.phone}
                  showChangePhone={false}
                />

                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-text-000">
                        <Monitor className="size-3.5 text-primary" aria-hidden="true" />
                        {t('Signed-in devices')}
                      </h3>
                      <p className="mt-1 max-w-[64ch] text-xs leading-5 text-text-300">
                        {t(
                          'Device records come from the operations service. Revoking a device also ends its active sessions.'
                        )}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={Boolean(busy)}
                      onClick={() => void onRevokeOtherSessions()}
                    >
                      <ShieldOff className="size-3.5" aria-hidden="true" />
                      {t('Sign out other sessions')}
                    </Button>
                  </div>
                  {deviceError ? (
                    <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      {t('Could not load device records: {{message}}', { message: deviceError })}
                    </p>
                  ) : null}
                  <div className="mt-3 divide-y divide-border-300/80 overflow-hidden rounded-[14px] border border-border-300/80 bg-bg-000">
                    {devices.map((device) => {
                      const active = !device.revokedAt
                      return (
                        <div
                          key={device.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-text-000">
                              {devicePlatformLabel(device.platform, t)}
                              {device.appVersion ? ` · ${t('Soma')} ${device.appVersion}` : ''}
                            </p>
                            <p className="mt-1 text-text-300">
                              {t('Last active {{date}} · {{sessionCount}} active sessions', {
                                date: formatDate(device.lastSeenAt, i18n.language),
                                sessionCount: device.activeSessionCount
                              })}
                              {device.revokedAt ? ` · ${t('Revoked')}` : ''}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={Boolean(busy) || !active}
                            onClick={() => void onRevokeDevice(device.id)}
                          >
                            {active ? t('Revoke device') : t('Revoked')}
                          </Button>
                        </div>
                      )
                    })}
                    {!deviceError && devices.length === 0 ? (
                      <p className="px-4 py-8 text-center text-xs text-text-300">
                        {t('No device records yet.')}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-[14px] border border-destructive/25 bg-destructive/5 p-4">
                  <h3 className="text-sm font-semibold text-text-000">
                    {t('Account data and deletion')}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-text-300">
                    {t(
                      'Export your account profile, point activity, orders, case entitlements, and usage records. Deletion revokes other sessions and devices, keeps the current session so you can review or cancel, and anonymizes your phone number.'
                    )}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={Boolean(busy)}
                      onClick={() => void onExportAccount()}
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      {t('Export account data')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(busy) || deletion?.status === 'pending'}
                      aria-expanded={deleteOpen}
                      onClick={onToggleDelete}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      {t('Delete account')}
                    </Button>
                  </div>
                  {deletion?.status === 'pending' || deleteOpen ? (
                    <div className="mt-4 rounded-lg border border-destructive/30 bg-bg-000 p-3">
                      {deletion?.status === 'pending' ? (
                        <>
                          <p className="text-xs font-medium leading-5 text-text-000">
                            {t('Deletion scheduled')}
                          </p>
                          <p className="mt-1 text-xs leading-5 text-text-200">
                            {t(
                              'Deletion will be finalized on {{date}}. Sign in before then to cancel.',
                              { date: formatDate(deletion.finalizeAt, i18n.language) }
                            )}
                          </p>
                          <p className="mt-1 text-xs leading-5 text-text-300">
                            {t(
                              'After that date the account and {{points}} unused points are permanently deleted.',
                              { points: deletion.forfeitedPoints.toLocaleString(i18n.language) }
                            )}
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            className="mt-3"
                            data-testid="soma-account-delete-cancel"
                            disabled={Boolean(busy)}
                            onClick={() => void onCancelDeletion()}
                          >
                            {t('Cancel deletion')}
                          </Button>
                        </>
                      ) : (
                        <>
                          <p className="mb-2 text-xs font-medium leading-5 text-destructive">
                            {t(
                              'Deleting this account forfeits {{points}} unused points and closes unpaid orders.',
                              { points: forfeitablePoints.toLocaleString(i18n.language) }
                            )}
                          </p>
                          <p className="text-xs leading-5 text-text-200">
                            {t(
                              'Deletion runs after 7 days. Export any data you need first, type {{word}}, and verify your phone to confirm.',
                              { word: t('DELETE') }
                            )}
                          </p>
                          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                            <Input
                              aria-label={t('Account deletion confirmation')}
                              className={dialogFormInputClassName}
                              value={deleteConfirmation}
                              onChange={(event) => onDeleteConfirmationChange(event.target.value)}
                              autoComplete="off"
                              placeholder={t('DELETE')}
                            />
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid="soma-account-delete-send-code"
                              disabled={Boolean(busy) || deleteCodeResendSeconds > 0}
                              onClick={() => void onRequestDeleteCode()}
                            >
                              {deleteCodeResendSeconds > 0
                                ? t('Retry in {{seconds}}s', {
                                    seconds: deleteCodeResendSeconds
                                  })
                                : t('Send verification code')}
                            </Button>
                          </div>
                          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                            <Input
                              aria-label={t('SMS verification code')}
                              data-testid="soma-account-delete-code"
                              className={dialogFormInputClassName}
                              value={deleteCode}
                              onChange={(event) =>
                                onDeleteCodeChange(
                                  event.target.value.replace(/\D/gu, '').slice(0, 6)
                                )
                              }
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              maxLength={6}
                              placeholder={t('6-digit code')}
                            />
                            <Button
                              variant="destructive"
                              size="sm"
                              data-testid="soma-account-delete-submit"
                              disabled={
                                Boolean(busy) ||
                                !confirmsAccountDeletion(deleteConfirmation, t) ||
                                !/^\d{6}$/u.test(deleteCode)
                              }
                              onClick={() => void onDeleteAccount()}
                            >
                              {t('Schedule deletion')}
                            </Button>
                          </div>
                          <p className="mt-2 text-xs leading-5 text-text-300">
                            {deleteCodeExpiresAt
                              ? t('Verification code expires at {{time}}.', {
                                  time: formatDate(
                                    new Date(deleteCodeExpiresAt).toISOString(),
                                    i18n.language
                                  )
                                })
                              : t('Enter the 6-digit code sent to your phone.')}
                          </p>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>

                <div
                  data-testid="soma-local-data-boundary"
                  className="rounded-[14px] border border-border-300/80 bg-bg-100/45 px-4 py-3.5 text-xs leading-5 text-text-300"
                >
                  <p className="flex items-center gap-1.5 font-medium text-text-200">
                    <ShieldCheck className="size-3.5 text-text-300" aria-hidden="true" />
                    {t('Account and local data boundary')}
                  </p>
                  <p className="mt-1">
                    {t(
                      'Soma accounts cover only sign-in, points, orders, and case entitlements. Research projects, sessions, settings, and the local skill cache stay on this device; signing out or switching accounts does not delete them or sync them to another device.'
                    )}
                  </p>
                </div>
              </div>
            ) : null}

            {resolvedActiveSection === 'support' ? (
              <div className="space-y-4">
                {customerServiceRows.length > 0 || safeExternalHttpUrl(customerService?.helpUrl) ? (
                  <div className="rounded-[14px] border border-border-300/80 bg-bg-000 p-4">
                    <h3 className="text-sm font-semibold text-text-000">{t('Customer support')}</h3>
                    {customerServiceRows.length > 0 ? (
                      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                        {customerServiceRows.map((row) => (
                          <div key={row.label} className="flex gap-2">
                            <dt className="text-text-300">{row.label}:</dt>
                            <dd className="break-all text-text-000">{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    {safeExternalHttpUrl(customerService?.helpUrl) ? (
                      <a
                        className="mt-3 inline-flex text-xs font-medium text-primary underline underline-offset-2"
                        href={safeExternalHttpUrl(customerService?.helpUrl)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t('Help center')}
                      </a>
                    ) : null}
                  </div>
                ) : null}

                <div className="overflow-hidden rounded-[14px] border border-border-300/80 bg-bg-000">
                  <h3 className="px-4 pt-4 text-sm font-semibold text-text-000">
                    {t('Frequently asked questions')}
                  </h3>
                  <div className="mt-3 divide-y divide-border-300/80 border-t border-border-300/80">
                    {SUPPORT_FAQ.map((item) => (
                      <details key={item.question} className="group px-4 py-3">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs font-medium text-text-000 [&::-webkit-details-marker]:hidden">
                          <span>{t(item.question)}</span>
                          <ChevronDown
                            className="size-3.5 shrink-0 text-text-300 transition-transform group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <p className="mt-2 text-xs leading-5 text-text-300">{t(item.answer)}</p>
                      </details>
                    ))}
                  </div>
                  <div className="border-t border-border-300/80 bg-bg-100/35 px-4 py-3">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-text-000">
                      <FileText className="size-3.5 text-text-300" aria-hidden="true" />
                      {t('Policies and terms')}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                      {safeExternalHttpUrl(config?.site.termsUrl) ? (
                        <a
                          href={safeExternalHttpUrl(config?.site.termsUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-text-300 underline decoration-border-300 underline-offset-2 transition-colors hover:text-text-000"
                        >
                          {t('User Agreement')}
                        </a>
                      ) : null}
                      {safeExternalHttpUrl(config?.site.privacyUrl) ? (
                        <a
                          href={safeExternalHttpUrl(config?.site.privacyUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-text-300 underline decoration-border-300 underline-offset-2 transition-colors hover:text-text-000"
                        >
                          {t('Privacy Policy')}
                        </a>
                      ) : null}
                      {safeExternalHttpUrl(config?.site.refundUrl) ? (
                        <a
                          href={safeExternalHttpUrl(config?.site.refundUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-text-300 underline decoration-border-300 underline-offset-2 transition-colors hover:text-text-000"
                        >
                          {t('Refund Policy')}
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  )
}
