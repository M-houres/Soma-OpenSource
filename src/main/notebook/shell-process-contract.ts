import type { NotebookExecutionRecovery } from '../../shared/execution-recovery'
import type { NotebookStopFailure } from '../../shared/notebook-execution-error'
import type { GrantedLocalRoot } from '../../shared/local-fs'
import type {
  NotebookResourceUsage,
  NotebookRunProvenanceContext,
  ShellRuntimeBinding
} from '../../shared/notebook'

export type NotebookShellResult = {
  stdout: string
  stderr: string
  exitCode: number | null
  cwd?: string
  cwdBefore?: string
  truncated?: boolean
  cancelled?: boolean
  // Runtime-private cleanup evidence. Public adapters project only the legacy result fields.
  ownedTreeReaped?: boolean
  stopFailure?: NotebookStopFailure
  stopIdentity?: object
  temporaryCleanupId?: string
  runtimeStatus?: 'unavailable'
  recovery?: NotebookExecutionRecovery
  errorCode?:
    'shell-runtime-unavailable' | 'shell-cleanup-incomplete' | 'shell-network-transport-unsupported'
  resourceUsage?: NotebookResourceUsage
}

export type NotebookShellProcessRequest = {
  laneKey?: string
  runId?: string
  command: string
  cwd: string
  handoffDir: string
  runtimeRoot: string
  notebookSessionRoot?: string
  inputRoot?: string
  protectedDirs?: readonly string[]
  environment?: NodeJS.ProcessEnv
  executionReference?: string
  provenanceContext?: NotebookRunProvenanceContext
  sessionId: string
  projectId: string
  timeoutMs?: number
  signal?: AbortSignal
  runtimeBinding?: ShellRuntimeBinding
  grantedRoots?: readonly GrantedLocalRoot[]
}
