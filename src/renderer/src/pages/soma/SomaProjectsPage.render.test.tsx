// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import {
  configureComposerDraftStorage,
  revokeComposerDraftStorage,
  writeComposerDraft
} from '@/pages/workspace/composer-draft-storage'
import {
  WorkspaceComposerDraftsProvider,
  useWorkspaceComposerDrafts
} from '@/pages/workspace/workspace-composer-drafts'
import { useNavigationStore } from '@/stores/navigation-store'
import {
  createInitialPreviewWorkbenchState,
  usePreviewWorkbenchStore
} from '@/stores/preview-workbench-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import {
  createInitialSessionState,
  type ChatSession,
  useSessionStore
} from '@/stores/session-store'

import { SomaProjectsPage } from './SomaProjectsPage'
import { resetSomaDefaultResearchProjectForTests } from './soma-default-research-project'
import { resetSomaNavigationForTests } from './soma-navigation-store'
import {
  clearSomaResearchRecovery,
  readSomaResearchRecovery,
  SOMA_RESEARCH_RECOVERY_STORAGE_KEY
} from './soma-research-recovery'

let container: HTMLDivElement
let root: Root
let draftsOwner: ReturnType<typeof useWorkspaceComposerDrafts> | undefined
const TEST_DRAFT_SCOPE = 'soma-projects-page-test'

const DraftsProbe = (): null => {
  const owner = useWorkspaceComposerDrafts()
  useLayoutEffect(() => {
    draftsOwner = owner
  }, [owner])
  return null
}

