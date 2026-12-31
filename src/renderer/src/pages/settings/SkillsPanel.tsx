import type { SkillsView } from '../../lib/settings-navigation'
import { useResourceSelection, useStickyResourceFilters } from './use-resource-selection'
import { ErrorNotice } from '@/components/error-notice'
import {
  collapseSomaInstalledSkillDuplicates,
  presentSkillDescription,
  presentSkillName
} from '@/pages/soma/resource-catalog'
import {
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Info,
  ChevronRight,
  MessagesSquare,
  Pencil,
  Plus,
  Trash2
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SkillSource } from '@aipoch/skills/document'
import type { SkillView } from '../../../../shared/settings'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useSettingsStore } from '@/stores/settings-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import { useNavigationStore } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'
import { useTagStore } from '@/stores/tag-store'
import { resolveCustomizeProjectId } from '@/lib/last-opened-project'
import { SkillDetailView } from './SkillDetailView'
import { SkillEditor, SkillEditLoader, type SkillEditorLeaveState } from './SkillEditor'
import { SkillImportView } from './SkillImportView'
import { SkillUploadView } from './SkillUploadView'
import { AgentHomeImportView } from './AgentHomeImportView'
import { SkillImportMenu, SkillImportMenuItems } from './SkillImportMenu'
import { SettingsLoadNotice, SettingsRow, SettingsSection, SettingsToggle } from './SettingsLayout'
import { SettingsSearchInput } from './SettingsSearchInput'
import {
  specialistsOwningSkill,
  specialistsUsingSkill,
  type SpecialistUsage
} from './specialist-resource-scope'
import { SkillUsageAgents } from './SkillUsageAgents'
import { ResourceAssignmentControls } from './ResourceAssignmentControls'
import {
  ResourceCategorySelection,
  ResourceSelectionBar,
  ResourceSelectionCheckbox
} from './ResourceCatalogSelection'
import { SkillMarketplace } from './SkillMarketplace'
import { SkillsCleanupDialog } from './SkillsCleanupDialog'
import { skillCleanupKey, type SkillCleanupCandidate } from './skills-cleanup'
import {
  ResourceTagBadges,
  ResourceTagMenu,
  ResourceTagSummary,
  TagFilter
} from './ResourceTagControls'

// The skills panel sub-view, driven by the settings navigation history so each is a breadcrumb page.
export type { SkillsView } from '../../lib/settings-navigation'

type SourceFilter = 'all' | SkillSource
type StatusFilter = 'all' | 'enabled' | 'disabled' | 'unavailable'
const MAIN_AGENT_FILTER = '__main-agent__'

const skillOperationErrorMessage = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^Error:\s*/, '')
}

// Both tables hold catalog keys, not resolved strings: a module-level constant is evaluated once at
// import, so resolved text would pin the language of whichever locale happened to load first and
// never update on a language switch. `as const satisfies` keeps the literals for t()'s key check.
const FILTER_LABEL_KEYS = {
  all: 'All',
  featured: 'Featured',
  imported: 'Imported',
  personal: 'Personal'
} as const satisfies Record<SourceFilter, string>

const SOURCE_GROUPS = [
  {
    source: 'featured',
    labelKey: 'Featured',
    subtitleKey: 'Research skills included with Soma.'
  },
  {
    source: 'imported',
    labelKey: 'Imported',
    subtitleKey: 'Skills you imported into Soma.'
  },
  {
    source: 'personal',
    labelKey: 'Personal',
    subtitleKey: 'Your custom skills.'
  }
] as const satisfies ReadonlyArray<{ source: SkillSource; labelKey: string; subtitleKey: string }>

type SkillsPanelProps = {
  onEditorLeaveStateChange?: (state: SkillEditorLeaveState | null) => void
  onSaved?: () => void
  view: SkillsView
  onNavigate: (view: SkillsView) => void
  onOpenTag?: (tagId: string) => void
  onOpenSpecialist?: (usage: SpecialistUsage) => void
  canImportInstalledSkills?: boolean
  onOpenGitHubCredential?: () => void
}

