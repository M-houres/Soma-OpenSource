import { BookOpenText, ChevronRight, Gift, Settings, UserRound, UsersRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { NetworkStatusIndicator } from '@/components/NetworkStatusIndicator'
import { UpdateCapsule } from '@/components/UpdateCapsule'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { SilentAgentPreparation } from '@/pages/onboarding/SilentAgentPreparation'

import type {
  SomaCommerceBalanceSummary,
  SomaCommerceStatus
} from '../../../../shared/soma-commerce'

import {
  emitSomaAccountChanged,
  SOMA_ACCOUNT_BALANCE_CHANGED_EVENT,
  SOMA_ACCOUNT_CHANGED_EVENT
} from './soma-account-events'
import { useSomaAccountGate } from './soma-account-gate-context'
import { SomaAccountMenu } from './SomaAccountMenu'
import { SomaDailySignButton } from './SomaDailySignButton'
import { useSomaPublicConfig } from './soma-public-config-context'
import { somaSpendablePoints } from './soma-points'
import { SomaTrialNotice } from './SomaTrialNotice'

const withSpendableBalance = (
  status: SomaCommerceStatus,
  summary: SomaCommerceBalanceSummary
): SomaCommerceStatus => {
  if (!status.authenticated || !status.account) return status
  const balance = somaSpendablePoints(summary, status.account.balance)
  if (balance === status.account.balance) return status
  return {
    ...status,
    account: {
      ...status.account,
      balance
    }
  }
}

type SomaSidebarFooterProps = {
  className?: string
  collapsed?: boolean
  onOpenSettings?: () => void
  onNavigate?: () => void
}

type AccountLoadState = 'loading' | 'ready' | 'error'

export const SomaSidebarFooter = ({
  className,
  collapsed = false,
  onOpenSettings,
  onNavigate
}: SomaSidebarFooterProps): React.JSX.Element => {
  const { t } = useTranslation()
  const openSettings = useSettingsStore((state) => state.openSettings)
  const openSettingsAction = onOpenSettings ?? openSettings
  const settingsActive = useSettingsStore((state) => state.isSettingsOpen)
  const {
    openAccount,
    openActivityCenter,
    openNewUserGuide,
    openWechatGroup,
    status: gateStatus,
    refreshStatus
  } = useSomaAccountGate()
  const { config } = useSomaPublicConfig()
  const [commerceStatus, setCommerceStatus] = useState<SomaCommerceStatus>()
  const [balanceSummary, setBalanceSummary] = useState<SomaCommerceBalanceSummary>()
  const [accountLoadState, setAccountLoadState] = useState<AccountLoadState>(() =>
    typeof window.api?.somaCommerce?.getStatus === 'function' ? 'loading' : 'ready'
  )
  const [logoutPending, setLogoutPending] = useState(false)
  const [logoutError, setLogoutError] = useState<string>()

  useEffect(() => {
    let cancelled = false
    const getStatus = window.api?.somaCommerce?.getStatus
    if (!getStatus) return

    const refresh = async (): Promise<void> => {
      try {
        let status = await getStatus()
        const getBalanceSummary = window.api?.somaCommerce?.getBalanceSummary
        if (status.authenticated && typeof getBalanceSummary === 'function') {
          try {
            const summary = await getBalanceSummary()
            if (cancelled) return
            setBalanceSummary(summary)
            status = withSpendableBalance(status, summary)
          } catch {
            // Status remains useful even when the supplemental balance snapshot cannot be read.
          }
        }
        if (cancelled) return
        if (!status.authenticated) setBalanceSummary(undefined)
        setCommerceStatus(status)
        setAccountLoadState('ready')
      } catch {
        if (!cancelled) {
          setAccountLoadState((previous) => (previous === 'ready' ? 'ready' : 'error'))
        }
      }
    }
    const refreshWhenVisible = (): void => {
      if (document.visibilityState === 'visible') void refresh()
    }

    void refresh()
    window.addEventListener('focus', refreshWhenVisible)
    window.addEventListener(SOMA_ACCOUNT_CHANGED_EVENT, refresh)
    // A settled model call or an Account Center refresh has already read the authoritative
    // balance. Re-read it here immediately instead of letting the 15-second poll keep a stale
    // value on screen next to a fresher Account Center.
    window.addEventListener(SOMA_ACCOUNT_BALANCE_CHANGED_EVENT, refresh)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    const interval = window.setInterval(refreshWhenVisible, 15_000)
    return () => {
      cancelled = true
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWhenVisible)
      window.removeEventListener(SOMA_ACCOUNT_CHANGED_EVENT, refresh)
      window.removeEventListener(SOMA_ACCOUNT_BALANCE_CHANGED_EVENT, refresh)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [])

  // The gate status is refreshed on authentication changes, but it does not include the
  // supplemental balance snapshot. Overlay the snapshot-adjusted balance when both describe the
  // same account so the menu and Account Center cannot disagree about spendable points.
  const effectiveStatus = (() => {
    if (!gateStatus) return commerceStatus
    const adjustedAccount = commerceStatus?.account
    if (!adjustedAccount || !gateStatus.account || adjustedAccount.id !== gateStatus.account.id) {
      return gateStatus
    }
    if (adjustedAccount.balance === gateStatus.account.balance) return gateStatus
    return {
      ...gateStatus,
      account: { ...gateStatus.account, balance: adjustedAccount.balance }
    }
  })()
  const account = effectiveStatus?.account
  const accountServiceIssue =
    !account &&
    (accountLoadState === 'error' ||
      (effectiveStatus?.configured === true && effectiveStatus.reachable === false))
  const signedOutLabel = accountServiceIssue ? t('Account service unavailable') : t('Sign in')
  const rewardsEnabled =
    config?.features.campaigns === true || config?.features.invitations === true

  const handleLogout = async (): Promise<void> => {
    setLogoutPending(true)
    setLogoutError(undefined)
    try {
      const commerceApi = window.api?.somaCommerce
      if (!commerceApi?.logout) throw new Error('Account service unavailable.')
      await commerceApi.logout()
      setBalanceSummary(undefined)
      emitSomaAccountChanged()
      await refreshStatus()
      if (commerceApi.getStatus) setCommerceStatus(await commerceApi.getStatus())
    } catch {
      setLogoutError(t('Could not sign out.'))
    } finally {
      setLogoutPending(false)
    }
  }

  return (
    <div
      data-soma-sidebar-footer="true"
      className={cn(
        'relative border-t border-border-300',
        collapsed ? 'flex flex-col items-center px-1.5 py-2' : 'px-2.5 py-2',
        className
      )}
    >
      {account && !collapsed ? (
        <SomaDailySignButton key={account.id} variant="rail" accountId={account.id} />
      ) : null}
      <SilentAgentPreparation variant="inline" noticeMode="errors-only" />
      <UpdateCapsule variant={collapsed ? 'icon' : 'session'} className="mb-1.5" />
      {account && !collapsed ? (
        <div className="mb-1.5 space-y-1.5">
          {balanceSummary?.trial?.active ? (
            <SomaTrialNotice
              trial={balanceSummary.trial}
              variant="rail"
              onClick={() => openAccount({ focus: 'usage' })}
            />
          ) : null}
          {rewardsEnabled ? (
            <button
              type="button"
              data-testid="soma-activity-center-shortcut"
              onClick={openActivityCenter}
              className="group flex w-full items-center gap-2 rounded-md border border-border-300/80 bg-bg-000 px-2 py-1.5 text-left text-xs text-text-200 outline-none transition-colors hover:border-primary/20 hover:bg-primary/[0.035] hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Gift className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium">{t('Activity center')}</span>
              <ChevronRight
                className="size-3 shrink-0 text-text-300/70 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          ) : null}
        </div>
      ) : null}
      {account && collapsed && rewardsEnabled ? (
        <button
          type="button"
          data-testid="soma-activity-center-shortcut"
          aria-label={t('Activity center')}
          title={t('Activity center')}
          onClick={openActivityCenter}
          className="mb-1 grid size-8 place-items-center rounded-md text-primary outline-none transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Gift className="size-4" aria-hidden="true" />
        </button>
      ) : null}
      <div
        data-testid="soma-sidebar-utility-row"
        className={cn('items-center gap-1', collapsed ? 'flex flex-col' : 'flex')}
      >
        {account ? (
          <SomaAccountMenu
            account={account}
            collapsed={collapsed}
            trial={balanceSummary?.trial}
            logoutPending={logoutPending}
            onLogout={handleLogout}
          />
        ) : (
          <button
            type="button"
            data-soma-account-button="true"
            aria-label={signedOutLabel}
            aria-busy={accountLoadState === 'loading' ? true : undefined}
            title={signedOutLabel}
            onClick={() => openAccount()}
            className={cn(
              'flex h-9 min-w-0 items-center rounded-md text-left text-[13px] outline-none transition-colors hover:bg-bg-300 focus-visible:ring-2 focus-visible:ring-ring',
              collapsed ? 'w-8 justify-center px-0' : 'flex-1 gap-2 px-1.5'
            )}
          >
            <UserRound className="size-4 shrink-0 text-text-300" aria-hidden="true" />
            {!collapsed ? (
              <>
                <span className="min-w-0 flex-1 truncate font-medium text-text-100">
                  {t('Sign in')}
                </span>
                {accountServiceIssue ? (
                  <span
                    className="ml-auto size-1.5 shrink-0 rounded-full bg-amber-500"
                    aria-hidden="true"
                  />
                ) : null}
              </>
            ) : null}
          </button>
        )}
        {!account ? (
          <button
            type="button"
            data-testid="soma-signed-out-guide"
            aria-label={t('New user guide')}
            title={t('New user guide')}
            onClick={openNewUserGuide}
            className="grid size-8 shrink-0 place-items-center rounded-md text-text-300 outline-none transition-colors hover:bg-bg-300 hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BookOpenText className="size-4" aria-hidden="true" />
          </button>
        ) : null}
        {!account ? (
          <button
            type="button"
            data-testid="soma-signed-out-wechat-group"
            aria-label={t('Join community')}
            title={t('Join community')}
            onClick={openWechatGroup}
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-md text-text-300 outline-none transition-colors hover:bg-bg-300 hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring',
              collapsed ? '' : 'ml-0.5'
            )}
          >
            <UsersRound className="size-4" aria-hidden="true" />
          </button>
        ) : null}
        {!collapsed ? (
          <div className="ml-0.5 flex shrink-0 items-center">
            <NetworkStatusIndicator variant="icon" />
          </div>
        ) : null}
        <button
          type="button"
          data-soma-settings-button="true"
          aria-label={t('Settings')}
          aria-current={settingsActive ? 'page' : undefined}
          title={t('Settings')}
          onClick={() => {
            openSettingsAction()
            onNavigate?.()
          }}
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
            settingsActive
              ? 'bg-bg-300 text-text-000'
              : 'text-text-300 hover:bg-bg-300 hover:text-text-000'
          )}
        >
          <Settings className="size-4" aria-hidden="true" />
        </button>
      </div>
      {!collapsed && logoutError ? (
        <p role="alert" className="mt-1 px-1 text-xs leading-4 text-danger-000">
          {logoutError}
        </p>
      ) : null}
    </div>
  )
}
