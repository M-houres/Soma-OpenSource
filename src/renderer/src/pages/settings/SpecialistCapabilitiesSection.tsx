import { TooltipProvider } from '@/components/ui/tooltip'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Tabs } from 'radix-ui'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { installSomaSkill, presentSomaSkillInstallFailure } from '@/stores/soma-skill-install-store'
import { useTagStore } from '@/stores/tag-store'
import { SettingsIconAction } from './SettingsLayout'
import { connectorDescription } from './connector-copy'
import {
  getSettingsSearchKeyShortcuts,
  useSettingsSearchShortcut
} from './settings-search-shortcut'
import { TagFilter } from './ResourceTagControls'
import {
  canonicalSomaSkillId,
  collapseSomaInstalledSkillDuplicates
} from '@/pages/soma/resource-catalog'
import {
  presentDatabaseSourceAccessHint,
  presentDatabaseSourceAccessLabel,
  presentDatabaseSourceConnector,
  presentDatabaseSourceName
} from '@/pages/soma/soma-database-source-catalog'
import {
  resolveSomaDatabaseSourcesWithAccess,
  resolveSomaSkillUniverse
} from '@/pages/soma/soma-resource-catalog-overrides'
import { useSomaPublicConfig } from '@/pages/soma/soma-public-config-context'
import { useSomaSkillInstallConfirmation } from '@/pages/soma/SomaSkillInstallConfirmDialog'
import { specialistResourceMatches } from '@aipoch/specialists'
import { resolveRendererSpecialistCapabilities } from '@/lib/specialist-capability-scope'

type ConnectorRow = {
  id: string
  name: string
  description?: string
  mainEnabled: boolean
  available: boolean
  availability?: 'unavailable' | 'unauthenticated' | 'credential_unavailable'
}

type SkillRow = {
  id: string
  name: string
  // Immutable framework-facing invocation name. A persisted profile may reference either this or
  // the managed id (`imported-<name>`).
  invocationName?: string
  description?: string
  source?: string
  mainEnabled: boolean
  missing: boolean
  installed?: boolean
  groupName?: string
}

const matchesSkillRow = (id: string, row: Pick<SkillRow, 'id' | 'invocationName'>): boolean =>
  specialistResourceMatches(id, [row.id, row.invocationName]) ||
  canonicalSomaSkillId(id) === canonicalSomaSkillId(row.id)

type DatabaseRow = {
  id: string
  name: string
  description: string
  accessLabel: string
  accessHint: string
  connectorId?: string
  connectorLabel?: string
}

type CapabilityTab = 'skills' | 'databases' | 'connectors'

const EMPTY_DATABASE_IDS: string[] = []

// Interaction props for a clickable capability row. A div[role="button"] does not synthesize a
// click from Enter/Space the way a native button does, so both keys are handled explicitly.
// Keyboard activation of an inner control (e.g. the remove button) is left to that control: the
// row only reacts when it is itself the event target.
const clickableRowProps = (
  open: (() => void) | undefined,
  label: string
):
  | {
      role: 'button'
      tabIndex: number
      'aria-label': string
      onClick: () => void
      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void
    }
  | undefined =>
  open === undefined
    ? undefined
    : {
        role: 'button',
        tabIndex: 0,
        'aria-label': label,
        onClick: open,
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          open()
        }
      }

// Shared layout for the capability list rows; `interactive` adds the clickable affordance.
const capabilityRowClassName = (interactive: boolean): string =>
  cn(
    'flex h-[40px] items-center gap-2.5 border-b border-border px-3 last:border-b-0',
    interactive && 'cursor-pointer hover:bg-muted focus-visible:bg-muted'
  )

// The remove action sits inside a row that may itself be clickable; stopping propagation keeps
// removal from also activating the row's navigation.
const stopThen =
  (remove: () => void) =>
  (event: React.MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    remove()
  }

type SpecialistCapabilitiesSectionProps = {
  // Mirrors the shared domain field form.capabilityMode; the section stays fully
  // controlled so the editor's form remains the single source of truth for what
  // gets saved.
  capabilityMode: 'full' | 'selected'
  onCapabilityModeChange: (mode: 'full' | 'selected') => void
  selectedSkillIds: string[]
  excludedSkillIds: string[]
  databaseIds?: string[]
  selectedConnectorIds: string[]
  excludedConnectorIds: string[]
  // Updater-style callbacks keep add/remove race-free against rapid interactions, exactly
  // like the setForm-based updates this section was extracted from.
  updateSkillIds: (update: (prev: string[]) => string[]) => void
  updateDatabaseIds?: (update: (prev: string[]) => string[]) => void
  updateConnectorIds: (update: (prev: string[]) => string[]) => void
  activeTab: CapabilityTab
  onActiveTabChange: (tab: CapabilityTab) => void
  // Called when a selected Skill row is clicked to view that Skill in Settings.
  onOpenSkillDetail?: (skillId: string) => void
  // Called when a selected Connector row is clicked to view that Connector in
  // Settings. Receives the canonical id: a custom server referenced by its legacy
  // name is resolved to server.id before the call.
  onOpenConnectorDetail?: (connectorId: string) => void
}

