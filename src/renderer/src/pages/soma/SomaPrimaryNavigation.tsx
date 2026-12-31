import {
  BookOpenText,
  BookMarked,
  Boxes,
  CalendarClock,
  ChevronRight,
  Database,
  FlaskConical,
  FolderKanban,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  Plus,
  UsersRound,
  Workflow
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SomaGeneMark } from '@/components/soma-gene-mark'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useProjectFormDialog } from '@/hooks/useProjectFormDialog'
import { requestComposerFocus } from '@/pages/workspace/composer-focus-events'
import { useObservedWorkspaceComposerDrafts } from '@/pages/workspace/workspace-composer-drafts'
import { useNavigationStore, type NavigationView } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'
import { useSessionStore } from '@/stores/session-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSomaMarketplaceStore } from '@/stores/soma-marketplace-store'
import { ProjectFormDialog } from '@/pages/home/ProjectFormDialog'
import { ActionMenuProvider, ActionMenuTarget } from '@/components/action-menu'
import type { SessionPendingInteractionFacts } from '@/hooks/useSessionPendingInteractions'
import { useSessionPendingInteractions } from '@/hooks/useSessionPendingInteractions'
import { SessionActionDropdown } from '@/pages/workspace/SessionActionDropdown'
import {
  SESSION_ACTION_CATALOG,
  SESSION_ACTION_RECIPE,
  createSessionActionBindings,
  type SessionActionId,
  type SessionActionInvocation,
  type SessionActionOptions
} from '@/pages/workspace/session-action-menu'
import {
  getPresentedSessionStatus,
  sessionStatusDotClassName,
  sessionStatusLabelKeys
} from '@/pages/workspace/session-row-status'

import { useSomaNavigationStore, type SomaPage } from './soma-navigation-store'
import { useSomaPublicConfig } from './soma-public-config-context'
import { SomaSidebarSessionRow } from './SomaSidebarSessionRow'
import { useSomaNewResearch } from './useSomaNewResearch'
import { isSomaCaseStoreEnabled } from './soma-case-store-gate'
import { isSomaScheduledTasksEnabled } from './soma-scheduled-tasks-gate'
import { useSomaSpecialistLibraryStore } from './soma-specialist-library'

type SomaPrimaryNavigationProps = {
  collapsed?: boolean
  showCollapseToggle?: boolean
  onToggleCollapsed?: () => void
  collapseLabel?: string
  expandLabel?: string
  collapseKeyShortcut?: string
  collapseButtonRef?: React.Ref<HTMLButtonElement>
  className?: string
  libraryActive?: boolean
  librarySectionActive?: boolean
  showBrand?: boolean
  showProjects?: boolean
  unsentDraftProjectId?: string
  workspaceTools?: React.ReactNode
  // First-class project destinations shown directly under the active project, rather than hidden
  // behind the project action menu.
  projectTools?: React.ReactNode
  onNavigate?: () => void
  // Stable owners (for example WorkspacePage) can own the project form so responsive sidebar
  // changes do not unmount an in-progress draft. Standalone callers keep the local fallback.
  onNewProject?: () => void
  mobileMode?: boolean
  sectionContent?: React.ReactNode
  credentialPendingSessionIds?: ReadonlySet<string>
  sessionActions?: SessionActionOptions
  onSessionActionsOpenChange?: (sessionId: string, open: boolean) => void
}

const EMPTY_CREDENTIAL_SESSION_IDS = new Set<string>()

