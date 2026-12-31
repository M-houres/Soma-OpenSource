// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReplayDocument } from '../../../../shared/replay'
import { i18next } from '@/i18n'
import {
  createInitialPreviewWorkbenchState,
  usePreviewWorkbenchStore
} from '@/stores/preview-workbench-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import {
  createInitialSessionState,
  toPersistedSession,
  useSessionStore,
  type ChatSession
} from '@/stores/session-store'
import { useNavigationStore } from '@/stores/navigation-store'

import { SomaProjectSessionRow } from './SomaProjectSessionRow'

const loadReplayDocument = vi.hoisted(() => vi.fn())

vi.mock('@/lib/replay', () => ({ loadReplayDocument }))

const project = {
  id: 'project-a',
  name: 'Metabolism',
  description: '',
  agentContext: '',
  isExample: false,
  createdAt: 1,
  updatedAt: 1
}

const session: ChatSession = {
  id: 'session-a',
  projectId: project.id,
  title: 'Recorded metabolism study',
  cwd: '/workspace/project-a',
  status: 'idle',
  messages: [],
  createdAt: 1,
  updatedAt: 2
}

const replayDocument: ReplayDocument = {
  generatorVersion: 3,
  presentationVersion: 2,
  source: {
    projectId: project.id,
    sessionId: session.id,
    title: session.title,
    fingerprint: 'a'.repeat(64)
  },
  defaultBranchId: 'main',
  branches: [
    {
      id: 'main',
      kind: 'conversation',
      durationMs: 10,
      steps: [
        {
          id: 'answer',
          kind: 'message',
          branchId: 'main',
          startMs: 0,
          durationMs: 10,
          endMs: 10,
          activities: [],
          runs: [],
          resourceIds: [],
          issues: [],
          evidence: [
            { kind: 'message', id: 'answer', projectId: project.id, sessionId: session.id }
          ],
          message: {
            id: 'answer',
            role: 'agent',
            content: 'Recorded conclusion',
            createdAt: 0,
            updatedAt: 0,
            eventIds: [],
            status: 'complete'
          }
        }
      ]
    }
  ],
  resources: [],
  issues: []
}

let container: HTMLDivElement
let root: Root

const openMenu = async (): Promise<HTMLElement> => {
  const trigger = container.querySelector<HTMLButtonElement>(
    '[data-testid="session-action-trigger"]'
  )
  if (!trigger) throw new Error('Session action trigger was not rendered')
  trigger.focus()
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull())
  return document.querySelector<HTMLElement>('[role="menu"]')!
}

const clickAction = async (actionId: string): Promise<void> => {
  const item = document.querySelector<HTMLElement>(`[data-action-id="${actionId}"]`)
  if (!item) throw new Error(`Missing action ${actionId}`)
  await act(async () => item.click())
}

describe('SomaProjectSessionRow', () => {
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await i18next.changeLanguage('en')
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [project],
      isLoaded: true
    })
    useSessionStore.setState({
      ...createInitialSessionState(),
      sessions: [session]
    })
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: project.id,
      explicitNavigationRevision: 0,
      userNavigationRevision: 0
    })
    usePreviewWorkbenchStore.setState(createInitialPreviewWorkbenchState())
    loadReplayDocument.mockReset().mockResolvedValue(replayDocument)
    window.api = {
      sessions: {
        editDetails: vi.fn(),
        updateArchive: vi.fn(async () => toPersistedSession({ ...session, archivedAt: 3 })),
        deleteSession: vi.fn(async () => ({ status: 'deleted', runtimeDetached: true }))
      }
    } as never
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.restoreAllMocks()
  })

  const renderRow = async (canDelete = true, canMutate = true): Promise<void> => {
    await act(async () =>
      root.render(
        <SomaProjectSessionRow
          session={session}
          projectName={project.name}
          timeLabel="now"
          canMutate={canMutate}
          canDelete={canDelete}
          onOpen={vi.fn()}
        />
      )
    )
    await act(async () => undefined)
  }

  it('offers every project-session action without duplicating the project replay entry', async () => {
    await renderRow()
    const menu = await openMenu()

    expect(
      [...menu.querySelectorAll<HTMLElement>('[data-action-id]')].map(
        (item) => item.dataset.actionId
      )
    ).toEqual(['view-replay', 'discuss', 'edit', 'toggle-pin', 'archive', 'delete'])
    expect(menu.textContent).toContain('Rename')
    expect(container.textContent).toContain('Recorded metabolism study')
  })

  it('opens replay and discussion through the existing Soma helpers', async () => {
    await renderRow()
    await openMenu()
    await clickAction('view-replay')

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useSessionStore.getState().selectedSessionId).toBe(session.id)
    expect(usePreviewWorkbenchStore.getState().items).toContainEqual(
      expect.objectContaining({
        toolKind: 'replay',
        replaySourceProjectId: project.id,
        replaySourceSessionId: session.id
      })
    )

    await openMenu()
    await clickAction('discuss')
    await waitFor(() => expect(document.body.textContent).toContain('Ask in a conversation'))
    expect(loadReplayDocument).toHaveBeenCalledWith(
      window.api,
      { projectId: project.id, sessionId: session.id },
      { signal: undefined }
    )
  })

  it('pins, archives, renames, and confirms deletion from the row menu', async () => {
    await renderRow()

    await openMenu()
    await clickAction('toggle-pin')
    expect(useSessionStore.getState().sessions[0]?.pinned).toBe(true)

    await openMenu()
    await clickAction('archive')
    await waitFor(() =>
      expect(useSessionStore.getState().sessions[0]?.archivedAt).toBeDefined()
    )

    await openMenu()
    await clickAction('edit')
    await waitFor(() => expect(document.body.textContent).toContain('Edit session'))

    await openMenu()
    await clickAction('delete')
    await waitFor(() => expect(document.body.textContent).toContain('Delete Session?'))
  })

  it('disables deletion when the project mutation capability is unavailable', async () => {
    await renderRow(false)
    const menu = await openMenu()
    expect(
      menu.querySelector<HTMLElement>('[data-action-id="delete"]')?.getAttribute('aria-disabled')
    ).toBe('true')
  })

  it('disables archive while the session catalog is incomplete', async () => {
    await renderRow(true, false)
    const menu = await openMenu()
    expect(
      menu.querySelector<HTMLElement>('[data-action-id="archive"]')?.getAttribute('aria-disabled')
    ).toBe('true')
  })
})
