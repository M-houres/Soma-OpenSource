import {
  ArrowLeft,
  ChevronRight,
  CircleAlert,
  Database,
  Layers3,
  LoaderCircle,
  RotateCw,
  Search,
  SearchX,
  X
} from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useNavigationStore } from '@/stores/navigation-store'
import { useSettingsStore } from '@/stores/settings-store'
import type { ResearchSourceReference } from '../../../../../shared/session-message-contract'
import { findSomaResearchBrowserSource } from '../../../../../shared/soma-research-browser'
import {
  buildSomaDatabaseSourceCatalog,
  presentDatabaseSourceAccessLabel
} from '@/pages/soma/soma-database-source-catalog'
import type { SomaDatabaseSource } from '@/pages/soma/soma-database-sources.generated'
import {
  buildSomaConnectorCatalog,
  isSomaConnectorCatalogItemConfiguredEnabled,
  presentSomaConnectorCatalogDescription,
  presentSomaConnectorCatalogName,
  presentSomaConnectorCatalogPath,
  type SomaConnectorCatalogItem
} from '@/pages/soma/soma-connector-catalog'
import {
  buildSomaConnectorResearchSource,
  buildSomaDatabaseSourceResearchSource
} from '@/pages/soma/soma-research-context'
import {
  SomaDatabaseSourceIdentity,
  SomaResourceIdentity
} from '@/pages/soma/soma-resource-identity'
import {
  buildSomaResourceLibraryGroups,
  type SomaResourceLibraryGroup
} from '@/pages/soma/soma-resource-library-groups'
import { useSomaNavigationStore } from '@/pages/soma/soma-navigation-store'
import { useSomaPublicConfig } from '@/pages/soma/soma-public-config-context'
import {
  resolveSomaDatabaseDomains,
  resolveSomaDatabaseSourcesWithAccess
} from '@/pages/soma/soma-resource-catalog-overrides'
import {
  announceComposerPickerOpen,
  COMPOSER_PICKER_OPEN_EVENT,
  COMPOSER_PICKER_PANEL_MAX_HEIGHT_PX,
  composerPickerCloseButtonClass,
  composerPickerFooterClass,
  composerPickerHeaderClass,
  composerPickerListClass,
  composerPickerPanelShellClass,
  composerPickerPanelSizeClass,
  composerPickerSearchInputClass,
  type ComposerPickerKind
} from './composer-popover-layout'
import { useComposerPopoverMaxHeight } from './use-composer-popover-max-height'

type SomaResearchDataPickerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialQuery?: string
  anchorRef?: { readonly current: HTMLElement | null }
  onUseResearchContext?: (source: ResearchSourceReference) => void
}

const rowClassName =
  'w-full flex items-start gap-2.5 rounded-lg px-2 py-2 text-left text-sm text-text-100 transition-colors hover:bg-bg-200 hover:text-text-000'

const connectorStatusLabel = (
  item: SomaConnectorCatalogItem,
  t: (key: string) => string
): string | undefined => {
  if (item.kind !== 'custom-mcp') {
    return isSomaConnectorCatalogItemConfiguredEnabled(item) ? undefined : t('Disabled')
  }
  const server = item.server
  if (server.availability === 'unauthenticated') return t('Needs authentication')
  if (server.availability === 'credential_unavailable') return t('Credential unavailable')
  if (server.availability === 'unavailable') return t('Unavailable')
  if (server.checking) return t('Checking availability')
  return server.enabled ? undefined : t('Disabled')
}

