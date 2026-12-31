import { History, ImagePlus, LoaderCircle, RefreshCw, Share2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { safeExternalHttpUrl } from '@/lib/safe-external-url'
import { cn } from '@/lib/utils'

import {
  ActivityAccentCard,
  ActivityBody,
  ActivityEmptyHistory,
  ActivityHistory,
  ActivitySteps,
  ActivityTier,
  ActivityTierGrid,
  activityInputClassName,
  activityPrimaryButtonClassName
} from './SomaActivityPanelChrome'

import type {
  SomaCommerceCampaign,
  SomaCommerceCampaignSubmission,
  SomaCommerceCampaignSubmissionInput
} from '../../../../shared/soma-commerce'

const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024
const SCREENSHOT_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Screenshot could not be read'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Screenshot could not be read'))
    reader.readAsDataURL(file)
  })

const submissionStatusLabel = (
  status: SomaCommerceCampaignSubmission['status'],
  t: (key: string) => string
): string => {
  switch (status) {
    case 'pending':
      return t('Waiting for review')
    case 'approved':
      return t('Approved')
    case 'rejected':
      return t('Rejected')
    case 'revoked':
      return t('Revoked')
  }
}

const submissionStatusClassName = (status: SomaCommerceCampaignSubmission['status']): string => {
  switch (status) {
    case 'pending':
      return 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
    case 'approved':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
    case 'rejected':
      return 'bg-red-500/10 text-red-600 dark:text-red-400'
    case 'revoked':
      return 'bg-bg-200 text-text-300'
  }
}

const submissionPlatform = (url: string | null | undefined, t: (key: string) => string): string => {
  if (!url) return t('Work')
  try {
    const host = new URL(url).hostname.toLowerCase()
    if (host.includes('xiaohongshu.com') || host.includes('xhslink.com')) {
      return t('Xiaohongshu')
    }
    if (host.includes('douyin.com') || host.includes('iesdouyin.com')) {
      return t('Douyin')
    }
  } catch {
    // Fall through to the generic work label.
  }
  return t('Work')
}

const formatSubmissionTime = (value: string, locale: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date)
}

