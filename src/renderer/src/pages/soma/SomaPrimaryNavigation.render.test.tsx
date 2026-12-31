// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import { SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE } from '@/lib/soma-research-draft'
import type { SomaCommercePublicConfig } from '../../../../shared/soma-commerce'
import {
  notifyComposerDraftChanges,
  writeComposerDraft
} from '@/pages/workspace/composer-draft-storage'
import { FOCUS_COMPOSER_EVENT } from '@/pages/workspace/composer-focus-events'
import {
  WorkspaceComposerDraftsProvider,
  useWorkspaceComposerDrafts
} from '@/pages/workspace/workspace-composer-drafts'
import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import {
  createInitialSessionState,
  type ChatSession,
  useSessionStore
} from '@/stores/session-store'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import { resetSomaMarketplaceForTests } from '@/stores/soma-marketplace-store'

import { SomaPrimaryNavigation } from './SomaPrimaryNavigation'
import { resetSomaDefaultResearchProjectForTests } from './soma-default-research-project'
import { resetSomaNavigationForTests, useSomaNavigationStore } from './soma-navigation-store'
import { SomaPublicConfigContext } from './soma-public-config-context'

const project = (
  id: string,
  name: string,
  updatedAt: number
): {
  id: string
  name: string
  description: string
  agentContext: string
  isExample: boolean
  createdAt: number
  updatedAt: number
} => ({
  id,
  name,
  description: '',
  agentContext: '',
  isExample: false,
  createdAt: 1,
  updatedAt
})

const session = (id: string, projectId: string, title: string, updatedAt: number): ChatSession => ({
  id,
  projectId,
  title,
  cwd: `/workspace/${projectId}`,
  status: 'idle',
  messages: [],
  createdAt: 1,
  updatedAt
})

let container: HTMLDivElement
let root: Root
let draftsOwner: ReturnType<typeof useWorkspaceComposerDrafts> | undefined

const DraftsProbe = (): null => {
  const owner = useWorkspaceComposerDrafts()
  useLayoutEffect(() => {
    draftsOwner = owner
  }, [owner])
  return null
}

const buttonByText = (text: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
    button.getAttribute('data-slot') === 'session-open-button'
      ? [...button.querySelectorAll('span')].some((span) => span.textContent?.trim() === text)
      : button.textContent?.trim() === text
  )