export const SomaResearchDataPicker = ({
  open,
  onOpenChange,
  initialQuery = '',
  anchorRef,
  onUseResearchContext
}: SomaResearchDataPickerProps): React.JSX.Element | null => {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language
  const { config: publicConfig } = useSomaPublicConfig()
  const databaseSources = useMemo(
    () => resolveSomaDatabaseSourcesWithAccess(publicConfig?.resources, language),
    [language, publicConfig?.resources]
  )
  const databaseDomains = useMemo(
    () => resolveSomaDatabaseDomains(publicConfig?.resources),
    [publicConfig?.resources]
  )
  const connectors = useSettingsStore((state) => state.connectors)
  const customServers = useSettingsStore((state) => state.customServers)
  const connectorsLoaded = useSettingsStore((state) => state.connectorsLoaded)
  const loadConnectors = useSettingsStore((state) => state.loadConnectors)
  const setConnectorEnabled = useSettingsStore((state) => state.setConnectorEnabled)
  const setCustomServerEnabled = useSettingsStore((state) => state.setCustomServerEnabled)
  const goHome = useNavigationStore((state) => state.goHome)
  const setPage = useSomaNavigationStore((state) => state.setPage)
  const panelRef = useRef<HTMLDivElement>(null)
  useComposerPopoverMaxHeight({
    open,
    panelRef,
    preferredMaxHeightPx: COMPOSER_PICKER_PANEL_MAX_HEIGHT_PX
  })
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState(initialQuery)
  const [openGroupId, setOpenGroupId] = useState<string>()
  const [error, setError] = useState<string>()
  const [retryAttempt, setRetryAttempt] = useState(0)

  useEffect(() => {
    if (!open || connectorsLoaded) return
    let cancelled = false
    void loadConnectors().catch(() => {
      if (!cancelled) setError(t('Failed to load research data. Try again later.'))
    })
    return () => {
      cancelled = true
    }
  }, [connectorsLoaded, loadConnectors, open, retryAttempt, t])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (panelRef.current?.contains(target) || anchorRef?.current?.contains(target)) return
      onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [anchorRef, onOpenChange, open])

  useEffect(() => {
    if (!open) return
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  const allConnectorCatalog = useMemo(
    () => buildSomaConnectorCatalog(connectors, customServers),
    [connectors, customServers]
  )
  const allDatabaseCatalog = useMemo(
    () => buildSomaDatabaseSourceCatalog('', databaseSources),
    [databaseSources]
  )
  const allGroups = useMemo(
    () =>
      buildSomaResourceLibraryGroups({
        connectorCatalog: allConnectorCatalog,
        databaseCatalog: allDatabaseCatalog,
        databaseDomains,
        language,
        researchConnectorsLabel: t('Research connectors'),
        customConnectorsLabel: t('Custom connectors')
      }),
    [allConnectorCatalog, allDatabaseCatalog, databaseDomains, language, t]
  )
  const matchingConnectorCatalog = useMemo(
    () => buildSomaConnectorCatalog(connectors, customServers, { query }),
    [connectors, customServers, query]
  )
  const matchingDatabaseCatalog = useMemo(
    () => buildSomaDatabaseSourceCatalog(query, databaseSources),
    [databaseSources, query]
  )
  const matchingGroups = useMemo(
    () =>
      buildSomaResourceLibraryGroups({
        connectorCatalog: matchingConnectorCatalog,
        databaseCatalog: matchingDatabaseCatalog,
        databaseDomains,
        language,
        researchConnectorsLabel: t('Research connectors'),
        customConnectorsLabel: t('Custom connectors')
      }),
    [databaseDomains, language, matchingConnectorCatalog, matchingDatabaseCatalog, t]
  )
  const activeGroup = openGroupId ? allGroups.find((group) => group.id === openGroupId) : undefined
  const hasQuery = query.trim().length > 0
  const visibleGroups = useMemo(() => {
    if (activeGroup) {
      return matchingGroups.filter((group) => group.id === activeGroup.id)
    }
    return hasQuery ? matchingGroups : allGroups
  }, [activeGroup, allGroups, hasQuery, matchingGroups])
  const loading = !connectorsLoaded && !error

  const closePicker = (): void => {
    onOpenChange(false)
  }

  useEffect(() => {
    if (!open) return
    announceComposerPickerOpen('database')
  }, [open])

  useEffect(() => {
    if (!open) return
    const onOtherPickerOpen = (event: Event): void => {
      if ((event as CustomEvent<ComposerPickerKind>).detail !== 'database') onOpenChange(false)
    }
    window.addEventListener(COMPOSER_PICKER_OPEN_EVENT, onOtherPickerOpen)
    return () => window.removeEventListener(COMPOSER_PICKER_OPEN_EVENT, onOtherPickerOpen)
  }, [onOpenChange, open])

  const retryLoad = (): void => {
    setError(undefined)
    setRetryAttempt((attempt) => attempt + 1)
  }

  const openDatabaseDirectory = (): void => {
    setPage('connectors')
    goHome('user')
    closePicker()
  }

  const selectConnector = (item: SomaConnectorCatalogItem): void => {
    if (!onUseResearchContext) {
      setError(t('Could not open a new research draft. Try again.'))
      return
    }
    const enableRequest = !isSomaConnectorCatalogItemConfiguredEnabled(item)
      ? item.kind === 'builtin'
        ? setConnectorEnabled(item.connector.id, true)
        : setCustomServerEnabled(item.server.id, true)
      : undefined
    onUseResearchContext(
      buildSomaConnectorResearchSource({
        id: item.kind === 'builtin' ? item.connector.id : item.server.id,
        name: presentSomaConnectorCatalogName(item),
        sources: item.kind === 'builtin' ? item.connector.sources : undefined,
        language
      })
    )
    closePicker()
    void enableRequest?.catch(() => undefined)
  }

  const selectDatabaseSource = (source: SomaDatabaseSource): void => {
    if (!onUseResearchContext) {
      setError(t('Could not open a new research draft. Try again.'))
      return
    }
    const browserSource = findSomaResearchBrowserSource(source.id)
    if (browserSource) {
      const connector = connectors.find((candidate) => candidate.id === 'research-browser')
      if (!connector) {
        setError(t('The public web retrieval Connector is unavailable in this app build.'))
        return
      }
      const enableRequest = !connector.enabled
        ? setConnectorEnabled('research-browser', true)
        : undefined
      onUseResearchContext(
        buildSomaDatabaseSourceResearchSource(source, language, {
          skillId: 'mcp-research-browser'
        })
      )
      closePicker()
      void enableRequest?.catch(() => undefined)
      return
    }
    onUseResearchContext(buildSomaDatabaseSourceResearchSource(source, language))
    closePicker()
  }

  const renderGroupRow = (group: SomaResourceLibraryGroup): React.JSX.Element => (
    <li
      key={group.id}
      role="option"
      aria-selected={false}
      data-testid={`database-picker-group-${group.id}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => setOpenGroupId(group.id)}
      className={rowClassName + ' cursor-pointer'}
    >
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-bg-200 text-text-200">
        {group.kind === 'connector' ? (
          <Database className="size-3.5" aria-hidden="true" />
        ) : (
          <Layers3 className="size-3.5" aria-hidden="true" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">{group.label}</span>
          <span className="shrink-0 text-xs tabular-nums text-text-300">{group.items.length}</span>
        </div>
        <div className="mt-0.5 line-clamp-1 text-xs text-text-300">
          {group.kind === 'database'
            ? group.description
            : t('{{value}} resources', { value: group.items.length })}
        </div>
      </div>
      <ChevronRight className="mt-1 size-3.5 shrink-0 text-text-300" aria-hidden="true" />
    </li>
  )

  const renderConnectorRow = (item: SomaConnectorCatalogItem): React.JSX.Element => {
    const name = presentSomaConnectorCatalogName(item)
    const status = connectorStatusLabel(item, t)
    const path = presentSomaConnectorCatalogPath(item)
    return (
      <li
        key={item.key}
        role="option"
        aria-selected={false}
        data-testid={
          item.kind === 'builtin'
            ? `connector-picker-${item.connector.id}`
            : `connector-picker-custom-${item.server.id}`
        }
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => selectConnector(item)}
        className={rowClassName + ' cursor-pointer'}
      >
        <SomaResourceIdentity
          id={item.kind === 'builtin' ? item.connector.id : 'custom-mcp'}
          name={name}
          kind={item.kind === 'builtin' ? 'connector' : 'custom-mcp'}
          domainId={path.domainId}
          subjectId={path.subjectId}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            {status ? (
              <span className="shrink-0 text-xs text-status-warning-foreground dark:text-status-warning-dark-foreground">
                {status}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 line-clamp-2 text-xs text-text-300">
            {presentSomaConnectorCatalogDescription(item)}
          </div>
        </div>
      </li>
    )
  }

  const renderDatabaseRow = (source: SomaDatabaseSource): React.JSX.Element => (
    <li
      key={source.id}
      role="option"
      aria-selected={false}
      data-testid={`database-source-picker-${source.id}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => selectDatabaseSource(source)}
      className={rowClassName + ' cursor-pointer'}
    >
      <SomaDatabaseSourceIdentity
        id={source.id}
        name={source.name}
        monogram={source.monogram}
        domainId={source.category}
        size="sm"
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">{source.name}</span>
          <span className="shrink-0 text-xs text-text-300">
            {presentDatabaseSourceAccessLabel(source, language)}
          </span>
        </div>
        <div className="mt-0.5 line-clamp-2 text-xs text-text-300">
          {source.englishName} · {source.resourceType}
        </div>
      </div>
    </li>
  )

  if (!open) return null

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t('Research data')}
      aria-modal="false"
      data-testid="soma-connector-picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          closePicker()
        } else if (event.key === 'Enter') {
          event.preventDefault()
        }
      }}
      className={`absolute bottom-full left-0 z-50 mb-1 ${composerPickerPanelSizeClass} ${composerPickerPanelShellClass}`}
    >
      <span className="sr-only">{t('Research data')}</span>
      <div className={composerPickerHeaderClass}>
        <Search className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
        <input
          ref={searchRef}
          autoFocus
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t('Search research data sources')}
          placeholder={t('Search names, sources, or research directions')}
          autoComplete="off"
          className={composerPickerSearchInputClass}
        />
        <button
          type="button"
          data-testid="database-picker-close"
          aria-label={t('Close')}
          title={t('Close')}
          onClick={closePicker}
          className={composerPickerCloseButtonClass}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="mx-1 mb-1 flex shrink-0 items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-surface px-2 py-1.5 text-xs leading-4 text-status-warning-foreground"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={retryLoad}
            className="shrink-0 font-medium underline underline-offset-2 hover:no-underline"
          >
            {t('Retry')}
          </button>
        </div>
      ) : null}

      {activeGroup ? (
        <div className="mb-1 flex shrink-0 items-center gap-1.5 px-1.5 py-1 text-xs">
          <button
            type="button"
            data-testid="connector-picker-back"
            onClick={() => setOpenGroupId(undefined)}
            className="inline-flex h-6 items-center gap-1 rounded px-1 text-text-100 hover:bg-bg-200 hover:text-text-000"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {t('Back')}
          </button>
          <span className="min-w-0 flex-1 truncate font-medium text-text-000">
            {activeGroup.label}
          </span>
          <span className="tabular-nums text-text-300">{activeGroup.items.length}</span>
        </div>
      ) : null}

      <ul role="listbox" aria-label={t('Research data')} className={composerPickerListClass}>
        {loading ? (
          <li
            role="presentation"
            className="flex items-center gap-2 px-3 py-2 text-xs text-text-300"
          >
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            {t('Loading…')}
          </li>
        ) : null}

        {!activeGroup && !hasQuery
          ? visibleGroups.map(renderGroupRow)
          : visibleGroups.map((group) => (
              <Fragment key={group.id}>
                {!activeGroup ? (
                  <li
                    role="presentation"
                    data-testid={`database-picker-result-group-${group.id}`}
                    className="px-2 pb-0.5 pt-2 text-xs font-medium uppercase tracking-wide text-text-300"
                  >
                    {group.label}
                  </li>
                ) : null}
                {group.kind === 'connector'
                  ? group.items.map(renderConnectorRow)
                  : group.items.map(renderDatabaseRow)}
              </Fragment>
            ))}

        {visibleGroups.length === 0 && !loading ? (
          <li role="presentation" className="flex min-h-24 items-center gap-3 px-3 py-3.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-bg-200 text-text-100">
              <SearchX className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-text-000">
                {t('No matching data sources')}
              </div>
              {hasQuery ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-text-200 hover:text-text-000"
                >
                  <RotateCw className="size-3" aria-hidden="true" />
                  {t('Clear filters')}
                </button>
              ) : null}
            </div>
          </li>
        ) : null}
      </ul>

      <button
        type="button"
        data-testid="database-picker-manage"
        onMouseDown={(event) => event.preventDefault()}
        onClick={openDatabaseDirectory}
        className={composerPickerFooterClass}
      >
        <Layers3 className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1">{t('Manage research data')}</span>
        <ChevronRight className="size-3.5 shrink-0 text-text-300" aria-hidden="true" />
      </button>
    </div>
  )
}
