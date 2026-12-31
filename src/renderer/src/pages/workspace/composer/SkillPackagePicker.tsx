import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookMarked,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  LoaderCircle,
  PackageOpen,
  RotateCw,
  Search,
  SearchX,
  X
} from 'lucide-react'

import { Button } from '@/components/ui/button'

import type { SkillView } from '../../../../../shared/settings'
import {
  canonicalSomaSkillId,
  countBrowsableOfficialSkills,
  findSomaMarketplaceSkill,
  matchesSomaSkill,
  presentSomaSkillIdDescription,
  presentSomaSkillIdName,
  presentSkillDescription,
  presentSkillName
} from '@/pages/soma/resource-catalog'
import {
  presentSomaSkillGroupDomainId,
  SOMA_PREINSTALLED_SKILL_ID_SET,
  type SomaSkillGroupDefinition
} from '@/pages/soma/soma-skill-group-catalog'
import { SomaSkillPackageIcon } from '@/pages/soma/soma-skill-package-icons'
import {
  mergeSomaMarketplaceSkills,
  type SomaMarketplaceSkill
} from '@/pages/soma/soma-marketplace-catalog'
import { extendSomaSkillGroupsWithMembers } from '@/pages/soma/soma-skill-group-membership'
import { useSomaNavigationStore } from '@/pages/soma/soma-navigation-store'
import { useSomaPublicConfig } from '@/pages/soma/soma-public-config-context'
import { openSomaSkillDetail } from '@/pages/soma/soma-resource-search-intent'
import {
  resolveSomaRetiredSkillIds,
  resolveSomaSkillGroups
} from '@/pages/soma/soma-resource-catalog-overrides'
import { installSomaSkill, presentSomaSkillInstallFailure } from '@/stores/soma-skill-install-store'
import { useNavigationStore } from '@/stores/navigation-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSomaMarketplaceStore } from '@/stores/soma-marketplace-store'
import {
  COMPOSER_PICKER_PANEL_MAX_HEIGHT_PX,
  composerPickerCloseButtonClass,
  composerPickerFooterClass,
  composerPickerHeaderClass,
  composerPickerListClass,
  composerPickerPanelShellClass,
  composerPickerPanelSizeClass,
  composerPickerSearchInputClass
} from './composer-popover-layout'
import { useComposerPopoverMaxHeight } from './use-composer-popover-max-height'

type GroupRow = {
  kind: 'group'
  group: SomaSkillGroupDefinition
  installed: number
  total: number
}

type SkillRow = {
  kind: 'skill'
  id: string
  skill?: SkillView
  name: string
  description: string
  installed: boolean
  enabled: boolean
  unavailable?: boolean
  selected: boolean
  groupKey: string
  groupLabel: string
}

type PickerRow = GroupRow | SkillRow

type SkillPackagePickerProps = {
  searchValue: string
  onSearchValueChange: (value: string) => void
  composingRef?: React.RefObject<boolean>
  allowedSkillIds?: readonly string[]
  selectedSkillIds?: readonly string[]
  listboxId?: string
  onActiveOptionIdChange?: (optionId: string | undefined) => void
  onSelect: (skill: SkillView) => void
  onClose: () => void
}

const normalizeSearchText = (value: string): string =>
  value
    .toLocaleLowerCase()
    .replace(/[\s_-]+/gu, ' ')
    .trim()

const matchesQuery = (query: string, ...values: readonly string[]): boolean => {
  const normalizedQuery = normalizeSearchText(query)
  return (
    normalizedQuery.length === 0 ||
    values.some((value) => normalizeSearchText(value).includes(normalizedQuery))
  )
}

type PickerCatalogIndex = Readonly<{
  marketplaceById: ReadonlyMap<string, SomaMarketplaceSkill>
  groupBySkillId: ReadonlyMap<string, SomaSkillGroupDefinition>
  searchTextCache: Map<string, string>
}>