const SpecialistCapabilitiesSection = ({
  capabilityMode,
  onCapabilityModeChange,
  selectedSkillIds,
  excludedSkillIds,
  databaseIds = EMPTY_DATABASE_IDS,
  selectedConnectorIds,
  excludedConnectorIds,
  updateSkillIds,
  updateDatabaseIds = () => undefined,
  updateConnectorIds,
  activeTab,
  onActiveTabChange,
  onOpenSkillDetail,
  onOpenConnectorDetail
}: SpecialistCapabilitiesSectionProps): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const { config: publicConfig, refresh: refreshPublicConfig } = useSomaPublicConfig()
  useEffect(() => {
    void refreshPublicConfig().catch(() => undefined)
  }, [refreshPublicConfig])
  const skillUniverse = useMemo(
    () => resolveSomaSkillUniverse(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const databaseSources = useMemo(
    () => resolveSomaDatabaseSourcesWithAccess(publicConfig?.resources, i18n.language),
    [i18n.language, publicConfig?.resources]
  )
  const indicatorId = useId()
  const reduceMotion = useReducedMotion()
  const indicator = (
    <motion.span
      aria-hidden="true"
      layoutId={indicatorId}
      initial={false}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      style={{ borderRadius: 6 }}
      className="pointer-events-none absolute inset-0 -z-10 bg-card shadow-sm"
    />
  )
  const connectors = useSettingsStore((state) => state.connectors)
  const skills = useSettingsStore((state) => state.skills)
  const uniqueSkills = useMemo(() => collapseSomaInstalledSkillDuplicates(skills), [skills])
  const customServers = useSettingsStore((state) => state.customServers)
  const connectorsLoaded = useSettingsStore((state) => state.connectorsLoaded)
  const loadConnectors = useSettingsStore((state) => state.loadConnectors)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const tagAssignments = useTagStore((state) => state.assignments)

  const isFullAccess = capabilityMode === 'full'

  // One resolver, shared with the main process and the composer. This badge exists so a persisted
  // reference that no longer resolves is visible instead of silently disappearing at runtime.
  const capabilityResolution = useMemo(
    () =>
      resolveRendererSpecialistCapabilities(
        {
          capabilityMode,
          fullAccess: {
            excludedSkillIds,
            excludedConnectorIds,
            connectorTools: []
          },
          selectedCapabilities: {
            skillIds: selectedSkillIds,
            connectorIds: selectedConnectorIds,
            connectorTools: []
          },
          databaseIds
        },
        {
          skills: uniqueSkills,
          ...(connectorsLoaded ? { connectors, customServers } : {})
        }
      ),
    [
      capabilityMode,
      connectors,
      connectorsLoaded,
      customServers,
      databaseIds,
      excludedConnectorIds,
      excludedSkillIds,
      selectedConnectorIds,
      selectedSkillIds,
      uniqueSkills
    ]
  )
  const unresolvedResources = [
    ...new Set(
      capabilityResolution.issues.map((issue) =>
        issue.code === 'database-connector-missing' ? (issue.connectorId ?? issue.id) : issue.id
      )
    )
  ]

  const [skillSearchQuery, setSkillSearchQuery] = useState('')
  const [databaseSearchQuery, setDatabaseSearchQuery] = useState('')
  const [connectorSearchQuery, setConnectorSearchQuery] = useState('')
  const [skillTagFilter, setSkillTagFilter] = useState('all')
  const [connectorTagFilter, setConnectorTagFilter] = useState('all')
  const skillSearchRef = useRef<HTMLInputElement>(null)
  const databaseSearchRef = useRef<HTMLInputElement>(null)
  const connectorSearchRef = useRef<HTMLInputElement>(null)
  const [skillPopoverOpen, setSkillPopoverOpen] = useState(false)
  const [databasePopoverOpen, setDatabasePopoverOpen] = useState(false)
  const [connectorPopoverOpen, setConnectorPopoverOpen] = useState(false)
  const [installingSkillId, setInstallingSkillId] = useState<string>()
  const [skillInstallError, setSkillInstallError] = useState<{
    id: string
    message: string
  }>()
  const { confirmInstall, installConfirmation } = useSomaSkillInstallConfirmation()
  useSettingsSearchShortcut(skillSearchRef, skillPopoverOpen && !isFullAccess)
  useSettingsSearchShortcut(databaseSearchRef, databasePopoverOpen && !isFullAccess)
  useSettingsSearchShortcut(connectorSearchRef, connectorPopoverOpen && !isFullAccess)
  const fullAccessRef = useRef<HTMLButtonElement>(null)
  const selectionRef = useRef<HTMLDivElement>(null)
  const composingRef = useRef(false)
  if (isFullAccess && (skillPopoverOpen || databasePopoverOpen || connectorPopoverOpen)) {
    setSkillPopoverOpen(false)
    setDatabasePopoverOpen(false)
    setConnectorPopoverOpen(false)
  }
  useLayoutEffect(() => {
    if (isFullAccess && selectionRef.current?.contains(document.activeElement)) {
      fullAccessRef.current?.focus()
    }
  }, [isFullAccess])

  useEffect(() => {
    void loadConnectors()
  }, [loadConnectors])

  useEffect(() => {
    if (skills.length === 0) void loadSkills()
  }, [skills.length, loadSkills])

  // Persist references to unavailable entries so a temporarily missing connector is visible and
  // cannot silently broaden the profile when it returns. Main-disabled installed connectors remain
  // selectable: Main's toggle is not a Specialist capability limit.
  const connectorRows = useMemo(() => {
    const referencedIds = new Set([...excludedConnectorIds, ...selectedConnectorIds])
    const known: ConnectorRow[] = [
      ...connectors.map((connector) => ({
        id: connector.id,
        name: connector.displayName,
        description: connectorDescription(connector, t),
        mainEnabled: connector.enabled,
        available: true
      })),
      ...customServers.map((server) => ({
        id:
          referencedIds.has(server.name) && !referencedIds.has(server.id) ? server.name : server.id,
        name: server.displayName,
        description: server.description ? `${server.name} · ${server.description}` : server.name,
        mainEnabled: server.enabled,
        available: server.availability === undefined,
        availability: server.availability
      }))
    ]
    const ids = new Set(known.map((row) => row.id))
    for (const id of [...excludedConnectorIds, ...selectedConnectorIds]) {
      if (ids.has(id)) continue
      const legacy = customServers.find((server) => server.name === id)
      if (legacy) {
        known.push({
          id,
          name: legacy.displayName,
          description: legacy.description ? `${legacy.name} · ${legacy.description}` : legacy.name,
          mainEnabled: legacy.enabled,
          available: legacy.availability === undefined,
          availability: legacy.availability
        })
      } else {
        known.push({ id, name: id, mainEnabled: false, available: false })
      }
    }
    return known.sort((a, b) => a.name.localeCompare(b.name))
  }, [connectors, customServers, selectedConnectorIds, excludedConnectorIds, t])

  // Main-disabled installed Skills remain selectable for a Specialist. Persisted IDs absent from
  // the runtime-available catalog are rendered locally so the user can remove them without blocking
  // the session.
  const skillRows = useMemo(() => {
    // A Skill installed before the semantic-ID migration still carries its retired ID on disk.
    // Key the runtime copy by canonical ID so it is not listed twice as installed and not installed.
    const installedById = new Map(
      uniqueSkills.map((skill) => [canonicalSomaSkillId(skill.id), skill] as const)
    )
    const known: SkillRow[] = uniqueSkills
      .filter((skill) => skill.available !== false)
      .map((skill) => ({
        id: skill.id,
        name: skill.name,
        invocationName: skill.name,
        description: skill.description,
        source: skill.source,
        mainEnabled: skill.enabled,
        missing: false,
        installed: true
      }))
    for (const skill of skillUniverse) {
      if (installedById.has(canonicalSomaSkillId(skill.id))) continue
      known.push({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        source: skill.source,
        mainEnabled: false,
        missing: false,
        installed: false,
        groupName: skill.groupName
      })
    }
    for (const id of [...excludedSkillIds, ...selectedSkillIds]) {
      if (!known.some((row) => matchesSkillRow(id, row))) {
        known.push({ id, name: id, mainEnabled: false, missing: true, installed: false })
      }
    }
    return known.sort((a, b) => a.name.localeCompare(b.name))
  }, [uniqueSkills, excludedSkillIds, selectedSkillIds, skillUniverse])

  // Selected-capabilities mode lists. Skills and Connectors are both whitelists: they start empty
  // and are added explicitly. Persisted IDs missing from the catalog stay visible (and removable)
  // so a stale reference never locks the session. Main-disabled installed items remain addable:
  // Main's toggle is not a Specialist capability limit.
  const selectedSkillRows = useMemo(
    () =>
      selectedSkillIds.map((id) => {
        const found = skillRows.find((row) => matchesSkillRow(id, row))
        return found ?? { id, name: id, mainEnabled: false, missing: true }
      }),
    [selectedSkillIds, skillRows]
  )

  const databaseRows = useMemo<DatabaseRow[]>(
    () =>
      databaseSources.map((source) => {
        const connector = presentDatabaseSourceConnector(source, i18n.language)
        return {
          id: source.id,
          name: presentDatabaseSourceName(source, i18n.language),
          description: source.summary,
          accessLabel: presentDatabaseSourceAccessLabel(source, i18n.language),
          accessHint: presentDatabaseSourceAccessHint(source, i18n.language),
          ...(connector ? { connectorId: connector.id } : {}),
          ...(connector ? { connectorLabel: connector.label } : {})
        }
      }),
    [databaseSources, i18n.language]
  )
  const selectedDatabaseRows = useMemo(
    () =>
      databaseIds.map((id) => {
        const found = databaseRows.find((row) => row.id === id)
        return (
          found ?? {
            id,
            name: id,
            description: '',
            accessLabel: t('Unknown source'),
            accessHint: ''
          }
        )
      }),
    [databaseIds, databaseRows, t]
  )
  const filteredAddableDatabases = useMemo(() => {
    const query = databaseSearchQuery.trim().toLowerCase()
    return databaseRows
      .filter((row) => !databaseIds.includes(row.id))
      .filter(
        (row) =>
          !query ||
          row.name.toLowerCase().includes(query) ||
          row.description.toLowerCase().includes(query)
      )
  }, [databaseIds, databaseRows, databaseSearchQuery])
  const addableSkills = useMemo(
    () =>
      skillRows
        .filter(
          (skill) => !skill.missing && !selectedSkillIds.some((id) => matchesSkillRow(id, skill))
        )
        .map((skill) => ({
          id: skill.id,
          name: skill.name,
          description: skill.description,
          source: skill.source,
          installed: skill.installed ?? false,
          groupName: skill.groupName
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [skillRows, selectedSkillIds]
  )

  const selectedConnectorRows = useMemo(
    () =>
      selectedConnectorIds.map((id) => {
        const found = connectorRows.find((row) => row.id === id)
        return found ?? { id, name: id, mainEnabled: false, available: false }
      }),
    [selectedConnectorIds, connectorRows]
  )
  const addableConnectors = useMemo(() => {
    const all: ConnectorRow[] = [
      ...connectors.map((connector) => ({
        id: connector.id,
        name: connector.displayName,
        description: connectorDescription(connector, t),
        mainEnabled: connector.enabled,
        available: true
      })),
      ...customServers.map((server) => ({
        id: server.id,
        name: server.displayName,
        description: server.description ? `${server.name} · ${server.description}` : server.name,
        mainEnabled: server.enabled,
        available: server.availability === undefined,
        availability: server.availability
      }))
    ]
    return all
      .filter((row) => {
        if (!row.available) return false
        const custom = customServers.find((server) => server.id === row.id)
        return !selectedConnectorIds.some(
          (id) => id === row.id || (custom !== undefined && id === custom.name)
        )
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [connectors, customServers, selectedConnectorIds, t])

  const filteredAddableSkills = useMemo(() => {
    const tagged =
      skillTagFilter === 'all'
        ? addableSkills
        : addableSkills.filter((skill) =>
            tagAssignments.some(
              (assignment) =>
                assignment.tagId === skillTagFilter &&
                assignment.resourceType === 'catalog.skill' &&
                assignment.resourceId === skill.id
            )
          )
    if (!skillSearchQuery.trim()) return tagged
    const q = skillSearchQuery.toLowerCase()
    return tagged.filter(
      (skill) =>
        skill.name.toLowerCase().includes(q) ||
        (skill.description && skill.description.toLowerCase().includes(q))
    )
  }, [addableSkills, skillSearchQuery, skillTagFilter, tagAssignments])

  const filteredAddableConnectors = useMemo(() => {
    const tagged =
      connectorTagFilter === 'all'
        ? addableConnectors
        : addableConnectors.filter((connector) =>
            tagAssignments.some(
              (assignment) =>
                assignment.tagId === connectorTagFilter &&
                assignment.resourceType === 'catalog.connector' &&
                assignment.resourceId === connector.id
            )
          )
    if (!connectorSearchQuery.trim()) return tagged
    const q = connectorSearchQuery.toLowerCase()
    return tagged.filter(
      (connector) =>
        connector.name.toLowerCase().includes(q) ||
        (connector.description && connector.description.toLowerCase().includes(q))
    )
  }, [addableConnectors, connectorSearchQuery, connectorTagFilter, tagAssignments])

  const addSkill = (id: string): void =>
    updateSkillIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  const removeSkill = (id: string): void =>
    updateSkillIds((prev) => prev.filter((skillId) => skillId !== id))
  const addDatabase = (id: string): void => {
    updateDatabaseIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
    // A selected data source is a scope statement, not an access grant. If this build has a working
    // Connector for the source, add it to the same whitelist so the expert can actually use the
    // retrieval path. Web-only sources remain visible without pretending a Connector exists.
    const connectorId = databaseRows.find((row) => row.id === id)?.connectorId
    if (connectorId && connectorRows.some((row) => row.id === connectorId && row.available)) {
      updateConnectorIds((prev) => (prev.includes(connectorId) ? prev : [...prev, connectorId]))
    }
  }
  const removeDatabase = (id: string): void =>
    updateDatabaseIds((prev) => prev.filter((databaseId) => databaseId !== id))
  const addConnector = (id: string): void =>
    updateConnectorIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  const removeConnector = (id: string): void =>
    updateConnectorIds((prev) => prev.filter((connectorId) => connectorId !== id))

  const installAndAddSkill = async (skill: SkillRow): Promise<void> => {
    if (skill.installed !== false) return
    const confirmed = await confirmInstall({
      name: skill.name,
      source: skill.source === 'cloud' ? 'marketplace' : 'bundled'
    })
    if (!confirmed) return
    setInstallingSkillId(skill.id)
    setSkillInstallError(undefined)
    try {
      const result = await installSomaSkill(skill.id, {
        preferredSource: skill.source === 'preinstalled' ? 'bundled' : 'auto',
        ensureEnabled: true,
        displayName: skill.name,
        description: skill.description
      })
      if (!result.ok) {
        setSkillInstallError({
          id: skill.id,
          message: presentSomaSkillInstallFailure(result.failure, t)
        })
        return
      }
      addSkill(skill.id)
    } catch {
      setSkillInstallError({
        id: skill.id,
        message: t('Could not install this Skill. Open the Skill marketplace to retry.')
      })
    } finally {
      setInstallingSkillId(undefined)
    }
  }

  return (
    <TooltipProvider delayDuration={200}>
      <section>
        <h3 className="mb-1 text-base font-semibold text-foreground">{t('Capabilities')}</h3>
        <p className="mb-4 text-[13px] leading-5 text-muted-foreground">
          {t(
            'Skills, data sources, and connectors this specialist can use. Anything not chosen here stays invisible and unreachable in its sessions, even when enabled globally.'
          )}
        </p>

        {/* Full access — single option, default selected. Loads every installed Skill and
          Connector unless excluded, independently from Main's enablement and Connector policy;
          selecting it disables the Select capabilities panel below. */}
        <button
          type="button"
          ref={fullAccessRef}
          role="switch"
          aria-checked={isFullAccess}
          aria-label={t('Full access')}
          onClick={() => onCapabilityModeChange(capabilityMode === 'full' ? 'selected' : 'full')}
          className={cn(
            'mb-2 flex items-start gap-3 rounded-lg border p-3 text-left transition-colors',
            isFullAccess ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-muted'
          )}
        >
          <span
            className={cn(
              'mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-2',
              isFullAccess ? 'border-primary' : 'border-text-300'
            )}
          >
            {isFullAccess ? <span className="size-2.5 rounded-full bg-primary" /> : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-[13px] font-semibold">
              {t('Full access')}
              <span className="rounded bg-primary px-1.5 py-px text-xs font-semibold uppercase tracking-wide text-primary-foreground">
                {t('Default')}
              </span>
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
              {t(
                "Use all installed skills and connectors, including new ones added later, unless you exclude them. This scope is independent from the Main Agent's enablement and Connector Allow/Ask/Block policies."
              )}
            </span>
          </span>
        </button>

        <div className="my-3 flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-text-300">{t('or choose specific capabilities')}</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        {!isFullAccess && unresolvedResources.length > 0 ? (
          <div
            role="alert"
            data-testid="specialist-unresolved-dependencies"
            className="mb-3 rounded-lg border border-status-warning-foreground/30 bg-status-warning-surface/20 p-2.5 text-xs leading-snug"
          >
            <p className="font-medium">{t('Unresolved dependencies')}</p>
            <p className="mt-0.5 text-muted-foreground">
              {t(
                "Some granted resources are unavailable and will not be used in this Expert's sessions: {{resources}}",
                {
                  resources:
                    unresolvedResources.slice(0, 6).join(', ') +
                    (unresolvedResources.length > 6 ? ` +${unresolvedResources.length - 6}` : '')
                }
              )}
            </p>
          </div>
        ) : null}

        {/* Select capabilities — greyed and non-interactive while Full access is on. Clicking the
          greyed panel turns Full access off so the lists become editable. */}
        <div className="relative">
          <Tabs.Root
            ref={selectionRef}
            inert={isFullAccess}
            value={activeTab}
            activationMode="manual"
            onValueChange={(value) => onActiveTabChange(value as CapabilityTab)}
            className={cn(
              'rounded-lg',
              isFullAccess && 'pointer-events-none opacity-45 select-none'
            )}
          >
            <div className="mb-3 flex items-center justify-between">
              <Tabs.List
                className="isolate inline-flex gap-0.5 rounded-lg bg-muted p-1"
                aria-label={t('Capability type')}
              >
                <Tabs.Trigger
                  value="skills"
                  onClick={() => onActiveTabChange('skills')}
                  disabled={isFullAccess}
                  className={cn(
                    'relative rounded-md px-3 py-1 text-[12.5px] font-medium',
                    activeTab === 'skills'
                      ? 'text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {activeTab === 'skills' && indicator}
                  {t('Skills')}{' '}
                  <span className="ml-0.5 text-xs opacity-75">{selectedSkillIds.length}</span>
                </Tabs.Trigger>
                <Tabs.Trigger
                  value="databases"
                  onClick={() => onActiveTabChange('databases')}
                  disabled={isFullAccess}
                  className={cn(
                    'relative rounded-md px-3 py-1 text-[12.5px] font-medium',
                    activeTab === 'databases'
                      ? 'text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {activeTab === 'databases' && indicator}
                  {t('Data sources')}{' '}
                  <span className="ml-0.5 text-xs opacity-75">{databaseIds.length}</span>
                </Tabs.Trigger>
                <Tabs.Trigger
                  value="connectors"
                  onClick={() => onActiveTabChange('connectors')}
                  disabled={isFullAccess}
                  className={cn(
                    'relative rounded-md px-3 py-1 text-[12.5px] font-medium',
                    activeTab === 'connectors'
                      ? 'text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {activeTab === 'connectors' && indicator}
                  {t('Connectors')}{' '}
                  <span className="ml-0.5 text-xs opacity-75">{selectedConnectorIds.length}</span>
                </Tabs.Trigger>
              </Tabs.List>

              {/* Add button + dropdown — right side of the same row */}
              {activeTab === 'skills' ? (
                <Popover
                  open={skillPopoverOpen && !isFullAccess}
                  onOpenChange={(open) => {
                    setSkillPopoverOpen(open)
                    composingRef.current = false
                    if (open) setSkillSearchQuery('')
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      disabled={isFullAccess}
                      className="flex h-[28px] items-center rounded-lg border border-dashed border-border bg-card px-3 text-[12px] text-muted-foreground hover:bg-muted"
                    >
                      {t('＋ Add a skill')}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label={t('＋ Add a skill')}
                    align="end"
                    className="flex max-h-[260px] w-[240px] flex-col overflow-y-auto rounded-lg border border-border bg-card p-0 text-foreground shadow-md"
                    onCloseAutoFocus={(event) => {
                      if (isFullAccess) {
                        event.preventDefault()
                        fullAccessRef.current?.focus()
                      }
                    }}
                    onOpenAutoFocus={(event) => {
                      event.preventDefault()
                      skillSearchRef.current?.focus()
                    }}
                    onCompositionStart={() => {
                      composingRef.current = true
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') event.stopPropagation()
                    }}
                    onEscapeKeyDown={(event) => {
                      if (event.isComposing || composingRef.current || event.keyCode === 229)
                        event.preventDefault()
                    }}
                  >
                    <div className="sticky top-0 z-10 border-b border-border bg-card p-2">
                      <input
                        ref={skillSearchRef}
                        type="search"
                        aria-label={t('Search skills to add')}
                        aria-keyshortcuts={getSettingsSearchKeyShortcuts()}
                        placeholder={t('Search skills…')}
                        value={skillSearchQuery}
                        onChange={(e) => setSkillSearchQuery(e.target.value)}
                        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[12.5px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                      />
                      <TagFilter
                        resourceType="catalog.skill"
                        value={skillTagFilter}
                        onChange={setSkillTagFilter}
                        className="mt-2 w-full"
                      />
                    </div>
                    <div className="flex-1">
                      {filteredAddableSkills.length === 0 ? (
                        <p className="px-3 py-3 text-[12px] text-muted-foreground">
                          {skillSearchQuery ? t('No matching skills') : t('No more skills to add')}
                        </p>
                      ) : (
                        filteredAddableSkills.map((skill) => (
                          <button
                            key={skill.id}
                            type="button"
                            aria-label={skill.name}
                            onClick={() => {
                              addSkill(skill.id)
                              setSkillPopoverOpen(false)
                            }}
                            className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-muted"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12.5px]">{skill.name}</span>
                              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                {skill.groupName ? `${skill.groupName} · ` : ''}
                                {skill.installed ? t('Installed') : t('Not installed')}
                              </span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              ) : activeTab === 'databases' ? (
                <Popover
                  open={databasePopoverOpen && !isFullAccess}
                  onOpenChange={(open) => {
                    setDatabasePopoverOpen(open)
                    composingRef.current = false
                    if (open) setDatabaseSearchQuery('')
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      disabled={isFullAccess}
                      className="flex h-[28px] items-center rounded-lg border border-dashed border-border bg-card px-3 text-[12px] text-muted-foreground hover:bg-muted"
                    >
                      {t('＋ Add a data source')}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label={t('＋ Add a data source')}
                    align="end"
                    className="flex max-h-[320px] w-[300px] flex-col overflow-y-auto rounded-lg border border-border bg-card p-0 text-foreground shadow-md"
                    onCloseAutoFocus={(event) => {
                      if (isFullAccess) {
                        event.preventDefault()
                        fullAccessRef.current?.focus()
                      }
                    }}
                    onOpenAutoFocus={(event) => {
                      event.preventDefault()
                      databaseSearchRef.current?.focus()
                    }}
                    onCompositionStart={() => {
                      composingRef.current = true
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') event.stopPropagation()
                    }}
                    onEscapeKeyDown={(event) => {
                      if (event.isComposing || composingRef.current || event.keyCode === 229)
                        event.preventDefault()
                    }}
                  >
                    <div className="sticky top-0 z-10 border-b border-border bg-card p-2">
                      <input
                        ref={databaseSearchRef}
                        type="search"
                        aria-label={t('Search data sources to add')}
                        aria-keyshortcuts={getSettingsSearchKeyShortcuts()}
                        placeholder={t('Search data sources…')}
                        value={databaseSearchQuery}
                        onChange={(e) => setDatabaseSearchQuery(e.target.value)}
                        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[12.5px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                      />
                    </div>
                    <div className="flex-1">
                      {filteredAddableDatabases.length === 0 ? (
                        <p className="px-3 py-3 text-[12px] text-muted-foreground">
                          {databaseSearchQuery
                            ? t('No matching data sources')
                            : t('No more data sources to add')}
                        </p>
                      ) : (
                        filteredAddableDatabases.map((database) => (
                          <button
                            key={database.id}
                            type="button"
                            aria-label={database.name}
                            onClick={() => {
                              addDatabase(database.id)
                              setDatabasePopoverOpen(false)
                            }}
                            className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-muted"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12.5px]">{database.name}</span>
                              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                {database.accessLabel}
                                {database.connectorLabel ? ` · ${database.connectorLabel}` : ''}
                              </span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              ) : (
                <Popover
                  open={connectorPopoverOpen && !isFullAccess}
                  onOpenChange={(open) => {
                    setConnectorPopoverOpen(open)
                    composingRef.current = false
                    if (open) setConnectorSearchQuery('')
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      disabled={isFullAccess}
                      className="flex h-[28px] items-center rounded-lg border border-dashed border-border bg-card px-3 text-[12px] text-muted-foreground hover:bg-muted"
                    >
                      {t('＋ Add a connector')}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label={t('＋ Add a connector')}
                    align="end"
                    className="flex max-h-[260px] w-[240px] flex-col overflow-y-auto rounded-lg border border-border bg-card p-0 text-foreground shadow-md"
                    onCloseAutoFocus={(event) => {
                      if (isFullAccess) {
                        event.preventDefault()
                        fullAccessRef.current?.focus()
                      }
                    }}
                    onOpenAutoFocus={(event) => {
                      event.preventDefault()
                      connectorSearchRef.current?.focus()
                    }}
                    onCompositionStart={() => {
                      composingRef.current = true
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') event.stopPropagation()
                    }}
                    onEscapeKeyDown={(event) => {
                      if (event.isComposing || composingRef.current || event.keyCode === 229)
                        event.preventDefault()
                    }}
                  >
                    <div className="sticky top-0 z-10 border-b border-border bg-card p-2">
                      <input
                        ref={connectorSearchRef}
                        type="search"
                        aria-label={t('Search connectors to add')}
                        aria-keyshortcuts={getSettingsSearchKeyShortcuts()}
                        placeholder={t('Search connectors…')}
                        value={connectorSearchQuery}
                        onChange={(e) => setConnectorSearchQuery(e.target.value)}
                        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[12.5px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                      />
                      <TagFilter
                        resourceType="catalog.connector"
                        value={connectorTagFilter}
                        onChange={setConnectorTagFilter}
                        className="mt-2 w-full"
                      />
                    </div>
                    <div className="flex-1">
                      {filteredAddableConnectors.length === 0 ? (
                        <p className="px-3 py-3 text-[12px] text-muted-foreground">
                          {connectorSearchQuery
                            ? t('No matching connectors')
                            : t('No more connectors to add')}
                        </p>
                      ) : (
                        filteredAddableConnectors.map((connector) => (
                          <button
                            key={connector.id}
                            type="button"
                            onClick={() => {
                              addConnector(connector.id)
                              setConnectorPopoverOpen(false)
                            }}
                            className="flex h-[32px] w-full items-center gap-2 px-3 text-left hover:bg-muted"
                          >
                            <span className="min-w-0 flex-1 truncate text-[12.5px]">
                              {connector.name}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>

            <Tabs.Content value="skills" tabIndex={-1}>
              <div className="overflow-hidden rounded-lg border border-border">
                {selectedSkillRows.length === 0 ? (
                  <p className="px-3 py-3.5 text-[12px] text-muted-foreground">
                    {t('No skills added yet.')}
                  </p>
                ) : (
                  selectedSkillRows.map((skill) => {
                    const openSkill =
                      !skill.missing && onOpenSkillDetail !== undefined
                        ? () => onOpenSkillDetail(skill.id)
                        : undefined
                    return (
                      <div
                        key={skill.id}
                        {...clickableRowProps(
                          openSkill,
                          t('View {{name}} details', { name: skill.name })
                        )}
                        className={capabilityRowClassName(openSkill !== undefined)}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12.5px]">{skill.name}</div>
                          {!skill.missing && skill.description ? (
                            <div className="truncate text-xs text-muted-foreground">
                              {skill.description}
                            </div>
                          ) : null}
                        </div>
                        {skill.missing ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {t('Missing · unavailable')}
                          </span>
                        ) : skill.installed === false ? (
                          <button
                            type="button"
                            disabled={isFullAccess || installingSkillId === skill.id}
                            onClick={stopThen(() => void installAndAddSkill(skill))}
                            className="shrink-0 rounded-md border border-border px-2 py-0.5 text-xs text-foreground hover:bg-muted disabled:opacity-50"
                          >
                            {installingSkillId === skill.id ? t('Installing…') : t('Install')}
                          </button>
                        ) : (
                          <>
                            {skill.source ? (
                              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs capitalize text-muted-foreground">
                                {skill.source}
                              </span>
                            ) : null}
                            {!skill.mainEnabled ? (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {t('Main disabled · available here')}
                              </span>
                            ) : null}
                          </>
                        )}
                        <SettingsIconAction
                          label={t('Remove {{name}}', { name: skill.name })}
                          icon={X}
                          disabled={isFullAccess}
                          onClick={stopThen(() => removeSkill(skill.id))}
                          danger
                        />
                      </div>
                    )
                  })
                )}
              </div>
              <p className="mt-2.5 flex gap-2 rounded-lg bg-muted p-2.5 text-xs leading-snug text-muted-foreground">
                <span aria-hidden="true">ⓘ</span>
                <span>
                  {t(
                    'Skills start empty and must be added. Skills not listed here are hidden from this specialist, and Skill calls to them are rejected.'
                  )}
                </span>
              </p>
              {skillInstallError &&
              !uniqueSkills.some(
                (skill) =>
                  skill.available !== false &&
                  canonicalSomaSkillId(skill.id) === canonicalSomaSkillId(skillInstallError.id)
              ) ? (
                <p role="alert" className="mt-2 text-xs text-destructive">
                  {skillInstallError.message}
                </p>
              ) : null}
            </Tabs.Content>

            <Tabs.Content value="databases" tabIndex={-1}>
              <div className="overflow-hidden rounded-lg border border-border">
                {selectedDatabaseRows.length === 0 ? (
                  <p className="px-3 py-3.5 text-[12px] text-muted-foreground">
                    {t('No data sources added yet.')}
                  </p>
                ) : (
                  selectedDatabaseRows.map((database) => (
                    <div
                      key={database.id}
                      className={capabilityRowClassName(false)}
                      data-testid={`specialist-database-${database.id}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px]">{database.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {database.accessLabel}
                          {database.connectorLabel
                            ? ` · ${database.connectorLabel}`
                            : ` · ${t('Official website only')}`}
                        </div>
                      </div>
                      <SettingsIconAction
                        label={t('Remove {{name}}', { name: database.name })}
                        icon={X}
                        disabled={isFullAccess}
                        onClick={stopThen(() => removeDatabase(database.id))}
                        danger
                      />
                    </div>
                  ))
                )}
              </div>
              <p className="mt-2.5 flex gap-2 rounded-lg bg-muted p-2.5 text-xs leading-snug text-muted-foreground">
                <span aria-hidden="true">ⓘ</span>
                <span>
                  {t(
                    'Data sources describe where this specialist may look. A source marked official-website-only still requires manual browser access and is not presented as an automatic data feed.'
                  )}
                </span>
              </p>
            </Tabs.Content>

            <Tabs.Content value="connectors" tabIndex={-1}>
              <div className="overflow-hidden rounded-lg border border-border">
                {selectedConnectorRows.length === 0 ? (
                  <p className="px-3 py-3.5 text-[12px] text-muted-foreground">
                    {t('No connectors added yet.')}
                  </p>
                ) : (
                  selectedConnectorRows.map((connector) => {
                    const canonicalConnectorId = (): string =>
                      customServers.find(
                        (server) => server.id === connector.id || server.name === connector.id
                      )?.id ?? connector.id
                    const openConnector =
                      connector.available && onOpenConnectorDetail !== undefined
                        ? () => onOpenConnectorDetail(canonicalConnectorId())
                        : undefined
                    return (
                      <div
                        key={connector.id}
                        {...clickableRowProps(
                          openConnector,
                          t('View {{name}} details', { name: connector.name })
                        )}
                        className={capabilityRowClassName(openConnector !== undefined)}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12.5px]">{connector.name}</div>
                          {connector.available && connector.description ? (
                            <div className="truncate text-xs text-muted-foreground">
                              {connector.description}
                            </div>
                          ) : null}
                        </div>
                        {!connector.available ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {t('Unavailable — {{reason}}', {
                              reason: connector.availability ?? t('not installed')
                            })}
                          </span>
                        ) : !connector.mainEnabled ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {t('Main disabled · available here')}
                          </span>
                        ) : null}
                        <SettingsIconAction
                          label={t('Remove {{name}}', { name: connector.name })}
                          icon={X}
                          disabled={isFullAccess}
                          onClick={stopThen(() => removeConnector(connector.id))}
                          danger
                        />
                      </div>
                    )
                  })
                )}
              </div>
              <p className="mt-2.5 flex gap-2 rounded-lg bg-muted p-2.5 text-xs leading-snug text-muted-foreground">
                <span aria-hidden="true">ⓘ</span>
                <span>
                  {t(
                    "Connectors start empty and must be added. Connectors not listed here are blocked at runtime for this specialist's sessions."
                  )}
                </span>
              </p>
            </Tabs.Content>
          </Tabs.Root>

          {isFullAccess ? (
            <button
              type="button"
              aria-label={t('Enable select capabilities')}
              onClick={() => onCapabilityModeChange('selected')}
              className="absolute inset-0 cursor-pointer rounded-lg"
            />
          ) : null}
        </div>
      </section>
      {installConfirmation}
    </TooltipProvider>
  )
}

export { SpecialistCapabilitiesSection }
