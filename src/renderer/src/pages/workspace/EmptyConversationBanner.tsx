import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Download,
  GitFork,
  Info,
  LoaderCircle,
  PackageOpen,
  Search
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { sessionPackageImportAvailable } from '@/lib/session-package-capabilities'
import { importSessionPackage } from '@/lib/session-package-import'

import { SomaGeneMark } from '@/components/soma-gene-mark'
import { SpecialistAvatar } from '@/pages/settings/specialist-avatar'
import { canonicalSomaSkillId } from '@/pages/soma/resource-catalog'
import { openSomaSpecialistLibrary } from '@/pages/soma/soma-specialist-library'
import {
  buildInstalledSomaSpecialistDependencyView,
  type SomaInstalledSpecialistDependencyProfile
} from '@/pages/soma/SomaSpecialistDependencyPanel'
import { useMarketplaceStore } from '@/stores/marketplace-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import type { MarketplaceSpecialistListing } from '../../../../shared/specialist-marketplace'

import {
  PREINSTALLED_RESEARCH_START_SPECIALIST_IDS,
  rankResearchStartRecommendations,
  relatedResearchStartSpecialists,
  researchStartRecommendationsFor,
  type ResearchStartExpert,
  type ResearchStartRecommendation
} from './research-start-recommendations'

const specialistIsReady = (
  expert: ResearchStartExpert,
  installedSkillIds: ReadonlySet<string>,
  connectedConnectorIds: ReadonlySet<string>
): boolean => {
  if (expert.setupPending || !expert.capabilityMode || !expert.selectedCapabilities) return false
  const view = buildInstalledSomaSpecialistDependencyView({
    specialist: expert as SomaInstalledSpecialistDependencyProfile,
    installedSkillIds,
    connectedConnectorIds
  })
  return view.missingSkillIds.length === 0 && view.missingConnectorIds.length === 0
}

const currentSpecialistIsReady = (specialistId: string): boolean => {
  const expert = useSpecialistStore
    .getState()
    .items.find(
      (item): item is Exclude<typeof item, { kind: 'reviewer' }> =>
        item.id === specialistId && item.kind !== 'reviewer'
    )
  if (!expert?.enabled) return false
  const settings = useSettingsStore.getState()
  const installedSkillIds = new Set(
    settings.skills
      .filter((skill) => skill.available !== false)
      .map((skill) => canonicalSomaSkillId(skill.id))
  )
  const connectedConnectorIds = new Set(
    settings.connectors.filter((connector) => connector.enabled).map((connector) => connector.id)
  )
  return specialistIsReady(expert, installedSkillIds, connectedConnectorIds)
}
import { installStarterSpecialist } from './starter-specialist-install'

