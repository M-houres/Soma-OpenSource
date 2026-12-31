import {
  ArrowLeft,
  Download,
  FileImage,
  FileText,
  FolderOpen,
  LoaderCircle,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Square,
  Terminal,
  TriangleAlert
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DiagnosticDetails } from '@/components/diagnostic-details'
import { ErrorNotice } from '@/components/error-notice'
import { Button } from '@/components/ui/button'
import { errorDetail } from '@/lib/error-detail'
import { presentUserFacingError } from '@/lib/user-facing-error'

import type {
  SomaCaseArtifactArea,
  SomaCaseFileEntry,
  SomaCaseInspectionIssue,
  SomaCaseReadArtifactValue,
  SomaCaseResourceIssue,
  SomaCaseWorkbench as SomaCaseWorkbenchValue
} from '../../../../shared/soma-case-inspection'
import type { SomaCaseCatalogEntry, SomaCaseRunSnapshot } from '../../../../shared/soma-cases'
import {
  OPERATION_FAILED_MESSAGE,
  PROJECT_RESOURCES_MISSING_MESSAGE
} from '../../../../shared/public-error'
import {
  affectedSomaCaseStepIds,
  changedSomaCaseVariableIds,
  resolveSomaCaseVariables,
  type SomaCaseVariable,
  type SomaCaseVariableValues
} from '../../../../shared/soma-case-variables'

import { useSomaNavigationStore } from './soma-navigation-store'
import { presentSomaConnectorIdName, presentSomaSkillIdName } from './resource-catalog'

type WorkbenchPreview =
  | Readonly<{
      content: string
      kind: 'text'
      label: string
      meta: string
    }>
  | Readonly<{
      dataUrl: string
      kind: 'image'
      label: string
      meta: string
    }>

const RESOURCE_KIND_LABELS: Record<SomaCaseResourceIssue['kind'], string> = {
  skill: 'Skill',
  connector: 'Connector',
  specialist: 'Specialist',
  native: 'Built-in capability',
  notebook: 'Notebook tool',
  lock: 'Resource lock'
}

// Inspection codes describe internal file checks. Users get the recovery path; the code, path and
// raw message stay in the collapsible diagnostic block.
const CASE_INSPECTION_ISSUE_MESSAGES: Partial<Record<SomaCaseInspectionIssue['code'], string>> = {
  'file-not-found': 'This file is no longer available — it may have been moved or deleted.',
  'log-not-found': 'This run log is no longer available.',
  'run-not-found': 'This run is no longer available. Refresh the case and try again.',
  'project-not-found': 'This project is no longer available.',
  'not-a-case-project': 'This project is not a Soma case.',
  'run-invalid': 'This run data is not compatible with this version of Soma.',
  'project-invalid': 'This case data is not compatible with this version of Soma.',
  'invalid-case-package': 'This case data is not compatible with this version of Soma.',
  'invalid-data-manifest': 'This case data is not compatible with this version of Soma.',
  'invalid-run-id': 'This run is no longer available. Refresh the case and try again.',
  'invalid-project-id': 'This project is no longer available.',
  'invalid-step-id': 'This run step is no longer available.',
  'invalid-stream': 'This run log is no longer available.',
  'file-too-large': 'This file is too large to open here.',
  'export-too-large': 'The selected data is too large to export.',
  'export-too-many-files': 'Too many files were selected to export at once.',
  'binary-file': 'This file cannot be opened here.',
  'unsupported-file-type': 'This file cannot be opened here.',
  'not-a-directory': 'This folder is no longer available.',
  'not-a-file': 'This file is no longer available.',
  'path-escape': 'The case files could not be read safely. Refresh and try again.',
  'symlink-rejected': 'The case files could not be read safely. Refresh and try again.',
  'target-inside-project': 'The case files could not be read safely. Refresh and try again.',
  'target-conflict': 'The destination changed while the operation was running. Try again.',
  'too-many-entries': 'This folder contains too many entries to list here.',
  'missing-fetch-script': 'This case is incomplete. Reinstall it and try again.',
  'rollback-failed': 'Cleanup did not complete. Check the details before retrying.'
}

const presentResourceName = (issue: SomaCaseResourceIssue): string | undefined => {
  if (issue.kind === 'skill') {
    const name = presentSomaSkillIdName(issue.id)
    return name === issue.id ? undefined : name
  }
  if (issue.kind === 'connector') {
    const name = presentSomaConnectorIdName(issue.id)
    return name === issue.id ? undefined : name
  }
  return undefined
}

const resourceIssueMessage = (issue: SomaCaseResourceIssue): string => {
  switch (issue.reason) {
    case 'lock-missing':
      return PROJECT_RESOURCES_MISSING_MESSAGE
    case 'missing':
      return 'A required resource is not installed or enabled.'
    case 'version-mismatch':
      return 'A required resource has a different version on this installation.'
    case 'schema-mismatch':
      return 'A required resource no longer matches the version this case was verified with.'
  }
}

const inspectionIssueDetail = (issues: readonly SomaCaseInspectionIssue[]): string =>
  issues.map((issue) => `${issue.code}\t${issue.path}\t${issue.message}`).join('\n')

const resourceIssueDetail = (issues: readonly SomaCaseResourceIssue[]): string =>
  issues
    .map((issue) =>
      [
        issue.kind,
        issue.id,
        issue.reason,
        issue.lockedVersion ? `locked=${issue.lockedVersion}` : undefined,
        issue.availableVersion ? `available=${issue.availableVersion}` : undefined
      ]
        .filter(Boolean)
        .join('\t')
    )
    .join('\n')

