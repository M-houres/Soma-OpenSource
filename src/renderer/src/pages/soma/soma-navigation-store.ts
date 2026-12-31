import { create } from 'zustand'

import {
  clearSomaResearchRecovery,
  migrateLegacySomaResearchNavigation,
  SOMA_NAVIGATION_STORAGE_KEY
} from './soma-research-recovery'

export type SomaPage =
  'projects' | 'tasks' | 'workflows' | 'skills' | 'specialists' | 'connectors' | 'cases'

export const SOMA_SIDEBAR_COLLAPSED_WIDTH = 68
export const SOMA_SIDEBAR_DEFAULT_WIDTH = 280
export const SOMA_SIDEBAR_MIN_WIDTH = 200
export const SOMA_SIDEBAR_MAX_WIDTH = 360

export const clampSomaSidebarWidth = (width: number): number =>
  Math.min(SOMA_SIDEBAR_MAX_WIDTH, Math.max(SOMA_SIDEBAR_MIN_WIDTH, Math.round(width)))

type PersistedSomaNavigation = {
  page: SomaPage
  sidebarCollapsed: boolean
  sidebarWidth: number
}

type SomaNavigationState = PersistedSomaNavigation & {
  // Transient deep link from a Notebook run back to its owning scheduled task.
  focusedScheduledTaskId?: string
  setPage: (page: SomaPage) => void
  openScheduledTask: (taskId: string) => void
  consumeFocusedScheduledTask: () => string | undefined
  setSidebarCollapsed: (collapsed: boolean) => void
  setSidebarWidth: (width: number) => void
  toggleSidebar: () => void
}

const defaultState = (): PersistedSomaNavigation => ({
  page: 'projects',
  sidebarCollapsed: false,
  sidebarWidth: SOMA_SIDEBAR_DEFAULT_WIDTH
})

const isSomaPage = (value: unknown): value is SomaPage =>
  value === 'projects' ||
  value === 'tasks' ||
  value === 'workflows' ||
  value === 'skills' ||
  value === 'specialists' ||
  value === 'connectors' ||
  value === 'cases'

const readPersistedState = (): PersistedSomaNavigation => {
  if (typeof window === 'undefined') return defaultState()
  try {
    const raw = window.localStorage.getItem(SOMA_NAVIGATION_STORAGE_KEY)
    if (!raw) return defaultState()
    migrateLegacySomaResearchNavigation(raw)
    const parsed = JSON.parse(raw) as {
      page?: unknown
      sidebarCollapsed?: unknown
      sidebarWidth?: unknown
    }
    return {
      // `new-research` was a transient launcher page. Existing installs land on the
      // project overview instead, where research now starts in a project session.
      page:
        parsed.page === 'new-research'
          ? 'projects'
          : isSomaPage(parsed.page)
            ? parsed.page
            : 'projects',
      sidebarCollapsed: parsed.sidebarCollapsed === true,
      sidebarWidth:
        typeof parsed.sidebarWidth === 'number' && Number.isFinite(parsed.sidebarWidth)
          ? clampSomaSidebarWidth(parsed.sidebarWidth)
          : SOMA_SIDEBAR_DEFAULT_WIDTH
    }
  } catch {
    return defaultState()
  }
}

const persist = (state: PersistedSomaNavigation): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      SOMA_NAVIGATION_STORAGE_KEY,
      JSON.stringify({
        page: state.page,
        sidebarCollapsed: state.sidebarCollapsed,
        sidebarWidth: state.sidebarWidth
      } satisfies PersistedSomaNavigation)
    )
  } catch {
    // A storage failure must not prevent navigation or draft editing in this session.
  }
}

export const useSomaNavigationStore = create<SomaNavigationState>((set, get) => ({
  ...readPersistedState(),

  setPage: (page) => {
    const next = { ...get(), page }
    set({ page })
    persist(next)
  },

  openScheduledTask: (taskId) => {
    const next = { ...get(), page: 'tasks' as const, focusedScheduledTaskId: taskId }
    set({ page: 'tasks', focusedScheduledTaskId: taskId })
    persist(next)
  },

  consumeFocusedScheduledTask: () => {
    const taskId = get().focusedScheduledTaskId
    if (taskId !== undefined) set({ focusedScheduledTaskId: undefined })
    return taskId
  },

  setSidebarCollapsed: (sidebarCollapsed) => {
    const next = { ...get(), sidebarCollapsed }
    set({ sidebarCollapsed })
    persist(next)
  },

  setSidebarWidth: (width) => {
    const sidebarWidth = clampSomaSidebarWidth(width)
    const next = { ...get(), sidebarWidth }
    set({ sidebarWidth })
    persist(next)
  },

  toggleSidebar: () => get().setSidebarCollapsed(!get().sidebarCollapsed)
}))

export const resetSomaNavigationForTests = (): void => {
  const state = defaultState()
  useSomaNavigationStore.setState(state)
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(SOMA_NAVIGATION_STORAGE_KEY)
    clearSomaResearchRecovery()
  }
}
