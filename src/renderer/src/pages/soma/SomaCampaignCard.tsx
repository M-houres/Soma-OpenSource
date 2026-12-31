import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  Share2,
  ShieldCheck,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { safeExternalHttpUrl } from '@/lib/safe-external-url'

import type {
  SomaCommerceCampaign,
  SomaCommerceCampaignSubmission,
  SomaCommerceCampaignSubmissionInput
} from '../../../../shared/soma-commerce'
import { canvasToPngBlob, drawWrappedText } from './soma-share-poster'

const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024
const SCREENSHOT_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

const formatCampaignDate = (value: string): string =>
  new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value))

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

export const SomaCampaignCard = ({
  campaign,
  submissions,
  busy,
  shareUrl,
  onShared,
  onClaim,
  onSubmit
}: {
  campaign: SomaCommerceCampaign
  submissions: SomaCommerceCampaignSubmission[]
  busy: boolean
  shareUrl?: string
  onShared?: (channel: 'poster' | 'text') => void
  onClaim: () => Promise<void>
  onSubmit: (input: SomaCommerceCampaignSubmissionInput) => Promise<void>
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [evidenceText, setEvidenceText] = useState('')
  const [proofUrl, setProofUrl] = useState('')
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string>()
  const [screenshotName, setScreenshotName] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [readingScreenshot, setReadingScreenshot] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareMessage, setShareMessage] = useState<string>()
  const [shareFailed, setShareFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const latest = submissions[0]
  const pending = submissions.find((submission) => submission.status === 'pending')
  const submissionLimit = campaign.maxSubmissionsPerUser ?? 3
  const reachedLimit = submissions.length >= submissionLimit
  const manualReview = campaign.participationMode === 'manual_review'
  const startsAt = Date.parse(campaign.startsAt)
  const endsAt = Date.parse(campaign.endsAt)
  const notStarted = Number.isFinite(startsAt) && now < startsAt
  const expired = Number.isFinite(endsAt) && now >= endsAt
  const unavailable = notStarted || expired

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const rewardTiers = [...(campaign.rewardTiers ?? [])].sort(
    (left, right) => left.minLikes - right.minLikes
  )
  const tierRewardText = rewardTiers.map((tier) =>
    tier.minLikes > 0
      ? t('{{likes}}+ likes: +{{points}} points', {
          likes: tier.minLikes.toLocaleString(i18n.language),
          points: tier.points.toLocaleString(i18n.language)
        })
      : t('Reward: +{{points}} points', { points: tier.points })
  )
  const rewardText = [
    tierRewardText.length > 0
      ? tierRewardText.join(' · ')
      : campaign.rewardPoints > 0
        ? t('Reward: +{{points}} points', {
            points: campaign.rewardPoints.toLocaleString(i18n.language)
          })
        : null,
    campaign.rewardCaseTitle ? t('Case: {{title}}', { title: campaign.rewardCaseTitle }) : null
  ]
    .filter((value): value is string => Boolean(value))
    .join(' · ')

  const shareText = [
    t('I am joining the Soma campaign "{{name}}".', { name: campaign.name }),
    campaign.description,
    rewardText,
    t('Campaign ends {{date}}.', { date: formatCampaignDate(campaign.endsAt) }),
    t('Open Soma and go to My to join.'),
    shareUrl
  ]
    .filter((value): value is string => Boolean(value?.trim()))
    .join('\n')

  const chooseScreenshot = async (file: File | undefined): Promise<void> => {
    if (!file) return
    setFormError(undefined)
    if (!SCREENSHOT_TYPES.has(file.type)) {
      setFormError(t('The screenshot must be a PNG, JPEG, or WebP image under 3 MB.'))
      return
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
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
    setFormError(undefined)
    if (evidenceText.trim().length < 5) {
      setFormError(t('Enter at least 5 characters describing your submission.'))
      return
    }
    if (campaign.evidenceRequired && !proofUrl.trim() && !screenshotDataUrl) {
      setFormError(t('This campaign requires a proof link or screenshot.'))
      return
    }
    try {
      await onSubmit({
        evidenceText: evidenceText.trim(),
        proofUrl: proofUrl.trim() || undefined,
        screenshotDataUrl
      })
      setExpanded(false)
      setEvidenceText('')
      setProofUrl('')
      clearScreenshot()
    } catch {
      setFormError(t('Could not submit this campaign. Try again.'))
    }
  }

  const copyShareText = async (): Promise<void> => {
    setShareFailed(false)
    setShareMessage(undefined)
    if (!navigator.clipboard?.writeText) {
      setShareMessage(
        t('Clipboard access is unavailable. Select and copy the invite text manually.')
      )
      setShareFailed(true)
      return
    }
    try {
      await navigator.clipboard.writeText(shareText)
      setShareMessage(t('Campaign share text copied.'))
      onShared?.('text')
    } catch {
      setShareMessage(t('Could not copy the campaign share text.'))
      setShareFailed(true)
    }
  }

  const downloadPoster = async (): Promise<void> => {
    setSharing(true)
    setShareFailed(false)
    setShareMessage(undefined)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1440
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas is unavailable')

      const background = context.createLinearGradient(0, 0, 1080, 1440)
      background.addColorStop(0, '#092824')
      background.addColorStop(0.58, '#12443b')
      background.addColorStop(1, '#061a17')
      context.fillStyle = background
      context.fillRect(0, 0, 1080, 1440)

      context.fillStyle = 'rgba(174, 255, 219, 0.10)'
      context.beginPath()
      context.arc(920, 210, 280, 0, Math.PI * 2)
      context.fill()

      context.fillStyle = '#b8f5d8'
      context.font = '700 34px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillText('SOMA', 82, 104)
      context.fillStyle = 'rgba(232, 255, 246, 0.68)'
      context.font = '500 22px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillText(t('Campaign invitation'), 82, 140)

      context.fillStyle = '#f5fff9'
      context.font = '700 68px "Microsoft YaHei", "PingFang SC", sans-serif'
      drawWrappedText(context, campaign.name, 82, 288, 890, 88)
      context.fillStyle = 'rgba(232, 255, 246, 0.78)'
      context.font = '400 30px "Microsoft YaHei", "PingFang SC", sans-serif'
      drawWrappedText(
        context,
        campaign.description || campaign.taskInstructions || t('A Soma research campaign.'),
        82,
        410,
        900,
        46
      )

      context.fillStyle = '#e7f7ef'
      context.beginPath()
      context.roundRect(82, 640, 916, 260, 34)
      context.fill()
      context.fillStyle = '#15362f'
      context.font = '700 40px "Microsoft YaHei", "PingFang SC", sans-serif'
      drawWrappedText(context, rewardText || t('Research rewards'), 130, 724, 820, 52)
      context.fillStyle = '#4b6b62'
      context.font = '500 28px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillText(t('Ends {{date}}', { date: formatCampaignDate(campaign.endsAt) }), 130, 842)

      context.fillStyle = '#ffffff'
      context.font = '700 36px "Microsoft YaHei", "PingFang SC", sans-serif'
      context.fillText(t('Open Soma > My > Campaigns'), 82, 1050)
      context.fillStyle = 'rgba(232, 255, 246, 0.70)'
      context.font = '400 25px "Microsoft YaHei", "PingFang SC", sans-serif'
      drawWrappedText(
        context,
        t(
          'Share your practice, collect responses, submit evidence, and receive rewards after review.'
        ),
        82,
        1110,
        900,
        38
      )
      if (shareUrl) {
        context.fillStyle = 'rgba(232, 255, 246, 0.52)'
        context.font = '400 21px ui-monospace, "Cascadia Mono", monospace'
        drawWrappedText(context, shareUrl, 82, 1320, 900, 32)
      }

      const blob = await canvasToPngBlob(canvas)
      const result = await window.api.saveBlobFile({
        suggestedName: `soma-campaign-${campaign.code}.png`,
        mimeType: 'image/png',
        data: await blob.arrayBuffer()
      })
      setShareMessage(
        result.saved
          ? t('Campaign poster saved.')
          : t('Poster download cancelled; no file was written.')
      )
      if (result.saved) onShared?.('poster')
    } catch {
      setShareMessage(t('Could not create the campaign poster. Please try again.'))
      setShareFailed(true)
    } finally {
      setSharing(false)
    }
  }

  return (
    <div
      className="overflow-hidden rounded-2xl border border-border-300/80 bg-bg-000 text-xs shadow-[0_1px_0_rgba(255,255,255,0.02)_inset]"
      data-testid={`soma-campaign-${campaign.code}`}
    >
      <div className="border-b border-border-300/60 bg-gradient-to-br from-primary/[0.07] via-bg-000 to-bg-000 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[13px] font-semibold text-text-000">{campaign.name}</p>
              {unavailable ? (
                <span className="rounded-full border border-border-300 bg-bg-100 px-2 py-0.5 text-xs text-text-300">
                  {expired ? t('Ended') : t('Starts soon')}
                </span>
              ) : null}
            </div>
            {campaign.description ? (
              <p className="mt-1.5 max-w-[64ch] leading-5 text-text-300">{campaign.description}</p>
            ) : null}
          </div>
          {manualReview ? (
            <span className="shrink-0 rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {t('Manual review')}
            </span>
          ) : (
            <Button
              variant="ghost"
              size="xs"
              disabled={busy || Boolean(pending) || unavailable}
              onClick={() => void onClaim()}
            >
              {busy ? <LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> : null}
              {t('Claim')}
            </Button>
          )}
        </div>

        <div className="mt-3 grid gap-2 text-xs text-text-200 sm:grid-cols-2">
          {rewardText ? (
            <p className="flex items-center gap-1.5 rounded-lg bg-bg-100/80 px-2.5 py-2">
              <ShieldCheck className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>{rewardText}</span>
            </p>
          ) : null}
          <p className="flex items-center gap-1.5 rounded-lg bg-bg-100/80 px-2.5 py-2">
            <CalendarDays className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
            <span>
              {t('{{start}} to {{end}}', {
                start: formatCampaignDate(campaign.startsAt),
                end: formatCampaignDate(campaign.endsAt)
              })}
            </span>
          </p>
        </div>
        {rewardTiers.length > 0 ? (
          <p className="mt-2 text-xs leading-4 text-text-300">
            {t('Rewards use the like count at review. Points are credited after approval.')}
          </p>
        ) : null}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-300">
          <span>
            {t('Submitted {{used}} / {{limit}}', {
              used: submissions.length,
              limit: submissionLimit
            })}
          </span>
          <span>{t('Per-user reward limit: {{limit}}', { limit: campaign.perUserLimit })}</span>
          {!manualReview ? <span>{t('Instant reward')}</span> : null}
        </p>
      </div>

      <div className="px-4 py-3">
        {unavailable ? (
          <p className="mb-3 rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-amber-700 dark:text-amber-300">
            {expired
              ? t('This campaign has ended. Existing review records remain available.')
              : t('This campaign has not started yet.')}
          </p>
        ) : null}
        {latest ? (
          <div className="mt-2 rounded-lg border border-border-300/70 bg-bg-100/70 px-2.5 py-2">
            <p className="flex items-center gap-1.5 font-medium text-text-200">
              {latest.status === 'pending' ? (
                <Clock3
                  className="size-3.5 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              ) : latest.status === 'approved' ? (
                <CheckCircle2
                  className="size-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
              ) : null}
              {submissionStatusLabel(latest.status, t)}
            </p>
            {latest.status === 'pending' ? (
              <p className="mt-1 leading-5 text-text-300">
                {t('Pending review. Rewards are issued after operations approval.')}
              </p>
            ) : latest.status === 'rejected' && latest.reviewNote ? (
              <p className="mt-1 leading-5 text-destructive">
                {t('Your submission was rejected: {{reason}}', { reason: latest.reviewNote })}
              </p>
            ) : latest.status === 'revoked' && latest.reviewNote ? (
              <p className="mt-1 leading-5 text-text-300">
                {t('The reward for this submission was revoked: {{reason}}', {
                  reason: latest.reviewNote
                })}
              </p>
            ) : null}
          </div>
        ) : null}

        {manualReview ? (
          <div className="mt-2">
            {campaign.taskInstructions ? (
              <p className="whitespace-pre-wrap rounded-lg bg-bg-100/70 px-2.5 py-2 leading-5 text-text-300">
                {campaign.taskInstructions}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-text-300">
                {t('Submitted {{used}} / {{limit}}', {
                  used: submissions.length,
                  limit: submissionLimit
                })}
              </p>
              {!pending ? (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busy || reachedLimit || unavailable}
                  aria-expanded={expanded}
                  onClick={() => setExpanded((value) => !value)}
                >
                  <ChevronDown
                    className={`size-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  {reachedLimit
                    ? t('No more review submissions are available for this campaign.')
                    : unavailable
                      ? expired
                        ? t('Campaign ended')
                        : t('Campaign not started')
                      : t('Submit evidence')}
                </Button>
              ) : null}
            </div>

            {expanded && !pending && !reachedLimit ? (
              <div className="mt-3 space-y-2 border-t border-border-300/70 pt-3">
                <label className="block">
                  <span className="mb-1 block font-medium text-text-200">
                    {t('Describe how you completed the task')}
                  </span>
                  <Textarea
                    value={evidenceText}
                    maxLength={2000}
                    rows={3}
                    className="min-h-20 text-xs"
                    placeholder={t('Describe how you completed the task')}
                    onChange={(event) => setEvidenceText(event.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-text-200">
                    {t('Proof link (optional)')}
                  </span>
                  <Input
                    value={proofUrl}
                    type="url"
                    inputMode="url"
                    maxLength={2048}
                    placeholder="https://"
                    onChange={(event) => setProofUrl(event.target.value)}
                  />
                </label>
                <div>
                  <span className="mb-1 block font-medium text-text-200">
                    {t('Screenshot (optional)')}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    aria-label={t('Choose screenshot')}
                    onChange={(event) => void chooseScreenshot(event.target.files?.[0])}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={readingScreenshot || busy}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {readingScreenshot ? (
                        <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <ImagePlus className="size-3" aria-hidden="true" />
                      )}
                      {t('Choose screenshot')}
                    </Button>
                    {screenshotName ? (
                      <span className="flex min-w-0 max-w-[220px] items-center gap-1 text-xs text-text-300">
                        <span className="truncate">{screenshotName}</span>
                        <button
                          type="button"
                          className="rounded p-0.5 text-text-300 hover:bg-bg-100 hover:text-text-000"
                          aria-label={t('Remove screenshot')}
                          onClick={clearScreenshot}
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </span>
                    ) : (
                      <span className="text-xs text-text-300">
                        {t('PNG, JPEG or WebP, up to 3 MB.')}
                      </span>
                    )}
                  </div>
                  {screenshotDataUrl ? (
                    <img
                      src={screenshotDataUrl}
                      alt={t('Screenshot preview')}
                      className="mt-2 max-h-40 rounded-lg border border-border-300 object-contain"
                    />
                  ) : null}
                </div>
                {formError ? (
                  <p
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-destructive"
                    role="alert"
                  >
                    {formError}
                  </p>
                ) : null}
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={busy}
                    onClick={() => setExpanded(false)}
                  >
                    {t('Cancel')}
                  </Button>
                  <Button
                    size="xs"
                    disabled={
                      busy || unavailable || readingScreenshot || evidenceText.trim().length < 5
                    }
                    onClick={() => void submit()}
                  >
                    {busy ? (
                      <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                    ) : null}
                    {t('Submit for review')}
                  </Button>
                </div>
              </div>
            ) : null}

            {safeExternalHttpUrl(latest?.proofUrl) ? (
              <a
                href={safeExternalHttpUrl(latest?.proofUrl)}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
              >
                <ExternalLink className="size-3" aria-hidden="true" />
                {t('Open submitted proof')}
              </a>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border-300/60 pt-3">
          <Button
            variant="outline"
            size="xs"
            disabled={sharing}
            onClick={() => void downloadPoster()}
          >
            {sharing ? (
              <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-3" aria-hidden="true" />
            )}
            {t('Download campaign poster')}
          </Button>
          <Button variant="ghost" size="xs" onClick={() => void copyShareText()}>
            <Copy className="size-3" aria-hidden="true" />
            {t('Copy campaign share text')}
          </Button>
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-text-300">
            <Share2 className="size-3" aria-hidden="true" />
            {t('Share, collect responses, then submit evidence')}
          </span>
          {shareMessage ? (
            <p
              className={`w-full text-xs ${shareFailed ? 'text-destructive' : 'text-text-300'}`}
              role="status"
            >
              {shareMessage}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}
