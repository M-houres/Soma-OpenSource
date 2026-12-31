import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookMarked,
  CircleAlert,
  LoaderCircle,
  PackageOpen,
  RotateCw,
  Search,
  SearchX,
  SquareTerminal
} from 'lucide-react'

import { Button } from '@/components/ui/button'

import type { SkillView } from '../../../../../shared/settings'
import type { Wsl2BashPreviewStatus } from '../../../../../shared/wsl-setup'
import {
  buildSomaSkillCatalog,
  canonicalSomaSkillId,
  countBrowsableOfficialSkills,
  findSomaMarketplaceSkill,
  matchesSomaMarketplaceSkill,
  matchesSomaSkill,
  presentMarketplaceSkillPath,
  presentSkillDescription,
  presentSkillName,
  presentSkillPath
} from '@/pages/soma/resource-catalog'
import { mergeSomaMarketplaceSkills } from '@/pages/soma/soma-marketplace-catalog'
import { useSomaNavigationStore } from '@/pages/soma/soma-navigation-store'
import { useSomaPublicConfig } from '@/pages/soma/soma-public-config-context'
import { resolveSomaSkillGroups } from '@/pages/soma/soma-resource-catalog-overrides'
import { useNavigationStore } from '@/stores/navigation-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSomaMarketplaceStore } from '@/stores/soma-marketplace-store'

import { fuzzyScore, type FuzzyMatch } from './fuzzy-match'
import { HighlightedText } from './HighlightedText'

// A skill plus the name-match positions to highlight (empty when it matched on description only).
type SkillMatch = { skill: SkillView; positions: number[] }

// Match tiers: any name hit ranks strictly above any description-only hit, decided before score.
// A tier (not an additive weight) is required because a long, gappy fuzzy name score can go negative.
const TIER_NAME = 1
const TIER_DESCRIPTION = 0
const SKILL_PICKER_PAGE_SIZE = 20

// Popup that suggests skills for the composer's `/` mention trigger. The composer keeps focus in its
// editor, so this listens for navigation keys on document while mounted rather than owning focus.
type SkillMentionPopupProps = {
  query: string
  // When present, the popup owns a search field instead of reading a `/query` token from the editor.
  searchValue?: string
  onSearchValueChange?: (value: string) => void
  composingRef?: React.RefObject<boolean>
  allowedSkillIds?: readonly string[]
  selectedSkillIds?: readonly string[]
  listboxId?: string
  onActiveOptionIdChange?: (optionId: string | undefined) => void
  onSelect: (skill: SkillView) => void
  onSelectWslSetup?: () => void
  includeProductCommands?: boolean
  onClose: () => void
}

