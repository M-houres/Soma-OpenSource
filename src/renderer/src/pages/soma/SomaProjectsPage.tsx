import {
  Archive,
  Download,
  Ellipsis,
  FlaskConical,
  FolderKanban,
  PencilLine,
  Pin,
  Play,
  Plus,
  Settings,
  Trash2,
  Upload
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorNotice } from '@/components/error-notice'
import { PackageOperationIndicator } from '@/components/SessionPackageOperation'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useProjectFormDialog } from '@/hooks/useProjectFormDialog'
import { useRelativeTimeFormat } from '@/hooks/useDateTimeFormat'
import { importSessionPackage } from '@/lib/session-package-import'
import { sessionPackageImportAvailable } from '@/lib/session-package-capabilities'
import { useNavigationStore } from '@/stores/navigation-store'
import { useArchiveUndoStore } from '@/stores/archive-undo-store'
import { useProjectStore } from '@/stores/project-store'
import { useSessionStore } from '@/stores/session-store'
import { DeleteProjectDialog } from '@/pages/home/DeleteProjectDialog'
import { ProjectFormDialog } from '@/pages/home/ProjectFormDialog'
import { DownloadProjectArtifactsDialog } from '@/pages/workspace/DownloadProjectArtifactsDialog'
import { openSessionReplay } from '@/pages/workspace/workspace-session-actions'
import { projectPresentedSessionActionability } from '@/pages/workspace/session-wait-reason'
import { useObservedWorkspaceComposerDrafts } from '@/pages/workspace/workspace-composer-drafts'

import { SomaPageShell } from './SomaPageShell'
import { SomaProjectSessionRow } from './SomaProjectSessionRow'
import {
  observeSomaResearchRecovery,
  readSomaResearchRecovery,
  resolveSomaResearchRecoveryProjectId,
  retargetSomaResearchRecovery
} from './soma-research-recovery'