const sessionRow = (sessionId: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(`[data-session-id="${sessionId}"]`)

const openSessionActions = async (sessionId: string): Promise<HTMLButtonElement> => {
  const trigger = sessionRow(sessionId)?.querySelector<HTMLButtonElement>(
    '[data-testid="session-action-trigger"]'
  )
  if (!trigger) throw new Error(`Missing session action trigger for ${sessionId}`)
  trigger.focus()
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  return trigger
}

describe('Soma primary navigation project hierarchy', () => {
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await i18next.changeLanguage('en')
    window.localStorage.clear()
    resetSomaNavigationForTests()
    resetSomaDefaultResearchProjectForTests()
    resetSomaMarketplaceForTests()
    delete (window as { api?: Window['api'] }).api
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [project('project-b', 'Metabolism', 2), project('project-a', 'Cardiology', 1)],
      isLoaded: true
    })
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: [
        session('session-old', 'project-b', 'Older analysis', 1),
        session('session-new', 'project-b', 'Obesity evidence', 3),
        session('session-cardio', 'project-a', 'Heart study', 4)
      ]
    })
    useSettingsStore.setState(createInitialSettingsState())
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: 'project-b',
      pendingSomaResearchPrefill: undefined
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    resetSomaNavigationForTests()
    resetSomaDefaultResearchProjectForTests()
    resetSomaMarketplaceForTests()
    delete (window as { api?: Window['api'] }).api
  })

  it('shows projects as groups and nests their sessions under the active project', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.textContent).toContain('Metabolism')
    expect(container.textContent).toContain('Cardiology')
    expect(container.textContent).toContain('Obesity evidence')
    expect(container.textContent).toContain('Older analysis')
    const projectsRegion = container.querySelector<HTMLElement>(
      '[role="region"][aria-label="Projects"]'
    )
    expect(projectsRegion?.textContent).toContain('Metabolism')
    expect(projectsRegion?.textContent).toContain('Cardiology')
  })

  it('keeps catalog navigation quiet and opens the shared catalog pages', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: Array.from({ length: 23 }, (_, index) => ({
        id: `skill-${index}`,
        name: `skill-${index}`,
        displayName: `Skill ${index}`,
        description: 'Research method',
        source: 'featured' as const,
        updatedAt: '2026-10-19T00:00:00.000Z',
        enabled: true
      })),
      skillsLoaded: true,
      connectors: Array.from({ length: 37 }, (_, index) => ({
        id: `connector-${index}`,
        name: `connector-${index}`,
        displayName: `Connector ${index}`,
        description: 'Research data source',
        sources: [`Connector ${index}`],
        requiresNcbi: false,
        enabled: true,
        autoAllow: false,
        group: 'featured' as const
      })),
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.querySelector('[data-testid^="soma-nav-count-"]')).toBeNull()
    expect(container.textContent).toContain('Research skills')
    expect(container.textContent).toContain('Research specialists')
    expect(container.textContent).toContain('Research workflows')
    expect(container.textContent).toContain('Research databases')
    expect(
      container
        .querySelector<HTMLElement>('[data-soma-nav-id="connectors"]')
        ?.getAttribute('aria-label')
    ).toBe('Research databases')

    const resourceButton = (label: string): HTMLButtonElement | undefined =>
      [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
        button.textContent?.includes(label)
      )
    await act(async () => resourceButton('Research skills')?.click())
    expect(useSomaNavigationStore.getState().page).toBe('skills')
    await act(async () => resourceButton('Research specialists')?.click())
    expect(useSomaNavigationStore.getState().page).toBe('specialists')
    await act(async () => resourceButton('Research workflows')?.click())
    expect(useSomaNavigationStore.getState().page).toBe('workflows')
    await act(async () => resourceButton('Research databases')?.click())
    expect(useSomaNavigationStore.getState().page).toBe('connectors')
  })

  it('preloads the signed Marketplace catalog without rendering a navigation total', async () => {
    const entry = {
      id: 'newly-published-navigation-skill',
      displayName: '新发布导航技能',
      summary: '无需更新桌面版本即可发现的已验证技能。',
      category: 'Data Analysis' as const,
      version: '1.2.3',
      publisher: { name: 'Soma', url: 'https://soma.restin.top' },
      source: {
        repository: 'https://github.com/M-houres/Soma',
        commit: 'a'.repeat(40),
        path: 'skills/newly-published-navigation-skill'
      },
      license: 'MIT'
    }
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: [entry]
      }
    })
    window.api = {
      settings: { listSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState({ ...createInitialSettingsState(), skillsLoaded: true })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(listSkillMarketplace).toHaveBeenCalledWith()
    expect(container.querySelector('[data-testid^="soma-nav-count-"]')).toBeNull()
  })

  it('keeps the final primary destinations in one stable order', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    const labels = [...container.querySelectorAll<HTMLButtonElement>('[data-soma-nav-id]')].map(
      (button) => button.getAttribute('aria-label')
    )
    expect(labels).toEqual([
      'New research',
      'Library',
      'Scheduled tasks',
      'Research workflows',
      'Research specialists',
      'Research skills',
      'Research databases'
    ])
  })

  it('keeps the local scheduler in the primary nav when remote commerce config disables it', async () => {
    await act(async () =>
      root.render(
        <SomaPublicConfigContext.Provider
          value={{
            config: {
              features: { scheduledTasks: false }
            } as unknown as SomaCommercePublicConfig,
            loading: false,
            error: undefined,
            refresh: async () => undefined
          }}
        >
          <SomaPrimaryNavigation />
        </SomaPublicConfigContext.Provider>
      )
    )
    await act(async () => undefined)

    const tasks = container.querySelector<HTMLButtonElement>('[data-soma-nav-id="tasks"]')
    expect(tasks?.getAttribute('aria-label')).toBe('Scheduled tasks')
    await act(async () => tasks?.click())
    expect(useSomaNavigationStore.getState().page).toBe('tasks')
  })

  it('marks the literature library as the active primary destination', async () => {
    useNavigationStore.setState({ view: 'library', activeProjectId: undefined })
    await act(async () =>
      root.render(<SomaPrimaryNavigation libraryActive={false} librarySectionActive />)
    )
    await act(async () => undefined)

    const library = container.querySelector<HTMLButtonElement>('[data-soma-nav-id="library"]')
    // The literature section owns aria-current; the primary destination only mirrors its
    // active background so assistive technology still sees one current page.
    expect(library?.getAttribute('aria-current')).toBeNull()
    expect(
      container.querySelector<HTMLElement>('[data-soma-active-indicator="true"]')?.style.opacity
    ).toBe('1')
  })

  it('warms resource catalogs on startup without rendering navigation totals', async () => {
    const skills = Array.from({ length: 23 }, (_, index) => ({
      id: `skill-${index}`,
      name: `skill-${index}`,
      displayName: `Skill ${index}`,
      description: 'Research method',
      source: 'featured' as const,
      updatedAt: '2026-10-19T00:00:00.000Z',
      enabled: true
    }))
    const connectors = Array.from({ length: 37 }, (_, index) => ({
      id: `connector-${index}`,
      name: `connector-${index}`,
      displayName: `Connector ${index}`,
      description: 'Research data source',
      sources: [`Connector ${index}`],
      requiresNcbi: false,
      enabled: true,
      autoAllow: false,
      group: 'featured' as const
    }))
    const loadSkills = vi.fn(async () => useSettingsStore.setState({ skills, skillsLoaded: true }))
    const loadConnectors = vi.fn(async () =>
      useSettingsStore.setState({ connectors, connectorsLoaded: true })
    )
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: false,
      loadSkills,
      connectors: [],
      connectorsLoaded: false,
      loadConnectors
    })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(loadSkills).toHaveBeenCalledTimes(1)
    expect(loadConnectors).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid^="soma-nav-count-"]')).toBeNull()
  })

  it('opens a session in its owning project from the nested tree', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    const nestedSession = buttonByText('Obesity evidence')
    expect(nestedSession).toBeTruthy()
    await act(async () => nestedSession!.click())

    const navigation = useNavigationStore.getState()
    expect(navigation.view).toBe('workspace')
    expect(navigation.activeProjectId).toBe('project-b')
    expect(useSessionStore.getState().selectedSessionId).toBe('session-new')
  })

  it('restores the shared hover/focus Session menu without opening the row', async () => {
    const sessions = useSessionStore.getState().sessions
    const target = sessions.find((item) => item.id === 'session-new')!
    const onTogglePin = vi.fn()
    const onRenameSession = vi.fn()
    const onDownloadArtifacts = vi.fn()
    const onCheckArtifacts = vi.fn()
    const onViewNotebook = vi.fn()
    const onViewReplay = vi.fn()
    const onDiscussSession = vi.fn(async () => undefined)
    const onExportSession = vi.fn()
    const onArchiveSession = vi.fn()
    const onDeleteSession = vi.fn()
    const onSessionActionsOpenChange = vi.fn()

    await act(async () =>
      root.render(
        <SomaPrimaryNavigation
          onSessionActionsOpenChange={onSessionActionsOpenChange}
          sessionActions={{
            canMutateConversations: true,
            canDeleteConversations: true,
            canDownloadArtifacts: true,
            canArchiveSession: () => true,
            onTogglePin,
            onRenameSession,
            onDownloadArtifacts,
            onCheckArtifacts,
            onViewNotebook,
            onViewReplay,
            onDiscussSession,
            onExportSession,
            onArchiveSession,
            onDeleteSession
          }}
        />
      )
    )
    await act(async () => undefined)

    const trigger = await openSessionActions(target.id)
    expect(trigger.classList).toContain('opacity-0')
    expect(trigger.classList).toContain('group-hover:opacity-100')
    expect(trigger.classList).toContain('group-focus-within:opacity-100')
    expect(trigger.classList).toContain('focus-visible:opacity-100')
    expect(trigger.classList).toContain('data-[state=open]:opacity-100')
    expect(trigger.classList).toContain('[@media(hover:none)]:opacity-100')
    expect(onSessionActionsOpenChange).toHaveBeenCalledWith(target.id, true)

    const menu = document.querySelector<HTMLElement>('[role="menu"]')
    expect(menu).not.toBeNull()
    const actionIds = [...menu!.querySelectorAll<HTMLElement>('[data-action-id]')].map(
      (item) => item.dataset.actionId
    )
    expect(actionIds).toEqual(
      expect.arrayContaining([
        'toggle-pin',
        'edit',
        'discuss',
        'view-replay',
        'download-artifacts',
        'check-artifacts',
        'view-notebook',
        'archive',
        'delete'
      ])
    )
    expect(menu?.textContent).toContain('Export')

    await act(async () => {
      menu!.querySelector<HTMLElement>('[data-action-id="toggle-pin"]')!.click()
    })
    expect(onTogglePin).toHaveBeenCalledWith(target)
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
    expect(onSessionActionsOpenChange).toHaveBeenLastCalledWith(target.id, false)
  })

  it('keeps Session actions visible in touch/mobile mode', async () => {
    await act(async () =>
      root.render(
        <SomaPrimaryNavigation
          mobileMode
          sessionActions={{
            canMutateConversations: true,
            canDeleteConversations: true,
            canDownloadArtifacts: true,
            onTogglePin: vi.fn(),
            onRenameSession: vi.fn()
          }}
        />
      )
    )
    await act(async () => undefined)

    const trigger = sessionRow('session-new')?.querySelector<HTMLButtonElement>(
      '[data-testid="session-action-trigger"]'
    )
    expect(trigger?.classList).toContain('opacity-100')
    expect(trigger?.classList).toContain('[@media(hover:none)]:opacity-100')
  })

  it('restores base row status and imported read-only state', async () => {
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: [
        session('session-running', 'project-b', 'Running analysis', 3),
        session('session-waiting', 'project-b', 'Waiting approval', 2),
        session('session-imported', 'project-b', 'Imported evidence', 1)
      ]
    })
    useSessionStore.setState((state) => ({
      sessions: state.sessions.map((item) => {
        if (item.id === 'session-running') return { ...item, status: 'running' }
        if (item.id === 'session-waiting') return { ...item, status: 'waiting-permission' }
        return {
          ...item,
          packageOrigin: {
            importId: 'import-session-imported',
            sourceProjectId: 'source-project',
            sourceSessionId: 'source-session',
            importedAt: 1,
            manifestChecksum: 'a'.repeat(64)
          }
        }
      })
    }))

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    const runningRow = sessionRow('session-running')
    const waitingRow = sessionRow('session-waiting')
    const importedRow = sessionRow('session-imported')
    expect(runningRow?.textContent).toContain('Session status: Running')
    expect(waitingRow?.textContent).toContain('Session status: Waiting for permission')
    expect(runningRow?.querySelector('[aria-hidden="true"] .bg-session-running')).not.toBeNull()
    expect(waitingRow?.querySelector('[aria-hidden="true"] .bg-session-waiting')).not.toBeNull()
    expect(importedRow?.querySelector('[role="img"][aria-label="Read-only"]')).not.toBeNull()
  })

  it('notifies a mobile shell after a destination is chosen', async () => {
    const onNavigate = vi.fn()
    await act(async () => root.render(<SomaPrimaryNavigation onNavigate={onNavigate} />))
    await act(async () => undefined)

    await act(async () => buttonByText('Obesity evidence')!.click())
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Research skills"]')!.click()
    )
    expect(onNavigate).toHaveBeenCalledTimes(2)
  })

  it('delegates new project creation to a stable owner when provided', async () => {
    const onNewProject = vi.fn()
    await act(async () => root.render(<SomaPrimaryNavigation onNewProject={onNewProject} />))
    await act(async () => undefined)

    const newProject = container.querySelector<HTMLButtonElement>(
      'button[aria-label="New project"]'
    )
    expect(newProject).toBeTruthy()
    await act(async () => newProject!.click())

    expect(onNewProject).toHaveBeenCalledTimes(1)
    expect(
      container.ownerDocument.querySelector('[role="dialog"][aria-label="New project"]')
    ).toBeNull()
  })

  it('marks only the open session as the current destination', async () => {
    useNavigationStore.setState({ view: 'workspace', activeProjectId: 'project-b' })
    useSessionStore.setState({ selectedSessionId: 'session-new' })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(buttonByText('My research')).toBeUndefined()
    expect(buttonByText('Obesity evidence')?.getAttribute('aria-current')).toBe('page')
  })

  it('expands a project without opening its most recent session', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.textContent).not.toContain('Heart study')
    const projectRow = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.title === 'Cardiology'
    )
    expect(projectRow).toBeTruthy()
    await act(async () => projectRow!.click())

    expect(container.textContent).toContain('Heart study')
    expect(useNavigationStore.getState().view).toBe('home')
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('reveals a project that becomes active after the sidebar has mounted', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.textContent).not.toContain('Heart study')
    await act(async () => {
      useNavigationStore.setState({ view: 'workspace', activeProjectId: 'project-a' })
    })

    expect(container.textContent).toContain('Heart study')
  })

  it('starts research directly in a project session draft', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    const newResearch = container.querySelector<HTMLButtonElement>(
      'button[aria-label="New research: Cardiology"]'
    )
    expect(newResearch).toBeTruthy()
    await act(async () => newResearch!.click())

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-a')
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('starts the active project session from the global New research action', async () => {
    useNavigationStore.setState({ view: 'workspace', activeProjectId: 'project-b' })
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    const focusComposer = vi.fn()
    window.addEventListener(FOCUS_COMPOSER_EVENT, focusComposer)
    const globalNewResearch = container.querySelector<HTMLButtonElement>(
      'button[aria-label="New research"]'
    )
    expect(globalNewResearch).toBeTruthy()
    await act(async () => {
      globalNewResearch!.click()
      await new Promise<void>((resolve) => queueMicrotask(resolve))
    })
    window.removeEventListener(FOCUS_COMPOSER_EVENT, focusComposer)

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-b')
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
    expect(focusComposer).toHaveBeenCalledOnce()
  })

  it('opens an editable research draft from a completely empty workspace', async () => {
    const created = project('default-project', 'My research', 3)
    const create = vi.fn().mockResolvedValue(created)
    window.api = { projects: { create } } as unknown as Window['api']
    useProjectStore.setState({ ...createInitialProjectState(), isLoaded: true })
    useNavigationStore.setState({ view: 'home', activeProjectId: undefined })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="New research"]')!.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(create).not.toHaveBeenCalled()
    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBeUndefined()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('keeps a global draft without inventing a Project or Session or an unsent annotation', async () => {
    useNavigationStore.setState({
      view: 'workspace',
      activeProjectId: undefined,
      isSomaGlobalResearchDraft: true
    })
    draftsOwner = undefined

    await act(async () =>
      root.render(
        <WorkspaceComposerDraftsProvider>
          <DraftsProbe />
          <SomaPrimaryNavigation />
        </WorkspaceComposerDraftsProvider>
      )
    )
    await act(async () => undefined)

    const draftKey = `new:${SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE}`
    await act(async () => {
      const draft = {
        doc: { nodes: [{ type: 'text' as const, text: 'A new research question' }] },
        annotations: [],
        attachments: [],
        attachmentTransfers: [],
        automaticReadingEnabled: true
      }
      draftsOwner!.draftsRef.current[draftKey] = draft
      writeComposerDraft(SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE, draftKey, draft)
    })

    expect(buttonByText('New research')?.getAttribute('aria-current')).toBe('page')
    expect(container.querySelector('[data-soma-global-draft="true"]')).toBeNull()
    expect(useProjectStore.getState().projects).toHaveLength(2)
    expect(useSessionStore.getState().sessions).toHaveLength(3)
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('keeps the live composer draft before the debounced route-boundary write', async () => {
    useNavigationStore.setState({
      view: 'workspace',
      activeProjectId: undefined,
      isSomaGlobalResearchDraft: true
    })
    draftsOwner = undefined

    await act(async () =>
      root.render(
        <WorkspaceComposerDraftsProvider>
          <DraftsProbe />
          <SomaPrimaryNavigation />
        </WorkspaceComposerDraftsProvider>
      )
    )
    await act(async () => undefined)

    const draftKey = `new:${SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE}`
    await act(async () => {
      draftsOwner!.activeDraftsRef.current[draftKey] = {
        doc: { nodes: [{ type: 'text' as const, text: 'A live research question' }] },
        annotations: [],
        attachments: [],
        attachmentTransfers: [],
        automaticReadingEnabled: true
      }
      notifyComposerDraftChanges()
    })

    expect(container.querySelector('[data-soma-global-draft="true"]')).toBeNull()
    expect(useProjectStore.getState().projects).toHaveLength(2)
    expect(useSessionStore.getState().sessions).toHaveLength(3)
  })

  it('does not annotate an empty global draft', async () => {
    useNavigationStore.setState({
      view: 'workspace',
      activeProjectId: undefined,
      isSomaGlobalResearchDraft: true
    })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.querySelector('[data-soma-global-draft="true"]')).toBeNull()
  })

  it('hides the global draft annotation when the sidebar is collapsed', async () => {
    useNavigationStore.setState({
      view: 'workspace',
      activeProjectId: undefined,
      isSomaGlobalResearchDraft: true
    })
    draftsOwner = undefined

    await act(async () =>
      root.render(
        <WorkspaceComposerDraftsProvider>
          <DraftsProbe />
          <SomaPrimaryNavigation collapsed />
        </WorkspaceComposerDraftsProvider>
      )
    )
    await act(async () => undefined)

    const draftKey = `new:${SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE}`
    await act(async () => {
      const draft = {
        doc: { nodes: [{ type: 'text' as const, text: 'A new research question' }] },
        annotations: [],
        attachments: [],
        attachmentTransfers: [],
        automaticReadingEnabled: true
      }
      draftsOwner!.draftsRef.current[draftKey] = draft
      writeComposerDraft(SOMA_GLOBAL_RESEARCH_DRAFT_SCOPE, draftKey, draft)
    })

    expect(container.querySelector('[data-soma-global-draft="true"]')).toBeNull()
  })

  it('does not silently choose the newest project before the first send', async () => {
    const created = project('default-project', 'My research', 3)
    const create = vi.fn().mockResolvedValue(created)
    window.api = { projects: { create } } as unknown as Window['api']
    useNavigationStore.setState({ view: 'home', activeProjectId: undefined })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="New research"]')!.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(create).not.toHaveBeenCalled()
    expect(useNavigationStore.getState().activeProjectId).toBeUndefined()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(useNavigationStore.getState().activeProjectId).not.toBe('project-b')
  })

  it('keeps the project overview in the project region without a duplicate primary item', async () => {
    useSomaNavigationStore.getState().setPage('projects')
    useNavigationStore.setState({ view: 'home', activeProjectId: undefined })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(buttonByText('My research')).toBeUndefined()
    expect(
      container.querySelector<HTMLButtonElement>(
        '[role="region"][aria-label="Projects"] button[aria-current="page"]'
      )?.textContent
    ).toContain('Projects')
  })

  it('carries the active Project into a resource page before leaving the Workspace', async () => {
    window.localStorage.removeItem('open-science:last-opened-project')
    useNavigationStore.setState({ view: 'workspace', activeProjectId: 'project-a' })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Research skills"]')!.click()
    )

    expect(useSomaNavigationStore.getState().page).toBe('skills')
    expect(useNavigationStore.getState()).toMatchObject({
      view: 'home',
      activeProjectId: undefined
    })
    expect(window.localStorage.getItem('open-science:last-opened-project')).toBe('project-a')
  })

  it('shows an unsent draft as a leaf of its owning project', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation unsentDraftProjectId="project-b" />))
    await act(async () => undefined)

    expect(container.querySelector('[data-soma-unsent-draft="true"]')?.textContent).toContain(
      'Unsent drafts'
    )
    expect(container.querySelector('[data-project-children="project-a"]')).toBeNull()
  })

  it('reveals a draft that is parked after the sidebar has mounted', async () => {
    draftsOwner = undefined
    await act(async () =>
      root.render(
        <WorkspaceComposerDraftsProvider>
          <DraftsProbe />
          <SomaPrimaryNavigation />
        </WorkspaceComposerDraftsProvider>
      )
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-soma-unsent-draft="true"]')).toBeNull()

    const draft = {
      doc: { nodes: [{ type: 'text' as const, text: 'A newly parked analysis' }] },
      annotations: [],
      attachments: [],
      attachmentTransfers: [],
      automaticReadingEnabled: true
    }
    await act(async () => {
      draftsOwner!.draftsRef.current['new:project-b'] = draft
      writeComposerDraft('project-b', 'new:project-b', draft)
    })

    expect(container.querySelector('[data-soma-unsent-draft="true"]')?.textContent).toContain(
      'Unsent drafts'
    )
  })

  it('reopens an unsent draft without selecting a persisted session', async () => {
    const onNavigate = vi.fn()
    useSessionStore.setState({ selectedSessionId: 'session-new' })
    await act(async () =>
      root.render(
        <SomaPrimaryNavigation unsentDraftProjectId="project-b" onNavigate={onNavigate} />
      )
    )
    await act(async () => undefined)

    const draft = container.querySelector<HTMLButtonElement>(
      'button[data-soma-unsent-draft="true"]'
    )
    expect(draft).toBeTruthy()
    await act(async () => draft!.click())

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-b')
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('does not invent a conversation row for an empty project action', async () => {
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [project('project-empty', 'Empty project', 1)],
      isLoaded: true
    })
    useSessionStore.setState(createInitialSessionState())
    useNavigationStore.setState({ view: 'home', activeProjectId: 'project-empty' })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.querySelector('button[title="Empty project"]')).toBeTruthy()

    expect(container.querySelector('[data-project-children="project-empty"]')).toBeNull()
    expect(container.querySelector('button[aria-label="New research: Empty project"]')).toBeTruthy()
  })

  it('opens the project page when an empty project title is chosen', async () => {
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [project('project-empty', 'Empty project', 1)],
      isLoaded: true
    })
    useSessionStore.setState(createInitialSessionState())
    useNavigationStore.setState({ view: 'home', activeProjectId: undefined })

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    const title = container.querySelector<HTMLButtonElement>('button[title="Empty project"]')
    expect(title).toBeTruthy()
    await act(async () => title!.click())

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-empty')
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('renders workspace-only project tools inside the active project group', async () => {
    await act(async () =>
      root.render(
        <SomaPrimaryNavigation workspaceTools={<button type="button">Project files</button>} />
      )
    )
    await act(async () => undefined)

    const activeProjectTools = container.querySelector('[data-project-tools="project-b"]')
    expect(activeProjectTools?.textContent).toContain('Project files')
    expect(container.querySelector('[data-project-tools="project-a"]')).toBeNull()
  })

  it('does not hide projects behind an arbitrary project-count cap', async () => {
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: Array.from({ length: 10 }, (_, index) =>
        project(`project-${index}`, `Project ${index}`, index + 10)
      ),
      isLoaded: true
    })
    useSessionStore.setState(createInitialSessionState())

    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.textContent).toContain('Project 0')
    expect(container.textContent).toContain('Project 9')
  })

  it('hides the project hierarchy while the sidebar is collapsed', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation collapsed />))
    await act(async () => undefined)

    expect(container.textContent).not.toContain('Metabolism')
    expect(container.textContent).not.toContain('Obesity evidence')
  })

  it('keeps the notification bell out of the sidebar in both layout states', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)

    expect(container.querySelectorAll('[data-notification-bell-trigger="true"]')).toHaveLength(0)

    await act(async () => root.render(<SomaPrimaryNavigation collapsed />))
    await act(async () => undefined)

    expect(container.querySelectorAll('[data-notification-bell-trigger="true"]')).toHaveLength(0)
    expect(container.querySelector('[data-testid="soma-brand-row"]')?.className).toContain(
      'flex-col'
    )
  })

  it('keeps the app mark visible in expanded and collapsed brand rows', async () => {
    await act(async () => root.render(<SomaPrimaryNavigation />))
    await act(async () => undefined)
    expect(container.querySelectorAll('[data-testid="soma-brand-mark"]')).toHaveLength(1)

    await act(async () => root.render(<SomaPrimaryNavigation collapsed />))
    await act(async () => undefined)
    expect(container.querySelectorAll('[data-testid="soma-brand-mark"]')).toHaveLength(1)
  })
})