describe('Soma projects overview drafts', () => {
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await i18next.changeLanguage('en')
    window.localStorage.clear()
    configureComposerDraftStorage(TEST_DRAFT_SCOPE, 'profile')
    resetSomaNavigationForTests()
    resetSomaDefaultResearchProjectForTests()
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [
        {
          id: 'project-metabolism',
          name: 'Metabolism',
          description: 'Obesity and diabetes',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 2
        }
      ],
      isLoaded: true
    })
    useSessionStore.setState(createInitialSessionState())
    usePreviewWorkbenchStore.setState(createInitialPreviewWorkbenchState())
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: 'project-metabolism',
      pendingSomaResearchPrefill: undefined
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    revokeComposerDraftStorage()
    vi.restoreAllMocks()
    resetSomaNavigationForTests()
    resetSomaDefaultResearchProjectForTests()
  })

  it('shows a project draft instead of claiming the project is empty', async () => {
    draftsOwner = undefined
    await act(async () =>
      root.render(
        <WorkspaceComposerDraftsProvider>
          <DraftsProbe />
          <SomaProjectsPage />
        </WorkspaceComposerDraftsProvider>
      )
    )
    await act(async () => undefined)

    expect(container.textContent).toContain('No research conversations yet')

    const draft = {
      doc: { nodes: [{ type: 'text' as const, text: 'Draft study question' }] },
      annotations: [],
      attachments: [],
      attachmentTransfers: [],
      automaticReadingEnabled: true
    }
    await act(async () => {
      draftsOwner!.draftsRef.current['new:project-metabolism'] = draft
      writeComposerDraft('project-metabolism', 'new:project-metabolism', draft)
    })

    expect(container.textContent).not.toContain('No research conversations yet')
    expect(container.textContent).toContain('Unsent drafts')
    expect(container.textContent).toContain('0 research conversations · Unsent drafts')

    const draftButton = container.querySelector<HTMLButtonElement>(
      '[data-soma-project-draft="true"]'
    )
    expect(draftButton).toBeTruthy()
    await act(async () => draftButton!.click())
    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-metabolism')
  })

  it('starts research from the project card in the workspace composer', async () => {
    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    const newResearch = [...container.querySelectorAll<HTMLButtonElement>('article button')].find(
      (button) => button.textContent?.includes('New research')
    )
    expect(newResearch).toBeTruthy()
    await act(async () => newResearch!.click())

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-metabolism')
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('keeps New project available when delete permission is unavailable', async () => {
    await act(async () => root.render(<SomaProjectsPage canDeleteProjects={false} />))
    await act(async () => undefined)

    const newProject = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'New project'
    )
    expect(newProject).toBeTruthy()
    expect(newProject?.disabled).toBe(false)

    await act(async () => newProject!.click())
    await waitFor(() => expect(document.querySelector('#project-form-name')).not.toBeNull())
  })

  it('exposes the project-card actions and starts research from the menu', async () => {
    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="project-actions-project-metabolism"]'
    )
    expect(trigger).not.toBeNull()
    await act(async () =>
      trigger!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    )
    await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull())

    const menu = document.querySelector<HTMLElement>('[role="menu"]')!
    expect(menu.textContent).toContain('New research')
    expect(menu.textContent).toContain('Project settings')
    expect(menu.textContent).toContain('Pin project')
    expect(menu.textContent).toContain('Archive')
    expect(menu.textContent).toContain('Download artifacts')
    expect(menu.textContent).toContain('Import .science')
    expect(menu.textContent).toContain('Delete')

    const newResearch = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'New research'
    )
    expect(newResearch).toBeTruthy()
    await act(async () => newResearch!.click())
    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-metabolism')
  })

  it('disables project archive while the session catalog is incomplete', async () => {
    await act(async () =>
      root.render(<SomaProjectsPage hasCompleteSessionCatalog={false} />)
    )
    await act(async () => undefined)

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="project-actions-project-metabolism"]'
    )
    expect(trigger).not.toBeNull()
    await act(async () =>
      trigger!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    )
    await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull())

    const archive = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'Archive'
    )
    expect(archive?.getAttribute('aria-disabled')).toBe('true')
  })

  it('opens Project settings from the project-card menu', async () => {
    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="project-actions-project-metabolism"]'
    )
    await act(async () =>
      trigger!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    )
    await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull())
    const settings = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'Project settings'
    )
    expect(settings).toBeTruthy()
    await act(async () => settings!.click())

    await waitFor(() => expect(document.querySelector('#project-form-name')).not.toBeNull())
    expect(document.body.textContent).toContain('Project Settings')
  })

  it('starts the first research directly from an empty My research page', async () => {
    const created = {
      id: 'default-project',
      name: 'My research',
      description: '',
      agentContext: '',
      isExample: false,
      createdAt: 1,
      updatedAt: 2
    }
    const create = vi.fn().mockResolvedValue(created)
    window.api = { projects: { create } } as unknown as Window['api']
    useProjectStore.setState({ ...createInitialProjectState(), isLoaded: true })
    useNavigationStore.setState({ view: 'home', activeProjectId: undefined })

    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)
    // The empty Projects page is intentionally a plain catalog. New research is owned by the
    // persistent Soma navigation so the same start action is available on every Soma page.
    const content = container.querySelector<HTMLElement>('main') ?? container
    const researchActions = [...container.querySelectorAll<HTMLButtonElement>('button')].filter(
      (button) => button.textContent?.trim() === 'New research'
    )
    expect(researchActions).toHaveLength(1)
    expect(
      [...content.querySelectorAll<HTMLButtonElement>('button')].some(
        (button) => button.textContent?.trim() === 'New project'
      )
    ).toBe(true)
    await act(async () => {
      researchActions[0]!.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(create).not.toHaveBeenCalled()
    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBeUndefined()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('uses singular conversation copy for one research session', async () => {
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: [
        {
          id: 'session-single',
          projectId: 'project-metabolism',
          title: 'Single study',
          cwd: '/workspace/project-metabolism',
          status: 'idle',
          messages: [],
          createdAt: 1,
          updatedAt: 2
        } satisfies ChatSession
      ]
    })

    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain('1 research conversation')
    expect(container.textContent).not.toContain('1 research conversations')
  })

  it('marks Research Replay unavailable when a project has no recorded session', async () => {
    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    const replay = container.querySelector<HTMLButtonElement>(
      '[data-soma-project-replay="unavailable"]'
    )
    expect(replay).not.toBeNull()
    expect(replay?.disabled).toBe(true)
    expect(replay?.getAttribute('aria-label')).toBe(
      'No recorded research is available to replay yet.'
    )
  })

  it('opens Research Replay for the latest session in the project workspace', async () => {
    const session = {
      id: 'session-replay',
      projectId: 'project-metabolism',
      title: 'Recorded metabolism study',
      cwd: '/workspace/project-metabolism',
      status: 'idle' as const,
      messages: [],
      createdAt: 1,
      updatedAt: 5
    } satisfies ChatSession
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: [session]
    })

    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    const replay = container.querySelector<HTMLButtonElement>(
      '[data-soma-project-replay="available"]'
    )
    expect(replay).not.toBeNull()
    expect(replay?.disabled).toBe(false)
    await act(async () => replay!.click())

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-metabolism')
    expect(useSessionStore.getState().selectedSessionId).toBe(session.id)
    expect(usePreviewWorkbenchStore.getState().panelState).toBe('open')
    expect(usePreviewWorkbenchStore.getState().items).toContainEqual(
      expect.objectContaining({
        toolKind: 'replay',
        projectId: 'project-metabolism',
        replaySourceProjectId: 'project-metabolism',
        replaySourceSessionId: session.id,
        title: session.title
      })
    )
  })

  it('opens replay from the correct project when several projects have sessions', async () => {
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [
        {
          id: 'project-metabolism',
          name: 'Metabolism',
          description: 'Obesity and diabetes',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 2
        },
        {
          id: 'project-genomics',
          name: 'Genomics',
          description: 'Single-cell study',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 3
        }
      ],
      isLoaded: true
    })
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: [
        {
          id: 'session-metabolism',
          projectId: 'project-metabolism',
          title: 'Metabolism replay',
          cwd: '',
          status: 'idle',
          messages: [],
          createdAt: 1,
          updatedAt: 2
        },
        {
          id: 'session-genomics',
          projectId: 'project-genomics',
          title: 'Genomics replay',
          cwd: '',
          status: 'idle',
          messages: [],
          createdAt: 1,
          updatedAt: 3
        }
      ]
    })

    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    const genomicsCard = [...container.querySelectorAll<HTMLElement>('article')].find((card) =>
      card.textContent?.includes('Genomics')
    )
    const replay = genomicsCard?.querySelector<HTMLButtonElement>(
      '[data-soma-project-replay="available"]'
    )
    expect(replay).not.toBeNull()
    await act(async () => replay!.click())

    expect(useNavigationStore.getState().activeProjectId).toBe('project-genomics')
    expect(useSessionStore.getState().selectedSessionId).toBe('session-genomics')
    expect(usePreviewWorkbenchStore.getState().items).toContainEqual(
      expect.objectContaining({
        toolKind: 'replay',
        replaySourceProjectId: 'project-genomics',
        replaySourceSessionId: 'session-genomics'
      })
    )
  })

  it('reveals every conversation from a project card without leaving the overview', async () => {
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: Array.from({ length: 6 }, (_, index) => ({
        id: `session-${index + 1}`,
        projectId: 'project-metabolism',
        title: `Study ${index + 1}`,
        cwd: '/workspace/project-metabolism',
        status: 'idle',
        messages: [],
        createdAt: index + 1,
        updatedAt: index + 1
      })) satisfies ChatSession[]
    })

    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    const card = container.querySelector<HTMLElement>('article')!
    expect(card.textContent).toContain('Study 3')
    expect(card.textContent).not.toContain('Study 2')

    const toggle = card.querySelector<HTMLButtonElement>(
      '[data-testid="toggle-project-sessions-project-metabolism"]'
    )
    expect(toggle?.textContent).toContain('Show all (6)')
    await act(async () => toggle!.click())

    expect(card.textContent).toContain('Study 2')
    expect(card.textContent).toContain('Study 1')
    expect(toggle?.textContent).toContain('Show less')
  })

  it('removes the recovery notice once the retained draft has been handed off', async () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 7,
        question: 'recover me',
        projectId: 'project-metabolism',
        skillIds: []
      })
    )

    await act(async () => root.render(<SomaProjectsPage />))
    expect(container.textContent).toContain('A legacy unsent draft was found')

    await act(async () => clearSomaResearchRecovery(7))

    expect(container.textContent).not.toContain('A legacy unsent draft was found')
  })

  it('lets the user choose a Project when the original recovery target is gone', async () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 13,
        question: 'A draft that needs a safe home',
        projectId: 'deleted-project',
        skillIds: []
      })
    )

    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain('Unsent draft needs a project')
    expect(container.textContent).toContain('A draft that needs a safe home')
    const projectSelect = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Project for this recovered draft"]'
    )
    expect(projectSelect?.value).toBe('project-metabolism')

    const restore = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Restore draft'
    )
    expect(restore).toBeTruthy()
    await act(async () => restore!.click())

    expect(readSomaResearchRecovery()).toMatchObject({
      createdAt: 13,
      projectId: 'project-metabolism'
    })
  })

  it('shows a draft restored from profile storage before Workspace mounts', async () => {
    writeComposerDraft('project-metabolism', 'new:project-metabolism', {
      doc: { nodes: [{ type: 'text', text: 'Persisted study question' }] },
      annotations: [],
      attachments: [],
      attachmentTransfers: [],
      automaticReadingEnabled: true
    })
    // Reconfigure to simulate a renderer restart: the live draftsRef is empty and only the profile
    // storage snapshot remains.
    configureComposerDraftStorage(TEST_DRAFT_SCOPE, 'profile')
    draftsOwner = undefined

    await act(async () =>
      root.render(
        <WorkspaceComposerDraftsProvider>
          <DraftsProbe />
          <SomaProjectsPage />
        </WorkspaceComposerDraftsProvider>
      )
    )
    await act(async () => undefined)

    expect(container.textContent).toContain('Unsent drafts')
    expect(container.textContent).toContain('0 research conversations · Unsent drafts')
  })

  it('shows a project load failure instead of an empty project state and retries', async () => {
    const retryLoadProjects = vi
      .spyOn(useProjectStore.getState(), 'loadProjects')
      .mockResolvedValue(undefined)
    useProjectStore.setState({
      projects: [],
      isLoaded: true,
      loadError: 'Soma could not load projects. Retry to continue.'
    })

    await act(async () => root.render(<SomaProjectsPage />))
    await act(async () => undefined)

    expect(container.textContent).toContain('Soma could not load projects. Retry to continue.')
    expect(container.textContent).not.toContain('No projects yet')

    const retryButton = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Retry'
    )
    expect(retryButton).toBeTruthy()
    await act(async () => retryButton!.click())
    expect(retryLoadProjects).toHaveBeenCalledTimes(1)
  })
})