function NavigationRailHint({
  label,
  show,
  children
}: Readonly<{ label: string; show: boolean; children: React.ReactElement }>): React.JSX.Element {
  if (!show) return children
  return (
    <Tooltip disableHoverableContent>
      <TooltipTrigger
        asChild
        onFocus={(event) => {
          if (!event.currentTarget.matches(':focus-visible')) event.preventDefault()
        }}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

type NavigationItem = {
  id: SomaPage | 'new-research' | 'library'
  label: string
  icon: LucideIcon
  disabled?: boolean
  onClick: () => void
}

const activePage = (
  view: NavigationView,
  page: SomaPage,
  libraryActive: boolean
): NavigationItem['id'] | undefined => {
  if (view === 'library') return libraryActive ? 'library' : undefined
  // A workspace is a project + session surface. Its active row is rendered in the project
  // tree below, so only the leaf session claims to be the current destination.
  if (view === 'workspace') return undefined
  if (page === 'connectors') return 'connectors'
  return page
}

export const SomaPrimaryNavigation = ({
  collapsed = false,
  showCollapseToggle = false,
  onToggleCollapsed,
  collapseLabel,
  expandLabel,
  collapseKeyShortcut,
  collapseButtonRef,
  className,
  libraryActive = true,
  librarySectionActive = false,
  showBrand = true,
  showProjects = true,
  unsentDraftProjectId,
  workspaceTools,
  projectTools,
  onNavigate,
  onNewProject,
  mobileMode = false,
  sectionContent,
  credentialPendingSessionIds = EMPTY_CREDENTIAL_SESSION_IDS,
  sessionActions,
  onSessionActionsOpenChange
}: SomaPrimaryNavigationProps): React.JSX.Element => {
  const { t } = useTranslation()
  const { config: publicConfig } = useSomaPublicConfig()
  const view = useNavigationStore((state) => state.view)
  const goHome = useNavigationStore((state) => state.goHome)
  const activeProjectId = useNavigationStore((state) => state.activeProjectId)
  const isSomaGlobalResearchDraft = useNavigationStore((state) => state.isSomaGlobalResearchDraft)
  const openLibrary = useNavigationStore((state) => state.openLibrary)
  const openSession = useNavigationStore((state) => state.openSession)
  const openProject = useNavigationStore((state) => state.openProject)
  const openProjectDraft = useNavigationStore((state) => state.openProjectDraft)
  const projects = useProjectStore((state) => state.projects)
  const sessions = useSessionStore((state) => state.sessions)
  const activeSessionId = useSessionStore((state) => state.selectedSessionId)
  const pendingInteractionFactsBySession = useSessionPendingInteractions()
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const connectorsLoaded = useSettingsStore((state) => state.connectorsLoaded)
  const loadConnectors = useSettingsStore((state) => state.loadConnectors)
  const loadMarketplace = useSomaMarketplaceStore((state) => state.loadMarketplace)
  const page = useSomaNavigationStore((state) => state.page)
  const setPage = useSomaNavigationStore((state) => state.setPage)
  const { draftProjectIds } = useObservedWorkspaceComposerDrafts()
  const newResearch = useSomaNewResearch({ onNavigate })
  const projectForm = useProjectFormDialog({
    onCreated: (project) => {
      void openProjectDraft(project.id, 'user')
      onNavigate?.()
    }
  })
  const openNewProject = onNewProject ?? projectForm.openCreateDialog
  const globalDraftActive =
    view === 'workspace' && activeProjectId === undefined && isSomaGlobalResearchDraft
  const current = globalDraftActive ? 'new-research' : activePage(view, page, libraryActive)
  // The literature library renders its own section navigation inside the shared sidebar.
  // It is still a first-class destination, so its active background and aria-current must
  // follow the same indicator as the other primary pages.
  const indicatorCurrent = current ?? (librarySectionActive ? 'library' : undefined)
  const toggleLabel = collapsed
    ? (expandLabel ?? t('Expand sidebar'))
    : (collapseLabel ?? t('Collapse sidebar'))
  useEffect(() => {
    if (!skillsLoaded) void loadSkills().catch(() => undefined)
    if (!connectorsLoaded) void loadConnectors().catch(() => undefined)
    void loadMarketplace().catch(() => undefined)
  }, [connectorsLoaded, loadConnectors, loadMarketplace, loadSkills, skillsLoaded])

  const projectGroups = useMemo(() => {
    const activeProjects = projects
      .filter((project) => project.archivedAt === undefined)
      .slice()
      .sort((left, right) => right.updatedAt - left.updatedAt)
    const sessionsByProject = new Map<string, typeof sessions>()
    for (const session of sessions) {
      if (session.archivedAt !== undefined || session.isPending) continue
      const list = sessionsByProject.get(session.projectId) ?? []
      list.push(session)
      sessionsByProject.set(session.projectId, list)
    }
    return activeProjects.map((project) => ({
      project,
      sessions: (sessionsByProject.get(project.id) ?? [])
        .slice()
        .sort((left, right) => right.updatedAt - left.updatedAt)
    }))
  }, [projects, sessions])
  const unsentDraftProjectIds = useMemo(() => {
    const projectIds = new Set(draftProjectIds)
    if (unsentDraftProjectId) projectIds.add(unsentDraftProjectId)
    return projectIds
  }, [draftProjectIds, unsentDraftProjectId])
  const [expandedProjectIds, setExpandedProjectIds] = useState<ReadonlySet<string>>(
    () => new Set(activeProjectId ? [activeProjectId] : [])
  )
  const navigationItemsRef = useRef<HTMLDivElement>(null)
  const [activeItemIndicator, setActiveItemIndicator] = useState<{
    top: number
    height: number
  }>()
  const expandedInitialized = useRef(false)
  const lastExpandedActiveProjectId = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (expandedInitialized.current || projectGroups.length === 0) return
    const projectId =
      activeProjectId ?? projectGroups.find((group) => group.sessions.length > 0)?.project.id
    // Projects can arrive before sessions on restart. Do not burn the one-time expansion while
    // every group is still empty, or a project with conversations stays collapsed until clicked.
    if (!projectId) return
    expandedInitialized.current = true
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) setExpandedProjectIds(new Set([projectId]))
    })
    return () => {
      cancelled = true
    }
  }, [activeProjectId, projectGroups])

  // Opening a session in another project must reveal that project without re-expanding a
  // project the user deliberately collapsed while it stayed active.
  useEffect(() => {
    if (!activeProjectId || lastExpandedActiveProjectId.current === activeProjectId) return
    if (!projectGroups.some((group) => group.project.id === activeProjectId)) return
    const projectId = activeProjectId
    lastExpandedActiveProjectId.current = projectId
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      setExpandedProjectIds((currentIds) => {
        if (currentIds.has(projectId)) return currentIds
        const nextIds = new Set(currentIds)
        nextIds.add(projectId)
        return nextIds
      })
    })
    return () => {
      cancelled = true
    }
  }, [activeProjectId, projectGroups])

  const toggleProject = (projectId: string): void => {
    setExpandedProjectIds((currentIds) => {
      const nextIds = new Set(currentIds)
      if (nextIds.has(projectId)) nextIds.delete(projectId)
      else nextIds.add(projectId)
      return nextIds
    })
  }

  // A project with no conversations and no draft has nothing to expand. Treat its title as an
  // entry into the project workspace instead of leaving the user with an empty tree node.
  const openProjectRow = (projectId: string, hasChildren: boolean): void => {
    if (hasChildren) {
      toggleProject(projectId)
      return
    }
    if (openProject(projectId, 'user')) onNavigate?.()
    else openHomePage('projects')
  }

  const openHomePage = (nextPage: SomaPage): void => {
    setPage(nextPage)
    goHome('user')
    onNavigate?.()
  }

  const openProjectsOverview = (): void => openHomePage('projects')

  const items: NavigationItem[] = [
    {
      id: 'new-research',
      label: t('New research'),
      icon: FlaskConical,
      disabled: newResearch.isOpeningNewResearch,
      onClick: () => {
        void newResearch.openNewResearch().then((opened) => {
          // Pointer activation leaves focus on this navigation button. Once the draft surface has
          // committed, hand focus to its composer so the user can type without another click.
          if (opened) queueMicrotask(requestComposerFocus)
        })
      }
    },
    {
      id: 'library',
      label: t('Library'),
      icon: BookOpenText,
      onClick: () => {
        openLibrary('user')
        onNavigate?.()
      }
    },
    ...(isSomaScheduledTasksEnabled()
      ? [
          {
            id: 'tasks' as const,
            label: t('Scheduled tasks'),
            icon: CalendarClock,
            onClick: () => openHomePage('tasks')
          }
        ]
      : []),
    {
      id: 'workflows',
      label: t('Research workflows'),
      icon: Workflow,
      onClick: () => openHomePage('workflows')
    },
    {
      id: 'specialists',
      label: t('Research specialists'),
      icon: UsersRound,
      onClick: () => {
        useSomaSpecialistLibraryStore.getState().reset()
        openHomePage('specialists')
      }
    },
    {
      id: 'skills',
      label: t('Research skills'),
      icon: BookMarked,
      onClick: () => openHomePage('skills')
    },
    {
      id: 'connectors',
      label: t('Research databases'),
      icon: Database,
      onClick: () => openHomePage('connectors')
    },
    ...(isSomaCaseStoreEnabled(publicConfig)
      ? [
          {
            id: 'cases' as const,
            label: t('Research case store'),
            icon: Boxes,
            onClick: () => openHomePage('cases')
          }
        ]
      : [])
  ]

  const startResearchInProject = (projectId: string): void => {
    if (openProjectDraft(projectId, 'user')) onNavigate?.()
    else openHomePage('projects')
  }

  useLayoutEffect(() => {
    const container = navigationItemsRef.current
    if (!container || !indicatorCurrent) {
      setActiveItemIndicator(undefined)
      return
    }
    const activeButton = container.querySelector<HTMLElement>(
      `[data-soma-nav-id="${indicatorCurrent}"]`
    )
    if (!activeButton) {
      setActiveItemIndicator(undefined)
      return
    }
    const measure = (): void => {
      const top = activeButton.offsetTop
      const height = activeButton.offsetHeight
      setActiveItemIndicator((current) =>
        current?.top === top && current.height === height ? current : { top, height }
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(activeButton)
    observer.observe(container)
    return () => observer.disconnect()
  }, [collapsed, indicatorCurrent, items.length, mobileMode])

  const sessionActionBindings = sessionActions
    ? createSessionActionBindings(sessionActions)
    : undefined

  const renderItem = (item: NavigationItem): React.JSX.Element => {
    const Icon = item.icon
    const isCurrent = indicatorCurrent === item.id
    const isActive = isCurrent || (item.id === 'library' && librarySectionActive)
    const isAriaCurrent = current === item.id
    const button = (
      <button
        key={item.id}
        type="button"
        aria-label={item.label}
        aria-current={isAriaCurrent ? 'page' : undefined}
        onClick={item.onClick}
        disabled={item.disabled}
        aria-busy={
          item.id === 'new-research' && newResearch.isOpeningNewResearch ? true : undefined
        }
        data-soma-nav-id={item.id}
        className={cn(
          'group relative z-10 flex h-9 w-full items-center rounded-lg text-[14px] font-normal outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
          collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
          isActive ? 'text-text-000' : 'text-text-000 hover:bg-bg-300/70'
        )}
      >
        <Icon
          className={cn('size-[17px] shrink-0', isActive ? 'text-primary' : 'text-text-200')}
          strokeWidth={1.8}
          aria-hidden="true"
        />
        {!collapsed ? <span className="truncate text-left">{item.label}</span> : null}
      </button>
    )
    return collapsed ? (
      <NavigationRailHint key={item.id} label={item.label} show>
        {button}
      </NavigationRailHint>
    ) : (
      button
    )
  }

  return (
    <TooltipProvider>
      <ActionMenuProvider testId="soma-session-action-menu" contentClassName="min-w-[10rem]">
        <nav
          aria-label={t('Soma navigation')}
          className={cn('flex min-h-0 flex-1 flex-col', className)}
        >
          {showBrand ? (
            <div
              data-testid="soma-brand-row"
              className={cn(
                'mb-4 flex items-center',
                collapsed ? 'flex-col justify-center gap-1 px-0' : 'gap-2 px-2'
              )}
            >
              {collapsed ? (
                <SomaGeneMark testId="soma-brand-mark" className="size-7 shrink-0 object-contain" />
              ) : null}
              {collapsed && showCollapseToggle ? (
                <NavigationRailHint label={toggleLabel} show>
                  <button
                    ref={collapseButtonRef}
                    type="button"
                    onClick={onToggleCollapsed}
                    className="grid size-7 shrink-0 place-items-center rounded-md text-text-300 hover:bg-bg-300 hover:text-text-000"
                    aria-label={toggleLabel}
                    aria-keyshortcuts={collapseKeyShortcut}
                  >
                    <PanelLeftOpen className="size-4" aria-hidden="true" />
                  </button>
                </NavigationRailHint>
              ) : null}
              {!collapsed ? (
                <>
                  <SomaGeneMark
                    testId="soma-brand-mark"
                    className="size-[26px] shrink-0 object-contain"
                  />
                  <span className="min-w-0 flex-1 truncate text-[20px] font-semibold tracking-[-0.035em] text-text-000">
                    Soma
                  </span>
                  <div className="ml-auto flex shrink-0 items-center gap-0.5">
                    {showCollapseToggle ? (
                      <NavigationRailHint label={toggleLabel} show>
                        <button
                          ref={collapseButtonRef}
                          type="button"
                          onClick={onToggleCollapsed}
                          className="grid size-7 shrink-0 place-items-center rounded-md text-text-300 hover:bg-bg-300 hover:text-text-000"
                          aria-label={toggleLabel}
                          aria-keyshortcuts={collapseKeyShortcut}
                        >
                          <PanelLeftClose className="size-4" aria-hidden="true" />
                        </button>
                      </NavigationRailHint>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          <div className="relative">
            {!showBrand && showCollapseToggle ? (
              <div
                className={cn(
                  'z-20',
                  collapsed ? 'mb-1 flex justify-center' : 'absolute right-0 top-0'
                )}
              >
                <NavigationRailHint label={toggleLabel} show={collapsed}>
                  <button
                    ref={collapseButtonRef}
                    type="button"
                    onClick={onToggleCollapsed}
                    className="grid size-7 shrink-0 place-items-center rounded-md text-text-300 hover:bg-bg-300 hover:text-text-000"
                    aria-label={toggleLabel}
                    aria-keyshortcuts={collapseKeyShortcut}
                  >
                    {collapsed ? (
                      <PanelLeftOpen className="size-4" aria-hidden="true" />
                    ) : (
                      <PanelLeftClose className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </NavigationRailHint>
              </div>
            ) : null}
            <div ref={navigationItemsRef} className="relative space-y-0.5">
              <span
                aria-hidden="true"
                data-soma-active-indicator="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-0 rounded-lg bg-bg-300"
                style={{
                  height: activeItemIndicator?.height ?? 0,
                  opacity: activeItemIndicator ? 1 : 0,
                  transform: `translateY(${activeItemIndicator?.top ?? 0}px)`
                }}
              />
              {items.map(renderItem)}
            </div>
          </div>

          {sectionContent ? (
            <div className="mt-3 flex min-h-0 flex-1 flex-col border-t border-border-300/80 pt-3">
              {sectionContent}
            </div>
          ) : null}

          {!collapsed && newResearch.error ? (
            <div
              role="alert"
              data-testid="soma-new-research-error"
              className="mt-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs leading-5 text-destructive"
            >
              {newResearch.error}
            </div>
          ) : null}

          {!collapsed && showProjects ? (
            <div
              role="region"
              aria-label={t('Projects')}
              className="scrollbar-auto-hide mt-4 min-h-0 flex-1 overflow-y-auto border-t border-border-300/80 pt-3"
            >
              <div className="group flex h-8 items-center gap-1 rounded-md pl-1 pr-0.5">
                <button
                  type="button"
                  onClick={openProjectsOverview}
                  aria-current={view === 'home' && page === 'projects' ? 'page' : undefined}
                  className={cn(
                    'flex min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 py-1 text-left text-[13px] font-semibold hover:bg-bg-300/70 hover:text-text-000',
                    view === 'home' && page === 'projects'
                      ? 'bg-bg-300 text-text-000'
                      : 'text-text-100'
                  )}
                >
                  <FolderKanban
                    className="size-3.5 shrink-0 text-text-200"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span className="truncate">{t('Projects')}</span>
                </button>
                <button
                  type="button"
                  onClick={openNewProject}
                  className="grid size-7 shrink-0 place-items-center rounded text-text-300 opacity-50 hover:bg-bg-200 hover:text-text-000 focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
                  aria-label={t('New project')}
                  title={t('New project')}
                >
                  <Plus className="size-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <div className="space-y-1">
                {projectGroups.map(({ project, sessions: projectSessions }) => {
                  const expanded = expandedProjectIds.has(project.id)
                  const hasUnsentDraft = unsentDraftProjectIds.has(project.id)
                  const hasProjectTools = project.id === activeProjectId && Boolean(workspaceTools)
                  const active =
                    view === 'workspace' &&
                    activeProjectId === project.id &&
                    activeSessionId === undefined
                  return (
                    <div key={project.id} data-project-id={project.id}>
                      <div
                        className={cn(
                          'group flex h-8 items-center gap-0.5 rounded-md px-1',
                          active ? 'bg-bg-300/80' : 'hover:bg-bg-300/70'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => toggleProject(project.id)}
                          className="grid size-7 shrink-0 place-items-center rounded text-text-300 hover:text-text-000"
                          aria-label={`${expanded ? t('Collapse') : t('Expand')} ${project.name}`}
                          aria-expanded={expanded}
                        >
                          <ChevronRight
                            className={cn('size-3.5 transition-transform', expanded && 'rotate-90')}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          title={project.name}
                          onClick={() =>
                            openProjectRow(project.id, projectSessions.length > 0 || hasUnsentDraft)
                          }
                          aria-expanded={expanded}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1 text-left text-[14px] font-medium',
                            active ? 'text-text-000' : 'text-text-100 hover:text-text-000'
                          )}
                        >
                          <FolderKanban
                            className={cn(
                              'size-3.5 shrink-0',
                              active ? 'text-text-100' : 'text-text-200'
                            )}
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span className="truncate">{project.name}</span>
                        </button>
                        {hasProjectTools ? (
                          <div data-project-tools={project.id} className="shrink-0">
                            {workspaceTools}
                          </div>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => startResearchInProject(project.id)}
                          className="grid size-7 shrink-0 place-items-center rounded text-text-300 opacity-50 hover:bg-bg-200 hover:text-text-000 focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
                          aria-label={`${t('New research')}: ${project.name}`}
                          title={t('New research')}
                        >
                          <Plus className="size-3.5" strokeWidth={2} aria-hidden="true" />
                        </button>
                      </div>
                      {expanded &&
                      (hasUnsentDraft ||
                        projectSessions.length > 0 ||
                        (project.id === activeProjectId && projectTools)) ? (
                        <div
                          data-project-children={project.id}
                          className="ml-5 border-l border-border-300/70 pl-1.5"
                        >
                          {project.id === activeProjectId && projectTools ? (
                            <div data-project-tools-row={project.id} className="pt-1">
                              {projectTools}
                            </div>
                          ) : null}
                          {hasUnsentDraft ? (
                            <button
                              type="button"
                              data-soma-unsent-draft="true"
                              aria-current={
                                view === 'workspace' &&
                                activeProjectId === project.id &&
                                activeSessionId === undefined
                                  ? 'page'
                                  : undefined
                              }
                              onClick={() => {
                                openProjectDraft(project.id, 'user')
                                onNavigate?.()
                              }}
                              className={cn(
                                'flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[13px] font-medium',
                                view === 'workspace' &&
                                  activeProjectId === project.id &&
                                  activeSessionId === undefined
                                  ? 'bg-bg-300 text-text-000'
                                  : 'text-text-100 hover:bg-bg-300/70 hover:text-text-000'
                              )}
                            >
                              <PencilLine
                                className="size-3 shrink-0 text-text-300"
                                strokeWidth={1.8}
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 truncate">{t('Unsent drafts')}</span>
                            </button>
                          ) : null}
                          {projectSessions.map((session) => {
                            const presentedStatus = getPresentedSessionStatus(
                              session,
                              credentialPendingSessionIds,
                              pendingInteractionFactsBySession as ReadonlyMap<
                                string,
                                SessionPendingInteractionFacts
                              >
                            )
                            const imported = Boolean(session.packageOrigin || session.readOnly)
                            const row = (
                              <div
                                key={session.id}
                                data-session-id={session.id}
                                className={cn(
                                  'group relative flex w-full min-w-0 items-center rounded-md',
                                  activeSessionId === session.id
                                    ? 'bg-bg-300 text-text-000'
                                    : 'text-text-100 hover:bg-bg-300/70 hover:text-text-000'
                                )}
                              >
                                <button
                                  type="button"
                                  data-slot="session-open-button"
                                  title={
                                    imported ? t('Read-only') : session.title || t('New research')
                                  }
                                  aria-current={activeSessionId === session.id ? 'page' : undefined}
                                  onClick={() => {
                                    openSession(project.id, session.id, 'user')
                                    onNavigate?.()
                                  }}
                                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 pr-7 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <span
                                    className="inline-flex size-3 shrink-0 items-center justify-center"
                                    aria-hidden="true"
                                  >
                                    <span
                                      className={cn(
                                        'size-[7px] shrink-0 rounded-full',
                                        sessionStatusDotClassName[presentedStatus]
                                      )}
                                    />
                                  </span>
                                  <span className="sr-only">
                                    {t('Session status: {{status}}', {
                                      status: t(sessionStatusLabelKeys[presentedStatus])
                                    })}
                                  </span>
                                  <span
                                    className={cn(
                                      'min-w-0 flex-1 truncate text-[13px]',
                                      presentedStatus !== 'idle' && 'font-semibold'
                                    )}
                                  >
                                    {session.title || t('New research')}
                                  </span>
                                  {imported ? (
                                    <span
                                      role="img"
                                      aria-label={t('Read-only')}
                                      className="inline-flex size-4 shrink-0 items-center justify-center text-text-200"
                                    >
                                      <Lock
                                        className="size-3.5"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    </span>
                                  ) : null}
                                </button>
                                {sessionActionBindings ? (
                                  <SessionActionDropdown
                                    title={session.title}
                                    mobileMode={mobileMode}
                                    onOpenChange={(open) =>
                                      onSessionActionsOpenChange?.(session.id, open)
                                    }
                                    renderLabel={(entry, translatedLabel) =>
                                      entry.action === 'edit'
                                        ? t('Rename')
                                        : entry.action === 'archive'
                                          ? t('Archive', { context: 'verb' })
                                          : translatedLabel
                                    }
                                  />
                                ) : null}
                              </div>
                            )
                            if (!sessionActionBindings) {
                              return (
                                <SomaSidebarSessionRow
                                  key={session.id}
                                  session={session}
                                  presentedStatus={presentedStatus}
                                  imported={imported}
                                  active={activeSessionId === session.id}
                                  projectName={project.name}
                                  onOpen={() => {
                                    openSession(project.id, session.id, 'user')
                                    onNavigate?.()
                                  }}
                                  mobileMode={mobileMode}
                                />
                              )
                            }
                            const invocation: SessionActionInvocation = {
                              session,
                              presentedStatus
                            }
                            return (
                              <ActionMenuTarget<SessionActionId, SessionActionInvocation>
                                key={session.id}
                                asChild
                                targetId={`soma-session:${session.id}`}
                                identityKey={`${session.id}:${session.updatedAt}:${presentedStatus}`}
                                invocation={invocation}
                                catalog={SESSION_ACTION_CATALOG}
                                recipe={SESSION_ACTION_RECIPE}
                                bindings={sessionActionBindings}
                                compact={false}
                              >
                                {row}
                              </ActionMenuTarget>
                            )
                          })}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
                {projectGroups.length === 0 ? (
                  <button
                    type="button"
                    onClick={openNewProject}
                    className="mx-1 flex w-[calc(100%-0.5rem)] items-center gap-1.5 rounded-md border border-dashed border-border-300/70 px-2 py-2 text-left text-[13px] text-text-200 hover:border-border-200 hover:text-text-000"
                  >
                    <Plus className="size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    {t('New project')}
                  </button>
                ) : null}
              </div>
            </div>
          ) : !sectionContent ? (
            <div className="flex-1" />
          ) : null}
        </nav>
      </ActionMenuProvider>
      {onNewProject ? null : <ProjectFormDialog {...projectForm.dialogProps} />}
    </TooltipProvider>
  )
}
