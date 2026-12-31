// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import {
  createInitialSessionState,
  type ChatSession,
  useSessionStore
} from '@/stores/session-store'
import type { ScheduledTask, ScheduledTaskSnapshot } from '../../../../shared/scheduled-tasks'

import { SomaScheduledTasksPage } from './SomaScheduledTasksPage'
import { useSomaNavigationStore } from './soma-navigation-store'

vi.mock('./SomaPageShell', () => ({
  SomaPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
vi.mock('../workspace/NotebookPreview', () => ({
  NotebookPreview: ({
    item
  }: {
    item: { notebook: { sessionId: string }; notebookRunId?: string }
  }) => (
    <div data-testid="scheduled-notebook-preview">
      {item.notebook.sessionId}:{item.notebookRunId}
    </div>
  )
}))

if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = (): boolean => false
  Element.prototype.setPointerCapture = (): void => undefined
  Element.prototype.releasePointerCapture = (): void => undefined
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = (): void => undefined
}

let container: HTMLDivElement
let root: Root

const task = (overrides: Partial<ScheduledTask> = {}): ScheduledTask => ({
  id: 'task-1',
  name: 'Weekly evidence scan',
  prompt: 'Review new evidence for the active research question.',
  projectId: 'project-1',
  cadence: 'weekly',
  timeOfDay: '09:00',
  weekday: 1,
  enabled: true,
  autoRetry: false,
  consecutiveFailures: 0,
  createdAt: 1,
  updatedAt: 2,
  nextRunAt: 1_800_000_000_000,
  lastRunAt: 1_700_000_000_000,
  lastSessionId: 'session-1',
  lastStatus: 'failed',
  lastError: 'The provider rejected the request.',
  recentRuns: [],
  ...overrides
})

const snapshot = (...tasks: ScheduledTask[]): ScheduledTaskSnapshot => ({
  serverNow: Date.now(),
  tasks
})

const session = (): ChatSession => ({
  id: 'session-1',
  projectId: 'project-1',
  title: 'Scheduled run',
  cwd: 'D:/research',
  status: 'idle',
  messages: [],
  createdAt: 1,
  updatedAt: 2
})

const setInputValue = (input: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const prototype =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

const buttonByText = (text: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent?.trim() === text
  )

describe('Soma scheduled tasks page', () => {
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await i18next.changeLanguage('en')
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [
        {
          id: 'project-1',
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
    useSessionStore.setState({ ...createInitialSessionState(), sessions: [session()] })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    delete (window as { api?: Window['api'] }).api
    vi.restoreAllMocks()
  })

  it('shows schedule, next run, and the last failure for each task', async () => {
    const list = vi.fn(async () => snapshot(task()))
    ;(window as { api?: unknown }).api = { scheduledTasks: { list } }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))

    expect(container.textContent).toContain('Every Monday at 09:00')
    expect(container.textContent).toContain('Last error: The provider rejected the request.')
    expect(container.textContent).toContain('Open conversation')
    expect(list).toHaveBeenCalledOnce()
  })

  it('opens a scheduled Notebook run from its persisted task history', async () => {
    const notebookTask = task({
      action: 'notebook_script',
      notebookScript: { language: 'python', code: 'print(1)' },
      permissionMode: 'full',
      lastSessionId: 'scheduled-task-task-1',
      recentRuns: [
        {
          runId: 'notebook-run-1',
          action: 'notebook_script',
          status: 'completed',
          startedAt: 10,
          completedAt: 20,
          sessionId: 'scheduled-task-task-1'
        }
      ]
    })
    const getNotebookReference = vi.fn(async () => ({
      projectId: 'project-1',
      sessionId: 'scheduled-task-task-1',
      workspaceCwd: 'D:/scheduled-tasks/task-1',
      notebookSessionRoot: 'D:/scheduled-tasks/task-1/notebook',
      dataRoot: 'D:/scheduled-tasks/task-1/data',
      runtimeRoot: 'D:/scheduled-tasks/task-1/runtime',
      runJsonPath: 'D:/scheduled-tasks/task-1/notebook/run.json'
    }))
    ;(window as { api?: unknown }).api = {
      scheduledTasks: {
        list: vi.fn(async () => snapshot(notebookTask)),
        getNotebookReference
      }
    }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))
    await act(async () => {
      buttonByText('Open run')?.click()
    })

    await waitFor(() =>
      expect(getNotebookReference).toHaveBeenCalledWith({
        id: 'task-1',
        runId: 'notebook-run-1'
      })
    )
    await screen.findByText('Scheduled Notebook run')
    expect(screen.getByTestId('scheduled-notebook-preview').textContent).toBe(
      'scheduled-task-task-1:notebook-run-1'
    )
    await act(async () => {
      screen.getByRole('button', { name: 'Back to task' }).click()
    })
    expect(await screen.findByText('Details')).toBeTruthy()
    expect(container.textContent).toContain('Weekly evidence scan')
  })

  it('shows the frozen goal context in task details', async () => {
    const list = vi.fn(async () =>
      snapshot(
        task({
          goal: {
            objective: 'Resolve the contested mechanism.',
            successCriteria: 'Evidence table is complete.',
            constraints: 'Open-access sources only.'
          }
        })
      )
    )
    ;(window as { api?: unknown }).api = { scheduledTasks: { list } }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))
    const details = container.querySelector<HTMLButtonElement>('button[aria-label="Details"]')
    expect(details).toBeTruthy()
    await act(async () => details?.click())

    await waitFor(() =>
      expect(document.body.textContent).toContain('Resolve the contested mechanism.')
    )
    expect(document.body.textContent).toContain('Evidence table is complete.')
    expect(document.body.textContent).toContain('Open-access sources only.')
  })

  it('marks a run caught up after launch and names its original slot', async () => {
    const scheduledAt = 1_700_000_000_000
    const list = vi.fn(async () =>
      snapshot(
        task({
          lastStatus: 'completed',
          lastError: undefined,
          recentRuns: [
            {
              status: 'completed',
              startedAt: scheduledAt + 3_600_000,
              completedAt: scheduledAt + 3_660_000,
              scheduledAt,
              missed: true
            }
          ]
        })
      )
    )
    ;(window as { api?: unknown }).api = { scheduledTasks: { list } }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))

    expect(container.textContent).toContain('Last run passed')
    expect(container.textContent).toContain('Caught up after launch')
    expect(container.textContent).toContain('Scheduled for')
  })

  it('shows a run waiting for user action as needing attention', async () => {
    const list = vi.fn(async () =>
      snapshot(
        task({
          lastStatus: 'blocked',
          lastError: undefined,
          recentRuns: [
            {
              status: 'blocked',
              blockedReason: 'waiting-for-user',
              startedAt: 1_700_000_000_000,
              completedAt: 1_700_000_020_000
            }
          ]
        })
      )
    )
    ;(window as { api?: unknown }).api = { scheduledTasks: { list } }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))

    expect(container.textContent).toContain('Needs attention')
    expect(container.textContent).toContain('Waiting for your response')
    expect(container.textContent).not.toContain('Last run passed')
  })

  it('shows the persisted Notebook result summary, output files, and Artifact references', async () => {
    const list = vi.fn(async () =>
      snapshot(
        task({
          action: 'notebook_script',
          notebookScript: { language: 'python', code: 'print(1)' },
          permissionMode: 'full',
          lastStatus: 'completed',
          lastError: undefined,
          recentRuns: [
            {
              action: 'notebook_script',
              runId: 'notebook-run-1',
              status: 'completed',
              startedAt: 1_700_000_000_000,
              completedAt: 1_700_000_000_500,
              summary: 'Analysis finished with 12 rows.',
              outputFiles: [
                {
                  name: 'result.csv',
                  relativePath: 'data/result.csv',
                  size: 120
                }
              ],
              artifacts: [
                {
                  artifactId: 'artifact-1',
                  versionId: 'version-1',
                  name: 'result.csv'
                }
              ]
            }
          ]
        })
      )
    )
    ;(window as { api?: unknown }).api = { scheduledTasks: { list } }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))
    expect(container.textContent).toContain('Analysis finished with 12 rows.')
    expect(container.textContent).toContain('Output files: result.csv')
    expect(container.textContent).toContain('Artifacts: result.csv')
  })

  it('replaces the missing-provider error with sign-in guidance', async () => {
    const list = vi.fn(async () =>
      snapshot(
        task({
          lastError: 'No active model provider is configured. Configure one in settings.'
        })
      )
    )
    ;(window as { api?: unknown }).api = { scheduledTasks: { list } }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Sign in to use models'))
    expect(container.textContent).not.toContain('No active model provider')
  })

  it('turns a running task into an immediate cancel action', async () => {
    const running = snapshot(task({ lastStatus: undefined }))
    const started = snapshot(
      task({ lastStatus: 'running', lastRunId: 'run-1', lastSessionId: 'session-1' })
    )
    const cancelled = snapshot(
      task({ lastStatus: 'cancelled', lastRunId: 'run-1', lastSessionId: 'session-1' })
    )
    const api = {
      list: vi.fn(async () => running),
      runNow: vi.fn(async () => started),
      cancelRun: vi.fn(async () => cancelled)
    }
    ;(window as { api?: unknown }).api = { scheduledTasks: api }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(buttonByText('Run now')).toBeTruthy())
    await act(async () => buttonByText('Run now')?.click())
    await waitFor(() => expect(buttonByText('Cancel run')).toBeTruthy())

    await act(async () => buttonByText('Cancel run')?.click())
    await waitFor(() => expect(api.cancelRun).toHaveBeenCalledWith({ id: 'task-1' }))
    expect(container.textContent).toContain('Last run cancelled')
  })

  it('routes an empty workspace to project creation instead of a dead button', async () => {
    useProjectStore.setState({ ...createInitialProjectState(), projects: [], isLoaded: true })
    ;(window as { api?: unknown }).api = { scheduledTasks: { list: vi.fn(async () => snapshot()) } }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await act(async () => undefined)

    await waitFor(
      () =>
        expect(container.textContent).toContain(
          'Scheduled tasks run inside a project. Create a project first, then schedule the task there.'
        ),
      { timeout: 5_000 }
    )
    const goToProjects = buttonByText('Go to projects')
    expect(goToProjects).toBeTruthy()
    await act(async () => goToProjects?.click())
    expect(useSomaNavigationStore.getState().page).toBe('projects')
  })

  it('offers search, status filters, and recommended templates in the empty state', async () => {
    const api = {
      list: vi.fn(async () => snapshot()),
      create: vi.fn(async () => snapshot(task({ id: 'task-template' })))
    }
    ;(window as { api?: unknown }).api = { scheduledTasks: api }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Recommended templates'))

    expect(
      container.querySelector<HTMLInputElement>('input[aria-label="Search scheduled tasks"]')
    ).toBeTruthy()
    expect(buttonByText('All')).toBeTruthy()
    expect(buttonByText('Enabled')).toBeTruthy()
    expect(buttonByText('Paused')).toBeTruthy()
    expect(buttonByText('Archived')).toBeUndefined()

    const templates = [
      ...container.querySelectorAll<HTMLButtonElement>('[data-testid^="scheduled-task-template-"]')
    ]
    expect(templates).toHaveLength(8)
    const literature = templates.find(
      (template) => template.dataset.testid === 'scheduled-task-template-new-literature'
    )
    expect(literature?.textContent).toContain('Watch new literature')
    expect(literature?.textContent).toContain('Daily · 09:00')
    await act(async () => literature?.click())

    await waitFor(() =>
      expect(document.querySelector<HTMLInputElement>('#scheduled-task-name')).toBeTruthy()
    )
    expect(document.querySelector<HTMLInputElement>('#scheduled-task-name')?.value).toBe(
      'Watch new literature'
    )
    expect(document.querySelector<HTMLTextAreaElement>('#scheduled-task-prompt')?.value).toContain(
      'Search for new papers and preprints on this topic'
    )
  })

  it('shows a newly created task after starting from a filtered empty state', async () => {
    const created = task({ id: 'task-created', name: 'Morning evidence check' })
    const api = {
      list: vi.fn(async () => snapshot()),
      create: vi.fn(async () => snapshot(created))
    }
    ;(window as { api?: unknown }).api = { scheduledTasks: api }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(buttonByText('Paused')).toBeTruthy())
    await act(async () => buttonByText('Paused')?.click())
    expect(buttonByText('Paused')?.getAttribute('aria-pressed')).toBe('true')

    await act(async () => buttonByText('New scheduled task')?.click())
    const name = document.querySelector<HTMLInputElement>('#scheduled-task-name')
    const prompt = document.querySelector<HTMLTextAreaElement>('#scheduled-task-prompt')
    await act(async () => {
      setInputValue(name!, 'Morning evidence check')
      setInputValue(prompt!, 'Check the latest evidence every morning.')
    })
    const create = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Create task'
    )
    await act(async () => create?.click())

    await waitFor(() => expect(container.textContent).toContain('Morning evidence check'))
    expect(buttonByText('All')?.getAttribute('aria-pressed')).toBe('true')
  })

  it('renders the recommended templates in Chinese', async () => {
    await i18next.changeLanguage('zh-Hans')
    ;(window as { api?: unknown }).api = {
      scheduledTasks: { list: vi.fn(async () => snapshot()) }
    }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('推荐模板'))

    expect(container.textContent).toContain('追踪新文献')
    expect(container.textContent).toContain('复现进度检查')
    expect(container.textContent).toContain('每天 · 09:00')
  })

  it('creates a task from the editor without losing the selected project', async () => {
    const created = task({ id: 'task-2', name: 'Daily literature check', cadence: 'daily' })
    const api = {
      list: vi.fn(async () => snapshot()),
      create: vi.fn(async () => snapshot(created))
    }
    ;(window as { api?: unknown }).api = { scheduledTasks: api }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(buttonByText('New scheduled task')).toBeTruthy())
    await act(async () => buttonByText('New scheduled task')?.click())

    const name = document.querySelector<HTMLInputElement>('#scheduled-task-name')
    const prompt = document.querySelector<HTMLTextAreaElement>('#scheduled-task-prompt')
    expect(name).toBeTruthy()
    expect(prompt).toBeTruthy()
    await act(async () => {
      setInputValue(name!, 'Daily literature check')
      setInputValue(prompt!, 'Find new papers and summarize the strongest evidence.')
    })
    const create = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Create task'
    )
    expect(create).toBeTruthy()
    await act(async () => create?.click())

    await waitFor(() => expect(api.create).toHaveBeenCalledOnce())
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Daily literature check',
        projectId: 'project-1',
        cadence: 'daily',
        permissionMode: 'confirm'
      })
    )
    expect(container.textContent).toContain('Daily literature check')
  })
  it('archives a task and restores it from the archived view', async () => {
    const active = task()
    const archived = task({ archivedAt: 123, enabled: false, nextRunAt: undefined })
    const api = {
      list: vi.fn(async () => snapshot(active)),
      update: vi
        .fn()
        .mockResolvedValueOnce(snapshot(archived))
        .mockResolvedValueOnce(snapshot(active))
    }
    ;(window as { api?: unknown }).api = { scheduledTasks: api }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))

    const archive = container.querySelector<HTMLButtonElement>('button[aria-label="Archive task"]')
    expect(archive).toBeTruthy()
    await act(async () => archive?.click())
    await waitFor(() => expect(api.update).toHaveBeenCalledOnce())
    expect(api.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'task-1', enabled: false, archivedAt: expect.any(Number) })
    )

    await act(async () => buttonByText('Archived')?.click())
    await waitFor(() => expect(container.textContent).toContain('Unarchive task'))
    await act(async () => buttonByText('Unarchive task')?.click())
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(2))
    expect(api.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'task-1', archivedAt: undefined })
    )
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))
    expect(buttonByText('All')?.getAttribute('aria-pressed')).toBe('true')
  })
  it('opens a read-only details panel before entering editing', async () => {
    const details = task({
      permissionMode: 'readonly',
      autoRetry: true,
      nextRunAt: undefined,
      lastRunAt: undefined
    })
    ;(window as { api?: unknown }).api = {
      scheduledTasks: { list: vi.fn(async () => snapshot(details)) }
    }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(container.textContent).toContain('Weekly evidence scan'))

    const openDetails = container.querySelector<HTMLButtonElement>('button[aria-label="Details"]')
    expect(openDetails).toBeTruthy()
    await act(async () => openDetails?.click())

    await waitFor(() => expect(document.body.textContent).toContain('Permission mode'))
    expect(document.body.textContent).toContain('Read-only')
    expect(document.body.textContent).toContain('This computer')
    expect(document.body.textContent).toContain('Every Monday at 09:00')
    expect(document.body.textContent).toContain('Not scheduled')
    expect(document.body.textContent).toContain('Never')
    expect(document.body.textContent).toContain('On')
    expect(document.querySelector('#scheduled-task-name')).toBeNull()

    const edit = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Edit task'
    )
    expect(edit).toBeTruthy()
    await act(async () => edit?.click())

    await waitFor(() => expect(document.querySelector('#scheduled-task-name')).toBeTruthy())
    expect(document.querySelector<HTMLInputElement>('#scheduled-task-name')?.value).toBe(
      'Weekly evidence scan'
    )
  })

  it('offers permission modes and a local-only location in the editor', async () => {
    const api = {
      list: vi.fn(async () => snapshot()),
      create: vi.fn(async () => snapshot(task({ id: 'task-2' })))
    }
    ;(window as { api?: unknown }).api = { scheduledTasks: api }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(buttonByText('New scheduled task')).toBeTruthy())
    await act(async () => buttonByText('New scheduled task')?.click())
    await waitFor(() => expect(document.querySelector('#scheduled-task-name')).toBeTruthy())

    const controlFor = (label: string): HTMLElement | undefined => {
      const labelElement = [...document.querySelectorAll('label')].find(
        (candidate) => candidate.textContent?.trim() === label
      )
      return (
        labelElement?.parentElement?.querySelector<HTMLElement>('[role="combobox"]') ?? undefined
      )
    }

    const permission = controlFor('Permission mode')
    expect(permission?.textContent).toContain('Ask for approval')
    await act(async () => fireEvent.click(permission!))
    const approval = await screen.findByRole('option', { name: 'Full access' })
    await act(async () => fireEvent.click(approval))
    expect(permission?.textContent).toContain('Full access')

    const location = controlFor('Location')
    expect(location?.textContent).toContain('This computer')
    await act(async () => fireEvent.click(location!))
    const cloud = await screen.findByRole('option', { name: /Cloud/ })
    expect(cloud.getAttribute('aria-disabled')).toBe('true')
    await act(async () => fireEvent.keyDown(location!, { key: 'Escape' }))

    const name = document.querySelector<HTMLInputElement>('#scheduled-task-name')
    const prompt = document.querySelector<HTMLTextAreaElement>('#scheduled-task-prompt')
    await act(async () => {
      setInputValue(name!, 'Approval-gated scan')
      setInputValue(prompt!, 'Check for new evidence.')
    })
    const create = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Create task'
    )
    await act(async () => create?.click())

    await waitFor(() => expect(api.create).toHaveBeenCalledOnce())
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ permissionMode: 'full' }))
  })

  it('creates a Full-access Notebook script task from the editor', async () => {
    const api = {
      list: vi.fn(async () => snapshot()),
      create: vi.fn(async () =>
        snapshot(
          task({
            id: 'task-notebook',
            action: 'notebook_script',
            notebookScript: { language: 'python', code: 'print("nightly")' }
          })
        )
      )
    }
    ;(window as { api?: unknown }).api = { scheduledTasks: api }

    await act(async () => root.render(<SomaScheduledTasksPage />))
    await waitFor(() => expect(buttonByText('New scheduled task')).toBeTruthy())
    await act(async () => buttonByText('New scheduled task')?.click())
    await waitFor(() => expect(document.querySelector('#scheduled-task-name')).toBeTruthy())

    const controlFor = (label: string): HTMLElement | undefined => {
      const labelElement = [...document.querySelectorAll('label')].find(
        (candidate) => candidate.textContent?.trim() === label
      )
      return (
        labelElement?.parentElement?.querySelector<HTMLElement>('[role="combobox"]') ?? undefined
      )
    }

    const taskType = controlFor('Task type')
    expect(taskType?.textContent).toContain('Chat task')
    await act(async () => fireEvent.click(taskType!))
    await act(async () =>
      fireEvent.click(await screen.findByRole('option', { name: 'Notebook script' }))
    )

    await waitFor(() =>
      expect(document.querySelector('#scheduled-task-notebook-code')).toBeTruthy()
    )
    expect(controlFor('Permission mode')?.textContent).toContain('Full access')

    const name = document.querySelector<HTMLInputElement>('#scheduled-task-name')
    const description = document.querySelector<HTMLTextAreaElement>('#scheduled-task-prompt')
    const code = document.querySelector<HTMLTextAreaElement>('#scheduled-task-notebook-code')
    await act(async () => {
      setInputValue(name!, 'Nightly Notebook')
      setInputValue(description!, 'Produce the nightly analysis output.')
      setInputValue(code!, 'print("nightly")')
    })
    const create = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Create task'
    )
    await act(async () => create?.click())

    await waitFor(() => expect(api.create).toHaveBeenCalledOnce())
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'notebook_script',
        notebookScript: { language: 'python', code: 'print("nightly")' },
        permissionMode: 'full'
      })
    )
  })
})
