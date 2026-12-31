// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  configureComposerDraftStorage,
  revokeComposerDraftStorage,
  writeComposerDraft
} from '@/pages/workspace/composer-draft-storage'
import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import { createInitialSessionState, useSessionStore } from '@/stores/session-store'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'

import { SomaResearchDraftRecovery } from './SomaResearchDraftRecovery'
import {
  readSomaResearchRecovery,
  retargetSomaResearchRecovery,
  SOMA_RESEARCH_RECOVERY_STORAGE_KEY
} from './soma-research-recovery'

let container: HTMLDivElement
let root: Root

describe('SomaResearchDraftRecovery', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.localStorage.clear()
    sessionStorage.clear()
    configureComposerDraftStorage('soma-recovery-test')
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [
        {
          id: 'project-metabolism',
          name: 'Metabolism',
          description: '',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 2
        }
      ],
      isLoaded: true
    })
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        {
          id: 'literature-review',
          name: 'literature-review',
          displayName: 'Literature review',
          description: 'Search and synthesize literature',
          source: 'featured',
          updatedAt: '2026-01-01T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true
    })
    useSessionStore.setState(createInitialSessionState())
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: undefined,
      userNavigationRevision: 0,
      explicitNavigationRevision: 0,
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
    window.localStorage.clear()
    sessionStorage.clear()
  })

  it('restores the old draft into the original Project as an unsent composer draft', async () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 7,
        question: '分析肥胖与糖尿病的共享机制',
        projectId: 'project-metabolism',
        skillIds: ['literature-review']
      })
    )

    await act(async () => root.render(<SomaResearchDraftRecovery />))

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-metabolism')
    expect(useNavigationStore.getState().pendingSomaResearchPrefill).toEqual({
      projectId: 'project-metabolism',
      doc: {
        nodes: [
          { type: 'skill', id: 'literature-review', name: '文献综述' },
          { type: 'text', text: ' ' },
          { type: 'text', text: '分析肥胖与糖尿病的共享机制' }
        ]
      },
      requestId: expect.any(Number)
    })
    expect(useSessionStore.getState().sessions).toHaveLength(0)
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
    // Navigation only queues the prefill. The recovery record must survive until the actual
    // composer draft reaches storage (including a delayed preview-leave confirmation).
    expect(readSomaResearchRecovery()).toMatchObject({ createdAt: 7 })

    writeComposerDraft('project-metabolism', 'new:project-metabolism', {
      doc: {
        nodes: [
          { type: 'skill', id: 'literature-review', name: '文献综述' },
          { type: 'text', text: ' ' },
          { type: 'text', text: '分析肥胖与糖尿病的共享机制' }
        ]
      },
      annotations: [],
      attachments: [],
      attachmentTransfers: [],
      automaticReadingEnabled: true
    })
    expect(readSomaResearchRecovery()).toBeUndefined()
  })

  it('keeps the recovery record when composer storage rejects the write', async () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 9,
        question: 'keep this until durable',
        projectId: 'project-metabolism',
        skillIds: []
      })
    )
    vi.spyOn(Object.getPrototypeOf(sessionStorage), 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })

    await act(async () => root.render(<SomaResearchDraftRecovery />))
    writeComposerDraft('project-metabolism', 'new:project-metabolism', {
      doc: { nodes: [{ type: 'text', text: 'keep this until durable' }] },
      annotations: [],
      attachments: [],
      attachmentTransfers: [],
      automaticReadingEnabled: true
    })

    expect(readSomaResearchRecovery()).toMatchObject({ createdAt: 9 })
  })

  it('stops restoring the old draft after the user edits the recovered handoff', async () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 10,
        question: 'original recovered question',
        projectId: 'project-metabolism',
        skillIds: []
      })
    )

    await act(async () => root.render(<SomaResearchDraftRecovery />))
    const pending = useNavigationStore.getState().pendingSomaResearchPrefill
    expect(pending?.projectId).toBe('project-metabolism')
    await act(async () => {
      useNavigationStore.getState().consumeSomaResearchPrefill(pending?.requestId)
    })

    writeComposerDraft('project-metabolism', 'new:project-metabolism', {
      doc: { nodes: [{ type: 'text', text: 'edited after recovery' }] },
      annotations: [],
      attachments: [],
      attachmentTransfers: [],
      automaticReadingEnabled: true
    })

    expect(readSomaResearchRecovery()).toBeUndefined()
  })

  it('keeps the draft recoverable when its original Project is unavailable', async () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 8,
        question: 'do not move this to another project',
        projectId: 'deleted-project',
        skillIds: []
      })
    )

    await act(async () => root.render(<SomaResearchDraftRecovery />))

    expect(useNavigationStore.getState().view).toBe('home')
    expect(useNavigationStore.getState().pendingSomaResearchPrefill).toBeUndefined()
    expect(readSomaResearchRecovery()).toMatchObject({
      createdAt: 8,
      projectId: 'deleted-project'
    })
  })

  it('restores a parked draft after the user explicitly selects another Project', async () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 12,
        question: 'explicitly restore this',
        projectId: 'deleted-project',
        skillIds: []
      })
    )

    await act(async () => root.render(<SomaResearchDraftRecovery />))
    expect(useNavigationStore.getState().pendingSomaResearchPrefill).toBeUndefined()

    await act(async () => {
      expect(retargetSomaResearchRecovery(12, 'project-metabolism')).toBe(true)
    })

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().activeProjectId).toBe('project-metabolism')
    expect(useNavigationStore.getState().pendingSomaResearchPrefill).toMatchObject({
      projectId: 'project-metabolism',
      doc: { nodes: [{ type: 'text', text: 'explicitly restore this' }] }
    })
    expect(readSomaResearchRecovery()).toMatchObject({
      createdAt: 12,
      projectId: 'project-metabolism'
    })
  })
})