const SkillsPanel = ({
  view,
  onNavigate,
  onEditorLeaveStateChange,
  onSaved,
  onOpenTag,
  onOpenSpecialist,
  onOpenGitHubCredential,
  canImportInstalledSkills = true
}: SkillsPanelProps): React.JSX.Element => {
  const { t } = useTranslation()
  const skills = useSettingsStore((state) => state.skills)
  const uniqueSkills = useMemo(() => {
    // Canonical duplicate collapsing hides retired copies of an installed Skill. Unavailable
    // personal/imported packages must stay visible so users can diagnose, export, or remove them.
    const cleanupRows = skills.filter(
      (skill) => skill.available === false && skill.source !== 'featured'
    )
    const cleanupKeys = new Set(
      cleanupRows.map(
        (skill) =>
          skill.catalogEntryKey ?? `${skill.source}:${skill.id}:${skill.directoryName ?? ''}`
      )
    )
    const collapsed = collapseSomaInstalledSkillDuplicates(
      skills.filter(
        (skill) =>
          !cleanupKeys.has(
            skill.catalogEntryKey ?? `${skill.source}:${skill.id}:${skill.directoryName ?? ''}`
          )
      )
    )
    return [...collapsed, ...cleanupRows]
  }, [skills])
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const setSkillEnabled = useSettingsStore((state) => state.setSkillEnabled)
  const createSkill = useSettingsStore((state) => state.createSkill)
  const deleteSkill = useSettingsStore((state) => state.deleteSkill)
  const conversationSkillImportEnabled = useSettingsStore(
    (state) => state.conversationSkillImportEnabled
  )
  const setConversationSkillImportEnabled = useSettingsStore(
    (state) => state.setConversationSkillImportEnabled
  )
  const showDisabledSkills = useSettingsStore((state) => state.showDisabledSkills)
  const setShowDisabledSkills = useSettingsStore((state) => state.setShowDisabledSkills)
  const specialistItems = useSpecialistStore((state) => state.items)
  const loadSpecialists = useSpecialistStore((state) => state.load)
  const agentFrameworkId = useSettingsStore((state) => state.agentFrameworkId)
  const projects = useProjectStore((state) => state.projects)
  const [filter, setFilter] = useState<SourceFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [specialistFilter, setSpecialistFilter] = useState('all')
  const [cleanupOpen, setCleanupOpen] = useState(false)
  const [tagFilter, setTagFilter] = useState('all')
  const tagAssignments = useTagStore((state) => state.assignments)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Partial<Record<SkillSource, boolean>>>({})
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | undefined>()
  const [exportError, setExportError] = useState<string | undefined>()
  const [accessError, setAccessError] = useState(false)
  const [exportStatus, setExportStatus] = useState<{ id: string; message: string } | undefined>()
  const [exportingId, setExportingId] = useState<string | undefined>()
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>(
    skillsLoaded ? 'ready' : 'loading'
  )
  const loadRequestRef = useRef(0)
  const exportInFlightRef = useRef(false)
  const { panelRef, filterRef } = useStickyResourceFilters()
  const selection = useResourceSelection({
    resources: uniqueSkills
      .filter((skill) => skill.available !== false)
      .map((skill) => ({
        id: skill.id,
        name: presentSkillName(skill),
        kind: 'skill',
        group: skill.source,
        mainEnabled: skill.enabled,
        mainRequired: skill.activationPolicy === 'always-on',
        deletable: skill.source !== 'featured'
      })),
    onSetMain: setSkillEnabled,
    onDelete: async (id) => {
      const current = useSettingsStore.getState().skills.find((skill) => skill.id === id)
      if (!current || current.available === false || current.source === 'featured')
        throw new Error('Skill unavailable')
      await deleteSkill(id, current.source, current.directoryName)
    }
  })
  const canExportSkills = typeof window.api?.settings?.exportSkill === 'function'
  const unavailableCleanupCandidates = useMemo<SkillCleanupCandidate[]>(
    () =>
      uniqueSkills
        .filter((skill) => skill.available === false && skill.source !== 'featured')
        .map((skill) => {
          const usages = specialistsUsingSkill(specialistItems, skill.id)
          const owners = specialistsOwningSkill(specialistItems, skill.id)
          const blockedReason =
            owners.length === 1
              ? t('Owned by {{name}}. Delete this Skill when deleting that Specialist.', {
                  name: owners[0].name
                })
              : owners.length > 1
                ? t(
                    'Owned by {{count}} Specialists. Delete this Skill when deleting its final owner.',
                    { count: owners.length }
                  )
                : usages.length === 1
                  ? t(
                      'Used by {{name}}. Remove this Skill from that Specialist before deleting it.',
                      { name: usages[0].name }
                    )
                  : usages.length > 1
                    ? t(
                        'Used by {{count}} Specialists. Remove this Skill from them before deleting it.',
                        { count: usages.length }
                      )
                    : undefined
          return {
            key: skillCleanupKey(skill),
            skill,
            ...(blockedReason ? { blockedReason } : {})
          }
        }),
    [specialistItems, t, uniqueSkills]
  )
  const unavailableUserCount = unavailableCleanupCandidates.length
  const hiddenDisabledCount = useMemo(
    () => uniqueSkills.filter((skill) => skill.available !== false && !skill.enabled).length,
    [uniqueSkills]
  )
  const chatProjectId = useMemo(
    () => resolveCustomizeProjectId(projects.filter((project) => project.archivedAt === undefined)),
    [projects]
  )

  const startChatWithAgent = (): void => {
    if (!chatProjectId) return
    useSettingsStore.getState().closeSettings()
    useNavigationStore.getState().startCustomizeConversation(chatProjectId, 'skill')
  }

  const exportSkill = async (
    skill: Pick<SkillView, 'id' | 'source' | 'directoryName' | 'available'>,
    name: string,
    options: { throwOnError?: boolean } = {}
  ): Promise<void> => {
    if (!canExportSkills || exportInFlightRef.current) {
      if (options.throwOnError) throw new Error(t('Could not export this Skill.'))
      return
    }
    exportInFlightRef.current = true
    setExportError(undefined)
    setExportStatus(undefined)
    setExportingId(skill.id)
    try {
      const target =
        skill.available === false && skill.source !== 'featured'
          ? {
              id: skill.id,
              source: skill.source as 'personal' | 'imported',
              ...(skill.directoryName ? { directoryName: skill.directoryName } : {})
            }
          : { id: skill.id }
      const result = await window.api.settings.exportSkill(target)
      if (result.saved)
        setExportStatus({ id: skill.id, message: t('Exported {{name}}.', { name }) })
    } catch (error) {
      // Main-process failures arrive already worded; only the fallback is ours to translate.
      const message = skillOperationErrorMessage(error) || t('Could not export this Skill.')
      setExportError(message)
      if (options.throwOnError) throw new Error(message)
    } finally {
      exportInFlightRef.current = false
      setExportingId(undefined)
    }
  }

  const loadCatalog = async (): Promise<void> => {
    const requestId = ++loadRequestRef.current
    setCatalogState('loading')
    try {
      await loadSkills()
      if (loadRequestRef.current === requestId) setCatalogState('ready')
    } catch {
      if (loadRequestRef.current === requestId) setCatalogState('error')
    }
  }

  const retryCatalog = (): void => {
    void loadCatalog()
  }

  useEffect(() => {
    const requestId = ++loadRequestRef.current
    void loadSkills().then(
      () => {
        if (loadRequestRef.current === requestId) setCatalogState('ready')
      },
      () => {
        if (loadRequestRef.current === requestId) setCatalogState('error')
      }
    )
    return () => {
      loadRequestRef.current += 1
    }
  }, [loadSkills])

  useEffect(() => {
    void loadSpecialists()
  }, [loadSpecialists])

  const specialistOptions = useMemo(
    () =>
      specialistItems
        .flatMap((item) =>
          item.kind === 'reviewer'
            ? []
            : [{ id: item.id, name: item.displayName?.trim() || item.name }]
        )
        .sort((left, right) => left.name.localeCompare(right.name)),
    [specialistItems]
  )

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return uniqueSkills.flatMap((skill) => {
      if (filter !== 'all' && skill.source !== filter) return []
      const available = skill.available !== false
      if (statusFilter === 'all' && !showDisabledSkills && available && !skill.enabled) return []
      if (statusFilter === 'enabled' && (!available || !skill.enabled)) return []
      if (statusFilter === 'disabled' && skill.enabled) return []
      if (statusFilter === 'unavailable' && available) return []
      const usages = available ? specialistsUsingSkill(specialistItems, skill.id) : []
      const owners = available ? specialistsOwningSkill(specialistItems, skill.id) : []
      if (specialistFilter === MAIN_AGENT_FILTER && (!available || !skill.enabled)) return []
      if (
        specialistFilter !== 'all' &&
        specialistFilter !== MAIN_AGENT_FILTER &&
        !usages.some((usage) => usage.id === specialistFilter)
      ) {
        return []
      }
      if (
        tagFilter !== 'all' &&
        !tagAssignments.some(
          (assignment) =>
            assignment.tagId === tagFilter &&
            assignment.resourceType === 'catalog.skill' &&
            assignment.resourceId === skill.id
        )
      ) {
        return []
      }
      if (
        term &&
        !(
          presentSkillName(skill).toLowerCase().includes(term) ||
          skill.name.toLowerCase().includes(term) ||
          presentSkillDescription(skill).toLowerCase().includes(term) ||
          skill.description.toLowerCase().includes(term)
        )
      )
        return []
      return [{ skill, usages, owners }]
    })
  }, [
    filter,
    query,
    showDisabledSkills,
    uniqueSkills,
    specialistFilter,
    specialistItems,
    statusFilter,
    tagAssignments,
    tagFilter
  ])
  if (
    view.kind === 'marketplace' ||
    view.kind === 'marketplace-detail' ||
    view.kind === 'marketplace-batch'
  ) {
    return (
      <SkillMarketplace
        view={view}
        onNavigate={onNavigate}
        onManageLocal={(id) => {
          if (id) onNavigate({ kind: 'detail', id })
          else {
            setFilter('all')
            setSpecialistFilter('all')
            setTagFilter('all')
            setQuery('')
            setCollapsed({})
            onNavigate({ kind: 'list' })
          }
        }}
      />
    )
  }
  if (view.kind === 'detail') {
    return (
      <div>
        <ResourceTagSummary
          reference={{ resourceType: 'catalog.skill', resourceId: view.id }}
          className="px-5 pt-5"
          onOpenTag={onOpenTag}
        />
        <SkillDetailView key={view.id} skillId={view.id} onOpenSpecialist={onOpenSpecialist} />
      </div>
    )
  }
  if (view.kind === 'create') {
    return (
      <SkillEditor
        initial={{ name: '', description: '', body: '' }}
        onLeaveStateChange={onEditorLeaveStateChange}
        onCancel={() => onNavigate({ kind: 'list' })}
        onSave={async (draft) => {
          await createSkill({
            name: draft.name,
            description: draft.description,
            body: draft.body,
            ...(draft.metadata === undefined ? {} : { metadata: draft.metadata }),
            references: draft.references
          })
          ;(onSaved ?? (() => onNavigate({ kind: 'list' })))()
        }}
      />
    )
  }
  if (view.kind === 'edit') {
    return (
      <div>
        <ResourceTagSummary
          reference={{ resourceType: 'catalog.skill', resourceId: view.id }}
          className="px-5 pt-5"
          onOpenTag={onOpenTag}
        />
        <SkillEditLoader
          key={view.id}
          skillId={view.id}
          onLeaveStateChange={onEditorLeaveStateChange}
          onSaved={onSaved}
          onDone={() => onNavigate({ kind: 'list' })}
        />
      </div>
    )
  }
  if (view.kind === 'import') {
    return (
      <SkillImportView onImported={() => undefined} onOpenCredentials={onOpenGitHubCredential} />
    )
  }
  if (view.kind === 'import-agent-home') {
    return canImportInstalledSkills ? (
      <AgentHomeImportView key={agentFrameworkId} onImported={() => undefined} />
    ) : (
      <div className="p-5 text-sm text-muted-foreground">
        {t('Installed-skill import is available in the desktop app.')}
      </div>
    )
  }
  if (view.kind === 'upload') {
    return (
      <SkillUploadView
        onUploaded={() => onNavigate({ kind: 'list' })}
        onWriteInstead={() => onNavigate({ kind: 'create' })}
      />
    )
  }
  const groups = SOURCE_GROUPS.filter((group) => filter === 'all' || filter === group.source)

  if (skills.length === 0 && catalogState !== 'ready') {
    return (
      <div className="p-5">
        <SettingsLoadNotice
          state={catalogState === 'error' ? 'error' : 'loading'}
          loadingLabel={t('Loading Skills…')}
          errorMessage={t('Soma could not load Skills.')}
          onRetry={retryCatalog}
        />
      </div>
    )
  }

  return (
    <div ref={panelRef} className="p-5">
      <div
        className="mb-4 flex flex-wrap items-center justify-between gap-3"
        data-slot="skills-header"
      >
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          {t('Installed')}
          <Badge variant="outline" className="tabular-nums">
            {uniqueSkills.filter((skill) => skill.available !== false).length}
          </Badge>
        </h3>
        <div data-slot="skills-action-bar" className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="shrink-0" data-settings-anchor="skills.add">
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t('Add skill')}
                <ChevronDown data-icon="inline-end" className="opacity-70" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="gap-2.5"
                disabled={!chatProjectId}
                onSelect={startChatWithAgent}
              >
                <MessagesSquare className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex flex-col">
                  <span>{t('Chat with agent')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('Describe it in a new session')}
                  </span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem className="gap-2.5" onSelect={() => onNavigate({ kind: 'create' })}>
                <Pencil className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex flex-col">
                  <span>{t('Write from scratch')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('Open the skill creator')}
                  </span>
                </span>
              </DropdownMenuItem>
              <SkillImportMenuItems
                onUploadSkills={() => onNavigate({ kind: 'upload' })}
                onImportFromGitHub={() => onNavigate({ kind: 'import' })}
                onImportInstalledSkills={
                  canImportInstalledSkills
                    ? () => onNavigate({ kind: 'import-agent-home' })
                    : undefined
                }
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div
        ref={filterRef}
        className="sticky top-0 z-20 -mx-5 mb-2 space-y-2 border-b border-border/60 bg-card px-5 py-3"
      >
        <div data-slot="skills-filter-bar" className="flex flex-wrap items-center gap-2">
          <Select value={filter} onValueChange={(value) => setFilter(value as SourceFilter)}>
            <SelectTrigger aria-label={t('Filter skills by source')} className="w-36">
              <span>{t(FILTER_LABEL_KEYS[filter])}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('All')}</SelectItem>
              <SelectItem value="featured">{t('Featured')}</SelectItem>
              <SelectItem value="imported">{t('Imported')}</SelectItem>
              <SelectItem value="personal">{t('Personal')}</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as StatusFilter)}
          >
            <SelectTrigger aria-label={t('Filter skills by status')} className="w-36">
              <span>
                {statusFilter === 'all'
                  ? t('All')
                  : statusFilter === 'enabled'
                    ? t('Enabled')
                    : statusFilter === 'disabled'
                      ? t('Disabled')
                      : t('Unavailable')}
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('All')}</SelectItem>
              <SelectItem value="enabled">{t('Enabled')}</SelectItem>
              <SelectItem value="disabled">{t('Disabled')}</SelectItem>
              <SelectItem value="unavailable">{t('Unavailable')}</SelectItem>
            </SelectContent>
          </Select>
          {hiddenDisabledCount > 0 ? (
            <Button
              type="button"
              variant={showDisabledSkills ? 'secondary' : 'outline'}
              size="sm"
              aria-label={t('Show disabled Skills')}
              aria-pressed={showDisabledSkills}
              onClick={() => void setShowDisabledSkills(!showDisabledSkills)}
            >
              {showDisabledSkills ? (
                <Eye className="size-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="size-3.5" aria-hidden="true" />
              )}
              {showDisabledSkills
                ? t('Hide disabled')
                : t('Show disabled ({{total}})', { total: hiddenDisabledCount })}
            </Button>
          ) : null}
          {unavailableUserCount > 0 ? (
            <>
              <Button
                type="button"
                variant={statusFilter === 'unavailable' ? 'secondary' : 'outline'}
                size="sm"
                aria-pressed={statusFilter === 'unavailable'}
                onClick={() =>
                  setStatusFilter((current) => (current === 'unavailable' ? 'all' : 'unavailable'))
                }
              >
                {t('Unavailable')} ({unavailableUserCount})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCleanupOpen(true)}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                {t('Clean up ({{total}})', { total: unavailableUserCount })}
              </Button>
            </>
          ) : null}
          <Select value={specialistFilter} onValueChange={setSpecialistFilter}>
            <SelectTrigger aria-label={t('Filter Skills by agent')} className="w-48">
              <span>
                {specialistFilter === 'all'
                  ? t('All Agents/Specialists')
                  : specialistFilter === MAIN_AGENT_FILTER
                    ? t('Main Agent')
                    : specialistOptions.find((item) => item.id === specialistFilter)?.name}
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('All Agents/Specialists')}</SelectItem>
              <SelectItem value={MAIN_AGENT_FILTER}>{t('Main Agent')}</SelectItem>
              {specialistOptions.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <TagFilter resourceType="catalog.skill" value={tagFilter} onChange={setTagFilter} />
          <SettingsSearchInput
            containerClassName="basis-full min-w-0"
            aria-label={t('Search skills')}
            placeholder={t('Search skills…')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      {accessError ? (
        <ErrorNotice
          inline
          role="alert"
          tone="amber"
          className="mb-3"
          description={t('Could not update resource access. Refresh and try again.')}
        />
      ) : null}
      {exportError ? (
        <ErrorNotice inline role="alert" tone="amber" className="mb-3" description={exportError} />
      ) : null}

      {catalogState === 'error' && skills.length > 0 ? (
        <SettingsLoadNotice
          state="error"
          loadingLabel={t('Loading Skills…')}
          errorMessage={t('Soma could not load Skills.')}
          onRetry={retryCatalog}
          className="mb-3"
        />
      ) : null}

      {/* Search now lands on category selection, which replaces the separate Manage page. */}
      <div
        data-settings-anchor="skills.manage"
        role="region"
        aria-label={t('Manage skills')}
        className="flex flex-col gap-4"
      >
        {groups.map((group) => {
          const rows = visible.filter(({ skill }) => skill.source === group.source)
          const expanded = !collapsed[group.source]

          return (
            <div key={group.source} data-slot="skills-source-group" data-source={group.source}>
              <div className="sticky top-[var(--resource-filter-height,0px)] z-10 -mx-5 flex items-center justify-between gap-3 bg-card px-5 py-2">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() =>
                    setCollapsed((prev) => ({ ...prev, [group.source]: !prev[group.source] }))
                  }
                  className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="flex items-center gap-1 text-sm font-semibold text-foreground">
                    {t(group.labelKey)}
                    <ChevronDown
                      className={`size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${
                        expanded ? '' : '-rotate-90'
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="text-xs text-muted-foreground">{t(group.subtitleKey)}</span>
                </button>
                <ResourceCategorySelection
                  selection={selection}
                  group={group.source}
                  label={t(group.labelKey)}
                  ids={rows
                    .filter(({ skill }) => skill.available !== false)
                    .map(({ skill }) => skill.id)}
                />
                {group.source === 'imported' ? (
                  <SkillImportMenu
                    onUploadSkills={() => onNavigate({ kind: 'upload' })}
                    onImportFromGitHub={() => onNavigate({ kind: 'import' })}
                    onImportInstalledSkills={
                      canImportInstalledSkills
                        ? () => onNavigate({ kind: 'import-agent-home' })
                        : undefined
                    }
                  />
                ) : null}
              </div>

              {expanded ? (
                rows.length > 0 ? (
                  <ul className="mt-2 flex flex-col">
                    {rows.map(({ skill, usages, owners }) => {
                      const available = skill.available !== false
                      const unavailableLabel =
                        skill.availability === 'incompatible-version'
                          ? skill.versionRange
                            ? t('Requires Soma {{version}}', { version: skill.versionRange })
                            : t('Incompatible version')
                          : t('Identity conflict')
                      const deleteBlockedReason =
                        owners.length === 1
                          ? t(
                              'Owned by {{name}}. Delete this Skill when deleting that Specialist.',
                              { name: owners[0].name }
                            )
                          : owners.length > 1
                            ? t(
                                'Owned by {{count}} Specialists. Delete this Skill when deleting its final owner.',
                                { count: owners.length }
                              )
                            : usages.length === 1
                              ? t(
                                  'Used by {{name}}. Remove this Skill from that Specialist before deleting it.',
                                  { name: usages[0].name }
                                )
                              : usages.length > 1
                                ? t(
                                    'Used by {{count}} Specialists. Remove this Skill from them before deleting it.',
                                    { count: usages.length }
                                  )
                                : undefined
                      return (
                        <li
                          key={skill.catalogEntryKey ?? skill.id}
                          data-slot="settings-list-row"
                          className="-mx-2 flex items-center gap-2"
                        >
                          {available ? (
                            <ResourceSelectionCheckbox
                              selection={selection}
                              resource={{
                                id: skill.id,
                                name: presentSkillName(skill),
                                kind: 'skill',
                                group: skill.source,
                                mainEnabled: skill.enabled
                              }}
                            />
                          ) : null}
                          <div
                            data-slot="resource-row-content"
                            onClick={(event) => {
                              // Keep nested controls and portal events out of row navigation.
                              // Row styles preserve pointer hits on disabled buttons instead of passing through.
                              const target = event.target
                              if (
                                !available ||
                                event.defaultPrevented ||
                                !(target instanceof Element) ||
                                !event.currentTarget.contains(target) ||
                                target.closest(
                                  'button, a, input, select, textarea, [role="button"]'
                                )
                              )
                                return
                              onNavigate({ kind: 'detail', id: skill.id })
                            }}
                            className={`group/row [&_button:disabled]:pointer-events-auto flex min-w-0 flex-1 min-h-14 flex-wrap items-center gap-2 rounded-lg px-2 py-2.5 hover:bg-muted/50 focus-within:bg-muted/50 ${available ? 'cursor-pointer' : ''}`}
                          >
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                disabled={!available}
                                onClick={() => onNavigate({ kind: 'detail', id: skill.id })}
                                className="block w-full min-w-0 text-left disabled:cursor-default"
                              >
                                <span className="block truncate text-sm text-foreground">
                                  {presentSkillName(skill)}
                                </span>
                                <span
                                  className="block truncate text-xs leading-5 text-muted-foreground"
                                  title={presentSkillDescription(skill)}
                                >
                                  {presentSkillDescription(skill)}
                                </span>
                              </button>
                              <div className="mt-0.5 flex min-w-0 items-center gap-2">
                                {!available ? (
                                  <span
                                    className={`shrink-0 text-xs ${
                                      skill.availability === 'incompatible-version'
                                        ? 'text-status-warning-foreground dark:text-status-warning-dark-foreground'
                                        : 'text-destructive'
                                    }`}
                                  >
                                    {unavailableLabel}
                                  </span>
                                ) : null}
                                {available && (skill.enabled || usages.length > 0) ? (
                                  <span className="inline-flex shrink-0 items-center gap-1">
                                    <span
                                      data-slot="skill-usage-agents-label"
                                      className="text-xs text-muted-foreground"
                                    >
                                      {t('Used by')}
                                    </span>
                                    <SkillUsageAgents
                                      mainEnabled={skill.enabled}
                                      usages={usages}
                                      onOpenSpecialist={onOpenSpecialist}
                                    />
                                  </span>
                                ) : null}
                                {available ? (
                                  <ResourceTagBadges
                                    reference={{
                                      resourceType: 'catalog.skill',
                                      resourceId: skill.id
                                    }}
                                    onOpenTag={onOpenTag}
                                  />
                                ) : null}
                              </div>
                            </div>
                            {exportStatus?.id === skill.id ? (
                              <span
                                role="status"
                                className="shrink-0 text-xs text-muted-foreground"
                              >
                                {exportStatus.message}
                              </span>
                            ) : null}
                            <div className="flex shrink-0 items-center gap-2">
                              {available ? (
                                <ResourceTagMenu
                                  reference={{
                                    resourceType: 'catalog.skill',
                                    resourceId: skill.id
                                  }}
                                />
                              ) : null}
                              {skill.source !== 'featured' ? (
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      disabled={exportingId !== undefined}
                                      aria-label={t('Actions for {{name}}', {
                                        name: presentSkillName(skill)
                                      })}
                                    >
                                      <ChevronDown aria-hidden="true" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    {canExportSkills ? (
                                      <DropdownMenuItem
                                        className="gap-2 text-xs"
                                        onSelect={() =>
                                          void exportSkill(skill, presentSkillName(skill))
                                        }
                                      >
                                        <Download className="size-3.5" aria-hidden="true" />
                                        {t('Export')}
                                      </DropdownMenuItem>
                                    ) : null}
                                    {available && skill.source === 'personal' ? (
                                      <DropdownMenuItem
                                        className="gap-2 text-xs"
                                        onSelect={() => onNavigate({ kind: 'edit', id: skill.id })}
                                      >
                                        <Pencil className="size-3.5" aria-hidden="true" />{' '}
                                        {t('Edit')}
                                      </DropdownMenuItem>
                                    ) : null}
                                    <DropdownMenuSeparator />
                                    {deleteBlockedReason ? (
                                      <TooltipProvider>
                                        <Tooltip>
                                          <TooltipTrigger asChild>
                                            <DropdownMenuItem
                                              aria-disabled="true"
                                              data-slot="skill-delete-blocked"
                                              className="gap-2 text-xs text-muted-foreground hover:text-muted-foreground data-[highlighted]:text-muted-foreground"
                                              onSelect={(event) => event.preventDefault()}
                                            >
                                              <Trash2
                                                className="size-3.5 shrink-0"
                                                aria-hidden="true"
                                              />
                                              <span className="min-w-0 flex-1">{t('Delete')}</span>
                                              <Info
                                                data-slot="skill-delete-blocked-tip"
                                                className="size-3.5 shrink-0"
                                                aria-hidden="true"
                                              />
                                            </DropdownMenuItem>
                                          </TooltipTrigger>
                                          <TooltipContent side="left" className="max-w-64">
                                            {deleteBlockedReason}
                                          </TooltipContent>
                                        </Tooltip>
                                      </TooltipProvider>
                                    ) : (
                                      <DropdownMenuItem
                                        className="gap-2 text-xs text-destructive"
                                        onSelect={() => {
                                          if (skill.source === 'featured') return
                                          setDeleteError(undefined)
                                          void deleteSkill(
                                            skill.id,
                                            skill.source,
                                            skill.directoryName
                                          ).catch((error) =>
                                            setDeleteError({
                                              id: skill.id,
                                              message:
                                                skillOperationErrorMessage(error) ||
                                                t('This Skill is protected and cannot be deleted.')
                                            })
                                          )
                                        }}
                                      >
                                        <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                                        <span>{t('Delete')}</span>
                                      </DropdownMenuItem>
                                    )}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              ) : null}
                              <ResourceAssignmentControls
                                onOpenSpecialist={onOpenSpecialist}
                                resource={{
                                  id: skill.id,
                                  name: presentSkillName(skill),
                                  kind: 'skill',
                                  group: skill.source,
                                  mainEnabled: skill.enabled,
                                  mainRequired: skill.activationPolicy === 'always-on'
                                }}
                                disabled={!available || selection.locked}
                                onErrorChange={setAccessError}
                                onSetMain={(enabled) => setSkillEnabled(skill.id, enabled)}
                              />
                              <button
                                type="button"
                                aria-label={t('View details for {{name}}', {
                                  name: presentSkillName(skill)
                                })}
                                disabled={!available}
                                onClick={() => onNavigate({ kind: 'detail', id: skill.id })}
                                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none [@media(pointer:coarse)]:opacity-100"
                              >
                                <ChevronRight className="size-4" aria-hidden="true" />
                              </button>
                            </div>
                            {deleteError?.id === skill.id ? (
                              <ErrorNotice
                                inline
                                role="alert"
                                tone="amber"
                                className="basis-full"
                                description={deleteError.message}
                              />
                            ) : null}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="mt-2 py-2 text-xs text-muted-foreground">
                    {group.source === 'personal'
                      ? t('Create a skill to teach the Agent a workflow you use.')
                      : group.source === 'imported'
                        ? t('No imported skills yet.')
                        : t('No skills match your search.')}
                  </p>
                )
              ) : null}
            </div>
          )
        })}
      </div>
      <SettingsSection
        data-settings-anchor="skills.conversation-imports"
        title={t('Conversation imports')}
        description={t('Choose what conversations can import into Soma.')}
        aria-label={t('Conversation imports')}
        className="mt-8 border-t border-border pt-4"
        contentClassName="mt-1"
      >
        <SettingsRow
          label={t('Skill packages')}
          description={
            <span className="line-clamp-2">
              {t(
                'Let the agent detect attached .zip and .skill packages and ask before importing them.'
              )}
            </span>
          }
          className="min-h-0 py-1.5"
        >
          <div className="flex justify-end">
            <SettingsToggle
              enabled={conversationSkillImportEnabled}
              aria-label={t('Toggle conversation Skill imports')}
              onToggle={() =>
                void setConversationSkillImportEnabled(!conversationSkillImportEnabled)
              }
            />
          </div>
        </SettingsRow>
      </SettingsSection>
      <ResourceSelectionBar
        selection={selection}
        visibleIds={visible
          .filter(({ skill }) => groups.some((group) => group.source === skill.source))
          .map(({ skill }) => skill.id)}
      />
      {cleanupOpen ? (
        <SkillsCleanupDialog
          onOpenChange={setCleanupOpen}
          candidates={unavailableCleanupCandidates}
          canExport={canExportSkills}
          onExport={(skill) =>
            exportSkill(skill, presentSkillName(skill), {
              throwOnError: true
            })
          }
          onDelete={(skill) =>
            skill.source === 'featured'
              ? Promise.reject(new Error(t('Built-in Skills cannot be deleted.')))
              : deleteSkill(skill.id, skill.source, skill.directoryName)
          }
        />
      ) : null}
    </div>
  )
}

export { SkillsPanel }