// Normalize each candidate once per catalog snapshot instead of rebuilding the presentation,
// marketplace overview and scope on every keystroke.
const candidateSearchText = (id: string, index: PickerCatalogIndex): string => {
  const cached = index.searchTextCache.get(id)
  if (cached !== undefined) return cached
  const cloud = index.marketplaceById.get(id)
  const group = index.groupBySkillId.get(id)
  const value = normalizeSearchText(
    [
      id,
      presentSomaSkillIdName(id),
      presentSomaSkillIdDescription(id),
      cloud?.englishName ?? '',
      cloud?.overview ?? '',
      cloud?.scope ?? '',
      group?.name ?? '',
      group?.category ?? '',
      ...(cloud?.tags ?? [])
    ].join(' ')
  )
  index.searchTextCache.set(id, value)
  return value
}

const matchesCandidateText = (query: string, id: string, index: PickerCatalogIndex): boolean => {
  const normalizedQuery = normalizeSearchText(query)
  if (normalizedQuery.length === 0) return true
  return normalizedQuery
    .split(/\s+/u)
    .filter(Boolean)
    .every((term) => candidateSearchText(id, index).includes(term))
}

// A live catalog mixes Chinese presentation names with stable English ids. Rank matches against
// both, so typing an English tool name still puts that tool first instead of relying on the
// Chinese display name or an alphabetical tie-break.
const rankCandidate = (
  query: string,
  id: string,
  index: PickerCatalogIndex,
  skill?: SkillView
): number => {
  const normalizedQuery = normalizeSearchText(query)
  if (normalizedQuery.length === 0) return 0
  const cloud = index.marketplaceById.get(id)
  const aliases = [
    id,
    skill?.name ?? '',
    skill?.displayName ?? '',
    presentSomaSkillIdName(id),
    cloud?.englishName ?? ''
  ]
    .map(normalizeSearchText)
    .filter((value, index, all) => value.length > 0 && all.indexOf(value) === index)
  const nameText = aliases.join(' ')
  const terms = normalizedQuery.split(/\s+/u).filter(Boolean)
  if (!terms.every((term) => nameText.includes(term))) return 3000
  if (aliases.includes(normalizedQuery)) return 0
  const containing = aliases.filter((alias) => terms.every((term) => alias.includes(term)))
  // Shorter matching aliases are more specific: "Protein" should rank ProteinMPNN above a longer
  // protein-complex workflow whose id merely starts with the same word.
  return 1000 + Math.min(...containing.map((alias) => alias.length))
}

const rowClassName = (active: boolean): string =>
  `w-full flex items-start gap-2.5 rounded-lg px-2 py-2 text-left text-sm text-text-100 transition-colors hover:bg-bg-200 hover:text-text-000 ${
    active ? 'bg-bg-200 !text-text-000' : ''
  }`

