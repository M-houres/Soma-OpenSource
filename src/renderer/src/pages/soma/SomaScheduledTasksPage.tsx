import {
  Archive,
  ArchiveRestore,
  BarChart3,
  BookOpenText,
  CheckCircle2,
  Clock3,
  Database,
  ExternalLink,
  Eye,
  FileText,
  FlaskConical,
  FolderKanban,
  Lightbulb,
  LoaderCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Trophy,
  X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorNotice } from '@/components/error-notice'
import { DiagnosticDetails } from '@/components/diagnostic-details'
import { presentOperationError, type UserFacingError } from '@/lib/user-facing-error'
import { Button } from '@/components/ui/button'
import { ConfirmActionDialog } from '@/components/ui/confirm-action-dialog'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useDateTimeFormat } from '@/hooks/useDateTimeFormat'
import { cn } from '@/lib/utils'
import { useLocaleStore } from '@/stores/locale-store'
import { useNavigationStore } from '@/stores/navigation-store'
import { useProjectStore } from '@/stores/project-store'
import { useSessionStore } from '@/stores/session-store'
import { isValidCronExpression } from '../../../../shared/cron-expression'
import { isValidTimeZone, resolveSystemTimeZone } from '../../../../shared/schedule-time'
import type {
  CreateScheduledTaskRequest,
  ScheduledTask,
  ScheduledTaskAction,
  ScheduledTaskCadence,
  ScheduledTaskNotebookLanguage,
  ScheduledTaskNotebookReference,
  ScheduledTaskPermissionMode,
  ScheduledTaskSnapshot,
  ScheduledTaskRunRecord,
  UpdateScheduledTaskRequest
} from '../../../../shared/scheduled-tasks'
import { createNotebookPreviewItem } from '@/stores/preview-workbench-store'
import { NotebookPreview } from '../workspace/NotebookPreview'

import { SomaPageShell } from './SomaPageShell'
import { SomaScheduledRunHistory } from './SomaScheduledRunHistory'
import { emitSomaAccountBalanceChanged } from './soma-account-events'
import { useSomaNavigationStore } from './soma-navigation-store'

type EditorState = Readonly<{
  task?: ScheduledTask
  action: ScheduledTaskAction
  name: string
  prompt: string
  notebookLanguage: ScheduledTaskNotebookLanguage
  notebookCode: string
  projectId: string
  cadence: ScheduledTaskCadence
  timeOfDay: string
  weekday: number
  cronExpression: string
  timeZone: string
  runAtDate: string
  runAtTime: string
  enabled: boolean
  autoRetry: boolean
  permissionMode: ScheduledTaskPermissionMode
}>

const pad = (value: number): string => String(value).padStart(2, '0')

const STARTUP_RETRY_WINDOW_MS = 15_000
const STARTUP_RETRY_DELAY_MS = 400
const STARTUP_ERROR_PATTERN = /No handler registered|runtime is still starting/i

const COMMON_TIME_ZONES = [
  'UTC',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
  'Australia/Sydney'
] as const

const isStartupRace = (error: unknown): boolean =>
  STARTUP_ERROR_PATTERN.test(error instanceof Error ? error.message : String(error))

