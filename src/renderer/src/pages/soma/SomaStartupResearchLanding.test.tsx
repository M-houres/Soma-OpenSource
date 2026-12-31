// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'

import { resetSomaNavigationForTests } from './soma-navigation-store'
import { SomaStartupResearchLanding } from './SomaStartupResearchLanding'

let container: HTMLDivElement
let root: Root

describe('SomaStartupResearchLanding', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    resetSomaNavigationForTests()
    useProjectStore.setState({ ...createInitialProjectState(), isLoaded: true })
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: undefined,
      isSomaGlobalResearchDraft: false,
      explicitNavigationRevision: 0
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    resetSomaNavigationForTests()
  })

  it('opens the real research composer on a fresh install with no projects', async () => {
    await act(async () => root.render(<SomaStartupResearchLanding />))

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBeUndefined()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
  })

  it('opens New research on every launch even when projects already exist', async () => {
    useProjectStore.setState({
      ...createInitialProjectState(),
      isLoaded: true,
      projects: [
        {
          id: 'project-existing',
          name: 'Existing project',
          description: '',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 1
        }
      ]
    })

    await act(async () => root.render(<SomaStartupResearchLanding />))

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBeUndefined()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
  })

  it('does not override a destination already chosen by a deep link', async () => {
    useNavigationStore.setState({
      view: 'workspace',
      activeProjectId: 'project-existing',
      explicitNavigationRevision: 1
    })

    await act(async () => root.render(<SomaStartupResearchLanding />))

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-existing')
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(false)
  })

  it('runs at most once so returning to Projects stays user-controlled', async () => {
    await act(async () => root.render(<SomaStartupResearchLanding />))
    act(() => useNavigationStore.getState().goHome('user'))

    await act(async () => root.render(<SomaStartupResearchLanding />))

    expect(useNavigationStore.getState().view).toBe('home')
  })
})