const SessionPackageEntryRow = ({
  projectId,
  compact = false
}: {
  projectId: string
  compact?: boolean
}): React.JSX.Element => {
  const { t } = useTranslation()
  const pickerRef = useRef<HTMLInputElement>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerHoveredRef = useRef(false)
  const contentHoveredRef = useRef(false)
  const triggerFocusedRef = useRef(false)
  const contentFocusedRef = useRef(false)
  // Radix reports Escape and outside-pointer dismissal through onOpenChange(false). Keep that
  // dismissal authoritative until the pointer/focus enters the trigger again; otherwise a hover
  // state that is still true can immediately reopen the controlled popover.
  const dismissedRef = useRef(false)

  const browse = (): void => pickerRef.current?.click()
  const cancelGuideClose = (): void => {
    if (closeTimerRef.current === null) return
    clearTimeout(closeTimerRef.current)
    closeTimerRef.current = null
  }
  const openGuide = (): void => {
    cancelGuideClose()
    if (dismissedRef.current) return
    setGuideOpen(true)
  }
  const scheduleGuideClose = (): void => {
    cancelGuideClose()
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null
      if (
        !triggerHoveredRef.current &&
        !contentHoveredRef.current &&
        !triggerFocusedRef.current &&
        !contentFocusedRef.current
      ) {
        setGuideOpen(false)
      }
    }, 120)
  }

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) clearTimeout(closeTimerRef.current)
    },
    []
  )

  return (
    <div
      data-testid="session-package-entry"
      className={
        compact
          ? 'pointer-events-auto mx-auto mt-4 flex w-fit max-w-full items-center gap-1.5 text-text-100'
          : 'pointer-events-auto mt-2.5 flex w-[420px] max-w-full items-center gap-3 rounded-[10px] border-[1.5px] border-dashed border-bg-400 bg-transparent px-4 py-3 text-left transition-colors hover:border-text-300 hover:bg-bg-200/50'
      }
    >
      <input
        ref={pickerRef}
        type="file"
        accept=".science"
        tabIndex={-1}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void importSessionPackage(projectId, file)
        }}
      />
      {!compact && (
        <span className="flex size-[30px] shrink-0 items-center justify-center rounded-lg bg-bg-200 text-text-200 transition-colors">
          <PackageOpen className="size-[15px]" aria-hidden="true" />
        </span>
      )}
      <button
        type="button"
        aria-label={t('Choose a .science file')}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md p-1 text-left transition-colors hover:text-text-000 focus-visible:keyboard-focus"
        onClick={browse}
      >
        {compact && <PackageOpen className="size-3.5 shrink-0" aria-hidden="true" />}
        <span>
          <span
            className={compact ? 'block text-xs' : 'block text-[13px] font-medium text-text-000'}
          >
            {t('Import previous research')}
          </span>
          <span className={compact ? 'sr-only' : 'mt-0.5 block text-xs text-text-100'}>
            {t('Drag a .science research package onto this page, or choose a file')}
          </span>
        </span>
      </button>
      <Popover
        open={guideOpen}
        onOpenChange={(open) => {
          if (open) {
            dismissedRef.current = false
            setGuideOpen(true)
          } else {
            dismissedRef.current = true
            cancelGuideClose()
            setGuideOpen(false)
          }
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={t('What is a .science research package?')}
            className="flex size-[22px] shrink-0 cursor-help items-center justify-center rounded-full text-text-300 transition-colors hover:bg-bg-300 hover:text-text-100 focus-visible:keyboard-focus"
            onClick={(event) => event.stopPropagation()}
            onMouseEnter={() => {
              dismissedRef.current = false
              triggerHoveredRef.current = true
              openGuide()
            }}
            onMouseLeave={() => {
              triggerHoveredRef.current = false
              dismissedRef.current = false
              scheduleGuideClose()
            }}
            onFocus={() => {
              dismissedRef.current = false
              triggerFocusedRef.current = true
              openGuide()
            }}
            onBlur={() => {
              triggerFocusedRef.current = false
              scheduleGuideClose()
            }}
          >
            <Info className="size-3.5" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="center"
          sideOffset={10}
          className="w-[330px] rounded-[10px] border border-border bg-bg-000 p-3 text-text-000"
          onOpenAutoFocus={(event) => {
            // Hover should not steal focus from the page; keyboard focus can move into the guide.
            if (!triggerFocusedRef.current) event.preventDefault()
          }}
          onMouseEnter={() => {
            dismissedRef.current = false
            contentHoveredRef.current = true
            openGuide()
          }}
          onMouseLeave={() => {
            contentHoveredRef.current = false
            dismissedRef.current = false
            scheduleGuideClose()
          }}
          onFocus={() => {
            contentFocusedRef.current = true
            openGuide()
          }}
          onBlur={() => {
            contentFocusedRef.current = false
            scheduleGuideClose()
          }}
        >
          <p className="text-[12.5px] font-semibold text-text-000">
            {t('What is a .science research package?')}
          </p>
          <p className="mt-1.5 text-xs leading-normal text-text-100">
            {t(
              'A .science research package contains the exported research history and any files included at export. Import opens read-only history; fork the imported history to continue researching in your own copy.'
            )}
          </p>
          <div className="mt-2.5 flex items-center gap-2 border-t border-bg-300 pt-2.5">
            <span className="flex items-center gap-1.5">
              <PackageOpen className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                <span className="block whitespace-nowrap text-xs font-medium text-text-000">
                  {t('Import')}
                </span>
                <span className="block whitespace-nowrap text-xs text-text-300">
                  {t('read-only history')}
                </span>
              </span>
            </span>
            <ArrowRight className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
            <span className="flex items-center gap-1.5">
              <GitFork className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                <span className="block whitespace-nowrap text-xs font-medium text-text-000">
                  {t('Fork')}
                </span>
                <span className="block whitespace-nowrap text-xs text-text-300">
                  {t('continue research')}
                </span>
              </span>
            </span>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

const EmptyConversationBanner = ({
  onStartResearch,
  researchTitle,
  sessionImport
}: {
  onStartResearch?: (prompt: string) => void
  researchTitle?: string
  sessionImport?: { projectId: string; canImport: boolean }
}): React.JSX.Element => {
  const { t } = useTranslation()

  return (
    <div
      data-testid="empty-conversation-banner"
      className="pointer-events-none absolute inset-x-0 top-[42%] flex -translate-y-1/2 flex-col items-center gap-4 px-6 text-center"
    >
      <SomaGeneMark
        testId="new-research-gene-mark"
        className="h-28 w-auto opacity-40 md:h-32 dark:opacity-80"
      />
      <div className="flex flex-col gap-2">
        <h2 className="text-balance text-lg font-normal text-text-000 md:text-xl">
          {researchTitle
            ? t('What would you like to understand about this research?')
            : t('New research')}
        </h2>
        <p className="text-xs text-text-100">
          {researchTitle
            ? t('Play the replay on the right, or ask about the archived methods and results.')
            : t('Attach data or papers, then describe what you want to find out.')}
        </p>
      </div>
      {onStartResearch ? (
        <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onStartResearch(t('Analyze my data and explain the main findings.'))}
          >
            {t('Analyze data')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onStartResearch(t('Compare these papers and summarize their evidence.'))}
          >
            {t('Compare papers')}
          </Button>
        </div>
      ) : null}
      {sessionImport?.canImport && sessionImport.projectId && sessionPackageImportAvailable() ? (
        <SessionPackageEntryRow projectId={sessionImport.projectId} />
      ) : null}
    </div>
  )
}

const NewConversationIntro = (): React.JSX.Element => {
  const { t } = useTranslation()

  return (
    <header data-testid="new-conversation-intro" className="mb-8 px-1 text-center md:px-3">
      <div className="mb-4 flex items-center justify-center gap-3">
        <SomaGeneMark testId="new-conversation-intro-icon" className="h-14 w-auto md:h-16" />
        <span className="text-[34px] font-semibold tracking-[-0.04em] text-text-000 md:text-[40px]">
          Soma
        </span>
      </div>
      <h2 className="text-balance text-[22px] font-semibold leading-8 tracking-[-0.025em] text-text-000 md:text-[28px] md:leading-10">
        {t('Start building your research')}
      </h2>
    </header>
  )
}

const PROMPT_PLACEHOLDER_PATTERN = /(《[^》]*》|\[[^\]]*\])/g