const dateInputValue = (timestamp: number): string => {
  const value = new Date(timestamp)
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

const timeInputValue = (timestamp: number): string => {
  const value = new Date(timestamp)
  return `${pad(value.getHours())}:${pad(value.getMinutes())}`
}

const defaultEditorState = (projectId: string): EditorState => {
  const runAt = Date.now() + 10 * 60_000
  return {
    action: 'chat_prompt',
    name: '',
    prompt: '',
    notebookLanguage: 'python',
    notebookCode: '',
    projectId,
    cadence: 'daily',
    timeOfDay: timeInputValue(runAt),
    weekday: new Date(runAt).getDay(),
    cronExpression: '0 9 * * 1-5',
    timeZone: resolveSystemTimeZone(),
    runAtDate: dateInputValue(runAt),
    runAtTime: timeInputValue(runAt),
    enabled: true,
    autoRetry: false,
    permissionMode: 'confirm'
  }
}

const editorStateFromTask = (task: ScheduledTask): EditorState => {
  const runAt = task.runAt ?? Date.now() + 10 * 60_000
  return {
    task,
    action: task.action ?? 'chat_prompt',
    name: task.name,
    prompt: task.prompt,
    notebookLanguage: task.notebookScript?.language ?? 'python',
    notebookCode: task.notebookScript?.code ?? '',
    projectId: task.projectId,
    cadence: task.cadence,
    timeOfDay: task.timeOfDay ?? timeInputValue(runAt),
    weekday: task.weekday ?? new Date(runAt).getDay(),
    cronExpression: task.cronExpression ?? '0 9 * * 1-5',
    timeZone: task.timeZone ?? resolveSystemTimeZone(),
    runAtDate: dateInputValue(runAt),
    runAtTime: timeInputValue(runAt),
    enabled: task.enabled,
    autoRetry: task.autoRetry,
    permissionMode: task.permissionMode ?? 'confirm'
  }
}

const updateRequestFromTask = (
  task: ScheduledTask,
  overrides: Partial<UpdateScheduledTaskRequest> = {}
): UpdateScheduledTaskRequest => ({
  id: task.id,
  expectedUpdatedAt: task.updatedAt,
  action: task.action ?? 'chat_prompt',
  name: task.name,
  prompt: task.prompt,
  ...(task.notebookScript ? { notebookScript: task.notebookScript } : {}),
  projectId: task.projectId,
  cadence: task.cadence,
  timeOfDay: task.timeOfDay,
  weekday: task.weekday,
  cronExpression: task.cronExpression,
  timeZone: task.timeZone,
  runAt: task.runAt,
  enabled: task.enabled,
  autoRetry: task.autoRetry,
  permissionMode: task.permissionMode ?? 'confirm',
  archivedAt: task.archivedAt,
  ...overrides
})

const statusTone = (task: ScheduledTask): string => {
  if (task.archivedAt !== undefined) return 'border-border-300/70 bg-bg-200/70 text-text-300'
  if (!task.enabled) return 'border-border-300/70 bg-bg-200/70 text-text-200'
  if (task.lastStatus === 'running') return 'border-primary/25 bg-primary/10 text-primary'
  if (task.lastStatus === 'failed')
    return 'border-status-failure/25 bg-status-failure/10 text-status-failure'
  if (task.lastStatus === 'blocked')
    return 'border-status-warning/25 bg-status-warning/10 text-status-warning'
  if (task.lastStatus === 'completed')
    return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  return 'border-border-300/70 bg-bg-200/70 text-text-200'
}

const permissionModeLabelKey = (mode: ScheduledTaskPermissionMode | undefined): string =>
  mode === 'readonly' ? 'Read-only' : mode === 'confirm' ? 'Ask for approval' : 'Full access'

const statusLabelKey = (task: ScheduledTask): string => {
  if (task.archivedAt !== undefined) return 'Archived'
  if (!task.enabled) return 'Paused'
  if (task.lastStatus) {
    return {
      running: 'Running',
      completed: 'Last run passed',
      blocked: 'Needs attention',
      failed: 'Last run failed',
      cancelled: 'Last run cancelled'
    }[task.lastStatus]
  }
  return 'Scheduled'
}

type TaskTemplate = Readonly<{
  id: string
  name: string
  prompt: string
  cadence: ScheduledTaskCadence
  timeOfDay: string
  weekday?: number
  icon: LucideIcon
}>

type ScheduledTaskFilter = 'all' | 'enabled' | 'paused' | 'archived'

const TASK_TEMPLATES: readonly TaskTemplate[] = [
  {
    id: 'new-literature',
    name: 'Watch new literature',
    prompt:
      'Search for new papers and preprints on this topic, filter for work worth a close read, and summarize why each item matters.',
    cadence: 'daily',
    timeOfDay: '09:00',
    icon: Search
  },
  {
    id: 'reading-list',
    name: 'Rapid paper reading list',
    prompt:
      'Turn new papers on this topic into a short reading list that makes their value easy to judge.',
    cadence: 'weekly',
    timeOfDay: '10:00',
    weekday: 1,
    icon: BookOpenText
  },
  {
    id: 'related-work',
    name: 'Update related work',
    prompt:
      'Scan the latest papers around the current manuscript topic, add related work, and point out differences and gaps.',
    cadence: 'weekly',
    timeOfDay: '14:00',
    weekday: 2,
    icon: FileText
  },
  {
    id: 'reproduction-check',
    name: 'Check reproduction progress',
    prompt:
      "Check the reproduction project's scripts, data and result differences, then list the next fixes.",
    cadence: 'daily',
    timeOfDay: '17:30',
    icon: FlaskConical
  },
  {
    id: 'data-quality',
    name: 'Data quality patrol',
    prompt:
      'Regularly check project datasets for missing values, anomalies, definition changes and suspicious distributions.',
    cadence: 'weekly',
    timeOfDay: '09:30',
    weekday: 3,
    icon: Database
  },
  {
    id: 'group-meeting',
    name: 'Weekly group meeting brief',
    prompt:
      "Turn this week's literature, experiments and writing progress into a concise group meeting brief.",
    cadence: 'weekly',
    timeOfDay: '18:00',
    weekday: 5,
    icon: BarChart3
  },
  {
    id: 'funding-opportunities',
    name: 'Funding and conference radar',
    prompt: 'Track funding calls, conferences, paper calls and deadlines relevant to this project.',
    cadence: 'daily',
    timeOfDay: '08:30',
    icon: Trophy
  },
  {
    id: 'research-ideas',
    name: 'Generate research ideas',
    prompt:
      'Based on recent literature and project materials, propose testable new research questions.',
    cadence: 'weekly',
    timeOfDay: '16:00',
    weekday: 4,
    icon: Lightbulb
  }
]

const SomaScheduledTasksPage = (): React.JSX.Element => {
  const { t } = useTranslation()
  const locale = useLocaleStore((state) => state.locale)
  const formatDate = useDateTimeFormat()
  const projects = useProjectStore((state) => state.projects)
  const projectsLoaded = useProjectStore((state) => state.isLoaded)
  const loadProjects = useProjectStore((state) => state.loadProjects)
  const sessions = useSessionStore((state) => state.sessions)
  const openSession = useNavigationStore((state) => state.openSession)
  const goHome = useNavigationStore((state) => state.goHome)
  const setPage = useSomaNavigationStore((state) => state.setPage)
  const focusedScheduledTaskId = useSomaNavigationStore((state) => state.focusedScheduledTaskId)
  const consumeFocusedScheduledTask = useSomaNavigationStore(
    (state) => state.consumeFocusedScheduledTask
  )
  const activeProjects = useMemo(
    () =>
      projects
        .filter((project) => project.archivedAt === undefined)
        .slice()
        .sort((left, right) => right.updatedAt - left.updatedAt),
    [projects]
  )
  const [snapshot, setSnapshot] = useState<ScheduledTaskSnapshot>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<UserFacingError>()
  const [actionError, setActionError] = useState<UserFacingError>()
  const [busyTaskId, setBusyTaskId] = useState<string>()
  const [editor, setEditor] = useState<EditorState>()
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [taskToDelete, setTaskToDelete] = useState<ScheduledTask>()
  const [detailsTaskId, setDetailsTaskId] = useState<string>()
  const [notebookRun, setNotebookRun] = useState<
    | {
        task: ScheduledTask
        runId?: string
        reference: ScheduledTaskNotebookReference
      }
    | undefined
  >()
  const previousRunStatuses = useRef(new Map<string, ScheduledTask['lastStatus']>())

  useEffect(() => {
    if (!projectsLoaded) void loadProjects().catch(() => undefined)
  }, [loadProjects, projectsLoaded])

  const refresh = useCallback(async (): Promise<void> => {
    const api = window.api?.scheduledTasks
    if (!api) {
      setLoadError({ message: t('Scheduled tasks are unavailable in this build.') })
      setLoading(false)
      return
    }
    try {
      const deadline = Date.now() + STARTUP_RETRY_WINDOW_MS
      for (;;) {
        try {
          const next = await api.list()
          const previous = previousRunStatuses.current
          let settledRun = false
          for (const task of next.tasks) {
            if (previous.get(task.id) === 'running' && task.lastStatus !== 'running') {
              settledRun = true
            }
          }
          previousRunStatuses.current = new Map(
            next.tasks.map((task) => [task.id, task.lastStatus] as const)
          )
          setSnapshot(next)
          // A run's settled usage is what the server charges. Refresh the account balance as
          // soon as the queue leaves running, including failed and retried runs.
          if (settledRun) emitSomaAccountBalanceChanged()
          setLoadError(undefined)
          break
        } catch (error) {
          if (!isStartupRace(error) || Date.now() >= deadline) throw error
          await new Promise((resolve) => window.setTimeout(resolve, STARTUP_RETRY_DELAY_MS))
        }
      }
    } catch (error) {
      setLoadError(presentOperationError(error, t('Could not load scheduled tasks.')))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [refresh])

  const hasRunningTask = snapshot?.tasks.some((task) => task.lastStatus === 'running') === true
  useEffect(() => {
    if (!hasRunningTask) return
    const interval = window.setInterval(() => void refresh(), 5_000)
    return () => window.clearInterval(interval)
  }, [hasRunningTask, refresh])

  const projectName = useCallback(
    (projectId: string): string =>
      activeProjects.find((project) => project.id === projectId)?.name ?? t('Project unavailable'),
    [activeProjects, t]
  )

  const weekdayLabel = useCallback(
    (weekday: number): string => {
      const date = new Date(2026, 0, 4 + weekday, 12)
      return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date)
    },
    [locale]
  )

  const scheduleDescription = useCallback(
    (task: ScheduledTask): string => {
      if (task.cadence === 'once') {
        return t('Once on {{date}}', {
          date: task.runAt === undefined ? t('Not scheduled') : formatDate(task.runAt, 'dateTime')
        })
      }
      if (task.cadence === 'cron') {
        const expression = task.cronExpression ?? ''
        return task.timeZone
          ? t('Cron {{expression}} · {{timeZone}}', { expression, timeZone: task.timeZone })
          : expression
      }
      const time = task.timeOfDay ?? ''
      const baseSchedule =
        task.cadence === 'daily'
          ? t('Every day at {{time}}', { time })
          : task.cadence === 'weekdays'
            ? t('Weekdays at {{time}}', { time })
            : t('Every {{weekday}} at {{time}}', {
                weekday: weekdayLabel(task.weekday ?? 0),
                time
              })
      return task.timeZone
        ? t('{{schedule}} · {{timeZone}}', { schedule: baseSchedule, timeZone: task.timeZone })
        : baseSchedule
    },
    [formatDate, t, weekdayLabel]
  )

  const openCreate = (): void => {
    setFormError(undefined)
    setEditor(defaultEditorState(activeProjects[0]?.id ?? ''))
  }

  const openCreateFromTemplate = (template: TaskTemplate): void => {
    const projectId = activeProjects[0]?.id
    if (!projectId) return
    setFormError(undefined)
    const base = defaultEditorState(projectId)
    setEditor({
      ...base,
      name: t(template.name),
      prompt: t(template.prompt),
      cadence: template.cadence,
      timeOfDay: template.timeOfDay,
      weekday: template.weekday ?? base.weekday
    })
  }

  const openEdit = (task: ScheduledTask): void => {
    setFormError(undefined)
    setEditor(editorStateFromTask(task))
  }

  const applyTemplate = (template: TaskTemplate): void => {
    if (!editor) return
    setEditor({
      ...editor,
      name: editor.name.trim().length > 0 ? editor.name : t(template.name),
      prompt: t(template.prompt),
      action: 'chat_prompt',
      notebookLanguage: 'python',
      notebookCode: '',
      cadence: template.cadence,
      timeOfDay: template.timeOfDay,
      weekday: template.weekday ?? editor.weekday
    })
  }
  const runTaskAction = async (
    task: ScheduledTask,
    operation: 'runNow' | 'cancel'
  ): Promise<void> => {
    const api = window.api?.scheduledTasks
    if (!api) return
    setBusyTaskId(task.id)
    setActionError(undefined)
    try {
      const next = await (operation === 'runNow'
        ? api.runNow({ id: task.id })
        : api.cancelRun({ id: task.id }))
      setSnapshot(next)
    } catch (error) {
      setActionError(presentOperationError(error, t('Could not update the scheduled task.')))
    } finally {
      setBusyTaskId(undefined)
    }
  }

  const setArchived = async (task: ScheduledTask, archived: boolean): Promise<void> => {
    const api = window.api?.scheduledTasks
    if (!api) return
    setBusyTaskId(task.id)
    setActionError(undefined)
    try {
      setSnapshot(
        await api.update(
          updateRequestFromTask(task, {
            archivedAt: archived ? Date.now() : undefined,
            enabled: archived ? false : task.enabled
          })
        )
      )
    } catch (error) {
      setActionError(presentOperationError(error, t('Could not update the scheduled task.')))
    } finally {
      setBusyTaskId(undefined)
    }
  }

  const toggleTask = async (task: ScheduledTask): Promise<void> => {
    const api = window.api?.scheduledTasks
    if (!api) return
    setBusyTaskId(task.id)
    setActionError(undefined)
    try {
      setSnapshot(await api.update(updateRequestFromTask(task, { enabled: !task.enabled })))
    } catch (error) {
      setActionError(presentOperationError(error, t('Could not update the scheduled task.')))
    } finally {
      setBusyTaskId(undefined)
    }
  }

  const confirmDelete = async (): Promise<void> => {
    if (!taskToDelete || !window.api?.scheduledTasks) return
    setBusyTaskId(taskToDelete.id)
    try {
      setSnapshot(
        await window.api.scheduledTasks.delete({
          id: taskToDelete.id,
          expectedUpdatedAt: taskToDelete.updatedAt
        })
      )
      setTaskToDelete(undefined)
    } catch (error) {
      setActionError(presentOperationError(error, t('Could not delete the scheduled task.')))
    } finally {
      setBusyTaskId(undefined)
    }
  }

  const saveEditor = async (): Promise<void> => {
    if (!editor || !window.api?.scheduledTasks) return
    const name = editor.name.trim()
    const prompt = editor.prompt.trim()
    const notebookScript =
      editor.action === 'notebook_script'
        ? { language: editor.notebookLanguage, code: editor.notebookCode.trim() }
        : undefined
    if (!name) return setFormError(t('Enter a task name.'))
    if (!prompt) return setFormError(t('Enter a prompt for the task.'))
    if (editor.action === 'notebook_script' && !notebookScript?.code) {
      return setFormError(t('Enter a Notebook script for the task.'))
    }
    if (!editor.projectId) return setFormError(t('Select a project.'))
    if (editor.cadence === 'cron' && !isValidCronExpression(editor.cronExpression)) {
      return setFormError(t('Choose a valid cron expression.'))
    }
    if (editor.cadence !== 'once' && !isValidTimeZone(editor.timeZone)) {
      return setFormError(t('Choose a valid time zone.'))
    }
    if (
      editor.cadence !== 'once' &&
      editor.cadence !== 'cron' &&
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(editor.timeOfDay)
    ) {
      return setFormError(t('Choose a valid time.'))
    }
    let runAt: number | undefined
    if (editor.cadence === 'once') {
      runAt = new Date(`${editor.runAtDate}T${editor.runAtTime}:00`).getTime()
      if (!Number.isFinite(runAt) || runAt <= Date.now()) {
        return setFormError(t('Choose a future date and time.'))
      }
    }

    const request: CreateScheduledTaskRequest = {
      action: editor.action,
      name,
      prompt,
      ...(notebookScript ? { notebookScript } : {}),
      projectId: editor.projectId,
      cadence: editor.cadence,
      enabled: editor.enabled,
      autoRetry: editor.autoRetry,
      permissionMode: editor.action === 'notebook_script' ? 'full' : editor.permissionMode,
      ...(editor.cadence === 'once'
        ? { runAt }
        : editor.cadence === 'cron'
          ? { cronExpression: editor.cronExpression.trim(), timeZone: editor.timeZone.trim() }
          : { timeOfDay: editor.timeOfDay, timeZone: editor.timeZone.trim() }),
      ...(editor.cadence === 'weekly' ? { weekday: editor.weekday } : {})
    }
    setSaving(true)
    setFormError(undefined)
    try {
      const next = editor.task
        ? await window.api.scheduledTasks.update({
            ...request,
            id: editor.task.id,
            expectedUpdatedAt: editor.task.updatedAt,
            archivedAt: editor.task.archivedAt
          })
        : await window.api.scheduledTasks.create(request)
      setSnapshot(next)
      setTaskQuery('')
      setTaskFilter('all')
      setEditor(undefined)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : t('Could not save the scheduled task.'))
    } finally {
      setSaving(false)
    }
  }

  const openTaskRun = async (task: ScheduledTask, run: ScheduledTaskRunRecord): Promise<void> => {
    if (!run.sessionId) return
    if (task.action !== 'notebook_script') {
      openSession(task.projectId, run.sessionId, 'user')
      return
    }
    setActionError(undefined)
    try {
      const reference = await window.api.scheduledTasks.getNotebookReference({
        id: task.id,
        ...(run.runId ? { runId: run.runId } : {})
      })
      if (!reference) throw new Error(t('This Notebook run is no longer available.'))
      setDetailsTaskId(task.id)
      setNotebookRun({ task, runId: run.runId, reference })
    } catch (error) {
      setActionError(presentOperationError(error, t('Could not open the Notebook run.')))
    }
  }

  const tasks = useMemo(() => snapshot?.tasks ?? [], [snapshot])
  const detailsTask = detailsTaskId ? tasks.find((task) => task.id === detailsTaskId) : undefined
  const [taskQuery, setTaskQuery] = useState('')
  const [taskFilter, setTaskFilter] = useState<ScheduledTaskFilter>('all')
  const activeTasks = tasks.filter((task) => task.archivedAt === undefined)
  const enabledTaskCount = activeTasks.filter((task) => task.enabled).length
  const normalizedQuery = taskQuery.trim().toLowerCase()
  const hasArchivedTasks = tasks.some((task) => task.archivedAt !== undefined)
  const effectiveTaskFilter: ScheduledTaskFilter =
    taskFilter === 'archived' && !hasArchivedTasks ? 'all' : taskFilter
  const filteredTasks = tasks.filter((task) => {
    if (effectiveTaskFilter === 'archived') {
      if (task.archivedAt === undefined) return false
    } else {
      if (task.archivedAt !== undefined) return false
      if (effectiveTaskFilter === 'enabled' && !task.enabled) return false
      if (effectiveTaskFilter === 'paused' && task.enabled) return false
    }
    if (!normalizedQuery) return true
    return [task.name, task.prompt].some((value) => value.toLowerCase().includes(normalizedQuery))
  })
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, weekday) => weekday), [])

  useEffect(() => {
    if (!focusedScheduledTaskId || !snapshot) return
    if (!tasks.some((task) => task.id === focusedScheduledTaskId)) {
      consumeFocusedScheduledTask()
      return
    }
    queueMicrotask(() => {
      setDetailsTaskId(focusedScheduledTaskId)
      consumeFocusedScheduledTask()
    })
  }, [consumeFocusedScheduledTask, focusedScheduledTaskId, snapshot, tasks])

  const notebookRunPreview = notebookRun
    ? {
        ...createNotebookPreviewItem(notebookRun.reference, notebookRun.runId),
        toolKind: 'notebook' as const,
        notebook: notebookRun.reference
      }
    : undefined
  const filterOptions: Array<readonly [ScheduledTaskFilter, string]> = [
    ['all', t('All')],
    ['enabled', t('Enabled')],
    ['paused', t('Paused')]
  ]
  if (hasArchivedTasks) {
    filterOptions.push(['archived', t('Archived')])
  }

  return (
    <SomaPageShell>
      <div className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
        <header className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-serif text-2xl font-semibold tracking-[-0.025em] text-text-000">
              {t('Scheduled tasks')}
            </h1>
            <p className="mt-1 max-w-2xl text-[12px] leading-6 text-text-200">
              {t(
                'Run recurring research in a project while you are away. Each run gets its own conversation and result.'
              )}
            </p>
            {tasks.length > 0 ? (
              <p
                data-testid="scheduled-task-counts"
                className="mt-1 text-[12px] tabular-nums text-text-300"
              >
                {t('Total {{total}} · Enabled {{enabled}}', {
                  total: activeTasks.length,
                  enabled: enabledTaskCount
                })}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            onClick={openCreate}
            disabled={activeProjects.length === 0}
            title={activeProjects.length === 0 ? t('Create a project first') : undefined}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t('New scheduled task')}
          </Button>
        </header>

        {actionError ? (
          <ErrorNotice
            tone="red"
            inline
            title={t('Scheduled task action failed')}
            description={actionError.message}
            content={
              actionError.detail ? <DiagnosticDetails detail={actionError.detail} /> : undefined
            }
            dismissButton={{ label: t('Dismiss'), onClick: () => setActionError(undefined) }}
            className="mb-5"
          />
        ) : null}

        {loading ? (
          <div
            role="status"
            className="flex items-center justify-center py-20 text-sm text-text-200"
          >
            <LoaderCircle
              className="mr-2 size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {t('Loading…')}
          </div>
        ) : loadError ? (
          <ErrorNotice
            tone="red"
            inline
            title={t('Could not load scheduled tasks')}
            description={loadError.message}
            content={loadError.detail ? <DiagnosticDetails detail={loadError.detail} /> : undefined}
            secondaryButton={{ label: t('Retry'), onClick: () => void refresh() }}
          />
        ) : (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-300"
                  aria-hidden="true"
                />
                <Input
                  value={taskQuery}
                  onChange={(event) => setTaskQuery(event.target.value)}
                  placeholder={t('Search scheduled tasks')}
                  aria-label={t('Search scheduled tasks')}
                  className="h-10 pl-9 text-[13px]"
                />
              </div>
              <div
                role="group"
                aria-label={t('Filter scheduled tasks')}
                className="inline-flex w-fit gap-1 rounded-lg bg-bg-200/70 p-1"
              >
                {filterOptions.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={effectiveTaskFilter === value}
                    onClick={() => setTaskFilter(value)}
                    className={cn(
                      'h-8 rounded-md px-3 text-[12px] font-medium transition-colors',
                      effectiveTaskFilter === value
                        ? 'bg-bg-000 text-text-000 shadow-sm'
                        : 'text-text-300 hover:text-text-100'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {tasks.length === 0 ? (
              <div>
                <section className="flex flex-col items-center px-4 py-14 text-center">
                  <Clock3 className="size-7 text-text-300" aria-hidden="true" />
                  <h2 className="mt-4 text-[18px] font-semibold text-text-000">
                    {t('No scheduled tasks yet')}
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-[12px] leading-6 text-text-200">
                    {activeProjects.length === 0
                      ? t(
                          'Scheduled tasks run inside a project. Create a project first, then schedule the task there.'
                        )
                      : t(
                          'Create one from the top right, or start with a recommended template below.'
                        )}
                  </p>
                  {activeProjects.length === 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-4"
                      onClick={() => {
                        setPage('projects')
                        goHome('user')
                      }}
                    >
                      <FolderKanban className="size-4" aria-hidden="true" />
                      {t('Go to projects')}
                    </Button>
                  ) : null}
                </section>
                {activeProjects.length > 0 ? (
                  <section className="border-t border-border-300/60 pt-6">
                    <div>
                      <h2 className="text-[16px] font-semibold text-text-000">
                        {t('Recommended templates')}
                      </h2>
                      <p className="mt-1 text-[12px] leading-5 text-text-200">
                        {t(
                          'Choose a common task as a starting point, then adjust it to your needs.'
                        )}
                      </p>
                    </div>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {TASK_TEMPLATES.map((template) => {
                        const Icon = template.icon
                        const cadenceLabel = template.cadence === 'daily' ? t('Daily') : t('Weekly')
                        return (
                          <button
                            key={template.id}
                            type="button"
                            data-testid={`scheduled-task-template-${template.id}`}
                            aria-label={t('Use template {{name}}', {
                              name: t(template.name)
                            })}
                            onClick={() => openCreateFromTemplate(template)}
                            className="flex min-h-[108px] items-start gap-3 rounded-xl border border-border-300/60 bg-bg-000 p-4 text-left transition-colors hover:border-border-300 hover:bg-bg-100/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                          >
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary">
                              <Icon className="size-[18px]" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[14px] font-semibold text-text-000">
                                {t(template.name)}
                              </span>
                              <span className="mt-1 block line-clamp-2 text-[12px] leading-5 text-text-200">
                                {t(template.prompt)}
                              </span>
                              <span className="mt-2 block text-xs tabular-nums text-text-300">
                                {cadenceLabel} · {template.timeOfDay}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </section>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTasks.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border-300/70 px-4 py-8 text-center text-[13px] text-text-200">
                    {t('No tasks match this view.')}
                  </p>
                ) : null}
                {filteredTasks.map((task) => {
                  const isRunning = task.lastStatus === 'running'
                  const busy = busyTaskId === task.id
                  const sessionExists = sessions.some(
                    (session) =>
                      session.id === task.lastSessionId && session.projectId === task.projectId
                  )
                  return (
                    <article
                      key={task.id}
                      data-testid={`scheduled-task-${task.id}`}
                      className="rounded-xl border border-border-300/55 bg-bg-000 p-4 sm:p-5"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="min-w-0 truncate text-[15px] font-semibold text-text-000">
                              {task.name}
                            </h2>
                            <span
                              className={cn(
                                'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold',
                                statusTone(task)
                              )}
                            >
                              {isRunning ? (
                                <LoaderCircle
                                  className="mr-1 size-3 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : null}
                              {t(statusLabelKey(task))}
                            </span>
                            {task.autoRetry ? (
                              <span className="inline-flex items-center rounded-full border border-border-300/70 bg-bg-200/60 px-2 py-0.5 text-xs font-medium text-text-200">
                                {t('Auto-retry')}
                              </span>
                            ) : null}
                            {task.action === 'notebook_script' ? (
                              <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary/8 px-2 py-0.5 text-xs font-medium text-primary">
                                {t('Notebook script')}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-300">
                            <span className="inline-flex items-center gap-1">
                              <Clock3 className="size-3.5" aria-hidden="true" />
                              {scheduleDescription(task)}
                            </span>
                            <span>{projectName(task.projectId)}</span>
                          </div>
                          <p className="mt-3 line-clamp-2 text-[12.5px] leading-5 text-text-100/85">
                            {task.prompt}
                          </p>
                          <dl className="mt-3 grid gap-1.5 text-xs text-text-300 sm:grid-cols-2">
                            <div>
                              <dt className="inline font-medium text-text-200">
                                {t('Next run')}:{' '}
                              </dt>
                              <dd className="inline">
                                {task.nextRunAt === undefined
                                  ? t('Not scheduled')
                                  : formatDate(task.nextRunAt, 'dateTime')}
                              </dd>
                            </div>
                            <div>
                              <dt className="inline font-medium text-text-200">
                                {t('Last run')}:{' '}
                              </dt>
                              <dd className="inline">
                                {task.lastRunAt === undefined
                                  ? t('Never')
                                  : formatDate(task.lastRunAt, 'dateTime')}
                              </dd>
                            </div>
                          </dl>
                          <SomaScheduledRunHistory
                            task={task}
                            onOpenRun={(run) => void openTaskRun(task, run)}
                          />
                          {task.lastStatus === 'failed' && task.lastError ? (
                            <p
                              role="alert"
                              className="mt-2 rounded-lg bg-status-failure/8 px-2.5 py-2 text-xs leading-5 text-status-failure"
                            >
                              {/no active model provider/i.test(task.lastError)
                                ? t('Sign in to use models')
                                : `${t('Last error')}: ${task.lastError}`}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          {task.archivedAt === undefined ? (
                            isRunning ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => void runTaskAction(task, 'cancel')}
                              >
                                {busy ? (
                                  <LoaderCircle
                                    className="size-3.5 animate-spin motion-reduce:animate-none"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Square className="size-3.5" aria-hidden="true" />
                                )}
                                {t('Cancel run')}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => void runTaskAction(task, 'runNow')}
                              >
                                {busy ? (
                                  <LoaderCircle
                                    className="size-3.5 animate-spin motion-reduce:animate-none"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Play className="size-3.5" aria-hidden="true" />
                                )}
                                {t('Run now')}
                              </Button>
                            )
                          ) : null}
                          {task.lastSessionId && sessionExists ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                openSession(task.projectId, task.lastSessionId!, 'user')
                              }
                            >
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                              {t('Open conversation')}
                            </Button>
                          ) : null}
                          {task.archivedAt === undefined ? (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={task.enabled ? t('Pause task') : t('Resume task')}
                                disabled={busy || isRunning}
                                onClick={() => void toggleTask(task)}
                              >
                                {task.enabled ? (
                                  <Pause className="size-3.5" aria-hidden="true" />
                                ) : (
                                  <RotateCcw className="size-3.5" aria-hidden="true" />
                                )}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('Details')}
                                onClick={() => setDetailsTaskId(task.id)}
                              >
                                <Eye className="size-3.5" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('Edit task')}
                                disabled={busy || isRunning}
                                onClick={() => openEdit(task)}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('Archive task')}
                                disabled={busy || isRunning}
                                onClick={() => void setArchived(task, true)}
                              >
                                <Archive className="size-3.5" aria-hidden="true" />
                              </Button>
                            </>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={t('Unarchive task')}
                              disabled={busy}
                              onClick={() => void setArchived(task, false)}
                            >
                              <ArchiveRestore className="size-3.5" aria-hidden="true" />
                              {t('Unarchive task')}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t('Delete task')}
                            disabled={busy || isRunning}
                            onClick={() => setTaskToDelete(task)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog.Root
        open={detailsTask !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setDetailsTaskId(undefined)
            setNotebookRun(undefined)
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={dialogOverlayClassName} />
          <Dialog.Content
            className={dialogPanelClassName(
              notebookRun
                ? 'flex h-[min(860px,calc(100vh-2rem))] w-[min(1120px,calc(100vw-2rem))] flex-col p-0'
                : 'flex max-h-[min(760px,calc(100vh-2rem))] w-[min(620px,calc(100vw-2rem))] flex-col p-0'
            )}
          >
            {detailsTask ? (
              notebookRun ? (
                <>
                  <div className={dialogHeaderClassName}>
                    <div className="min-w-0">
                      <Dialog.Title className={dialogTitleClassName}>
                        {t('Scheduled Notebook run')}
                      </Dialog.Title>
                      <Dialog.Description className={cn(dialogDescriptionClassName, 'truncate')}>
                        {notebookRun.task.name}
                      </Dialog.Description>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setNotebookRun(undefined)}
                    >
                      {t('Back to task')}
                    </Button>
                    <button
                      type="button"
                      aria-label={t('Close')}
                      onClick={() => {
                        setDetailsTaskId(undefined)
                        setNotebookRun(undefined)
                      }}
                      className="grid size-8 place-items-center rounded-md text-text-300 hover:bg-bg-200 hover:text-text-000"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {notebookRunPreview ? <NotebookPreview item={notebookRunPreview} /> : null}
                  </div>
                </>
              ) : (
                <>
                  <div className={dialogHeaderClassName}>
                    <div>
                      <Dialog.Title className={dialogTitleClassName}>{t('Details')}</Dialog.Title>
                      <Dialog.Description className={dialogDescriptionClassName}>
                        {detailsTask.name}
                      </Dialog.Description>
                    </div>
                    <button
                      type="button"
                      aria-label={t('Close')}
                      onClick={() => {
                        setDetailsTaskId(undefined)
                        setNotebookRun(undefined)
                      }}
                      className="grid size-8 place-items-center rounded-md text-text-300 hover:bg-bg-200 hover:text-text-000"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
                    <dl className="grid gap-3 text-[12.5px] sm:grid-cols-2">
                      <div>
                        <dt className="text-text-300">{t('Status')}</dt>
                        <dd className="mt-1">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold',
                              statusTone(detailsTask)
                            )}
                          >
                            {t(statusLabelKey(detailsTask))}
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-300">{t('Project')}</dt>
                        <dd className="mt-1 text-text-000">{projectName(detailsTask.projectId)}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-text-300">{t('Schedule')}</dt>
                        <dd className="mt-1 text-text-000">{scheduleDescription(detailsTask)}</dd>
                      </div>
                      <div>
                        <dt className="text-text-300">{t('Permission mode')}</dt>
                        <dd className="mt-1 text-text-000">
                          {t(permissionModeLabelKey(detailsTask.permissionMode))}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-300">{t('Location')}</dt>
                        <dd className="mt-1 text-text-000">{t('This computer')}</dd>
                      </div>
                      <div>
                        <dt className="text-text-300">{t('Next run')}</dt>
                        <dd className="mt-1 text-text-000">
                          {detailsTask.nextRunAt === undefined
                            ? t('Not scheduled')
                            : formatDate(detailsTask.nextRunAt, 'dateTime')}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-300">{t('Last run')}</dt>
                        <dd className="mt-1 text-text-000">
                          {detailsTask.lastRunAt === undefined
                            ? t('Never')
                            : formatDate(detailsTask.lastRunAt, 'dateTime')}
                          {detailsTask.recentRuns?.[0]?.missed ? (
                            <span className="ml-2 rounded-full bg-status-warning/15 px-1.5 py-0.5 text-xs font-medium text-status-warning">
                              {t('Caught up after launch')}
                            </span>
                          ) : null}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-300">{t('Auto-retry')}</dt>
                        <dd className="mt-1 text-text-000">
                          {detailsTask.autoRetry ? t('On') : t('Off')}
                        </dd>
                      </div>
                    </dl>
                    {detailsTask.goal ? (
                      <section>
                        <h3 className="text-[12.5px] font-semibold text-text-000">{t('Goal')}</h3>
                        <dl className="mt-2 space-y-2 rounded-lg border border-border-300/60 bg-bg-100/45 px-3 py-2.5 text-[12.5px] leading-5">
                          <div>
                            <dt className="text-text-300">{t('Goal')}</dt>
                            <dd className="mt-0.5 whitespace-pre-wrap text-text-000">
                              {detailsTask.goal.objective}
                            </dd>
                          </div>
                          {detailsTask.goal.successCriteria ? (
                            <div>
                              <dt className="text-text-300">{t('Success criteria')}</dt>
                              <dd className="mt-0.5 whitespace-pre-wrap text-text-100">
                                {detailsTask.goal.successCriteria}
                              </dd>
                            </div>
                          ) : null}
                          {detailsTask.goal.constraints ? (
                            <div>
                              <dt className="text-text-300">{t('Constraints')}</dt>
                              <dd className="mt-0.5 whitespace-pre-wrap text-text-100">
                                {detailsTask.goal.constraints}
                              </dd>
                            </div>
                          ) : null}
                        </dl>
                      </section>
                    ) : null}
                    <section>
                      <h3 className="text-[12.5px] font-semibold text-text-000">{t('Prompt')}</h3>
                      <p className="mt-2 whitespace-pre-wrap rounded-lg border border-border-300/60 bg-bg-100/45 px-3 py-2.5 text-[12.5px] leading-5 text-text-100">
                        {detailsTask.prompt}
                      </p>
                    </section>
                    <SomaScheduledRunHistory
                      task={detailsTask}
                      onOpenRun={(run) => void openTaskRun(detailsTask, run)}
                    />
                    {detailsTask.lastStatus === 'failed' && detailsTask.lastError ? (
                      <p
                        role="alert"
                        className="rounded-lg bg-status-failure/8 px-2.5 py-2 text-xs leading-5 text-status-failure"
                      >
                        {/no active model provider/i.test(detailsTask.lastError)
                          ? t('Sign in to use models')
                          : `${t('Last error')}: ${detailsTask.lastError}`}
                      </p>
                    ) : null}
                  </div>
                  <div className={dialogFooterClassName}>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setDetailsTaskId(undefined)}
                    >
                      {t('Close')}
                    </Button>
                    {detailsTask.archivedAt === undefined ? (
                      <Button
                        type="button"
                        disabled={detailsTask.lastStatus === 'running'}
                        onClick={() => {
                          setDetailsTaskId(undefined)
                          openEdit(detailsTask)
                        }}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        {t('Edit task')}
                      </Button>
                    ) : null}
                  </div>
                </>
              )
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={editor !== undefined}
        onOpenChange={(open) => {
          if (!open && !saving) setEditor(undefined)
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={dialogOverlayClassName} />
          <Dialog.Content
            className={dialogPanelClassName('flex w-[min(680px,calc(100vw-2rem))] flex-col p-0')}
          >
            <div className={dialogHeaderClassName}>
              <div>
                <Dialog.Title className={dialogTitleClassName}>
                  {editor?.task ? t('Edit scheduled task') : t('New scheduled task')}
                </Dialog.Title>
                <Dialog.Description className={dialogDescriptionClassName}>
                  {t('Choose what to run, where it runs, and when it should start.')}
                </Dialog.Description>
              </div>
              <button
                type="button"
                aria-label={t('Close')}
                disabled={saving}
                onClick={() => setEditor(undefined)}
                className="grid size-8 place-items-center rounded-md text-text-300 hover:bg-bg-200 hover:text-text-000"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            {editor ? (
              <>
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                  {!editor.task ? (
                    <div>
                      <Label>{t('Start from a template')}</Label>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {TASK_TEMPLATES.map((template) => (
                          <button
                            key={template.id}
                            type="button"
                            onClick={() => applyTemplate(template)}
                            className="rounded-full border border-border-300/70 bg-bg-100/60 px-3 py-1 text-xs text-text-200 transition-colors hover:border-border-200 hover:text-text-000"
                          >
                            {t(template.name)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="scheduled-task-name">{t('Task name')}</Label>
                      <Input
                        id="scheduled-task-name"
                        className="mt-1.5"
                        value={editor.name}
                        maxLength={80}
                        autoFocus
                        onChange={(event) => setEditor({ ...editor, name: event.target.value })}
                      />
                    </div>
                    <div>
                      <Label>{t('Project')}</Label>
                      <Select
                        value={editor.projectId}
                        onValueChange={(projectId) => setEditor({ ...editor, projectId })}
                      >
                        <SelectTrigger className="mt-1.5" aria-label={t('Project')}>
                          <SelectValue placeholder={t('Select project')} />
                        </SelectTrigger>
                        <SelectContent>
                          {activeProjects.map((project) => (
                            <SelectItem key={project.id} value={project.id}>
                              {project.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label>{t('Task type')}</Label>
                    <Select
                      value={editor.action}
                      onValueChange={(action: ScheduledTaskAction) =>
                        setEditor({
                          ...editor,
                          action,
                          ...(action === 'notebook_script' ? { permissionMode: 'full' } : {})
                        })
                      }
                    >
                      <SelectTrigger className="mt-1.5" aria-label={t('Task type')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="chat_prompt">{t('Chat task')}</SelectItem>
                        <SelectItem value="notebook_script">{t('Notebook script')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="scheduled-task-prompt">
                      {editor.action === 'notebook_script' ? t('Task description') : t('Prompt')}
                    </Label>
                    <Textarea
                      id="scheduled-task-prompt"
                      className="mt-1.5 min-h-28"
                      value={editor.prompt}
                      maxLength={20_000}
                      placeholder={
                        editor.action === 'notebook_script'
                          ? t('Describe what this scheduled Notebook run should produce.')
                          : t('Describe the research work Soma should complete.')
                      }
                      onChange={(event) => setEditor({ ...editor, prompt: event.target.value })}
                    />
                  </div>
                  {editor.action === 'notebook_script' ? (
                    <div className="space-y-3 rounded-lg border border-border-300/60 bg-bg-100/45 p-3">
                      <div className="grid gap-3 sm:grid-cols-[180px_1fr] sm:items-end">
                        <div>
                          <Label>{t('Notebook language')}</Label>
                          <Select
                            value={editor.notebookLanguage}
                            onValueChange={(notebookLanguage: ScheduledTaskNotebookLanguage) =>
                              setEditor({ ...editor, notebookLanguage })
                            }
                          >
                            <SelectTrigger className="mt-1.5" aria-label={t('Notebook language')}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="python">Python</SelectItem>
                              <SelectItem value="r">R</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <p className="text-xs leading-5 text-text-300">
                          {t(
                            'Runs unattended in the local Notebook background runtime. Full access is required; ask for approval cannot wait for a user during a scheduled run.'
                          )}
                        </p>
                      </div>
                      <div>
                        <Label htmlFor="scheduled-task-notebook-code">{t('Notebook script')}</Label>
                        <Textarea
                          id="scheduled-task-notebook-code"
                          className="mt-1.5 min-h-48 font-mono text-xs"
                          value={editor.notebookCode}
                          maxLength={200_000}
                          spellCheck={false}
                          placeholder={
                            editor.notebookLanguage === 'r'
                              ? t('Enter the R code to run on each scheduled occurrence.')
                              : t('Enter the Python code to run on each scheduled occurrence.')
                          }
                          onChange={(event) =>
                            setEditor({ ...editor, notebookCode: event.target.value })
                          }
                        />
                      </div>
                    </div>
                  ) : null}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label>{t('Repeats')}</Label>
                      <Select
                        value={editor.cadence}
                        onValueChange={(cadence: ScheduledTaskCadence) =>
                          setEditor({ ...editor, cadence })
                        }
                      >
                        <SelectTrigger className="mt-1.5" aria-label={t('Repeats')}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="once">{t('Once')}</SelectItem>
                          <SelectItem value="daily">{t('Daily')}</SelectItem>
                          <SelectItem value="weekdays">{t('Weekdays')}</SelectItem>
                          <SelectItem value="weekly">{t('Weekly')}</SelectItem>
                          <SelectItem value="cron">{t('Cron')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {editor.cadence === 'once' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label htmlFor="scheduled-task-date">{t('Date')}</Label>
                          <Input
                            id="scheduled-task-date"
                            type="date"
                            className="mt-1.5"
                            value={editor.runAtDate}
                            onChange={(event) =>
                              setEditor({ ...editor, runAtDate: event.target.value })
                            }
                          />
                        </div>
                        <div>
                          <Label htmlFor="scheduled-task-once-time">{t('Time')}</Label>
                          <Input
                            id="scheduled-task-once-time"
                            type="time"
                            className="mt-1.5"
                            value={editor.runAtTime}
                            onChange={(event) =>
                              setEditor({ ...editor, runAtTime: event.target.value })
                            }
                          />
                        </div>
                      </div>
                    ) : editor.cadence === 'cron' ? (
                      <div>
                        <Label htmlFor="scheduled-task-cron">{t('Cron expression')}</Label>
                        <Input
                          id="scheduled-task-cron"
                          className="mt-1.5 font-mono"
                          value={editor.cronExpression}
                          placeholder="0 9 * * 1-5"
                          onChange={(event) =>
                            setEditor({ ...editor, cronExpression: event.target.value })
                          }
                        />
                        <p className="mt-1 text-xs leading-4 text-text-300">
                          {t('Five fields: minute hour day month weekday. Example: 0 9 * * 1-5.')}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {editor.cadence === 'weekly' ? (
                          <div>
                            <Label>{t('Weekday')}</Label>
                            <Select
                              value={String(editor.weekday)}
                              onValueChange={(weekday) =>
                                setEditor({ ...editor, weekday: Number(weekday) })
                              }
                            >
                              <SelectTrigger className="mt-1.5" aria-label={t('Weekday')}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {weekdays.map((weekday) => (
                                  <SelectItem key={weekday} value={String(weekday)}>
                                    {weekdayLabel(weekday)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        ) : null}
                        <div className={editor.cadence === 'weekly' ? undefined : 'col-span-2'}>
                          <Label htmlFor="scheduled-task-time">{t('Time')}</Label>
                          <Input
                            id="scheduled-task-time"
                            type="time"
                            className="mt-1.5"
                            value={editor.timeOfDay}
                            onChange={(event) =>
                              setEditor({ ...editor, timeOfDay: event.target.value })
                            }
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  {editor.cadence !== 'once' ? (
                    <div>
                      <Label htmlFor="scheduled-task-time-zone">{t('Time zone')}</Label>
                      <Input
                        id="scheduled-task-time-zone"
                        className="mt-1.5 font-mono"
                        value={editor.timeZone}
                        list="scheduled-task-time-zones"
                        onChange={(event) => setEditor({ ...editor, timeZone: event.target.value })}
                      />
                      <datalist id="scheduled-task-time-zones">
                        {COMMON_TIME_ZONES.map((timeZone) => (
                          <option key={timeZone} value={timeZone} />
                        ))}
                      </datalist>
                      <p className="mt-1 text-xs leading-4 text-text-300">
                        {t('IANA time zone, for example Asia/Shanghai.')}
                      </p>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between rounded-lg border border-border-300/60 bg-bg-100/45 px-3 py-2.5">
                    <div>
                      <p className="text-[13px] font-medium text-text-000">{t('Enabled')}</p>
                      <p className="mt-0.5 text-xs leading-4 text-text-300">
                        {t('Paused tasks keep their settings but do not run automatically.')}
                      </p>
                    </div>
                    <Switch
                      checked={editor.enabled}
                      onCheckedChange={(enabled) => setEditor({ ...editor, enabled })}
                      aria-label={t('Enabled')}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-border-300/60 bg-bg-100/45 px-3 py-2.5">
                    <div>
                      <p className="text-[13px] font-medium text-text-000">{t('Auto-retry')}</p>
                      <p className="mt-0.5 text-xs leading-4 text-text-300">
                        {t('Retry once after 1 minute if a run fails.')}
                      </p>
                    </div>
                    <Switch
                      checked={editor.autoRetry}
                      onCheckedChange={(autoRetry) => setEditor({ ...editor, autoRetry })}
                      aria-label={t('Auto-retry')}
                    />
                  </div>
                  <div>
                    <Label>{t('Permission mode')}</Label>
                    <Select
                      value={editor.action === 'notebook_script' ? 'full' : editor.permissionMode}
                      disabled={editor.action === 'notebook_script'}
                      onValueChange={(permissionMode) =>
                        setEditor({
                          ...editor,
                          permissionMode: permissionMode as ScheduledTaskPermissionMode
                        })
                      }
                    >
                      <SelectTrigger className="mt-1.5">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="full">{t('Full access')}</SelectItem>
                        <SelectItem value="confirm">{t('Ask for approval')}</SelectItem>
                        <SelectItem value="readonly">{t('Read-only')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>{t('Location')}</Label>
                    <Select value="local" onValueChange={() => undefined}>
                      <SelectTrigger className="mt-1.5">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="local">{t('This computer')}</SelectItem>
                        <SelectItem value="cloud" disabled>
                          {t('Cloud')} · {t('Unavailable')}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {formError ? (
                    <p role="alert" className="text-[12px] leading-5 text-status-failure">
                      {formError}
                    </p>
                  ) : null}
                </div>
                <div className={dialogFooterClassName}>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => setEditor(undefined)}
                  >
                    {t('Cancel')}
                  </Button>
                  <Button type="button" disabled={saving} onClick={() => void saveEditor()}>
                    {saving ? (
                      <LoaderCircle
                        className="size-4 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                    ) : (
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    )}
                    {editor.task ? t('Save changes') : t('Create task')}
                  </Button>
                </div>
              </>
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <ConfirmActionDialog
        open={taskToDelete !== undefined}
        title={t('Delete scheduled task?')}
        description={t(
          'This removes the task and its schedule. Past conversations and Notebook run history stay with the project.'
        )}
        cancelLabel={t('Cancel')}
        confirmLabel={t('Delete')}
        destructive
        loading={taskToDelete !== undefined && busyTaskId === taskToDelete.id}
        onCancel={() => setTaskToDelete(undefined)}
        onConfirm={() => void confirmDelete()}
      />
    </SomaPageShell>
  )
}

export { SomaScheduledTasksPage }
