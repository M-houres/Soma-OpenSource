// Durable last-opened project selection for the `Add specialist › Chat with agent` entry.
//
// Mirrors the theme preference's persistence approach: a renderer-local value in localStorage, which
// Chromium backs from the app's userData directory so it survives application restart. The chat entry
// always re-validates this id against the live project catalog before navigating (see
// resolveCustomizeProjectId), so a deleted/missing reference falls back to the newest-existing project
// instead of a dead link.

const STORAGE_KEY = 'open-science:last-opened-project'

// Reads the persisted last-opened project id, or undefined when none has been recorded.
export const getLastOpenedProjectId = (): string | undefined => {
  const value = window.localStorage.getItem(STORAGE_KEY)
  return value && value.length > 0 ? value : undefined
}

// Records a project id as the most recently opened so a later `Chat with agent` entry re-opens it.
export const recordLastOpenedProject = (projectId: string): void => {
  window.localStorage.setItem(STORAGE_KEY, projectId)
}

// A minimal project shape sufficient for routing: id plus the updatedAt ordering used by the fallback.
type RoutingProject = {
  id: string
  updatedAt: number
}

// Resolves which project a new-conversation entry should open against the live catalog. A caller
// that already has a current Project can pass it as `preferredProjectId`; otherwise the durable
// last-opened Project wins, followed by the newest-existing Project. This keeps resource actions
// scoped to the Project the user is looking at instead of whichever Project was opened most
// recently in another surface.
export const resolveCustomizeProjectId = (
  projects: RoutingProject[],
  preferredProjectId?: string
): string | undefined => {
  if (projects.length === 0) return undefined

  if (preferredProjectId && projects.some((project) => project.id === preferredProjectId)) {
    return preferredProjectId
  }

  const lastOpened = getLastOpenedProjectId()
  if (lastOpened && projects.some((project) => project.id === lastOpened)) {
    return lastOpened
  }

  return [...projects].sort((left, right) => right.updatedAt - left.updatedAt)[0]?.id
}