const marketplaceListingFor = (
  snapshot: ReturnType<typeof useMarketplaceStore.getState>['snapshot'],
  specialistId: string
): MarketplaceSpecialistListing | undefined => {
  let selected: MarketplaceSpecialistListing | undefined
  for (const listing of snapshot?.specialists ?? []) {
    if (listing.id !== specialistId) continue
    if (!selected || (listing.sourceTrust === 'official' && selected.sourceTrust !== 'official')) {
      selected = listing
    }
  }
  return selected
}

const renderPromptWithTopicHighlight = (prompt: string): React.ReactNode =>
  prompt.split(PROMPT_PLACEHOLDER_PATTERN).map((segment, index) => {
    const isAnglePlaceholder = segment.startsWith('《') && segment.endsWith('》')
    const isBracketPlaceholder = segment.startsWith('[') && segment.endsWith(']')
    if (!isAnglePlaceholder && !isBracketPlaceholder) {
      return <span key={index}>{segment}</span>
    }
    return (
      <span key={index}>
        {segment[0]}
        <span className="font-medium">{segment.slice(1, -1)}</span>
        {segment.at(-1)}
      </span>
    )
  })

const NewConversationStart = ({
  onStartResearch,
  onStartRecommendation,
  onSelectSpecialist,
  researchContext
}: {
  onStartResearch?: (prompt: string) => void
  onStartRecommendation?: (recommendation: ResearchStartRecommendation, prompt: string) => void
  onSelectSpecialist?: (specialistId: string) => void
  researchContext?: string
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const [page, setPage] = useState(0)
  const [busySpecialistId, setBusySpecialistId] = useState<string>()
  const [installError, setInstallError] = useState<string>()
  const [routingQuery, setRoutingQuery] = useState('')
  const specialistItems = useSpecialistStore((state) => state.items)
  const specialistsLoaded = useSpecialistStore((state) => state.isLoaded)
  const loadSpecialists = useSpecialistStore((state) => state.load)
  const refreshMarketplace = useMarketplaceStore((state) => state.refresh)
  const installedSkills = useSettingsStore((state) => state.skills)
  const installedConnectors = useSettingsStore((state) => state.connectors)
  useEffect(() => {
    if (specialistsLoaded || typeof window.api?.specialist?.list !== 'function') return
    void loadSpecialists().catch(() => undefined)
  }, [loadSpecialists, specialistsLoaded])
  useEffect(() => {
    if (typeof window.api?.specialist?.listMarketplace !== 'function') return
    void refreshMarketplace()
  }, [refreshMarketplace])
  const runnableExperts = specialistItems.filter(
    (item): item is Exclude<typeof item, { kind: 'reviewer' }> => item.kind !== 'reviewer'
  )
  const installedExperts = new Map(runnableExperts.map((expert) => [expert.id, expert] as const))
  const installedSkillIds = new Set(
    installedSkills
      .filter((skill) => skill.available !== false)
      .map((skill) => canonicalSomaSkillId(skill.id))
  )
  const enabledConnectorIds = new Set(
    installedConnectors.filter((connector) => connector.enabled).map((connector) => connector.id)
  )
  const readyById = new Map(
    runnableExperts.map((expert) => {
      return [expert.id, specialistIsReady(expert, installedSkillIds, enabledConnectorIds)] as const
    })
  )
  const preinstalledIds = new Set(PREINSTALLED_RESEARCH_START_SPECIALIST_IDS)
  const recommendations = researchStartRecommendationsFor(runnableExperts)
  const rankedRecommendations = useMemo(
    () => rankResearchStartRecommendations(recommendations, runnableExperts, routingQuery),
    [recommendations, routingQuery, runnableExperts]
  )
  const useEnglishPrompt = !i18n.language.startsWith('zh')
  const relatedSpecialists = routingQuery.trim()
    ? relatedResearchStartSpecialists(
        rankedRecommendations,
        rankedRecommendations[0]?.specialistId ?? ''
      )
    : []
  const pageSize = 4
  const pageCount = Math.max(1, Math.ceil(rankedRecommendations.length / pageSize))
  const safePage = Math.min(page, pageCount - 1)
  const visibleRecommendations = rankedRecommendations.slice(
    safePage * pageSize,
    safePage * pageSize + pageSize
  )
  const updateRoutingQuery = (nextQuery: string): void => {
    setRoutingQuery(nextQuery)
    setPage(0)
  }
  const contextualPrompt = (
    recommendation: ResearchStartRecommendation,
    leadText?: string
  ): string => {
    const templatePrompt = useEnglishPrompt ? recommendation.promptEn : recommendation.prompt
    const prompt = leadText?.trim() || templatePrompt
    const related = leadText?.trim()
      ? relatedResearchStartSpecialists(rankedRecommendations, recommendation.specialistId)
      : []
    const relatedReview =
      related.length > 0
        ? useEnglishPrompt
          ? `Related Specialist review scope: ${related.map((item) => item.titleEn).join(', ')}. Identify which parts need their independent review or later handoff. Do not claim that they have already reviewed or executed work.`
          : `相邻专家复核范围：${related.map((item) => item.title).join('、')}。请指出其中哪些部分需要他们独立复核或后续交接；不要声称他们已经完成复核或执行。`
        : undefined
    if (useEnglishPrompt) {
      const scope = researchContext?.trim()
        ? `Research project: ${researchContext.trim()}`
        : 'Research project: current new study'
      return [
        `${scope}. Current task: ${prompt} First, using the project's existing goals, data, or literature, restate in one paragraph the research object, core question, known materials, and expected output, and identify the 1–3 most important gaps plus the information you need from me. Do not assume when information is missing.`,
        ...(relatedReview ? [relatedReview] : []),
        'Once that information is supplied, give a reviewable execution plan covering data or literature checks, analysis steps and key assumptions, validation or sensitivity analysis, and the boundaries of interpretation. Do not fabricate data, literature, metrics, or results; mark uncertainty explicitly.'
      ].join('\n\n')
    }
    const scope = researchContext?.trim()
      ? `研究项目：${researchContext.trim()}`
      : '研究项目：当前新建研究'
    return [
      `${scope}。当前任务：${prompt} 请先基于项目已有目标、数据或文献，用一段话复述研究对象、核心问题、已知材料和期望产出，并指出最关键的 1–3 个缺口及需要我补充的信息；信息不足时不要自行假设。`,
      ...(relatedReview ? [relatedReview] : []),
      '信息补充后，再给出可复核的执行方案，覆盖数据或文献检查、分析步骤与关键假设、验证或敏感性分析、结果解释边界。不要编造数据、文献、指标或结果，不确定处明确标注。'
    ].join('\n\n')
  }
  const startRecommendation = (
    recommendation: ResearchStartRecommendation,
    leadText?: string
  ): void => {
    const prompt = contextualPrompt(recommendation, leadText)
    if (onStartRecommendation) {
      onStartRecommendation(recommendation, prompt)
      return
    }
    onSelectSpecialist?.(recommendation.specialistId)
    onStartResearch?.(prompt)
  }
  const activateRecommendation = async (
    recommendation: ResearchStartRecommendation,
    leadText?: string
  ): Promise<void> => {
    if (busySpecialistId !== undefined) return
    setInstallError(undefined)
    const installed = installedExperts.get(recommendation.specialistId)
    if (installed?.enabled) {
      if (readyById.get(installed.id)) startRecommendation(recommendation, leadText)
      else openSomaSpecialistLibrary({ kind: 'edit', id: installed.id })
      return
    }
    // The three launch Specialists are part of the app baseline. If the catalogue has not
    // answered yet, do not turn a first-click into an unnecessary Marketplace visit.
    if (!specialistsLoaded && preinstalledIds.has(recommendation.specialistId)) {
      startRecommendation(recommendation, leadText)
      return
    }

    let listing = marketplaceListingFor(
      useMarketplaceStore.getState().snapshot,
      recommendation.specialistId
    )
    setBusySpecialistId(recommendation.specialistId)
    try {
      if (installed) {
        await useSpecialistStore.getState().setEnabled(installed.id, true)
        await useSpecialistStore.getState().load({ force: true })
        if (currentSpecialistIsReady(installed.id)) startRecommendation(recommendation, leadText)
        else openSomaSpecialistLibrary({ kind: 'edit', id: installed.id })
        return
      }
      if (!listing) {
        // A curated Expert can be absent only because the catalogue has not answered yet. Refresh
        // once before treating the launch card as unreachable; the bundled Soma catalogue is a
        // local source, so this does not depend on a Marketplace release being published.
        await refreshMarketplace({ forceRefresh: true })
        listing = marketplaceListingFor(
          useMarketplaceStore.getState().snapshot,
          recommendation.specialistId
        )
        if (!listing) throw new Error('Specialist listing is unavailable.')
      }
      const result = await installStarterSpecialist(listing)
      if (result === 'installed') {
        if (currentSpecialistIsReady(recommendation.specialistId))
          startRecommendation(recommendation, leadText)
        else
          openSomaSpecialistLibrary({
            kind: 'edit',
            id: recommendation.specialistId
          })
        return
      }
      openSomaSpecialistLibrary({
        kind: 'marketplace-release',
        sourceId: listing.sourceId,
        id: listing.id,
        version: listing.version,
        sourceName: listing.sourceName,
        sourceTrust: listing.sourceTrust,
        installedVersion: listing.installedVersion,
        updateAvailable: listing.updateAvailable
      })
    } catch {
      setInstallError(t('Could not install this Specialist.'))
    } finally {
      setBusySpecialistId(undefined)
    }
  }
  const actionsAvailable = Boolean(onStartResearch || onStartRecommendation || onSelectSpecialist)
  return (
    <section
      data-testid="new-conversation-start"
      className="flex min-h-0 min-w-0 flex-col text-left"
    >
      <p className="mb-2 text-[12px] font-semibold leading-5 text-text-000">
        {t('Choose Specialist')}
      </p>
      <label className="mb-2 flex h-9 items-center gap-2 rounded-lg border border-border-200/70 bg-bg-000 px-2.5 focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/15">
        <Search className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
        <span className="sr-only">{t('Describe your research task')}</span>
        <input
          type="search"
          value={routingQuery}
          onChange={(event) => updateRoutingQuery(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key !== 'Enter' ||
              event.nativeEvent.isComposing ||
              busySpecialistId !== undefined ||
              visibleRecommendations.length === 0
            )
              return
            event.preventDefault()
            void activateRecommendation(visibleRecommendations[0], routingQuery)
          }}
          placeholder={t('Describe your research task to find a Specialist')}
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-text-000 outline-none placeholder:text-text-300"
        />
      </label>
      {relatedSpecialists.length > 0 ? (
        <p
          data-testid="research-start-related-specialists"
          className="mb-2 min-w-0 text-xs leading-4 text-text-300"
        >
          {t('Related review scope')} ·{' '}
          {relatedSpecialists
            .map((item) => (useEnglishPrompt ? item.titleEn : item.title))
            .join(' · ')}
        </p>
      ) : null}
      <div
        data-testid="research-scenario-rail"
        className="overflow-hidden rounded-xl border border-border-200/70 bg-bg-000"
      >
        {visibleRecommendations.length === 0 ? (
          <div
            role="status"
            data-testid="research-start-no-match"
            className="flex items-center justify-between gap-3 px-3 py-4"
          >
            <p className="min-w-0 text-[12px] leading-5 text-text-300">
              {t('No Specialist matches “{{query}}”.', { query: routingQuery.trim() })}
            </p>
            <Button type="button" size="sm" variant="ghost" onClick={() => updateRoutingQuery('')}>
              {t('Clear')}
            </Button>
          </div>
        ) : null}
        {visibleRecommendations.map((recommendation) => {
          const expert = installedExperts.get(recommendation.specialistId)
          const installed = expert !== undefined
          const preinstalledPendingCatalog =
            !specialistsLoaded && preinstalledIds.has(recommendation.specialistId)
          const busy = busySpecialistId === recommendation.specialistId
          const expertLabel = useEnglishPrompt ? recommendation.titleEn : recommendation.title
          const status = installed
            ? expert.enabled
              ? readyById.get(expert.id)
                ? 'ready'
                : 'setup'
              : 'enable'
            : preinstalledPendingCatalog
              ? 'ready'
              : 'install'
          return (
            <button
              key={recommendation.id}
              type="button"
              disabled={!actionsAvailable || busySpecialistId !== undefined}
              data-testid={`research-recommendation-${recommendation.id}`}
              onClick={() => {
                void activateRecommendation(recommendation, routingQuery)
              }}
              className="group flex w-full items-center gap-3 border-b border-border-200/60 px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-bg-200/50 focus-visible:keyboard-focus disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="shrink-0">
                <SpecialistAvatar
                  id={recommendation.specialistId}
                  iconKey={expert?.iconKey}
                  colorKey={expert?.colorKey}
                  size="sm"
                />
              </span>
              <span
                className="w-[9.5rem] shrink-0 truncate text-xs font-semibold leading-4 text-text-100 sm:w-40 xl:w-44"
                title={expertLabel}
              >
                {expertLabel}
              </span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium leading-5 text-text-100 transition-colors group-hover:text-text-000">
                {renderPromptWithTopicHighlight(
                  useEnglishPrompt ? recommendation.promptEn : recommendation.prompt
                )}
              </span>
              {busy ? (
                <LoaderCircle
                  className="size-3.5 shrink-0 animate-spin text-primary"
                  aria-hidden="true"
                />
              ) : status === 'ready' ? (
                <CornerDownRight
                  className="size-3.5 shrink-0 text-text-300 transition-colors group-hover:text-text-100"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : status === 'enable' ? (
                <span className="shrink-0 text-xs font-medium text-primary">{t('Enable')}</span>
              ) : status === 'setup' ? (
                <span className="shrink-0 text-xs font-medium text-status-warning-foreground">
                  {t('Needs setup')}
                </span>
              ) : (
                <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                  <Download className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                  {t('Install')}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {installError ? (
        <p role="alert" className="mt-2 text-xs leading-4 text-status-danger-foreground">
          {installError}
        </p>
      ) : null}
      {rankedRecommendations.length > 0 ? (
        <div className="mt-3 flex items-center justify-center gap-1">
          <button
            type="button"
            aria-label={t('Previous page')}
            data-testid="research-start-previous"
            disabled={safePage === 0}
            onClick={() => setPage(Math.max(0, safePage - 1))}
            className="grid size-6 place-items-center rounded-md text-text-300 transition-colors hover:bg-bg-200 hover:text-text-000 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
          </button>
          <span
            data-testid="research-start-page"
            className="min-w-[42px] text-center text-xs tabular-nums text-text-300"
          >
            {safePage + 1} / {pageCount}
          </span>
          <button
            type="button"
            aria-label={t('Next page')}
            data-testid="research-start-next"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
            className="grid size-6 place-items-center rounded-md text-text-300 transition-colors hover:bg-bg-200 hover:text-text-000 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </section>
  )
}

export {
  EmptyConversationBanner,
  NewConversationIntro,
  NewConversationStart,
  SessionPackageEntryRow
}