export const SomaShareRewardPanel = ({
  campaign,
  submissions,
  loading,
  error,
  onRetry,
  onSubmit
}: {
  campaign?: SomaCommerceCampaign
  submissions: SomaCommerceCampaignSubmission[]
  loading: boolean
  error?: string
  onRetry: () => Promise<void>
  onSubmit: (input: SomaCommerceCampaignSubmissionInput) => Promise<void>
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [proofUrl, setProofUrl] = useState('')
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string>()
  const [screenshotName, setScreenshotName] = useState<string>()
  const [readingScreenshot, setReadingScreenshot] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string>()
  const pending = submissions.some((submission) => submission.status === 'pending')
  const submissionLimit = campaign?.maxSubmissionsPerUser ?? 3
  const reachedLimit = submissions.length >= submissionLimit
  const now = Date.now()
  const unavailable = campaign
    ? Date.parse(campaign.startsAt) > now || Date.parse(campaign.endsAt) <= now
    : false
  const expired = campaign ? Date.parse(campaign.endsAt) <= now : false
  const tiers = campaign
    ? (campaign.rewardTiers?.length
        ? [...campaign.rewardTiers]
        : campaign.rewardPoints > 0
          ? [{ minLikes: 0, points: campaign.rewardPoints }]
          : []
      )
        .filter((tier) => tier.points > 0)
        .sort((left, right) => left.minLikes - right.minLikes)
    : []
  const normalizedUrl = proofUrl.trim()
  let urlValid = false
  try {
    const parsed = new URL(normalizedUrl)
    urlValid = parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    urlValid = false
  }

  const chooseScreenshot = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setFormError(undefined)
    if (!SCREENSHOT_TYPES.has(file.type) || file.size > MAX_SCREENSHOT_BYTES) {
      setFormError(t('The screenshot must be a PNG, JPEG, or WebP image under 3 MB.'))
      return
    }
    setReadingScreenshot(true)
    try {
      setScreenshotDataUrl(await readAsDataUrl(file))
      setScreenshotName(file.name)
    } catch {
      setFormError(t('Could not read the screenshot. Choose another image.'))
    } finally {
      setReadingScreenshot(false)
    }
  }

  const clearScreenshot = (): void => {
    setScreenshotDataUrl(undefined)
    setScreenshotName(undefined)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const submit = async (): Promise<void> => {
    if (!campaign || pending || reachedLimit || unavailable || submitting) return
    setFormError(undefined)
    if (!urlValid) {
      setFormError(t('Enter a valid work link.'))
      return
    }
    setSubmitting(true)
    try {
      await onSubmit({
        evidenceText: t('Work link: {{url}}', { url: normalizedUrl }),
        proofUrl: normalizedUrl,
        screenshotDataUrl
      })
      setProofUrl('')
      clearScreenshot()
    } catch {
      setFormError(t('Could not submit this campaign. Try again.'))
    } finally {
      setSubmitting(false)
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
          <Share2 className="size-5 text-text-300/70" aria-hidden="true" />
          <p className="mt-3 text-[14px] font-medium text-text-000">
            {t('Creation rewards are not available yet.')}
          </p>
          <p className="mt-1 max-w-[46ch] text-[12px] leading-5 text-text-300">
            {t('Operations will publish a share campaign here when it is ready.')}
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
                  label={
                    tier.minLikes > 0
                      ? t('{{likes}}+ likes', {
                          likes: tier.minLikes.toLocaleString(i18n.language)
                        })
                      : t('Post and earn')
                  }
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
                title: t('Complete a real task'),
                description: t('Use Soma to complete a real research, study, or work task.')
              },
              {
                title: t('Publish your work'),
                description: t('Post a Douyin or Xiaohongshu update that shows the Soma interface.')
              },
              {
                title: t('Submit the work link'),
                description: t('Submit the post link for operations review.')
              }
            ]}
          />

          <ActivityAccentCard className="p-3.5">
            <label
              htmlFor="soma-share-work-link"
              className="block text-[16px] font-semibold leading-6 text-text-000"
            >
              {t('Work link')}
            </label>
            <form
              className="mt-2 flex gap-2 max-[560px]:flex-col"
              onSubmit={(event) => {
                event.preventDefault()
                void submit()
              }}
            >
              <Input
                id="soma-share-work-link"
                aria-label={t('Work link')}
                className={cn('min-w-0 flex-1', activityInputClassName)}
                type="url"
                inputMode="url"
                maxLength={2048}
                value={proofUrl}
                onChange={(event) => {
                  setProofUrl(event.target.value)
                  setFormError(undefined)
                }}
                placeholder={t('Paste a Douyin or Xiaohongshu post link')}
                disabled={submitting || pending || reachedLimit || unavailable}
                autoComplete="off"
                spellCheck={false}
              />
              <Button
                type="submit"
                className={cn('shrink-0 px-4 max-[560px]:w-full', activityPrimaryButtonClassName)}
                disabled={submitting || pending || reachedLimit || unavailable || !urlValid}
              >
                {submitting ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                {t('Submit link')}
              </Button>
            </form>
            {pending ? (
              <p
                role="status"
                className="mt-2 text-[12px] leading-[18px] text-amber-700 dark:text-amber-300"
              >
                {t('You already have a submission waiting for review.')}
              </p>
            ) : reachedLimit ? (
              <p className="mt-2 text-[12px] leading-[18px] text-text-300">
                {t('No more review submissions are available for this campaign.')}
              </p>
            ) : unavailable ? (
              <p className="mt-2 text-[12px] leading-[18px] text-amber-700 dark:text-amber-300">
                {expired
                  ? t('This campaign has ended. Existing review records remain available.')
                  : t('This campaign has not started yet.')}
              </p>
            ) : (
              <p className="mt-2 text-[12px] leading-[18px] text-text-300">
                {t(
                  'Paste the platform share link directly. Hide personal information in screenshots.'
                )}
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border-300/70 pt-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                aria-label={t('Choose screenshot')}
                onChange={(event) => void chooseScreenshot(event.target.files?.[0])}
              />
              <Button
                variant="outline"
                className="h-8 gap-1.5 rounded-[10px] border-border-300 px-3"
                disabled={readingScreenshot || submitting || pending || reachedLimit || unavailable}
                onClick={() => fileInputRef.current?.click()}
              >
                {readingScreenshot ? (
                  <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                ) : (
                  <ImagePlus className="size-3" aria-hidden="true" />
                )}
                {t('Add screenshot')}
              </Button>
              {screenshotName ? (
                <span className="flex min-w-0 max-w-[260px] items-center gap-1 text-[12px] text-text-300">
                  <span className="truncate">{screenshotName}</span>
                  <button
                    type="button"
                    className="rounded p-0.5 text-text-300 hover:bg-bg-200 hover:text-text-000"
                    aria-label={t('Remove screenshot')}
                    onClick={clearScreenshot}
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              ) : (
                <span className="text-[12px] text-text-300">
                  {t('PNG, JPEG or WebP, up to 3 MB.')}
                </span>
              )}
            </div>
            {screenshotDataUrl ? (
              <img
                src={screenshotDataUrl}
                alt={t('Screenshot preview')}
                className="mt-2 max-h-40 rounded-[10px] border border-border-300/70 object-contain"
              />
            ) : null}
            {formError ? (
              <p
                role="alert"
                className="mt-2 rounded-[9px] bg-destructive/10 px-3 py-2 text-[12px] leading-5 text-destructive"
              >
                {formError}
              </p>
            ) : null}
          </ActivityAccentCard>

          <ActivityHistory
            icon={History}
            title={t('Submission history')}
            className="mt-1"
            action={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('Refresh submission history')}
                title={t('Refresh')}
                disabled={loading}
                onClick={() => void onRetry()}
              >
                <RefreshCw
                  className={cn('size-3.5', loading && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
            }
          >
            {submissions.length === 0 ? (
              <ActivityEmptyHistory>{t('No submissions yet')}</ActivityEmptyHistory>
            ) : (
              <div className="space-y-0 py-1 text-left">
                {submissions.map((submission) => {
                  const proofUrl = safeExternalHttpUrl(submission.proofUrl)
                  return (
                    <div
                      key={submission.id}
                      className="border-t border-border-300/70 py-2 first:border-t-0"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-12 shrink-0 rounded-[4px] bg-[var(--soma-activity-soft)] py-0.5 text-center font-semibold text-[var(--soma-activity-text)]">
                          {submissionPlatform(submission.proofUrl, t)}
                        </span>
                        {proofUrl ? (
                          <a
                            href={proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            title={submission.proofUrl ?? undefined}
                            className="min-w-0 flex-1 truncate text-text-200 hover:text-[var(--soma-activity-text)] hover:underline"
                          >
                            {submission.proofUrl}
                          </a>
                        ) : (
                          <span className="min-w-0 flex-1 truncate text-text-300">--</span>
                        )}
                        <time className="hidden shrink-0 tabular-nums text-text-300 min-[560px]:block">
                          {formatSubmissionTime(submission.createdAt, i18n.language)}
                        </time>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 font-semibold',
                            submissionStatusClassName(submission.status)
                          )}
                        >
                          {submissionStatusLabel(submission.status, t)}
                        </span>
                      </div>
                      {submission.status === 'rejected' && submission.reviewNote ? (
                        <p className="mt-1 text-destructive">
                          {t('Your submission was rejected: {{reason}}', {
                            reason: submission.reviewNote
                          })}
                        </p>
                      ) : null}
                      {submission.status === 'revoked' && submission.reviewNote ? (
                        <p className="mt-1 text-text-300">
                          {t('The reward for this submission was revoked: {{reason}}', {
                            reason: submission.reviewNote
                          })}
                        </p>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </ActivityHistory>
        </>
      ) : null}
    </ActivityBody>
  )
}
