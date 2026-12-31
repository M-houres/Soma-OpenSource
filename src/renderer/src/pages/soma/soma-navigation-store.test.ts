// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import {
  clampSomaSidebarWidth,
  resetSomaNavigationForTests,
  SOMA_SIDEBAR_DEFAULT_WIDTH,
  SOMA_SIDEBAR_MAX_WIDTH,
  SOMA_SIDEBAR_MIN_WIDTH,
  useSomaNavigationStore
} from './soma-navigation-store'

describe('Soma navigation state', () => {
  beforeEach(() => {
    resetSomaNavigationForTests()
  })

  it('defaults to the project overview after the launcher page was removed', () => {
    expect(useSomaNavigationStore.getState().page).toBe('projects')
    expect(useSomaNavigationStore.getState().sidebarWidth).toBe(SOMA_SIDEBAR_DEFAULT_WIDTH)
  })

  it('persists the selected overview page, collapsed state and sidebar width', () => {
    useSomaNavigationStore.getState().setPage('skills')
    useSomaNavigationStore.getState().setSidebarCollapsed(true)
    useSomaNavigationStore.getState().setSidebarWidth(294)

    const persisted = JSON.parse(
      window.localStorage.getItem('soma.product.navigation.v1') ?? '{}'
    ) as {
      page?: string
      sidebarCollapsed?: boolean
      sidebarWidth?: number
    }

    expect(persisted).toEqual({
      page: 'skills',
      sidebarCollapsed: true,
      sidebarWidth: 294
    })
  })

  it('clamps sidebar width to the usable range', () => {
    expect(clampSomaSidebarWidth(120)).toBe(SOMA_SIDEBAR_MIN_WIDTH)
    expect(clampSomaSidebarWidth(999)).toBe(SOMA_SIDEBAR_MAX_WIDTH)

    useSomaNavigationStore.getState().setSidebarWidth(999)
    expect(useSomaNavigationStore.getState().sidebarWidth).toBe(SOMA_SIDEBAR_MAX_WIDTH)
  })

  it('carries a transient scheduled-task deep link without persisting it', () => {
    useSomaNavigationStore.getState().openScheduledTask('task-1')

    expect(useSomaNavigationStore.getState()).toMatchObject({
      page: 'tasks',
      focusedScheduledTaskId: 'task-1'
    })
    const persisted = JSON.parse(
      window.localStorage.getItem('soma.product.navigation.v1') ?? '{}'
    ) as Record<string, unknown>
    expect(persisted).not.toHaveProperty('focusedScheduledTaskId')
    expect(useSomaNavigationStore.getState().consumeFocusedScheduledTask()).toBe('task-1')
    expect(useSomaNavigationStore.getState().focusedScheduledTaskId).toBeUndefined()
  })
})
