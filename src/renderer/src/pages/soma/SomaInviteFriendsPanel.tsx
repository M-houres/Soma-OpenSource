import { Check, Copy, LoaderCircle, RefreshCw, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import {
  ActivityAccentCard,
  ActivityBody,
  ActivityEmptyHistory,
  ActivityHistory,
  ActivityTier,
  ActivityTierGrid,
  activityInputClassName,
  activityPrimaryButtonClassName
} from './SomaActivityPanelChrome'

import type {
  SomaCommerceInviteCode,
  SomaCommerceInviteResult
} from '../../../../shared/soma-commerce'
import { useSomaPublicConfig } from './soma-public-config-context'

type CopyTarget = 'code' | 'link'

const formatInviteRecordDate = (value: string, locale: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date)
}

export const SomaInviteFriendsPanel = ({
  invite,
  loading,
  error,
  onRetry,
  onRedeem
}: {
  invite?: SomaCommerceInviteCode
  loading: boolean
  error?: string
  onRetry: () => Promise<void>
  onRedeem: (code: string) => Promise<SomaCommerceInviteResult | undefined>
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const { config } = useSomaPublicConfig()
  const [inviteCode, setInviteCode] = useState('')
  const [binding, setBinding] = useState(false)
  const [bindResult, setBindResult] = useState<SomaCommerceInviteResult>()
  const [copied, setCopied] = useState<CopyTarget>()
  const [copyError, setCopyError] = useState<string>()
  const downloadUrl =
    config?.site?.downloadUrl ?? config?.site?.baseUrl ?? invite?.inviteUrl ?? undefined
  const people = invite?.redeemedCount ?? 0
  const invitees = invite?.invitees ?? []

  const copyText = async (target: CopyTarget, value: string): Promise<void> => {
    setCopyError(undefined)
    if (!navigator.clipboard?.writeText) {
      setCopyError(t('Clipboard access is unavailable. Select and copy the invite text manually.'))
      return
    }
    try {
      await navigator.clipboard.writeText(value)
      setCopied(target)
      window.setTimeout(() => setCopied(undefined), 2000)
    } catch {
      setCopyError(t('Could not copy the text.'))
    }
  }

  const bindInviteCode = async (): Promise<void> => {
    const normalized = inviteCode.trim().toUpperCase()
    if (normalized.length < 4 || binding) return
    setBinding(true)
    setBindResult(undefined)
    try {
      const result = await onRedeem(normalized)
      if (result) {
        setBindResult(result)
        setInviteCode('')
      }
    } finally {
      setBinding(false)
    }
  }

  return (
    <ActivityBody>
      {loading && !invite ? (
        <div role="status" className="flex items-center gap-2 py-8 text-[13px] text-text-300">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          {t('Loading your invite code...')}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-[14px] border border-destructive/30 bg-destructive/5 px-4 py-3 text-[12px] leading-5 text-destructive">
          <p>{error}</p>
          <Button className="mt-2 h-8" variant="outline" size="sm" onClick={() => void onRetry()}>
            <RefreshCw className="size-3" aria-hidden="true" />
            {t('Retry')}
          </Button>
        </div>
      ) : null}

      {invite ? (
        <>
          <ActivityTierGrid columns={2}>
            <ActivityTier
              label={t('You receive')}
              points={invite.inviterRewardPoints}
              unit={t('points / person')}
              note={t('After a friend redeems your invite code.')}
              locale={i18n.language}
            />
            <ActivityTier
              label={t('Friend receives')}
              points={invite.inviteeRewardPoints}
              unit={t('points / person')}
              note={t('After registering and redeeming the invite code.')}
              locale={i18n.language}
            />
          </ActivityTierGrid>

          <ActivityAccentCard className="overflow-hidden border-dashed p-0">
            <div className="flex items-center gap-4 px-4 py-[14px]">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="soma-invite-code-value"
                  className="block text-[12px] leading-[18px] text-text-300"
                >
                  {t('My invite code')}
                </label>
                <input
                  id="soma-invite-code-value"
                  className="mt-0.5 block w-full select-all border-0 bg-transparent p-0 font-mono text-[22px] font-bold leading-8 tracking-[0.12em] text-text-000 outline-none max-[560px]:text-[17px] max-[560px]:tracking-[0.04em]"
                  aria-label={t('My invite code')}
                  readOnly
                  value={invite.code}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <span className="sr-only">{invite.code}</span>
              </div>
              <Button
                className={cn('shrink-0 gap-1.5 px-3.5', activityPrimaryButtonClassName)}
                onClick={() => void copyText('code', invite.code)}
              >
                {copied === 'code' ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5" aria-hidden="true" />
                )}
                {copied === 'code' ? t('Copied') : t('Copy invite code')}
              </Button>
            </div>
            <div className="mx-4 border-t border-dashed border-border-300/80" aria-hidden="true" />
            <div className="flex items-center gap-4 px-4 py-[14px]">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="soma-invite-download-link"
                  className="block text-[12px] leading-[18px] text-text-300"
                >
                  {t('Soma download link')}
                </label>
                <input
                  id="soma-invite-download-link"
                  className="mt-0.5 block w-full truncate border-0 bg-transparent p-0 text-[12px] leading-5 text-text-200 outline-none"
                  aria-label={t('Soma download link')}
                  readOnly
                  value={downloadUrl ?? t('No download link configured.')}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </div>
              <Button
                variant="outline"
                className="h-9 shrink-0 gap-1.5 rounded-[10px] border-border-300 px-3"
                disabled={!downloadUrl}
                onClick={() => downloadUrl && void copyText('link', downloadUrl)}
              >
                {copied === 'link' ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5" aria-hidden="true" />
                )}
                {copied === 'link' ? t('Copied') : t('Copy link')}
              </Button>
            </div>
            {copyError ? (
              <p role="alert" className="px-4 pb-3 text-[12px] leading-5 text-destructive">
                {copyError}
              </p>
            ) : null}
          </ActivityAccentCard>

          <div className="flex items-center gap-3 max-[560px]:flex-col max-[560px]:items-stretch">
            <label
              htmlFor="soma-invite-code-input"
              className="shrink-0 text-[12px] leading-5 text-text-300"
            >
              {t("Received a friend's invite code?")}
            </label>
            <div className="flex min-w-0 flex-1 gap-2">
              <Input
                id="soma-invite-code-input"
                className={cn('min-w-0 flex-1', activityInputClassName)}
                value={inviteCode}
                onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                autoCapitalize="characters"
                placeholder={t('Enter invite code')}
                autoComplete="off"
                spellCheck={false}
                maxLength={64}
                disabled={binding}
              />
              <Button
                className={cn('shrink-0 px-4', activityPrimaryButtonClassName)}
                disabled={binding || inviteCode.trim().length < 4}
                onClick={() => void bindInviteCode()}
              >
                {binding ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                {t('Bind')}
              </Button>
            </div>
          </div>

          {bindResult ? (
            <p
              role="status"
              className="rounded-[9px] bg-emerald-500/10 px-3 py-2.5 text-[12px] leading-5 text-emerald-700 dark:text-emerald-300"
            >
              {t(
                'Invite redeemed. You received {{invitee}} points; the inviter received {{inviter}} points.',
                {
                  invitee: bindResult.inviteeRewardPoints,
                  inviter: bindResult.inviterRewardPoints
                }
              )}
            </p>
          ) : null}

          <ActivityHistory
            icon={UsersRound}
            title={t('Invite records · {{people}} people', { people })}
            className="mt-1"
          >
            {invitees.length > 0 ? (
              <div className="py-1 text-left">
                {invitees.map((record, index) => (
                  <div
                    key={`${record.displayName ?? 'invitee'}-${record.phoneSuffix ?? ''}-${record.joinedAt}-${index}`}
                    className="flex items-center justify-between gap-3 border-t border-border-300/70 py-2 first:border-t-0"
                  >
                    <span className="min-w-0 truncate font-medium text-text-200">
                      {record.displayName?.trim() ||
                        t('Soma user {{suffix}}', {
                          suffix: record.phoneSuffix ?? '—'
                        })}
                    </span>
                    <time className="shrink-0 tabular-nums text-text-300">
                      {formatInviteRecordDate(record.joinedAt, i18n.language)}
                    </time>
                  </div>
                ))}
              </div>
            ) : people > 0 ? (
              <div className="py-1 text-left text-text-200">
                {t('{{people}} friends have joined with your invite code.', { people })}
              </div>
            ) : (
              <ActivityEmptyHistory>{t('No invite records yet')}</ActivityEmptyHistory>
            )}
          </ActivityHistory>
        </>
      ) : null}
    </ActivityBody>
  )
}