export const SkillMentionPopup = ({
  query,
  searchValue,
  onSearchValueChange,
  composingRef,
  allowedSkillIds,
  selectedSkillIds,
  listboxId,
  onActiveOptionIdChange,
  onSelect,
  onSelectWslSetup,
  includeProductCommands = true,
  onClose
}: SkillMentionPopupProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const { config: publicConfig } = useSomaPublicConfig()
  const skillGroups = useMemo(
    () => resolveSomaSkillGroups(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const skills = useSettingsStore((state) => state.skills)
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const [loadError, setLoadError] = useState(false)
  const [retryAttempt, setRetryAttempt] = useState(0)
  const [visibleLimit, setVisibleLimit] = useState(SKILL_PICKER_PAGE_SIZE)
  const [wslStatus, setWslStatus] = useState<Wsl2BashPreviewStatus>()
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const marketplaceEntries = useSomaMarketplaceStore((state) => state.entries)
  const loadMarketplace = useSomaMarketplaceStore((state) => state.loadMarketplace)
  const goHome = useNavigationStore((state) => state.goHome)
  const setSomaPage = useSomaNavigationStore((state) => state.setPage)
  const generatedListboxId = useId()
  const resolvedListboxId = listboxId ?? generatedListboxId
  const panelRef = useRef<HTMLDivElement>(null)
  const isWindows = window.api?.platform === 'win32'

  // Catalog ownership stays in the store; only this popup's retry feedback is local.
  useEffect(() => {
    if (skillsLoaded || skills.length > 0) return
    let cancelled = false
    void loadSkills().catch(() => {
      if (!cancelled) setLoadError(true)
    })
    return () => {
      cancelled = true
    }
  }, [skillsLoaded, skills.length, loadSkills, retryAttempt])

  useEffect(() => {
    void loadMarketplace().catch(() => undefined)
  }, [loadMarketplace])

  useEffect(() => {
    if (!isWindows) return
    const getStatus = window.api?.settings?.getWsl2BashPreviewStatus
    if (!getStatus) return
    let active = true
    void getStatus()
      .then((status) => {
        if (active) setWslStatus(status)
      })
      .catch(() => {
        if (active) setWslStatus({ available: false, reason: 'not-initialized' })
      })
    return () => {
      active = false
    }
  }, [isWindows])

  const visibleSkills = useMemo(() => {
    const allowed = allowedSkillIds ? new Set(allowedSkillIds.map(canonicalSomaSkillId)) : undefined
    const selected = selectedSkillIds
      ? new Set(selectedSkillIds.map(canonicalSomaSkillId))
      : undefined
    return skills.filter(
      (skill) =>
        skill.available !== false &&
        !selected?.has(canonicalSomaSkillId(skill.id)) &&
        (allowed ? allowed.has(canonicalSomaSkillId(skill.id)) : skill.enabled)
    )
  }, [skills, allowedSkillIds, selectedSkillIds])

  // Rank the query best-first: fuzzy subsequence against the name (so "cg" finds "clinical-genomics"),
  // falling back to a plain substring in the description. Names always outrank description-only hits;
  // descriptions stay a contiguous "contains" test since scattered matches across prose are noise.
  // Empty query shows every skill in its original order.
  const activeQuery = searchValue ?? query
  const marketplaceSkills = useMemo(
    () => mergeSomaMarketplaceSkills(marketplaceEntries),
    [marketplaceEntries]
  )
  const marketplaceSkillFor = useCallback(
    (skill: SkillView): ReturnType<typeof findSomaMarketplaceSkill> =>
      findSomaMarketplaceSkill(skill, marketplaceSkills),
    [marketplaceSkills]
  )
  const presentName = useCallback(
    (skill: SkillView): string => marketplaceSkillFor(skill)?.name ?? presentSkillName(skill),
    [marketplaceSkillFor]
  )
  const presentDescription = useCallback(
    (skill: SkillView): string =>
      marketplaceSkillFor(skill)?.description ?? presentSkillDescription(skill),
    [marketplaceSkillFor]
  )
  const presentPath = useCallback(
    (skill: SkillView): ReturnType<typeof presentSkillPath> => {
      const marketplaceSkill = marketplaceSkillFor(skill)
      return marketplaceSkill
        ? presentMarketplaceSkillPath(marketplaceSkill)
        : presentSkillPath(skill)
    },
    [marketplaceSkillFor]
  )
  // A Chinese display name is not the only way users know a Skill. Keep English names, stable ids
  // and the installed legacy name in ranking, while highlighting only the display name.
  const presentAliasMatch = useCallback(
    (skill: SkillView, needle: string): FuzzyMatch | undefined => {
      const marketplaceSkill = marketplaceSkillFor(skill)
      return [
        marketplaceSkill?.englishName,
        marketplaceSkill?.id,
        skill.name,
        skill.displayName,
        skill.id
      ]
        .filter((value): value is string => Boolean(value))
        .map((value) => fuzzyScore(needle, value))
        .filter((match): match is NonNullable<typeof match> => match !== null)
        .sort((left, right) => right.score - left.score)[0]
    },
    [marketplaceSkillFor]
  )
  // Show the same catalog total as the Skills page. Installed Skills alone undercount the market
  // (115 vs 487), because the installable official Skills live in the bundled catalog and the
  // picker deliberately lists only installed entries.
  const skillCatalogTotal = useMemo(
    () => countBrowsableOfficialSkills(skills, marketplaceSkills, skillGroups),
    [marketplaceSkills, skillGroups, skills]
  )
  const marketplaceMatchCount = useMemo(() => {
    return buildSomaSkillCatalog(skills, {
      query: activeQuery,
      marketplaceSkills
    }).filter((item) => item.kind !== 'installed').length
  }, [activeQuery, marketplaceSkills, skills])
  const matches = useMemo<SkillMatch[]>(() => {
    const needle = activeQuery.trim()
    const catalogMatches = visibleSkills.filter((skill) => {
      const marketplaceSkill = marketplaceSkillFor(skill)
      return (
        matchesSomaSkill(activeQuery, skill) ||
        (marketplaceSkill !== undefined &&
          matchesSomaMarketplaceSkill(activeQuery, marketplaceSkill))
      )
    })
    const fuzzyMatches = visibleSkills.filter(
      (skill) =>
        !catalogMatches.includes(skill) &&
        (fuzzyScore(needle, presentName(skill)) !== null ||
          presentAliasMatch(skill, needle) !== undefined)
    )
    const allMatches = catalogMatches.concat(fuzzyMatches)
    if (needle.length === 0) return allMatches.map((skill) => ({ skill, positions: [] }))
    return (
      allMatches
        .map((skill) => {
          const nameMatch = fuzzyScore(needle, presentName(skill))
          if (nameMatch) {
            return {
              skill,
              tier: TIER_NAME,
              score: nameMatch.score,
              positions: nameMatch.positions
            }
          }
          const aliasMatch = presentAliasMatch(skill, needle)
          if (aliasMatch) {
            return { skill, tier: TIER_NAME, score: aliasMatch.score, positions: [] }
          }
          return { skill, tier: TIER_DESCRIPTION, score: 0, positions: [] }
        })
        // Tier first (name always beats description-only), then fuzzy score within a tier.
        .sort((a, b) => b.tier - a.tier || b.score - a.score)
        .map(({ skill, positions }) => ({ skill, positions }))
    )
  }, [visibleSkills, activeQuery, marketplaceSkillFor, presentName, presentAliasMatch])

  const displayedMatches = matches.slice(0, visibleLimit)
  const hasMoreMatches = matches.length > displayedMatches.length

  const productCommandNeedle = activeQuery.trim().toLowerCase()
  const productCommandMatches =
    includeProductCommands &&
    isWindows &&
    onSelectWslSetup !== undefined &&
    (productCommandNeedle.length === 0 ||
      '/setup-wsl'.includes(productCommandNeedle) ||
      'set up or repair wsl2 bash'.includes(productCommandNeedle))
  const wslSetupOptionIndex = displayedMatches.length
  const optionCount = displayedMatches.length + (productCommandMatches ? 1 : 0)

  const [activeIndex, setActiveIndex] = useState(0)

  // Reset the highlight to the top when the query changes. This is the setState-during-render pattern
  // React recommends over a synchronizing effect for deriving state from a changing prop.
  const [lastQuery, setLastQuery] = useState(activeQuery)
  if (lastQuery !== activeQuery) {
    setLastQuery(activeQuery)
    setActiveIndex(0)
    setVisibleLimit(SKILL_PICKER_PAGE_SIZE)
  }

  // Keep the highlight within the current match set even after filtering shrinks it.
  const safeIndex = optionCount === 0 ? 0 : Math.min(activeIndex, optionCount - 1)
  const activeOptionId = optionCount > 0 ? `${resolvedListboxId}-option-${safeIndex}` : undefined

  // Focus remains in the editor, so keep its active-descendant target synchronized and visible.
  useEffect(() => {
    onActiveOptionIdChange?.(activeOptionId)
    return () => onActiveOptionIdChange?.(undefined)
  }, [activeOptionId, onActiveOptionIdChange])

  useEffect(() => {
    if (activeOptionId)
      document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeOptionId])

  // Handle navigation keys at the document level while mounted, since focus stays in the editor.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || composingRef?.current) return
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        if (optionCount > 0) {
          if (hasMoreMatches && safeIndex === displayedMatches.length - 1) {
            setVisibleLimit((limit) => limit + SKILL_PICKER_PAGE_SIZE)
            setActiveIndex(displayedMatches.length)
          } else {
            setActiveIndex((safeIndex + 1) % optionCount)
          }
        }
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        if (optionCount > 0) setActiveIndex((safeIndex - 1 + optionCount) % optionCount)
      } else if (
        event.key === 'Enter' ||
        (event.key === 'Tab' &&
          !event.shiftKey &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey)
      ) {
        if (
          productCommandMatches &&
          safeIndex === wslSetupOptionIndex &&
          wslStatus?.available !== false
        ) {
          event.preventDefault()
          onSelectWslSetup?.()
        } else {
          const active = displayedMatches[safeIndex]
          if (active) {
            event.preventDefault()
            onSelect(active.skill)
          }
        }
      } else if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [
    displayedMatches,
    hasMoreMatches,
    optionCount,
    productCommandMatches,
    safeIndex,
    wslSetupOptionIndex,
    onSelect,
    onSelectWslSetup,
    onClose,
    composingRef,
    wslStatus
  ])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (panelRef.current?.contains(target)) return
      onClose()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [onClose])

  const loading = skills.length === 0 && !skillsLoaded && !loadError
  const failed = skills.length === 0 && !skillsLoaded && loadError
  const StatusIcon = loading
    ? LoaderCircle
    : failed
      ? CircleAlert
      : visibleSkills.length === 0
        ? PackageOpen
        : SearchX

  return (
    <div
      ref={panelRef}
      className="absolute bottom-full left-0 mb-1 z-50 flex max-h-[min(45vh,18rem)] w-max min-w-[min(320px,100%)] max-w-[min(440px,100%)] flex-col overflow-hidden rounded-xl border-0.5 border-border-200 bg-bg-000 p-1.5 shadow-[0_4px_16px_hsl(var(--always-black)/10%)]"
    >
      {searchValue !== undefined && onSearchValueChange ? (
        <div className="mb-1 flex shrink-0 items-center gap-2 border-b border-border-200 px-1.5 pb-1.5">
          <Search className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
          <input
            autoFocus
            type="search"
            value={searchValue}
            onChange={(event) => onSearchValueChange(event.target.value)}
            aria-label={t('Search skills to add')}
            placeholder={t('Search skills…')}
            autoComplete="off"
            className="h-7 min-w-0 flex-1 bg-transparent text-sm text-text-000 outline-none placeholder:text-text-300 [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
      ) : null}
      <ul
        id={resolvedListboxId}
        role="listbox"
        aria-label={t('Skill suggestions')}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {optionCount === 0 && (
          <li role="presentation" className="flex min-h-18 items-center gap-3 px-3 py-3.5">
            <span
              aria-hidden="true"
              className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${failed ? 'bg-status-warning-surface text-status-warning-foreground dark:bg-status-warning-dark-surface dark:text-status-warning-dark-foreground' : 'bg-bg-200 text-text-100'}`}
            >
              <StatusIcon
                className={`size-4${loading ? ' animate-spin motion-reduce:animate-none' : ''}`}
              />
            </span>
            <div
              role={failed ? 'alert' : 'status'}
              className="min-w-0 flex-1 text-sm font-medium leading-5 text-text-000"
            >
              {loading
                ? t('Loading skills…')
                : failed
                  ? t('Could not load skills')
                  : visibleSkills.length === 0
                    ? t('No skills available')
                    : t('No matching skills')}
            </div>
            {failed && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setLoadError(false)
                  setRetryAttempt((attempt) => attempt + 1)
                }}
              >
                <RotateCw aria-hidden="true" />
                {t('Retry')}
              </Button>
            )}
          </li>
        )}
        {displayedMatches.map(({ skill, positions }, index) => {
          const isActive = index === safeIndex
          const path = presentPath(skill)
          return (
            <li
              key={skill.id}
              id={`${resolvedListboxId}-option-${index}`}
              role="option"
              aria-selected={isActive}
              onMouseEnter={() => setActiveIndex(index)}
              // Keep the editor focused/caret intact so the mention stays open long enough for the click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelect(skill)}
              className={`w-full flex items-start gap-2 px-2 py-1.5 rounded-lg text-sm text-text-100 hover:bg-bg-200 hover:text-text-000 transition-colors cursor-pointer${
                isActive ? ' bg-bg-200 !text-text-000' : ''
              }`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium text-sm">
                    <HighlightedText text={presentName(skill)} positions={positions} />
                  </span>
                  <span className="max-w-[48%] shrink-0 truncate text-right text-xs text-text-300">
                    {path.subjectLabel} · {path.directionLabel}
                  </span>
                </div>
                <div className="text-xs text-text-300 line-clamp-2 mt-0.5">
                  {presentDescription(skill)}
                </div>
              </div>
            </li>
          )
        })}
        {productCommandMatches ? (
          <li
            id={`${resolvedListboxId}-option-${wslSetupOptionIndex}`}
            role="option"
            aria-selected={safeIndex === wslSetupOptionIndex}
            aria-disabled={wslStatus?.available === false}
            data-testid="product-command-setup-wsl"
            onMouseEnter={() => setActiveIndex(wslSetupOptionIndex)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (wslStatus?.available !== false) onSelectWslSetup?.()
            }}
            className={`w-full flex items-start gap-2 px-2 py-1.5 rounded-lg text-sm text-text-100 hover:bg-bg-200 hover:text-text-000 transition-colors ${wslStatus?.available === false ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}${safeIndex === wslSetupOptionIndex ? ' bg-bg-200 !text-text-000' : ''}`}
          >
            <SquareTerminal className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <div className="truncate font-medium text-sm">/setup-wsl</div>
              <div className="text-xs text-text-300 line-clamp-2 mt-0.5">
                {wslStatus && !wslStatus.available
                  ? t('WSL2 setup is unavailable on this system ({{reason}}).', {
                      reason: wslStatus.reason
                    })
                  : t('Set up or repair WSL2 Bash in a guided conversation')}
              </div>
            </div>
          </li>
        ) : null}
      </ul>
      {hasMoreMatches ? (
        <button
          type="button"
          data-testid="load-more-skills"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisibleLimit((limit) => limit + SKILL_PICKER_PAGE_SIZE)}
          className="mt-1 shrink-0 rounded-lg border border-border-200 bg-bg-000 px-2 py-1.5 text-xs font-medium text-text-200 hover:bg-bg-200 hover:text-text-000"
        >
          {t('Load more (showing {{visible}} / {{total}})', {
            visible: displayedMatches.length,
            total: matches.length
          })}
        </button>
      ) : null}
      <button
        type="button"
        data-testid="skill-picker-open-marketplace"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          setSomaPage('skills')
          goHome('user')
          onClose()
        }}
        className="mt-1 flex shrink-0 items-center gap-2 rounded-lg border border-border-200 bg-bg-000 px-2 py-1.5 text-left text-xs font-medium text-text-200 hover:bg-bg-200 hover:text-text-000"
      >
        <BookMarked className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1">
          {activeQuery.trim() && marketplaceMatchCount > 0 ? `${marketplaceMatchCount} · ` : ''}
          {t('Browse all skills')}
        </span>
        <span className="tabular-nums text-text-300">{skillCatalogTotal}</span>
      </button>
    </div>
  )
}
