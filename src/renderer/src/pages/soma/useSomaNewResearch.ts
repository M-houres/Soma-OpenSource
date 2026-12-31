import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useNavigationStore } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'

type SomaNewResearchOptions = {
  onNavigate?: () => void
}

type SomaNewResearchController = {
  openNewResearch: () => Promise<boolean>
  isOpeningNewResearch: boolean
  error: string | undefined
  clearError: () => void
}

// One entry behavior for the global New research action and the empty My research page. A Project
// that is actually open in the Workspace stays authoritative. Otherwise this opens a draft that is
// not attached to any Project yet; the first send creates or reuses "My research". A request that
// loses to explicit navigation can finish in the background without stealing the destination.
export const useSomaNewResearch = (
  options: SomaNewResearchOptions = {}
): SomaNewResearchController => {
  const { t } = useTranslation()
  const view = useNavigationStore((state) => state.view)
  const activeProjectId = useNavigationStore((state) => state.activeProjectId)
  const projects = useProjectStore((state) => state.projects)
  const projectsLoaded = useProjectStore((state) => state.isLoaded)
  const loadProjects = useProjectStore((state) => state.loadProjects)
  const openProjectDraft = useNavigationStore((state) => state.openProjectDraft)
  const openGlobalResearchDraft = useNavigationStore((state) => state.openGlobalResearchDraft)
  const [isOpeningNewResearch, setIsOpeningNewResearch] = useState(false)
  const [error, setError] = useState<string>()
  const requestSequence = useRef(0)
  const onNavigate = options.onNavigate

  const openNewResearch = useCallback(async (): Promise<boolean> => {
    const requestId = ++requestSequence.current
    setError(undefined)

    const findActiveProject = (
      candidates: typeof projects
    ): (typeof projects)[number] | undefined =>
      candidates.find(
        (project) => project.id === activeProjectId && project.archivedAt === undefined
      )
    const activeProject =
      view === 'workspace' && activeProjectId ? findActiveProject(projects) : undefined
    if (activeProject) {
      if (!openProjectDraft(activeProject.id, 'user')) return false
      onNavigate?.()
      return true
    }

    const navigationRevision = useNavigationStore.getState().userNavigationRevision
    setIsOpeningNewResearch(true)
    try {
      if (view === 'workspace' && activeProjectId && !projectsLoaded) {
        await loadProjects()
        if (requestId !== requestSequence.current) return false
        if (useNavigationStore.getState().userNavigationRevision !== navigationRevision)
          return false
        const loadedActiveProject = findActiveProject(useProjectStore.getState().projects)
        if (loadedActiveProject) {
          if (!openProjectDraft(loadedActiveProject.id, 'user')) return false
          onNavigate?.()
          return true
        }
      }
      if (requestId !== requestSequence.current) return false
      if (useNavigationStore.getState().userNavigationRevision !== navigationRevision) return false
      if (!openGlobalResearchDraft('user')) return false
      onNavigate?.()
      return true
    } catch (cause) {
      console.warn('Opening the global research draft failed', cause)
      if (requestId === requestSequence.current) {
        setError(t('Could not save project. Please try again.'))
      }
      return false
    } finally {
      if (requestId === requestSequence.current) setIsOpeningNewResearch(false)
    }
  }, [
    activeProjectId,
    loadProjects,
    onNavigate,
    openGlobalResearchDraft,
    openProjectDraft,
    projects,
    projectsLoaded,
    t,
    view
  ])

  return {
    openNewResearch,
    isOpeningNewResearch,
    error,
    clearError: () => setError(undefined)
  }
}
