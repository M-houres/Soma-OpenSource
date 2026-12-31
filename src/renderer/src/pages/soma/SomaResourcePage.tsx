import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Download,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { readWithDeadline } from '@/lib/read-with-deadline'
import {
  installSomaSkill,
  presentSomaSkillInstallFailure,
  SOMA_SKILL_BUNDLED_INSTALL_TIMEOUT_MS as SHARED_BUNDLED_INSTALL_TIMEOUT_MS,
  SOMA_SKILL_MARKETPLACE_INSTALL_TIMEOUT_MS as SHARED_MARKETPLACE_INSTALL_TIMEOUT_MS,
  SOMA_SKILL_REFRESH_TIMEOUT_MS as SHARED_REFRESH_TIMEOUT_MS
} from '@/stores/soma-skill-install-store'
import { useNavigationStore } from '@/stores/navigation-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSomaMarketplaceStore } from '@/stores/soma-marketplace-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import { useSomaPublicConfig } from './soma-public-config-context'
import type { ConnectorDetailView, SkillDetailView, SkillView } from '../../../../shared/settings'
import { formatBytes } from '../../../../shared/update'
import {
  projectSomaSkillDocumentForDisplay,
  sanitizeSomaProductText
} from '../../../../shared/soma-brand-copy'
import { findSomaResearchBrowserSource } from '../../../../shared/soma-research-browser'

import { mergeSomaMarketplaceSkills, type SomaMarketplaceSkill } from './soma-marketplace-catalog'
import { SOMA_SKILL_PACKAGE_CATALOG } from '../../../../shared/soma-skill-packages.generated'
import { cancelSomaGlobalSkillDraft, queueSomaGlobalSkillDraft } from './soma-global-skill-draft'
import {
  applySomaSkillCatalogPresentation,
  filterSomaSkillCatalog,
  findSomaMarketplaceSkill,
  presentSkillName,
  presentSomaInstalledSkillMetadata,
  presentSomaSkillApplicability,
  presentSomaSkillMetadataById,
  presentSomaSkillCatalogDescription,
  presentSomaSkillCatalogOrigin,
  presentSomaSkillCatalogName,
  presentSomaSkillCatalogPath,
  canonicalSomaSkillId,
  hasChinesePresentation,
  isSomaInternalSkillId,
  resolveSomaSkillPackageItems,
  somaSkillCatalogIdentity,
  type SomaSkillCatalogItem,
  type SomaBundledSkill
} from './resource-catalog'
import { SomaPageShell } from './SomaPageShell'
import { buildCachedSomaSkillCatalog } from './soma-skill-catalog-cache'
import {
  findSomaSkillPresentationFields,
  type SomaSkillPresentationFields
} from './soma-skill-presentation-fields'
import { SomaDatabaseAccessAction } from './SomaDatabaseAccessAction'
import { SOMA_PAGE_SUBTITLE_CLASS, SOMA_PAGE_TITLE_CLASS } from './soma-page-typography'
import { SomaResourceAuthoring, type SomaResourceAuthoringRequest } from './SomaResourceAuthoring'
import { useSomaSkillInstallConfirmation } from './SomaSkillInstallConfirmDialog'
import {
  SOMA_DETAIL_ACTION_ROW_CLASS,
  SOMA_DETAIL_BACK_BUTTON_CLASS,
  SOMA_DETAIL_COLUMN_CLASS,
  SOMA_DETAIL_META_CLASS,
  SOMA_DETAIL_SECTION_TITLE_CLASS,
  SOMA_DETAIL_SUMMARY_CLASS,
  SOMA_DETAIL_TITLE_CLASS
} from './soma-detail-layout'
import type { SomaResourceSearchIntent } from './soma-resource-search-intent'
import { SomaDatabaseSourceIdentity, SomaResourceIdentity } from './soma-resource-identity'
import {
  buildSomaResourceLibraryGroups,
  type SomaResourceLibraryGroup
} from './soma-resource-library-groups'
import { buildSomaSkillCounts, countMissingInstallableGroupSkills } from './soma-skill-counts'
import { specialistsUsingSkill } from '../settings/specialist-resource-scope'
import { SomaSkillDomainOverview } from './SomaSkillDomainOverview'
import { extendSomaSkillGroupsWithMembers } from './soma-skill-group-membership'
import {
  presentSomaSkillGroupDomainId,
  SOMA_PREINSTALLED_NAVIGATION,
  SOMA_PREINSTALLED_SKILL_ID_SET,
  type SomaSkillGroupDefinition
} from './soma-skill-group-catalog'
import {
  resolveSomaDatabaseDomains,
  resolveSomaDatabaseSourcesWithAccess,
  resolveSomaRetiredSkillIds,
  resolveSomaSkillGroups,
  resolveSomaSkillPresentationMap
} from './soma-resource-catalog-overrides'
import { SomaSkillPackageIcon } from './soma-skill-package-icons'
import {
  buildSomaConnectorResearchSource,
  buildSomaDatabaseSourceResearchSource
} from './soma-research-context'
import {
  buildSomaDatabaseSourceCatalog,
  hasSomaDatabaseDirectRoute,
  presentDatabaseAccessPathLabel,
  presentDatabaseSourceAccessHint,
  presentDatabaseSourceAccessLabel,
  presentDatabaseSourceAccessPathLabel,
  presentDatabaseSourceAccessMode,
  presentDatabaseSourceCategoryLabel,
  presentDatabaseSourceConnector,
  presentDatabaseSourceIntroduction,
  presentDatabaseSourceLicense,
  presentDatabaseSourceLimitations,
  presentDatabaseSourceMetadataLine,
  presentDatabaseSourceMetadataValue,
  presentDatabaseSourceName,
  presentDatabaseSourceRateLimit,
  presentDatabaseSourceVerificationDate,
  sortSomaDatabaseSources,
  type SomaDatabaseSourceSort
} from './soma-database-source-catalog'
import type { SomaDatabaseAccessActionStatus } from './soma-database-source-catalog'
import type { SomaDatabaseAccessPath, SomaDatabaseSource } from './soma-database-sources.generated'
import {
  buildSomaConnectorCatalog,
  isSomaConnectorCatalogItemConfiguredEnabled,
  presentSomaConnectorCatalogDescription,
  presentSomaConnectorCatalogName,
  presentSomaConnectorCatalogPath,
  type SomaConnectorCatalogItem
} from './soma-connector-catalog'
export type SomaResourceKind = 'skills' | 'connectors'

const VISIBLE_RESOURCE_GROUP_ITEMS = 6
const SOMA_OTHER_SKILLS_GROUP_ID = 'soma-other-skills'
export const SOMA_BUNDLED_SKILL_INSTALL_TIMEOUT_MS = SHARED_BUNDLED_INSTALL_TIMEOUT_MS
export const SOMA_MARKETPLACE_SKILL_INSTALL_TIMEOUT_MS = SHARED_MARKETPLACE_INSTALL_TIMEOUT_MS
export const SOMA_SKILL_CATALOG_REFRESH_TIMEOUT_MS = SHARED_REFRESH_TIMEOUT_MS

const packageVersionById = new Map([
  ...SOMA_SKILL_PACKAGE_CATALOG.basePackage.skillIds.map(
    (id) =>
      [canonicalSomaSkillId(id), SOMA_SKILL_PACKAGE_CATALOG.basePackage.release.version] as const
  ),
  ...SOMA_SKILL_PACKAGE_CATALOG.packages.flatMap((skillPackage) =>
    skillPackage.skillIds.map(
      (id) => [canonicalSomaSkillId(id), skillPackage.release.version] as const
    )
  )
])
const presentSkillVersion = (skill: { id: string; version?: string }): string | undefined =>
  skill.version ?? packageVersionById.get(canonicalSomaSkillId(skill.id))

const resourceBulkActionClassName =
  'inline-flex h-7 items-center gap-1 rounded-[5px] px-1.5 text-[12px] font-medium tabular-nums text-text-300 transition-colors hover:bg-bg-200/65 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45'

const resourceBulkStatusClassName =
  'pointer-events-none inline-flex h-7 items-center rounded-[5px] px-1.5 text-[12px] font-medium text-primary/80'

const resourceBulkUnavailableClassName =
  'pointer-events-none inline-flex h-7 items-center rounded-[5px] px-1.5 text-[12px] font-medium text-text-300'

const detailSectionTitleClassName = SOMA_DETAIL_SECTION_TITLE_CLASS

const detailUtilityButtonClassName =
  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border-300/70 bg-bg-000 px-2.5 text-[12px] font-semibold text-text-000/75 transition-colors hover:border-border-200 hover:bg-bg-200/60 hover:text-text-000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25'

const detailFactRowClassName = 'grid gap-1 py-3.5 sm:grid-cols-[152px_minmax(0,1fr)] sm:gap-6'
const detailFactLabelClassName = 'text-[13px] font-semibold leading-[22px] text-text-000/78'

const resourceCardClassName =
  'soma-library-card group relative flex h-full min-w-0 items-start gap-3 overflow-hidden px-3 py-3 text-left [contain-intrinsic-size:auto_78px] [content-visibility:auto]'

const resourceCardGridClassName = 'grid min-w-0 grid-cols-1 items-stretch gap-3 sm:grid-cols-2'

const resourceCardBodyClassName = 'flex h-full w-full min-w-0 items-start gap-3'
const resourceCardTextClassName = 'flex min-w-0 flex-1 flex-col'
const resourceCardTitleRowClassName = 'flex min-w-0 items-center gap-1.5'
const resourceCardTitleClassName =
  'line-clamp-1 min-w-0 text-[13.5px] font-semibold leading-[1.45] tracking-[-0.014em] text-text-000'
const resourceCardDescriptionClassName =
  'mt-0.5 line-clamp-2 text-[12px] leading-[1.55] text-text-000/55 [overflow-wrap:anywhere]'
const resourceCardMetaClassName =
  'mt-auto flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 pt-1 text-xs leading-4 text-text-000/40'

const compactEnabledTagClassName =
  'pointer-events-none inline-flex max-w-[116px] shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium leading-4 text-primary/80'

const compactWarningTagClassName =
  'pointer-events-none inline-flex max-w-[116px] shrink-0 items-center whitespace-nowrap text-xs font-medium leading-4 text-text-000/40'

const resourceInstallButtonClassName =
  'relative z-20 inline-flex h-6 shrink-0 items-center gap-1 rounded-[5px] px-1.5 text-xs font-medium leading-4 text-text-300 transition-colors hover:bg-bg-200/65 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45'

