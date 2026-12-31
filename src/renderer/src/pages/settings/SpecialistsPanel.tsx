import type { SpecialistsView } from '../../lib/settings-navigation'
import { useRetainedDialogValue } from '@/components/ui/use-retained-dialog-value'
import { InlineNotice } from '@/components/ui/inline-notice'
import { ErrorNotice } from '@/components/error-notice'
import { cn } from '@/lib/utils'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { canImportSpecialistPackage } from '@/lib/specialist-package-upload'
import { Trans, useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  ArrowUpRight,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleX,
  Copy,
  Download,
  Info,
  Loader2,
  MessagesSquare,
  Pencil,
  Plus,
  SearchX,
  RefreshCw,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import * as AlertDialog from '@/components/ui/alert-dialog'
import { Collapsible } from 'radix-ui'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  dialogBodyClassName,
  dialogCancelButtonClassName,
  dialogCloseButtonClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  specialistDiagnosticCopy,
  specialistInstallFailureCopy,
  type SpecialistInstallFailureCode
} from '@/lib/specialist-diagnostics'
import { resolveCustomizeProjectId } from '@/lib/last-opened-project'
import { SettingsToggle } from './SettingsLayout'
import { useNavigationStore } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useMarketplaceStore } from '@/stores/marketplace-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import { useTagStore } from '@/stores/tag-store'
import type { CreateSpecialistInput } from '@aipoch/specialists'
import type { SpecialistListItem } from '../../../../shared/specialist'
import type {
  MarketplaceSnapshot,
  MarketplaceSpecialistListing
} from '../../../../shared/specialist-marketplace'
import type { SkillSource } from '@aipoch/skills/document'
import { specialistPackageReportFromPreview } from '@aipoch/specialists'
import type { SpecialistDeletePreview, SpecialistDeleteResult } from '@aipoch/specialists'
import { SpecialistEditor } from './SpecialistEditor'
import { MarketplaceManagedSpecialistDetail } from './MarketplaceManagedSpecialistDetail'
import type { SpecialistMarketplaceView } from '@/lib/settings-navigation'
import {
  compareSomaSpecialists,
  somaSpecialistName,
  somaSpecialistSummary
} from '@/pages/soma/soma-specialist-presentation'
import {
  canonicalSomaSkillId,
  presentSomaConnectorIdName,
  presentSomaSkillIdName
} from '@/pages/soma/resource-catalog'
import { isSomaSpecialistExclusiveSkillId } from '@/pages/soma/soma-specialist-skill-presentation'
import { SpecialistMarketplace } from './SpecialistMarketplace'
import {
  SOMA_DETAIL_ACTION_ROW_CLASS,
  SOMA_DETAIL_BACK_BUTTON_CLASS,
  SOMA_DETAIL_BODY_TEXT_CLASS,
  SOMA_DETAIL_COLUMN_CLASS,
  SOMA_DETAIL_HEADER_CLASS,
  SOMA_DETAIL_META_CLASS,
  SOMA_DETAIL_SECTION_CLASS,
  SOMA_DETAIL_SECTION_TITLE_CLASS,
  SOMA_DETAIL_SUMMARY_CLASS,
  SOMA_DETAIL_TAG_CLASS,
  SOMA_DETAIL_TITLE_CLASS
} from '@/pages/soma/soma-detail-layout'
import { SettingsSearchInput } from './SettingsSearchInput'
import { SpecialistAppearancePicker } from './SpecialistAppearancePicker'
import { SpecialistAvatar } from './specialist-avatar'
import { SpecialistRuntimeFacts } from './SpecialistRuntimeFacts'
import { somaSpecialistDetail } from '@/pages/soma/soma-specialist-detail'
import {
  cancelSomaGlobalSkillDraft,
  queueSomaGlobalSkillDraft
} from '@/pages/soma/soma-global-skill-draft'
import { SpecialistSkillConflictChoices } from './SpecialistSkillConflictChoices'
import {
  buildInstalledSomaSpecialistDependencyView,
  findSomaSpecialistDependency,
  SOMA_SPECIALIST_DEPENDENCIES,
  SomaSpecialistDependencyPanel
} from '@/pages/soma/SomaSpecialistDependencyPanel'
import { SomaSpecialistReadinessBadge } from '@/pages/soma/SomaSpecialistReadinessBadge'
import { SomaSpecialistSupportBadge } from '@/pages/soma/SomaSpecialistSupportBadge'
import {
  skillConflictResolutionList,
  specialistSkillConflicts,
  type SkillConflictResolutionMap
} from './specialist-skill-conflicts'
import {
  ResourceTagBadges,
  ResourceTagMenu,
  ResourceTagSummary,
  TagFilter
} from './ResourceTagControls'

// Sub-view for the Specialists panel (parallels SkillsView).
export type { SpecialistsView } from '../../lib/settings-navigation'

type CategoryFilter = 'all' | 'custom' | 'installed' | 'available' | 'ready' | 'needs-setup'

const FILTER_LABELS: Record<CategoryFilter, string> = {
  all: 'All',
  custom: 'Custom',
  installed: 'Installed',
  available: 'Available to install',
  ready: 'Ready to use',
  'needs-setup': 'Needs setup'
}

const getFilterLabel = (filter: CategoryFilter, t: (key: string) => string): string => {
  return t(FILTER_LABELS[filter])
}

const specialistMatchesSearch = (input: {
  id: string
  name: string
  displayName?: string
  description?: string
  capabilityIds?: readonly string[]
  term: string
}): boolean => {
  if (!input.term) return true
  const detail = somaSpecialistDetail(input.id)
  const dependency = findSomaSpecialistDependency(SOMA_SPECIALIST_DEPENDENCIES, input.id)
  const dependencyIds = [
    ...(dependency?.skillIds ?? []),
    ...(dependency?.localSkillIds ?? []),
    ...(dependency?.connectorIds ?? []),
    ...(input.capabilityIds ?? [])
  ]
  return [
    input.name,
    input.displayName ?? '',
    input.description ?? '',
    somaSpecialistName(input.id, input.displayName ?? input.name),
    somaSpecialistSummary(input.id, input.description ?? ''),
    ...detail.suitableFor,
    ...detail.examples,
    ...dependencyIds.flatMap((id) => [
      id,
      presentSomaSkillIdName(id),
      presentSomaConnectorIdName(id)
    ])
  ]
    .join('\n')
    .toLocaleLowerCase('en-US')
    .includes(input.term)
}

const SKILL_SOURCE_LABELS: Record<SkillSource, string> = {
  featured: 'Featured',
  imported: 'Imported',
  personal: 'Personal'
}

const getSkillSourceLabel = (source: SkillSource, t: (key: string) => string): string => {
  return t(SKILL_SOURCE_LABELS[source])
}

const specialistCardGridClassName =
  'mt-3 grid min-w-0 grid-cols-1 items-stretch gap-3 sm:grid-cols-2'

const specialistCardClassName =
  'soma-library-card group relative flex h-full min-w-0 items-stretch px-3 py-3 [contain-intrinsic-size:auto_90px] [content-visibility:auto]'

const specialistCardStatusClassName =
  'pointer-events-none inline-flex max-w-[108px] shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium leading-4 text-primary/80'

const specialistCardSecondaryStatusClassName =
  'pointer-events-none inline-flex max-w-[108px] shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium leading-4 text-muted-foreground/75'

const specialistCardFooterClassName = 'mt-auto flex min-w-0 items-center justify-between gap-2 pt-2'

const specialistGroupHeaderClassName =
  'mb-3 flex min-w-0 items-center justify-between gap-3 border-b border-border/45 pb-2'