const formatDateTime = (value: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

const formatDuration = (run: SomaCaseRunSnapshot): string => {
  if (!run.completedAt) return '—'
  const started = new Date(run.startedAt).getTime()
  const completed = new Date(run.completedAt).getTime()
  if (!Number.isFinite(started) || !Number.isFinite(completed) || completed < started) return '—'
  const seconds = Math.max(0, Math.round((completed - started) / 1_000))
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

const formatBytes = (bytes: number): string => {
  if (bytes < 1_024) return `${bytes} B`
  if (bytes < 1_024 * 1_024) return `${(bytes / 1_024).toFixed(1)} KiB`
  return `${(bytes / (1_024 * 1_024)).toFixed(1)} MiB`
}

const statusTone = (status: SomaCaseRunSnapshot['status']): string => {
  switch (status) {
    case 'passed':
      return 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700'
    case 'running':
      return 'border-sky-500/30 bg-sky-500/5 text-sky-700'
    case 'cancelled':
      return 'border-amber-500/30 bg-amber-500/5 text-amber-700'
    case 'failed':
      return 'border-destructive/30 bg-destructive/5 text-destructive'
  }
}

const stepTone = (status: SomaCaseRunSnapshot['steps'][number]['status']): string => {
  switch (status) {
    case 'passed':
      return 'bg-emerald-500'
    case 'running':
      return 'bg-sky-500'
    case 'cancelled':
      return 'bg-amber-500'
    case 'failed':
      return 'bg-destructive'
    case 'skipped':
      return 'bg-text-300'
    case 'pending':
      return 'bg-border-300'
  }
}

const areaLabel = (area: SomaCaseArtifactArea): string => {
  switch (area) {
    case 'results':
      return 'Results'
    case 'evidence':
      return 'Evidence'
    case 'research':
      return 'Research notes'
    case 'exports':
      return 'Exports'
  }
}

const AREA_FILTERS = ['all', 'results', 'evidence', 'research', 'exports'] as const
type AreaFilter = (typeof AREA_FILTERS)[number]

const INLINE_IMAGE_MEDIA_TYPES = new Set(['image/gif', 'image/jpeg', 'image/png', 'image/webp'])
const SYSTEM_OPEN_MEDIA_TYPES = new Set([
  'application/pdf',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp'
])

const hasInlinePreview = (file: SomaCaseFileEntry): boolean =>
  file.textReadable || INLINE_IMAGE_MEDIA_TYPES.has(file.mediaType)

const canOpenInSystem = (file: SomaCaseFileEntry): boolean =>
  !file.textReadable && SYSTEM_OPEN_MEDIA_TYPES.has(file.mediaType)

export type SomaCaseWorkbenchProps = Readonly<{
  entry: SomaCaseCatalogEntry
  initialRun?: SomaCaseRunSnapshot
  onBack: () => void
  onOpenProject: () => void
  onRunCompleted?: (run: SomaCaseRunSnapshot) => void
  onViewReplay?: () => void
  projectId: string
}>

export const SomaCaseWorkbench = ({
  entry,
  initialRun,
  onBack,
  onOpenProject,
  onRunCompleted,
  onViewReplay,
  projectId
}: SomaCaseWorkbenchProps): React.JSX.Element => {
  const { t } = useTranslation()
  const [workbench, setWorkbench] = useState<SomaCaseWorkbenchValue>()
  const [activeRunId, setActiveRunId] = useState<string>()
  const [areaFilter, setAreaFilter] = useState<AreaFilter>('all')
  const [preview, setPreview] = useState<WorkbenchPreview>()
  const [loading, setLoading] = useState(true)
  const [busyFile, setBusyFile] = useState<string>()
  const [running, setRunning] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [liveRun, setLiveRun] = useState<SomaCaseRunSnapshot>()
  const [error, setError] = useState<string>()
  const [errorDetailText, setErrorDetailText] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [approvedStepIds, setApprovedStepIds] = useState<string[]>([])
  const runCancellationRequested = useRef(false)
  const runPollTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const [variableEdits, setVariableEdits] = useState<{
    runId?: string
    values: SomaCaseVariableValues
  }>()
  const withdrawn = entry.commerce?.status === 'withdrawn'
  const resourceCheck = workbench?.resourceCheck
  const resourcesReady = !resourceCheck || resourceCheck.status === 'ready'

  const clearError = useCallback((): void => {
    setError(undefined)
    setErrorDetailText(undefined)
  }, [])

  const showError = useCallback((cause: unknown): void => {
    const presented = presentUserFacingError(cause)
    setError(presented.message)
    setErrorDetailText(presented.detail ?? errorDetail(cause))
  }, [])

  const showIssues = useCallback(
    (issues: readonly SomaCaseInspectionIssue[]): void => {
      const messages = [
        ...new Set(
          issues.map((issue) =>
            t(CASE_INSPECTION_ISSUE_MESSAGES[issue.code] ?? OPERATION_FAILED_MESSAGE)
          )
        )
      ]
      setError(messages.join(' ') || t(OPERATION_FAILED_MESSAGE))
      setErrorDetailText(inspectionIssueDetail(issues))
    },
    [t]
  )

  const loadWorkbench = useCallback(async (): Promise<void> => {
    setLoading(true)
    clearError()
    try {
      const value = await window.api.somaCases.getWorkbench(projectId)
      setWorkbench(value)
      setActiveRunId((current) => {
        if (current && value.runs.some((run) => run.runId === current)) return current
        return value.runs[0]?.runId
      })
    } catch (loadError) {
      showError(loadError)
    } finally {
      setLoading(false)
    }
  }, [clearError, projectId, showError])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) void loadWorkbench()
    })
    return () => {
      cancelled = true
    }
  }, [loadWorkbench])

  useEffect(
    () => () => {
      if (runPollTimer.current) clearInterval(runPollTimer.current)
    },
    []
  )

  const runs = workbench?.runs ?? []
  const activeRun = useMemo(
    () => runs.find((run) => run.runId === activeRunId) ?? initialRun ?? runs[0],
    [activeRunId, initialRun, runs]
  )
  const variableValues = useMemo<SomaCaseVariableValues>(() => {
    if (variableEdits && variableEdits.runId === activeRun?.runId) return variableEdits.values
    return Object.fromEntries(
      (entry.variables ?? []).map((variable) => [
        variable.id,
        activeRun?.variables?.[variable.id] ?? variable.defaultValue
      ])
    )
  }, [activeRun?.runId, activeRun?.variables, entry.variables, variableEdits])
  const latestPassedRun = useMemo(() => runs.find((run) => run.status === 'passed'), [runs])
  const changedVariables = useMemo(
    () =>
      latestPassedRun
        ? changedSomaCaseVariableIds(
            entry.variables ?? [],
            latestPassedRun.variables,
            variableValues
          )
        : [],
    [entry.variables, latestPassedRun, variableValues]
  )
  const affectedStepIds = useMemo(
    () =>
      latestPassedRun
        ? affectedSomaCaseStepIds(entry.workflowSteps ?? [], changedVariables)
        : (entry.workflowSteps ?? []).map(({ id }) => id),
    [changedVariables, entry.workflowSteps, latestPassedRun]
  )
  const approvalGatedSteps = useMemo(
    () => (entry.workflowSteps ?? []).filter((step) => step.requiresApproval),
    [entry.workflowSteps]
  )
  const approvalStepIdsFor = useCallback(
    (mode: 'full' | 'incremental'): string[] =>
      approvalGatedSteps
        .filter((step) => mode === 'full' || affectedStepIds.includes(step.id))
        .map((step) => step.id),
    [affectedStepIds, approvalGatedSteps]
  )
  const visibleFiles = useMemo(
    () =>
      (workbench?.artifacts.files ?? []).filter(
        (file) => areaFilter === 'all' || file.area === areaFilter
      ),
    [areaFilter, workbench?.artifacts.files]
  )

  const runCase = async (mode: 'full' | 'incremental'): Promise<void> => {
    if (withdrawn) {
      setError(
        t(
          'Soma operations withdrew this case. New runs are blocked, but existing files remain readable and exportable.'
        )
      )
      setErrorDetailText(undefined)
      return
    }
    if (!resourcesReady) {
      setError(
        t('Install or enable the missing skills and connectors before starting this case run.')
      )
      setErrorDetailText(undefined)
      return
    }
    const requiredApprovalIds = approvalStepIdsFor(mode)
    const approved = new Set(approvedStepIds)
    if (requiredApprovalIds.some((stepId) => !approved.has(stepId))) {
      setError(t('Approve the required steps before starting this run.'))
      setErrorDetailText(undefined)
      return
    }
    runCancellationRequested.current = false
    setCancelling(false)
    setRunning(true)
    setLiveRun(undefined)
    clearError()
    setNotice(undefined)
    if (window.api.somaCases.getLatestRun) {
      const poll = async (): Promise<void> => {
        try {
          const latestRun = await window.api.somaCases.getLatestRun(projectId)
          if (latestRun) setLiveRun(latestRun)
        } catch {
          // The blocking run call remains the authority; polling is only progress feedback.
        }
      }
      void poll()
      runPollTimer.current = setInterval(() => void poll(), 1_200)
    }
    try {
      let variables: SomaCaseVariableValues
      try {
        variables = resolveSomaCaseVariables(entry.variables ?? [], variableValues)
      } catch (validationError) {
        showError(validationError)
        return
      }
      const run = await window.api.somaCases.runCase({
        projectId,
        mode,
        variables,
        ...(requiredApprovalIds.length ? { approvedStepIds: requiredApprovalIds } : {})
      })
      onRunCompleted?.(run)
      await loadWorkbench()
      setActiveRunId(run.runId)
      setNotice(
        run.status === 'cancelled'
          ? t('Run cancelled. Completed outputs remain available; unfinished steps were skipped.')
          : mode === 'incremental'
            ? t(
                'Affected steps were rerun. Unaffected validated outputs were reused and marked in the timeline.'
              )
            : t('Run completed. The timeline and files below are from this run.')
      )
    } catch (runError) {
      if (runCancellationRequested.current) {
        setNotice(
          t('Run cancelled. Completed outputs remain available; unfinished steps were skipped.')
        )
        await loadWorkbench()
      } else {
        const presented = presentUserFacingError(runError)
        const detail = presented.detail ?? errorDetail(runError)
        // loadWorkbench resets the transient error before it reloads real run history. Preserve
        // the failure after that reload so a failed run cannot look like a silent no-op.
        await loadWorkbench()
        setError(presented.message)
        setErrorDetailText(detail)
      }
    } finally {
      if (runPollTimer.current) {
        clearInterval(runPollTimer.current)
        runPollTimer.current = undefined
      }
      setRunning(false)
      setCancelling(false)
      setApprovedStepIds([])
      runCancellationRequested.current = false
      setLiveRun(undefined)
    }
  }

  const cancelRun = async (): Promise<void> => {
    if (!running || cancelling) return
    setCancelling(true)
    clearError()
    setNotice(undefined)
    try {
      const result = await window.api.somaCases.cancelRun({ projectId })
      if (!result.cancelled) {
        setError(t('No active case run was found.'))
        setErrorDetailText(undefined)
        setCancelling(false)
        return
      }
      runCancellationRequested.current = true
      setNotice(t('Stopping the case run and its child processes...'))
    } catch (cancelError) {
      showError(cancelError)
      setCancelling(false)
    }
  }

  const openFile = async (file: SomaCaseFileEntry): Promise<void> => {
    const opensInSystem = !hasInlinePreview(file) && canOpenInSystem(file)
    if (!file.textReadable && !hasInlinePreview(file) && !opensInSystem) return
    setBusyFile(file.projectPath)
    clearError()
    try {
      if (opensInSystem) {
        await window.api.somaCases.openArtifact({
          projectId,
          projectPath: file.projectPath
        })
        return
      }
      const result = await window.api.somaCases.readArtifact({
        projectId,
        projectPath: file.projectPath
      })
      if (!result.ok) {
        showIssues(result.issues)
        return
      }
      if (result.value.kind === 'text') showTextPreview(result.value, areaLabel(file.area))
      else showImagePreview(result.value, areaLabel(file.area))
    } catch (readError) {
      showError(readError)
    } finally {
      setBusyFile(undefined)
    }
  }

  const showTextPreview = (
    value: Extract<SomaCaseReadArtifactValue, { kind: 'text' }>,
    label: string
  ): void => {
    setPreview({
      content: value.content,
      kind: 'text',
      label: value.path,
      meta: `${label} · ${formatBytes(value.bytes)}`
    })
  }

  const showImagePreview = (
    value: Extract<SomaCaseReadArtifactValue, { kind: 'image' }>,
    label: string
  ): void => {
    setPreview({
      dataUrl: value.dataUrl,
      kind: 'image',
      label: value.path,
      meta: `${label} · ${formatBytes(value.bytes)}`
    })
  }

  const openLog = async (stepId: string, stream: 'stdout' | 'stderr'): Promise<void> => {
    if (!activeRun) return
    const key = `${activeRun.runId}:${stepId}:${stream}`
    setBusyFile(key)
    clearError()
    try {
      const result = await window.api.somaCases.readLog({
        projectId,
        runId: activeRun.runId,
        stepId,
        stream
      })
      if (!result.ok) {
        showIssues(result.issues)
        return
      }
      setPreview({
        content: result.value.content,
        kind: 'text',
        label: `${stepId}.${stream}.log`,
        meta: formatBytes(result.value.bytes)
      })
    } catch (logError) {
      showError(logError)
    } finally {
      setBusyFile(undefined)
    }
  }

  const exportProject = async (): Promise<void> => {
    setExporting(true)
    clearError()
    setNotice(undefined)
    try {
      const target = await window.api.storage.pickDirectory()
      if (!target) return
      const result = await window.api.somaCases.exportProject({
        projectId,
        targetDirectory: target,
        ...(activeRun ? { runId: activeRun.runId } : {})
      })
      if (!result.ok) {
        showIssues(result.issues)
        return
      }
      setNotice(
        t('Exported {{count}} files to {{path}}.', {
          count: result.value.fileCount,
          path: result.value.exportDirectory
        })
      )
    } catch (exportError) {
      showError(exportError)
    } finally {
      setExporting(false)
    }
  }

  const setVariableValue = (variable: SomaCaseVariable, value: string | number | boolean): void => {
    setVariableEdits((current) => ({
      runId: activeRun?.runId,
      values: {
        ...(current && current.runId === activeRun?.runId ? current.values : variableValues),
        [variable.id]: value
      }
    }))
    setApprovedStepIds([])
  }

  const setStepApproval = (stepId: string, approved: boolean): void => {
    setApprovedStepIds((current) =>
      approved ? [...new Set([...current, stepId])] : current.filter((id) => id !== stepId)
    )
  }

  const primaryRunMode: 'full' | 'incremental' =
    latestPassedRun && changedVariables.length > 0 ? 'incremental' : 'full'
  const primaryRequiredApprovalIds = approvalStepIdsFor(primaryRunMode)
  const fullRequiredApprovalIds = approvalStepIdsFor('full')
  const primaryApprovalsComplete = primaryRequiredApprovalIds.every((stepId) =>
    approvedStepIds.includes(stepId)
  )
  const fullApprovalsComplete = fullRequiredApprovalIds.every((stepId) =>
    approvedStepIds.includes(stepId)
  )

  const latest = runs[0]
  const liveStep =
    liveRun?.steps.find((step) => step.status === 'running') ??
    liveRun?.steps.find((step) => step.status === 'pending')
  const liveCompletedSteps = liveRun?.steps.filter((step) => step.status === 'passed').length ?? 0
  const liveTotalSteps = liveRun?.steps.length ?? entry.workflowSteps?.length ?? 0
  const resultCount =
    workbench?.artifacts.files.filter((file) => file.area === 'results').length ?? 0
  const evidenceCount =
    workbench?.artifacts.files.filter((file) => file.area === 'evidence').length ?? 0

  return (
    <div
      data-testid="case-workbench"
      className="mx-auto w-full max-w-[1500px] px-5 py-5 sm:px-7 lg:px-8"
    >
      <button
        type="button"
        onClick={onBack}
        className="mb-3 inline-flex items-center gap-1.5 rounded-[6px] px-1.5 py-1 text-xs text-text-300 transition-colors hover:bg-bg-100 hover:text-text-000"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {t('Back to case store')}
      </button>

      <header className="flex flex-wrap items-start justify-between gap-4 pb-1">
        <div className="min-w-0 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-300">
            <span className="rounded-[5px] border border-border-300/65 bg-bg-100/45 px-2 py-0.5">
              {entry.domain}
            </span>
            <span>{entry.version}</span>
            {latest ? (
              <span className={`rounded-[5px] border px-2 py-0.5 ${statusTone(latest.status)}`}>
                {latest.status === 'passed'
                  ? t('Last run passed')
                  : latest.status === 'cancelled'
                    ? t('Last run cancelled')
                    : t(`Last run ${latest.status}`)}
              </span>
            ) : null}
          </div>
          <h1 className="mt-1.5 text-[19px] font-semibold leading-6 tracking-[-0.025em] text-text-000">
            {entry.title}
          </h1>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-text-300">{entry.summary}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {running ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-case-action="cancel-run"
              disabled={cancelling}
              onClick={() => void cancelRun()}
            >
              {cancelling ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Square className="size-3.5" aria-hidden="true" />
              )}
              {cancelling ? t('Stopping...') : t('Stop run')}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            data-case-action="run-case"
            disabled={running || withdrawn || !resourcesReady || !primaryApprovalsComplete}
            onClick={() => void runCase(primaryRunMode)}
          >
            {running ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <PlayCircle className="size-3.5" aria-hidden="true" />
            )}
            {withdrawn
              ? t('Run blocked')
              : !resourcesReady
                ? t('Resources not ready')
                : running
                  ? t('Running...')
                  : primaryRunMode === 'incremental'
                    ? `${t('Run affected steps')} (${affectedStepIds.length})`
                    : t('Run case')}
          </Button>
          {primaryRunMode === 'incremental' ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-case-action="full-rerun"
              disabled={running || withdrawn || !resourcesReady || !fullApprovalsComplete}
              onClick={() => void runCase('full')}
            >
              {t('Full rerun')}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={() => void exportProject()}
          >
            {exporting ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-3.5" aria-hidden="true" />
            )}
            {exporting ? t('Exporting...') : t('Export to Codex')}
          </Button>
          {latest?.status === 'passed' ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-case-action="view-research-replay"
              data-replay-available={onViewReplay ? 'true' : 'false'}
              disabled={!onViewReplay}
              aria-label={
                onViewReplay
                  ? t('View replay')
                  : t('No recorded research is available to replay yet.')
              }
              title={
                onViewReplay
                  ? t('Research replay')
                  : t('No recorded research is available to replay yet.')
              }
              onClick={onViewReplay}
            >
              <PlayCircle className="size-3.5" aria-hidden="true" />
              {t('Research replay')}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="outline" onClick={onOpenProject}>
            <FolderOpen className="size-3.5" aria-hidden="true" />
            {t('Open project')}
          </Button>
        </div>
      </header>

      {withdrawn ? (
        <div
          data-case-withdrawn="true"
          className="mt-3 rounded-[8px] border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-800"
        >
          {t(
            'Soma operations withdrew this case. New runs are blocked, but existing files remain readable and exportable.'
          )}
        </div>
      ) : null}

      {error ? (
        <ErrorNotice
          role="alert"
          className="mt-3"
          description={error}
          content={
            errorDetailText ? <DiagnosticDetails detail={errorDetailText} copyable /> : undefined
          }
          primaryButton={{ label: t('Dismiss'), onClick: clearError }}
        />
      ) : null}
      {notice ? (
        <div className="mt-3 rounded-[8px] border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700">
          {notice}
        </div>
      ) : null}

      {running ? (
        <section
          data-testid="case-run-progress"
          className="mt-3 rounded-[10px] border border-sky-500/25 bg-sky-500/[0.04] p-3.5"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <LoaderCircle className="size-4 animate-spin text-sky-700" aria-hidden="true" />
            <h2 className="text-[12px] font-semibold text-text-000">{t('Case run in progress')}</h2>
            {liveTotalSteps > 0 ? (
              <span className="text-xs tabular-nums text-text-300">
                {t('{{completed}} of {{total}} steps complete', {
                  completed: liveCompletedSteps,
                  total: liveTotalSteps
                })}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs leading-5 text-text-200">
            {liveStep
              ? t('Current step: {{step}}', { step: liveStep.id })
              : t('Preparing the run and checking its declared resources…')}
          </p>
          <div
            role="progressbar"
            aria-label={t('Case run progress')}
            aria-valuemin={0}
            aria-valuemax={liveTotalSteps}
            aria-valuenow={liveCompletedSteps}
            className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-sky-500/15"
          >
            <div
              className="h-full rounded-full bg-sky-500 transition-[width] duration-500"
              style={{
                width:
                  liveTotalSteps > 0
                    ? `${Math.round((liveCompletedSteps / liveTotalSteps) * 100)}%`
                    : '18%'
              }}
            />
          </div>
          <p className="mt-2 text-xs leading-4 text-text-300">
            {t(
              'Step status updates live. Results, logs and data-download details refresh after the run finishes.'
            )}
          </p>
        </section>
      ) : null}

      {resourceCheck?.status === 'action-required' ? (
        <section
          data-testid="case-resource-check"
          className="mt-3 rounded-[10px] border border-amber-500/30 bg-amber-500/[0.055] p-3.5"
          aria-label={t('Required resources are not ready')}
        >
          <div className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-[12px] font-semibold text-text-000">
                {t('Required resources are not ready')}
              </h2>
              <p className="mt-1 text-xs leading-5 text-text-300">
                {t(
                  'This case is installed, but it cannot run until every pinned skill, connector and capability is available. Nothing has been executed yet.'
                )}
              </p>
            </div>
          </div>
          <ul className="mt-3 space-y-2">
            {resourceCheck.issues.map((issue) => {
              const displayName = presentResourceName(issue)
              const destination =
                issue.kind === 'skill' || issue.kind === 'specialist'
                  ? 'skills'
                  : issue.kind === 'connector'
                    ? 'connectors'
                    : undefined
              return (
                <li
                  key={`${issue.kind}:${issue.id}:${issue.reason}`}
                  data-case-resource-issue={`${issue.kind}:${issue.id}`}
                  className="flex flex-col gap-1.5 rounded-[8px] border border-amber-500/20 bg-bg-000/80 px-3 py-2 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-text-000">
                      <span className="mr-1.5 rounded bg-amber-500/10 px-1.5 py-0.5 text-xs uppercase tracking-[0.06em] text-amber-800">
                        {t(RESOURCE_KIND_LABELS[issue.kind])}
                      </span>
                      {displayName ? <span className="text-text-100">{displayName}</span> : null}
                    </p>
                    <p className="mt-1 text-xs leading-4 text-text-300 [overflow-wrap:anywhere]">
                      {t(resourceIssueMessage(issue))}
                    </p>
                  </div>
                  {destination ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-case-resource-action={destination}
                      onClick={() => useSomaNavigationStore.getState().setPage(destination)}
                      className="h-7 shrink-0 px-2.5 text-xs"
                    >
                      {destination === 'skills' ? t('Open skills') : t('Open connectors')}
                      <RefreshCw className="size-3" aria-hidden="true" />
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
          <DiagnosticDetails detail={resourceIssueDetail(resourceCheck.issues)} copyable />
        </section>
      ) : null}

      {approvalGatedSteps.length > 0 ? (
        <section
          className="mt-3 rounded-[10px] border border-amber-500/30 bg-amber-500/5 p-3.5"
          aria-label={t('Step approvals')}
          data-case-approvals="required"
        >
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-[12px] font-semibold text-text-000">{t('Step approvals')}</h2>
              <p className="mt-1 text-xs leading-5 text-text-300">
                {t(
                  'Approve each gated step before it can run. Approval is recorded in the execution timeline.'
                )}
              </p>
            </div>
          </div>
          <div className="mt-3 space-y-2">
            {approvalGatedSteps.map((step) => {
              const requiredForPrimaryRun = primaryRequiredApprovalIds.includes(step.id)
              return (
                <label
                  key={step.id}
                  className="flex cursor-pointer items-start gap-2 rounded-[7px] border border-amber-500/20 bg-bg-000/70 px-3 py-2"
                >
                  <input
                    type="checkbox"
                    data-case-approval-step={step.id}
                    checked={approvedStepIds.includes(step.id)}
                    disabled={running}
                    onChange={(event) => setStepApproval(step.id, event.target.checked)}
                    className="mt-0.5 size-4 accent-[var(--primary)]"
                  />
                  <span className="min-w-0">
                    <span className="block font-mono text-xs text-text-000">{step.id}</span>
                    <span className="mt-0.5 block text-xs text-text-300">
                      {requiredForPrimaryRun
                        ? t('Required for this run')
                        : t('Not affected by the current variables')}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
        </section>
      ) : null}

      {(entry.variables ?? []).length > 0 ? (
        <section
          className="mt-3 rounded-[10px] border border-border-300/65 bg-bg-000 p-3.5"
          aria-label={t('Case variables')}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[12px] font-semibold text-text-000">{t('Case variables')}</h2>
              <p className="mt-1 text-xs leading-5 text-text-300">
                {t(
                  'Only steps that depend on changed variables and their downstream steps are rerun.'
                )}
              </p>
            </div>
            <div className="text-right text-xs leading-5 text-text-300">
              <p>
                {t('Changed variables')}: {changedVariables.length}
              </p>
              <p>
                {latestPassedRun
                  ? `${t('Affected steps')}: ${affectedStepIds.length}`
                  : t('No passed base run; the first run executes every step.')}
              </p>
            </div>
          </div>
          <div className="mt-3 grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {(entry.variables ?? []).map((variable) => {
              const value = variableValues[variable.id] ?? variable.defaultValue
              const fieldId = `case-variable-${variable.id}`
              return (
                <label
                  key={variable.id}
                  htmlFor={fieldId}
                  className="block min-w-0 rounded-[8px] border border-border-300/55 bg-bg-100/25 p-3"
                >
                  <span className="block text-xs font-medium text-text-000">{variable.label}</span>
                  <span className="mt-0.5 block text-xs leading-4 text-text-300">
                    {variable.description}
                  </span>
                  {variable.type === 'boolean' ? (
                    <input
                      id={fieldId}
                      type="checkbox"
                      checked={Boolean(value)}
                      disabled={running}
                      onChange={(event) => setVariableValue(variable, event.target.checked)}
                      className="mt-2 size-4 accent-[var(--primary)]"
                    />
                  ) : variable.type === 'enum' ? (
                    <select
                      id={fieldId}
                      value={String(value)}
                      disabled={running}
                      onChange={(event) => setVariableValue(variable, event.target.value)}
                      className="mt-2 h-8 w-full rounded-[6px] border border-border-300/70 bg-bg-000 px-2 text-xs text-text-000 outline-none transition-colors focus:border-primary/55 focus:ring-2 focus:ring-primary/10"
                    >
                      {variable.options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={fieldId}
                      type={variable.type === 'number' ? 'number' : 'text'}
                      value={String(value)}
                      min={variable.type === 'number' ? variable.minimum : variable.minLength}
                      max={variable.type === 'number' ? variable.maximum : variable.maxLength}
                      disabled={running}
                      onChange={(event) =>
                        setVariableValue(
                          variable,
                          variable.type === 'number'
                            ? Number(event.target.value)
                            : event.target.value
                        )
                      }
                      className="mt-2 h-8 w-full rounded-[6px] border border-border-300/70 bg-bg-000 px-2 text-xs text-text-000 outline-none transition-colors focus:border-primary/55 focus:ring-2 focus:ring-primary/10"
                    />
                  )}
                </label>
              )
            })}
          </div>
          {latestPassedRun && changedVariables.length > 0 ? (
            <p className="mt-3 text-xs leading-5 text-text-300">
              {t('Rerun scope: {{steps}}', { steps: affectedStepIds.join(', ') })}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t('Run summary')}>
        {[
          [t('Runs'), String(runs.length)],
          [t('Results'), String(resultCount)],
          [t('Evidence'), String(evidenceCount)],
          [t('Duration'), latest ? formatDuration(latest) : '—']
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-[9px] border border-border-300/65 bg-bg-100/25 px-3 py-2.5"
          >
            <p className="text-xs text-text-300">{label}</p>
            <p className="mt-0.5 text-[15px] font-semibold tracking-[-0.015em] text-text-000">
              {value}
            </p>
          </div>
        ))}
      </section>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-border-300/65 bg-bg-000 px-4 py-5 text-[12px] text-text-200">
          <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden="true" />
          {t('Loading run records...')}
        </div>
      ) : (
        <div className="mt-3 grid gap-3 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="min-w-0">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-text-300">
                {t('Run history')}
              </h2>
              <button
                type="button"
                onClick={() => void loadWorkbench()}
                className="grid size-7 place-items-center rounded-md text-text-300 hover:bg-bg-300 hover:text-text-000"
                aria-label={t('Refresh run history')}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
              </button>
            </div>
            {runs.length === 0 ? (
              <div className="mt-2 rounded-[9px] border border-dashed border-border-300/75 bg-bg-100/20 px-3 py-4 text-xs leading-5 text-text-300">
                {t(
                  'No run has been recorded for this case. Run it to create the first real timeline.'
                )}
              </div>
            ) : (
              <div className="mt-2 space-y-1.5">
                {runs.map((run, index) => (
                  <button
                    type="button"
                    key={run.runId}
                    data-run-id={run.runId}
                    onClick={() => {
                      setActiveRunId(run.runId)
                      setPreview(undefined)
                    }}
                    className={`w-full rounded-[9px] border px-3 py-2.5 text-left transition-colors ${
                      activeRun?.runId === run.runId
                        ? 'border-primary/35 bg-primary/[0.045]'
                        : 'border-border-300/65 bg-bg-000 hover:border-border-200 hover:bg-bg-100/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-text-300">
                        {t('Run {{number}}', { number: index + 1 })}
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-xs ${statusTone(run.status)}`}
                      >
                        {t(run.status)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-text-100">{formatDateTime(run.startedAt)}</p>
                    <p className="mt-0.5 text-xs text-text-300">
                      {run.steps.length} {t('steps')} · {formatDuration(run)}
                    </p>
                  </button>
                ))}
              </div>
            )}
            {workbench?.invalidRuns.length ? (
              <p className="mt-2 px-1 text-xs leading-5 text-amber-700">
                {t('{{count}} malformed run records were ignored.', {
                  count: workbench.invalidRuns.length
                })}
              </p>
            ) : null}
          </aside>

          <main className="min-w-0 space-y-3">
            <section className="rounded-[10px] border border-border-300/65 bg-bg-000 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[12px] font-semibold text-text-000">
                  {t('Execution timeline')}
                </h2>
                {activeRun ? (
                  <span className="text-xs text-text-300">
                    {formatDateTime(activeRun.startedAt)}
                  </span>
                ) : null}
              </div>
              {!activeRun ? (
                <div className="mt-3 flex items-center gap-2 rounded-[7px] border border-dashed border-border-300/65 bg-bg-100/20 px-3 py-3 text-xs leading-5 text-text-300">
                  <Terminal className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                  {t('No real execution record yet.')}
                </div>
              ) : (
                <ol className="mt-3 space-y-1.5">
                  {activeRun.steps.map((step) => (
                    <li
                      key={step.id}
                      className="grid grid-cols-[12px_minmax(0,1fr)] gap-2 rounded-[7px] border border-border-300/55 bg-bg-100/20 px-3 py-2"
                    >
                      <span
                        className={`mt-1.5 size-2 rounded-full ${stepTone(step.status)}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-text-000">{step.id}</span>
                          <span className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-text-300">
                            {step.approvedAt ? (
                              <span
                                title={formatDateTime(step.approvedAt)}
                                data-step-approved={step.id}
                                className="rounded-full border border-amber-500/30 bg-amber-500/5 px-1.5 py-0.5 text-amber-700"
                              >
                                {t('Approved')}
                              </span>
                            ) : null}
                            {step.reusedFromRunId ? (
                              <span className="rounded-full border border-sky-500/30 bg-sky-500/5 px-1.5 py-0.5 text-sky-700">
                                {t('Reused')}
                              </span>
                            ) : null}
                            <span>
                              {t(step.status)} · {t(step.validation)}
                            </span>
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-text-300">
                          {step.outputs.length} {t('outputs')}
                          {step.exitCode !== undefined
                            ? ` · ${t('exit {{code}}', { code: step.exitCode })}`
                            : ''}
                          {step.completedAt ? ` · ${formatDateTime(step.completedAt)}` : ''}
                        </p>
                        {step.message ? (
                          <p className="mt-1 break-words text-xs leading-5 text-destructive">
                            {step.message}
                          </p>
                        ) : null}
                        {step.reusedFromRunId ? (
                          <p className="mt-1 font-mono text-xs leading-5 text-text-300">
                            {t('Reused from run {{run}}', {
                              run: step.reusedFromRunId.slice(0, 8)
                            })}
                          </p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {(['stdout', 'stderr'] as const).map((stream) => (
                              <button
                                type="button"
                                key={stream}
                                disabled={busyFile === `${activeRun.runId}:${step.id}:${stream}`}
                                onClick={() => void openLog(step.id, stream)}
                                className="inline-flex items-center gap-1 rounded-md border border-border-300/70 px-1.5 py-0.5 text-xs text-text-200 hover:bg-bg-300 hover:text-text-000 disabled:opacity-50"
                              >
                                <Terminal className="size-3" aria-hidden="true" />
                                {stream}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="rounded-[10px] border border-border-300/65 bg-bg-000 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[12px] font-semibold text-text-000">
                  {t('Results and evidence')}
                </h2>
                <div
                  className="flex flex-wrap gap-0.5 rounded-[7px] border border-border-300/55 bg-bg-100/45 p-0.5"
                  role="group"
                  aria-label={t('Filter artifacts')}
                >
                  {AREA_FILTERS.map((area) => (
                    <button
                      type="button"
                      key={area}
                      onClick={() => setAreaFilter(area)}
                      className={`rounded-[5px] px-2 py-1 text-xs transition-colors ${
                        areaFilter === area
                          ? 'bg-bg-000 text-text-000 shadow-[0_1px_2px_rgb(15_23_42/0.08)]'
                          : 'text-text-300 hover:text-text-000'
                      }`}
                    >
                      {area === 'all' ? t('All') : t(areaLabel(area))}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(220px,0.72fr)_minmax(0,1.28fr)]">
                <div className="min-w-0">
                  {visibleFiles.length === 0 ? (
                    <p className="rounded-[7px] border border-dashed border-border-300/70 bg-bg-100/20 px-3 py-4 text-xs leading-5 text-text-300">
                      {t('No files in this category. Nothing is fabricated to fill the panel.')}
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {visibleFiles.map((file) => (
                        <button
                          type="button"
                          key={file.projectPath}
                          data-artifact-path={file.projectPath}
                          disabled={
                            (!hasInlinePreview(file) && !canOpenInSystem(file)) ||
                            busyFile === file.projectPath
                          }
                          onClick={() => void openFile(file)}
                          className="flex w-full items-start gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-bg-100 disabled:cursor-default disabled:opacity-55"
                        >
                          {busyFile === file.projectPath ? (
                            <LoaderCircle
                              className="mt-0.5 size-3.5 shrink-0 animate-spin text-primary"
                              aria-hidden="true"
                            />
                          ) : file.mediaType.startsWith('image/') ? (
                            <FileImage
                              className="mt-0.5 size-3.5 shrink-0 text-text-300"
                              aria-hidden="true"
                            />
                          ) : (
                            <FileText
                              className="mt-0.5 size-3.5 shrink-0 text-text-300"
                              aria-hidden="true"
                            />
                          )}
                          <span className="min-w-0">
                            <span
                              className="block truncate text-xs text-text-000"
                              title={file.projectPath}
                            >
                              {file.path}
                            </span>
                            <span className="mt-0.5 block text-xs text-text-300">
                              {t(areaLabel(file.area))} · {formatBytes(file.bytes)}
                              {!file.textReadable && canOpenInSystem(file)
                                ? ` · ${t('Open file')}`
                                : !hasInlinePreview(file)
                                  ? ` · ${t('preview unavailable')}`
                                  : ''}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="min-w-0 overflow-hidden rounded-[8px] border border-border-300/60 bg-bg-100/35">
                  {preview ? (
                    <>
                      <div className="flex items-center justify-between gap-2 border-b border-border-300/60 px-3 py-2">
                        <span
                          className="min-w-0 truncate text-xs font-medium text-text-000"
                          title={preview.label}
                        >
                          {preview.label}
                        </span>
                        <span className="shrink-0 text-xs text-text-300">{preview.meta}</span>
                      </div>
                      {preview.kind === 'text' ? (
                        <pre className="max-h-[360px] overflow-auto whitespace-pre-wrap break-words px-3 py-3 font-mono text-xs leading-5 text-text-100">
                          {preview.content}
                        </pre>
                      ) : (
                        <img
                          src={preview.dataUrl}
                          alt={preview.label}
                          className="max-h-[360px] w-full object-contain p-3"
                        />
                      )}
                    </>
                  ) : (
                    <div className="grid min-h-40 place-items-center px-4 py-6 text-center">
                      <div>
                        <ShieldCheck
                          className="mx-auto size-5 text-text-300"
                          strokeWidth={1.7}
                          aria-hidden="true"
                        />
                        <p className="mt-2 text-xs leading-5 text-text-300">
                          {t(
                            'Select a real result, evidence file, or step log to inspect it here.'
                          )}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {workbench?.artifacts.skipped.length ? (
                <p className="mt-2 text-xs leading-5 text-amber-700">
                  {t('{{count}} hidden or unsupported entries were skipped by the reader.', {
                    count: workbench.artifacts.skipped.length
                  })}
                </p>
              ) : null}
            </section>
          </main>
        </div>
      )}
    </div>
  )
}