const skillOpeningNarrative = (body: string): string | undefined => {
  const withoutFrontmatter = body.replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/u, '')
  const lines = withoutFrontmatter.split(/\r?\n/u)
  const paragraphs: string[] = []
  let current: string[] = []
  for (const line of lines) {
    if (/^#{1,2}\s+/u.test(line)) {
      if (paragraphs.length > 0) break
      continue
    }
    if (line.trim().length === 0) {
      if (current.length > 0) {
        paragraphs.push(current.join(' ').trim())
        current = []
      }
      continue
    }
    if (/^(?:```|~~~|\||[-*+]\s|\d+\.\s)/u.test(line.trim())) {
      if (current.length > 0) {
        paragraphs.push(current.join(' ').trim())
        current = []
      }
      continue
    }
    current.push(line.trim())
  }
  if (current.length > 0) paragraphs.push(current.join(' ').trim())
  const narrative = paragraphs
    .filter((paragraph) => paragraph.length >= 40 && hasChinesePresentation(paragraph))
    .slice(0, 2)
    .join('\n\n')
  return narrative || undefined
}

const skillNarrativeSentences = (value: string): string[] =>
  value
    .replace(/\s+/gu, ' ')
    .replace(/([。！？])\s*/gu, '$1\n')
    .replace(/([.!?])\s+/gu, '$1\n')
    .split('\n')
    .map((sentence) => sentence.trim())
    .filter(Boolean)

const charLength = (value: string): number => Array.from(value).length

const truncateSkillNarrative = (value: string, maxLength: number): string => {
  if (charLength(value) <= maxLength) return value
  const clipped = Array.from(value).slice(0, maxLength).join('')
  const boundary = Math.max(
    clipped.lastIndexOf('。'),
    clipped.lastIndexOf('！'),
    clipped.lastIndexOf('？'),
    clipped.lastIndexOf('. '),
    clipped.lastIndexOf('! '),
    clipped.lastIndexOf('? ')
  )
  return boundary >= Math.floor(maxLength * 0.58)
    ? clipped.slice(0, boundary + 1).trim()
    : `${clipped.trimEnd()}…`
}

// Catalogs mix one-line labels with long analytical overviews. Keep the purpose statement
// readable at a glance: start with the curated description, then add only enough overview
// sentences to avoid a 10-character entry, and stop at a predictable upper bound.
const presentBalancedSkillNarrative = (parts: readonly string[]): string => {
  const sources = Array.from(
    new Set(parts.map((part) => part.replace(/\s+/gu, ' ').trim()).filter(Boolean))
  )
  if (sources.length === 0) return ''
  const minimumLength = 120
  const maximumLength = 250
  let narrative = sources[0]!

  if (charLength(narrative) < minimumLength) {
    for (const source of sources.slice(1)) {
      for (const sentence of skillNarrativeSentences(source)) {
        if (narrative.toLocaleLowerCase().includes(sentence.toLocaleLowerCase())) continue
        const separator = /[。！？.!?]$/u.test(narrative) ? '' : '。'
        const candidate = `${narrative}${separator}${sentence}`
        if (charLength(candidate) > maximumLength) break
        narrative = candidate
        if (charLength(narrative) >= minimumLength) break
      }
      if (charLength(narrative) >= minimumLength) break
    }
  }

  return truncateSkillNarrative(narrative, maximumLength)
}

const presentDistinctResourcePath = (parts: readonly string[]): string =>
  parts.filter((part, index) => Boolean(part) && parts.indexOf(part) === index).join(' / ')

const usesEnglishSkillPresentation = (language: string): boolean =>
  language.toLocaleLowerCase().startsWith('en')

const presentSomaSkillFields = (
  item: SomaSkillCatalogItem
): SomaSkillPresentationFields | undefined =>
  findSomaSkillPresentationFields(somaSkillCatalogIdentity(item))

export const SomaResourcePage = ({
  kind,
  searchIntent
}: {
  kind: SomaResourceKind
  searchIntent?: SomaResourceSearchIntent
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language
  const presentSkillDescription = (item: SomaSkillCatalogItem): string =>
    presentSomaSkillCatalogDescription(
      item,
      usesEnglishSkillPresentation(language)
        ? presentSomaSkillFields(item)?.englishDescription
        : undefined
    )
  const { config: publicConfig, refresh: refreshPublicConfig } = useSomaPublicConfig()
  useEffect(() => {
    // Opening the resource library is a natural revalidation point. The public config carries the
    // operational catalog, so operators can publish Skill groups or database metadata without
    // asking users to restart the app.
    void refreshPublicConfig().catch(() => undefined)
  }, [refreshPublicConfig])
  const baseSkillGroups = useMemo(
    () => resolveSomaSkillGroups(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const retiredSkillIds = useMemo(
    () => resolveSomaRetiredSkillIds(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const baseSkillGroupById = useMemo(
    () => new Map(baseSkillGroups.map((group) => [group.id, group] as const)),
    [baseSkillGroups]
  )
  const skillPresentations = useMemo(
    () => resolveSomaSkillPresentationMap(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const databaseSources = useMemo(
    () => resolveSomaDatabaseSourcesWithAccess(publicConfig?.resources, language),
    [language, publicConfig?.resources]
  )
  const databaseDomains = useMemo(
    () => resolveSomaDatabaseDomains(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const databaseReadyCount = useMemo(
    () => databaseSources.filter(hasSomaDatabaseDirectRoute).length,
    [databaseSources]
  )
  const skills = useSettingsStore((state) => state.skills)
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const setSkillEnabled = useSettingsStore((state) => state.setSkillEnabled)
  const connectors = useSettingsStore((state) => state.connectors)
  const customServers = useSettingsStore((state) => state.customServers)
  const connectorsLoaded = useSettingsStore((state) => state.connectorsLoaded)
  const loadConnectors = useSettingsStore((state) => state.loadConnectors)
  const ncbiCredentials = useSettingsStore((state) => state.ncbi)
  const setConnectorEnabled = useSettingsStore((state) => state.setConnectorEnabled)
  const setCustomServerEnabled = useSettingsStore((state) => state.setCustomServerEnabled)
  const enabledConnectorIds = useMemo(
    () =>
      new Set(connectors.filter((connector) => connector.enabled).map((connector) => connector.id)),
    [connectors]
  )
  const marketplaceEntries = useSomaMarketplaceStore((state) => state.entries)
  const marketplaceInstallations = useSomaMarketplaceStore((state) => state.installations)
  const marketplaceCatalogError = useSomaMarketplaceStore((state) => state.error)
  const marketplaceRevalidate = useSomaMarketplaceStore((state) => state.revalidate)
  const marketplaceRefreshing = useSomaMarketplaceStore((state) => state.refreshing)
  const loadMarketplace = useSomaMarketplaceStore((state) => state.loadMarketplace)
  const specialistItems = useSpecialistStore((state) => state.items)
  const loadSpecialists = useSpecialistStore((state) => state.load)
  const openGlobalResearchDraft = useNavigationStore((state) => state.openGlobalResearchDraft)
  const initialIntent = searchIntent?.kind === kind ? searchIntent : undefined
  const [query, setQuery] = useState(() => initialIntent?.query ?? '')
  const [skillBrowseMode, setSkillBrowseMode] = useState<'packages' | 'group' | 'installed'>(
    'packages'
  )
  const [expandedPackageIds, setExpandedPackageIds] = useState<ReadonlySet<string>>(
    () => new Set<string>()
  )
  const [expandedResourceGroupIds, setExpandedResourceGroupIds] = useState<ReadonlySet<string>>(
    () => new Set<string>()
  )
  const [focusedPackageId, setFocusedPackageId] = useState<string>()
  const [enabledOnly, setEnabledOnly] = useState(false)
  const [databaseDomainFilter, setDatabaseDomainFilter] = useState('all')
  const [databaseAccessFilter, setDatabaseAccessFilter] = useState<'all' | SomaDatabaseAccessPath>(
    'all'
  )
  const [databaseReadyOnly, setDatabaseReadyOnly] = useState(false)
  const [databaseSort, setDatabaseSort] = useState<SomaDatabaseSourceSort>('recommended')
  const [detailsKey, setDetailsKey] = useState<string | undefined>(() => initialIntent?.detailsKey)
  const detailsTriggerRef = useRef<HTMLButtonElement | null>(null)
  const detailsTriggerTestIdRef = useRef<string | null>(null)
  const marketplaceAutoRetryRef = useRef(false)
  const listScrollSnapshotRef = useRef<{ element: HTMLElement; top: number } | undefined>(undefined)
  const restoreListScrollRef = useRef(false)

  useEffect(() => {
    if (detailsKey) return
    const trigger = detailsTriggerRef.current?.isConnected
      ? detailsTriggerRef.current
      : detailsTriggerTestIdRef.current
        ? document.querySelector<HTMLButtonElement>(
            `[data-testid="${detailsTriggerTestIdRef.current}"]`
          )
        : null
    detailsTriggerRef.current = null
    detailsTriggerTestIdRef.current = null
    trigger?.focus({ preventScroll: true })

    if (!restoreListScrollRef.current) return
    restoreListScrollRef.current = false
    const snapshot = listScrollSnapshotRef.current
    if (!snapshot) return
    const frame = window.requestAnimationFrame(() => {
      if (!snapshot.element.isConnected) return
      if (typeof snapshot.element.scrollTo === 'function') {
        snapshot.element.scrollTo({ top: snapshot.top })
      } else {
        snapshot.element.scrollTop = snapshot.top
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [detailsKey])

  const filtersTopRef = useRef<HTMLDivElement | null>(null)
  const resultsTopRef = useRef<HTMLDivElement | null>(null)
  const [pendingId, setPendingId] = useState<string>()
  const [pendingResearchKey, setPendingResearchKey] = useState<string>()
  const [installingMarketplaceId, setInstallingMarketplaceId] = useState<string>()
  const [installingBundledId, setInstallingBundledId] = useState<string>()
  const [installingGroupKey, setInstallingGroupKey] = useState<string>()
  const [skillGroupInstallProgress, setSkillGroupInstallProgress] = useState<{
    groupId: string
    completed: number
    total: number
  }>()
  const groupOperationRef = useRef(false)
  const [bundledError, setBundledError] = useState<{ id: string; message: string }>()
  const [marketplaceError, setMarketplaceError] = useState<{
    id: string
    message: string
    retryable?: boolean
  }>()
  const [error, setError] = useState<string>()
  const [connectorDetailResult, setConnectorDetailResult] = useState<{
    id: string
    detail?: ConnectorDetailView
  }>()
  const [skillDetailResult, setSkillDetailResult] = useState<{
    id: string
    detail?: SkillDetailView
    failed?: boolean
  }>()
  const [authoringRequest, setAuthoringRequest] = useState<SomaResourceAuthoringRequest>()
  const [skillExportState, setSkillExportState] = useState<{
    id: string
    name: string
    status: 'working' | 'saved' | 'error'
  }>()
  const { confirmInstall, updateInstallProgress, installConfirmation } =
    useSomaSkillInstallConfirmation()

  const refreshInstalledSkills = async (force = false): Promise<void> => {
    await readWithDeadline(() => loadSkills(force), SOMA_SKILL_CATALOG_REFRESH_TIMEOUT_MS)
  }

  useEffect(() => {
    if (kind === 'skills' && !skillsLoaded) {
      void loadSkills().catch(() =>
        setError(t('Failed to load the research Skill catalog. Try again later.'))
      )
    }
    if (kind === 'connectors' && !connectorsLoaded) {
      void loadConnectors().catch(() =>
        setError(t('Failed to load the research Connector catalog. Try again later.'))
      )
    }
  }, [connectorsLoaded, kind, loadConnectors, loadSkills, skillsLoaded, t])

  useEffect(() => {
    if (kind === 'skills') void loadMarketplace().catch(() => undefined)
  }, [kind, loadMarketplace])

  useEffect(() => {
    if (kind === 'skills' && typeof window.api?.specialist?.list === 'function') {
      void loadSpecialists().catch(() => undefined)
    }
  }, [kind, loadSpecialists])

  // The marketplace revocation feed can race the proxy/network stack during a cold start. Retry
  // once silently before showing a service warning; a persistent failure still exposes Retry.
  useEffect(() => {
    if (kind !== 'skills' || !marketplaceCatalogError || marketplaceAutoRetryRef.current) return
    marketplaceAutoRetryRef.current = true
    const timer = setTimeout(() => void loadMarketplace(true), 1_500)
    return () => clearTimeout(timer)
  }, [kind, loadMarketplace, marketplaceCatalogError])

  // Keep the module-level catalog as the merge base. Copying it per mount changed the array
  // identity and defeated the cross-mount catalog cache.
  const marketplaceSkills = useMemo(
    () => mergeSomaMarketplaceSkills(marketplaceEntries),
    [marketplaceEntries]
  )
  // The static catalogue can render without a network. Installation cannot. When the signed
  // catalogue has failed and no live entries are available, make that limitation visible instead
  // of letting a card look installable and failing after the confirmation dialog.
  const marketplaceInstallUnavailable =
    typeof window.api?.settings?.installSkillMarketplace !== 'function' ||
    (marketplaceCatalogError && marketplaceEntries.length === 0)
  // Build the catalog once, then filter the built items. Rebuilding the full catalog on every
  // keystroke was the main source of typing and navigation latency.
  const rawSkillCatalog = useMemo(() => {
    // The database page shares this component. Building the Skill catalog there was pure waste.
    // Wait for the installed Skill list as well, so the first build is not thrown away.
    if (kind !== 'skills' || !skillsLoaded) return [] as SomaSkillCatalogItem[]
    const items = buildCachedSomaSkillCatalog(skills, marketplaceSkills)
    if (retiredSkillIds.size === 0) return items
    // A retired Skill can still sit in a signed index an operator has not refreshed yet. It is
    // already gone from its package, so offering it again from "Other Skills" would resurrect it.
    return items.map((item) =>
      item.kind === 'marketplace' && retiredSkillIds.has(somaSkillCatalogIdentity(item))
        ? { ...item, skill: { ...item.skill, available: false } }
        : item
    )
  }, [kind, marketplaceSkills, retiredSkillIds, skills, skillsLoaded])
  const baseSkillCatalog = useMemo(
    () =>
      applySomaSkillCatalogPresentation(rawSkillCatalog, skillPresentations, baseSkillGroupById),
    [rawSkillCatalog, baseSkillGroupById, skillPresentations]
  )
  // Live Cloud Skills can join the packaged group the signed catalog assigned to them. Every
  // downstream count, orphan check and install action uses this one effective membership.
  const skillGroups = useMemo(
    () =>
      extendSomaSkillGroupsWithMembers(
        baseSkillGroups,
        baseSkillCatalog.map((item) => ({
          id: somaSkillCatalogIdentity(item),
          groupId:
            item.kind === 'marketplace'
              ? item.skill.groupId
              : item.kind === 'installed'
                ? item.marketplaceSkill?.groupId
                : undefined,
          personal: item.kind === 'installed' && item.skill.source === 'personal'
        })),
        retiredSkillIds
      ),
    [baseSkillCatalog, baseSkillGroups, retiredSkillIds]
  )
  const skillGroupById = useMemo(
    () => new Map(skillGroups.map((group) => [group.id, group] as const)),
    [skillGroups]
  )
  const skillGroupIdBySkillId = useMemo(
    () =>
      new Map(
        skillGroups.flatMap((group) =>
          group.skillIds.map((skillId) => [canonicalSomaSkillId(skillId), group.id] as const)
        )
      ),
    [skillGroups]
  )
  const skillCatalog = useMemo(
    () => filterSomaSkillCatalog(baseSkillCatalog, { query, enabledOnly }),
    [baseSkillCatalog, enabledOnly, query]
  )
  const skillItemByIdentity = useMemo(
    () => new Map(baseSkillCatalog.map((item) => [somaSkillCatalogIdentity(item), item])),
    [baseSkillCatalog]
  )
  const installableSkillIds = useMemo(
    () =>
      baseSkillCatalog
        .filter(
          (item) =>
            item.kind === 'bundled' ||
            (item.kind === 'marketplace' && item.skill.available !== false)
        )
        .map(somaSkillCatalogIdentity),
    [baseSkillCatalog]
  )
  const unavailableSkillIds = useMemo(
    () =>
      baseSkillCatalog
        // An installed Skill rejected by the runtime is unusable in exactly the same way as one
        // the signed catalog no longer publishes. Group-level status must not report it as ready.
        .filter(
          (item) =>
            (item.kind === 'marketplace' || item.kind === 'installed') &&
            item.skill.available === false
        )
        .map(somaSkillCatalogIdentity),
    [baseSkillCatalog]
  )
  const unavailableSkillIdSet = useMemo(
    () => new Set(unavailableSkillIds.map(canonicalSomaSkillId)),
    [unavailableSkillIds]
  )
  const installableSkillIdSet = useMemo(
    () => new Set(installableSkillIds.map(canonicalSomaSkillId)),
    [installableSkillIds]
  )
  const connectorCatalog = useMemo(
    () => buildSomaConnectorCatalog(connectors, customServers, { query, enabledOnly }),
    [connectors, customServers, enabledOnly, query]
  )
  // Database sources do not have an enable/disable state. When the connector-only filter is on,
  // leave them out instead of showing records that cannot satisfy the filter.
  const databaseSourceCatalog = useMemo(
    () =>
      enabledOnly
        ? []
        : sortSomaDatabaseSources(
            buildSomaDatabaseSourceCatalog(query, databaseSources).filter(
              (source) =>
                (databaseDomainFilter === 'all' || source.category === databaseDomainFilter) &&
                (databaseAccessFilter === 'all' || source.accessPath === databaseAccessFilter) &&
                (!databaseReadyOnly || hasSomaDatabaseDirectRoute(source))
            ),
            language,
            databaseSort,
            enabledConnectorIds
          ),
    [
      databaseAccessFilter,
      databaseDomainFilter,
      databaseReadyOnly,
      databaseSort,
      databaseSources,
      enabledConnectorIds,
      enabledOnly,
      language,
      query
    ]
  )
  const databaseFiltersActive =
    databaseDomainFilter !== 'all' || databaseAccessFilter !== 'all' || databaseReadyOnly
  const resourceLibraryGroups = useMemo<SomaResourceLibraryGroup[]>(() => {
    if (kind === 'skills') return []
    return buildSomaResourceLibraryGroups({
      connectorCatalog: databaseFiltersActive ? [] : connectorCatalog,
      databaseCatalog: databaseSourceCatalog,
      databaseDomains,
      language,
      researchConnectorsLabel: t('Research connectors'),
      customConnectorsLabel: t('Custom connectors')
    })
  }, [
    connectorCatalog,
    databaseFiltersActive,
    databaseSourceCatalog,
    databaseDomains,
    kind,
    language,
    t
  ])
  // Skills are counted from the package-backed catalog itself. There is no second discipline
  // taxonomy in the Skills page anymore.
  const matchingCount =
    kind === 'skills'
      ? skillCatalog.filter((item) => !isSomaInternalSkillId(somaSkillCatalogIdentity(item))).length
      : (databaseFiltersActive ? 0 : connectorCatalog.length) + databaseSourceCatalog.length
  const showingPackageOverview =
    kind === 'skills' && skillBrowseMode === 'packages' && query.trim().length === 0 && !enabledOnly
  const visibleMatchingCount = matchingCount
  const showMatchSummary =
    (query.trim().length > 0 || enabledOnly || databaseFiltersActive) && visibleMatchingCount > 0

  const detailsItem = useMemo(() => {
    if (!detailsKey) return undefined
    if (kind === 'skills') {
      // A deep link must not depend on the current search filter. The global search hands over a
      // stable detail key while the page also receives a query; resolving against the complete
      // catalog keeps the requested card open even if that query contains unrelated text.
      const item =
        baseSkillCatalog.find((candidate) => candidate.key === detailsKey) ??
        skillCatalog.find((candidate) => candidate.key === detailsKey)
      if (item) return { kind: 'skill' as const, item }
      const logicalId = detailsKey
        .replace(/^(?:installed|bundled|marketplace):/u, '')
        .replace(/^imported-/u, '')
        .toLocaleLowerCase()
      const canonicalLogicalId = canonicalSomaSkillId(logicalId)
      // Global search hands over `bundled:<id>` for every library Skill, including the on-demand
      // Skills that this catalog renders as Marketplace entries. Resolve by canonical identity so
      // that hand-off still opens the requested card instead of a blank page.
      const matched = baseSkillCatalog.find((candidate) => {
        if (somaSkillCatalogIdentity(candidate) === canonicalLogicalId) return true
        if (candidate.kind !== 'installed') return false
        return [candidate.skill.id, candidate.skill.name, candidate.skill.displayName].some(
          (identity) => canonicalSomaSkillId(identity) === canonicalLogicalId
        )
      })
      if (matched) return { kind: 'skill' as const, item: matched }
      const marketplace = marketplaceSkills.find(
        (candidate) =>
          canonicalSomaSkillId(candidate.id) === canonicalLogicalId ||
          (candidate.legacyId !== undefined &&
            canonicalSomaSkillId(candidate.legacyId) === canonicalLogicalId)
      )
      if (marketplace)
        return {
          kind: 'skill' as const,
          item: {
            kind: 'marketplace' as const,
            key: `marketplace:${marketplace.id}`,
            skill: marketplace
          }
        }
      return undefined
    }
    const source = databaseSourceCatalog.find(
      (candidate) => `database-source:${candidate.id}` === detailsKey
    )
    if (source) return { kind: 'database-source' as const, item: source }
    const item = connectorCatalog.find((candidate) => candidate.key === detailsKey)
    if (item) return { kind: 'connector' as const, item }
    const logicalId = detailsKey
      .replace(/^(?:builtin|custom-mcp|connector):/u, '')
      .toLocaleLowerCase()
    const byIdentity = connectorCatalog.find(
      (candidate) =>
        (candidate.kind === 'builtin'
          ? candidate.connector.id
          : candidate.server.id
        ).toLocaleLowerCase() === logicalId
    )
    return byIdentity ? { kind: 'connector' as const, item: byIdentity } : undefined
  }, [
    baseSkillCatalog,
    connectorCatalog,
    databaseSourceCatalog,
    detailsKey,
    kind,
    marketplaceSkills,
    skillCatalog
  ])

  const connectorDetailRequestId =
    detailsItem?.kind === 'connector' && detailsItem.item.kind === 'builtin'
      ? detailsItem.item.connector.id
      : undefined
  const connectorDetail =
    connectorDetailRequestId && connectorDetailResult?.id === connectorDetailRequestId
      ? connectorDetailResult.detail
      : undefined
  const connectorDetailLoading =
    Boolean(connectorDetailRequestId) &&
    typeof window.api?.settings?.getConnectorDetail === 'function' &&
    connectorDetailResult?.id !== connectorDetailRequestId

  useEffect(() => {
    if (!connectorDetailRequestId) return
    const getConnectorDetail = window.api?.settings?.getConnectorDetail
    if (typeof getConnectorDetail !== 'function') return
    let cancelled = false
    void getConnectorDetail(connectorDetailRequestId)
      .then((detail) => {
        if (!cancelled) setConnectorDetailResult({ id: connectorDetailRequestId, detail })
      })
      .catch(() => {
        if (!cancelled) setConnectorDetailResult({ id: connectorDetailRequestId })
      })
    return () => {
      cancelled = true
    }
  }, [connectorDetailRequestId])

  const skillDetailRequestId =
    detailsItem?.kind === 'skill' && detailsItem.item.kind === 'installed'
      ? detailsItem.item.skill.id
      : undefined
  const skillDetail =
    skillDetailRequestId && skillDetailResult?.id === skillDetailRequestId
      ? skillDetailResult.detail
      : undefined

  useEffect(() => {
    if (!skillDetailRequestId) return
    const getSkillDetail = window.api?.settings?.getSkillDetail
    if (typeof getSkillDetail !== 'function') return
    let cancelled = false
    void getSkillDetail(skillDetailRequestId)
      .then((detail) => {
        if (!cancelled) setSkillDetailResult({ id: skillDetailRequestId, detail })
      })
      .catch(() => {
        if (!cancelled) setSkillDetailResult({ id: skillDetailRequestId, failed: true })
      })
    return () => {
      cancelled = true
    }
  }, [skillDetailRequestId])

  const skillCounts = useMemo(
    () =>
      buildSomaSkillCounts(
        skills.filter((skill) => skill.available !== false),
        marketplaceSkills,
        skillGroups
      ),
    [marketplaceSkills, skillGroups, skills]
  )
  const installedSkillIds = useMemo(
    () => [
      ...new Set(
        skills
          .filter((skill) => skill.available !== false)
          .map((skill) => canonicalSomaSkillId(skill.id))
      )
    ],
    [skills]
  )
  const installedSkillIdSet = useMemo(() => new Set(installedSkillIds), [installedSkillIds])
  const enabledSpecialists = useMemo(
    () =>
      specialistItems.filter(
        (item) => item.kind !== 'reviewer' && item.enabled && item.setupPending !== true
      ),
    [specialistItems]
  )
  // Installation and use are separate facts. A disabled Skill is only "for specialist use" when
  // an enabled Specialist actually references it; otherwise it is simply disabled.
  const isUsedByEnabledSpecialist = (skillId: string): boolean =>
    specialistsUsingSkill(enabledSpecialists, skillId).length > 0
  const connectorCatalogTotal = useMemo(
    () => buildSomaConnectorCatalog(connectors, customServers).length,
    [connectors, customServers]
  )
  const totalCount =
    kind === 'skills' ? skillCounts.discoverable : connectorCatalogTotal + databaseSources.length
  const loading = kind === 'skills' ? !skillsLoaded && !error : !connectorsLoaded && !error
  const changeQuery = (nextQuery: string): void => {
    setQuery(nextQuery)
    setFocusedPackageId(undefined)
    setExpandedResourceGroupIds(new Set<string>())
    setDetailsKey(undefined)
  }

  const toggleEnabledOnly = (): void => {
    setEnabledOnly((current) => !current)
    setExpandedResourceGroupIds(new Set<string>())
    setDetailsKey(undefined)
  }

  const selectSkillBrowseMode = (mode: 'packages' | 'group' | 'installed'): void => {
    setSkillBrowseMode(mode)
    setFocusedPackageId(undefined)
    setExpandedResourceGroupIds(new Set<string>())
    setDetailsKey(undefined)
  }

  const openSkillGroup = (groupId: string): void => {
    setSkillBrowseMode('group')
    setExpandedPackageIds((current) => new Set([...current, groupId]))
    setFocusedPackageId(groupId)
    setQuery('')
    setExpandedResourceGroupIds(new Set<string>())
    setDetailsKey(undefined)
  }

  const openPreinstalledSkills = (): void => openSkillGroup('preinstalled')

  const openOtherSkills = (): void => openSkillGroup(SOMA_OTHER_SKILLS_GROUP_ID)

  const togglePackageExpanded = (packageId: string): void => {
    setExpandedPackageIds((current) => {
      const next = new Set(current)
      if (next.has(packageId)) next.delete(packageId)
      else next.add(packageId)
      return next
    })
  }

  const clearFilters = (): void => {
    setQuery('')
    setExpandedPackageIds(new Set<string>())
    setExpandedResourceGroupIds(new Set<string>())
    setSkillBrowseMode('packages')
    setEnabledOnly(false)
    setDatabaseDomainFilter('all')
    setDatabaseAccessFilter('all')
    setDatabaseReadyOnly(false)
    setDatabaseSort('recommended')
    setDetailsKey(undefined)
  }

  const skillOriginLabel = (item: SomaSkillCatalogItem): string => {
    const origin = presentSomaSkillCatalogOrigin(item)
    if (origin === 'cloud') return t('Soma Cloud')
    return origin === 'local'
      ? t('Imported')
      : origin === 'custom'
        ? t('Custom')
        : t('Included with Soma')
  }

  const toggleResourceGroupExpanded = (groupId: string): void => {
    setExpandedResourceGroupIds((current) => {
      const next = new Set(current)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  const startSkillResearch = (skillId: string): void => {
    const skill = skills.find((candidate) => candidate.id === skillId)
    if (!skill || skill.available === false || !skill.enabled) {
      setError(t('This Skill is no longer available or has been disabled. Refresh and try again.'))
      return
    }

    setError(undefined)
    const intent = queueSomaGlobalSkillDraft({
      id: skill.id,
      name: findSomaMarketplaceSkill(skill, marketplaceSkills)?.name ?? presentSkillName(skill)
    })
    if (!openGlobalResearchDraft('user')) cancelSomaGlobalSkillDraft(intent.requestId)
  }

  const startSkillExampleResearch = (item: SomaSkillCatalogItem, example: string): void => {
    const installedSkill = item.kind === 'installed' ? item.skill : undefined
    const stageSkill =
      installedSkill !== undefined && installedSkill.available !== false && installedSkill.enabled
    setError(undefined)
    const intent = queueSomaGlobalSkillDraft({
      ...(stageSkill
        ? {
            id: installedSkill.id,
            name:
              findSomaMarketplaceSkill(installedSkill, marketplaceSkills)?.name ??
              presentSkillName(installedSkill)
          }
        : {}),
      leadText: example
    })
    if (!openGlobalResearchDraft('user')) cancelSomaGlobalSkillDraft(intent.requestId)
  }

  const startConnectorResearch = async (item: SomaConnectorCatalogItem): Promise<void> => {
    setPendingResearchKey(item.key)
    setError(undefined)
    try {
      const enableRequest = !isSomaConnectorCatalogItemConfiguredEnabled(item)
        ? item.kind === 'builtin'
          ? setConnectorEnabled(item.connector.id, true)
          : setCustomServerEnabled(item.server.id, true)
        : undefined
      if (enableRequest) {
        try {
          await enableRequest
        } catch {
          // Do not open a research draft that cannot retrieve anything.
          setError(t('Failed to update the Connector status.'))
          return
        }
      }
      const name = presentSomaConnectorCatalogName(item)
      const sources = item.kind === 'builtin' ? item.connector.sources : undefined
      const intent = queueSomaGlobalSkillDraft({
        source: buildSomaConnectorResearchSource({
          id: item.kind === 'builtin' ? item.connector.id : item.server.id,
          name,
          sources,
          language
        })
      })
      if (!openGlobalResearchDraft('user')) {
        cancelSomaGlobalSkillDraft(intent.requestId)
        setError(t('Could not open a new research draft. Try again.'))
      }
    } catch {
      setError(t('Failed to update the Connector status.'))
    } finally {
      setPendingResearchKey(undefined)
    }
  }

  const startDatabaseSourceResearch = async (source: SomaDatabaseSource): Promise<void> => {
    const pendingKey = `database-source:${source.id}`
    setPendingResearchKey(pendingKey)
    setError(undefined)
    try {
      let skillId: string | undefined
      if (source.accessPath === 'connector') {
        const connector = presentDatabaseSourceConnector(source, language)
        const view = connector
          ? connectors.find((candidate) => candidate.id === connector.id)
          : undefined
        if (!connector || !view) {
          setError(t('Failed to update the Connector status.'))
          return
        }
        if (!view.enabled) await setConnectorEnabled(connector.id, true)
      } else if (findSomaResearchBrowserSource(source.id)) {
        const browser = connectors.find((candidate) => candidate.id === 'research-browser')
        if (!browser) {
          setError(t('The public web retrieval Connector is unavailable in this app build.'))
          return
        }
        if (!browser.enabled) await setConnectorEnabled('research-browser', true)
        skillId = 'mcp-research-browser'
      }

      const intent = queueSomaGlobalSkillDraft({
        source: buildSomaDatabaseSourceResearchSource(source, language, {
          ...(skillId ? { skillId } : {})
        })
      })
      if (!openGlobalResearchDraft('user')) {
        cancelSomaGlobalSkillDraft(intent.requestId)
        setError(t('Could not open a new research draft. Try again.'))
      }
    } catch {
      setError(t('Failed to update the Connector status.'))
    } finally {
      setPendingResearchKey(undefined)
    }
  }

  const databaseSourceActionStatus = (
    source: SomaDatabaseSource
  ): SomaDatabaseAccessActionStatus => {
    if (source.accessPath === 'connector') {
      const connector = presentDatabaseSourceConnector(source, language)
      const view = connector
        ? connectors.find((candidate) => candidate.id === connector.id)
        : undefined
      return view?.enabled ? 'connected' : 'not_connected'
    }
    if (source.accessPath === 'application') return 'needs_application'
    if (source.accessPath === 'paid') return 'paid'
    if (source.accessPath === 'directory') return 'directory_only'
    return 'not_connected'
  }

  const databaseSourceAvailabilityLabel = (source: SomaDatabaseSource): string => {
    if (source.accessPath === 'connector') {
      const connector = presentDatabaseSourceConnector(source, language)
      return connector && enabledConnectorIds.has(connector.id)
        ? t('Connected')
        : t('Available to connect')
    }
    if (source.accessPath === 'browser') return t('Browser available')
    return presentDatabaseSourceAccessPathLabel(source, language)
  }

  const retryCatalogLoad = (): void => {
    setError(undefined)
    // A failed first load can leave the store marked as loaded with an empty list. Retry must
    // bypass that cache or the button re-renders the same empty state without a request.
    const request = kind === 'skills' ? loadSkills(true) : loadConnectors(true)
    void request.catch(() =>
      setError(
        kind === 'skills'
          ? t('Failed to load the research Skill catalog. Try again later.')
          : t('Failed to load the research Connector catalog. Try again later.')
      )
    )
  }

  const toggleSkill = async (id: string, enabled: boolean): Promise<void> => {
    setPendingId(`skill:${id}`)
    setError(undefined)
    try {
      await setSkillEnabled(id, enabled)
    } catch {
      setError(t('Failed to update the Skill status.'))
    } finally {
      setPendingId(undefined)
    }
  }

  const toggleConnector = async (item: SomaConnectorCatalogItem): Promise<void> => {
    setPendingId(item.key)
    setError(undefined)
    try {
      if (item.kind === 'builtin') {
        await setConnectorEnabled(item.connector.id, !item.connector.enabled)
      } else {
        await setCustomServerEnabled(item.server.id, !item.server.enabled)
      }
    } catch {
      setError(t('Failed to update the Connector status.'))
    } finally {
      setPendingId(undefined)
    }
  }

  const installMarketplaceSkill = async (
    skill: SomaMarketplaceSkill,
    options: {
      reload?: boolean
      skipConfirmation?: boolean
      expectedVersion?: string | null
    } = {}
  ): Promise<boolean> => {
    if (installingMarketplaceId === skill.id) return false
    if (skill.available === false) {
      setMarketplaceError({
        id: skill.id,
        message: t('This Skill is not currently available in the cloud catalog.')
      })
      return false
    }
    if (!options.skipConfirmation) {
      const confirmed = await confirmInstall({
        name: skill.name,
        source: 'marketplace'
      })
      if (!confirmed) return false
    }

    setInstallingMarketplaceId(skill.id)
    setMarketplaceError(undefined)
    try {
      const result = await installSomaSkill(skill.marketplaceId ?? skill.id, {
        preferredSource: 'marketplace',
        expectedVersion: options.expectedVersion ?? null,
        forceInstall: options.expectedVersion !== undefined && options.expectedVersion !== null,
        ensureEnabled: options.expectedVersion === undefined || options.expectedVersion === null,
        deferRefresh: options.reload === false,
        displayName: skill.name,
        description: skill.description
      })
      if (!result.ok) {
        setMarketplaceError({
          id: skill.id,
          message:
            result.failure.code === 'network'
              ? t('The resource service is unavailable.')
              : result.failure.code === 'revoked'
                ? t('This Skill was withdrawn by Soma and cannot be installed.')
                : result.failure.code === 'revocation-unavailable'
                  ? t(
                      'Soma could not verify Skill withdrawal status. Check your connection and retry.'
                    )
                  : presentSomaSkillInstallFailure(result.failure, t),
          retryable: result.failure.retryable && !result.failure.pending
        })
        return false
      }
      if (result.refresh === 'failed') {
        setError(
          t('Skills were installed, but runtime refresh failed. Restart the app to reload them.')
        )
      }
      return true
    } catch {
      setMarketplaceError({
        id: skill.id,
        message: t('The resource service is unavailable.'),
        retryable: true
      })
      return false
    } finally {
      setInstallingMarketplaceId(undefined)
    }
  }

  const installBundledSkill = async (
    skill: SomaBundledSkill,
    options: { reload?: boolean; skipConfirmation?: boolean } = {}
  ): Promise<boolean> => {
    if (installingBundledId === skill.id) return false
    if (!options.skipConfirmation) {
      const confirmed = await confirmInstall({
        name: skill.presentation.name,
        source: 'bundled'
      })
      if (!confirmed) return false
    }
    setInstallingBundledId(skill.id)
    setBundledError(undefined)
    try {
      const result = await installSomaSkill(skill.id, {
        preferredSource: 'bundled',
        ensureEnabled: true,
        deferRefresh: options.reload === false,
        displayName: skill.presentation.name,
        description: skill.presentation.description
      })
      if (!result.ok) {
        setBundledError({
          id: skill.id,
          message: presentSomaSkillInstallFailure(result.failure, t)
        })
        return false
      }
      if (result.refresh === 'failed') {
        setError(
          t('Skills were installed, but runtime refresh failed. Restart the app to reload them.')
        )
      }
      return true
    } catch {
      setBundledError({ id: skill.id, message: t('Could not install this Skill. Try again.') })
      return false
    } finally {
      setInstallingBundledId(undefined)
    }
  }

  const installSkillGroup = async (groupId: string): Promise<void> => {
    if (groupOperationRef.current) return
    const group = skillGroupById.get(groupId)
    if (!group) return
    // A package is one installable unit. Resolve it against the complete catalog so a stale or
    // partial catalog cannot silently install only the subset it happens to contain.
    const resolved = resolveSomaSkillPackageItems(baseSkillCatalog, group.skillIds)
    const pending = resolved.items.filter(
      (item): item is SomaSkillCatalogItem =>
        item.kind === 'bundled' || (item.kind === 'marketplace' && item.skill.available !== false)
    )
    const unavailableGroupSkillIds = resolved.items
      .filter(
        (item) =>
          (item.kind === 'marketplace' || item.kind === 'installed') &&
          item.skill.available === false
      )
      .map(somaSkillCatalogIdentity)
    // Preinstalled and runtime-only Skills ship with Soma and are intentionally absent from the
    // installable catalog. They are not package defects, so do not warn about them.
    const missingSkillIds = resolved.missingSkillIds.filter(
      (skillId) =>
        !SOMA_PREINSTALLED_SKILL_ID_SET.has(canonicalSomaSkillId(skillId)) &&
        !isSomaInternalSkillId(canonicalSomaSkillId(skillId))
    )
    if (pending.length === 0) {
      setError(
        missingSkillIds.length + unavailableGroupSkillIds.length > 0
          ? t(
              'This Skill package is incomplete in the current catalog. Update Soma, then try again.'
            )
          : t('Every Skill in this package is already installed.')
      )
      return
    }

    const confirmed = await confirmInstall({
      name: group.name,
      source: 'package',
      count: pending.length,
      packageSkillCount: group.count,
      missingSkillCount: missingSkillIds.length + unavailableGroupSkillIds.length,
      showProgress: true
    })
    if (!confirmed) return

    groupOperationRef.current = true
    setInstallingGroupKey(`skill-group:${groupId}`)
    setSkillGroupInstallProgress({ groupId, completed: 0, total: pending.length })
    setError(undefined)
    updateInstallProgress({
      completed: 0,
      total: pending.length,
      currentName: presentSomaSkillCatalogName(pending[0]!)
    })
    let completed = 0
    let failed = 0
    try {
      for (const item of pending) {
        const name = presentSomaSkillCatalogName(item)
        let installed = false
        if (item.kind === 'bundled') {
          installed = await installBundledSkill(item.skill, {
            reload: false,
            skipConfirmation: true
          })
        } else if (item.kind === 'marketplace') {
          installed = await installMarketplaceSkill(item.skill, {
            reload: false,
            skipConfirmation: true
          })
        }
        if (!installed) failed += 1
        completed += 1
        setSkillGroupInstallProgress({ groupId, completed, total: pending.length })
        updateInstallProgress({
          completed,
          total: pending.length,
          currentName: name
        })
      }
      updateInstallProgress(undefined)
      try {
        await refreshInstalledSkills(true)
      } catch {
        setError(
          t('Skills were installed, but runtime refresh failed. Restart the app to reload them.')
        )
      }
      if (failed > 0) {
        setError(t('Some Skills in this group could not be installed. Try again.'))
      }
    } catch {
      updateInstallProgress(undefined)
      setError(t('Some Skills in this group could not be installed. Try again.'))
    } finally {
      groupOperationRef.current = false
      setInstallingGroupKey(undefined)
      setSkillGroupInstallProgress(undefined)
    }
  }

  const enableConnectorItems = async (
    items: readonly SomaConnectorCatalogItem[],
    key: string
  ): Promise<void> => {
    const disabled = items.filter((item) => !isSomaConnectorCatalogItemConfiguredEnabled(item))
    if (groupOperationRef.current || disabled.length === 0) return

    groupOperationRef.current = true
    setInstallingGroupKey(key)
    setError(undefined)
    let failed = 0
    try {
      for (const item of disabled) {
        try {
          if (item.kind === 'builtin') {
            await setConnectorEnabled(item.connector.id, true)
          } else {
            await setCustomServerEnabled(item.server.id, true)
          }
        } catch {
          failed += 1
        }
      }
      if (failed > 0) setError(t('Some Connectors could not be enabled. Try again.'))
    } finally {
      groupOperationRef.current = false
      setInstallingGroupKey(undefined)
    }
  }

  const enableConnectorGroup = async (groupId: string): Promise<void> => {
    const group = resourceLibraryGroups.find(
      (candidate) => candidate.id === groupId && candidate.kind === 'connector'
    )
    if (!group || group.kind !== 'connector') return
    await enableConnectorItems(group.items, `connector-group:${groupId}`)
  }

  const closeAuthoring = (): void => setAuthoringRequest(undefined)

  const finishAuthoring = (): void => {
    setAuthoringRequest(undefined)
    setDetailsKey(undefined)
    setSkillDetailResult(undefined)
    setConnectorDetailResult(undefined)
  }

  const exportInstalledSkill = async (skill: SkillView, name: string): Promise<void> => {
    const exportSkill = window.api?.settings?.exportSkill
    if (typeof exportSkill !== 'function') {
      setSkillExportState({ id: skill.id, name, status: 'error' })
      return
    }
    setSkillExportState({ id: skill.id, name, status: 'working' })
    try {
      const result = await exportSkill({ id: skill.id })
      setSkillExportState(result.saved ? { id: skill.id, name, status: 'saved' } : undefined)
    } catch {
      setSkillExportState({ id: skill.id, name, status: 'error' })
    }
  }

  const toggleDetails = (key: string, trigger?: HTMLButtonElement): void => {
    if (detailsKey === key) {
      setDetailsKey(undefined)
      return
    }
    const scrollContainer = trigger?.closest('main')
    if (scrollContainer) {
      listScrollSnapshotRef.current = { element: scrollContainer, top: scrollContainer.scrollTop }
    }
    restoreListScrollRef.current = false
    detailsTriggerRef.current = trigger ?? null
    detailsTriggerTestIdRef.current = trigger?.dataset.testid ?? null
    setDetailsKey(key)
  }

  const closeDetails = (): void => {
    restoreListScrollRef.current = true
    setDetailsKey(undefined)
  }

  const renderSkillCard = (item: SomaSkillCatalogItem): React.JSX.Element => {
    const key = item.key
    const skill = item.skill
    const installedSkill = item.kind === 'installed' ? item.skill : undefined
    const bundledSkill = item.kind === 'bundled' ? item.skill : undefined
    const marketplaceSkill = item.kind === 'marketplace' ? item.skill : undefined
    const marketplaceUnavailable = marketplaceSkill?.available === false
    const available =
      bundledSkill !== undefined ||
      marketplaceSkill !== undefined ||
      installedSkill?.available !== false
    const installingMarketplace =
      marketplaceSkill !== undefined && installingMarketplaceId === marketplaceSkill.id
    const installingBundled = bundledSkill !== undefined && installingBundledId === bundledSkill.id
    const installingSkill = installingMarketplace || installingBundled
    const addSkill = bundledSkill
      ? () => installBundledSkill(bundledSkill)
      : marketplaceSkill && !marketplaceUnavailable
        ? () => installMarketplaceSkill(marketplaceSkill)
        : undefined
    const marketplaceFailure =
      marketplaceSkill && marketplaceError?.id === marketplaceSkill.id
        ? marketplaceError
        : undefined
    const detailsOpen = detailsKey === key
    const addable =
      bundledSkill !== undefined || (marketplaceSkill !== undefined && !marketplaceUnavailable)
    // Installation and enablement are independent states. A Skill bundled by a Specialist is
    // installed even when it stays disabled for Main Agent use, so it must never look uninstalled.
    const installedStatus = Boolean(installedSkill && available)
    const installedForSpecialistsOnly =
      installedStatus &&
      installedSkill?.enabled === false &&
      isUsedByEnabledSpecialist(installedSkill.id)
    const installedButDisabled =
      installedStatus && installedSkill?.enabled === false && !installedForSpecialistsOnly
    // The catalog normally replaces an installed Marketplace entry with its installed record.
    // Keep this identity check so a stale or partially refreshed list never offers a second install.
    const installedByIdentity = addable && installedSkillIdSet.has(canonicalSomaSkillId(skill.id))
    const showInstalledStatus = installedStatus || installedByIdentity
    const status = showInstalledStatus
      ? t('Installed')
      : addable
        ? t('Available')
        : marketplaceUnavailable
          ? t('Unavailable')
          : available
            ? t('Disabled')
            : t('Unavailable')
    const path = presentSomaSkillCatalogPath(item)
    const name = presentSomaSkillCatalogName(item)
    const catalogDescription = presentSkillDescription(item)
    return (
      <article
        key={somaSkillCatalogIdentity(item)}
        data-testid={
          bundledSkill
            ? `resource-bundled-skill-${skill.id}`
            : marketplaceSkill
              ? `resource-marketplace-skill-${skill.id}`
              : `resource-skill-${skill.id}`
        }
        data-soma-resource-card="true"
        data-resource-kind="skill"
        data-resource-domain={path.domainId}
        className={resourceCardClassName}
      >
        <button
          type="button"
          aria-expanded={detailsOpen}
          aria-label={name}
          data-testid={
            bundledSkill
              ? `details-bundled-skill-${skill.id}`
              : marketplaceSkill
                ? `details-marketplace-skill-${skill.id}`
                : `details-skill-${skill.id}`
          }
          onClick={(event) => toggleDetails(key, event.currentTarget)}
          title={t('Details')}
          className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:bg-bg-100/65 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/35"
        />
        <div className={resourceCardBodyClassName}>
          <SomaResourceIdentity
            id={canonicalSomaSkillId(skill.id)}
            name={name}
            kind="skill"
            domainId={path.domainId}
            subjectId={path.subjectId}
            size="md"
            className="mt-0.5 size-9 shrink-0 rounded-[9px]"
          />
          <div className={resourceCardTextClassName}>
            <div className={resourceCardTitleRowClassName}>
              <h4 className={resourceCardTitleClassName} title={name}>
                {name}
              </h4>
              {!addable || showInstalledStatus ? (
                <span
                  data-testid={'skill-status-' + skill.id}
                  className={
                    showInstalledStatus ? compactEnabledTagClassName : compactWarningTagClassName
                  }
                  title={
                    installedForSpecialistsOnly
                      ? t('Installed') + ' · ' + t('For specialist use')
                      : installedButDisabled
                        ? t('Installed') + ' · ' + t('Disabled')
                        : marketplaceUnavailable
                          ? t('This Skill is not currently available in the cloud catalog.')
                          : status
                  }
                >
                  {showInstalledStatus ? (
                    <Check className="size-3 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span className="truncate">{status}</span>
                  {installedForSpecialistsOnly ? (
                    <span
                      data-testid={'skill-enabled-state-' + skill.id}
                      className="shrink-0 text-primary/55"
                    >
                      · {t('For specialist use')}
                    </span>
                  ) : installedButDisabled ? (
                    <span
                      data-testid={'skill-enabled-state-' + skill.id}
                      className="shrink-0 text-text-300"
                    >
                      · {t('Disabled')}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>
            <p
              data-testid={`skill-card-description-${skill.id}`}
              className={resourceCardDescriptionClassName}
            >
              {catalogDescription}
            </p>
            <div className={resourceCardMetaClassName}>
              <span className="truncate">{path.domainLabel}</span>
              {path.subjectLabel && path.subjectLabel !== path.domainLabel ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{path.subjectLabel}</span>
                </>
              ) : null}
            </div>
          </div>
          {addSkill && !showInstalledStatus ? (
            <button
              type="button"
              data-testid={
                bundledSkill ? 'add-skill-' + skill.id : 'add-marketplace-skill-' + skill.id
              }
              aria-label={t('Install') + ' ' + name}
              title={
                marketplaceUnavailable
                  ? t('This Skill is not currently available in the cloud catalog.')
                  : marketplaceSkill && marketplaceInstallUnavailable
                    ? t('The resource service is unavailable.')
                    : t('Install') + ' ' + name
              }
              disabled={
                installingGroupKey !== undefined ||
                installingSkill ||
                (marketplaceSkill !== undefined && marketplaceInstallUnavailable)
              }
              onClick={() => void addSkill()}
              className={cn(resourceInstallButtonClassName, 'mt-0.5')}
            >
              {installingSkill ? (
                <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
              ) : null}
              <span>{installingSkill ? t('Installing…') : t('Install')}</span>
            </button>
          ) : null}
        </div>
        <div className="min-w-0">
          {bundledSkill && bundledError?.id === bundledSkill.id ? (
            <p
              role="alert"
              data-testid={`bundled-error-${bundledSkill.id}`}
              className="relative z-20 mt-1 flex flex-wrap items-center gap-2 text-xs leading-4 text-danger-000"
            >
              <span>{bundledError.message}</span>
              <button
                type="button"
                data-testid={`retry-bundled-skill-${bundledSkill.id}`}
                disabled={installingBundledId === bundledSkill.id}
                onClick={() => void installBundledSkill(bundledSkill, { skipConfirmation: true })}
                className="font-medium underline underline-offset-2 hover:no-underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                {installingBundled ? t('Retrying…') : t('Retry')}
              </button>
            </p>
          ) : null}
          {marketplaceFailure && marketplaceSkill ? (
            <p
              role="alert"
              data-testid={`marketplace-error-${marketplaceSkill.id}`}
              className="relative z-20 mt-1 flex flex-wrap items-center gap-2 text-xs leading-4 text-danger-000"
            >
              <span>{marketplaceFailure.message}</span>
              {marketplaceFailure.retryable ? (
                <button
                  type="button"
                  data-testid={`retry-marketplace-skill-${marketplaceSkill.id}`}
                  disabled={installingMarketplaceId === marketplaceSkill.id}
                  onClick={() =>
                    void installMarketplaceSkill(marketplaceSkill, { skipConfirmation: true })
                  }
                  className="font-medium underline underline-offset-2 hover:no-underline disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {installingMarketplace ? t('Retrying…') : t('Retry')}
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
      </article>
    )
  }

  // Typing only changes the flat filtered catalog. Every package-level derivation below is
  // rebuilt from the same immutable base catalog instead of rescanning it on each render.
  const packageView = useMemo(() => {
    if (kind !== 'skills') return undefined
    const installedIds = new Set(
      baseSkillCatalog
        .filter((item) => item.kind === 'installed')
        .map((item) => somaSkillCatalogIdentity(item))
    )
    const normalizedQuery = query.trim().toLowerCase()
    const visibleIdentities = new Set(skillCatalog.map((item) => somaSkillCatalogIdentity(item)))
    const groupRows = skillGroups
      .map((group) => {
        const items = group.skillIds
          .map((id) => skillItemByIdentity.get(canonicalSomaSkillId(id)))
          .filter((item): item is SomaSkillCatalogItem => item !== undefined)
        const filtered = normalizedQuery
          ? items.filter((item) => visibleIdentities.has(somaSkillCatalogIdentity(item)))
          : items
        return { group, items, filtered }
      })
      .filter((row) => {
        if (skillBrowseMode === 'installed') {
          return row.items.some((item) => installedIds.has(somaSkillCatalogIdentity(item)))
        }
        return !normalizedQuery || row.filtered.length > 0
      })
    const preinstalledItems = SOMA_PREINSTALLED_NAVIGATION.skillIds
      .map((id) => skillItemByIdentity.get(canonicalSomaSkillId(id)))
      .filter((item): item is SomaSkillCatalogItem => item !== undefined)
      .filter((item) => installedIds.has(somaSkillCatalogIdentity(item)))
    // Personal Skills are user content, not an official package. Keep them visible above the
    // package list so they never disappear when the page moves to the package-only standard.
    const packagedIdentities = skillGroupIdBySkillId
    const personalItems = baseSkillCatalog.filter(
      (item) =>
        item.kind === 'installed' &&
        item.skill.source === 'personal' &&
        visibleIdentities.has(somaSkillCatalogIdentity(item))
    )
    // Skills installed before the package migration may not belong to the current package catalog.
    // They must stay reachable instead of silently vanishing from the package-only catalog.
    const orphanItems = baseSkillCatalog.filter((item) => {
      if (item.kind !== 'installed' || item.skill.source === 'personal') return false
      if (!visibleIdentities.has(somaSkillCatalogIdentity(item))) return false
      return !packagedIdentities.has(somaSkillCatalogIdentity(item))
    })
    // A signed marketplace can publish a Skill before a desktop release assigns it to a package.
    // Keep it visible and installable instead of hiding it behind the package-only catalog.
    const unassignedMarketplaceItems = baseSkillCatalog.filter(
      (item) =>
        item.kind === 'marketplace' &&
        visibleIdentities.has(somaSkillCatalogIdentity(item)) &&
        !packagedIdentities.has(somaSkillCatalogIdentity(item))
    )
    return {
      installedIds,
      groupRows,
      preinstalledItems,
      personalItems,
      orphanItems,
      unassignedMarketplaceItems,
      normalizedQuery
    }
  }, [
    baseSkillCatalog,
    kind,
    query,
    skillBrowseMode,
    skillCatalog,
    skillGroupIdBySkillId,
    skillGroups,
    skillItemByIdentity
  ])

  const renderPackageOverview = (): React.JSX.Element => {
    const orphanCount = packageView?.orphanItems.length ?? 0
    const orphanInstalledCount =
      packageView?.orphanItems.filter((item) =>
        installedSkillIdSet.has(somaSkillCatalogIdentity(item))
      ).length ?? 0
    const unassignedCount = packageView?.unassignedMarketplaceItems.length ?? 0
    const otherSkillsTotal = orphanCount + unassignedCount
    return (
      <SomaSkillDomainOverview
        groups={skillGroups}
        preinstalled={SOMA_PREINSTALLED_NAVIGATION}
        installedSkillIds={installedSkillIds}
        installableSkillIds={installableSkillIds}
        unavailableSkillIds={unavailableSkillIds}
        installingGroupId={
          installingGroupKey?.startsWith('skill-group:')
            ? installingGroupKey.slice('skill-group:'.length)
            : undefined
        }
        groupInstallProgress={
          skillGroupInstallProgress
            ? {
                completed: skillGroupInstallProgress.completed,
                total: skillGroupInstallProgress.total
              }
            : undefined
        }
        onOpenGroup={openSkillGroup}
        onOpenPreinstalled={openPreinstalledSkills}
        onInstallGroup={(groupId) => void installSkillGroup(groupId)}
        otherSkills={
          otherSkillsTotal > 0
            ? { total: otherSkillsTotal, installed: orphanInstalledCount }
            : undefined
        }
        onOpenOtherSkills={openOtherSkills}
      />
    )
  }

  const renderPackageComponents = (): React.JSX.Element => {
    const {
      installedIds,
      groupRows,
      preinstalledItems,
      personalItems,
      orphanItems,
      unassignedMarketplaceItems,
      normalizedQuery
    } = packageView!
    const rows =
      focusedPackageId === undefined
        ? groupRows
        : focusedPackageId === 'preinstalled'
          ? []
          : groupRows.filter((row) => row.group.id === focusedPackageId)
    const showingOtherSkills = focusedPackageId === SOMA_OTHER_SKILLS_GROUP_ID
    const expandedForQuery = normalizedQuery.length > 0

    const renderSkillGroup = ({
      groupKey,
      title,
      countLabel,
      items,
      testId,
      group,
      focused = false
    }: {
      groupKey: string
      title: string
      countLabel: string
      items: SomaSkillCatalogItem[]
      testId: string
      group?: SomaSkillGroupDefinition
      focused?: boolean
    }): React.JSX.Element => {
      const expanded = expandedForQuery || expandedPackageIds.has(groupKey)
      const visibleCount = expanded
        ? items.length
        : Math.min(VISIBLE_RESOURCE_GROUP_ITEMS, items.length)
      const visibleItems = items.slice(0, visibleCount)
      const remaining = items.length - visibleCount
      const installedInGroup = group
        ? group.skillIds.filter((skillId) => {
            const id = canonicalSomaSkillId(skillId)
            return installedIds.has(id) && !unavailableSkillIdSet.has(id)
          }).length
        : 0
      // Only catalog entries that the installer can actually resolve count as installable. Package
      // totals include preinstalled IDs that never appear in the catalog; using group.count here
      // showed an enabled "Install group" button for a package with nothing left to install.
      const groupMissing = group
        ? countMissingInstallableGroupSkills(group.skillIds, installableSkillIds, installedIds)
        : 0
      const groupUnavailable = group
        ? group.skillIds.filter((skillId) => {
            const id = canonicalSomaSkillId(skillId)
            return (
              unavailableSkillIdSet.has(id) ||
              (!installedIds.has(id) &&
                !installableSkillIdSet.has(id) &&
                !SOMA_PREINSTALLED_SKILL_ID_SET.has(id))
            )
          }).length
        : 0
      const groupInstalling = group ? installingGroupKey === `skill-group:${group.id}` : false
      return (
        <section
          key={groupKey}
          data-testid={testId}
          data-focused={focused ? 'true' : undefined}
          className="min-w-0"
        >
          {focused ? (
            <header className="mb-6 flex min-w-0 flex-col gap-3 border-b border-border-300/50 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <SomaSkillPackageIcon
                  packageId={group?.id ?? groupKey}
                  domainId={group ? presentSomaSkillGroupDomainId(group) : 'methods'}
                  className="size-8 shrink-0"
                />
                <div className="min-w-0">
                  <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.02em] text-text-000">
                    {title}
                  </h2>
                  <p className="mt-1 text-[12px] leading-4 tabular-nums text-text-000/45">
                    {group ? `${countLabel} · ${t('Installed')} ${installedInGroup}` : countLabel}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {group && groupMissing > 0 ? (
                  <button
                    type="button"
                    data-testid={`skill-components-install-${group.id}`}
                    disabled={installingGroupKey !== undefined}
                    onClick={() => void installSkillGroup(group.id)}
                    className={resourceBulkActionClassName}
                  >
                    {groupInstalling ? (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="size-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {groupInstalling && skillGroupInstallProgress
                        ? `${skillGroupInstallProgress.completed}/${skillGroupInstallProgress.total}`
                        : t('Install group')}
                    </span>
                  </button>
                ) : group && groupUnavailable > 0 ? (
                  <span
                    data-testid={`skill-components-unavailable-${group.id}`}
                    className={resourceBulkUnavailableClassName}
                  >
                    {t('Unavailable')} {groupUnavailable}
                  </span>
                ) : group && installedInGroup > 0 ? (
                  <span
                    data-testid={`skill-components-installed-${group.id}`}
                    className={resourceBulkStatusClassName}
                  >
                    {t('Installed')}
                  </span>
                ) : null}
              </div>
            </header>
          ) : (
            <div className="mb-3 flex min-w-0 items-end justify-between gap-4 border-b border-border-300/45 pb-2.5">
              <div className="min-w-0">
                <h3 className="min-w-0 truncate text-[14.5px] font-semibold leading-5 tracking-[-0.016em] text-text-000">
                  {title}
                </h3>
              </div>
              <span className="shrink-0 text-[12px] font-medium tabular-nums text-text-000/52">
                {countLabel}
              </span>
            </div>
          )}
          {items.length === 0 ? (
            <p className="py-6 text-[12.5px] text-text-300">
              {t('No installed Skills in this package yet.')}
            </p>
          ) : (
            <div className={resourceCardGridClassName}>
              {visibleItems.map((item) => renderSkillCard(item))}
            </div>
          )}
          {items.length > VISIBLE_RESOURCE_GROUP_ITEMS ? (
            <div className="mt-3 flex min-h-10 min-w-0 items-center justify-between gap-4">
              <span className="text-[12px] font-semibold tabular-nums text-text-000/70">
                {t('{{value}} Skills', { value: remaining > 0 ? remaining : items.length })}
              </span>
              <button
                type="button"
                aria-expanded={expanded}
                data-testid={`skill-components-toggle-${groupKey}`}
                onClick={() => togglePackageExpanded(groupKey)}
                className={detailUtilityButtonClassName}
              >
                {remaining > 0 ? t('Show all') : t('Show less')}
              </button>
            </div>
          ) : null}
        </section>
      )
    }

    return (
      <div data-testid="skill-components-view" className="scroll-mt-16 space-y-10">
        {focusedPackageId ? (
          <div className="min-w-0">
            <button
              type="button"
              data-testid="skill-components-back"
              onClick={() => selectSkillBrowseMode('packages')}
              className="-ml-2 inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[12px] font-semibold text-text-000/65 transition-colors hover:bg-bg-200/60 hover:text-text-000 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              {t('Back to skill groups')}
            </button>
          </div>
        ) : null}

        {focusedPackageId === 'preinstalled'
          ? renderSkillGroup({
              groupKey: 'preinstalled',
              title: t('Core preinstalled'),
              countLabel: t('{{value}} Skills', { value: preinstalledItems.length }),
              items: preinstalledItems,
              testId: 'skill-components-preinstalled',
              focused: true
            })
          : null}

        {focusedPackageId === undefined && personalItems.length > 0
          ? renderSkillGroup({
              groupKey: 'skill-personal',
              title: t('My skills'),
              countLabel: t('{{value}} Skills', { value: personalItems.length }),
              items: personalItems,
              testId: 'skill-personal-group'
            })
          : null}

        {(focusedPackageId === undefined || showingOtherSkills) && orphanItems.length > 0
          ? renderSkillGroup({
              groupKey: 'skill-orphan',
              title: t('Other installed Skills'),
              countLabel: t('{{value}} Skills', { value: orphanItems.length }),
              items: orphanItems,
              testId: 'skill-orphan-group'
            })
          : null}

        {(focusedPackageId === undefined || showingOtherSkills) &&
        unassignedMarketplaceItems.length > 0
          ? renderSkillGroup({
              groupKey: 'skill-unassigned',
              title: t('Other Skills'),
              countLabel: t('{{value}} Skills', { value: unassignedMarketplaceItems.length }),
              items: unassignedMarketplaceItems,
              testId: 'skill-unassigned-group'
            })
          : null}

        {rows.length === 0 &&
        personalItems.length === 0 &&
        orphanItems.length === 0 &&
        unassignedMarketplaceItems.length === 0 ? (
          <div className="border-y border-border-300/60 py-16 text-center text-[13px] text-text-300">
            {t('No Skills match this search.')}
          </div>
        ) : null}

        {rows.map(({ group, items, filtered }) => {
          const visibleItems =
            skillBrowseMode === 'installed'
              ? items.filter((item) => installedIds.has(somaSkillCatalogIdentity(item)))
              : filtered
          return renderSkillGroup({
            groupKey: group.id,
            title: group.name,
            countLabel: t('{{value}} Skills', { value: visibleItems.length }),
            items: visibleItems,
            testId: `skill-components-package-${group.id}`,
            group,
            focused: focusedPackageId === group.id
          })
        })}
      </div>
    )
  }

  const renderConnectorCard = (item: SomaConnectorCatalogItem): React.JSX.Element => {
    const key = item.key
    const isBuiltin = item.kind === 'builtin'
    const connector = item.kind === 'builtin' ? item.connector : undefined
    const server = item.kind === 'custom-mcp' ? item.server : undefined
    const detailsOpen = detailsKey === key
    const enabled = isSomaConnectorCatalogItemConfiguredEnabled(item)
    const availabilityStatus =
      server && enabled
        ? server.availability === 'unauthenticated'
          ? t('Needs authentication')
          : server.availability === 'credential_unavailable'
            ? t('Credential unavailable')
            : server.availability === 'unavailable'
              ? t('Unavailable')
              : server.checking
                ? t('Checking availability')
                : undefined
        : undefined
    const status = availabilityStatus ?? (enabled ? t('Enabled') : t('Disabled'))
    const path = presentSomaConnectorCatalogPath(item)
    const domainId = path.domainId
    const name = presentSomaConnectorCatalogName(item)
    const connectorDescription = presentSomaConnectorCatalogDescription(item)
    return (
      <article
        key={key}
        data-testid={
          connector
            ? `resource-connector-${connector.id}`
            : `resource-custom-connector-${server?.id}`
        }
        data-soma-resource-card="true"
        data-resource-kind="connector"
        data-resource-domain={domainId}
        className={resourceCardClassName}
      >
        <button
          type="button"
          aria-expanded={detailsOpen}
          aria-label={name}
          data-testid={
            connector
              ? `details-connector-${connector.id}`
              : `details-custom-connector-${server?.id}`
          }
          onClick={(event) => toggleDetails(key, event.currentTarget)}
          title={t('Details')}
          className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:bg-bg-100/65 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/35"
        />
        <div className={resourceCardBodyClassName}>
          <SomaResourceIdentity
            id={connector?.id ?? 'custom-mcp'}
            name={name}
            kind={isBuiltin ? 'connector' : 'custom-mcp'}
            domainId={domainId}
            subjectId={path.subjectId}
            size="md"
            className="mt-0.5 size-9 shrink-0 rounded-[9px]"
          />
          <div className={resourceCardTextClassName}>
            <div className={resourceCardTitleRowClassName}>
              <h4 className={resourceCardTitleClassName} title={name}>
                {name}
              </h4>
              <span
                data-testid={
                  connector
                    ? 'connector-status-' + connector.id
                    : 'custom-connector-status-' + server?.id
                }
                className={
                  availabilityStatus
                    ? compactWarningTagClassName
                    : enabled
                      ? compactEnabledTagClassName
                      : compactWarningTagClassName
                }
                title={status}
              >
                <span className="truncate">{status}</span>
              </span>
            </div>
            <p className={resourceCardDescriptionClassName}>{connectorDescription}</p>
            <div className={resourceCardMetaClassName}>
              <span className="truncate">{path.domainLabel}</span>
              {path.subjectLabel && path.subjectLabel !== path.domainLabel ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{path.subjectLabel}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </article>
    )
  }

  const renderDatabaseSourceCard = (source: SomaDatabaseSource): React.JSX.Element => {
    const key = `database-source:${source.id}`
    const accessPathLabel = presentDatabaseSourceAccessPathLabel(source, language)
    const availabilityLabel = databaseSourceAvailabilityLabel(source)
    const displayName = presentDatabaseSourceName(source, language)
    const description =
      source.englishName && source.englishName !== displayName ? source.englishName : undefined
    const metadataLine = presentDatabaseSourceMetadataLine(source, language)
    const verificationDate = presentDatabaseSourceVerificationDate(source, language)
    const cardMetadata = [
      metadataLine,
      verificationDate ? `${t('Last verified')} ${verificationDate}` : ''
    ]
      .filter(Boolean)
      .join(' · ')
    const connector = presentDatabaseSourceConnector(source, language)
    const accessIsDirect = connector
      ? enabledConnectorIds.has(connector.id)
      : source.accessPath === 'browser'
    return (
      <article
        key={key}
        data-testid={`database-source-${source.id}`}
        data-soma-resource-card="true"
        data-resource-kind="database-source"
        data-resource-domain={source.category}
        data-access-state={source.accessState}
        className={resourceCardClassName}
      >
        <button
          type="button"
          aria-expanded={detailsKey === key}
          aria-label={displayName}
          data-testid={`details-database-source-${source.id}`}
          onClick={(event) => toggleDetails(key, event.currentTarget)}
          title={t('Details')}
          className="absolute inset-0 z-10 rounded-[inherit] outline-none focus-visible:bg-bg-100/65 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/35"
        />
        <div className={resourceCardBodyClassName}>
          <SomaDatabaseSourceIdentity
            id={source.id}
            name={source.name}
            monogram={source.monogram}
            domainId={source.category}
            size="md"
            className="mt-0.5 size-9 shrink-0 rounded-[9px]"
          />
          <div className={resourceCardTextClassName}>
            <div className={resourceCardTitleRowClassName}>
              <h4 className={resourceCardTitleClassName} title={displayName}>
                {displayName}
              </h4>
              <span
                data-testid={'database-access-path-' + source.id}
                data-access-path={source.accessPath}
                className={accessIsDirect ? compactEnabledTagClassName : compactWarningTagClassName}
                title={connector ? connector.label : accessPathLabel}
              >
                <span className="truncate">{availabilityLabel}</span>
              </span>
            </div>
            {description ? <p className={resourceCardDescriptionClassName}>{description}</p> : null}
            {cardMetadata ? (
              <div className={resourceCardMetaClassName}>
                <span className="truncate">{cardMetadata}</span>
              </div>
            ) : null}
          </div>
        </div>
      </article>
    )
  }

  const renderResourceLibraryGroup = (group: SomaResourceLibraryGroup): React.JSX.Element => {
    const expanded = query.trim().length > 0 || expandedResourceGroupIds.has(group.id)
    const visibleCount = expanded
      ? group.items.length
      : Math.min(VISIBLE_RESOURCE_GROUP_ITEMS, group.items.length)
    const remaining = group.items.length - visibleCount
    const connectorItems = group.kind === 'connector' ? group.items : []
    const directRouteCount =
      group.kind === 'database'
        ? group.items.filter((source) => hasSomaDatabaseDirectRoute(source)).length
        : 0
    const enableCount = connectorItems.filter(
      (item) => !isSomaConnectorCatalogItemConfiguredEnabled(item)
    ).length
    const groupInstalling = installingGroupKey === `connector-group:${group.id}`
    return (
      <section
        key={group.id}
        data-testid={`resource-library-group-${group.id}`}
        className="min-w-0"
      >
        <div className="mb-3 flex min-w-0 items-center justify-between gap-4 border-b border-border-300/45 pb-2.5">
          <h3 className="min-w-0 truncate text-[16px] font-semibold leading-6 tracking-[-0.018em] text-text-000">
            {group.label}
          </h3>
          <div className="ml-auto flex shrink-0 items-center gap-3">
            <span className="text-[12px] tabular-nums text-text-000/45">
              {t('{{value}} resources', { value: group.items.length })}
            </span>
            {directRouteCount > 0 ? (
              <span className="text-xs tabular-nums text-text-000/38">
                {t('{{count}} direct routes', {
                  count: directRouteCount,
                  defaultValue_one: '{{count}} direct route'
                })}
              </span>
            ) : null}
            {enableCount > 0 ? (
              <button
                type="button"
                data-testid={`connector-group-enable-${group.id}`}
                disabled={installingGroupKey !== undefined}
                onClick={() => void enableConnectorGroup(group.id)}
                aria-label={groupInstalling ? t('Enabling…') : t('Enable group')}
                title={groupInstalling ? t('Enabling…') : t('Enable group')}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[5px] px-1.5 text-[12px] font-medium tabular-nums text-text-000/55 transition-colors hover:bg-bg-200/60 hover:text-text-000 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {groupInstalling ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="size-3.5" aria-hidden="true" />
                )}
                <span>{groupInstalling ? t('Enabling…') : t('Enable group')}</span>
              </button>
            ) : null}
          </div>
        </div>
        <div data-testid={`resource-card-grid-${group.id}`} className={resourceCardGridClassName}>
          {group.kind === 'connector'
            ? group.items.slice(0, visibleCount).map(renderConnectorCard)
            : group.items.slice(0, visibleCount).map(renderDatabaseSourceCard)}
        </div>
        {group.items.length > VISIBLE_RESOURCE_GROUP_ITEMS ? (
          <div className="mt-3 flex min-h-8 min-w-0 items-center justify-end">
            <button
              type="button"
              aria-expanded={expanded}
              data-testid={`resource-group-toggle-${group.id}`}
              onClick={() => toggleResourceGroupExpanded(group.id)}
              className="inline-flex h-8 items-center text-[12px] font-medium text-text-000/55 transition-colors hover:text-text-000"
            >
              {remaining > 0 ? t('Show remaining {{count}}', { count: remaining }) : t('Show less')}
            </button>
          </div>
        ) : null}
      </section>
    )
  }

  const renderSkillDetails = (item: SomaSkillCatalogItem): React.JSX.Element => {
    const skill = item.skill
    const installedSkill = item.kind === 'installed' ? item.skill : undefined
    const bundledSkill = item.kind === 'bundled' ? item.skill : undefined
    const marketplaceSkill = item.kind === 'marketplace' ? item.skill : undefined
    const metadata = installedSkill
      ? presentSomaInstalledSkillMetadata(installedSkill)
      : bundledSkill
        ? presentSomaSkillMetadataById(bundledSkill.id)
        : undefined
    const fullDetail =
      installedSkill && skillDetail?.id === installedSkill.id ? skillDetail : undefined
    const presentedBody = fullDetail
      ? projectSomaSkillDocumentForDisplay(fullDetail.body)
      : undefined
    const installedMarketplaceDetails =
      item.kind === 'installed'
        ? (item.marketplaceSkill ?? findSomaMarketplaceSkill(item.skill, marketplaceSkills))
        : undefined
    const skillFields = presentSomaSkillFields(item)
    const description = presentSkillDescription(item)
    const examples = skillFields?.examples ?? []
    const allowedTools = skillFields?.allowedTools ?? []
    const overview = sanitizeSomaProductText(
      marketplaceSkill?.overview ?? installedMarketplaceDetails?.overview ?? ''
    ).trim()
    const requirementItems = marketplaceSkill
      ? marketplaceSkill.requirements.map(sanitizeSomaProductText).filter(Boolean)
      : (metadata?.requirements ?? installedMarketplaceDetails?.requirements ?? [])
    const overviewParagraphs = overview
      .split(/\n\s*\n/u)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
    const scope = presentSomaSkillApplicability(
      marketplaceSkill?.scope ?? installedMarketplaceDetails?.scope ?? metadata?.riskNote ?? ''
    )
    const openingNarrative = presentedBody ? skillOpeningNarrative(presentedBody) : undefined
    const narrative = presentBalancedSkillNarrative([
      description,
      ...overviewParagraphs,
      openingNarrative ?? ''
    ])
    const publisher = (installedSkill?.author ?? '').trim()
    const updatedAt = installedSkill?.updatedAt ? Date.parse(installedSkill.updatedAt) : Number.NaN
    const packageFiles = fullDetail?.packageFiles ?? []
    const packageBytes = packageFiles.reduce((total, file) => total + file.sizeBytes, 0)
    // Catalog-only facts (license, source repository) stay off the pre-install detail page; the
    // product shows what the Skill does and what it needs, not its supply-chain internals.
    const license = (installedSkill?.license ?? '').trim()
    const detailFacts: Array<[string, string]> = []
    if (publisher) detailFacts.push([t('Skill publisher'), publisher])
    if (Number.isFinite(updatedAt))
      detailFacts.push([
        t('Updated'),
        new Intl.DateTimeFormat(language, {
          year: 'numeric',
          month: 'short',
          day: 'numeric'
        }).format(updatedAt)
      ])
    if (packageFiles.length > 0) detailFacts.push([t('Files'), String(packageFiles.length)])
    if (packageBytes > 0) detailFacts.push([t('Size'), formatBytes(packageBytes)])
    if (license) detailFacts.push([t('License'), license])

    return (
      <div
        data-testid={
          bundledSkill
            ? `bundled-skill-details-${bundledSkill.id}`
            : marketplaceSkill
              ? `marketplace-skill-details-${marketplaceSkill.id}`
              : `skill-details-${skill.id}`
        }
        className="text-[13.5px] leading-[22px] text-text-200"
      >
        <section className="min-w-0">
          <h2 className={detailSectionTitleClassName}>{t('What it does')}</h2>
          <p
            data-testid={`skill-description-${skill.id}`}
            className="mt-4 max-w-[680px] text-[14px] leading-[26px] text-text-000/78"
          >
            {narrative}
          </p>
        </section>

        {examples.length > 0 ? (
          <section
            data-testid={`skill-examples-${skill.id}`}
            className="mt-10 min-w-0 border-t border-border-300/45 pt-7"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className={detailSectionTitleClassName}>{t('Examples')}</h2>
              <p className="max-w-[38ch] text-right text-[12px] leading-5 text-text-000/45">
                {t('Click an example to start a new study.')}
              </p>
            </div>
            <div className="mt-4 grid max-w-[680px] gap-2 sm:grid-cols-2">
              {examples.map((example, index) => (
                <button
                  key={example}
                  type="button"
                  data-testid={`skill-example-${skill.id}-${index}`}
                  onClick={() => startSkillExampleResearch(item, example)}
                  className="group flex items-start justify-between gap-3 rounded-lg border border-border-300/60 px-3 py-2 text-left text-[13px] leading-5 text-text-000/80 transition-colors hover:bg-bg-200/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                >
                  <span>{example}</span>
                  <ArrowUpRight
                    className="mt-0.5 size-3.5 shrink-0 text-text-000/30 transition-colors group-hover:text-text-000/70"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {scope ? (
          <section className="mt-10 min-w-0 border-t border-border-300/45 pt-7">
            <h2 className={detailSectionTitleClassName}>{t('Limits and applicability')}</h2>
            <p className="mt-3 max-w-[680px] text-[13.5px] leading-[24px] text-text-000/68">
              {scope}
            </p>
          </section>
        ) : null}

        <section className="mt-12 min-w-0 border-t border-border-300/45 pt-7">
          <h2 className={detailSectionTitleClassName}>{t('Requirements')}</h2>
          {requirementItems.length > 0 ? (
            <ul className="mt-2 max-w-[680px] divide-y divide-border-300/35">
              {requirementItems.map((requirement) => (
                <li
                  key={requirement}
                  className="min-w-0 py-3 text-[13.5px] leading-[24px] text-text-000/70"
                >
                  <span>{requirement}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 max-w-[680px] text-[13.5px] leading-[24px] text-text-000/45">
              {t('No additional runtime requirements are declared.')}
            </p>
          )}
        </section>

        {allowedTools.length > 0 ? (
          <section
            data-testid={`skill-allowed-tools-${skill.id}`}
            className="mt-12 min-w-0 border-t border-border-300/45 pt-7"
          >
            <h2 className={detailSectionTitleClassName}>{t('Available tools')}</h2>
            <ul className="mt-3 flex max-w-[680px] flex-wrap gap-2">
              {allowedTools.map((tool) => (
                <li key={tool}>
                  <code className="inline-flex rounded-md border border-border-300/50 bg-bg-200/35 px-2 py-1 text-[12px] leading-4 text-text-000/70">
                    {tool}
                  </code>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {detailFacts.length > 0 ? (
          <section className="mt-12 min-w-0 border-t border-border-300/45 pt-7">
            <h2 className={detailSectionTitleClassName}>{t('Details')}</h2>
            <dl className="mt-2 grid min-w-0 gap-x-10 sm:grid-cols-2">
              {detailFacts.map(([label, value]) => (
                <div
                  key={label}
                  className="flex min-w-0 gap-4 border-b border-border-300/30 py-2.5 text-[13px] leading-6 last:border-b-0"
                >
                  <dt className="w-24 shrink-0 text-text-000/45">{label}</dt>
                  <dd className="min-w-0 text-text-000/78 [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
      </div>
    )
  }

  const renderConnectorDetails = (item: SomaConnectorCatalogItem): React.JSX.Element => {
    const connector = item.kind === 'builtin' ? item.connector : undefined
    const server = item.kind === 'custom-mcp' ? item.server : undefined
    const enabled = isSomaConnectorCatalogItemConfiguredEnabled(item)
    const pending = pendingId === item.key
    const credentialFacts: Array<[string, string]> = connector?.requiresNcbi
      ? [
          [
            t('NCBI API key'),
            ncbiCredentials.hasApiKey ? t('API key configured') : t('Not configured')
          ]
        ]
      : []
    const detailTools =
      connector && connectorDetail?.id === connector.id ? connectorDetail.tools : undefined
    const renderTool = (tool: NonNullable<typeof detailTools>[number]): React.JSX.Element => (
      <div
        key={tool.id}
        className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[184px_minmax(0,1fr)] sm:gap-6"
      >
        <code className="whitespace-nowrap text-[12px] leading-5 text-text-100">{tool.method}</code>
        <p className="text-[13.5px] leading-5 text-text-300">{tool.description}</p>
      </div>
    )

    return (
      <div
        data-testid={
          connector ? `connector-details-${connector.id}` : `custom-connector-details-${server?.id}`
        }
        className="text-[13.5px] leading-[22px] text-text-200"
      >
        {connector ? (
          <>
            <section>
              <h2 className={detailSectionTitleClassName}>{t('Sources')}</h2>
              <p className="mt-3 border-t border-border-300/60 pt-3 text-[13.5px] leading-6 text-text-100">
                {connector.sources.join(' / ')}
              </p>
            </section>

            {credentialFacts.length > 0 ? (
              <section className="mt-7 border-t border-border-300/60 pt-5">
                <h2 className={detailSectionTitleClassName}>{t('Credentials')}</h2>
                <dl className="mt-2 divide-y divide-border-300/40">
                  {credentialFacts.map(([label, value]) => (
                    <div key={label} className={detailFactRowClassName}>
                      <dt className={detailFactLabelClassName}>{label}</dt>
                      <dd className="text-[13.5px] text-text-100">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-[12.5px] leading-5 text-text-300">
                  {t(
                    'This Connector needs an NCBI account or API Key. Soma asks for the credential when the connection is used.'
                  )}
                </p>
              </section>
            ) : null}

            <section className="mt-7 border-t border-border-300/60 pt-5">
              <h2 className={detailSectionTitleClassName}>{t('Tools')}</h2>
              {connectorDetailLoading ? (
                <div className="mt-3 flex items-center gap-1.5 text-[12.5px] text-text-300">
                  <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                  {t('Loading…')}
                </div>
              ) : detailTools && detailTools.length > 0 ? (
                <div className="mt-3 divide-y divide-border-300/50 border-t border-border-300/60">
                  {detailTools.slice(0, 4).map(renderTool)}
                  {detailTools.length > 4 ? (
                    <details className="group pt-2 text-xs text-text-300">
                      <summary className="cursor-pointer list-none select-none py-1 font-medium text-text-200 outline-none hover:text-text-000">
                        {t('Show all')} · {detailTools.length}
                      </summary>
                      <div className="divide-y divide-border-300/50">
                        {detailTools.slice(4).map(renderTool)}
                      </div>
                    </details>
                  ) : null}
                </div>
              ) : null}
            </section>

            <section className="mt-7 border-t border-border-300/60 pt-5">
              <h2 className={detailSectionTitleClassName}>{t('Permissions')}</h2>
              <p className="text-[12.5px] leading-5 text-text-200">
                {t('Tool approval: {{approval}}', {
                  approval: connector.autoAllow
                    ? t('Routine approvals are skipped under the current configuration.')
                    : t(
                        "Approval follows each tool's policy; only tools set to Ask prompt when no remembered grant exists."
                      )
                })}
              </p>
              <p className="mt-2 text-[12.5px] leading-5 text-text-300">
                {t(
                  'Enabling only allows Agent calls. It does not mean authorization or external service connection testing has passed.'
                )}
              </p>
            </section>
          </>
        ) : server ? (
          <dl className="divide-y divide-border-300/50 border-y border-border-300/60">
            <div className={detailFactRowClassName}>
              <dt className={detailFactLabelClassName}>{t('Transport')}</dt>
              <dd className="text-[13.5px] text-text-100">{server.transport}</dd>
            </div>
            {server.availability ? (
              <div className={detailFactRowClassName}>
                <dt className={detailFactLabelClassName}>{t('Availability')}</dt>
                <dd className="text-[13.5px] leading-[22px] text-text-100">
                  {t('Unavailable reason: {{value}}', {
                    value:
                      server.availability === 'unauthenticated'
                        ? t('Authentication is required before this Connector can run.')
                        : server.availability === 'credential_unavailable'
                          ? t('The stored credential is no longer available.')
                          : t('The configured service is unavailable in the current environment.')
                  })}
                </dd>
              </div>
            ) : null}
            <p className="py-3.5 text-[12.5px] leading-5 text-text-300">
              {t(
                'Custom MCP credentials are write-only. Soma shows configuration names but never exposes secret values.'
              )}
            </p>
          </dl>
        ) : null}
        <div className="mt-7 flex items-center justify-between gap-3 border-t border-border-300/60 pt-5">
          <span className="text-[12.5px] text-text-100">
            {t('Status')}: {enabled ? t('Enabled') : t('Disabled')}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => void toggleConnector(item)}
          >
            {pending ? t('Updating…') : enabled ? t('Disable') : t('Enable')}
          </Button>
        </div>
      </div>
    )
  }

  const renderDatabaseSourceDetails = (source: SomaDatabaseSource): React.JSX.Element => {
    const accessHint = presentDatabaseSourceAccessHint(source, language)
    const accessLabel = presentDatabaseSourceAccessLabel(source, language)
    const introduction = presentDatabaseSourceIntroduction(source, language)
    const limitations = presentDatabaseSourceLimitations(source, language)
    const license = presentDatabaseSourceLicense(source, language)
    const credentialText = source.userAction.trim() || source.credentialStatus.trim()
    const rateLimitText = presentDatabaseSourceRateLimit(source, language)
    const connector = presentDatabaseSourceConnector(source, language)
    const accessFacts = (
      [
        [t('Soma connection'), connector ? connector.label : t('Official website only')],
        [t('Access method'), presentDatabaseSourceAccessMode(source, language)],
        [t('Credentials'), presentDatabaseSourceMetadataValue(credentialText, language)],
        [t('Data level'), presentDatabaseSourceMetadataValue(source.dataLevel, language)],
        [
          t('Format'),
          source.responseFormats
            .map((format) => presentDatabaseSourceMetadataValue(format, language))
            .filter(Boolean)
            .join(' / ')
        ],
        [t('Data volume'), presentDatabaseSourceMetadataValue(source.dataVolumeHint, language)],
        [t('Rate limit'), rateLimitText]
      ] as Array<[string, string]>
    ).filter(([, value]) => value.trim().length > 0)
    return (
      <div
        data-testid={`database-source-details-${source.id}`}
        data-access-state={source.accessState}
        className="text-[13.5px] leading-[22px] text-text-200"
      >
        <section className="min-w-0">
          <h2 className={detailSectionTitleClassName}>{t('Database introduction')}</h2>
          <div className="mt-4 grid max-w-[680px] gap-3 text-[14px] leading-[26px] text-text-000/78">
            {introduction.split(/\n\s*\n/u).map((paragraph, index) => (
              <p key={`${index}:${paragraph.slice(0, 24)}`}>{paragraph}</p>
            ))}
          </div>
        </section>

        <section className="mt-10 min-w-0 border-t border-border-300/45 pt-7">
          <h2 className={detailSectionTitleClassName}>{t('How to access')}</h2>
          <p className="mt-3 max-w-[680px] text-[13.5px] leading-[24px] text-text-000/68">
            <span className="font-medium text-text-000/85">{accessLabel}</span>
            {' · '}
            {accessHint}
          </p>
          {accessFacts.length > 0 ? (
            <dl className="mt-5 grid max-w-[680px] grid-cols-1 gap-x-8 gap-y-3 border-y border-border-300/40 py-4 sm:grid-cols-2">
              {accessFacts.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[12px] font-semibold leading-4 tracking-[0.035em] text-text-000/55">
                    {label}
                  </dt>
                  <dd className="mt-1 text-[13px] leading-5 text-text-000/72 [overflow-wrap:anywhere]">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px]">
            <a
              href={source.officialHome}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-w-0 items-center gap-1.5 font-medium text-text-100 transition-colors hover:text-text-000"
            >
              <ArrowUpRight className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
              <span className="truncate">{t('Visit website')}</span>
            </a>
            {source.officialDocs && source.officialDocs !== source.officialHome ? (
              <a
                href={source.officialDocs}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 font-medium text-text-100 transition-colors hover:text-text-000"
              >
                <ArrowUpRight className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
                <span className="truncate">{t('Documentation')}</span>
              </a>
            ) : null}
          </div>
        </section>

        {limitations.length > 0 ? (
          <section className="mt-10 min-w-0 border-t border-border-300/45 pt-7">
            <h2 className={detailSectionTitleClassName}>{t('Limits and applicability')}</h2>
            <ul className="mt-2 max-w-[680px] divide-y divide-border-300/35">
              {limitations.map((limitation) => (
                <li key={limitation} className="py-3 text-[13.5px] leading-[24px] text-text-000/68">
                  {limitation}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-10 min-w-0 border-t border-border-300/45 pt-7">
          <h2 className={detailSectionTitleClassName}>{t('License and usage terms')}</h2>
          <p className="mt-3 max-w-[680px] text-[13.5px] leading-[24px] text-text-000/68">
            {license.text}
          </p>
        </section>
      </div>
    )
  }

  const canExportSkills = typeof window.api?.settings?.exportSkill === 'function'

  const renderManagementActions = (): React.JSX.Element | null => {
    if (!detailsItem) return null

    if (detailsItem.kind === 'skill' && detailsItem.item.kind === 'installed') {
      const skillItem = detailsItem.item
      const skill = skillItem.skill
      if (skill.available === false) return null
      const personal = skill.source === 'personal'
      const deletableSkill: SkillView & { source: 'imported' | 'personal' } = {
        ...skill,
        source: skill.source === 'personal' ? 'personal' : 'imported'
      }
      const name = presentSomaSkillCatalogName(skillItem)
      const exportState = skillExportState?.id === skill.id ? skillExportState : undefined
      const exporting = exportState?.status === 'working'
      return (
        <>
          {personal ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`resource-edit-skill-${skill.id}`}
              onClick={() => setAuthoringRequest({ kind: 'skill-edit', skillId: skill.id })}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              {t('Edit')}
            </Button>
          ) : null}
          {personal && canExportSkills ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`resource-export-skill-${skill.id}`}
              disabled={exporting}
              onClick={() => void exportInstalledSkill(skill, name)}
            >
              <Download className="size-3.5" aria-hidden="true" />
              {exporting ? t('Exporting…') : t('Export')}
            </Button>
          ) : null}
          {/* Preinstalled Skills ship with Soma and are restored on update; offering Uninstall
              would only produce a guaranteed failure. */}
          {skill.source !== 'featured' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`resource-delete-skill-${skill.id}`}
              onClick={() =>
                setAuthoringRequest({
                  kind: 'skill-delete',
                  skill: deletableSkill,
                  displayName: name
                })
              }
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {personal ? t('Delete') : t('Uninstall')}
            </Button>
          ) : null}
          {personal && exportState && exportState.status !== 'working' ? (
            <span
              role="status"
              data-testid="resource-export-status"
              className={cn(
                'text-xs',
                exportState.status === 'saved'
                  ? 'text-green-700 dark:text-green-300'
                  : 'text-danger-000'
              )}
            >
              {exportState.status === 'saved'
                ? t('Exported {{name}}.', { name: exportState.name })
                : t('Could not export this Skill.')}
            </span>
          ) : null}
        </>
      )
    }

    if (detailsItem.kind === 'connector' && detailsItem.item.kind === 'custom-mcp') {
      const server = detailsItem.item.server
      return (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={`resource-edit-connector-${server.id}`}
            onClick={() => setAuthoringRequest({ kind: 'connector-edit', server })}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            {t('Edit')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={`resource-export-connector-${server.id}`}
            onClick={() => setAuthoringRequest({ kind: 'connector-export', server })}
          >
            <Download className="size-3.5" aria-hidden="true" />
            {t('Export')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={`resource-delete-connector-${server.id}`}
            onClick={() => setAuthoringRequest({ kind: 'connector-delete', server })}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            {t('Delete')}
          </Button>
        </>
      )
    }

    return null
  }

  const renderResourcePageFrame = (content: React.ReactNode): React.JSX.Element => (
    <div className="flex min-h-full min-w-0 flex-col">
      {content}
      {installConfirmation}
    </div>
  )

  const renderDetailsPage = (): React.JSX.Element | null => {
    if (!detailsItem) return null
    const isSkill = detailsItem.kind === 'skill'
    const isDatabaseSource = detailsItem.kind === 'database-source'
    const databaseSource = isDatabaseSource ? detailsItem.item : undefined
    const item = isDatabaseSource ? undefined : detailsItem.item
    const path = databaseSource
      ? {
          domainId: databaseSource.category,
          domainLabel: t('Research databases'),
          subjectId: databaseSource.category,
          subjectLabel: presentDatabaseSourceCategoryLabel(
            databaseSource.category,
            language,
            databaseDomains
          ),
          directionId: databaseSource.adapterRoute,
          directionLabel: presentDatabaseSourceAccessLabel(databaseSource, language)
        }
      : isSkill
        ? presentSomaSkillCatalogPath(item as SomaSkillCatalogItem)
        : presentSomaConnectorCatalogPath(item as SomaConnectorCatalogItem)
    const name = databaseSource
      ? presentDatabaseSourceName(databaseSource, language)
      : isSkill
        ? presentSomaSkillCatalogName(item as SomaSkillCatalogItem)
        : presentSomaConnectorCatalogName(item as SomaConnectorCatalogItem)
    const description = databaseSource
      ? databaseSource.englishName
      : isSkill
        ? presentSkillDescription(item as SomaSkillCatalogItem)
        : presentSomaConnectorCatalogDescription(item as SomaConnectorCatalogItem)
    const skillItem = isSkill ? (item as SomaSkillCatalogItem) : undefined
    const primaryAction = databaseSource ? (
      <SomaDatabaseAccessAction
        source={databaseSource}
        status={databaseSourceActionStatus(databaseSource)}
        language={language}
        pending={pendingResearchKey === `database-source:${databaseSource.id}`}
        onUseResearch={() => void startDatabaseSourceResearch(databaseSource)}
      />
    ) : isSkill ? (
      (() => {
        const skillItem = item as SomaSkillCatalogItem
        const bundledSkill = skillItem.kind === 'bundled' ? skillItem.skill : undefined
        const marketplaceSkill = skillItem.kind === 'marketplace' ? skillItem.skill : undefined
        if (bundledSkill) {
          const installing = installingBundledId === bundledSkill.id
          return (
            <Button
              type="button"
              size="sm"
              data-testid={`sheet-install-bundled-skill-${bundledSkill.id}`}
              disabled={installing}
              onClick={() => void installBundledSkill(bundledSkill)}
            >
              {installing ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-3.5" aria-hidden="true" />
              )}
              {installing ? t('Installing…') : t('Install')}
            </Button>
          )
        }
        if (marketplaceSkill) {
          const installing = installingMarketplaceId === marketplaceSkill.id
          return (
            <Button
              type="button"
              size="sm"
              data-testid={`sheet-add-marketplace-skill-${marketplaceSkill.id}`}
              disabled={
                installing || marketplaceInstallUnavailable || marketplaceSkill.available === false
              }
              title={
                marketplaceSkill.available === false
                  ? t('This Skill is not currently available in the cloud catalog.')
                  : marketplaceInstallUnavailable
                    ? t('The resource service is unavailable.')
                    : undefined
              }
              onClick={() => void installMarketplaceSkill(marketplaceSkill)}
            >
              {installing ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-3.5" aria-hidden="true" />
              )}
              {installing
                ? t('Installing…')
                : marketplaceSkill.available === false
                  ? t('Unavailable')
                  : t('Install')}
            </Button>
          )
        }
        const installedSkill = skillItem.kind === 'installed' ? skillItem.skill : undefined
        const busy = installedSkill !== undefined && pendingId === `skill:${installedSkill.id}`
        const installation = installedSkill
          ? marketplaceInstallations[installedSkill.id]
          : undefined
        const catalogEntry = installedSkill
          ? findSomaMarketplaceSkill(installedSkill, marketplaceSkills)
          : undefined
        const updateAvailable =
          installation?.kind === 'installed' && installation.canUpdate && catalogEntry !== undefined
        return (
          <>
            {installedSkill &&
            updateAvailable &&
            installation?.kind === 'installed' &&
            catalogEntry ? (
              <Button
                type="button"
                size="sm"
                data-testid={`sheet-update-marketplace-skill-${installedSkill.id}`}
                disabled={installedSkill.available === false}
                onClick={() =>
                  void installMarketplaceSkill(catalogEntry, {
                    expectedVersion: installation.version
                  })
                }
              >
                {installingMarketplaceId === installedSkill.id ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-3.5" aria-hidden="true" />
                )}
                {t('Update to {{version}}', { version: catalogEntry.version })}
              </Button>
            ) : null}
            {installedSkill ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || installedSkill.available === false}
                onClick={() => void toggleSkill(installedSkill.id, !installedSkill.enabled)}
              >
                {busy ? t('Updating…') : installedSkill.enabled ? t('Disable') : t('Enable')}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              data-testid={`sheet-use-skill-${skillItem.skill.id}`}
              disabled={
                !installedSkill || installedSkill.available === false || !installedSkill.enabled
              }
              onClick={() => startSkillResearch(skillItem.skill.id)}
            >
              {t('For new research')}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          </>
        )
      })()
    ) : (
      (() => {
        const connectorItem = item as SomaConnectorCatalogItem
        const researchPending = pendingResearchKey === connectorItem.key
        return (
          <Button
            type="button"
            size="sm"
            data-testid="sheet-use-connector"
            disabled={researchPending}
            onClick={() => void startConnectorResearch(connectorItem)}
          >
            {researchPending ? t('Opening…') : t('For new research')}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Button>
        )
      })()
    )

    const backLabel = databaseSource
      ? t('Back to databases')
      : isSkill
        ? t('Back to skills')
        : t('Back to connectors')
    const categoryLabel = databaseSource
      ? presentDatabaseSourceCategoryLabel(databaseSource.category, language, databaseDomains)
      : isSkill
        ? presentDistinctResourcePath([path.domainLabel, path.subjectLabel])
        : presentDistinctResourcePath([path.domainLabel, path.subjectLabel])
    const scopeLabel = presentDistinctResourcePath([path.subjectLabel, path.directionLabel])
    const skillVersion =
      skillItem?.kind === 'marketplace'
        ? skillItem.skill.version
        : skillItem
          ? presentSkillVersion(skillItem.skill)
          : undefined
    const connectorItem =
      !databaseSource && !isSkill ? (item as SomaConnectorCatalogItem) : undefined
    const originLabel = databaseSource
      ? t('Data source')
      : skillItem
        ? skillOriginLabel(skillItem)
        : connectorItem?.kind === 'builtin'
          ? t('Included with Soma')
          : t('Custom')
    const statusLabel = databaseSource
      ? ''
      : skillItem
        ? skillItem.kind === 'installed'
          ? skillItem.skill.available === false
            ? `${t('Installed')} · ${t('Unavailable')}`
            : skillItem.skill.enabled
              ? `${t('Installed')} · ${t('Enabled')}`
              : isUsedByEnabledSpecialist(skillItem.skill.id)
                ? `${t('Installed')} · ${t('For specialist use')}`
                : `${t('Installed')} · ${t('Disabled')}`
          : skillItem.kind === 'marketplace' && skillItem.skill.available === false
            ? t('Unavailable')
            : t('Available')
        : connectorItem && isSomaConnectorCatalogItemConfiguredEnabled(connectorItem)
          ? t('Enabled')
          : t('Disabled')
    const databaseAccessLabel = databaseSource
      ? presentDatabaseSourceAccessLabel(databaseSource, language)
      : undefined
    const heroStatusLabel = databaseAccessLabel ?? statusLabel
    const heroStatusIsQuiet = databaseSource
      ? databaseSource.accessState !== 'direct'
      : isSkill
        ? (skillItem?.kind === 'installed' &&
            (!skillItem.skill.enabled || skillItem.skill.available === false)) ||
          (skillItem?.kind === 'marketplace' && skillItem.skill.available === false)
        : statusLabel === t('Disabled')
    const databaseSourceVerificationDate = databaseSource
      ? presentDatabaseSourceVerificationDate(databaseSource, language)
      : undefined
    // Skills and databases explain themselves through purpose, operating/access conditions and
    // limits. Internal catalog fields (origin, data level, source type) belong in audit data, not
    // on the product detail page. Connector details still need their routing facts.
    const overviewItems: Array<[string, string]> = databaseSource
      ? [
          [t('Research area'), categoryLabel],
          [t('Access method'), presentDatabaseSourceAccessPathLabel(databaseSource, language)],
          [
            t('Soma connection'),
            presentDatabaseSourceConnector(databaseSource, language)?.label ??
              t('Official website only')
          ],
          ...(databaseSourceVerificationDate
            ? ([[t('Last verified'), databaseSourceVerificationDate]] as Array<[string, string]>)
            : [])
        ]
      : isSkill
        ? []
        : [
            [t('Research area'), path.domainLabel],
            [t('Scope'), scopeLabel],
            [t('Origin'), originLabel],
            [t('Status'), statusLabel]
          ]
    const installError = isSkill
      ? (() => {
          const skillItem = item as SomaSkillCatalogItem
          if (skillItem.kind === 'bundled' && bundledError?.id === skillItem.skill.id) {
            return {
              testId: `bundled-error-${skillItem.skill.id}`,
              message: bundledError.message,
              retrying: installingBundledId === skillItem.skill.id,
              retry: () => void installBundledSkill(skillItem.skill, { skipConfirmation: true })
            }
          }
          if (skillItem.kind === 'marketplace' && marketplaceError?.id === skillItem.skill.id) {
            return {
              testId: `marketplace-error-${skillItem.skill.id}`,
              message: marketplaceError.message,
              retrying: installingMarketplaceId === skillItem.skill.id,
              retry: () => void installMarketplaceSkill(skillItem.skill, { skipConfirmation: true })
            }
          }
          return undefined
        })()
      : undefined

    return (
      <div
        data-testid="resource-detail-page"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1180px] px-5 pb-24 pt-3 outline-none sm:px-7 lg:px-8"
      >
        <div className={SOMA_DETAIL_COLUMN_CLASS}>
          <div className="flex min-h-8 min-w-0 items-center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="resource-detail-close"
              onClick={closeDetails}
              className={SOMA_DETAIL_BACK_BUTTON_CLASS}
            >
              <ArrowRight className="size-3.5 rotate-180" aria-hidden="true" />
              {backLabel}
            </Button>
          </div>

          <header className="pt-8">
            <div className="flex min-w-0 flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
              <div className="min-w-0 flex-1">
                <div className={SOMA_DETAIL_META_CLASS}>
                  <span className="min-w-0 truncate">{categoryLabel}</span>
                  {heroStatusLabel ? (
                    <>
                      <span aria-hidden="true" className="text-text-000/20">
                        ·
                      </span>
                      <span className={heroStatusIsQuiet ? undefined : 'text-primary/75'}>
                        {heroStatusLabel}
                      </span>
                    </>
                  ) : null}
                  {skillVersion ? (
                    <>
                      <span aria-hidden="true" className="text-text-000/20">
                        ·
                      </span>
                      <span className="shrink-0 tabular-nums">v{skillVersion}</span>
                    </>
                  ) : null}
                </div>
                <h1 className={SOMA_DETAIL_TITLE_CLASS}>{name}</h1>
                {!isSkill ? (
                  <p className={SOMA_DETAIL_SUMMARY_CLASS}>
                    {databaseSource
                      ? databaseSource.englishName &&
                        databaseSource.englishName !== databaseSource.name
                        ? databaseSource.englishName
                        : presentDatabaseSourceMetadataLine(databaseSource, language)
                      : description}
                  </p>
                ) : null}
              </div>
            </div>

            <div
              className={`${SOMA_DETAIL_ACTION_ROW_CLASS} [&_button:enabled]:cursor-pointer [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:[overflow-wrap:anywhere]`}
            >
              {renderManagementActions()}
              {primaryAction}
            </div>

            {overviewItems.length > 0 ? (
              <dl
                data-testid="resource-detail-overview"
                className={cn(
                  'mt-6 grid min-w-0 grid-cols-1 gap-x-8 gap-y-3 border-y border-border-300/50 py-4',
                  databaseSource || isSkill ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2'
                )}
              >
                {overviewItems.map(([label, value]) =>
                  value ? (
                    <div key={label} className="min-w-0">
                      <dt className="text-[12px] font-semibold leading-4 tracking-[0.035em] text-text-000/55">
                        {label}
                      </dt>
                      <dd
                        className="mt-1 min-w-0 text-[13px] leading-5 text-text-100 [overflow-wrap:anywhere]"
                        title={value}
                      >
                        {value}
                      </dd>
                    </div>
                  ) : null
                )}
              </dl>
            ) : null}
            {installError ? (
              <p
                data-testid={installError.testId}
                role="alert"
                className="mt-3 flex max-w-[620px] flex-wrap items-center gap-2 text-[12px] leading-[18px] text-danger-000"
              >
                <span>{installError.message}</span>
                {installError.retry ? (
                  <button
                    type="button"
                    data-testid={`${installError.testId}-retry`}
                    disabled={installError.retrying}
                    onClick={installError.retry}
                    className="font-medium underline underline-offset-2 hover:no-underline disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {installError.retrying ? t('Retrying…') : t('Retry')}
                  </button>
                ) : null}
              </p>
            ) : null}
          </header>

          <article className="mt-10 w-full min-w-0 border-t border-border-300/55 pt-8">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {databaseSource
                ? renderDatabaseSourceDetails(databaseSource)
                : isSkill
                  ? renderSkillDetails(item as SomaSkillCatalogItem)
                  : renderConnectorDetails(item as SomaConnectorCatalogItem)}
            </div>
          </article>
        </div>
      </div>
    )
  }

  const authoringKey = authoringRequest ? JSON.stringify(authoringRequest) : undefined

  if (authoringRequest) {
    return (
      <SomaPageShell scrollResetKey={authoringKey}>
        {renderResourcePageFrame(
          <SomaResourceAuthoring
            key={authoringKey}
            request={authoringRequest}
            onDone={finishAuthoring}
            onCancel={closeAuthoring}
            onReplace={setAuthoringRequest}
          />
        )}
      </SomaPageShell>
    )
  }

  if (detailsItem) {
    return (
      <SomaPageShell scrollResetKey={detailsKey}>
        {renderResourcePageFrame(renderDetailsPage())}
      </SomaPageShell>
    )
  }

  return (
    <SomaPageShell scrollResetKey={`${kind}:${skillBrowseMode}:${focusedPackageId ?? ''}:list`}>
      {renderResourcePageFrame(
        <div
          className={cn(
            '@container/resource mx-auto w-full min-w-0 px-5 pb-20 pt-6 sm:px-7 lg:px-8',
            'max-w-[1180px]'
          )}
        >
          <header className="flex min-w-0 flex-wrap items-start justify-between gap-4 border-b-0 pb-4">
            <div className="min-w-0">
              <h1 className={SOMA_PAGE_TITLE_CLASS}>
                {t(kind === 'skills' ? 'Research skills' : 'Research databases')}
              </h1>
              <p className={SOMA_PAGE_SUBTITLE_CLASS}>
                {kind === 'skills'
                  ? t('Browse Skills by research group, or search all Skills.')
                  : t(
                      'Browse research databases and connectors, then bring their evidence into a study.'
                    )}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                data-testid={kind === 'skills' ? 'resource-create-skill' : 'resource-add-connector'}
                onClick={() =>
                  setAuthoringRequest({
                    kind: kind === 'skills' ? 'skill-create' : 'connector-add'
                  })
                }
              >
                <Plus className="size-3.5" aria-hidden="true" />
                {t(kind === 'skills' ? 'Create skill' : 'Add connector')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid={
                  kind === 'skills' ? 'resource-import-skill' : 'resource-import-connector'
                }
                onClick={() =>
                  setAuthoringRequest({
                    kind: kind === 'skills' ? 'skill-import' : 'connector-import'
                  })
                }
              >
                <Upload className="size-3.5" aria-hidden="true" />
                {t(kind === 'skills' ? 'Import' : 'Import configuration')}
              </Button>
            </div>
          </header>

          {kind === 'skills' ? (
            <div
              role="tablist"
              aria-label={t('Skills')}
              className="mt-5 flex min-w-0 items-center gap-6 border-b border-border-300/55"
            >
              {(
                [
                  ['packages', t('Skill groups'), skillGroups.length, 'skill-view-packages'],
                  ['installed', t('Installed'), undefined, 'skill-view-installed']
                ] as const
              ).map(([mode, label, count, testId]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  // Drilling into a group is still a view of the package browser, so the group
                  // tab stays selected instead of leaving the tablist with no active tab.
                  aria-selected={
                    mode === 'packages'
                      ? skillBrowseMode !== 'installed'
                      : skillBrowseMode === 'installed'
                  }
                  data-testid={testId}
                  onClick={() => selectSkillBrowseMode(mode)}
                  className={cn(
                    '-mb-px inline-flex h-9 min-w-0 items-center gap-1.5 border-b-2 px-0.5 text-[12.5px] leading-none transition-colors',
                    skillBrowseMode === mode
                      ? 'border-text-000 font-semibold text-text-000'
                      : 'border-transparent text-text-000/42 hover:text-text-000/70'
                  )}
                >
                  {label}
                  {count !== undefined ? (
                    <span className="text-xs font-normal tabular-nums opacity-55">{count}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
          <div
            ref={filtersTopRef}
            className="sticky top-0 z-10 -mx-2 min-w-0 bg-bg-000/95 px-2 backdrop-blur-sm"
          >
            <div className="flex min-w-0 flex-col gap-2 border-b-0 py-2 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1 lg:max-w-none">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-300"
                  aria-hidden="true"
                />
                <Input
                  value={query}
                  onChange={(event) => changeQuery(event.target.value)}
                  placeholder={
                    kind === 'skills'
                      ? t('Search Chinese or English names, directions, or methods')
                      : t('Search research connectors and data sources')
                  }
                  className="h-10 rounded-lg border-border-300/60 bg-bg-100/65 pl-9 pr-9 text-[13.5px] shadow-none"
                  aria-label={
                    kind === 'skills'
                      ? t('Search research Skills')
                      : t('Search research data sources')
                  }
                />
                {query ? (
                  <button
                    type="button"
                    aria-label={t('Clear search')}
                    onClick={() => changeQuery('')}
                    className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-text-300 transition-colors hover:bg-bg-200 hover:text-text-100"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {kind === 'connectors' ? (
                <button
                  type="button"
                  aria-pressed={enabledOnly}
                  onClick={toggleEnabledOnly}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 self-start text-[13.5px] transition-colors lg:self-auto',
                    enabledOnly ? 'text-text-000' : 'text-text-300 hover:text-text-100'
                  )}
                >
                  {enabledOnly ? <Check className="size-3.5" aria-hidden="true" /> : null}
                  {t('Only enabled connectors')}
                </button>
              ) : null}
              {showMatchSummary ? (
                <span
                  data-testid="resource-match-count"
                  className="ml-auto hidden text-[12.5px] tabular-nums text-text-000/65 lg:block"
                >
                  {t('Matches: {{value}}', { value: visibleMatchingCount })}
                </span>
              ) : null}
            </div>
            {kind === 'connectors' ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border-300/45 pb-2">
                <select
                  value={databaseDomainFilter}
                  onChange={(event) => {
                    setDatabaseDomainFilter(event.target.value)
                    setExpandedResourceGroupIds(new Set<string>())
                  }}
                  aria-label={t('Filter databases by research area')}
                  data-testid="database-filter-domain"
                  className="h-8 max-w-44 rounded-md border border-border-300/70 bg-bg-000 px-2 text-[12px] text-text-100 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">{t('All domains')}</option>
                  {databaseDomains.map((domain) => (
                    <option key={domain.id} value={domain.id}>
                      {language.toLowerCase().startsWith('zh') ? domain.zhLabel : domain.enLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={databaseAccessFilter}
                  onChange={(event) => {
                    setDatabaseAccessFilter(event.target.value as 'all' | SomaDatabaseAccessPath)
                    setExpandedResourceGroupIds(new Set<string>())
                  }}
                  aria-label={t('Filter databases by access method')}
                  data-testid="database-filter-access"
                  className="h-8 max-w-40 rounded-md border border-border-300/70 bg-bg-000 px-2 text-[12px] text-text-100 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">{t('All access methods')}</option>
                  {(['connector', 'browser', 'application', 'paid', 'directory'] as const).map(
                    (accessPath) => (
                      <option key={accessPath} value={accessPath}>
                        {presentDatabaseAccessPathLabel(accessPath, language)}
                      </option>
                    )
                  )}
                </select>
                <select
                  value={databaseSort}
                  onChange={(event) =>
                    setDatabaseSort(event.target.value as SomaDatabaseSourceSort)
                  }
                  aria-label={t('Sort databases by')}
                  data-testid="database-sort"
                  className="h-8 max-w-32 rounded-md border border-border-300/70 bg-bg-000 px-2 text-[12px] text-text-100 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="recommended">{t('Recommended')}</option>
                  <option value="name">{t('Name')}</option>
                  <option value="priority">{t('Priority')}</option>
                </select>
                <button
                  type="button"
                  aria-pressed={databaseReadyOnly}
                  data-testid="database-filter-ready"
                  onClick={() => {
                    setDatabaseReadyOnly((current) => !current)
                    setExpandedResourceGroupIds(new Set<string>())
                  }}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-md px-1.5 text-[12px] transition-colors',
                    databaseReadyOnly
                      ? 'bg-primary/8 text-primary'
                      : 'text-text-300 hover:bg-bg-100 hover:text-text-000'
                  )}
                >
                  {databaseReadyOnly ? <Check className="size-3.5" aria-hidden="true" /> : null}
                  {t('Data sources with a direct route')}
                  <span className="tabular-nums opacity-55">{databaseReadyCount}</span>
                </button>
                {databaseFiltersActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDatabaseDomainFilter('all')
                      setDatabaseAccessFilter('all')
                      setDatabaseReadyOnly(false)
                      setExpandedResourceGroupIds(new Set<string>())
                    }}
                    className="ml-auto text-[12px] font-medium text-text-300 hover:text-text-000"
                  >
                    {t('Clear filters')}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {error ? (
            <div
              data-testid="resource-error"
              className="my-4 border-y border-danger-900/30 bg-danger-900/5 px-3 py-2.5 text-[12px] leading-5 text-danger-000"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{error}</span>
                {!loading && (kind === 'skills' ? !skillsLoaded : !connectorsLoaded) ? (
                  <button
                    type="button"
                    onClick={retryCatalogLoad}
                    className="font-medium underline underline-offset-2 hover:no-underline"
                  >
                    {t('Retry')}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {kind === 'skills' && marketplaceCatalogError ? (
            <div
              role="status"
              data-testid="marketplace-catalog-warning"
              className="mt-4 mb-1 flex flex-wrap items-center justify-between gap-3 border-b border-status-warning-border/35 pb-2 text-[12px] leading-5 text-status-warning-foreground/80"
            >
              <span>{t('The resource service is unavailable.')}</span>
              <button
                type="button"
                onClick={() => void loadMarketplace(true)}
                className="font-medium text-status-warning-foreground underline decoration-status-warning-foreground/35 underline-offset-2 hover:decoration-status-warning-foreground"
              >
                {t('Retry')}
              </button>
            </div>
          ) : null}

          {kind === 'skills' &&
          marketplaceRevalidate &&
          !marketplaceCatalogError &&
          !marketplaceRefreshing ? (
            <div
              role="status"
              data-testid="marketplace-cache-warning"
              className="mt-4 mb-1 flex flex-wrap items-center justify-between gap-3 border-b border-status-warning-border/35 pb-2 text-[12px] leading-5 text-status-warning-foreground/80"
            >
              <span>{t('Could not refresh Soma Cloud. Showing the last available data.')}</span>
              <button
                type="button"
                onClick={() => void loadMarketplace(true)}
                className="font-medium text-status-warning-foreground underline decoration-status-warning-foreground/35 underline-offset-2 hover:decoration-status-warning-foreground"
              >
                {t('Retry')}
              </button>
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center gap-2 border-y border-border-300/60 py-20 text-[12px] text-text-300">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {t('Loading the real resource catalog…')}
            </div>
          ) : totalCount === 0 ? (
            <div className="border-y border-border-300/60 py-20 text-center">
              <h2 className="text-sm font-medium text-text-000">
                {kind === 'skills' ? t('No research Skills found yet') : t('Research databases')}
              </h2>
              <p className="mx-auto mt-1 max-w-[56ch] text-[12px] leading-5 text-text-300">
                {t(
                  'No resources were returned by this installation. Retry the catalog, then check that the desktop runtime is available.'
                )}
              </p>
              <button
                type="button"
                data-testid="resource-empty-retry"
                onClick={retryCatalogLoad}
                className="mt-4 text-[12px] font-medium text-text-100 underline underline-offset-2 hover:text-text-000"
              >
                {t('Retry')}
              </button>
            </div>
          ) : visibleMatchingCount === 0 ? (
            <div className="border-y border-border-300/60 py-20 text-center">
              <h2 className="text-sm font-medium text-text-000">
                {kind === 'skills'
                  ? t('No matching Skills')
                  : enabledOnly
                    ? t('No enabled Connectors match this view')
                    : t('No matching data sources')}
              </h2>
              <p className="mx-auto mt-1 max-w-[56ch] text-[12px] leading-5 text-text-300">
                {t(
                  'Search matches Chinese names, English names, resource IDs, descriptions, and category paths.'
                )}
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 text-[12px] font-medium text-text-100 underline underline-offset-2 hover:text-text-000"
              >
                {t('Clear filters')}
              </button>
            </div>
          ) : (
            <div>
              <div
                ref={resultsTopRef}
                data-testid="resource-results-grid"
                className="w-full min-w-0 scroll-mt-4 space-y-10 pt-8"
              >
                {showingPackageOverview
                  ? renderPackageOverview()
                  : kind === 'skills'
                    ? // The refs are read only by click/keyboard handlers inside the returned tree.
                      // eslint-disable-next-line react-hooks/refs
                      renderPackageComponents()
                    : resourceLibraryGroups.map(renderResourceLibraryGroup)}
              </div>
            </div>
          )}
        </div>
      )}
    </SomaPageShell>
  )
}