const SpecialistLibraryCard = ({
  name,
  description,
  status,
  statusTone = 'secondary',
  avatar,
  metadata,
  actions,
  onOpen,
  openLabel,
  disabled = false
}: {
  name: string
  description?: string
  status: React.ReactNode
  statusTone?: 'primary' | 'secondary'
  avatar: React.ReactNode
  metadata?: React.ReactNode
  actions: React.ReactNode
  onOpen: () => void
  openLabel: string
  disabled?: boolean
}): React.JSX.Element => (
  <li data-slot="settings-list-row" className={specialistCardClassName}>
    <div className="flex h-full w-full min-w-0 items-start gap-3">
      <span className="mt-0.5 shrink-0">{avatar}</span>
      <div className="flex min-w-0 flex-1 flex-col self-stretch">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={onOpen}
            aria-label={openLabel}
            title={description}
            className="min-w-0 flex-1 cursor-pointer rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
          >
            <span className="line-clamp-1 block text-[13.5px] font-semibold leading-[1.45] tracking-[-0.014em] text-foreground">
              {name}
            </span>
          </button>
          {status ? (
            <span
              className={
                statusTone === 'primary'
                  ? specialistCardStatusClassName
                  : specialistCardSecondaryStatusClassName
              }
            >
              {status}
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 line-clamp-2 min-h-[38px] text-[12px] leading-[1.55] text-muted-foreground/70">
          {description ?? ''}
        </p>
        {metadata || actions ? (
          <div className={specialistCardFooterClassName}>
            {metadata ? <div className="min-w-0 flex-1 overflow-hidden">{metadata}</div> : null}
            <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>
          </div>
        ) : null}
      </div>
    </div>
  </li>
)

const findMarketplaceListing = (
  snapshot: MarketplaceSnapshot | undefined,
  specialistId: string,
  sourceId: string | undefined
): MarketplaceSpecialistListing | undefined => {
  const listings = snapshot?.specialists.filter((item) => item.id === specialistId) ?? []
  return listings.find((item) => item.sourceId === sourceId) ?? listings[0]
}

const formatBytes = (
  value: number,
  t: (key: string, options?: Record<string, unknown>) => string
): string =>
  value >= 1024 * 1024
    ? t('{{size}} MB', { size: Number((value / (1024 * 1024)).toFixed(1)) })
    : t('{{size}} KB', { size: Number((value / 1024).toFixed(1)) })

// User-facing presentation of package diagnostics (see lib/specialist-diagnostics.ts).
// Severity is distinguished by icon shape, color and grouping, not by color alone.
const SEVERITY_GROUPS = [
  { severity: 'error', label: 'Blocking errors' },
  { severity: 'warning', label: 'Warnings' },
  { severity: 'info', label: 'Information' }
] as const

const getSeverityLabel = (
  severity: 'error' | 'warning' | 'info',
  t: (key: string) => string
): string => {
  const group = SEVERITY_GROUPS.find((g) => g.severity === severity)
  return group ? t(group.label) : severity
}

const SEVERITY_ICON = {
  error: CircleX,
  warning: AlertTriangle,
  info: Info
} as const

const SEVERITY_CLASSES = {
  error: 'border-red-200 bg-red-50 text-red-800',
  warning:
    'border-status-warning-foreground/30 dark:border-status-warning-dark-foreground/30 bg-status-warning-surface dark:bg-status-warning-dark-surface text-status-warning-foreground dark:text-status-warning-dark-foreground',
  info: 'border-blue-200 bg-blue-50 text-blue-800'
} as const

type SpecialistsPanelProps = {
  view: SpecialistsView
  onNavigate: (view: SpecialistsView) => void
  appearance?: 'settings' | 'library'
  onOpenTag?: (tagId: string) => void
  // Opens one Skill / Connector from a specialist's capability list in its own settings panel.
  onOpenSkillDetail?: (skillId: string) => void
  onOpenConnectorDetail?: (connectorId: string) => void
}

type InstalledSpecialistsView = Exclude<SpecialistsView, SpecialistMarketplaceView>

const InstalledSpecialistsPanel = ({
  view,
  onNavigate,
  appearance = 'settings',
  onOpenTag,
  onOpenSkillDetail,
  onOpenConnectorDetail
}: {
  view: InstalledSpecialistsView
  onNavigate: (view: SpecialistsView) => void
  appearance?: 'settings' | 'library'
  onOpenTag?: (tagId: string) => void
  onOpenSkillDetail?: (skillId: string) => void
  onOpenConnectorDetail?: (connectorId: string) => void
}): React.JSX.Element => {
  const { t } = useTranslation()

  const items = useSpecialistStore((s) => s.items)
  const isLoaded = useSpecialistStore((s) => s.isLoaded)
  const loadError = useSpecialistStore((s) => s.loadError)
  const integrity = useSpecialistStore((s) => s.integrity)
  const load = useSpecialistStore((s) => s.load)
  const setEnabled = useSpecialistStore((s) => s.setEnabled)
  const createSpecialist = useSpecialistStore((s) => s.create)
  const updateSpecialist = useSpecialistStore((s) => s.update)
  const previewSpecialistDelete = useSpecialistStore((s) => s.previewDelete)
  const deleteSpecialist = useSpecialistStore((s) => s.delete)
  const duplicateSpecialist = useSpecialistStore((s) => s.duplicate)
  const packagePreview = useSpecialistStore((s) => s.packagePreview)
  const selectPackage = useSpecialistStore((s) => s.selectPackage)
  const installPackage = useSpecialistStore((s) => s.installPackage)
  const cancelPackage = useSpecialistStore((s) => s.cancelPackage)
  const exportPreview = useSpecialistStore((s) => s.exportPreview)
  const previewExport = useSpecialistStore((s) => s.previewExport)
  const exportSpecialist = useSpecialistStore((s) => s.exportSpecialist)
  const clearExport = useSpecialistStore((s) => s.clearExport)
  const marketplaceSnapshot = useMarketplaceStore((s) => s.snapshot)
  const isRefreshingMarketplace = useMarketplaceStore((s) => s.isRefreshing)
  const marketplaceRefreshFailed = useMarketplaceStore((s) => s.lastRefreshFailed)
  const refreshMarketplace = useMarketplaceStore((s) => s.refresh)
  const marketplaceUsingCachedMetadata =
    marketplaceSnapshot?.sources.some((source) => source.usingCachedMetadata === true) ?? false
  const installedSkills = useSettingsStore((state) => state.skills)
  const enabledConnectors = useSettingsStore((state) => state.connectors)
  // Live project catalog drives the `Chat with agent` entry's enabled state and routing. The stored
  // last-opened reference is re-validated against this list before navigating.
  const projects = useProjectStore((s) => s.projects)
  const [filter, setFilter] = useState<CategoryFilter>('all')
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState('all')
  const tagAssignments = useTagStore((state) => state.assignments)
  const hasAssignedTags = tagAssignments.some(
    (assignment) => assignment.resourceType === 'catalog.specialist'
  )
  const effectiveTagFilter = hasAssignedTags ? tagFilter : 'all'
  const [deletingItem, setDeletingItem] = useState<{
    id: string
    revision: number
    name: string
    preview: SpecialistDeletePreview
    action: 'delete' | 'uninstall'
  } | null>(null)
  const dialogDeletingItem = useRetainedDialogValue(deletingItem)
  const [deleteSkillIds, setDeleteSkillIds] = useState<Set<string>>(new Set())
  const [deleteSkillsExpanded, setDeleteSkillsExpanded] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | undefined>()
  const [templateSaving, setTemplateSaving] = useState(false)
  const [templateSaved, setTemplateSaved] = useState(false)
  const [templateSaveError, setTemplateSaveError] = useState<string | undefined>()
  const [packageBusy, setPackageBusy] = useState(false)
  const [packageErrorCode, setPackageErrorCode] = useState<
    SpecialistInstallFailureCode | undefined
  >()
  const [skillConflictResolutions, setSkillConflictResolutions] =
    useState<SkillConflictResolutionMap>({})
  const [overwriteConfirmationOpen, setOverwriteConfirmationOpen] = useState(false)
  const packageUploadPercent = useSpecialistStore((state) => state.packageUploadPercent)
  const [reportStatus, setReportStatus] = useState<string | undefined>()
  const [includedExportSkillIds, setIncludedExportSkillIds] = useState<string[]>([])
  const [exportBusy, setExportBusy] = useState(false)
  const [exportChecking, setExportChecking] = useState(false)
  const [exportValidationFailed, setExportValidationFailed] = useState(false)
  const exportPreviewRequest = useRef(0)
  const [exportSaved, setExportSaved] = useState(false)
  const [exportError, setExportError] = useState<string | undefined>()
  // Specialist currently exporting from the list row (direct export bypasses the chooser).
  const [exportingId, setExportingId] = useState<string | null>(null)
  const catalogReadOnly = integrity.status === 'degraded'
  const openGlobalResearchDraft = useNavigationStore((state) => state.openGlobalResearchDraft)

  // A Specialist is bound to the conversation, not installed by the click. Opening the global
  // research draft with an intent selects the expert and, when supplied, stages the question.
  const startSpecialistResearch = (specialistId: string, question?: string): void => {
    const intent = queueSomaGlobalSkillDraft({
      specialistId,
      ...(question ? { leadText: question } : {})
    })
    if (!openGlobalResearchDraft('user')) cancelSomaGlobalSkillDraft(intent.requestId)
  }
  const webPackageImport =
    typeof window.api.specialist?.beginPackageUpload === 'function' &&
    typeof window.api.specialist?.selectPackage !== 'function'
  const packageImportAvailable = canImportSpecialistPackage()

  useEffect(() => {
    if (view.kind !== 'import' || typeof window.api.specialist?.selectPackage === 'function') return
    return () => {
      void cancelPackage().catch(() => undefined)
    }
  }, [view.kind, cancelPackage])

  // Memoised so visibleCustomItems' memo can reference a stable value.
  const customItems = useMemo(
    () =>
      items
        .filter(
          (item): item is Extract<SpecialistListItem, { kind: 'custom' }> =>
            item.kind === 'custom' && item.origin !== 'marketplace'
        )
        .sort((left, right) =>
          compareSomaSpecialists(
            {
              id: left.id,
              name: somaSpecialistName(left.id, left.displayName ?? left.name)
            },
            {
              id: right.id,
              name: somaSpecialistName(right.id, right.displayName ?? right.name)
            }
          )
        ),
    [items]
  )
  const marketplaceItems = useMemo(
    () =>
      items
        .filter(
          (
            item
          ): item is Extract<SpecialistListItem, { kind: 'custom' }> & {
            origin: 'marketplace'
          } => item.kind === 'custom' && item.origin === 'marketplace'
        )
        .sort((left, right) =>
          compareSomaSpecialists(
            {
              id: left.id,
              name: somaSpecialistName(left.id, left.displayName ?? left.name)
            },
            {
              id: right.id,
              name: somaSpecialistName(right.id, right.displayName ?? right.name)
            }
          )
        ),
    [items]
  )
  const builtinItems = useMemo(
    () =>
      items
        .filter((item) => item.kind === 'builtin')
        .sort((left, right) =>
          compareSomaSpecialists(
            {
              id: left.id,
              name: somaSpecialistName(left.id, left.displayName ?? left.name)
            },
            {
              id: right.id,
              name: somaSpecialistName(right.id, right.displayName ?? right.name)
            }
          )
        ),
    [items]
  )
  // Marketplace candidates are not installed yet, so they are not part of the device catalog.
  // Surface them in the library anyway: the library is the single place to understand what is
  // available, while the Marketplace remains the signed distribution channel.
  const marketplaceCandidates = useMemo(() => {
    const installedIds = new Set(items.map((item) => item.id))
    return (marketplaceSnapshot?.specialists ?? [])
      .filter((item) => !item.installedVersion && !installedIds.has(item.id))
      .sort((left, right) =>
        compareSomaSpecialists(
          { id: left.id, name: somaSpecialistName(left.id, left.displayName) },
          { id: right.id, name: somaSpecialistName(right.id, right.displayName) }
        )
      )
  }, [items, marketplaceSnapshot])
  const specialistReadinessById = useMemo(() => {
    const installedSkillIds = new Set(
      installedSkills
        .filter((skill) => skill.available !== false)
        .map((skill) => canonicalSomaSkillId(skill.id))
    )
    const connectedConnectorIds = new Set(
      enabledConnectors.filter((connector) => connector.enabled).map((connector) => connector.id)
    )
    return new Map(
      items.flatMap((item) => {
        if (item.kind === 'reviewer') return []
        const view = buildInstalledSomaSpecialistDependencyView({
          specialist: item,
          installedSkillIds,
          connectedConnectorIds
        })
        return [
          [
            item.id,
            item.enabled &&
              item.setupPending !== true &&
              view.missingSkillIds.length === 0 &&
              view.missingConnectorIds.length === 0
          ] as const
        ]
      })
    )
  }, [enabledConnectors, installedSkills, items])
  const specialistMatchesReadiness = useCallback(
    (specialistId: string): boolean => {
      if (filter !== 'ready' && filter !== 'needs-setup') return true
      const ready = specialistReadinessById.get(specialistId)
      if (ready === undefined) return false
      return filter === 'ready' ? ready : !ready
    },
    [filter, specialistReadinessById]
  )
  const packageFailure = packageErrorCode
    ? specialistInstallFailureCopy(packageErrorCode)
    : undefined

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (view.kind !== 'list') return
    if (marketplaceSnapshot === undefined || marketplaceItems.length > 0) {
      void refreshMarketplace()
    }
  }, [marketplaceItems.length, marketplaceSnapshot, refreshMarketplace, view.kind])

  useEffect(() => {
    if (
      catalogReadOnly &&
      (view.kind === 'create' || view.kind === 'edit' || view.kind === 'import')
    ) {
      onNavigate({ kind: 'list' })
    }
  }, [catalogReadOnly, onNavigate, view.kind])

  useEffect(() => {
    if (view.kind !== 'export') return
    const requestId = ++exportPreviewRequest.current
    void Promise.resolve()
      .then(() => {
        if (requestId !== exportPreviewRequest.current) return
        setExportChecking(true)
        setExportValidationFailed(false)
        return previewExport(view.id)
      })
      .then((preview) => {
        if (!preview || requestId !== exportPreviewRequest.current) return
        setIncludedExportSkillIds(
          preview.skills.filter((skill) => skill.selected).map((skill) => skill.id)
        )
      })
      .catch(() => {
        if (requestId !== exportPreviewRequest.current) return
        setExportValidationFailed(true)
        setExportError('Could not preview this Specialist export. Try again.')
      })
      .finally(() => {
        if (requestId === exportPreviewRequest.current) setExportChecking(false)
      })
    return () => {
      exportPreviewRequest.current += 1
    }
  }, [previewExport, view])

  const recheckExportSelection = (includedSkillIds: string[]): void => {
    if (view.kind !== 'export') return
    setIncludedExportSkillIds(includedSkillIds)
    setExportChecking(true)
    setExportValidationFailed(false)
    setExportError(undefined)
    const requestId = ++exportPreviewRequest.current
    void previewExport(view.id, includedSkillIds)
      .catch(() => {
        if (requestId !== exportPreviewRequest.current) return
        setExportValidationFailed(true)
        setExportError('Could not preview this Specialist export. Try again.')
      })
      .finally(() => {
        if (requestId === exportPreviewRequest.current) setExportChecking(false)
      })
  }

  // Direct export from the list action menu: silently preview with the approved default selection
  // (builtin + owned Skills), then open the native save dialog. The chooser page is skipped unless
  // the export is blocked — then it opens automatically so the diagnostics and Skills stay visible.
  const runDirectExport = async (id: string): Promise<void> => {
    if (exportingId) return
    setExportingId(id)
    setExportSaved(false)
    setExportError(undefined)
    try {
      const preview = await previewExport(id)
      const includedSkillIds = preview.skills
        .filter((skill) => skill.selected)
        .map((skill) => skill.id)
      if (!preview.canExport) {
        onNavigate({ kind: 'export', id })
        return
      }
      const result = await exportSpecialist(preview, includedSkillIds)
      if (result.saved) {
        setExportSaved(true)
        onNavigate({ kind: 'export', id })
      } else {
        // Native save dialog cancelled — stay on the list with no feedback.
        clearExport()
      }
    } catch {
      setExportError('Could not save this Specialist export. Preview again and retry.')
      onNavigate({ kind: 'export', id })
    } finally {
      setExportingId(null)
    }
  }

  const openDeleteDialog = (
    item: Extract<SpecialistListItem, { kind: 'custom' }>,
    action: 'delete' | 'uninstall'
  ): void => {
    setDeleteError(undefined)
    setDeleteSkillIds(new Set())
    setDeleteSkillsExpanded(false)
    setDeleteBusy(false)
    void previewSpecialistDelete(item.id)
      .then((preview) =>
        setDeletingItem({
          id: item.id,
          revision: preview.expectedRevision,
          name: somaSpecialistName(item.id, item.displayName ?? item.name),
          preview,
          action
        })
      )
      .catch(() => setDeleteError('Could not load live Skill relationships.'))
  }

  const visibleBuiltinItems = useMemo(() => {
    if (
      filter !== 'all' &&
      filter !== 'installed' &&
      filter !== 'ready' &&
      filter !== 'needs-setup'
    )
      return []
    const term = query.trim().toLowerCase()
    const filtered = (
      effectiveTagFilter === 'all'
        ? builtinItems
        : builtinItems.filter((item) =>
            tagAssignments.some(
              (assignment) =>
                assignment.tagId === effectiveTagFilter &&
                assignment.resourceType === 'catalog.specialist' &&
                assignment.resourceId === item.id
            )
          )
    ).filter((item) => specialistMatchesReadiness(item.id))
    if (!term) return filtered
    return filtered.filter((item) =>
      specialistMatchesSearch({
        id: item.id,
        name: item.name,
        displayName: item.displayName,
        description: item.description,
        term
      })
    )
  }, [builtinItems, effectiveTagFilter, filter, query, specialistMatchesReadiness, tagAssignments])
  const visibleCustomItems = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (
      filter !== 'all' &&
      filter !== 'custom' &&
      filter !== 'installed' &&
      filter !== 'ready' &&
      filter !== 'needs-setup'
    )
      return []
    const filtered = (
      effectiveTagFilter === 'all'
        ? customItems
        : customItems.filter((item) =>
            tagAssignments.some(
              (assignment) =>
                assignment.tagId === effectiveTagFilter &&
                assignment.resourceType === 'catalog.specialist' &&
                assignment.resourceId === item.id
            )
          )
    ).filter((item) => specialistMatchesReadiness(item.id))
    if (!term) return filtered
    return filtered.filter((item) =>
      specialistMatchesSearch({
        id: item.id,
        name: item.name,
        displayName: item.displayName,
        description: item.description,
        capabilityIds: [
          ...(item.ownedSkillIds ?? []),
          ...item.selectedCapabilities.skillIds,
          ...item.selectedCapabilities.connectorIds
        ],
        term
      })
    )
  }, [customItems, effectiveTagFilter, filter, query, specialistMatchesReadiness, tagAssignments])
  const visibleMarketplaceItems = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (
      filter !== 'all' &&
      filter !== 'installed' &&
      filter !== 'ready' &&
      filter !== 'needs-setup'
    )
      return []
    const filtered = (
      effectiveTagFilter === 'all'
        ? marketplaceItems
        : marketplaceItems.filter((item) =>
            tagAssignments.some(
              (assignment) =>
                assignment.tagId === effectiveTagFilter &&
                assignment.resourceType === 'catalog.specialist' &&
                assignment.resourceId === item.id
            )
          )
    ).filter((item) => specialistMatchesReadiness(item.id))
    if (!term) return filtered
    return filtered.filter((item) =>
      specialistMatchesSearch({
        id: item.id,
        name: item.name,
        displayName: item.displayName,
        description: item.description,
        capabilityIds: [
          ...(item.ownedSkillIds ?? []),
          ...item.selectedCapabilities.skillIds,
          ...item.selectedCapabilities.connectorIds
        ],
        term
      })
    )
  }, [
    effectiveTagFilter,
    filter,
    marketplaceItems,
    query,
    specialistMatchesReadiness,
    tagAssignments
  ])
  const visibleMarketplaceCandidates = useMemo(() => {
    if (filter !== 'all' && filter !== 'available') return []
    if (effectiveTagFilter !== 'all') return []
    const term = query.trim().toLowerCase()
    if (!term) return marketplaceCandidates
    return marketplaceCandidates.filter((item) =>
      specialistMatchesSearch({
        id: item.id,
        name: item.id,
        displayName: item.displayName,
        description: item.summary,
        term
      })
    )
  }, [effectiveTagFilter, filter, marketplaceCandidates, query])
  // The Reviewer is an internal Auto-review implementation detail, not a customer-selectable
  // Specialist. Keep it in the store for runtime behavior but out of every Settings count and row.
  const availableSpecialistCount =
    marketplaceItems.length + customItems.length + builtinItems.length
  const readySpecialistCount = items.filter(
    (item) => specialistReadinessById.get(item.id) === true
  ).length
  const visibleItemCount =
    visibleMarketplaceItems.length +
    visibleMarketplaceCandidates.length +
    visibleCustomItems.length +
    visibleBuiltinItems.length
  const noSpecialistsAtAll = availableSpecialistCount === 0 && marketplaceCandidates.length === 0
  const resetListFilters = (): void => {
    setFilter('all')
    setTagFilter('all')
    setQuery('')
  }

  // Built-in Skills are app-managed and never participate in Specialist deletion. Keep this
  // renderer-side filter as a defensive boundary even though the main-side preview omits them.
  const visibleDeleteSkills = dialogDeletingItem?.preview.skills.filter(
    (skill) => skill.source !== 'featured'
  )
  const deletableDeleteSkills = visibleDeleteSkills?.filter((skill) => skill.deletable) ?? []
  const allDeletableDeleteSkillsSelected =
    deletableDeleteSkills.length > 0 &&
    deletableDeleteSkills.every((skill) => deleteSkillIds.has(skill.id))

  // Resolves the valid last-opened project (or the newest-existing fallback) against the live catalog.
  // Undefined means zero projects and the entry is disabled with explanatory help text.
  const chatProjectId = useMemo(
    () => resolveCustomizeProjectId(projects.filter((project) => project.archivedAt === undefined)),
    [projects]
  )

  // Navigation/prefill intent only: closes Settings and opens the resolved project's New Conversation
  // draft carrying a `/customize` prefill. Does not send, create a session, bind a Specialist, or imply
  // mutation approval. Final activation against the real Featured Skill is owned by issue 08.
  const startChatWithAgent = (): void => {
    if (!chatProjectId) return
    useSettingsStore.getState().closeSettings()
    useNavigationStore.getState().startCustomizeConversation(chatProjectId, 'specialist')
  }

  const downloadTemplate = (): void => {
    void (async () => {
      setTemplateSaving(true)
      setTemplateSaveError(undefined)
      try {
        if (typeof window.api?.specialist?.exportContributionTemplate !== 'function') {
          setTemplateSaveError('Contribution templates are only available in the desktop app.')
          return
        }
        const result = await window.api.specialist.exportContributionTemplate()
        if (result?.saved) setTemplateSaved(true)
      } catch {
        setTemplateSaveError('Could not save contribution template. Try again.')
      } finally {
        setTemplateSaving(false)
      }
    })()
  }

  if (view.kind === 'import' && templateSaved) {
    return (
      <div className="p-5">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {t('Import ZIP')}
            </p>
            <h2 className="mt-1 text-xl font-semibold">{t('Import a Specialist package')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('Choose one ZIP containing exactly one Specialist.')}
            </p>
          </div>
          <Button type="button" variant="outline" onClick={() => onNavigate({ kind: 'list' })}>
            {t('Back')}
          </Button>
        </div>
        <div className="rounded-xl border border-border px-6 py-10 text-center" role="status">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success-000/10 text-success-000">
            ✓
          </div>
          <h3 className="mt-4 text-base font-semibold">{t('Template saved')}</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('soma-specialist-template.zip is ready for contributor editing.')}
          </p>
          <Button type="button" className="mt-5" onClick={() => setTemplateSaved(false)}>
            {t('Done')}
          </Button>
        </div>
      </div>
    )
  }

  if (view.kind === 'create') {
    return (
      <SpecialistEditor
        existingNames={items.flatMap((item) => (item.kind === 'custom' ? [item.name] : []))}
        existingIds={items.map((item) => item.id)}
        initialInput={view.draft}
        onCancel={() => onNavigate({ kind: 'list' })}
        onSave={async (input: CreateSpecialistInput) => {
          await createSpecialist(input)
          onNavigate({ kind: 'list' })
        }}
        onOpenSkillDetail={onOpenSkillDetail}
        onOpenConnectorDetail={onOpenConnectorDetail}
      />
    )
  }

  if (view.kind === 'export') {
    if (exportSaved && exportPreview) {
      return (
        <div className="p-5">
          <div className="rounded-xl border border-border px-6 py-10 text-center" role="status">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-success-000/10 text-success-000">
              ✓
            </div>
            <h2 className="mt-4 text-base font-semibold">{t('Export complete')}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t('{{fileName}} was saved. No location is shown here.', {
                fileName: exportPreview.fileName
              })}
            </p>
            <Button
              type="button"
              className="mt-5"
              onClick={() => {
                clearExport()
                onNavigate({ kind: 'list' })
              }}
            >
              {t('Done')}
            </Button>
          </div>
        </div>
      )
    }
    return (
      <div className="p-5">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {t('Export ZIP')}
            </p>
            <h2 className="mt-1 text-xl font-semibold">
              {exportPreview ? t('Choose Skills to include') : t('Preparing export…')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                'Owned Skills are bundled by default. Featured Skills are referenced by name. Check other Skills to include their files.'
              )}
            </p>
          </div>
          <span
            role="status"
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
              !exportChecking && !exportValidationFailed && exportPreview?.canExport
                ? 'bg-success-000/10 text-success-000'
                : exportPreview
                  ? 'bg-danger-000/10 text-danger-000'
                  : 'bg-muted text-muted-foreground'
            }`}
          >
            {exportChecking
              ? t('Checking…')
              : !exportValidationFailed && exportPreview?.canExport
                ? t('✓ Ready')
                : exportPreview
                  ? t('× Blocked')
                  : t('Checking…')}
          </span>
        </div>
        {exportError ? (
          <ErrorNotice inline role="alert" tone="amber" description={t(exportError)} />
        ) : null}
        {exportPreview ? (
          <div className="flex flex-col gap-4">
            {exportPreview.diagnostics.map((diagnostic) => {
              const copy = specialistDiagnosticCopy(diagnostic)
              return (
                <div
                  key={diagnostic.code}
                  role={diagnostic.severity === 'error' ? 'alert' : 'status'}
                  className="rounded-lg border border-border p-3 text-sm"
                >
                  <strong>{t(copy.title)}</strong>
                  <p className="text-muted-foreground">{t(copy.body)}</p>
                </div>
              )
            })}
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {exportPreview.skills.map((skill) => {
                const checked = includedExportSkillIds.includes(skill.id)
                return (
                  <label key={skill.id} className="flex items-center gap-3 p-3 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!skill.selectable || exportBusy}
                      onChange={(event) =>
                        recheckExportSelection(
                          event.target.checked
                            ? [...new Set([...includedExportSkillIds, skill.id])]
                            : includedExportSkillIds.filter((id) => id !== skill.id)
                        )
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <strong className="block">{skill.id}</strong>
                      <span className="text-xs text-muted-foreground">
                        {skill.kind === 'builtin'
                          ? t(
                              'Featured Skill · referenced by name and not copied into the package.'
                            )
                          : skill.kind === 'owned'
                            ? t('Owned Skill · v{{version}} · bundled by default.', {
                                version: skill.version
                              })
                            : t('Installed Skill · v{{version}} · include it to bundle a copy.', {
                                version: skill.version
                              })}
                      </span>
                    </span>
                    <span className="text-xs capitalize text-muted-foreground">
                      {skill.kind === 'builtin'
                        ? t('Featured')
                        : skill.kind === 'owned'
                          ? t('Owned')
                          : t('Installed')}
                    </span>
                  </label>
                )
              })}
            </div>
            <InlineNotice role="status" level="info">
              <strong>{t('What the package carries')}</strong>
              <p className="text-muted-foreground">
                {t(
                  'Only checked Skills are bundled. Connector names are imported as selected references; full access can only be chosen later in the configuration page.'
                )}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {t('Connectors:')}{' '}
                {exportPreview.connectorIds.length
                  ? exportPreview.connectorIds.join(', ')
                  : t('None selected')}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('Data sources:')}{' '}
                {exportPreview.databaseIds?.length
                  ? `${exportPreview.databaseIds.slice(0, 6).join(', ')}${
                      exportPreview.databaseIds.length > 6
                        ? ` +${exportPreview.databaseIds.length - 6}`
                        : ''
                    }`
                  : t('None selected')}
              </p>
              {exportPreview.databaseIds?.length ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t(
                    'Data-source grants travel in a separate compatibility file. Soma 1.8 clients ignore that file, so they must reauthorize these sources after upgrading.'
                  )}
                </p>
              ) : null}
            </InlineNotice>
            <div className="flex justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  clearExport()
                  onNavigate({ kind: 'list' })
                }}
              >
                {t('Cancel')}
              </Button>
              <Button
                type="button"
                disabled={
                  !exportPreview.canExport || exportBusy || exportChecking || exportValidationFailed
                }
                onClick={() => {
                  setExportBusy(true)
                  setExportError(undefined)
                  void exportSpecialist(exportPreview, includedExportSkillIds)
                    .then((result) => {
                      if (result.saved) setExportSaved(true)
                    })
                    .catch(() =>
                      setExportError(
                        'Could not save this Specialist export. Preview again and retry.'
                      )
                    )
                    .finally(() => setExportBusy(false))
                }}
              >
                {exportBusy ? t('Saving…') : t('Export ZIP')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  if (view.kind === 'edit') {
    // Reuse the existing editor for both ordinary edits and the setup that follows an import.
    const specialist = items.find((item) => item.kind === 'custom' && item.id === view.id)
    if (specialist && specialist.kind === 'custom') {
      if (specialist.origin === 'marketplace') {
        const listing = findMarketplaceListing(
          marketplaceSnapshot,
          specialist.id,
          specialist.marketplaceProvenance?.sourceId
        )
        const sourceMissing =
          marketplaceSnapshot !== undefined &&
          specialist.marketplaceProvenance !== undefined &&
          listing === undefined &&
          !marketplaceSnapshot.sources.some(
            (source) => source.id === specialist.marketplaceProvenance?.sourceId
          )
        return (
          <MarketplaceManagedSpecialistDetail
            specialist={specialist as typeof specialist & { origin: 'marketplace' }}
            update={listing}
            sourceMissing={sourceMissing}
            disabled={catalogReadOnly}
            appearance={appearance}
            backLabel={t('Back to specialists')}
            onBack={() => onNavigate({ kind: 'list' })}
            onAppearanceChange={(patch) =>
              updateSpecialist({
                id: specialist.id,
                revision: specialist.revision,
                ...patch
              }).then(() => undefined)
            }
            onToggle={() => void setEnabled(specialist.id, !specialist.enabled)}
            onDuplicate={
              webPackageImport && !window.api.specialist.duplicate
                ? undefined
                : () =>
                    void duplicateSpecialist(specialist.id).then((draft) =>
                      onNavigate({ kind: 'create', draft })
                    )
            }
            onUpdate={() => {
              if (!listing) return
              onNavigate({
                kind: 'marketplace-release',
                sourceId: listing.sourceId,
                sourceName: listing.sourceName,
                sourceTrust: listing.sourceTrust,
                id: listing.id,
                version: listing.version,
                installedVersion: listing.installedVersion,
                updateAvailable: listing.updateAvailable,
                returnTo: 'list'
              })
            }}
            onUninstall={
              webPackageImport && !window.api.specialist.delete
                ? undefined
                : () => {
                    openDeleteDialog(specialist, 'uninstall')
                    onNavigate({ kind: 'list' })
                  }
            }
          />
        )
      }
      return (
        <div>
          <ResourceTagSummary
            reference={{ resourceType: 'catalog.specialist', resourceId: specialist.id }}
            className="px-5 pt-5"
            onOpenTag={onOpenTag}
          />
          <SpecialistEditor
            key={specialist.id}
            editSpecialist={specialist}
            existingNames={items.flatMap((item) =>
              item.kind === 'custom' && item.id !== view.id ? [item.name] : []
            )}
            onCancel={() => onNavigate({ kind: 'list' })}
            onSave={async () => onNavigate({ kind: 'list' })}
            onSaveEdit={async (input) => {
              await updateSpecialist(input)
              onNavigate({ kind: 'list' })
            }}
            onReload={async () => {
              // Load the fresh list and read the result from the store directly —
              // not from the render closure, which captured the pre-load items.
              await load({ force: true })
              const refreshed = useSpecialistStore
                .getState()
                .items.find((item) => item.kind === 'custom' && item.id === view.id)
              if (refreshed && refreshed.kind === 'custom') return refreshed
              return undefined
            }}
            onOpenSkillDetail={onOpenSkillDetail}
            onOpenConnectorDetail={onOpenConnectorDetail}
          />
        </div>
      )
    }
    // Profile no longer exists (deleted/stale) — fall through to the list.
  }

  if (view.kind === 'import') {
    const summary = packagePreview?.summary
    const blocking = packagePreview?.diagnostics.some((item) => item.severity === 'error') ?? false
    const skillConflicts = specialistSkillConflicts(summary?.skills)
    const conflictsResolved = skillConflicts.every(
      (skill) => skillConflictResolutions[skill.id] !== undefined
    )
    const canInstallPackage = Boolean(packagePreview && !blocking && conflictsResolved)
    const conflictResolutionList = skillConflictResolutionList(
      skillConflicts,
      skillConflictResolutions
    )
    const diagnosticsBySeverity = packagePreview
      ? {
          error: packagePreview.diagnostics.filter((item) => item.severity === 'error'),
          warning: packagePreview.diagnostics.filter((item) => item.severity === 'warning'),
          info: packagePreview.diagnostics.filter((item) => item.severity === 'info')
        }
      : { error: [], warning: [], info: [] }
    return (
      <div className="p-5">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {packagePreview ? t('Import ZIP · Preview') : t('Import ZIP')}
            </p>
            <h2 className="mt-1 text-xl font-semibold">
              {packagePreview
                ? canInstallPackage
                  ? t('Ready to continue')
                  : skillConflicts.length > 0 && !blocking
                    ? t('Resolve Skill conflicts')
                    : t('Cannot continue')
                : t('Import a Specialist package')}
              {packagePreview ? (
                <span
                  role="status"
                  className={`ml-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
                    canInstallPackage
                      ? 'bg-success-000/10 text-success-000'
                      : blocking
                        ? 'bg-danger-000/10 text-danger-000'
                        : 'bg-status-warning-surface/10 dark:bg-status-warning-dark-surface/10 text-status-warning-foreground dark:text-status-warning-dark-foreground'
                  }`}
                >
                  {canInstallPackage
                    ? t('✓ Installable')
                    : blocking
                      ? t('× Not installable')
                      : t('Action required')}
                </span>
              ) : null}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {packagePreview
                ? t(
                    'Import saves this package before configuration. New bundled Skills stay disabled for the Main Agent; existing Skill settings are preserved.'
                  )
                : t('Choose one ZIP containing exactly one Specialist.')}
            </p>
          </div>
          <Button type="button" variant="outline" onClick={() => onNavigate({ kind: 'list' })}>
            {t('Back')}
          </Button>
        </div>

        {!packagePreview ? (
          <div className="rounded-xl border border-border p-6 text-center">
            <Upload className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold">{t('Select a Specialist ZIP')}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('The package will be safely parsed and previewed before it is saved.')}
            </p>
            <p className="mt-4 text-xs text-muted-foreground">
              {t('Limits: 50 MB compressed · 200 MB uncompressed · 2,000 files · 25 MB per file')}
            </p>
            <p className="mx-auto mt-2 max-w-xl text-xs text-muted-foreground">
              {t(
                'The ZIP contains app metadata, the specialist.json you fill in, and a README.txt guide. Skills placed in the skills folder are discovered automatically.'
              )}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={templateSaving}
                onClick={downloadTemplate}
              >
                <Download data-icon="inline-start" aria-hidden="true" />
                {templateSaving ? t('Saving template…') : t('Download template')}
              </Button>
              <Button
                type="button"
                disabled={packageBusy || !packageImportAvailable}
                onClick={() => {
                  setPackageErrorCode(undefined)
                  setTemplateSaveError(undefined)
                  setSkillConflictResolutions({})
                  setPackageBusy(true)
                  void selectPackage()
                    .catch((error: unknown) =>
                      setTemplateSaveError(
                        error instanceof Error &&
                          error.message.includes('Two Web Specialist imports are already active.')
                          ? t(
                              'Two Web Specialist imports are already active. Finish or cancel one, then try again.'
                            )
                          : t('Could not import Specialist ZIP. Try again.')
                      )
                    )
                    .finally(() => setPackageBusy(false))
                }}
              >
                {packageUploadPercent === undefined
                  ? t('Choose ZIP')
                  : t('Uploading Specialist ZIP… {{percent}}%', { percent: packageUploadPercent })}
              </Button>
            </div>
            {templateSaveError ? (
              <ErrorNotice
                inline
                role="alert"
                tone="amber"
                className="mt-4"
                description={t(templateSaveError)}
              />
            ) : null}
          </div>
        ) : (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Specialist ZIP preview')}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border p-4 text-sm">
              <div>
                <span className="block text-xs text-muted-foreground">{t('Specialist')}</span>
                {summary?.name ?? t('Unknown')}
              </div>
              <div>
                <span className="block text-xs text-muted-foreground">{t('Immutable ID')}</span>
                {summary?.id ?? t('Unknown')}
              </div>
              <div>
                <span className="block text-xs text-muted-foreground">{t('Package version')}</span>
                {summary?.version ?? t('Unknown')}
              </div>
            </div>

            <section className="rounded-xl border border-border p-4">
              <h3 className="text-sm font-semibold">{t('Skills')}</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {summary?.bundledSkillIds.length
                  ? t('Bundled: {{skills}}', { skills: summary.bundledSkillIds.join(', ') })
                  : t('No bundled Skills')}
              </p>
              {summary?.skills?.length ? (
                <div className="mt-3 space-y-2">
                  {summary.skills.map((skill) => (
                    <details key={skill.id} className="rounded-lg border border-border px-3 py-2">
                      <summary className="cursor-pointer text-xs font-medium">
                        {skill.id} · {skill.version} ·{' '}
                        {skill.disposition
                          .split('-')
                          .map((part, index) =>
                            index === 0 ? `${part[0]?.toUpperCase()}${part.slice(1)}` : part
                          )
                          .join(' ')}
                      </summary>
                      {skill.reason ? (
                        <p className="mt-2 text-xs text-muted-foreground">{skill.reason}</p>
                      ) : null}
                      <ul className="mt-2 list-inside list-disc text-xs text-muted-foreground">
                        {skill.files.map((file) => (
                          <li key={file}>{file}</li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              ) : null}
            </section>

            <SpecialistSkillConflictChoices
              conflicts={skillConflicts}
              resolutions={skillConflictResolutions}
              onChange={(skillId, resolution) =>
                setSkillConflictResolutions((current) => ({
                  ...current,
                  [skillId]: resolution
                }))
              }
            />

            {packagePreview.archive ? (
              <section className="rounded-xl border border-border p-4">
                <h3 className="text-sm font-semibold">{t('Archive limits')}</h3>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">{t('Compressed')}</dt>
                    <dd>
                      {formatBytes(packagePreview.archive.compressedBytes, t)} /{' '}
                      {formatBytes(packagePreview.archive.limits.compressedBytes, t)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('Uncompressed')}</dt>
                    <dd>
                      {formatBytes(packagePreview.archive.uncompressedBytes ?? 0, t)} /{' '}
                      {formatBytes(packagePreview.archive.limits.uncompressedBytes, t)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('Files')}</dt>
                    <dd>
                      {packagePreview.archive.fileCount ?? 0} /{' '}
                      {packagePreview.archive.limits.fileCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('Per file')}</dt>
                    <dd>
                      {t('Up to {{size}}', {
                        size: formatBytes(packagePreview.archive.limits.fileBytes, t)
                      })}
                    </dd>
                  </div>
                </dl>
              </section>
            ) : null}

            <section className="rounded-xl border border-border p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('Diagnostics')}</h3>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const json = JSON.stringify(
                        specialistPackageReportFromPreview(packagePreview),
                        null,
                        2
                      )
                      void navigator.clipboard.writeText(json).then(
                        () => setReportStatus(t('Report copied')),
                        () => setReportStatus(t('Could not copy report'))
                      )
                    }}
                  >
                    <Copy data-icon="inline-start" aria-hidden="true" />
                    {t('Copy report')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const save =
                        typeof window.api.specialist.savePackageReport === 'function'
                          ? window.api.specialist.savePackageReport({
                              candidateToken: packagePreview.candidateToken
                            })
                          : window.api.saveBlobFile({
                              suggestedName: 'specialist-package-report.json',
                              mimeType: 'application/json',
                              data: new TextEncoder().encode(
                                JSON.stringify(
                                  specialistPackageReportFromPreview(packagePreview),
                                  null,
                                  2
                                )
                              ).buffer
                            })
                      void save
                        .then((result) =>
                          setReportStatus(result.saved ? t('Report saved') : undefined)
                        )
                        .catch(() => setReportStatus(t('Could not save report')))
                    }}
                  >
                    <Download data-icon="inline-start" aria-hidden="true" />
                    {t('Download JSON')}
                  </Button>
                </div>
              </div>
              {packagePreview.diagnostics.length ? (
                <div className="mt-3 max-h-64 space-y-4 overflow-y-auto pr-2" tabIndex={0}>
                  {SEVERITY_GROUPS.map((group) => {
                    const items = diagnosticsBySeverity[group.severity]
                    if (!items.length) return null
                    return (
                      <div key={group.severity}>
                        <h4 className="text-xs font-semibold">
                          {getSeverityLabel(group.severity, t)} ({items.length})
                        </h4>
                        <ul className="mt-1 space-y-2">
                          {items.map((diagnostic, index) => {
                            const copy = specialistDiagnosticCopy(diagnostic)
                            const SeverityIcon = SEVERITY_ICON[group.severity]
                            return (
                              <li
                                key={`${diagnostic.code}-${index}`}
                                role={group.severity === 'error' ? 'alert' : 'status'}
                                className={`flex gap-2 rounded-md border p-2 text-xs ${SEVERITY_CLASSES[group.severity]}`}
                              >
                                <SeverityIcon
                                  className="mt-0.5 size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <strong className="block">{t(copy.title)}</strong>
                                  <span className="block opacity-80">{t(copy.body)}</span>
                                  {diagnostic.path || diagnostic.relatedId ? (
                                    <span className="mt-0.5 block font-mono text-xs opacity-60">
                                      {diagnostic.path}
                                      {diagnostic.path && diagnostic.relatedId ? ' · ' : ''}
                                      {diagnostic.relatedId
                                        ? t('ID: {{id}}', { id: diagnostic.relatedId })
                                        : ''}
                                    </span>
                                  ) : null}
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div
                  role="status"
                  className="mt-3 flex gap-2 rounded-md border border-green-200 bg-green-50 p-2 text-xs text-green-800"
                >
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <div>
                    <strong className="block">{t('Validation passed')}</strong>
                    <span className="opacity-80">
                      {t('The package can be installed after explicit confirmation.')}
                    </span>
                  </div>
                </div>
              )}
              {reportStatus ? (
                <p role="status" className="mt-2 text-xs text-muted-foreground">
                  {reportStatus}
                </p>
              ) : null}
            </section>

            {packagePreview.overwrite?.modifiedSinceImport ? (
              <ErrorNotice
                inline
                role="alert"
                tone="amber"
                description={t('Local edits will be replaced by this import.')}
              />
            ) : null}
            {packageFailure ? (
              <ErrorNotice role="alert" description={t(packageFailure.body)}>
                <div className="flex flex-wrap gap-2">
                  {packageFailure.previewAgain ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      disabled={packageBusy}
                      onClick={() => {
                        setPackageBusy(true)
                        void cancelPackage()
                          .then(() => {
                            setPackageErrorCode(undefined)
                            return selectPackage()
                          })
                          .finally(() => setPackageBusy(false))
                      }}
                    >
                      {t('Preview again')}
                    </Button>
                  ) : null}
                  {packageFailure.revealStorage ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => void window.api.storage.revealAppStorage()}
                    >
                      {t('Open data folder')}
                    </Button>
                  ) : null}
                </div>
              </ErrorNotice>
            ) : null}
            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void cancelPackage().then(() => onNavigate({ kind: 'list' }))}
              >
                {t('Cancel')}
              </Button>
              <Button
                type="button"
                disabled={packageBusy || !canInstallPackage}
                onClick={() => {
                  if (packagePreview.overwrite) {
                    setOverwriteConfirmationOpen(true)
                    return
                  }
                  setPackageBusy(true)
                  void installPackage({ skillConflictResolutions: conflictResolutionList })
                    .then(async (result) => {
                      if (result.status === 'installed') {
                        // Bundled Skills were just installed on disk; refresh the Skill catalog so the
                        // editor recognizes them as available instead of showing "Missing · unavailable".
                        try {
                          await useSettingsStore.getState().loadSkills(true)
                        } catch {
                          // Best-effort refresh; navigation proceeds so the install result is shown.
                        }
                        onNavigate({ kind: 'edit', id: result.specialist.id })
                      } else {
                        setPackageErrorCode(result.code)
                      }
                    })
                    .finally(() => setPackageBusy(false))
                }}
              >
                {packagePreview.overwrite ? t('Review overwrite') : t('Import and configure')}
              </Button>
            </div>
            {packagePreview.overwrite ? (
              <AlertDialog.Root
                open={overwriteConfirmationOpen}
                onOpenChange={setOverwriteConfirmationOpen}
              >
                <AlertDialog.Portal>
                  <AlertDialog.Overlay className={dialogOverlayClassName} />
                  <AlertDialog.Content
                    className={dialogPanelClassName('w-[min(520px,calc(100vw-2rem))] p-0')}
                  >
                    <div className={dialogHeaderClassName}>
                      <div className="min-w-0">
                        <AlertDialog.Title className={dialogTitleClassName}>
                          {t('Local changes will be permanently replaced')}
                        </AlertDialog.Title>
                      </div>
                      <AlertDialog.Cancel asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('Close')}
                          className={dialogCloseButtonClassName}
                        >
                          <X className="size-4" aria-hidden="true" />
                        </Button>
                      </AlertDialog.Cancel>
                    </div>

                    <div className={dialogBodyClassName}>
                      <AlertDialog.Description className={dialogDescriptionClassName}>
                        {t(
                          'Current local edits are not recoverable after a successful overwrite. A failed atomic install preserves the current version.'
                        )}
                      </AlertDialog.Description>
                      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-xs">
                        <div>
                          <dt className="text-muted-foreground">{t('Current version')}</dt>
                          <dd>{packagePreview.overwrite.currentVersion}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{t('Incoming version')}</dt>
                          <dd>
                            {packagePreview.overwrite.incomingVersion}
                            {packagePreview.diagnostics.some(
                              (item) => item.code === 'specialist.overwrite-downgrade'
                            )
                              ? ` · ${t('downgrade')}`
                              : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{t('Local status')}</dt>
                          <dd>
                            {packagePreview.overwrite.hasImportBaseline
                              ? packagePreview.overwrite.modifiedSinceImport
                                ? t('Modified after import')
                                : t('Unchanged since import')
                              : t('No import baseline')}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{t('Target')}</dt>
                          <dd>{t('Custom Specialist only')}</dd>
                        </div>
                      </dl>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-4"
                        onClick={() => {
                          setExportSaved(false)
                          setExportError(undefined)
                          clearExport()
                          onNavigate({ kind: 'export', id: packagePreview.overwrite!.id })
                        }}
                      >
                        {t('Export current version first')}
                      </Button>
                    </div>

                    <div className={dialogFooterClassName}>
                      <AlertDialog.Cancel asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          className={dialogCancelButtonClassName}
                        >
                          {t('Cancel')}
                        </Button>
                      </AlertDialog.Cancel>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={packageBusy}
                        onClick={() => {
                          setPackageBusy(true)
                          void installPackage({
                            confirmOverwrite: true,
                            skillConflictResolutions: conflictResolutionList
                          })
                            .then(async (result) => {
                              if (result.status === 'installed') {
                                // Bundled Skills were just installed on disk; refresh the Skill catalog
                                // so the editor recognizes them as available after the overwrite.
                                try {
                                  await useSettingsStore.getState().loadSkills(true)
                                } catch {
                                  // Best-effort refresh; navigation proceeds so the install result is shown.
                                }
                                setOverwriteConfirmationOpen(false)
                                onNavigate({ kind: 'edit', id: result.specialist.id })
                              } else setPackageErrorCode(result.code)
                            })
                            .finally(() => setPackageBusy(false))
                        }}
                      >
                        {t('Overwrite and continue')}
                      </Button>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            ) : null}
          </div>
        )}
      </div>
    )
  }

  if (view.kind === 'builtin') {
    const specialist = builtinItems.find((item) => item.id === view.id)
    if (specialist) {
      const displayName = somaSpecialistName(
        specialist.id,
        specialist.displayName ?? specialist.name
      )
      const displayDescription = somaSpecialistSummary(specialist.id, specialist.description)
      const skillIds =
        specialist.capabilityMode === 'selected'
          ? specialist.selectedCapabilities.skillIds
          : specialist.fullAccess.excludedSkillIds
      const connectorIds =
        specialist.capabilityMode === 'selected'
          ? specialist.selectedCapabilities.connectorIds
          : specialist.fullAccess.excludedConnectorIds
      const expertProvidedSkillCount = skillIds.filter(isSomaSpecialistExclusiveSkillId).length
      const detail = somaSpecialistDetail(specialist.id)
      const suitableFor = detail?.suitableFor ?? []
      const examples = detail?.examples ?? []
      const fullAccess = specialist.capabilityMode === 'full'
      return (
        <div className={`${SOMA_DETAIL_COLUMN_CLASS} pb-2`}>
          <div className="flex min-h-8 min-w-0 items-center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={SOMA_DETAIL_BACK_BUTTON_CLASS}
              onClick={() => onNavigate({ kind: 'list' })}
            >
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              {t('Back to specialists')}
            </Button>
          </div>
          <header className={SOMA_DETAIL_HEADER_CLASS}>
            <SpecialistAvatar
              id={specialist.id}
              iconKey={specialist.iconKey}
              colorKey={specialist.colorKey}
              size="lg"
            />
            <div className="mt-5 min-w-0">
              <div className={SOMA_DETAIL_META_CLASS}>
                <span>{t('Research specialists')}</span>
                <span aria-hidden="true" className="text-text-000/20">
                  ·
                </span>
                <span>
                  {t('Included with Soma')} ·{' '}
                  {t('Version {{version}}', { version: specialist.version })}
                </span>
                <span aria-hidden="true" className="text-text-000/20">
                  ·
                </span>
                <span>{t('Read-only')}</span>
              </div>
              <h2 className={SOMA_DETAIL_TITLE_CLASS}>{displayName}</h2>
              <p className={SOMA_DETAIL_SUMMARY_CLASS}>{displayDescription}</p>
            </div>
            <div className={SOMA_DETAIL_ACTION_ROW_CLASS}>
              <Button
                type="button"
                size="sm"
                data-testid="specialist-start-research"
                onClick={() => startSpecialistResearch(specialist.id)}
              >
                {t('For new research')}
                <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-5">
              <ResourceTagSummary
                reference={{ resourceType: 'catalog.specialist', resourceId: specialist.id }}
                onOpenTag={onOpenTag}
              />
            </div>
          </header>

          <div className="pt-8">
            <section className="min-w-0">
              <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('Suitable questions')}</h2>
              {suitableFor.length > 0 ? (
                <ul className="mt-4 grid max-w-[680px] gap-2">
                  {suitableFor.map((item) => (
                    <li
                      key={item}
                      className="flex gap-2 text-[13.5px] leading-[22px] text-text-000/75"
                    >
                      <Check className="mt-1 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={SOMA_DETAIL_BODY_TEXT_CLASS}>{displayDescription}</p>
              )}
            </section>

            <section className={SOMA_DETAIL_SECTION_CLASS}>
              <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('How it works')}</h2>
              <p className={SOMA_DETAIL_BODY_TEXT_CLASS}>
                {t(
                  'It first clarifies the study question and data constraints, then calls the Skills and data connectors bound to this Specialist. Data sources, analysis steps, and conclusions stay in the conversation so you can review and change the scope before sending.'
                )}
              </p>
            </section>

            {examples.length > 0 ? (
              <section className={SOMA_DETAIL_SECTION_CLASS}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('Example questions')}</h2>
                  <p className="max-w-[38ch] text-right text-[12px] leading-5 text-text-000/45">
                    {t('Click a question to select this Specialist and stage it in a new study.')}
                  </p>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {examples.map((example, index) => (
                    <button
                      key={example}
                      type="button"
                      data-testid={`specialist-example-${index}`}
                      onClick={() => startSpecialistResearch(specialist.id, example)}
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

            <SpecialistRuntimeFacts />

            <section className={SOMA_DETAIL_SECTION_CLASS}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>
                  {fullAccess ? t('Excluded') : t('Skills it can call')}
                </h2>
                <span className="text-[12px] tabular-nums text-text-000/45">{skillIds.length}</span>
              </div>
              <p className="mt-2 text-[12px] leading-5 text-text-000/45">
                {fullAccess
                  ? t('Full access to the installed Skill library unless explicitly excluded.')
                  : t('Selected capabilities')}
              </p>
              {!fullAccess && expertProvidedSkillCount > 0 ? (
                <p className="mt-1 text-[12px] leading-4 text-text-000/42">
                  {t('{{value}} provided by this Specialist', {
                    value: expertProvidedSkillCount
                  })}
                </p>
              ) : null}
              {skillIds.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {skillIds.map((skillId) => (
                    <span
                      key={skillId}
                      className={SOMA_DETAIL_TAG_CLASS}
                      title={
                        isSomaSpecialistExclusiveSkillId(skillId)
                          ? t('Provided by this Specialist')
                          : undefined
                      }
                    >
                      {onOpenSkillDetail ? (
                        <button
                          type="button"
                          onClick={() => onOpenSkillDetail(skillId)}
                          className="cursor-pointer"
                        >
                          {presentSomaSkillIdName(skillId)}
                        </button>
                      ) : (
                        presentSomaSkillIdName(skillId)
                      )}
                    </span>
                  ))}
                </div>
              ) : !fullAccess ? (
                <p className="mt-2 text-xs text-text-000/45">{t('None')}</p>
              ) : null}

              <div className="mt-8 flex items-baseline justify-between gap-2 border-t border-border-300/45 pt-6">
                <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>
                  {fullAccess ? t('Excluded') : t('Data connectors')}
                </h2>
                <span className="text-[12px] tabular-nums text-text-000/45">
                  {connectorIds.length}
                </span>
              </div>
              <p className="mt-2 text-[12px] leading-5 text-text-000/45">
                {fullAccess
                  ? t('Full access to installed data connectors unless explicitly excluded.')
                  : t('Selected capabilities')}
              </p>
              {connectorIds.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {connectorIds.map((connectorId) => (
                    <span key={connectorId} className={SOMA_DETAIL_TAG_CLASS}>
                      {onOpenConnectorDetail ? (
                        <button
                          type="button"
                          onClick={() => onOpenConnectorDetail(connectorId)}
                          className="cursor-pointer"
                        >
                          {presentSomaConnectorIdName(connectorId)}
                        </button>
                      ) : (
                        presentSomaConnectorIdName(connectorId)
                      )}
                    </span>
                  ))}
                </div>
              ) : !fullAccess ? (
                <p className="mt-2 text-xs text-text-000/45">{t('None')}</p>
              ) : null}
            </section>

            <SomaSpecialistDependencyPanel
              specialistId={specialist.id}
              fallbackSkillIds={skillIds}
              fallbackConnectorIds={connectorIds}
              ownedSkillIds={specialist.ownedSkillIds}
            />
          </div>
        </div>
      )
    }
  }

  return (
    <div className={appearance === 'library' ? 'pb-2' : 'p-5'}>
      <div
        className={cn(
          'mb-5 flex flex-wrap items-start justify-between gap-3',
          appearance === 'library' && 'mb-4'
        )}
      >
        <div className="min-w-0">
          {appearance === 'settings' ? (
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-base font-semibold text-foreground">
                {t('Specialist library')}
              </h2>
              {availableSpecialistCount > 0 ? (
                <Badge variant="outline" className="tabular-nums text-muted-foreground">
                  {availableSpecialistCount}
                </Badge>
              ) : null}
            </div>
          ) : null}
          <p
            className={cn(
              'text-[13px] leading-5 text-muted-foreground',
              appearance === 'settings' ? 'mt-1' : 'mt-0'
            )}
          >
            {readySpecialistCount > 0
              ? t(
                  '{{installed}} in your library · {{ready}} ready now · {{available}} available to install',
                  {
                    installed: availableSpecialistCount,
                    ready: readySpecialistCount,
                    available: marketplaceCandidates.length
                  }
                )
              : t('{{installed}} in your library · {{available}} available to install', {
                  installed: availableSpecialistCount,
                  available: marketplaceCandidates.length
                })}
          </p>
          {appearance === 'settings' ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t(
                'Specialists are selected per conversation and run on this device; model calls follow your configured provider.'
              )}
            </p>
          ) : null}
        </div>
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            data-settings-anchor="specialists.refresh"
            disabled={isRefreshingMarketplace}
            onClick={() => void refreshMarketplace({ forceRefresh: true })}
            className="whitespace-nowrap"
          >
            <RefreshCw
              data-icon="inline-start"
              className={isRefreshingMarketplace ? 'animate-spin' : undefined}
              aria-hidden="true"
            />
            {t('Refresh library')}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="shrink-0 whitespace-nowrap"
                data-settings-anchor="specialists.add"
              >
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t('Add specialist')}
                <ChevronDown data-icon="inline-end" className="opacity-70" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="gap-2.5"
                disabled={catalogReadOnly || (webPackageImport && !window.api.specialist.create)}
                onSelect={() => onNavigate({ kind: 'create' })}
              >
                <Pencil className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex flex-col">
                  <span>{t('Write from scratch')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('Configure instructions and capabilities yourself')}
                  </span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                className="gap-2.5"
                disabled={!chatProjectId}
                aria-disabled={!chatProjectId}
                onSelect={(event) => {
                  // A disabled item cannot fire onSelect in Radix, but keep the guard explicit so the
                  // intent stays a no-op if the catalog empties between render and click.
                  if (!chatProjectId) {
                    event.preventDefault()
                    return
                  }
                  startChatWithAgent()
                }}
              >
                <MessagesSquare className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="flex flex-col">
                  <span>{t('Chat with agent')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('Start a normal conversation; the agent guides you step by step')}
                  </span>
                </span>
              </DropdownMenuItem>
              {!chatProjectId ? (
                <>
                  <DropdownMenuSeparator />
                  <p className="px-2.5 pb-1 pt-0.5 text-xs text-muted-foreground">
                    {t('Open a project to chat with the agent')}
                  </p>
                </>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2.5"
                disabled={catalogReadOnly || !packageImportAvailable}
                onSelect={() => onNavigate({ kind: 'import' })}
              >
                <Upload className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex flex-col">
                  <span>{t('Import ZIP')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('Preview a package, then finish setup in the existing editor')}
                  </span>
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {marketplaceRefreshFailed || marketplaceUsingCachedMetadata ? (
        <ErrorNotice
          role="status"
          tone="amber"
          className="mb-4"
          description={t('Could not refresh Soma Cloud. Showing the last available data.')}
        />
      ) : null}
      {/* Toolbar */}
      {availableSpecialistCount + marketplaceCandidates.length > 0 ? (
        <div data-slot="specialists-toolbar" className="mb-4 flex flex-wrap items-center gap-2">
          <SettingsSearchInput
            containerClassName="min-w-56"
            className="h-10 text-[13.5px]"
            aria-label={t('Search specialists')}
            placeholder={t('Search specialists…')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Select value={filter} onValueChange={(value) => setFilter(value as CategoryFilter)}>
            <SelectTrigger
              aria-label={t('Filter specialists by category')}
              className="w-44 shrink-0"
            >
              <span>{getFilterLabel(filter, t)}</span>
            </SelectTrigger>
            <SelectContent>
              {(['all', 'installed', 'ready', 'needs-setup', 'custom', 'available'] as const).map(
                (key) => (
                  <SelectItem key={key} value={key}>
                    {getFilterLabel(key, t)}
                  </SelectItem>
                )
              )}
            </SelectContent>
          </Select>
          {hasAssignedTags ? (
            <TagFilter
              resourceType="catalog.specialist"
              value={tagFilter}
              onChange={setTagFilter}
              className="w-44 shrink-0"
            />
          ) : null}
        </div>
      ) : null}

      {loadError ? (
        <ErrorNotice
          role="alert"
          className="mb-4"
          description={t('Soma could not load Specialists. Retry to continue.')}
          primaryButton={{ label: t('Retry'), onClick: () => void load({ force: true }) }}
        />
      ) : null}

      {deleteError && !deletingItem ? (
        <ErrorNotice
          role="alert"
          tone="amber"
          className="mb-4"
          description={t(deleteError)}
          secondaryButton={{
            label: t('Dismiss'),
            onClick: () => setDeleteError(undefined)
          }}
        />
      ) : null}

      {catalogReadOnly ? (
        <ErrorNotice
          role="alert"
          tone="red"
          className="mb-4"
          title={t('Some Specialist data could not be read.')}
          description={t('No Specialist changes will be saved until the data is repaired.')}
          primaryButton={{ label: t('Retry'), onClick: () => void load({ force: true }) }}
          secondaryButton={{
            label: t('Open data folder'),
            onClick: () => void window.api.storage.revealAppStorage()
          }}
        />
      ) : null}

      {!isLoaded && !loadError ? (
        <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
      ) : isLoaded ? (
        <div className="flex flex-col gap-6">
          {/* Built-in group: runnable repository profiles. Reviewer stays internal. */}
          {visibleBuiltinItems.length > 0 ? (
            <div data-slot="specialists-source-group" data-source="builtin">
              <div className={specialistGroupHeaderClassName}>
                <span className="min-w-0 truncate text-[13px] font-semibold text-foreground/85">
                  {t('Included with Soma')}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground/65">
                  {visibleBuiltinItems.length}
                </span>
              </div>
              <ul className={specialistCardGridClassName}>
                {visibleBuiltinItems.map((item) => {
                  const displayName = somaSpecialistName(item.id, item.displayName ?? item.name)
                  return (
                    <SpecialistLibraryCard
                      key={item.id}
                      name={displayName}
                      description={somaSpecialistSummary(item.id, item.description)}
                      status={null}
                      avatar={
                        <SpecialistAvatar
                          id={item.id}
                          iconKey={item.iconKey}
                          colorKey={item.colorKey}
                        />
                      }
                      onOpen={() => onNavigate({ kind: 'builtin', id: item.id })}
                      openLabel={t('View {{name}}', { name: displayName })}
                      metadata={
                        <div className={specialistCardFooterClassName}>
                          <div
                            className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
                            data-specialist-metadata-group={item.id}
                          >
                            <button
                              type="button"
                              onClick={() => onNavigate({ kind: 'builtin', id: item.id })}
                              aria-label={t('View {{name}}', {
                                name: displayName
                              })}
                              className="min-w-0 cursor-pointer truncate rounded-md text-left text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {t('Version {{version}}', { version: item.version })}
                            </button>
                            <SomaSpecialistReadinessBadge specialistId={item.id} />
                            <SomaSpecialistSupportBadge specialistId={item.id} />
                            <ResourceTagBadges
                              reference={{
                                resourceType: 'catalog.specialist',
                                resourceId: item.id
                              }}
                              onOpenTag={onOpenTag}
                            />
                          </div>
                        </div>
                      }
                      actions={
                        <ResourceTagMenu
                          reference={{ resourceType: 'catalog.specialist', resourceId: item.id }}
                        />
                      }
                    />
                  )
                })}
              </ul>
            </div>
          ) : null}

          {/* Custom specialists group */}
          {visibleCustomItems.length > 0 ? (
            <div data-slot="specialists-source-group" data-source="custom">
              <div className={specialistGroupHeaderClassName}>
                <span className="min-w-0 truncate text-[13px] font-semibold text-foreground/85">
                  {t('Custom')}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground/65">
                  {visibleCustomItems.length}
                </span>
              </div>

              <ul className={specialistCardGridClassName}>
                {visibleCustomItems.map((item) => {
                  if (item.kind !== 'custom') return null
                  const displayName = somaSpecialistName(item.id, item.displayName ?? item.name)
                  const displayDescription = somaSpecialistSummary(item.id, item.description)
                  return (
                    <SpecialistLibraryCard
                      key={item.id}
                      name={displayName}
                      description={displayDescription}
                      status={null}
                      avatar={
                        <SpecialistAppearancePicker
                          name={displayName}
                          iconKey={item.iconKey}
                          colorKey={item.colorKey}
                          disabled={catalogReadOnly}
                          onChange={(patch) =>
                            updateSpecialist({
                              id: item.id,
                              revision: item.revision,
                              ...patch
                            }).then(() => undefined)
                          }
                        />
                      }
                      onOpen={() => onNavigate({ kind: 'edit', id: item.id })}
                      openLabel={
                        item.setupPending
                          ? t('Continue setup for {{name}}', { name: displayName })
                          : t('Edit {{name}}', { name: displayName })
                      }
                      disabled={catalogReadOnly}
                      metadata={
                        <span
                          className="flex min-w-0 flex-wrap items-center gap-1"
                          data-specialist-metadata-group={item.id}
                        >
                          <button
                            type="button"
                            disabled={catalogReadOnly}
                            onClick={() => onNavigate({ kind: 'edit', id: item.id })}
                            aria-label={
                              item.setupPending
                                ? t('Continue setup for {{name}}', { name: displayName })
                                : t('Edit {{name}}', { name: displayName })
                            }
                            className="flex min-w-0 cursor-pointer flex-wrap items-center gap-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
                          >
                            <Badge
                              variant="outline"
                              className="h-5 px-1.5 text-xs font-normal text-muted-foreground"
                              data-specialist-metadata="capabilities"
                            >
                              {item.setupPending
                                ? t('Setup incomplete')
                                : item.capabilityMode === 'full'
                                  ? t('Full access')
                                  : t('Selected capabilities')}
                            </Badge>
                            {!item.setupPending && item.origin === 'imported' ? (
                              <>
                                <Badge
                                  variant="secondary"
                                  className="h-5 px-1.5 text-xs font-normal"
                                  data-specialist-metadata="source"
                                >
                                  {t('Local import')}
                                </Badge>
                                <Badge
                                  variant="outline"
                                  className="h-5 px-1.5 text-xs font-normal tabular-nums text-muted-foreground"
                                  data-specialist-metadata="version"
                                >
                                  {t('Version {{version}}', {
                                    version: item.packageVersion ?? '0.1.0'
                                  })}
                                </Badge>
                              </>
                            ) : null}
                          </button>
                          <SomaSpecialistReadinessBadge specialistId={item.id} />
                          <SomaSpecialistSupportBadge specialistId={item.id} />
                          <ResourceTagBadges
                            reference={{
                              resourceType: 'catalog.specialist',
                              resourceId: item.id
                            }}
                            onOpenTag={onOpenTag}
                          />
                        </span>
                      }
                      actions={
                        <>
                          <div className="flex min-w-0 items-center gap-1">
                            <ResourceTagMenu
                              reference={{
                                resourceType: 'catalog.specialist',
                                resourceId: item.id
                              }}
                            />
                            <DropdownMenu>
                              <TooltipProvider delayDuration={200}>
                                <Tooltip>
                                  <TooltipTrigger
                                    asChild
                                    onFocus={(event) => {
                                      if (!event.currentTarget.matches(':focus-visible')) {
                                        event.preventDefault()
                                      }
                                    }}
                                  >
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        disabled={exportingId === item.id}
                                        aria-label={t('Actions for {{name}}', {
                                          name: displayName
                                        })}
                                        aria-busy={Boolean(exportingId === item.id)}
                                      >
                                        <span
                                          key={String(exportingId === item.id)}
                                          className="button-feedback"
                                        >
                                          {exportingId === item.id ? (
                                            <span role="status" aria-label={t('Preparing export')}>
                                              <Loader2
                                                className="size-4 animate-spin"
                                                aria-hidden="true"
                                              />
                                            </span>
                                          ) : (
                                            <ChevronDown aria-hidden="true" />
                                          )}
                                        </span>
                                      </Button>
                                    </DropdownMenuTrigger>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    {t('Actions for {{name}}', { name: displayName })}
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  className="gap-2 text-xs"
                                  disabled={
                                    catalogReadOnly ||
                                    (webPackageImport && !window.api.specialist.duplicate)
                                  }
                                  onSelect={() =>
                                    void duplicateSpecialist(item.id).then((draft) =>
                                      onNavigate({ kind: 'create', draft })
                                    )
                                  }
                                >
                                  <Copy className="size-3.5" aria-hidden="true" /> {t('Duplicate')}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="gap-2 text-xs"
                                  disabled={
                                    webPackageImport && !window.api.specialist.exportSpecialist
                                  }
                                  onSelect={() => void runDirectExport(item.id)}
                                >
                                  <Download className="size-3.5" aria-hidden="true" />{' '}
                                  {t('Export ZIP')}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="gap-2 text-xs text-destructive"
                                  disabled={
                                    catalogReadOnly ||
                                    (webPackageImport && !window.api.specialist.delete)
                                  }
                                  onSelect={() => openDeleteDialog(item, 'delete')}
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" /> {t('Delete')}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                          {item.setupPending ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="shrink-0"
                              disabled={catalogReadOnly}
                              aria-label={t('Continue setup for {{name}}', {
                                name: displayName
                              })}
                              onClick={() => onNavigate({ kind: 'edit', id: item.id })}
                            >
                              {t('Continue setup')}
                            </Button>
                          ) : (
                            <SettingsToggle
                              enabled={item.enabled}
                              disabled={catalogReadOnly}
                              aria-label={t('Toggle {{name}}', {
                                name: displayName
                              })}
                              onToggle={() => void setEnabled(item.id, !item.enabled)}
                            />
                          )}
                        </>
                      }
                    />
                  )
                })}
              </ul>
            </div>
          ) : null}

          {/* Cloud-delivered Specialists are installed packages, not editable custom drafts. */}
          {visibleMarketplaceItems.length > 0 ? (
            <div data-slot="specialists-source-group" data-source="marketplace">
              <div className={specialistGroupHeaderClassName}>
                <span className="min-w-0 truncate text-[13px] font-semibold text-foreground/85">
                  {t('Installed')}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground/65">
                  {visibleMarketplaceItems.length}
                </span>
              </div>
              <ul className={specialistCardGridClassName}>
                {visibleMarketplaceItems.map((item) => {
                  if (item.kind !== 'custom' || item.origin !== 'marketplace') return null
                  const displayName = somaSpecialistName(item.id, item.displayName ?? item.name)
                  const displayDescription = somaSpecialistSummary(item.id, item.description)
                  const listing = findMarketplaceListing(
                    marketplaceSnapshot,
                    item.id,
                    item.marketplaceProvenance?.sourceId
                  )
                  const sourceMissing =
                    marketplaceSnapshot !== undefined &&
                    item.marketplaceProvenance !== undefined &&
                    listing === undefined &&
                    !marketplaceSnapshot.sources.some(
                      (source) => source.id === item.marketplaceProvenance?.sourceId
                    )
                  return (
                    <SpecialistLibraryCard
                      key={item.id}
                      name={displayName}
                      description={displayDescription}
                      status={
                        <>
                          <Check className="size-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{t('Installed')}</span>
                        </>
                      }
                      statusTone="primary"
                      avatar={
                        <SpecialistAppearancePicker
                          name={displayName}
                          iconKey={item.iconKey}
                          colorKey={item.colorKey}
                          disabled={catalogReadOnly}
                          onChange={(patch) =>
                            updateSpecialist({
                              id: item.id,
                              revision: item.revision,
                              ...patch
                            }).then(() => undefined)
                          }
                        />
                      }
                      onOpen={() => onNavigate({ kind: 'edit', id: item.id })}
                      openLabel={t('View {{name}}', { name: displayName })}
                      metadata={
                        <span
                          className="flex min-w-0 flex-wrap items-center gap-1"
                          data-specialist-metadata-group={item.id}
                        >
                          <button
                            type="button"
                            onClick={() => onNavigate({ kind: 'edit', id: item.id })}
                            aria-label={t('View {{name}}', { name: displayName })}
                            className="flex min-w-0 cursor-pointer flex-wrap items-center gap-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Badge
                              variant="outline"
                              className="h-5 px-1.5 text-xs font-normal tabular-nums text-muted-foreground"
                              data-specialist-metadata="version"
                            >
                              {t('Version {{version}}', {
                                version: item.packageVersion ?? '0.1.0'
                              })}
                            </Badge>
                            {listing?.updateAvailable ? (
                              <Badge className="h-5 border-primary/20 bg-primary/10 px-1.5 text-xs font-normal text-primary">
                                {t('Update available')}
                              </Badge>
                            ) : null}
                            {sourceMissing ? (
                              <Badge className="h-5 border-status-warning-foreground/30 bg-status-warning-surface/10 px-1.5 text-xs font-normal text-status-warning-foreground dark:border-status-warning-dark-foreground/30 dark:bg-status-warning-dark-surface/10 dark:text-status-warning-dark-foreground">
                                {t('Updates unavailable')}
                              </Badge>
                            ) : null}
                          </button>
                          <SomaSpecialistReadinessBadge specialistId={item.id} />
                          <SomaSpecialistSupportBadge specialistId={item.id} />
                          <ResourceTagBadges
                            reference={{
                              resourceType: 'catalog.specialist',
                              resourceId: item.id
                            }}
                            onOpenTag={onOpenTag}
                          />
                        </span>
                      }
                      actions={
                        <>
                          <div className="flex min-w-0 items-center gap-1">
                            <ResourceTagMenu
                              reference={{
                                resourceType: 'catalog.specialist',
                                resourceId: item.id
                              }}
                            />
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={t('Actions for {{name}}', {
                                    name: displayName
                                  })}
                                >
                                  <ChevronDown aria-hidden="true" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  className="gap-2 text-xs"
                                  disabled={
                                    catalogReadOnly ||
                                    (webPackageImport && !window.api.specialist.duplicate)
                                  }
                                  onSelect={() =>
                                    void duplicateSpecialist(item.id).then((draft) =>
                                      onNavigate({ kind: 'create', draft })
                                    )
                                  }
                                >
                                  <Copy className="size-3.5" aria-hidden="true" />
                                  {t('Create editable copy')}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="gap-2 text-xs text-destructive"
                                  disabled={
                                    catalogReadOnly ||
                                    (webPackageImport && !window.api.specialist.delete)
                                  }
                                  onSelect={() => openDeleteDialog(item, 'uninstall')}
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />{' '}
                                  {t('Uninstall')}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            {listing?.updateAvailable ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="hidden shrink-0 sm:inline-flex"
                                onClick={() =>
                                  onNavigate({
                                    kind: 'marketplace-release',
                                    sourceId: listing.sourceId,
                                    sourceName: listing.sourceName,
                                    sourceTrust: listing.sourceTrust,
                                    id: listing.id,
                                    version: listing.version,
                                    installedVersion: listing.installedVersion,
                                    updateAvailable: listing.updateAvailable,
                                    returnTo: 'list'
                                  })
                                }
                              >
                                {t('Update', { context: 'verb' })}
                              </Button>
                            ) : null}
                          </div>
                          <SettingsToggle
                            enabled={item.enabled}
                            disabled={catalogReadOnly}
                            aria-label={t('Toggle {{name}}', {
                              name: displayName
                            })}
                            onToggle={() => void setEnabled(item.id, !item.enabled)}
                          />
                        </>
                      }
                    />
                  )
                })}
              </ul>
            </div>
          ) : null}
          {/* Uninstalled cloud listings stay visible here so users do not need to leave the
              Specialist library just to discover what they can add. */}
          {visibleMarketplaceCandidates.length > 0 ? (
            <div data-slot="specialists-source-group" data-source="marketplace-available">
              <div className={specialistGroupHeaderClassName}>
                <span className="min-w-0 truncate text-[13px] font-semibold text-foreground/85">
                  {t('Available to install')}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground/65">
                  {visibleMarketplaceCandidates.length}
                </span>
              </div>
              <ul className={specialistCardGridClassName}>
                {visibleMarketplaceCandidates.map((item) => {
                  const displayName = somaSpecialistName(item.id, item.displayName)
                  const displayDescription = somaSpecialistSummary(item.id, item.summary)
                  const openRelease = (): void => {
                    onNavigate({
                      kind: 'marketplace-release',
                      sourceId: item.sourceId,
                      sourceName: item.sourceName,
                      sourceTrust: item.sourceTrust,
                      id: item.id,
                      version: item.version,
                      installedVersion: item.installedVersion,
                      updateAvailable: item.updateAvailable,
                      returnTo: 'list'
                    })
                  }
                  return (
                    <SpecialistLibraryCard
                      key={`${item.sourceId}:${item.id}`}
                      name={displayName}
                      description={displayDescription}
                      status={t('Available to install')}
                      avatar={
                        <span className="flex size-9 shrink-0 items-center justify-center">
                          <SpecialistAvatar id={item.id} />
                        </span>
                      }
                      metadata={
                        <span className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
                          <Badge
                            variant="outline"
                            className="h-5 px-1.5 text-xs font-normal tabular-nums text-muted-foreground"
                          >
                            v{item.version}
                          </Badge>
                          <SomaSpecialistReadinessBadge specialistId={item.id} state="available" />
                          <SomaSpecialistSupportBadge specialistId={item.id} />
                        </span>
                      }
                      actions={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ml-auto shrink-0"
                          onClick={openRelease}
                        >
                          {t('View details')}
                        </Button>
                      }
                      onOpen={openRelease}
                      openLabel={t('View {{name}}', { name: displayName })}
                    />
                  )
                })}
              </ul>
            </div>
          ) : null}
          {visibleItemCount === 0 ? (
            noSpecialistsAtAll ? (
              <div className="px-4 py-14 text-center">
                <p className="text-sm font-medium text-foreground">
                  {t('No Specialists installed yet.')}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('Add a Specialist to get started.')}
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center rounded-lg border border-dashed border-border px-4 py-10 text-center">
                <SearchX className="size-5 text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-foreground">
                  {query.trim()
                    ? t('No Specialists match “{{query}}”.', { query: query.trim() })
                    : filter === 'installed'
                      ? t('No installed Specialists match these filters.')
                      : t('No Specialists match this filter.')}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={resetListFilters}
                >
                  {t('Show all Specialists')}
                </Button>
              </div>
            )
          ) : null}
        </div>
      ) : null}

      {/* Delete confirmation dialog */}
      {/*
       * Hallmark · component: destructive disclosure · genre: modern-minimal · theme: project tokens
       * states: default · hover · focus · active · disabled · loading · error · success (quiet close)
       * contrast: semantic foreground / muted / destructive tokens
       * pre-emit critique: P5 H5 E5 S5 R5 V4 · hierarchy: title→impact→optional cleanup→action
       * structure: destructive-disclosure · motion: transform/opacity only · slop: pass
       */}
      <AlertDialog.Root
        open={deletingItem !== null}
        onOpenChange={(open) => {
          if (!open && !deleteBusy) {
            setDeletingItem(null)
          }
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className={dialogOverlayClassName} />
          <AlertDialog.Content
            className={dialogPanelClassName('w-[min(520px,calc(100vw-2rem))] max-h-[85vh] p-0')}
          >
            <div className={dialogHeaderClassName}>
              <div className="min-w-0">
                <AlertDialog.Title className={dialogTitleClassName}>
                  {dialogDeletingItem?.action === 'uninstall'
                    ? t('Uninstall “{{name}}”?', { name: dialogDeletingItem.name })
                    : t('Delete “{{name}}”?', { name: dialogDeletingItem?.name ?? '' })}
                </AlertDialog.Title>
              </div>
              <AlertDialog.Cancel asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Close')}
                  className={dialogCloseButtonClassName}
                  disabled={deleteBusy}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </AlertDialog.Cancel>
            </div>

            <div className={`${dialogBodyClassName} overflow-y-auto`}>
              <AlertDialog.Description className={dialogDescriptionClassName}>
                {dialogDeletingItem?.action === 'uninstall'
                  ? t(
                      'This removes this Specialist from this device. Conversations using it will no longer be able to use it.'
                    )
                  : t(
                      'This permanently deletes the Specialist. Conversations using it will no longer be able to use it.'
                    )}
              </AlertDialog.Description>
              {visibleDeleteSkills?.length ? (
                <Collapsible.Root
                  open={deleteSkillsExpanded}
                  onOpenChange={setDeleteSkillsExpanded}
                  className="mt-4 overflow-hidden rounded-lg border border-border"
                >
                  <div className="flex items-center gap-2 p-2">
                    <Collapsible.Trigger asChild>
                      <button
                        type="button"
                        aria-controls="specialist-delete-skills"
                        className="group flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted/80 disabled:pointer-events-none disabled:opacity-50"
                        disabled={deleteBusy}
                      >
                        <ChevronDown
                          className={`size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none ${deleteSkillsExpanded ? '' : '-rotate-90'}`}
                          aria-hidden="true"
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">
                            <Trans
                              i18nKey="Skills you can also delete <muted>(optional)</muted>"
                              components={{
                                muted: <span className="font-normal text-muted-foreground" />
                              }}
                            />
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {t(
                              'Select all selects only deletable Skills. Skills used by the Main Agent or another Specialist will be kept.'
                            )}
                          </span>
                        </span>
                      </button>
                    </Collapsible.Trigger>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 shrink-0 px-3 transition-[color,background-color,border-color,transform] aria-pressed:border-primary/30 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                      aria-pressed={allDeletableDeleteSkillsSelected}
                      disabled={deleteBusy || deletableDeleteSkills.length === 0}
                      onClick={() =>
                        setDeleteSkillIds(
                          allDeletableDeleteSkillsSelected
                            ? new Set()
                            : new Set(deletableDeleteSkills.map((skill) => skill.id))
                        )
                      }
                    >
                      {allDeletableDeleteSkillsSelected ? (
                        <Check data-icon="inline-start" aria-hidden="true" />
                      ) : null}
                      {t(allDeletableDeleteSkillsSelected ? 'Clear selection' : 'Select all')}
                    </Button>
                  </div>
                  <Collapsible.Content id="specialist-delete-skills">
                    <div className="max-h-64 divide-y divide-border overflow-y-auto border-t border-border px-3">
                      {visibleDeleteSkills.map((skill) => {
                        const reasonText =
                          skill.reasons
                            .map((reason) =>
                              reason.code === 'main-enabled'
                                ? t('Used by the Main Agent and will be kept.')
                                : reason.code === 'shared-owner'
                                  ? t('Also owned by another Specialist and will be kept.')
                                  : reason.code === 'referenced'
                                    ? t('Used by another Specialist and will be kept.')
                                    : t('Managed by the app and will be kept.')
                            )
                            .join(' ') ||
                          t('Used only by this Specialist. Select to permanently delete it.')
                        const checkbox = (
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 cursor-pointer accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={deleteBusy || !skill.deletable}
                            checked={deleteSkillIds.has(skill.id)}
                            onChange={(event) =>
                              setDeleteSkillIds((current) => {
                                const next = new Set(current)
                                if (event.target.checked) next.add(skill.id)
                                else next.delete(skill.id)
                                return next
                              })
                            }
                          />
                        )
                        return (
                          <label
                            key={skill.id}
                            className={`flex min-w-0 items-start gap-3 py-3 ${skill.deletable && !deleteBusy ? 'cursor-pointer' : ''}`}
                          >
                            {skill.deletable ? (
                              <span className="mt-0.5 inline-flex">{checkbox}</span>
                            ) : (
                              <TooltipProvider delayDuration={200}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span
                                      data-slot="specialist-delete-disabled-skill"
                                      tabIndex={0}
                                      aria-disabled="true"
                                      aria-label={reasonText}
                                      className="mt-0.5 inline-flex size-4 shrink-0 cursor-not-allowed rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                    >
                                      {checkbox}
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="max-w-xs leading-relaxed">
                                    {reasonText}
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
                                <span className="min-w-0 flex-1 truncate" title={skill.displayName}>
                                  {skill.displayName}
                                </span>
                                <Badge variant="outline" className="shrink-0 text-xs font-normal">
                                  {getSkillSourceLabel(skill.source, t)}
                                </Badge>
                              </span>
                              <span
                                className="block truncate text-xs text-muted-foreground"
                                title={reasonText}
                              >
                                {reasonText}
                              </span>
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  </Collapsible.Content>
                </Collapsible.Root>
              ) : (
                <p className="mt-4 rounded-lg border border-border px-3 py-2.5 text-xs text-muted-foreground">
                  {t('No additional Skills will be deleted.')}
                </p>
              )}
              {deleteError ? (
                <ErrorNotice
                  inline
                  role="alert"
                  tone="amber"
                  className="mt-3"
                  description={t(deleteError)}
                />
              ) : null}
            </div>

            <div className={dialogFooterClassName}>
              <AlertDialog.Cancel asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className={dialogCancelButtonClassName}
                  disabled={deleteBusy}
                >
                  {t('Cancel')}
                </Button>
              </AlertDialog.Cancel>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteBusy}
                onClick={() => {
                  if (!deletingItem || deleteBusy) return
                  const item = deletingItem
                  void (async () => {
                    setDeleteBusy(true)
                    setDeleteError(undefined)
                    try {
                      const result: SpecialistDeleteResult = await deleteSpecialist(
                        item.id,
                        item.revision,
                        [...deleteSkillIds].sort()
                      )
                      if (result.status === 'deleted') {
                        // Deletion already committed. A failed list refresh must not be reported
                        // as a failed deletion or leave the confirmation dialog stuck open.
                        setDeletingItem(null)
                        setDeleteBusy(false)
                        try {
                          await useSettingsStore.getState().loadSkills(true)
                        } catch {
                          setDeleteError(
                            'The Specialist was deleted, but the Skill list could not refresh.'
                          )
                        }
                      } else {
                        const messages: Record<typeof result.code, string> = {
                          'stale-preview':
                            'Skill relationships changed. Refresh the preview and review again.',
                          'revision-conflict':
                            'This Specialist changed. Refresh the preview and review again.',
                          'protected-skill': 'A selected Skill is protected and cannot be deleted.',
                          'protected-target': 'This Specialist is read-only and cannot be deleted.',
                          'recovery-failed':
                            'Storage recovery failed. No new deletion can continue safely.',
                          'rollback-failed':
                            'Deletion rollback failed. Restart before trying again.',
                          'commit-failed': 'Deletion failed and was rolled back.'
                        }
                        setDeleteError(messages[result.code])
                      }
                    } catch (err) {
                      // Reload the list so a retry picks up the current revision.
                      void load({ force: true })
                      setDeleteError(
                        err instanceof Error
                          ? err.message
                          : 'This specialist changed — review and try again.'
                      )
                    } finally {
                      setDeleteBusy(false)
                    }
                  })()
                }}
                aria-busy={Boolean(deleteBusy)}
              >
                <span key={String(deleteBusy)} className="button-feedback">
                  {deleteBusy ? (
                    <Loader2 data-icon="inline-start" className="animate-spin" aria-hidden="true" />
                  ) : null}
                  {dialogDeletingItem?.action === 'uninstall'
                    ? t(deleteBusy ? 'Uninstalling…' : 'Uninstall')
                    : t(deleteBusy ? 'Deleting…' : 'Delete Specialist')}
                </span>
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  )
}

const SpecialistsPanel = (props: SpecialistsPanelProps): React.JSX.Element => {
  if (props.view.kind === 'marketplace-release') {
    return (
      <SpecialistMarketplace
        view={props.view}
        onNavigate={props.onNavigate}
        appearance={props.appearance ?? 'settings'}
      />
    )
  }

  // Discovery and installation now live in the single Specialist library. Keep the legacy
  // `marketplace` route type for old deep links, but land it on that library instead of rendering a
  // second, visually different "Soma Cloud" list.
  return (
    <InstalledSpecialistsPanel
      view={props.view.kind === 'marketplace' ? { kind: 'list' } : props.view}
      onNavigate={props.onNavigate}
      appearance={props.appearance}
      onOpenTag={props.onOpenTag}
      onOpenSkillDetail={props.onOpenSkillDetail}
      onOpenConnectorDetail={props.onOpenConnectorDetail}
    />
  )
}

export { SpecialistsPanel }
