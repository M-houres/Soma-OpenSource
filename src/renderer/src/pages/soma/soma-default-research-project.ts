import type { Project } from '../../../../shared/projects'

import { useProjectStore } from '@/stores/project-store'

const DEFAULT_RESEARCH_PROJECT_STORAGE_KEY = 'soma.product.default-research-project.v1'

let ensureInFlight: Promise<Project | undefined> | undefined

const isActiveProject = (project: Project | undefined): project is Project =>
  project !== undefined && project.archivedAt === undefined

export const readSomaDefaultResearchProjectId = (): string | undefined => {
  if (typeof window === 'undefined') return undefined
  try {
    const projectId = window.localStorage.getItem(DEFAULT_RESEARCH_PROJECT_STORAGE_KEY)
    return projectId && projectId.length > 0 ? projectId : undefined
  } catch {
    return undefined
  }
}

const rememberSomaDefaultResearchProjectId = (projectId: string): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(DEFAULT_RESEARCH_PROJECT_STORAGE_KEY, projectId)
  } catch {
    // The live project is still usable for this session when durable storage is unavailable.
  }
}

export const findSomaDefaultResearchProject = (
  projects: readonly Project[]
): Project | undefined => {
  const projectId = readSomaDefaultResearchProjectId()
  if (!projectId) return undefined
  return projects.find((project) => project.id === projectId && isActiveProject(project))
}

// Resolves the one Project used by the global New research entry. SQLite owns the default pointer;
// localStorage is passed only as a migration hint for a pre-pointer installation. It never falls
// back to the most recently updated Project, and concurrent callers share one database command.
export const ensureSomaDefaultResearchProject = async (
  defaultProjectName: string
): Promise<Project | undefined> => {
  if (!ensureInFlight) {
    ensureInFlight = (async () => {
      const existingProjectId = readSomaDefaultResearchProjectId()
      const project = await useProjectStore.getState().ensureDefaultResearchProject({
        name: defaultProjectName,
        ...(existingProjectId ? { existingProjectId } : {})
      })
      if (!project) return undefined
      rememberSomaDefaultResearchProjectId(project.id)
      return project
    })().finally(() => {
      ensureInFlight = undefined
    })
  }

  return ensureInFlight
}

export const resetSomaDefaultResearchProjectForTests = (): void => {
  ensureInFlight = undefined
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(DEFAULT_RESEARCH_PROJECT_STORAGE_KEY)
  }
}