export const SomaProjectsPage = ({
  canDeleteProjects = true,
  hasCompleteSessionCatalog = true
}: {
  canDeleteProjects?: boolean
  hasCompleteSessionCatalog?: boolean
}): React.JSX.Element => {
  const { t } = useTranslation()
  const formatRelativeTime = useRelativeTimeFormat()
  const projects = useProjectStore((state) => state.projects)
  const projectsLoaded = useProjectStore((state) => state.isLoaded)
  const loadError = useProjectStore((state) => state.loadError)
  const loadProjects = useProjectStore((state) => state.loadProjects)
  const updateProject = useProjectStore((state) => state.updateProject)
  const updateProjectArchive = useProjectStore((state) => state.updateProjectArchive)
  const deleteProject = useProjectStore((state) => state.deleteProject)
  const sessions = useSessionStore((state) => state.sessions)
  const openSession = useNavigationStore((state) => state.openSession)
  const openProjectDraft = useNavigationStore((state) => state.openProjectDraft)
  const { draftProjectIds } = useObservedWorkspaceComposerDrafts()
  const projectForm = useProjectFormDialog()
  const [pendingRecovery, setPendingRecovery] = useState(() => readSomaResearchRecovery())
  const [recoveryTargetProjectId, setRecoveryTargetProjectId] = useState<string>()
  const [recoveryError, setRecoveryError] = useState<string>()
  const [retryingProjects, setRetryingProjects] = useState(false)
  const [projectToDelete, setProjectToDelete] = useState<(typeof projects)[number]>()
  const [isDeletingProject, setIsDeletingProject] = useState(false)
  const [deleteProjectError, setDeleteProjectError] = useState<string>()
  const [projectToDownload, setProjectToDownload] = useState<(typeof projects)[number]>()
  const [isDownloadingProjectArtifacts, setIsDownloadingProjectArtifacts] = useState(false)
  const [pinningProjectIds, setPinningProjectIds] = useState<ReadonlySet<string>>(() => new Set())
  const [archivingProjectIds, setArchivingProjectIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [projectActionError, setProjectActionError] = useState<string>()
  const [expandedSessionProjectIds, setExpandedSessionProjectIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  useEffect(() => {
    const syncRecovery = (): void => setPendingRecovery(readSomaResearchRecovery())
    const unsubscribe = observeSomaResearchRecovery(syncRecovery)
    syncRecovery()
    return unsubscribe
  }, [])

  useEffect(() => {
    if (!projectsLoaded) void loadProjects().catch(() => undefined)
  }, [loadProjects, projectsLoaded])

  const activeProjects = useMemo(
    () =>
      projects
        .filter((project) => project.archivedAt === undefined)
        .slice()
        .sort((left, right) => right.updatedAt - left.updatedAt),
    [projects]
  )

  const sessionsByProject = useMemo(() => {
    const grouped = new Map<string, typeof sessions>()
    for (const session of sessions) {
      if (session.archivedAt !== undefined) continue
      const list = grouped.get(session.projectId) ?? []
      list.push(session)
      grouped.set(session.projectId, list)
    }
    for (const [projectId, list] of grouped) {
      grouped.set(
        projectId,
        list.slice().sort((left, right) => right.updatedAt - left.updatedAt)
      )
    }
    return grouped
  }, [sessions])

  const pendingRecoveryProjectId = pendingRecovery
    ? resolveSomaResearchRecoveryProjectId(pendingRecovery, projects)
    : undefined
  const recoveryTargets = activeProjects.filter((project) => !draftProjectIds.has(project.id))
  const selectedRecoveryTargetId = recoveryTargets.some(
    (project) => project.id === recoveryTargetProjectId
  )
    ? recoveryTargetProjectId
    : recoveryTargets[0]?.id
  const needsRecoveryTarget =
    pendingRecovery !== undefined && projectsLoaded && pendingRecoveryProjectId === undefined
  const recoveryNotice =
    pendingRecovery && !needsRecoveryTarget
      ? t('A legacy unsent draft was found. It is retained and will not be sent automatically.')
      : undefined

  const retryProjects = async (): Promise<void> => {
    setRetryingProjects(true)
    try {
      await loadProjects()
    } finally {
      setRetryingProjects(false)
    }
  }

  const startResearchInProject = (projectId: string): void => {
    openProjectDraft(projectId, 'user')
  }

  const toggleProjectPin = (project: (typeof projects)[number]): void => {
    if (pinningProjectIds.has(project.id)) return
    setPinningProjectIds((current) => new Set(current).add(project.id))
    setProjectActionError(undefined)
    void updateProject({
      id: project.id,
      pinned: !project.pinned,
      expectedUpdatedAt: project.updatedAt
    })
      .catch((error: unknown) =>
        setProjectActionError(
          error instanceof Error ? error.message : t('Could not update project pin.')
        )
      )
      .finally(() =>
        setPinningProjectIds((current) => {
          const next = new Set(current)
          next.delete(project.id)
          return next
        })
      )
  }

  const archiveProject = (project: (typeof projects)[number]): void => {
    if (!canDeleteProjects || !hasCompleteSessionCatalog || archivingProjectIds.has(project.id)) {
      return
    }
    const hasActiveSession = sessions.some(
      (session) =>
        session.projectId === project.id &&
        session.archivedAt === undefined &&
        projectPresentedSessionActionability(session).activity !== 'inactive'
    )
    if (hasActiveSession) return
    setArchivingProjectIds((current) => new Set(current).add(project.id))
    setProjectActionError(undefined)
    void updateProjectArchive({
      id: project.id,
      archived: true,
      expectedArchiveRevision: project.archiveRevision ?? 0
    })
      .then((archived) => useArchiveUndoStore.getState().enqueueProject(archived))
      .catch((error: unknown) =>
        setProjectActionError(
          error instanceof Error ? error.message : t('Could not archive project.')
        )
      )
      .finally(() =>
        setArchivingProjectIds((current) => {
          const next = new Set(current)
          next.delete(project.id)
          return next
        })
      )
  }

  const confirmDeleteProject = (): void => {
    if (!projectToDelete || !canDeleteProjects || isDeletingProject) return
    const projectId = projectToDelete.id
    setIsDeletingProject(true)
    setDeleteProjectError(undefined)
    void deleteProject(projectId)
      .then(() => {
        useSessionStore.getState().removeSessionsForProject(projectId)
        setProjectToDelete(undefined)
      })
      .catch(() => setDeleteProjectError(t('Could not delete the project. Please try again.')))
      .finally(() => setIsDeletingProject(false))
  }

  const toggleProjectSessions = (projectId: string): void => {
    setExpandedSessionProjectIds((current) => {
      const next = new Set(current)
      if (next.has(projectId)) next.delete(projectId)
      else next.add(projectId)
      return next
    })
  }

  const restorePendingRecovery = (): void => {
    if (!pendingRecovery || !selectedRecoveryTargetId) return
    setRecoveryError(undefined)
    if (!retargetSomaResearchRecovery(pendingRecovery.createdAt, selectedRecoveryTargetId)) {
      setRecoveryError(t('Could not update the draft. Please try again.'))
    }
  }

  return (
    <SomaPageShell>
      <div className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
        <header className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-serif text-2xl font-semibold tracking-[-0.025em] text-text-000">
              {t('Projects')}
            </h1>
            <p className="mt-1 text-[12px] leading-6 text-text-200">
              {t('Keep your files and conversations together in a project.')}
            </p>
          </div>
          <button
            type="button"
            onClick={projectForm.openCreateDialog}
            disabled={!projectsLoaded}
            title={projectsLoaded ? undefined : t('Loading…')}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-text-200 hover:bg-bg-200 hover:text-text-000 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {t('New project')}
          </button>
        </header>

        <PackageOperationIndicator />

        {projectActionError ? (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-danger-000/10 px-3 py-2 text-xs text-danger-000"
          >
            {projectActionError}
          </p>
        ) : null}

        {needsRecoveryTarget && pendingRecovery ? (
          <section
            aria-labelledby="soma-recovery-draft-title"
            className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-4"
          >
            <h2 id="soma-recovery-draft-title" className="text-[12px] font-semibold text-text-000">
              {t('Unsent draft needs a project')}
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-text-200">
              {t(
                'The original project is no longer available. Choose another project to restore this draft. Nothing will be sent automatically.'
              )}
            </p>
            <p className="mt-2 line-clamp-2 rounded-md bg-bg-000 px-3 py-2 text-xs leading-5 text-text-100">
              {pendingRecovery.question || t('Draft contains selected research resources')}
            </p>
            {recoveryTargets.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-medium text-text-200">
                  {t('Restore into')}
                  <select
                    aria-label={t('Project for this recovered draft')}
                    value={selectedRecoveryTargetId}
                    onChange={(event) => setRecoveryTargetProjectId(event.target.value)}
                    className="h-8 min-w-48 rounded-md border border-border-300 bg-bg-000 px-2 text-xs text-text-000 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {recoveryTargets.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  type="button"
                  size="sm"
                  onClick={restorePendingRecovery}
                  disabled={!selectedRecoveryTargetId}
                >
                  {t('Restore draft')}
                </Button>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-5 text-text-200">
                {t(
                  'This draft will stay here until an empty project is available. Create a project to restore it.'
                )}
              </p>
            )}
            {recoveryError ? (
              <p role="alert" className="mt-2 text-xs leading-5 text-destructive">
                {recoveryError}
              </p>
            ) : null}
          </section>
        ) : recoveryNotice ? (
          <div
            role="status"
            className="mb-4 rounded-lg border border-border-300/70 bg-bg-000 px-4 py-3 text-xs leading-5 text-text-200"
          >
            {recoveryNotice}
          </div>
        ) : null}

        {!hasCompleteSessionCatalog ? (
          <div
            role="status"
            className="mb-4 rounded-lg border border-border-300/70 bg-bg-000 px-4 py-3 text-xs leading-5 text-text-200"
          >
            {t(
              'Project catalog is being restored. Existing projects and conversations remain available; project management will resume when recovery finishes.'
            )}
          </div>
        ) : null}

        {loadError ? (
          <ErrorNotice
            role="alert"
            className="mb-4"
            description={t('Soma could not load projects. Retry to continue.')}
            primaryButton={{
              label: retryingProjects ? t('Retrying...') : t('Retry'),
              loading: retryingProjects,
              onClick: () => void retryProjects()
            }}
          />
        ) : null}

        {!projectsLoaded ? (
          <div className="rounded-xl border border-border-300/70 bg-bg-000 py-16 text-center text-xs text-text-200">
            {t('Loading…')}
          </div>
        ) : (
          <section aria-label={t('Projects')}>
            {loadError && activeProjects.length === 0 ? null : activeProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border-300/80 bg-bg-10 px-6 py-14 text-center">
                <div className="mx-auto grid size-11 place-items-center rounded-xl border border-border-300/75 bg-bg-000 text-text-200">
                  <FolderKanban className="size-5" strokeWidth={1.7} aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-[15px] font-semibold text-text-000">
                  {t('No projects yet')}
                </h2>
                <p className="mx-auto mt-2 max-w-md text-[12px] leading-6 text-text-200">
                  {t('Keep your files and conversations together in a project.')}
                </p>
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {activeProjects.map((project) => {
                  const projectSessions = sessionsByProject.get(project.id) ?? []
                  const showAllSessions = expandedSessionProjectIds.has(project.id)
                  const previewSessions = showAllSessions
                    ? projectSessions
                    : projectSessions.slice(0, 4)
                  const hasDraft = draftProjectIds.has(project.id)
                  const latestReplaySession = projectSessions[0]
                  const hasActiveSession = projectSessions.some(
                    (session) =>
                      projectPresentedSessionActionability(session).activity !== 'inactive'
                  )
                  return (
                    <article
                      key={project.id}
                      className="flex min-h-[220px] flex-col rounded-xl border border-border-300/80 bg-bg-000 p-4 shadow-[0_1px_0_rgba(30,28,24,0.03)]"
                    >
                      <div className="flex items-start gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-bg-200 text-primary">
                          <FolderKanban className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-text-000">
                            {project.name}
                          </span>
                          <span className="mt-1 block line-clamp-2 text-xs leading-5 text-text-200">
                            {project.description || t('Project description not provided')}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <span className="text-xs text-text-300">
                            {formatRelativeTime(project.updatedAt)}
                          </span>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                data-testid={`project-actions-${project.id}`}
                                aria-label={t('Project actions')}
                                className="grid size-7 place-items-center rounded-md text-text-300 hover:bg-bg-200 hover:text-text-000 focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Ellipsis className="size-4" aria-hidden="true" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-48">
                              <DropdownMenuItem onSelect={() => startResearchInProject(project.id)}>
                                <FlaskConical className="size-4 text-text-300" aria-hidden="true" />
                                {t('New research')}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => projectForm.openEditDialog(project)}
                              >
                                <Settings className="size-4 text-text-300" aria-hidden="true" />
                                {t('Project settings')}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={pinningProjectIds.has(project.id)}
                                onSelect={() => toggleProjectPin(project)}
                              >
                                <Pin
                                  className={project.pinned ? 'size-4 fill-current' : 'size-4'}
                                  aria-hidden="true"
                                />
                                {t(project.pinned ? 'Unpin project' : 'Pin project')}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                disabled={
                                  !canDeleteProjects ||
                                  !hasCompleteSessionCatalog ||
                                  hasActiveSession ||
                                  archivingProjectIds.has(project.id)
                                }
                                onSelect={() => archiveProject(project)}
                              >
                                <Archive className="size-4 text-text-300" aria-hidden="true" />
                                {archivingProjectIds.has(project.id)
                                  ? t('Archiving…')
                                  : t('Archive', { context: 'verb' })}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={
                                  typeof window.api?.saveProjectArtifacts !== 'function' ||
                                  isDownloadingProjectArtifacts
                                }
                                onSelect={() => setProjectToDownload(project)}
                              >
                                <Download className="size-4 text-text-300" aria-hidden="true" />
                                {t('Download artifacts')}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={!sessionPackageImportAvailable()}
                                onSelect={() => void importSessionPackage(project.id)}
                              >
                                <Upload className="size-4 text-text-300" aria-hidden="true" />
                                {t('Import .science')}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                disabled={!canDeleteProjects}
                                className="text-danger-000 data-[highlighted]:bg-danger-000/10 data-[highlighted]:text-danger-000"
                                onSelect={() => {
                                  setDeleteProjectError(undefined)
                                  setProjectToDelete(project)
                                }}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                                {t('Delete')}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </span>
                      </div>

                      <div className="mt-4 min-h-0 flex-1 border-t border-border-300/70 pt-3">
                        {previewSessions.length === 0 && !hasDraft ? (
                          <div className="flex h-full min-h-12 items-center justify-center text-xs text-text-300">
                            {t('No research conversations yet')}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            {hasDraft ? (
                              <button
                                type="button"
                                data-soma-project-draft="true"
                                onClick={() => openProjectDraft(project.id, 'user')}
                                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-bg-200"
                              >
                                <PencilLine
                                  className="size-3.5 shrink-0 text-primary"
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1 truncate text-xs font-medium text-text-100">
                                  {t('Unsent drafts')}
                                </span>
                                <span className="shrink-0 text-xs text-text-300">
                                  {t('Continue editing draft')}
                                </span>
                              </button>
                            ) : null}
                            {previewSessions.map((session) => (
                              <SomaProjectSessionRow
                                key={session.id}
                                session={session}
                                projectName={project.name}
                                timeLabel={formatRelativeTime(session.updatedAt)}
                                canMutate={hasCompleteSessionCatalog}
                                canDelete={canDeleteProjects}
                                onOpen={() => openSession(project.id, session.id, 'user')}
                              />
                            ))}
                            {projectSessions.length > 4 ? (
                              <button
                                type="button"
                                data-testid={`toggle-project-sessions-${project.id}`}
                                aria-expanded={showAllSessions}
                                onClick={() => toggleProjectSessions(project.id)}
                                className="mt-1 flex w-full items-center rounded-md px-2 py-1 text-left text-xs font-medium text-text-300 hover:bg-bg-200 hover:text-text-000"
                              >
                                {showAllSessions
                                  ? t('Show less')
                                  : `${t('Show all')} (${projectSessions.length})`}
                              </button>
                            ) : null}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-xs text-text-300">
                          {t('{{count}} research conversations', {
                            count: projectSessions.length,
                            defaultValue_one: '{{count}} research conversation'
                          })}
                          {hasDraft ? ` · ${t('Unsent drafts')}` : ''}
                        </span>
                        <span className="flex items-center gap-3">
                          <button
                            type="button"
                            data-soma-project-replay={
                              latestReplaySession ? 'available' : 'unavailable'
                            }
                            disabled={!latestReplaySession}
                            aria-label={
                              latestReplaySession
                                ? t('View replay')
                                : t('No recorded research is available to replay yet.')
                            }
                            title={
                              latestReplaySession
                                ? t('Research replay')
                                : t('No recorded research is available to replay yet.')
                            }
                            onClick={() => {
                              if (latestReplaySession) openSessionReplay(latestReplaySession)
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-text-300 transition-colors hover:text-text-000 disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <Play className="size-3.5" aria-hidden="true" />
                            {t('Research replay')}
                          </button>
                          <button
                            type="button"
                            onClick={() => startResearchInProject(project.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            <FlaskConical className="size-3.5" aria-hidden="true" />
                            {t('New research')}
                          </button>
                        </span>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        )}
      </div>

      <ProjectFormDialog {...projectForm.dialogProps} />
      <DeleteProjectDialog
        project={projectToDelete}
        sessionCount={
          projectToDelete ? (sessionsByProject.get(projectToDelete.id)?.length ?? 0) : 0
        }
        hasCompleteSessionCatalog={hasCompleteSessionCatalog}
        canDelete={canDeleteProjects}
        isDeleting={isDeletingProject}
        error={deleteProjectError}
        onCancel={() => {
          if (!isDeletingProject) {
            setProjectToDelete(undefined)
            setDeleteProjectError(undefined)
          }
        }}
        onConfirmDelete={confirmDeleteProject}
      />
      <DownloadProjectArtifactsDialog
        project={projectToDownload}
        onClose={() => setProjectToDownload(undefined)}
        onDownloadingChange={setIsDownloadingProjectArtifacts}
      />
    </SomaPageShell>
  )
}
