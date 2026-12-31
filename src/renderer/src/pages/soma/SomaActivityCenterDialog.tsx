import { Heart, Share2, Sparkles, UsersRound, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import { dialogOverlayClassName, dialogPanelClassName } from '@/components/ui/dialog-chrome'

import type {
  SomaCommerceCampaign,
  SomaCommerceCampaignSubmission,
  SomaCommerceCampaignSubmissionInput,
  SomaCommerceInviteCode,
  SomaCommerceInviteResult
} from '../../../../shared/soma-commerce'
import { SomaInviteFriendsPanel } from './SomaInviteFriendsPanel'
import { SomaLikeRewardPanel } from './SomaLikeRewardPanel'
import {
  ActivityHero,
  ActivityPanel,
  ActivityTabs,
  activityToneStyle,
  type ActivityTabItem,
  type SomaActivityTone
} from './SomaActivityPanelChrome'
import { SomaShareRewardPanel } from './SomaShareRewardPanel'
import { emitSomaAccountChanged } from './soma-account-events'
import { somaCommerceOperationsError } from './soma-commerce-errors'
import { trackSomaGrowthEvent } from './soma-growth-analytics'
import { useSomaPublicConfig } from './soma-public-config-context'

type ActivityTab = SomaActivityTone

const SEEN_STORAGE_KEYS: Record<Exclude<ActivityTab, 'invite'>, string> = {
  share: 'soma.activity.share.seen',
  likes: 'soma.activity.likes.seen'
}

const readSeenState = (): Record<ActivityTab, boolean> => {
  try {
    return {
      invite: true,
      share: localStorage.getItem(SEEN_STORAGE_KEYS.share) === 'true',
      likes: localStorage.getItem(SEEN_STORAGE_KEYS.likes) === 'true'
    }
  } catch {
    return { invite: true, share: false, likes: false }
  }
}

const campaignPriority = (campaign: SomaCommerceCampaign): number => {
  if (campaign.category === 'share') return 0
  if (campaign.category === 'likes') return 1
  return 2
}

export const SomaActivityCenterDialog = ({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const showServerMessage = i18n.language.startsWith('zh')
  const { config } = useSomaPublicConfig()
  const campaignsEnabled = config?.features.campaigns === true
  const invitationsEnabled = config?.features.invitations === true
  const [tab, setTab] = useState<ActivityTab>('invite')
  const [seenTabs, setSeenTabs] = useState<Record<ActivityTab, boolean>>(readSeenState)
  const [campaigns, setCampaigns] = useState<SomaCommerceCampaign[]>([])
  const [submissions, setSubmissions] = useState<SomaCommerceCampaignSubmission[]>([])
  const [invite, setInvite] = useState<SomaCommerceInviteCode>()
  const [loadingCampaigns, setLoadingCampaigns] = useState(false)
  const [loadingInvite, setLoadingInvite] = useState(false)
  const [campaignError, setCampaignError] = useState<string>()
  const [inviteError, setInviteError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const viewedCampaignIdsRef = useRef<Set<string>>(new Set())

  const loadCampaigns = useCallback(async (): Promise<void> => {
    if (!campaignsEnabled) {
      setCampaigns([])
      setSubmissions([])
      setCampaignError(undefined)
      return
    }
    const api = window.api?.somaCommerce
    if (!api?.listCampaigns || !api.listCampaignSubmissions) {
      setCampaignError(t('Campaigns are unavailable in this build.'))
      return
    }
    setLoadingCampaigns(true)
    setCampaignError(undefined)
    try {
      const [nextCampaigns, nextSubmissions] = await Promise.all([
        api.listCampaigns(),
        api.listCampaignSubmissions()
      ])
      setCampaigns(
        nextCampaigns
          .filter((campaign) => campaign.category === 'share' || campaign.category === 'likes')
          .sort((left, right) => campaignPriority(left) - campaignPriority(right))
      )
      setSubmissions(nextSubmissions)
    } catch (error) {
      setCampaignError(somaCommerceOperationsError(error, t, showServerMessage))
    } finally {
      setLoadingCampaigns(false)
    }
  }, [campaignsEnabled, showServerMessage, t])

  const loadInvite = useCallback(async (): Promise<void> => {
    if (!invitationsEnabled) {
      setInvite(undefined)
      setInviteError(undefined)
      return
    }
    const getMyInviteCode = window.api?.somaCommerce?.getMyInviteCode
    if (typeof getMyInviteCode !== 'function') {
      setInviteError(t('Invite rewards are unavailable in this build.'))
      return
    }
    setLoadingInvite(true)
    setInviteError(undefined)
    try {
      setInvite(await getMyInviteCode())
    } catch (error) {
      setInvite(undefined)
      setInviteError(somaCommerceOperationsError(error, t, showServerMessage))
    } finally {
      setLoadingInvite(false)
    }
  }, [invitationsEnabled, showServerMessage, t])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void Promise.resolve().then(() => {
      if (cancelled) return
      setNotice(undefined)
      setActionError(undefined)
      setTab(invitationsEnabled ? 'invite' : 'share')
      void loadCampaigns()
      void loadInvite()
    })
    return () => {
      cancelled = true
    }
  }, [invitationsEnabled, loadCampaigns, loadInvite, open])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(undefined), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!actionError) return
    const timer = window.setTimeout(() => setActionError(undefined), 6000)
    return () => window.clearTimeout(timer)
  }, [actionError])

  const selectedShareCampaign = campaigns.find((campaign) => campaign.category === 'share')
  const selectedLikeCampaign = campaigns.find((campaign) => campaign.category === 'likes')
  const hasShareCampaign = Boolean(selectedShareCampaign)
  const hasLikeCampaign = Boolean(selectedLikeCampaign)
  const selectedSubmissions = selectedShareCampaign
    ? submissions.filter((submission) => submission.campaignId === selectedShareCampaign.id)
    : []

  const tabs: ActivityTabItem[] = []
  if (invitationsEnabled) {
    tabs.push({ id: 'invite', label: t('Invite rewards'), icon: UsersRound })
  }
  if (campaignsEnabled && hasShareCampaign) {
    tabs.push({
      id: 'share',
      label: t('Creation rewards'),
      icon: Share2,
      badge: seenTabs.share ? undefined : t('New activity')
    })
  }
  if (campaignsEnabled && hasLikeCampaign) {
    tabs.push({
      id: 'likes',
      label: t('Forward and collect likes'),
      icon: Heart,
      badge: seenTabs.likes ? undefined : t('New activity')
    })
  }

  const resolvedTab: ActivityTab = tabs.some((item) => item.id === tab)
    ? tab
    : (tabs[0]?.id ?? 'invite')
  const hasContent = tabs.length > 0

  const markTabSeen = useCallback((nextTab: ActivityTab): void => {
    if (nextTab === 'invite') return
    setSeenTabs((current) => {
      if (current[nextTab]) return current
      const next = { ...current, [nextTab]: true }
      try {
        localStorage.setItem(SEEN_STORAGE_KEYS[nextTab], 'true')
      } catch {
        // Badge state is cosmetic; storage failures must not break the activity flow.
      }
      return next
    })
  }, [])

  useEffect(() => {
    if (open) markTabSeen(resolvedTab)
  }, [markTabSeen, open, resolvedTab])

  useEffect(() => {
    if (!open) {
      viewedCampaignIdsRef.current.clear()
      return
    }
    if (!campaignsEnabled) return
    const activeCampaign =
      resolvedTab === 'share'
        ? selectedShareCampaign
        : resolvedTab === 'likes'
          ? selectedLikeCampaign
          : undefined
    if (!activeCampaign || viewedCampaignIdsRef.current.has(activeCampaign.id)) return
    viewedCampaignIdsRef.current.add(activeCampaign.id)
    trackSomaGrowthEvent('campaign_viewed', 'activity_center', {
      campaignId: activeCampaign.id,
      campaignCode: activeCampaign.code
    })
  }, [campaignsEnabled, open, resolvedTab, selectedLikeCampaign, selectedShareCampaign])

  const redeemInvite = async (code: string): Promise<SomaCommerceInviteResult | undefined> => {
    setActionError(undefined)
    setNotice(undefined)
    try {
      const result = await window.api.somaCommerce.redeemInvite(code)
      trackSomaGrowthEvent('invite_redeemed', 'activity_center', {
        inviteCode: result.inviteCode,
        inviteeRewardPoints: result.inviteeRewardPoints
      })
      emitSomaAccountChanged()
      await loadInvite()
      return result
    } catch (error) {
      setActionError(somaCommerceOperationsError(error, t, showServerMessage))
      return undefined
    }
  }

  const submitCampaignProof = async (input: SomaCommerceCampaignSubmissionInput): Promise<void> => {
    if (!selectedShareCampaign) return
    setActionError(undefined)
    setNotice(undefined)
    try {
      const submission = await window.api.somaCommerce.submitCampaignProof(
        selectedShareCampaign.id,
        input
      )
      setSubmissions((current) => [
        submission,
        ...current.filter((item) => item.id !== submission.id)
      ])
      setNotice(t('Submission sent for review.'))
      trackSomaGrowthEvent('campaign_submitted', 'activity_center', {
        campaignId: selectedShareCampaign.id,
        submissionId: submission.id
      })
    } catch (error) {
      setActionError(somaCommerceOperationsError(error, t, showServerMessage))
      throw error
    }
  }

  const header =
    resolvedTab === 'invite'
      ? {
          icon: UsersRound,
          eyebrow: t('Soma invite campaign'),
          title: t('Invite friends and earn points together'),
          description: t(
            'Share the download link and invite code. You and your friend both receive points after registration.'
          )
        }
      : resolvedTab === 'share'
        ? {
            icon: Share2,
            eyebrow: t('Soma creation campaign'),
            title: t('Share your work and earn points'),
            description:
              selectedShareCampaign?.description ||
              t(
                'Publish a real Soma work, add the #Soma topic, submit the post link, and receive points based on likes after review.'
              )
          }
        : {
            icon: Heart,
            eyebrow: t('Soma forward campaign'),
            title: t('Forward and collect likes to earn points'),
            description:
              selectedLikeCampaign?.description ||
              t(
                'Forward the activity post, collect likes, send a screenshot to customer service, then redeem your code.'
              )
          }

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    if (tabs.length < 2) return
    event.preventDefault()
    const currentIndex = tabs.findIndex((item) => item.id === resolvedTab)
    const direction = event.key === 'ArrowRight' ? 1 : -1
    const next = tabs[(currentIndex + direction + tabs.length) % tabs.length]
    setTab(next.id)
    window.requestAnimationFrame(() => {
      document.getElementById(`soma-activity-tab-${next.id}`)?.focus()
    })
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          tabIndex={-1}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const content = event.currentTarget
            window.requestAnimationFrame(() => {
              const target =
                document.getElementById('soma-activity-panel') ??
                (content instanceof HTMLElement ? content : null)
              target?.focus({ preventScroll: true })
            })
          }}
          className={dialogPanelClassName(
            'flex h-[min(660px,calc(100vh_-_48px))] max-h-[calc(100vh_-_48px)] w-[min(92vw,640px)] flex-col overflow-hidden rounded-[20px] border-border-300/80 p-0 shadow-[0_24px_64px_rgba(0,0,0,0.28)] focus:outline-none'
          )}
          aria-describedby={undefined}
        >
          <div
            className="relative flex h-full min-h-0 flex-col overflow-hidden"
            style={activityToneStyle(resolvedTab)}
          >
            <Dialog.Title className="sr-only">{t('Activity center')}</Dialog.Title>
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('Close')}
                className="absolute right-[18px] top-[18px] z-20 text-text-300 hover:bg-bg-200 hover:text-text-000 focus-visible:outline-[var(--soma-activity-accent)]"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>

            {hasContent ? (
              <ActivityPanel key={resolvedTab} tone={resolvedTab}>
                <ActivityHero
                  icon={header.icon}
                  eyebrow={header.eyebrow}
                  title={header.title}
                  description={header.description}
                  tabs={
                    <ActivityTabs
                      tabs={tabs}
                      active={resolvedTab}
                      onChange={setTab}
                      onKeyDown={handleTabKeyDown}
                      label={t('Activity center')}
                    />
                  }
                />

                {resolvedTab === 'invite' && invitationsEnabled ? (
                  <SomaInviteFriendsPanel
                    invite={invite}
                    loading={loadingInvite}
                    error={inviteError}
                    onRetry={loadInvite}
                    onRedeem={redeemInvite}
                  />
                ) : null}

                {resolvedTab === 'share' && campaignsEnabled ? (
                  <SomaShareRewardPanel
                    campaign={selectedShareCampaign}
                    submissions={selectedSubmissions}
                    loading={loadingCampaigns}
                    error={campaignError}
                    onRetry={loadCampaigns}
                    onSubmit={submitCampaignProof}
                  />
                ) : null}

                {resolvedTab === 'likes' && campaignsEnabled ? (
                  <SomaLikeRewardPanel
                    campaign={selectedLikeCampaign}
                    loading={loadingCampaigns}
                    error={campaignError}
                    onRetry={loadCampaigns}
                  />
                ) : null}
              </ActivityPanel>
            ) : (
              <div className="flex h-full flex-col items-center justify-center px-8 text-center">
                {loadingCampaigns || loadingInvite ? (
                  <>
                    <Sparkles
                      className="size-6 animate-pulse text-text-300/70"
                      aria-hidden="true"
                    />
                    <p className="mt-3 text-[14px] text-text-300">{t('Loading activities...')}</p>
                  </>
                ) : (
                  <>
                    <Sparkles className="size-6 text-text-300/70" aria-hidden="true" />
                    <p className="mt-3 text-[14px] font-medium text-text-000">
                      {t('No activities are available right now.')}
                    </p>
                    <p className="mt-1 max-w-[42ch] text-[12px] leading-5 text-text-300">
                      {t('Invite and share rewards will appear here when operations enables them.')}
                    </p>
                  </>
                )}
              </div>
            )}

            {notice ? (
              <p
                role="status"
                className="pointer-events-none absolute bottom-5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-[10px] bg-emerald-600 px-3.5 py-2 text-[12px] font-medium text-white shadow-lg"
              >
                {notice}
              </p>
            ) : null}
            {actionError ? (
              <p
                role="alert"
                className="pointer-events-none absolute bottom-5 left-1/2 z-20 max-w-[80%] -translate-x-1/2 rounded-[10px] bg-destructive px-3.5 py-2 text-center text-[12px] font-medium leading-5 text-white shadow-lg"
              >
                {actionError}
              </p>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
