import {
  BookOpenText,
  ChevronRight,
  Gift,
  LogOut,
  Megaphone,
  Ticket,
  UserRound,
  UsersRound,
  Wallet
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

import type {
  SomaCommerceAccount,
  SomaCommerceBalanceSummary
} from '../../../../shared/soma-commerce'

import { useSomaAccountGate } from './soma-account-gate-context'
import { useSomaPublicConfig } from './soma-public-config-context'
import { SomaDailySignButton } from './SomaDailySignButton'
import { SomaTrialNotice } from './SomaTrialNotice'

type SomaAccountMenuProps = {
  account: SomaCommerceAccount
  collapsed?: boolean
  trial?: SomaCommerceBalanceSummary['trial']
  onLogout: () => Promise<void>
  logoutPending: boolean
}

type MenuRowProps = {
  icon: LucideIcon
  label: string
  detail?: string
  detailTone?: 'warning'
  onClick: () => void
  href?: string
}

const menuRowClassName =
  'group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13px] text-text-100 outline-none transition-colors hover:bg-bg-200/70 hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring'

const MenuRow = ({
  icon: Icon,
  label,
  detail,
  detailTone,
  onClick,
  href
}: MenuRowProps): React.JSX.Element => {
  const content = (
    <>
      <span className="relative grid size-7 shrink-0 place-items-center rounded-md bg-bg-200/60 text-text-300">
        <Icon className="size-3.5" aria-hidden="true" />
        {detailTone === 'warning' ? (
          <span
            className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-amber-500 ring-2 ring-bg-000"
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {detail ? (
          <span
            className={cn(
              'mt-0.5 block truncate text-xs text-text-300',
              detailTone === 'warning' && 'text-amber-700 dark:text-amber-300'
            )}
          >
            {detail}
          </span>
        ) : null}
      </span>
      <ChevronRight
        className="size-3.5 shrink-0 text-text-300/70 transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </>
  )
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={onClick}
        className={menuRowClassName}
      >
        {content}
      </a>
    )
  }
  return (
    <button type="button" onClick={onClick} className={menuRowClassName}>
      {content}
    </button>
  )
}

export const SomaAccountMenu = ({
  account,
  collapsed = false,
  trial,
  onLogout,
  logoutPending
}: SomaAccountMenuProps): React.JSX.Element => {
  const { t } = useTranslation()
  const {
    announcements,
    openAccount,
    openActivityCenter,
    openAnnouncements,
    openNewUserGuide,
    openRedemptionCode,
    openWechatGroup
  } = useSomaAccountGate()
  const { config } = useSomaPublicConfig()
  const [open, setOpen] = useState(false)
  const [topUpAvailable, setTopUpAvailable] = useState<boolean>()
  const displayName =
    account.displayName?.trim() ||
    t('Account ending in {{phone}}', {
      phone: account.phone.slice(-4)
    })
  const pointsLabel = t('Points: {{count}}', { count: account.balance })
  const accountLabel = `${displayName} · ${pointsLabel}`
  const initial = account.displayName?.trim().slice(0, 1)
  const campaignsEnabled = config?.features.campaigns === true
  const invitationsEnabled = config?.features.invitations === true
  const rewardsEnabled = campaignsEnabled || invitationsEnabled
  const wechatGroupName = config?.customerService?.wechatGroupName?.trim()

  useEffect(() => {
    if (!open) return
    const listPackages = window.api?.somaCommerce?.listPackages
    if (typeof listPackages !== 'function') return
    let cancelled = false
    void listPackages()
      .then((packages) => {
        if (!cancelled) setTopUpAvailable(packages.length > 0)
      })
      .catch(() => {
        // Keep the entry visible: the Account Center still explains the real state once opened.
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const announcementFailed = announcements.state === 'error'
  const announcementDetail = announcementFailed
    ? t('Could not load · Open to retry')
    : announcements.unreadCount > 0
      ? t('{{announcementCount}} active', { announcementCount: announcements.unreadCount })
      : undefined

  const openAccountSection = (focus: 'topup' | 'usage'): void => {
    setOpen(false)
    openAccount({ focus })
  }

  const runMenuAction = (action: () => void): void => {
    setOpen(false)
    action()
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <button
          type="button"
          data-soma-account-button="true"
          aria-label={
            announcementFailed ? `${accountLabel}. ${t('Announcements unavailable')}` : accountLabel
          }
          aria-expanded={open}
          title={
            announcementFailed
              ? `${accountLabel} · ${t('Announcements unavailable')}`
              : accountLabel
          }
          onClick={() => setOpen((value) => !value)}
          className={cn(
            'flex h-9 min-w-0 items-center rounded-md text-left text-[13px] outline-none transition-colors hover:bg-bg-300 focus-visible:ring-2 focus-visible:ring-ring',
            collapsed ? 'w-8 justify-center px-0' : 'flex-1 gap-2 px-1.5'
          )}
        >
          <span className="relative grid size-5 shrink-0 place-items-center rounded-[6px] bg-primary text-xs font-semibold text-primary-foreground">
            {initial || <UserRound className="size-3" aria-hidden="true" />}
            {announcementFailed ? (
              <span
                data-testid="soma-account-announcement-warning"
                className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-amber-500 ring-2 ring-bg-000"
                aria-hidden="true"
              />
            ) : null}
          </span>
          {!collapsed ? (
            <>
              <span className="min-w-0 flex-1 truncate font-medium text-text-100">
                {displayName}
              </span>
            </>
          ) : null}
        </button>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        data-testid="soma-account-popover"
        onOpenAutoFocus={(event) => {
          const active = document.activeElement
          if (!(active instanceof HTMLElement) || !active.matches(':focus-visible')) {
            event.preventDefault()
          }
        }}
        className="max-h-[min(760px,calc(100vh-1rem))] w-[336px] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-border-300 bg-bg-000 p-0 text-text-000 shadow-overlay [scrollbar-width:thin]"
      >
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            openAccount()
          }}
          className="flex w-full items-center gap-3 px-3 pb-2 pt-3 text-left outline-none hover:bg-bg-200/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-primary text-base font-semibold text-primary-foreground">
            {initial || <UserRound className="size-5" aria-hidden="true" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold tracking-[-0.015em]">
              {displayName}
            </span>
            <span className="mt-0.5 block text-xs text-text-300">{t('Account center')}</span>
          </span>
          <ChevronRight className="size-4 text-text-300" aria-hidden="true" />
        </button>

        <div className="space-y-2 px-3 pb-3">
          <div className="rounded-xl border border-primary/15 bg-primary/[0.045] px-3 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-text-300">{t('Points balance')}</p>
              <button
                type="button"
                onClick={() => openAccountSection('usage')}
                className="inline-flex items-center gap-0.5 text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('Usage')}
                <ChevronRight className="size-3" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1.5 text-[28px] font-semibold leading-none tracking-[-0.045em] tabular-nums">
              {account.balance}
            </p>
            {topUpAvailable === false ? (
              <p
                data-testid="soma-menu-topup-unavailable"
                className="mt-3 text-right text-xs text-text-300"
              >
                {t('Top-up is not open yet')}
              </p>
            ) : (
              <div className="mt-3 flex justify-end">
                <Button size="sm" onClick={() => openAccountSection('topup')}>
                  <Wallet className="size-3.5" aria-hidden="true" />
                  {t('Point top-up')}
                </Button>
              </div>
            )}
          </div>
          {trial?.active ? (
            <SomaTrialNotice
              trial={trial}
              variant="menu"
              onClick={() => openAccount({ focus: 'usage' })}
            />
          ) : null}
        </div>

        <div className="px-2 py-1.5">
          <SomaDailySignButton key={account.id} variant="menu" accountId={account.id} />
          {rewardsEnabled ? (
            <MenuRow
              icon={Gift}
              label={t('Activity center')}
              detail={t('Campaigns, invite rewards, and more')}
              onClick={() => runMenuAction(openActivityCenter)}
            />
          ) : null}
          <MenuRow
            icon={Megaphone}
            label={t('Announcements')}
            detail={announcementDetail}
            detailTone={announcementFailed ? 'warning' : undefined}
            onClick={() => runMenuAction(openAnnouncements)}
          />
          <MenuRow
            icon={BookOpenText}
            label={t('New user guide')}
            onClick={() => runMenuAction(openNewUserGuide)}
          />
          <MenuRow
            icon={Ticket}
            label={t('Redeem code')}
            onClick={() => runMenuAction(openRedemptionCode)}
          />
          <MenuRow
            icon={UsersRound}
            label={t('Join community')}
            detail={wechatGroupName || undefined}
            onClick={() => runMenuAction(openWechatGroup)}
          />
        </div>

        <div className="border-t border-border-300/60 p-2">
          <button
            type="button"
            disabled={logoutPending}
            onClick={() => void onLogout()}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-[13px] text-text-200 outline-none transition-colors hover:bg-bg-200/70 hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-60"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-md border border-border-300/70 bg-bg-000 text-text-300">
              <LogOut className="size-3.5" aria-hidden="true" />
            </span>
            <span className="font-medium">{logoutPending ? t('Signing out…') : t('Sign out')}</span>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