// The composer's plus-menu picker. Skills browse by the same 36 research groups as the Skills
// page, and search covers every grouped Skill, including ones that are not installed yet.
// Selection still inserts a normal Skill chip; a missing Skill is installed first.
export const SkillPackagePicker = ({
  searchValue,
  onSearchValueChange,
  composingRef,
  allowedSkillIds,
  selectedSkillIds,
  listboxId,
  onActiveOptionIdChange,
  onSelect,
  onClose
}: SkillPackagePickerProps): React.JSX.Element => {
  const { t } = useTranslation()
  const { config: publicConfig } = useSomaPublicConfig()
  const skillGroups = useMemo(
    () => resolveSomaSkillGroups(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const retiredSkillIds = useMemo(
    () => resolveSomaRetiredSkillIds(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const skills = useSettingsStore((state) => state.skills)
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const marketplaceEntries = useSomaMarketplaceStore((state) => state.entries)
  const loadMarketplace = useSomaMarketplaceStore((state) => state.loadMarketplace)
  const goHome = useNavigationStore((state) => state.goHome)
  const setSomaPage = useSomaNavigationStore((state) => state.setPage)
  const generatedListboxId = useId()
  const resolvedListboxId = listboxId ?? generatedListboxId
  const panelRef = useRef<HTMLDivElement>(null)
  useComposerPopoverMaxHeight({
    panelRef,
    preferredMaxHeightPx: COMPOSER_PICKER_PANEL_MAX_HEIGHT_PX
  })
  const [openGroupId, setOpenGroupId] = useState<string>()
  const [loadError, setLoadError] = useState(false)
  const [retryAttempt, setRetryAttempt] = useState(0)
  const [installingId, setInstallingId] = useState<string>()
  const [actionError, setActionError] = useState<{ id?: string; message: string }>()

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

  const marketplaceSkills = useMemo(
    () => mergeSomaMarketplaceSkills(marketplaceEntries),
    [marketplaceEntries]
  )
  // A settled signed catalog is authoritative. An on-demand Skill it no longer lists must not keep
  // its install action here while the Skills library reports it as unavailable.
  const marketplaceCatalogSettled = marketplaceSkills.some((skill) => skill.available !== undefined)
  const marketplaceById = useMemo(() => {
    const map = new Map<string, SomaMarketplaceSkill>()
    for (const skill of marketplaceSkills) {
      map.set(canonicalSomaSkillId(skill.id), skill)
      if (skill.legacyId) map.set(canonicalSomaSkillId(skill.legacyId), skill)
    }
    return map
  }, [marketplaceSkills])
  // A Skill published after this release joins the group the signed catalog assigned to it, so the
  // composer picker and the Skills page browse the same membership.
  const groupedSkillGroups = useMemo(
    () =>
      extendSomaSkillGroupsWithMembers(
        skillGroups,
        [
          ...marketplaceSkills.map((skill) => ({ id: skill.id, groupId: skill.groupId })),
          ...skills.map((skill) => ({ id: skill.id, personal: skill.source === 'personal' }))
        ],
        retiredSkillIds
      ),
    [marketplaceSkills, retiredSkillIds, skillGroups, skills]
  )
  const groupBySkillId = useMemo(() => {
    const map = new Map<string, SomaSkillGroupDefinition>()
    for (const group of groupedSkillGroups) {
      for (const id of group.skillIds) map.set(canonicalSomaSkillId(id), group)
    }
    return map
  }, [groupedSkillGroups])
  const catalogIndex = useMemo<PickerCatalogIndex>(
    () => ({ marketplaceById, groupBySkillId, searchTextCache: new Map() }),
    [groupBySkillId, marketplaceById]
  )
  const matchesCandidate = useCallback(
    (queryText: string, id: string): boolean => matchesCandidateText(queryText, id, catalogIndex),
    [catalogIndex]
  )
  const candidateRank = useCallback(
    (queryText: string, id: string, skill?: SkillView): number =>
      rankCandidate(queryText, id, catalogIndex, skill),
    [catalogIndex]
  )
  const catalogTotal = useMemo(
    () => countBrowsableOfficialSkills(skills, marketplaceSkills, groupedSkillGroups),
    [groupedSkillGroups, marketplaceSkills, skills]
  )
  const nameFor = useCallback(
    (skill: SkillView): string =>
      findSomaMarketplaceSkill(skill, marketplaceSkills)?.name ?? presentSkillName(skill),
    [marketplaceSkills]
  )
  const descriptionFor = useCallback(
    (skill: SkillView): string =>
      findSomaMarketplaceSkill(skill, marketplaceSkills)?.description ??
      presentSkillDescription(skill),
    [marketplaceSkills]
  )

  const installedIdSet = useMemo(
    () =>
      new Set(
        skills
          .filter((skill) => skill.available !== false)
          .map((skill) => canonicalSomaSkillId(skill.id))
      ),
    [skills]
  )
  const installedByCanonicalId = useMemo(() => {
    const map = new Map<string, SkillView>()
    for (const skill of skills) {
      map.set(canonicalSomaSkillId(skill.id), skill)
    }
    return map
  }, [skills])

  const allowedIdSet = useMemo(
    () => (allowedSkillIds ? new Set(allowedSkillIds) : undefined),
    [allowedSkillIds]
  )
  const canonicalAllowedIdSet = useMemo(
    () => (allowedSkillIds ? new Set(allowedSkillIds.map(canonicalSomaSkillId)) : undefined),
    [allowedSkillIds]
  )
  const selectedIdSet = useMemo(
    () => new Set((selectedSkillIds ?? []).map(canonicalSomaSkillId)),
    [selectedSkillIds]
  )

  const isAllowed = useCallback(
    (id: string): boolean => {
      if (!allowedIdSet || !canonicalAllowedIdSet) return true
      return allowedIdSet.has(id) || canonicalAllowedIdSet.has(canonicalSomaSkillId(id))
    },
    [allowedIdSet, canonicalAllowedIdSet]
  )

  const query = searchValue.trim()
  const activeGroup = openGroupId
    ? groupedSkillGroups.find((group) => group.id === openGroupId)
    : undefined

  const groupRows: GroupRow[] = groupedSkillGroups
    .filter((group) => group.skillIds.some((id) => isAllowed(id)))
    .map((group) => ({
      kind: 'group',
      group,
      // Progress always describes the whole group; an allowed-Skill scope only narrows rows.
      total: group.skillIds.length,
      installed: group.skillIds.filter((id) => installedIdSet.has(canonicalSomaSkillId(id))).length
    }))

  const skillRowFor = useCallback(
    (id: string, group: SomaSkillGroupDefinition | undefined): SkillRow => {
      const canonicalId = canonicalSomaSkillId(id)
      const skill = installedByCanonicalId.get(canonicalId)
      const marketplace = marketplaceById.get(canonicalId)
      const unavailable =
        skill?.available === false ||
        (skill === undefined && marketplace?.available === false) ||
        (skill === undefined && marketplace === undefined && marketplaceCatalogSettled)
      const name = skill
        ? nameFor(skill)
        : (marketplace?.name ?? presentSomaSkillIdName(canonicalId))
      const description = skill
        ? descriptionFor(skill)
        : (marketplace?.description ?? presentSomaSkillIdDescription(canonicalId))
      return {
        kind: 'skill',
        id: canonicalId,
        skill,
        name,
        description,
        installed:
          !unavailable && (skill !== undefined || SOMA_PREINSTALLED_SKILL_ID_SET.has(canonicalId)),
        enabled: skill?.enabled === true && skill.available !== false,
        unavailable,
        selected: !unavailable && selectedIdSet.has(canonicalId),
        groupKey: group?.id ?? 'personal',
        groupLabel: group?.name ?? t('My skills')
      }
    },
    [
      descriptionFor,
      installedByCanonicalId,
      marketplaceById,
      marketplaceCatalogSettled,
      nameFor,
      selectedIdSet,
      t
    ]
  )

  const activeGroupSkillRows: SkillRow[] = activeGroup
    ? activeGroup.skillIds
        .filter((id) => isAllowed(id))
        .filter((id) => matchesCandidate(query, canonicalSomaSkillId(id)))
        .map((id) => skillRowFor(id, activeGroup))
    : []

  // Search covers the grouped catalog plus personally installed Skills. Installed matches live in
  // the same list as download-ready matches so one keystroke still ends in one insert.
  const searchSkillRows: SkillRow[] = []
  if (query.length > 0) {
    const seen = new Set<string>()
    for (const id of groupBySkillId.keys()) {
      if (seen.has(id)) continue
      if (!isAllowed(id) || selectedIdSet.has(id)) continue
      if (!matchesCandidate(query, id)) continue
      seen.add(id)
      searchSkillRows.push(skillRowFor(id, groupBySkillId.get(id)))
    }
    for (const skill of skills) {
      if (skill.available === false) continue
      const canonicalId = canonicalSomaSkillId(skill.id)
      if (seen.has(canonicalId) || selectedIdSet.has(canonicalId)) continue
      if (groupBySkillId.has(canonicalId)) continue
      if (!isAllowed(skill.id)) continue
      const inQuery =
        matchesSomaSkill(query, skill) ||
        matchesQuery(query, canonicalId, skill.name, skill.displayName, skill.description)
      if (!inQuery) continue
      searchSkillRows.push(skillRowFor(canonicalId, undefined))
    }
    searchSkillRows.sort(
      (left, right) =>
        candidateRank(query, left.id, left.skill) - candidateRank(query, right.id, right.skill) ||
        left.groupLabel.localeCompare(right.groupLabel) ||
        left.name.localeCompare(right.name)
    )
  }

  const rows: PickerRow[] = activeGroup
    ? activeGroupSkillRows
    : query.length > 0
      ? searchSkillRows
      : groupRows
  const optionCount = rows.length

  const [activeIndex, setActiveIndex] = useState(0)
  const [lastQuery, setLastQuery] = useState(searchValue)
  if (lastQuery !== searchValue) {
    setLastQuery(searchValue)
    setActiveIndex(0)
  }
  const [lastGroupId, setLastGroupId] = useState(openGroupId)
  if (lastGroupId !== openGroupId) {
    setLastGroupId(openGroupId)
    setActiveIndex(0)
  }

  const safeIndex = optionCount === 0 ? 0 : Math.min(activeIndex, optionCount - 1)
  const activeOptionId = optionCount > 0 ? `${resolvedListboxId}-option-${safeIndex}` : undefined

  useEffect(() => {
    onActiveOptionIdChange?.(activeOptionId)
    return () => onActiveOptionIdChange?.(undefined)
  }, [activeOptionId, onActiveOptionIdChange])

  useEffect(() => {
    if (activeOptionId)
      document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeOptionId])

  const openSkillsPage = useCallback((): void => {
    setSomaPage('skills')
    goHome('user')
    onClose()
  }, [goHome, onClose, setSomaPage])

  const openGroup = useCallback((group: SomaSkillGroupDefinition): void => {
    setOpenGroupId(group.id)
    setActiveIndex(0)
  }, [])

  const backToGroups = useCallback((): void => {
    setOpenGroupId(undefined)
    setActiveIndex(0)
  }, [])

  const installAndUse = useCallback(
    async (row: SkillRow): Promise<void> => {
      const fail = (message?: string): void =>
        setActionError({
          id: row.id,
          message: message ?? t('Could not install this Skill. Try again.')
        })

      const canonicalId = canonicalSomaSkillId(row.id)
      setInstallingId(row.id)
      setActionError(undefined)
      try {
        const result = await installSomaSkill(canonicalId, {
          preferredSource: SOMA_PREINSTALLED_SKILL_ID_SET.has(canonicalId) ? 'bundled' : 'auto',
          ensureEnabled: true,
          displayName: row.name,
          description: row.description
        })
        if (!result.ok) {
          fail(presentSomaSkillInstallFailure(result.failure, t))
          return
        }
        if (!result.skill || result.skill.available === false) {
          fail(t('Skill was installed, but it could not be attached to this draft.'))
          return
        }
        onSelect(result.skill)
      } catch {
        fail()
      } finally {
        setInstallingId(undefined)
      }
    },
    [onSelect, t]
  )

  const activateRow = useCallback(
    (row: PickerRow | undefined): void => {
      if (!row) return
      if (row.kind === 'group') {
        openGroup(row.group)
        return
      }
      if (row.unavailable) {
        setActionError({
          id: row.id,
          message: t(
            'This Skill is no longer available or has been disabled. Refresh and try again.'
          )
        })
        return
      }
      // A Skill disabled for the Main Agent is not a valid turn input. The Skills library owns
      // enable/disable and is the canonical detail surface; inserting it would only fail at
      // admission after the runtime has already started.
      if (row.skill && row.installed && !row.enabled && !allowedIdSet) {
        onClose()
        openSomaSkillDetail(row.id)
        return
      }
      if (row.skill && row.installed && !row.selected) {
        onSelect(row.skill)
        return
      }
      if (!row.installed || !row.skill) void installAndUse(row)
    },
    [allowedIdSet, installAndUse, onClose, onSelect, openGroup, t]
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || composingRef?.current) return
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        if (optionCount > 0) setActiveIndex((safeIndex + 1) % optionCount)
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
        if (optionCount > 0) {
          event.preventDefault()
          activateRow(rows[safeIndex])
        }
      } else if (
        event.key === 'Escape' ||
        ((event.key === 'ArrowLeft' || (event.key === 'Backspace' && searchValue === '')) &&
          activeGroup !== undefined)
      ) {
        event.preventDefault()
        if (activeGroup) backToGroups()
        else onClose()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [
    activateRow,
    activeGroup,
    backToGroups,
    composingRef,
    onClose,
    optionCount,
    rows,
    safeIndex,
    searchValue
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
  const EmptyIcon = loading ? LoaderCircle : failed ? CircleAlert : SearchX

  return (
    <div
      ref={panelRef}
      className={`absolute bottom-full left-0 z-50 mb-1 ${composerPickerPanelSizeClass} ${composerPickerPanelShellClass}`}
    >
      <div className={composerPickerHeaderClass}>
        <Search className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
        <input
          autoFocus
          type="search"
          value={searchValue}
          onChange={(event) => onSearchValueChange(event.target.value)}
          aria-label={t('Search skills to add')}
          placeholder={t('Search skills…')}
          autoComplete="off"
          className={composerPickerSearchInputClass}
        />
        <button
          type="button"
          data-testid="skill-package-close"
          aria-label={t('Close')}
          title={t('Close')}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClose}
          className={composerPickerCloseButtonClass}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      {allowedSkillIds ? (
        <p className="mx-1 mb-1 shrink-0 rounded-md bg-bg-100/60 px-2 py-1.5 text-xs leading-4 text-text-300">
          {t('The current Specialist limits which skills are available.')}
        </p>
      ) : null}
      {actionError &&
      (!actionError.id || !installedIdSet.has(canonicalSomaSkillId(actionError.id))) ? (
        <p
          role="alert"
          className="mx-1 mb-1 shrink-0 rounded-md bg-status-warning-surface px-2 py-1.5 text-xs leading-4 text-status-warning-foreground dark:bg-status-warning-dark-surface dark:text-status-warning-dark-foreground"
        >
          {actionError.message}
        </p>
      ) : null}
      {activeGroup ? (
        <div className="mb-1 flex shrink-0 items-center gap-1.5 border-b border-border-200 px-1 pb-1.5">
          <button
            type="button"
            data-testid="skill-package-back"
            onMouseDown={(event) => event.preventDefault()}
            onClick={backToGroups}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-text-200 hover:bg-bg-200 hover:text-text-000"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            {t('Back')}
          </button>
          <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-text-000">
            {activeGroup.name}
          </span>
          <span className="shrink-0 tabular-nums text-xs text-text-300">
            {
              activeGroup.skillIds.filter((id) => installedIdSet.has(canonicalSomaSkillId(id)))
                .length
            }
            /{activeGroup.skillIds.length}
          </span>
        </div>
      ) : null}
      <ul
        id={resolvedListboxId}
        role="listbox"
        aria-label={t('Skill suggestions')}
        className={composerPickerListClass}
      >
        {loading ? (
          <li role="presentation" className="flex items-center gap-3 px-3 py-3.5">
            <LoaderCircle className="size-4 animate-spin text-text-100 motion-reduce:animate-none" />
            <span role="status" className="text-sm font-medium text-text-000">
              {t('Loading skills…')}
            </span>
          </li>
        ) : null}
        {failed ? (
          <li role="presentation" className="flex items-center gap-3 px-3 py-3.5">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-status-warning-surface text-status-warning-foreground dark:bg-status-warning-dark-surface dark:text-status-warning-dark-foreground"
            >
              <CircleAlert className="size-4" />
            </span>
            <span role="alert" className="min-w-0 flex-1 text-sm font-medium text-text-000">
              {t('Could not load skills')}
            </span>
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
          </li>
        ) : null}
        {!loading && rows.length === 0 ? (
          <li role="presentation" className="flex min-h-18 items-center gap-3 px-3 py-3.5">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-bg-200 text-text-100"
            >
              <EmptyIcon className="size-4" />
            </span>
            <span role="status" className="min-w-0 flex-1 text-sm font-medium text-text-000">
              {activeGroup || query.length > 0
                ? t('No matching skills')
                : t('No matching packages')}
            </span>
          </li>
        ) : null}
        {rows.map((row, index) => {
          const isActive = index === safeIndex
          const previousRow = index > 0 ? rows[index - 1] : undefined
          const showGroup =
            row.kind === 'skill' &&
            row.groupKey !== undefined &&
            (previousRow?.kind !== 'skill' || previousRow.groupKey !== row.groupKey)
          if (row.kind === 'group') {
            return (
              <li
                key={row.group.id}
                id={`${resolvedListboxId}-option-${index}`}
                role="option"
                aria-selected={isActive}
                data-testid={`skill-package-row-${row.group.id}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => openGroup(row.group)}
                className={rowClassName(isActive)}
              >
                <SomaSkillPackageIcon
                  packageId={row.group.id}
                  domainId={presentSomaSkillGroupDomainId(row.group)}
                  className="size-8 rounded-[9px]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{row.group.name}</span>
                    <span className="shrink-0 rounded-full bg-bg-200 px-1.5 py-0.5 text-xs tabular-nums text-text-200">
                      {t('{{installed}} of {{total}} installed', {
                        installed: row.installed,
                        total: row.total
                      })}
                    </span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-xs text-text-300">
                    {row.group.category}
                  </div>
                  <div className="mt-0.5 text-xs tabular-nums text-text-300">
                    {t('{{value}} Skills', { value: row.total })}
                  </div>
                </div>
                <ChevronRight className="mt-1 size-3.5 shrink-0 text-text-300" aria-hidden="true" />
              </li>
            )
          }

          const installing = installingId === row.id
          const stateLabel = installing
            ? t('Installing…')
            : row.selected
              ? t('Selected')
              : row.unavailable
                ? t('Unavailable')
                : !row.installed
                  ? t('Not installed')
                  : !row.enabled
                    ? t('Disabled')
                    : t('Installed')
          return (
            <Fragment key={row.id}>
              {showGroup ? (
                <li
                  role="presentation"
                  data-testid={`skill-package-group-${row.groupKey}`}
                  className="px-2 pb-0.5 pt-2 text-xs font-medium uppercase tracking-wide text-text-300"
                >
                  {row.groupLabel}
                </li>
              ) : null}
              <li
                id={`${resolvedListboxId}-option-${index}`}
                role="option"
                aria-selected={isActive}
                data-testid={`skill-package-skill-${row.id}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => activateRow(row)}
                className={`${rowClassName(isActive)} ${
                  row.unavailable
                    ? 'cursor-default'
                    : row.installed && row.enabled && !row.selected
                      ? 'cursor-pointer'
                      : !row.installed
                        ? 'cursor-pointer'
                        : 'cursor-default'
                }`}
              >
                {installing ? (
                  <LoaderCircle
                    className="mt-0.5 size-4 shrink-0 animate-spin text-text-300 motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <PackageOpen
                    className="mt-0.5 size-4 shrink-0 text-text-300"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 text-xs ${
                        row.selected
                          ? 'text-primary'
                          : row.installed && row.enabled
                            ? 'text-text-300'
                            : 'text-status-warning-foreground dark:text-status-warning-dark-foreground'
                      }`}
                    >
                      {row.installed && row.enabled && !row.selected ? (
                        <Check className="size-3" aria-hidden="true" />
                      ) : row.installed ? null : row.unavailable ? (
                        <CircleAlert className="size-3" aria-hidden="true" />
                      ) : (
                        <Download className="size-3" aria-hidden="true" />
                      )}
                      {stateLabel}
                    </span>
                  </div>
                  {row.description ? (
                    <div className="mt-0.5 line-clamp-2 text-xs text-text-300">
                      {row.description}
                    </div>
                  ) : null}
                </div>
              </li>
            </Fragment>
          )
        })}
      </ul>
      <button
        type="button"
        data-testid="skill-package-open-marketplace"
        onMouseDown={(event) => event.preventDefault()}
        onClick={openSkillsPage}
        className={composerPickerFooterClass}
      >
        <BookMarked className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1">{t('Browse all skills')}</span>
        <span className="tabular-nums text-text-300">{catalogTotal}</span>
      </button>
    </div>
  )
}
