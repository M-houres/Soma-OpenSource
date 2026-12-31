import {
  CheckCircle2,
  Copy,
  ExternalLink,
  LoaderCircle,
  QrCode,
  RefreshCw,
  Ticket
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import {
  ActivityAccentCard,
  ActivityBody,
  ActivitySteps,
  ActivityTier,
  ActivityTierGrid,
  activityInputClassName,
  activityPrimaryButtonClassName
} from './SomaActivityPanelChrome'
import type {
  SomaCommerceCampaign,
  SomaCommerceRedemptionCodeResult
} from '../../../../shared/soma-commerce'
import { emitSomaAccountChanged } from './soma-account-events'
import { somaCommerceOperationsError } from './soma-commerce-errors'
import { useSomaPublicConfig } from './soma-public-config-context'

export const SomaLikeRewardPanel = ({
  campaign,
  loading,
  error,
  onRetry
}: {
  campaign?: SomaCommerceCampaign
  loading: boolean
  error?: string
  onRetry: () => Promise<void>
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const { config } = useSomaPublicConfig()
  const showServerMessage = i18n.language.startsWith('zh')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string>()
  const [code, setCode] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [redeemError, setRedeemError] = useState<string>()
  const [redeemResult, setRedeemResult] = useState<SomaCommerceRedemptionCodeResult>()
  const [now] = useState(() => Date.now())
  const wechat = config?.customerService?.wechat?.trim()
  const unavailable = campaign
    ? Date.parse(campaign.startsAt) > now || Date.parse(campaign.endsAt) <= now
    : false
  const tiers = [...(campaign?.rewardTiers ?? [])]
    .filter((tier) => tier.points > 0)
    .sort((left, right) => left.minLikes - right.minLikes)
  const articleUrl = (() => {
    const raw = campaign?.articleUrl?.trim()
    if (!raw) return undefined
    try {
      const parsed = new URL(raw)
      return parsed.protocol === 'https:' || parsed.protocol === 'http:'
        ? parsed.toString()
        : undefined
    } catch {
      return undefined
    }
  })()

  const normalizedCode = code.trim().toUpperCase()
  const redeem = async (): Promise<void> => {
    if (!normalizedCode || normalizedCode.length < 4 || redeeming || unavailable) return
    const redeemCode = window.api?.somaCommerce?.redeemCode
    if (typeof redeemCode !== 'function') {
      setRedeemError(t('Redemption codes are unavailable in this build.'))
      return
    }
    setRedeeming(true)
    setRedeemError(undefined)
    setRedeemResult(undefined)
    try {
      const result = await redeemCode(normalizedCode)
      setRedeemResult(result)
      setCode('')
      emitSomaAccountChanged()
    } catch (error) {
      setRedeemError(somaCommerceOperationsError(error, t, showServerMessage))
    } finally {
      setRedeeming(false)
    }
  }

  const copyWechat = async (): Promise<void> => {
    setCopyError(undefined)
    if (!wechat) return
    if (!navigator.clipboard?.writeText) {
      setCopyError(t('Could not copy the text.'))
      return
    }
    try {
      await navigator.clipboard.writeText(wechat)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopyError(t('Could not copy the text.'))
    }
  }

  return (
    <ActivityBody>
      {loading && !campaign ? (
        <div role="status" className="flex items-center gap-2 py-8 text-[13px] text-text-300">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          {t('Loading activities...')}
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

      {!campaign && !loading && !error ? (
        <div className="flex flex-col items-center rounded-[14px] border border-border-300/80 bg-bg-100/40 px-5 py-10 text-center">
          <Ticket className="size-5 text-text-300/70" aria-hidden="true" />
          <p className="mt-3 text-[14px] font-medium text-text-000">
            {t('This activity is not available right now.')}
          </p>
        </div>
      ) : null}

      {campaign ? (
        <>
          {tiers.length > 0 ? (
            <ActivityTierGrid columns={3}>
              {tiers.map((tier) => (
                <ActivityTier
                  key={tier.minLikes}
                  label={t('{{likes}}+ likes', {
                    likes: tier.minLikes.toLocaleString(i18n.language)
                  })}
                  points={tier.points}
                  unit={t('points')}
                  locale={i18n.language}
                />
              ))}
            </ActivityTierGrid>
          ) : null}

          <ActivitySteps
            steps={[
              {
                title: t('Scan with WeChat to open the activity post'),
                description: t(
                  'Open the post in WeChat, forward it to Moments, then collect likes.'
                )
              },
              {
                title: t('Send the screenshot to customer service'),
                description: t('Customer service verifies the likes and sends a redeem code.')
              },
              {
                title: t('Redeem the code to receive points'),
                description: t('Points arrive automatically after redemption.')
              }
            ]}
          />

          {unavailable ? (
            <p className="rounded-[10px] border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[12px] leading-5 text-amber-700 dark:text-amber-300">
              {t('This activity is not available right now.')}
            </p>
          ) : null}

          <div
            className={cn(
              'grid grid-cols-1 gap-3',
              articleUrl && 'min-[560px]:grid-cols-[auto_minmax(0,1fr)]'
            )}
          >
            {articleUrl ? (
              <div className="flex flex-col items-center justify-center gap-2.5 rounded-[14px] border border-border-300/80 bg-bg-000 px-5 py-4">
                <div
                  className="grid size-32 place-items-center rounded-xl bg-white shadow-[0_0_0_1px_var(--border)]"
                  aria-label={t('Scan with WeChat to open the activity post')}
                >
                  <QRCodeSVG
                    value={articleUrl}
                    size={112}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#111111"
                  />
                </div>
                <span className="inline-flex items-center gap-1.5 text-[12px] leading-[18px] text-text-300">
                  <QrCode className="size-3.5" aria-hidden="true" />
                  {t('Scan with WeChat to open the activity post')}
                </span>
              </div>
            ) : null}

            <ActivityAccentCard className="p-3.5">
              <label
                htmlFor="soma-like-redeem-code"
                className="block text-[16px] font-semibold leading-6 text-text-000"
              >
                {t('Redeem code')}
              </label>
              <p className="mt-0.5 text-[12px] leading-5 text-text-300">
                {campaign.taskInstructions ||
                  t('Customer service verifies the likes and sends a redeem code.')}
              </p>
              <form
                className="mt-2 flex gap-2 max-[560px]:flex-col"
                onSubmit={(event) => {
                  event.preventDefault()
                  void redeem()
                }}
              >
                <Input
                  id="soma-like-redeem-code"
                  aria-label={t('Redemption code')}
                  className={cn('min-w-0 flex-1', activityInputClassName)}
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value.toUpperCase())
                    setRedeemError(undefined)
                    setRedeemResult(undefined)
                  }}
                  placeholder={t('Enter redemption code')}
                  disabled={redeeming || unavailable}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={64}
                />
                <Button
                  type="submit"
                  className={cn('shrink-0 px-4 max-[560px]:w-full', activityPrimaryButtonClassName)}
                  disabled={redeeming || unavailable || normalizedCode.length < 4}
                >
                  {redeeming ? (
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Ticket className="size-3.5" aria-hidden="true" />
                  )}
                  {t('Redeem')}
                </Button>
              </form>
              {redeemError ? (
                <p
                  role="alert"
                  className="mt-2 rounded-[9px] bg-destructive/10 px-3 py-2 text-[12px] leading-5 text-destructive"
                >
                  {redeemError}
                </p>
              ) : null}
              {redeemResult ? (
                <div
                  role="status"
                  className="mt-2 rounded-[10px] border border-emerald-500/25 bg-emerald-500/[0.055] px-3 py-2 text-[12px] leading-5 text-text-200"
                >
                  <p className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    {t('Code redeemed')}
                  </p>
                  <p className="mt-1">
                    {t('{{points}} points were added to your balance.', {
                      points: redeemResult.pointsGranted.toLocaleString(i18n.language)
                    })}
                  </p>
                  <p className="text-xs text-text-300">
                    {t('Current balance: {{balance}} points', {
                      balance: redeemResult.balance.toLocaleString(i18n.language)
                    })}
                  </p>
                </div>
              ) : null}
              {articleUrl ? (
                <a
                  href={articleUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex w-fit items-center gap-1 text-[12px] font-medium text-[var(--soma-activity-text)] hover:underline"
                >
                  <ExternalLink className="size-3" aria-hidden="true" />
                  {t('Open the post')}
                </a>
              ) : (
                <p className="mt-2 text-[12px] leading-5 text-text-300">
                  {t('The activity post is not published yet. Check back soon.')}
                </p>
              )}
              {wechat ? (
                <div className="mt-2 flex items-center gap-2 border-t border-border-300/70 pt-2">
                  <span className="min-w-0 truncate text-[12px] text-text-300">
                    {t('Customer service WeChat {{wechat}}', { wechat })}
                  </span>
                  <Button
                    variant="outline"
                    className="h-7 shrink-0 gap-1 rounded-[9px] border-border-300 px-2.5"
                    onClick={() => void copyWechat()}
                  >
                    {copied ? (
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3" aria-hidden="true" />
                    )}
                    {copied ? t('Copied') : t('Copy')}
                  </Button>
                </div>
              ) : null}
              {copyError ? (
                <p role="alert" className="mt-2 text-[12px] text-destructive">
                  {copyError}
                </p>
              ) : null}
            </ActivityAccentCard>
          </div>
        </>
      ) : null}
    </ActivityBody>
  )
}
