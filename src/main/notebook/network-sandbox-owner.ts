import {
  NotebookNetworkSandbox,
  type NotebookNetworkDestinationDecision
} from '@aipoch/notebook-network-sandbox'
import { readDurableJsonFile, writeDurableJsonFile } from '@aipoch/durable-files'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, type Stats } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile
} from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import { assertProcessTreeSupport } from '../process-tree'
import { WindowsNotebookRuntimeManager } from './windows-runtime-manager'
import {
  configureWindowsNotebookRuntime,
  type WindowsNotebookRuntime
} from './windows-notebook-runtime'
import { probeWindowsRuntimeComponent } from './windows-runtime-probe'
import type { NotebookRunProvenanceContext, ShellRuntimeBinding } from '../../shared/notebook'

import {
  type NotebookNetworkSettings,
  type NotebookPendingNetworkApproval
} from '../../shared/notebook-network-settings'
import {
  buildNotebookNetworkPolicy,
  destinationGrantAllows,
  formatNetworkHostname,
  notebookNetworkSettingsAllowDomain,
  normalizeNetworkHostname,
  normalizeNotebookNetworkSettings,
  requiresNetworkDestinationGrant,
  sanitizeNotebookNetworkCommandSummary,
  validateCustomAllowedDomain,
  type NotebookNetworkStatus,
  type NotebookNetworkStatusReason
} from '../../shared/notebook-network'
import { NotebookRuntimeAccessCancelledError } from './process-sandbox'
import { DEFAULT_TTL_MS, NotebookNetworkApprovalStore } from './network-approval-store'
import {
  DEFAULT_DNS_EVIDENCE_MAX_ENTRIES,
  DEFAULT_DNS_EVIDENCE_TTL_MS,
  NotebookNetworkDnsEvidenceStore,
  type NotebookNetworkDnsEvidenceRecord
} from './network-dns-evidence-store'
import { isMigrationInProgress, withDataRootWrite } from '../storage/migration-state'
import type {
  NotebookProcessSandbox,
  NotebookHostNetworkAccessRequest,
  NotebookRuntimeAccessAdmission,
  NotebookNetworkAccessDecisionRequest,
  NotebookNetworkAccessDecisionResult,
  NotebookSandboxCleanupReason,
  NotebookSandboxCleanupResult,
  NotebookSandboxProcessOutcome,
  NotebookSandboxTarget,
  NotebookSandboxedSpawn,
  NotebookSandboxInvocation
} from './process-sandbox'
import { startDiagnosticOperation } from '@aipoch/diagnostics/node'
import { createLogger, diagnosticErrorFields, type Logger } from '@aipoch/diagnostics/node'
import {
  buildNotebookKernelEnvironment,
  normalizeRProcessLocale,
  environmentPathRoots,
  notebookTrustBundleEnvironment
} from '@aipoch/environment'
import {
  notebookTrustBundleStatus,
  resolveNotebookTrustBundle,
  type NotebookTrustBundle,
  type NotebookTrustBundleStatus
} from './trust-bundle'
import type { GrantedLocalRoot } from '../../shared/local-fs'
import { kernelExecutableReadRoot } from './kernel-executor'
import { windowsCondaPrefixForR } from '@aipoch/environment'
import { rKernelProtocolProbe } from '@aipoch/environment'
import { runtimeChildProcessErrorFields } from '@aipoch/diagnostics/node'
import {
  condaActivatedPath,
  DEFAULT_R_ENV,
  envPrefix,
  legacyDefaultEnvPrefix
} from '@aipoch/environment'

export type NotebookNetworkDecision =
  'deny' | 'allowOnce' | 'allowProject' | 'alwaysAllow' | 'unavailable'

type NotebookNetworkDecisionRequest = Readonly<{
  sessionId: string
  projectId: string
  hostname: string
  port?: number
  protocol?: 'http' | 'https'
  runtime?: NotebookSandboxInvocation['runtime']
  commandSummary?: string
  reason?: string
  allowOnce: boolean
  signal: AbortSignal
}>

type PendingCommandCleanup = Readonly<{
  target: NotebookSandboxTarget
  retry: () => Promise<NotebookSandboxCleanupResult>
}>

const sameCleanupDomain = (left: NotebookSandboxTarget, right: NotebookSandboxTarget): boolean => {
  if (left.kind !== right.kind) return false
  if (left.kind === 'native') return true
  return right.kind === 'wsl2' && left.distro === right.distro && left.user === right.user
}

const cleanupComplete = (result: NotebookSandboxCleanupResult): boolean =>
  result.processesTerminated && result.networkClosed && result.temporaryResourcesRemoved

// A required runtime root can fail before the contained probe starts when Windows refuses the
// AppContainer ACL grant. That is the point at which the interactive elevated repair is needed.
// Keep this narrow: cleanup failures and arbitrary child-process errors must remain fail-closed.
const isWindowsRuntimeAccessPermissionError = (error: unknown): boolean => {
  const seen = new Set<unknown>()
  let current: unknown = error
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current)
    const message = current.message.toLowerCase()
    if (
      message.includes('grant appcontainer access') &&
      /\bwindows_acl_access_denied:\s/i.test(message)
    )
      return true
    current = current.cause
  }
  return false
}

const WINDOWS_PROBE_DIRECTORY_LOCK_CODES = new Set([
  'EBUSY',
  'EPERM',
  'EACCES',
  'ENOTEMPTY',
  'EAGAIN',
  'EMFILE',
  'ENFILE'
])

const removeDirectoryAfterWindowsProbeLock = async (path: string): Promise<void> => {
  let lastError: unknown
  for (let attempt = 0; attempt < 16; attempt++) {
    try {
      await rm(path, { recursive: true, force: true })
      return
    } catch (error) {
      lastError = error
      const code = (error as NodeJS.ErrnoException).code
      if (!code || !WINDOWS_PROBE_DIRECTORY_LOCK_CODES.has(code)) throw error
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)))
    }
  }
  throw lastError
}

const statusLogFields = (status: NotebookNetworkStatus): Record<string, unknown> => {
  switch (status.kind) {
    case 'ready':
      return { kind: status.kind, warningCount: status.warnings.length, warnings: status.warnings }
    case 'setupRequired':
      return {
        kind: status.kind,
        platform: status.platform,
        reasonCount: status.reasons.length,
        reasons: status.reasons
      }
    case 'unsupported':
      return { kind: status.kind, platform: status.platform }
    case 'error':
      return { kind: status.kind, reason: status.reason }
    default:
      return { kind: status.kind }
  }
}

const statusLogLevel = (status: NotebookNetworkStatus): 'error' | 'info' | 'warn' => {
  if (status.kind === 'error') return 'error'
  if (status.kind === 'ready') return 'info'
  return 'warn'
}

type NotebookCommandRuntime = NotebookSandboxInvocation['runtime']

type BlockedCommandContext = Readonly<{
  executionReference?: string
  provenanceContext?: NotebookRunProvenanceContext
}>

type BlockedCommandRecord = {
  commands: Map<string, BlockedCommandContext>
  port?: number
  protocol?: 'http' | 'https'
}

type InFlightNetworkDecision = {
  controller: AbortController
  waiters: Set<symbol>
  promise: Promise<NotebookNetworkDecision>
}

const destinationGrantKey = (hostname: string, port: number, protocol: 'http' | 'https'): string =>
  `${protocol}://${formatNetworkHostname(hostname)}:${port}`

const blockedDestinationKey = (sessionId: string, hostname: string): string =>
  `${sessionId}\0${hostname}`

const notebookCommandFingerprint = (runtime: NotebookCommandRuntime, commandText: string): string =>
  createHash('sha256').update(`notebook-command-v1\0${runtime}\0${commandText}`).digest('hex')

const approvalProvenanceMatches = (
  approval: Pick<
    NotebookPendingNetworkApproval,
    'agentFrameId' | 'messageBranchId' | 'promptMessageId'
  >,
  provenance: NotebookRunProvenanceContext | undefined
): boolean => {
  for (const field of ['agentFrameId', 'messageBranchId', 'promptMessageId'] as const) {
    const expected = approval[field]
    if (expected !== undefined && provenance?.[field] !== expected) return false
  }
  return true
}

type NotebookNetworkSandboxOwnerOptions = Readonly<{
  configRoot?: string
  windowsRuntimeRoot?: string
  packaged?: boolean
  resourceRoot: string
  allowRuntimeAccessPrompt?: boolean
  getSettings: () => Promise<NotebookNetworkSettings | undefined>
  hasFullAccess?: (sessionId: string) => boolean
  subscribeFullAccess?: (sessionId: string, listener: (allowed: boolean) => void) => () => void
  persistAlwaysAllow: (hostname: string) => Promise<NotebookNetworkSettings>
  persistDestinationGrant?: (request: {
    hostname: string
    port: number
    protocol: 'http' | 'https'
    scope?: 'project' | 'global'
    projectId: string
    sessionId: string
    approvedAddresses?: readonly string[]
  }) => Promise<NotebookNetworkSettings>
  requestDecision: (request: NotebookNetworkDecisionRequest) => Promise<NotebookNetworkDecision>
  getParentProxy?: () => Promise<
    Readonly<{ http?: string; https?: string; noProxy?: string }> | undefined
  >
  getCaBundlePath?: () => Promise<string | undefined>
  getGrantedLocalRoots?: () => Promise<readonly GrantedLocalRoot[]>
  platform?: NodeJS.Platform
  logger?: Logger
  temporaryRoot?: string
  networkApprovalStorePath?: string
  networkApprovalTtlMs?: number
  networkDnsEvidenceStorePath?: string
  networkDnsEvidenceTtlMs?: number
  networkDnsEvidenceMaxEntries?: number
  now?: () => number
}>

type CommandFileIdentity = Pick<Stats, 'dev' | 'ino' | 'birthtimeMs'>

type ConfirmedShellFileCleanup = {
  parent: CommandFileIdentity
  root?: CommandFileIdentity
  receipt?: CommandFileIdentity
  content?: string
}

type PersistedConfirmedShellFileCleanup = ConfirmedShellFileCleanup & {
  projectId: string
  sessionId: string
}

type RetainedCommandRoot = ConfirmedShellFileCleanup & {
  debt: boolean
  blocked: boolean
  preparationCleanupReady: boolean
  recovered: boolean
}

const commandFileIdentity = ({ dev, ino, birthtimeMs }: Stats): CommandFileIdentity => ({
  dev,
  ino,
  birthtimeMs
})

const sameFileIdentity = (left: CommandFileIdentity, right: CommandFileIdentity): boolean =>
  left.dev === right.dev && left.ino === right.ino && left.birthtimeMs === right.birthtimeMs

const COMMAND_TEMP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u

const statCommandFile = (path: string): Promise<Stats | undefined> =>
  lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })

const isCommandFileIdentity = (value: unknown): value is CommandFileIdentity =>
  typeof value === 'object' &&
  value !== null &&
  'dev' in value &&
  Number.isFinite(value.dev) &&
  'ino' in value &&
  Number.isFinite(value.ino) &&
  'birthtimeMs' in value &&
  Number.isFinite(value.birthtimeMs)

const completedPreparationCleanupCause = (error: unknown): unknown | undefined => {
  if (
    !(error instanceof Error) ||
    error.name !== 'NotebookSandboxPreparationError' ||
    !('cleanupComplete' in error) ||
    error.cleanupComplete !== true
  ) {
    return undefined
  }
  return error.cause ?? error
}

const quotePosix = (value: string): string => `'${value.replaceAll("'", `'"'"'`)}'`
const quotePowerShell = (value: string): string => `'${value.replaceAll("'", "''")}'`

const protectedWriteRoots = (readWriteRoots: readonly string[]): string[] =>
  [
    join(homedir(), '.bash_profile'),
    join(homedir(), '.bashrc'),
    join(homedir(), '.profile'),
    join(homedir(), '.zprofile'),
    join(homedir(), '.zshrc'),
    join(homedir(), '.gitconfig'),
    join(homedir(), '.ssh'),
    join(homedir(), '.aws'),
    join(homedir(), '.config', 'git'),
    ...readWriteRoots.map((root) => join(root, '.git'))
  ].filter(existsSync)

const authorityWriteDenyRoots = (configRoot: string | undefined): string[] =>
  configRoot ? [join(configRoot, 'notebook-file-cleanup')] : []

const dependencyReason = (message: string): NotebookNetworkStatusReason => {
  if (message.includes('bubblewrap')) return 'linuxBubblewrapMissing'
  if (message.includes('Seatbelt')) return 'macSeatbeltUnavailable'
  if (message.includes('host not executable')) return 'windowsHostMissing'
  if (message.includes('gateway port')) return 'windowsGatewayPortUnavailable'
  if (message.includes('profile is not installed')) return 'windowsProfileMissing'
  if (message.includes('loopback access is not installed')) return 'windowsLoopbackMissing'
  if (message.includes('loopback network fence is not installed'))
    return 'windowsNetworkFenceMissing'
  if (message.includes('ownership')) return 'windowsOwnershipMissing'
  return 'runtimeFailure'
}

const presentStatus = (
  status: Awaited<ReturnType<NotebookNetworkSandbox['status']>>
): NotebookNetworkStatus => {
  if (status.kind === 'ready') {
    return { kind: 'ready', warnings: status.warnings.map(dependencyReason) }
  }
  if (status.kind === 'setupRequired') {
    return {
      kind: 'setupRequired',
      platform: status.platform,
      reasons: status.reasons.map(dependencyReason)
    }
  }
  if (status.kind === 'error') return { kind: 'error', reason: 'runtimeFailure' }
  return status
}

const commandLine = (
  invocation: Pick<NotebookSandboxInvocation, 'executable' | 'args'>,
  platform: NodeJS.Platform
): string => {
  const quote = platform === 'win32' ? quotePowerShell : quotePosix
  const serialized = [invocation.executable, ...invocation.args].map(quote).join(' ')
  return platform === 'win32' ? `& ${serialized}` : serialized
}

class NotebookNetworkSandboxOwner implements NotebookProcessSandbox {
  private sandbox: NotebookNetworkSandbox | undefined
  private initializePromise: Promise<void> | undefined
  private initialized = false
  private settings: NotebookNetworkSettings | undefined
  private trustBundle: NotebookTrustBundle | undefined
  private readonly approvalStore: NotebookNetworkApprovalStore
  private readonly dnsEvidenceStore: NotebookNetworkDnsEvidenceStore
  private readonly now: () => number
  private readonly approvalTtlMs: number
  private readonly inFlightNetworkDecisions = new Map<string, InFlightNetworkDecision>()
  private readonly blockedDestinationCommands = new Map<
    string,
    Map<NotebookCommandRuntime, BlockedCommandRecord>
  >()
  private readonly pendingTemporaryRoots = new Map<string, string>()
  private readonly retainedCommandRoots = new Map<string, RetainedCommandRoot>()
  private commandCreationQueue: Promise<void> = Promise.resolve()
  private commandRootsScanned = false
  private commandParentIdentity: Stats | undefined
  private readonly pendingCommandCleanups = new Set<PendingCommandCleanup>()
  private readonly platform: NodeJS.Platform
  private readonly log: Logger
  private lastStatusSignature: string | undefined
  private runtimeAccessQueue: Promise<void> = Promise.resolve()
  private runtimeAccessRevision = 0
  private pendingRuntimeAccessChanges = 0
  private readonly cancelledRuntimeAccess = new Set<string>()
  private readonly windowsRuntime?: WindowsNotebookRuntimeManager
  private readonly releaseWindowsRuntime?: () => void
  private preparingWindowsRuntime = false
  private windowsSetupController?: AbortController
  private windowsSetupCancelled = false
  private windowsSetupFailure?: WindowsNotebookRuntimeManager['failure']

  constructor(private readonly options: NotebookNetworkSandboxOwnerOptions) {
    this.platform = options.platform ?? process.platform
    this.log = options.logger ?? createLogger('notebook:network-sandbox')
    this.now = options.now ?? Date.now
    this.approvalTtlMs = options.networkApprovalTtlMs ?? DEFAULT_TTL_MS
    this.approvalStore = new NotebookNetworkApprovalStore({
      ...(options.networkApprovalStorePath ? { path: options.networkApprovalStorePath } : {}),
      now: this.now,
      ttlMs: this.approvalTtlMs
    })
    this.dnsEvidenceStore = new NotebookNetworkDnsEvidenceStore({
      ...(options.networkDnsEvidenceStorePath ? { path: options.networkDnsEvidenceStorePath } : {}),
      now: this.now,
      ttlMs: options.networkDnsEvidenceTtlMs ?? DEFAULT_DNS_EVIDENCE_TTL_MS,
      maxEntries: options.networkDnsEvidenceMaxEntries ?? DEFAULT_DNS_EVIDENCE_MAX_ENTRIES
    })
    if (this.platform === 'win32' && options.windowsRuntimeRoot) {
      this.windowsRuntime = new WindowsNotebookRuntimeManager(
        options.windowsRuntimeRoot,
        (selection, signal) =>
          probeWindowsRuntimeComponent(
            selection,
            (request) => this.prepare(request),
            signal,
            (message) => this.log.warn(message)
          )
      )
      this.releaseWindowsRuntime = configureWindowsNotebookRuntime(() => this.windowsRuntime!.get())
    }
  }

  async windowsProtectionConfigured(): Promise<boolean> {
    return this.platform === 'win32' && this.getOrCreateSandbox().isWindowsProtectionConfigured()
  }

  async windowsProtectionReady(): Promise<boolean> {
    if (!(await this.windowsProtectionConfigured())) return false
    if ((await this.getOrCreateSandbox().status('win32')).kind !== 'ready')
      throw new Error('Prepare Notebook protection in Settings before protected execution.')
    if (this.windowsRuntime) await this.windowsRuntime.prepare(false)
    return true
  }

  async resolveWindowsRuntime(request: {
    runtime: 'repl' | 'bash'
    binding?: ShellRuntimeBinding
    signal?: AbortSignal
  }): Promise<WindowsNotebookRuntime | null | undefined> {
    if (!this.windowsRuntime) return undefined
    const protectedMode = await this.windowsProtectionConfigured()
    if (
      request.binding?.kind === 'powershell' &&
      request.binding.version !== (protectedMode ? '7.6' : '5.1')
    ) {
      throw new Error(
        'Notebook protection changed. Retry in the same conversation after the Shell capability refresh completes.'
      )
    }
    if (!protectedMode) return null
    // Executing a cell never starts a download. Setup is the only download-authorized entry point.
    return this.windowsRuntime.prepare(false, request.signal)
  }

  async status(): Promise<NotebookNetworkStatus> {
    if (this.windowsSetupController || this.preparingWindowsRuntime)
      return this.recordStatus({
        kind: 'checking',
        runtimePreparation: this.windowsRuntime?.progress
      })
    if (this.initializePromise) return this.recordStatus({ kind: 'checking' })
    try {
      await resolveNotebookTrustBundle(await this.options.getCaBundlePath?.())
    } catch (error) {
      return this.recordStatus(
        { kind: 'error', reason: 'trustBundleInvalid' },
        diagnosticErrorFields(error)
      )
    }
    try {
      assertProcessTreeSupport(this.platform)
      const status = presentStatus(await this.getOrCreateSandbox().status(this.platform))
      if (
        this.windowsRuntime &&
        status.kind === 'setupRequired' &&
        (await this.windowsProtectionConfigured())
      ) {
        return this.recordStatus({ kind: 'error', reason: status.reasons[0] ?? 'runtimeFailure' })
      }
      if (status.kind === 'ready' && this.windowsRuntime) {
        try {
          this.windowsRuntime.get()
        } catch {
          try {
            await this.windowsRuntime.prepare(false)
          } catch {
            return this.recordStatus({
              kind: 'error',
              reason: 'runtimeFailure'
            })
          }
        }
      }
      return this.recordStatus(status)
    } catch (error) {
      return this.recordStatus(
        { kind: 'error', reason: 'runtimeFailure' },
        diagnosticErrorFields(error)
      )
    }
  }

  async initialize(): Promise<void> {
    if (this.initialized) return
    if (this.initializePromise) return this.initializePromise
    this.initializePromise = this.initializeInternal()
    try {
      await this.initializePromise
    } finally {
      this.initializePromise = undefined
    }
  }

  async wrap(invocation: NotebookSandboxInvocation): Promise<NotebookSandboxedSpawn> {
    if (
      this.windowsRuntime &&
      invocation.target?.kind !== 'wsl2' &&
      (await this.windowsProtectionConfigured())
    ) {
      if (invocation.runtime === 'bash' || invocation.runtime === 'repl') {
        const runtime = this.windowsRuntime.get()
        const expected = invocation.runtime === 'bash' ? runtime.powershell : runtime.node
        if (invocation.executable.toLowerCase() !== expected.toLowerCase()) {
          throw new Error(
            'The selected interpreter does not match the prepared protected runtime. Prepare protection in Settings, then retry after the Shell capability refresh.'
          )
        }
      }
    }
    try {
      return await this.prepare(invocation)
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'NotebookSandboxPreparationCleanupError' ||
          error.message === 'SHELL_CLEANUP_INCOMPLETE: Retained command cleanup is unverified.' ||
          error.message ===
            'SHELL_CLEANUP_INCOMPLETE: Previous shell cleanup could not be reconciled.')
      ) {
        const target = invocation.target ?? { kind: 'native' as const }
        // Retain only the original cleanup capabilities. Admission of another command is not
        // proof that these resources were reaped (notably on macOS).
        const pending = [...this.pendingCommandCleanups].filter((cleanup) =>
          sameCleanupDomain(cleanup.target, target)
        )
        if (pending.length > 0) {
          Object.assign(error, {
            retryCleanup: async (): Promise<boolean> => {
              const results = await Promise.all(pending.map((cleanup) => cleanup.retry()))
              if (!results.every(cleanupComplete)) return false
              await this.reconcilePendingCommandCleanups(target)
              return true
            }
          })
        }
      }
      throw error
    }
  }

  private async prepare(invocation: NotebookSandboxInvocation): Promise<NotebookSandboxedSpawn> {
    const preparationStartedAt = performance.now()
    assertProcessTreeSupport(this.platform)
    const runtimeAccessRevision = this.runtimeAccessRevision
    await this.initialize()
    const target = invocation.target ?? { kind: 'native' as const }
    await this.reconcilePendingCommandCleanups(target)
    if (
      !(await this.retryConfirmedShellFileCleanups({
        projectId: invocation.projectId,
        sessionId: invocation.sessionId
      }))
    ) {
      throw new Error(
        'SHELL_CLEANUP_INCOMPLETE: Previous Notebook file cleanup could not be verified.'
      )
    }
    await this.updateTrustBundle()
    const grantedRoots = (await this.options.getGrantedLocalRoots?.()) ?? []
    const { commandTempRoot, receipt, retained } = await this.createCommandTemporaryRoot(target)
    this.pendingTemporaryRoots.set(commandTempRoot, receipt)
    const env = {
      ...invocation.env,
      ...notebookTrustBundleEnvironment(this.trustBundle?.path),
      TMPDIR: commandTempRoot,
      TEMP: commandTempRoot,
      TMP: commandTempRoot
    }
    let activeExecutionGrants: ReadonlySet<string> = new Set()
    let unsubscribeFullAccess: (() => void) | undefined
    let executionActive = false
    let activeCommandText = invocation.commandText
    const allowedNetworkHosts = new Set(
      (invocation.allowedNetworkHosts ?? []).flatMap((host) => {
        const normalized = validateCustomAllowedDomain(host)
        return normalized.ok ? [normalized.hostname] : []
      })
    )
    let wrapped: Awaited<ReturnType<NotebookNetworkSandbox['wrap']>> | undefined
    try {
      wrapped = await this.sandbox!.wrap({
        target,
        command: commandLine(
          invocation,
          invocation.target?.kind === 'wsl2' ? 'linux' : this.platform
        ),
        ...(this.platform === 'win32' && invocation.target?.kind !== 'wsl2'
          ? { executable: invocation.executable, args: invocation.args }
          : {}),
        ...(invocation.electronAsNode ? { electronAsNode: true } : {}),
        windowsProtectionRequired: invocation.windowsProtectionRequired,
        windowsRuntimeAccessRequired: invocation.windowsRuntimeAccessRequired,
        cwd: invocation.cwd,
        env,
        ...(invocation.pathEnvironment ? { pathEnvironment: invocation.pathEnvironment } : {}),
        ...(invocation.localRpcSocketPath
          ? { localRpcSocketPath: invocation.localRpcSocketPath }
          : {}),
        ...(invocation.inheritedFileDescriptorCount
          ? { inheritedFileDescriptorCount: invocation.inheritedFileDescriptorCount }
          : {}),
        ...(invocation.superviseProcessTree ? { superviseProcessTree: true } : {}),
        ...(invocation.windowsShellControlPipe
          ? { windowsShellControlPipe: invocation.windowsShellControlPipe }
          : {}),
        filesystem: {
          privateRoot: homedir(),
          readOnlyRoots: [
            ...invocation.filesystem.readOnlyRoots,
            ...(invocation.target?.kind === 'wsl2' || this.platform === 'win32'
              ? []
              : environmentPathRoots(env, this.platform)),
            ...grantedRoots.map((root) => root.path),
            ...(this.trustBundle ? [this.trustBundle.path] : [])
          ],
          ...(this.platform === 'win32' && invocation.target?.kind !== 'wsl2'
            ? {
                optionalReadOnlyRoots: [
                  ...(invocation.filesystem.optionalReadOnlyRoots ?? []),
                  ...environmentPathRoots(env, this.platform)
                ]
              }
            : {}),
          readWriteRoots: [
            ...invocation.filesystem.readWriteRoots,
            commandTempRoot,
            ...grantedRoots.filter((root) => root.access === 'rw').map((root) => root.path)
          ],
          deniedReadRoots: invocation.filesystem.deniedReadRoots,
          deniedWriteRoots: [
            ...invocation.filesystem.deniedWriteRoots,
            ...protectedWriteRoots([
              ...invocation.filesystem.readWriteRoots,
              ...grantedRoots.filter((root) => root.access === 'rw').map((root) => root.path)
            ]),
            ...authorityWriteDenyRoots(this.options.configRoot),
            ...(this.trustBundle ? [this.trustBundle.path] : [])
          ]
        },
        ...(invocation.signal ? { signal: invocation.signal } : {}),
        onNetworkAccessRequest: (request) =>
          this.isCommandGrantAllowed(
            invocation.sessionId,
            invocation.projectId,
            invocation.runtime,
            activeCommandText,
            executionActive,
            activeExecutionGrants,
            allowedNetworkHosts,
            request,
            {
              ...(invocation.executionReference
                ? { executionReference: invocation.executionReference }
                : {}),
              ...(invocation.provenanceContext
                ? { provenanceContext: invocation.provenanceContext }
                : {})
            }
          )
      })
      if (target.kind === 'wsl2') {
        // Returning from the runtime certifies guest-receipt reconciliation for this exact profile.
        // Host temp recovery must stay behind that stop-before-remove boundary.
        await this.reconcileCommandTemporaryRoots(target)
      }
      this.log.info('sandbox process prepared', {
        executionReference: invocation.executionReference,
        phase: 'sandbox-prepare',
        result: 'complete',
        durationMs: Math.round(performance.now() - preparationStartedAt),
        platform: this.platform,
        target: invocation.target?.kind ?? 'native',
        runtime: invocation.runtime
      })
    } catch (error) {
      const preparationDurationMs = Math.round(performance.now() - preparationStartedAt)
      if (retained) {
        retained.debt = true
        retained.blocked = true
      }
      if (wrapped) {
        const cleanup = await wrapped
          .cleanup('spawn-failed', {
            processesTerminated: true,
            processState: 'never-started'
          })
          .catch(() => undefined)
        if (!cleanup || !cleanupComplete(cleanup)) {
          throw new Error(
            'SHELL_CLEANUP_INCOMPLETE: Shell preparation cleanup could not be verified.',
            { cause: error }
          )
        }
        if (retained) {
          retained.blocked = cleanup.admission !== 'independent-command-allowed'
          retained.preparationCleanupReady = true
        }
        try {
          await this.removeCommandTemporaryRoot(commandTempRoot, receipt, retained)
          this.pendingTemporaryRoots.delete(commandTempRoot)
        } catch (cleanupError) {
          throw new Error(
            'SHELL_CLEANUP_INCOMPLETE: Command temporary cleanup could not be verified.',
            { cause: cleanupError }
          )
        }
      }
      if (
        !wrapped &&
        error instanceof Error &&
        error.name === 'NotebookSandboxPreparationCleanupError' &&
        'retryCleanup' in error &&
        typeof error.retryCleanup === 'function'
      ) {
        const retryCleanup = error.retryCleanup as () => Promise<NotebookSandboxCleanupResult>
        let retryPromise: Promise<NotebookSandboxCleanupResult> | undefined
        const pendingCleanup: PendingCommandCleanup = {
          target,
          retry: () => {
            retryPromise ??= (async () => {
              const result = await retryCleanup()
              // Preparation debt requires complete proof; it cannot use independent-command admission.
              if (!cleanupComplete(result)) return { ...result, admission: 'blocked' as const }
              if (retained) retained.preparationCleanupReady = true
              await this.removeCommandTemporaryRoot(commandTempRoot, receipt, retained)
              this.pendingTemporaryRoots.delete(commandTempRoot)
              this.pendingCommandCleanups.delete(pendingCleanup)
              return result
            })().finally(() => {
              retryPromise = undefined
            })
            return retryPromise
          }
        }
        this.pendingCommandCleanups.add(pendingCleanup)
      }
      const preparationCause = completedPreparationCleanupCause(error)
      if (preparationCause !== undefined) {
        if (retained) {
          retained.blocked = true
          retained.preparationCleanupReady = true
        }
        try {
          await this.removeCommandTemporaryRoot(commandTempRoot, receipt, retained)
          this.pendingTemporaryRoots.delete(commandTempRoot)
        } catch (cleanupError) {
          throw new Error(
            'SHELL_CLEANUP_INCOMPLETE: Command temporary cleanup could not be verified.',
            { cause: cleanupError }
          )
        }
      }
      this.log.error('sandbox process preparation failed', {
        executionReference: invocation.executionReference,
        phase: 'sandbox-prepare',
        result: 'failed',
        durationMs: preparationDurationMs,
        platform: this.platform,
        runtime: invocation.runtime,
        ...diagnosticErrorFields(error)
      })
      throw preparationCause ?? error
    }
    if (!wrapped) throw new Error('Notebook network sandbox did not return a process.')
    // The cleanup capability retains its original filesystem identity even after disposal
    // removes the capacity index. A late retry must never fall back to deleting by path alone.
    let cleanupPromise: Promise<NotebookSandboxCleanupResult> | undefined
    let cleanupReason: NotebookSandboxCleanupReason | undefined
    let cleanupOutcome: NotebookSandboxProcessOutcome | undefined
    const pendingCleanup: PendingCommandCleanup = {
      target,
      retry: () => cleanup(cleanupReason!, cleanupOutcome!)
    }
    const cleanup: NotebookSandboxedSpawn['cleanup'] = (reason, processOutcome) => {
      unsubscribeFullAccess?.()
      unsubscribeFullAccess = undefined
      cleanupReason ??= reason
      cleanupOutcome ??= processOutcome
      if (cleanupPromise) return cleanupPromise
      if (retained) {
        retained.debt = true
        retained.blocked = true
      }
      activeExecutionGrants = new Set()
      executionActive = false
      cleanupPromise = (async () => {
        const cleanupStartedAt = performance.now()
        const sandboxCleanup = await Promise.resolve(
          wrapped.cleanup(cleanupReason!, cleanupOutcome!)
        ).then(
          (value) => ({ status: 'fulfilled' as const, value }),
          (error) => ({ status: 'rejected' as const, reason: error })
        )
        const backendComplete =
          sandboxCleanup.status === 'fulfilled' && cleanupComplete(sandboxCleanup.value)
        if (retained) {
          retained.blocked = !(
            sandboxCleanup.status === 'fulfilled' &&
            sandboxCleanup.value.admission === 'independent-command-allowed'
          )
        }
        const resumableFileCleanup =
          backendComplete &&
          invocation.runtime === 'bash' &&
          cleanupReason === 'cancel' &&
          this.options.configRoot
            ? await this.captureShellFileCleanup(commandTempRoot, receipt, retained).catch(
                () => undefined
              )
            : undefined
        const temporaryCleanup = backendComplete
          ? await this.removeCommandTemporaryRoot(commandTempRoot, receipt, retained).then(
              () => ({ status: 'fulfilled' as const }),
              (error) => ({ status: 'rejected' as const, reason: error })
            )
          : { status: 'rejected' as const, reason: new Error('Backend cleanup incomplete.') }
        if (temporaryCleanup.status === 'fulfilled') {
          this.pendingTemporaryRoots.delete(commandTempRoot)
          await this.clearShellFileCleanupEvidence(commandTempRoot)
        }
        let admission: NotebookSandboxCleanupResult['admission']
        if (retained && !retained.blocked && this.retainedCommandRoots.has(commandTempRoot)) {
          try {
            await this.validateRetainedCommandRoot(commandTempRoot, receipt, retained)
            admission = 'independent-command-allowed'
          } catch {
            retained.blocked = true
            admission = 'blocked'
          }
        }
        const deletionError =
          backendComplete && temporaryCleanup.status === 'rejected'
            ? (temporaryCleanup.reason as NodeJS.ErrnoException | undefined)
            : undefined
        const facts = {
          ...(admission ? { admission } : {}),
          ...(sandboxCleanup.status === 'fulfilled' && sandboxCleanup.value.processState
            ? { processState: sandboxCleanup.value.processState }
            : {}),
          processesTerminated:
            sandboxCleanup.status === 'fulfilled' && sandboxCleanup.value.processesTerminated,
          networkClosed:
            sandboxCleanup.status === 'fulfilled' && sandboxCleanup.value.networkClosed,
          temporaryResourcesRemoved:
            sandboxCleanup.status === 'fulfilled' &&
            sandboxCleanup.value.temporaryResourcesRemoved &&
            temporaryCleanup.status === 'fulfilled'
        }
        const temporaryCleanupId =
          deletionError && resumableFileCleanup
            ? await this.recordShellFileCleanup(invocation, resumableFileCleanup, commandTempRoot)
            : undefined
        const result: NotebookSandboxCleanupResult = {
          ...facts,
          ...(temporaryCleanupId ? { temporaryCleanupId } : {}),
          ...(deletionError && typeof deletionError.path === 'string'
            ? { temporaryCleanupPath: deletionError.path }
            : {})
        }
        this.log.info('sandbox cleanup completed', {
          executionReference: invocation.executionReference,
          phase: 'sandbox-cleanup',
          result: cleanupComplete(result) ? 'complete' : 'incomplete',
          durationMs: Math.round(performance.now() - cleanupStartedAt),
          platform: this.platform,
          target: invocation.target?.kind ?? 'native',
          runtime: invocation.runtime,
          reason: cleanupReason,
          ...facts,
          incompleteStageCount: Object.values(facts).filter((complete) => !complete).length,
          ...(backendComplete && temporaryCleanup.status === 'rejected'
            ? {
                temporaryCleanupErrorCode: deletionError?.code ?? 'unknown'
              }
            : {})
        })
        return result
      })()
      cleanupPromise = cleanupPromise.then(
        (result) => {
          if (cleanupComplete(result)) {
            this.pendingCommandCleanups.delete(pendingCleanup)
          } else {
            this.pendingCommandCleanups.add(pendingCleanup)
            cleanupPromise = undefined
          }
          return result
        },
        (error) => {
          this.pendingCommandCleanups.add(pendingCleanup)
          cleanupPromise = undefined
          throw error
        }
      )
      return cleanupPromise
    }
    const [executable, ...args] = wrapped.argv
    if (!executable) {
      await cleanup('spawn-failed', {
        processesTerminated: true,
        processState: 'never-started'
      })
      throw new Error('Notebook network sandbox returned an empty command.')
    }
    return {
      executable,
      args,
      env: wrapped.env,
      ...(wrapped.confirmProcessTreeTermination
        ? { confirmProcessTreeTermination: wrapped.confirmProcessTreeTermination }
        : {}),
      ...(wrapped.requestProcessTreeTermination
        ? { requestProcessTreeTermination: wrapped.requestProcessTreeTermination }
        : {}),
      ...(wrapped.confirmProcessState ? { confirmProcessState: wrapped.confirmProcessState } : {}),
      ...(this.platform === 'win32' && invocation.windowsProtectionRequired !== undefined
        ? {
            beginSpawn: () => {
              if (
                this.pendingRuntimeAccessChanges > 0 ||
                this.runtimeAccessRevision !== runtimeAccessRevision
              ) {
                throw new Error('R runtime access changed before startup. Retry the Notebook cell.')
              }
              return (
                wrapped.beginSpawn?.() ?? { started: () => undefined, notStarted: () => undefined }
              )
            }
          }
        : wrapped.beginSpawn
          ? { beginSpawn: wrapped.beginSpawn }
          : {}),
      beginExecution: (request) => {
        // Cleanup can be retried, but the command can never execute again.
        if (cleanupReason !== undefined) {
          throw new Error('Notebook sandbox process is already closed.')
        }
        if (executionActive) throw new Error('Notebook sandbox execution is already active.')
        wrapped.resetNetworkConnections()
        unsubscribeFullAccess = this.options.subscribeFullAccess?.(
          invocation.sessionId,
          (allowed) => {
            if (!allowed) wrapped.resetNetworkConnections()
          }
        )
        executionActive = true
        activeCommandText = request?.commandText ?? invocation.commandText
        wrapped.setExecutionActive(true)
        const durableGrants = this.consumeDurableAllowOnce(invocation, activeCommandText)
        activeExecutionGrants = new Set(
          durableGrants.map((grant) =>
            destinationGrantKey(grant.hostname, grant.port, grant.protocol)
          )
        )
        let ended = false
        return () => {
          if (ended) return
          ended = true
          activeExecutionGrants = new Set()
          unsubscribeFullAccess?.()
          unsubscribeFullAccess = undefined
          executionActive = false
          wrapped.setExecutionActive(false)
          wrapped.resetNetworkConnections()
        }
      },
      annotateStderr: wrapped.annotateStderr,
      cleanup
    }
  }

  async requestNetworkAccess(
    request: NotebookNetworkAccessDecisionRequest
  ): Promise<NotebookNetworkAccessDecisionResult> {
    const hostname = normalizeNetworkHostname(request.hostname)
    if (
      !hostname ||
      (request.port !== undefined &&
        (!Number.isInteger(request.port) || request.port < 1 || request.port > 65_535)) ||
      (request.protocol !== undefined &&
        request.protocol !== 'http' &&
        request.protocol !== 'https')
    ) {
      return this.networkAccessResult(request.hostname, 'blocked', request.runtime, {
        validationReason: 'format'
      })
    }
    if (!request.signal?.aborted && this.options.hasFullAccess?.(request.sessionId)) {
      return this.networkAccessResult(hostname, 'alreadyAllowed', request.runtime, {
        message:
          'The current session allows public network access without approval. Private-network and address checks still apply.'
      })
    }
    const destinationKey = blockedDestinationKey(request.sessionId, hostname)
    const blockedCommands = this.blockedDestinationCommands.get(destinationKey)
    const blockedRuntimes = blockedCommands ? new Set(blockedCommands.keys()) : undefined
    // Failure records may fill in omitted context, but are not admission tickets.
    // Only bash accepts a caller-supplied execution command. Kernel grants use
    // their recorded process invocation, not caller-supplied Notebook source code.
    const runtime =
      request.runtime ?? (blockedRuntimes?.size === 1 ? [...blockedRuntimes][0] : undefined)
    const blocked = runtime ? blockedCommands?.get(runtime) : undefined
    // A proactive request without network context defaults to the canonical HTTPS endpoint.
    // An observed blocked connection always supplies its actual protocol and port.
    const protocol = request.protocol ?? blocked?.protocol ?? 'https'
    const port = request.port ?? blocked?.port ?? (protocol === 'http' ? 80 : 443)
    const commands = blocked?.commands
    const commandText =
      runtime === 'bash'
        ? (request.command ?? (commands?.size === 1 ? [...commands.keys()][0] : undefined))
        : request.command
          ? commands?.has(request.command)
            ? request.command
            : undefined
          : commands?.size === 1
            ? [...commands.keys()][0]
            : undefined
    const blockedContext = commandText ? commands?.get(commandText) : undefined
    const provenance = request.provenanceContext ?? blockedContext?.provenanceContext
    const executionId = blockedContext?.executionReference
    const commandFingerprint =
      runtime && commandText ? notebookCommandFingerprint(runtime, commandText) : undefined
    const commandSummary = commandText
      ? sanitizeNotebookNetworkCommandSummary(commandText)
      : undefined

    const settings = normalizeNotebookNetworkSettings(
      this.settings ?? (await this.options.getSettings())
    )
    this.settings = settings
    if (
      port !== undefined &&
      protocol !== undefined &&
      settings.destinationGrants?.some((grant) =>
        destinationGrantAllows(grant, request.projectId, hostname, port, protocol)
      )
    ) {
      return this.networkAccessResult(hostname, 'alreadyAllowed', request.runtime, {
        message: `The saved destination authorization already allows ${destinationGrantKey(hostname, port, protocol)}.`
      })
    }
    if (notebookNetworkSettingsAllowDomain(settings, hostname)) {
      return this.networkAccessResult(hostname, 'alreadyAllowed', request.runtime, {
        message:
          'Public-domain policy already allows this hostname. Address checks still apply. For private-network access, review the service and port in Settings > Network > Notebook network access.'
      })
    }

    const allowOnce = Boolean(
      runtime && commandText && commandFingerprint && port !== undefined && protocol !== undefined
    )

    if (request.signal?.aborted) {
      return this.networkAccessResult(hostname, 'denied', runtime, {
        decisionSource: 'aborted',
        message:
          'The network access request was cancelled. No access was granted; do not execute or retry the requested operation without approval.'
      })
    }

    const approvalKey = JSON.stringify([
      request.sessionId,
      request.projectId,
      hostname,
      port,
      protocol,
      runtime ?? null,
      commandFingerprint ?? null,
      provenance?.agentFrameId ?? null,
      provenance?.messageBranchId ?? null,
      provenance?.promptMessageId ?? null
    ])
    const sameApprovalBinding = (approval: NotebookPendingNetworkApproval): boolean =>
      approval.sessionId === request.sessionId &&
      approval.projectId === request.projectId &&
      approval.hostname === hostname &&
      approval.port === port &&
      approval.protocol === protocol &&
      approval.runtime === runtime &&
      approval.commandFingerprint === commandFingerprint &&
      approvalProvenanceMatches(approval, provenance)
    const requestId = randomUUID()
    const createdAt = this.now()
    const pending: NotebookPendingNetworkApproval = {
      version: 1,
      kind: 'notebook-network',
      requestId,
      state: 'pending',
      sessionId: request.sessionId,
      projectId: request.projectId,
      hostname,
      port,
      protocol,
      ...(runtime ? { runtime } : {}),
      ...(commandFingerprint ? { commandFingerprint } : {}),
      ...(commandSummary ? { commandSummary } : {}),
      ...(executionId ? { executionId } : {}),
      ...(provenance?.agentFrameId ? { agentFrameId: provenance.agentFrameId } : {}),
      ...(provenance?.messageBranchId ? { messageBranchId: provenance.messageBranchId } : {}),
      ...(provenance?.promptMessageId ? { promptMessageId: provenance.promptMessageId } : {}),
      createdAt,
      expiresAt: createdAt + this.approvalTtlMs
    }

    let existing: NotebookPendingNetworkApproval | undefined
    try {
      existing = this.approvalStore.find(sameApprovalBinding)
    } catch {
      this.log.warn('notebook network approval state failed to load', { phase: 'load' })
      return this.networkAccessResult(hostname, 'unavailable', runtime, {
        decisionSource: 'approval-surface-unavailable',
        message:
          'Notebook network approval state is unavailable. No user decision was obtained and no access was granted.'
      })
    }
    if (existing?.state === 'continuing') {
      if (existing.decision === 'deny') {
        return this.networkAccessResult(hostname, 'denied', runtime, {
          decisionSource: 'user-decision',
          message:
            'The user already denied network access for this execution context. Stop this operation and wait for a new prompt before asking again.'
        })
      }
      if (existing.decision === 'allow-once') {
        return {
          ...this.networkAccessResult(hostname, 'allowedOnce', runtime),
          message:
            'The saved one-time approval is bound to this exact command and turn. Retry that command explicitly.'
        }
      }
      if (existing.decision === 'allow-project' || existing.decision === 'always-allow') {
        return this.networkAccessResult(hostname, 'alwaysAllowed', runtime)
      }
    }

    const record: NotebookPendingNetworkApproval = existing
      ? {
          ...pending,
          requestId: existing.requestId,
          createdAt: existing.createdAt,
          expiresAt: existing.createdAt + this.approvalTtlMs
        }
      : pending
    try {
      this.approvalStore.upsert(record)
    } catch {
      this.log.warn('notebook network approval state failed to persist', { phase: 'pending' })
      return this.networkAccessResult(hostname, 'unavailable', runtime, {
        decisionSource: 'approval-surface-unavailable',
        message:
          'Notebook network approval could not be saved safely. No user decision was obtained and no access was granted.'
      })
    }

    const outcome = await this.requestSharedNetworkDecision(
      approvalKey,
      {
        sessionId: request.sessionId,
        projectId: request.projectId,
        hostname,
        ...(port === undefined ? {} : { port }),
        ...(protocol === undefined ? {} : { protocol }),
        runtime,
        ...(commandSummary ? { commandSummary } : {}),
        reason: request.reason,
        allowOnce
      },
      request.signal
    )
    if (outcome.aborted) {
      if (outcome.remainingWaiters === 0) {
        this.removePendingApproval(record.requestId)
      }
      return this.networkAccessResult(hostname, 'denied', runtime, {
        decisionSource: 'aborted',
        message:
          'The network access request was cancelled. No access was granted; do not execute or retry the requested operation without approval.'
      })
    }
    const decision = outcome.decision
    if (decision === 'unavailable') {
      this.removePendingApproval(record.requestId)
      return this.networkAccessResult(hostname, 'unavailable', runtime, {
        decisionSource: 'approval-surface-unavailable',
        message:
          'No approval client is available to present this request. No user decision was obtained and no access was granted. The user must restore an approval client before access can be approved.'
      })
    }
    if (decision === 'deny') {
      try {
        this.approvalStore.upsert({ ...record, state: 'continuing', decision: 'deny' })
      } catch {
        this.log.warn('notebook network denial failed to persist', { phase: 'deny' })
      }
      return this.networkAccessResult(hostname, 'denied', runtime, {
        decisionSource: 'user-decision',
        message:
          'The user denied network access. Stop the requested operation; do not repeat the request or use another command or tool to bypass this decision.'
      })
    }
    if (decision === 'allowOnce') {
      // An invalid selection must never turn missing context into a broad grant.
      if (
        !runtime ||
        !commandText ||
        !commandFingerprint ||
        port === undefined ||
        protocol === undefined
      ) {
        this.removePendingApproval(record.requestId)
        return this.networkAccessResult(hostname, 'unavailable', runtime, {
          decisionSource: 'missing-command-context'
        })
      }
      try {
        this.approvalStore.upsert({ ...record, state: 'continuing', decision: 'allow-once' })
      } catch {
        this.log.warn('notebook network one-time approval failed to persist', { phase: 'allow' })
        return this.networkAccessResult(hostname, 'unavailable', runtime, {
          decisionSource: 'approval-surface-unavailable',
          message:
            'The one-time approval could not be saved safely. No access was granted; do not execute the command.'
        })
      }
      commands?.delete(commandText)
      if (commands?.size === 0) blockedCommands?.delete(runtime)
      if (blockedCommands?.size === 0) this.blockedDestinationCommands.delete(destinationKey)
      return this.networkAccessResult(hostname, 'allowedOnce', runtime)
    }

    if (decision === 'alwaysAllow' || decision === 'allowProject') {
      let next: NotebookNetworkSettings | undefined
      try {
        next =
          this.options.persistDestinationGrant && port !== undefined && protocol !== undefined
            ? await this.options.persistDestinationGrant({
                hostname,
                port,
                protocol,
                scope: decision === 'allowProject' ? 'project' : 'global',
                projectId: request.projectId,
                sessionId: request.sessionId
              })
            : requiresNetworkDestinationGrant(hostname, port, protocol)
              ? undefined
              : await this.options.persistAlwaysAllow(hostname)
      } catch {
        this.removePendingApproval(record.requestId)
        this.log.warn('notebook network destination grant failed to persist', {
          phase: 'grant'
        })
        return this.networkAccessResult(hostname, 'unavailable', runtime, {
          decisionSource: 'approval-surface-unavailable',
          message:
            'The destination authorization could not be saved. No access was granted; do not retry without a new approval.'
        })
      }
      if (!next) {
        this.removePendingApproval(record.requestId)
        return this.networkAccessResult(hostname, 'unavailable', runtime, {
          decisionSource: 'approval-surface-unavailable',
          message:
            'This exact destination cannot be persisted by the current Notebook runtime. No access was granted.'
        })
      }
      this.applySettings(next)
      this.removePendingApproval(record.requestId)
      return this.networkAccessResult(hostname, 'alwaysAllowed', runtime)
    }

    // Fail closed if the approval surface ever returns a value outside the known decision union.
    this.removePendingApproval(record.requestId)
    return this.networkAccessResult(hostname, 'denied', runtime, {
      decisionSource: 'unrecognized-decision',
      message:
        'The approval surface returned an unrecognized decision. No access was granted; do not retry without approval.'
    })
  }

  private removePendingApproval(requestId: string): void {
    try {
      this.approvalStore.remove(requestId)
    } catch {
      this.log.warn('notebook network approval cleanup failed', { phase: 'cleanup' })
    }
  }

  private consumeDurableAllowOnce(
    invocation: NotebookSandboxInvocation,
    commandText: string
  ): NotebookPendingNetworkApproval[] {
    const fingerprint = notebookCommandFingerprint(invocation.runtime, commandText)
    try {
      return this.approvalStore.consumeMany(
        (approval) =>
          approval.sessionId === invocation.sessionId &&
          approval.projectId === invocation.projectId &&
          approval.runtime === invocation.runtime &&
          approval.commandFingerprint === fingerprint &&
          approval.decision === 'allow-once' &&
          approvalProvenanceMatches(approval, invocation.provenanceContext)
      )
    } catch {
      this.log.warn('notebook network one-time approval failed to load', { phase: 'consume' })
      return []
    }
  }

  private async requestSharedNetworkDecision(
    key: string,
    request: Omit<NotebookNetworkDecisionRequest, 'signal'>,
    signal?: AbortSignal
  ): Promise<
    Readonly<{
      aborted: boolean
      decision: NotebookNetworkDecision
      remainingWaiters: number
    }>
  > {
    if (signal?.aborted) return { aborted: true, decision: 'deny', remainingWaiters: 0 }
    const waiter = Symbol('network-approval-waiter')
    let shared = this.inFlightNetworkDecisions.get(key)
    if (!shared) {
      const controller = new AbortController()
      const waiters = new Set([waiter])
      const promise = Promise.resolve()
        .then(() => this.options.requestDecision({ ...request, signal: controller.signal }))
        .catch((): NotebookNetworkDecision => 'unavailable')
      shared = { controller, waiters, promise }
      this.inFlightNetworkDecisions.set(key, shared)
      void promise
        .finally(() => {
          if (this.inFlightNetworkDecisions.get(key) === shared) {
            this.inFlightNetworkDecisions.delete(key)
          }
        })
        .catch(() => undefined)
    } else {
      shared.waiters.add(waiter)
    }
    const entry = shared
    return await new Promise((resolve) => {
      let settled = false
      const finish = (decision: NotebookNetworkDecision, aborted: boolean): void => {
        if (settled) return
        settled = true
        signal?.removeEventListener('abort', onAbort)
        const current = this.inFlightNetworkDecisions.get(key)
        if (current === entry) {
          entry.waiters.delete(waiter)
          if (entry.waiters.size === 0) entry.controller.abort()
        }
        resolve({
          aborted,
          decision,
          remainingWaiters:
            this.inFlightNetworkDecisions.get(key) === entry ? entry.waiters.size : 0
        })
      }
      const onAbort = (): void => finish('deny', true)
      signal?.addEventListener('abort', onAbort, { once: true })
      if (signal?.aborted) {
        onAbort()
        return
      }
      entry.promise.then(
        (decision) => finish(decision, signal?.aborted === true),
        () => finish('unavailable', false)
      )
    })
  }

  async requestHostNetworkAccess(
    request: NotebookHostNetworkAccessRequest
  ): Promise<NotebookNetworkAccessDecisionResult> {
    const normalized = validateCustomAllowedDomain(request.hostname)
    if (!normalized.ok) {
      return this.networkAccessResult(request.hostname, 'blocked', undefined, {
        validationReason: normalized.reason
      })
    }
    const settings = normalizeNotebookNetworkSettings(
      this.settings ?? (await this.options.getSettings())
    )
    this.settings = settings
    if (notebookNetworkSettingsAllowDomain(settings, normalized.hostname)) {
      return this.networkAccessResult(normalized.hostname, 'alreadyAllowed', undefined, {
        message:
          'Public-domain policy already allows this hostname. Redirect targets and address checks still apply.'
      })
    }

    const controller = request.signal ? undefined : new AbortController()
    const signal = request.signal ?? controller!.signal
    if (signal.aborted) {
      return this.networkAccessResult(normalized.hostname, 'denied', undefined, {
        decisionSource: 'aborted',
        message:
          'The network access request was cancelled. No download was started and no access was granted.'
      })
    }
    const decision = await this.options.requestDecision({
      sessionId: request.sessionId,
      projectId: request.projectId,
      hostname: normalized.hostname,
      reason: request.reason,
      allowOnce: true,
      signal
    })
    if (decision === 'unavailable') {
      return this.networkAccessResult(normalized.hostname, 'unavailable', undefined, {
        decisionSource: 'approval-surface-unavailable',
        message:
          'No approval client is available to present this download request. No user decision was obtained and no access was granted.'
      })
    }
    if (decision === 'deny' || signal.aborted) {
      return this.networkAccessResult(normalized.hostname, 'denied', undefined, {
        decisionSource: signal.aborted ? 'aborted' : 'user-decision',
        message: signal.aborted
          ? 'The network access request was cancelled. No download was started.'
          : 'The user denied network access. Do not retry the download or use another command or tool to bypass this decision.'
      })
    }
    if (decision === 'allowOnce') {
      return this.networkAccessResult(normalized.hostname, 'allowedOnce', undefined)
    }

    if (decision === 'alwaysAllow') {
      const next = await this.options.persistAlwaysAllow(normalized.hostname)
      this.applySettings(next)
      return this.networkAccessResult(normalized.hostname, 'alwaysAllowed', undefined)
    }

    return this.networkAccessResult(normalized.hostname, 'denied', undefined, {
      decisionSource: 'unrecognized-decision',
      message:
        'The approval surface returned an unrecognized decision. No download was started and no access was granted.'
    })
  }

  applySettings(settings: NotebookNetworkSettings): void {
    this.settings = normalizeNotebookNetworkSettings(settings)
    try {
      if (this.initialized) this.sandbox!.updatePolicy(buildNotebookNetworkPolicy(this.settings))
      this.log.info('network policy applied', {
        active: this.initialized,
        customDomainCount: this.settings.allowedDomains.length,
        disabledGroupCount: this.settings.disabledOpenScienceDomainGroups.length,
        disabledDomainCount: this.settings.disabledOpenScienceDomains.length
      })
    } catch (error) {
      this.log.error('network policy application failed', {
        active: this.initialized,
        ...diagnosticErrorFields(error)
      })
      throw error
    }
  }

  listNetworkDnsEvidence(): readonly NotebookNetworkDnsEvidenceRecord[] {
    return this.dnsEvidenceStore.list()
  }

  async updateParentProxy(): Promise<void> {
    if (!this.initialized || !this.options.getParentProxy) return
    try {
      const parentProxy = await this.options.getParentProxy()
      this.sandbox!.updateConfiguration({ parentProxy: parentProxy ?? null })
      this.log.info('parent proxy configuration applied', { configured: Boolean(parentProxy) })
    } catch (error) {
      this.log.error('parent proxy configuration failed', diagnosticErrorFields(error))
      throw error
    }
  }

  async updateTrustBundle(): Promise<NotebookTrustBundleStatus> {
    let next: NotebookTrustBundle | undefined
    try {
      next = await resolveNotebookTrustBundle(await this.options.getCaBundlePath?.())
    } catch (error) {
      this.log.error('trust bundle configuration failed', diagnosticErrorFields(error))
      throw error
    }
    const changed =
      next?.path !== this.trustBundle?.path ||
      next?.certificates.join('\n') !== this.trustBundle?.certificates.join('\n')
    this.trustBundle = next
    if (changed && this.initialized) {
      this.sandbox!.updateConfiguration({
        trustBundle: next ? { path: next.path, certificates: next.certificates } : null
      })
    }
    if (changed) {
      this.log.info('trust bundle configuration applied', {
        active: this.initialized,
        configured: Boolean(next),
        certificateCount: next?.certificates.length ?? 0
      })
    }
    return notebookTrustBundleStatus(next)
  }

  cancelWindowsSetup(): boolean {
    if (
      !this.preparingWindowsRuntime ||
      !this.windowsSetupController ||
      this.windowsSetupController.signal.aborted
    )
      return false
    this.windowsSetupController.abort()
    return true
  }

  async installWindows(): Promise<{ cancelled: boolean }> {
    if (this.windowsSetupController)
      throw new Error('Notebook protection setup is already running.')
    const controller = new AbortController()
    this.windowsSetupController = controller
    this.windowsSetupCancelled = false
    this.windowsSetupFailure = undefined
    const operation = startDiagnosticOperation(this.log, {
      operation: 'notebook-network-windows-setup',
      fields: { platform: this.platform }
    })
    try {
      const result = await this.getOrCreateSandbox().installWindows()
      if (!result.cancelled && this.windowsRuntime) {
        this.preparingWindowsRuntime = true
        try {
          await this.windowsRuntime.prepare(true, controller.signal)
        } finally {
          this.preparingWindowsRuntime = false
        }
      }
      if (result.cancelled) operation.cancel()
      else operation.complete()
      return result
    } catch (error) {
      if (controller.signal.aborted && error === controller.signal.reason) {
        this.windowsSetupCancelled = true
        operation.cancel()
        return { cancelled: true }
      }
      this.windowsSetupFailure = this.windowsRuntime?.failure
      operation.fail(error)
      throw error
    } finally {
      this.windowsSetupController = undefined
    }
  }

  async removeWindows(): Promise<{ cancelled: boolean }> {
    if (this.windowsSetupController)
      throw new Error('Wait for Notebook protection setup to finish cancelling.')
    const operation = startDiagnosticOperation(this.log, {
      operation: 'notebook-network-windows-remove',
      fields: { platform: this.platform }
    })
    try {
      const result = await this.getOrCreateSandbox().removeWindows()
      if (!result.cancelled) {
        this.windowsSetupCancelled = false
        this.windowsSetupFailure = undefined
      }
      if (result.cancelled) operation.cancel()
      else operation.complete()
      return result
    } catch (error) {
      operation.fail(error)
      throw error
    }
  }

  async ensureRuntimeAccess(
    request: Pick<NotebookSandboxInvocation, 'runtime' | 'executable' | 'sessionId' | 'signal'>
  ): Promise<NotebookRuntimeAccessAdmission | void> {
    if (this.platform !== 'win32' || request.runtime !== 'r') return
    if (request.signal?.aborted)
      throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
    const key = request.sessionId + '\0' + request.executable.toLowerCase()
    const operationId = randomUUID()
    const diagnostic = startDiagnosticOperation(this.log, {
      operation: 'r-runtime-access',
      operationId,
      fields: { source: 'notebook', runtime: 'r', sessionId: request.sessionId }
    })
    diagnostic.phase('queued')
    let started = false
    const operation = this.runtimeAccessQueue.then(async () => {
      started = true
      diagnostic.phase('access-status')
      if (request.signal?.aborted)
        throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
      const access = await this.getOrCreateSandbox().getWindowsRuntimeAccess(request.executable)
      const configured = await this.getOrCreateSandbox().isWindowsProtectionConfigured()
      if (request.signal?.aborted)
        throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
      if (!configured)
        return { windowsProtectionRequired: false, windowsRuntimeAccessRequired: false }
      if (access.authorized) {
        this.cancelledRuntimeAccess.delete(key)
        return { windowsProtectionRequired: true, windowsRuntimeAccessRequired: true }
      }
      if (this.cancelledRuntimeAccess.has(key)) throw new NotebookRuntimeAccessCancelledError()
      if (request.signal?.aborted)
        throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
      if (isMigrationInProgress())
        throw new Error(
          'Soma is moving your data. Wait for the move to finish before running this.'
        )
      diagnostic.phase('data-root-write-wait')
      const result = await withDataRootWrite(async () => {
        diagnostic.phase('preflight')
        if (request.signal?.aborted)
          throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
        if ((await this.status()).kind !== 'ready')
          throw new Error('Enable protected mode before authorizing R access.')
        if (request.signal?.aborted)
          throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
        let preflightVerified = false
        try {
          preflightVerified = await this.verifyWindowsRuntimeAccess(
            request.executable,
            true,
            undefined,
            operationId
          )
        } catch (error) {
          // The preflight itself may need the same ACL that the interactive repair grants. Let the
          // existing UAC flow handle only this explicit permission failure; every other failure,
          // especially incomplete cleanup, remains a hard admission error.
          if (
            !this.options.allowRuntimeAccessPrompt ||
            !isWindowsRuntimeAccessPermissionError(error)
          )
            throw error
          this.log.info('R runtime access preflight requires administrator authorization', {
            runtime: 'r',
            executable: request.executable
          })
        }
        if (preflightVerified)
          return { cancelled: false, windowsRuntimeAccessRequired: access.registered }
        if (request.signal?.aborted)
          throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
        if (!this.options.allowRuntimeAccessPrompt)
          throw new Error(
            'R access requires administrator authorization on the local Soma desktop.'
          )
        diagnostic.phase('authorize')
        return {
          ...(await this.applyWindowsRuntimeAccess(
            request.executable,
            true,
            request.signal,
            operationId
          )),
          windowsRuntimeAccessRequired: true
        }
      })
      if (result.cancelled) this.cancelledRuntimeAccess.add(key)
      if (result.cancelled) throw new NotebookRuntimeAccessCancelledError()
      if (request.signal?.aborted)
        throw new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.')
      return {
        windowsProtectionRequired: true,
        windowsRuntimeAccessRequired: result.windowsRuntimeAccessRequired
      }
    })
    this.runtimeAccessQueue = operation.then(
      () => undefined,
      () => undefined
    )
    const trackedOperation = operation.then(
      (admission) => {
        diagnostic.complete()
        return admission
      },
      (error) => {
        if (error instanceof NotebookRuntimeAccessCancelledError) diagnostic.cancel()
        else diagnostic.fail(error)
        throw error
      }
    )
    const signal = request.signal
    if (!signal) return trackedOperation
    // A waiting session can stop immediately. Once elevation starts, keep the native owner and
    // writer lease until its journal is settled; cancellation must not abandon persistent grants.
    return new Promise<NotebookRuntimeAccessAdmission>((resolve, reject) => {
      const onAbort = (): void => {
        if (!started) {
          diagnostic.cancel()
          reject(new NotebookRuntimeAccessCancelledError('R access preparation was cancelled.'))
        }
      }
      signal.addEventListener('abort', onAbort, { once: true })
      void trackedOperation
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', onAbort))
    })
  }

  async setWindowsRuntimeAccess(
    executable: string,
    authorized: boolean
  ): Promise<{ cancelled: boolean }> {
    // Invalidate prepared launches at enqueue time, before a preceding UAC operation settles.
    this.runtimeAccessRevision += 1
    this.pendingRuntimeAccessChanges += 1
    const operationId = randomUUID()
    const diagnostic = startDiagnosticOperation(this.log, {
      operation: 'r-runtime-access',
      operationId,
      fields: { source: 'settings', runtime: 'r', authorized }
    })
    diagnostic.phase('queued')
    const operation = this.runtimeAccessQueue.then(async () => {
      diagnostic.phase(authorized ? 'authorize' : 'revoke')
      const result = await this.applyWindowsRuntimeAccess(
        executable,
        authorized,
        undefined,
        operationId
      )
      if (!result.cancelled) {
        for (const key of this.cancelledRuntimeAccess) {
          if (key.endsWith('\0' + executable.toLowerCase())) this.cancelledRuntimeAccess.delete(key)
        }
      }
      return result
    })
    this.runtimeAccessQueue = operation.then(
      () => undefined,
      () => undefined
    )
    return operation
      .finally(() => {
        this.pendingRuntimeAccessChanges -= 1
      })
      .then(
        (result) => {
          if (result.cancelled) diagnostic.cancel()
          else diagnostic.complete()
          return result
        },
        (error) => {
          diagnostic.fail(error)
          throw error
        }
      )
  }

  private async applyWindowsRuntimeAccess(
    executable: string,
    authorized: boolean,
    signal?: AbortSignal,
    parentOperationId?: string
  ): Promise<{ cancelled: boolean }> {
    if (!authorized) return this.getOrCreateSandbox().setWindowsRuntimeAccess(executable, false)
    try {
      await this.verifyWindowsRuntimeAccess(executable, false, { signal }, parentOperationId)
      return { cancelled: false }
    } catch (error) {
      if (error instanceof NotebookRuntimeAccessCancelledError) return { cancelled: true }
      throw error
    }
  }

  private async verifyWindowsRuntimeAccess(
    executable: string,
    pathsOnly = false,
    authorization?: { signal?: AbortSignal },
    parentOperationId?: string
  ): Promise<boolean> {
    const operationId = randomUUID()
    const fields = {
      operationId,
      parentOperationId,
      pathsOnly,
      authorizationRequested: Boolean(authorization)
    }
    const diagnostic = startDiagnosticOperation(this.log, {
      operation: 'r-runtime-verification',
      operationId,
      fields
    })
    let phase = 'protection-status'
    const logFailure = (message: string, error: unknown): void => {
      try {
        this.log.warn(message, { ...fields, phase, ...runtimeChildProcessErrorFields(error) })
      } catch {
        // Diagnostics must not replace the probe error or prevent process and ACL cleanup.
      }
    }
    try {
      diagnostic.phase(phase)
      const status = await this.status()
      if (status.kind !== 'ready')
        throw new Error('Enable protected mode before verifying R access.')
      const prefix = windowsCondaPrefixForR(executable, this.platform)
      const env = {
        ...normalizeRProcessLocale(buildNotebookKernelEnvironment(this.platform), this.platform),
        ...(prefix ? { PATH: condaActivatedPath(prefix, process.env.PATH, this.platform) } : {})
      }
      const cwd = await mkdtemp(join(tmpdir(), 'open-science-r-access-'))
      let invocation: NotebookSandboxedSpawn | undefined
      let endExecution: (() => void) | undefined
      let probeMayHaveStarted = false
      let verificationError: unknown
      let verificationFailurePhase: string | undefined
      let verified = false
      try {
        phase = 'sandbox-prepare'
        diagnostic.phase(phase, { condaPrefixDetected: Boolean(prefix) })
        invocation = await this.wrap({
          executable,
          args: [
            '--vanilla',
            '-e',
            pathsOnly
              ? 'paths <- c(.Library, file.path(.Library, "compiler")); failed <- vapply(paths, function(p) inherits(try(normalizePath(p, mustWork=TRUE), silent=TRUE), "try-error"), logical(1)); if (any(failed)) { cat(paste(paths[failed], collapse="\\n")); quit(status=77) }; cat("OPEN_SCIENCE_R_ACCESS_OK")'
              : 'stopifnot(requireNamespace("jsonlite", quietly=TRUE)); normalizePath(.libPaths(), mustWork=TRUE); cat("OPEN_SCIENCE_R_ACCESS_OK")'
          ],
          cwd,
          // Only the contained path probe suppresses startup packages. Host readiness and full
          // post-authorization verification must exercise ordinary R startup and dependencies.
          env: {
            ...env,
            ...(pathsOnly ? { R_DEFAULT_PACKAGES: 'NULL', R_ENABLE_JIT: '0' } : {})
          },
          commandText: 'Verify selected R runtime',
          runtime: 'r',
          sessionId: 'runtime-access-check',
          projectId: 'runtime-access-check',
          filesystem: {
            readOnlyRoots: [kernelExecutableReadRoot(executable, 'r', this.platform)],
            readWriteRoots: [cwd],
            deniedReadRoots: [],
            deniedWriteRoots: []
          }
        })
        endExecution = invocation.beginExecution?.()
        phase = authorization ? 'authorize' : 'path-probe'
        diagnostic.phase(phase)
        if (authorization) {
          probeMayHaveStarted = true
          const result = await this.getOrCreateSandbox().setWindowsRuntimeAccess(executable, true, {
            argv: [invocation.executable, ...invocation.args],
            env: invocation.env,
            ...(authorization.signal ? { signal: authorization.signal } : {})
          })
          if (result.cancelled) {
            // The adapter reports cancellation only before the contained probe starts. Once the
            // elevated transaction starts, a failed/aborted verifier is an error requiring cleanup.
            probeMayHaveStarted = false
            throw new NotebookRuntimeAccessCancelledError()
          }
        } else {
          probeMayHaveStarted = true
          const { stdout } = await promisify(execFile)(
            invocation.executable,
            [...invocation.args],
            {
              cwd,
              env: invocation.env,
              // This bounds the native host, including ACL preparation and rollback, rather
              // than only R execution. Live kernels can make directory propagation exceed 20s.
              timeout: 60_000,
              windowsHide: true,
              maxBuffer: 1024 * 1024
            }
          )
          if (!stdout.includes('OPEN_SCIENCE_R_ACCESS_OK'))
            throw new Error('R runtime verification did not complete.')
        }
        verified = true
      } catch (error) {
        logFailure('R runtime verification probe failed', error)
        verificationError = error
        verificationFailurePhase = phase
        const failure = error as { code?: number; stdout?: string }
        if (pathsOnly && failure.code === 77 && failure.stdout?.trim()) {
          const paths = failure.stdout.trim().split(/\r?\n/)
          if (paths.length <= 2) {
            try {
              phase = 'host-probe'
              diagnostic.phase(phase)
              // Host readability and protocol readiness distinguish denied access from a broken R.
              await Promise.all(paths.map((path) => realpath(path)))
              const runnable = await rKernelProtocolProbe({
                exec: (args) =>
                  promisify(execFile)(executable, ['--vanilla', ...args], {
                    cwd,
                    env,
                    timeout: 20_000,
                    windowsHide: true,
                    maxBuffer: 1024 * 1024
                  }).catch((error) => {
                    // The protocol probe intentionally converts execution errors to false.
                    logFailure('R runtime verification host process failed', error)
                    throw error
                  })
              })
              if (!runnable) throw new Error('The R kernel protocol dependencies failed to load.')
              verificationError = undefined
              verificationFailurePhase = undefined
            } catch (hostError) {
              logFailure('R runtime verification host probe failed', hostError)
              verificationError = hostError
              verificationFailurePhase = phase
            }
          }
        }
      } finally {
        endExecution?.()
      }
      phase = 'process-termination'
      diagnostic.phase(phase)
      const confirmTermination = invocation?.confirmProcessTreeTermination
      const processesTerminated =
        !probeMayHaveStarted || (await confirmTermination?.().catch(() => false)) === true
      phase = 'sandbox-cleanup'
      diagnostic.phase(phase, { processesTerminated })
      const cleanup = await invocation?.cleanup('exit', {
        processesTerminated,
        ...(confirmTermination ? { confirmTermination } : {})
      })
      if (cleanup && !cleanupComplete(cleanup)) {
        throw new Error('R runtime verification cleanup could not be confirmed.', {
          cause: verificationError
        })
      }
      // Windows can retain directory handles briefly after the probe's process tree has exited.
      // Retry only after termination and sandbox cleanup are confirmed; persistent locks still fail.
      // Node's fs.rm retries omit EACCES, which hosted Windows runners can surface for a live cwd.
      phase = 'temporary-directory-cleanup'
      diagnostic.phase(phase)
      await removeDirectoryAfterWindowsProbeLock(cwd)
      if (verificationError !== undefined) {
        phase = verificationFailurePhase ?? phase
        throw verificationError
      }
      diagnostic.complete({ verified })
      return verified
    } catch (error) {
      if (error instanceof NotebookRuntimeAccessCancelledError) diagnostic.cancel()
      else diagnostic.fail(error, { failurePhase: phase })
      throw error
    }
  }

  // The caller has stopped the affected kernels and holds repair/migration admission. Revoke while
  // the exact old directories still exist so the native owner can remove every recorded ACL.
  async revokeManagedRAccess(runtimeRoot: string): Promise<void> {
    if (!this.supportsWindowsRuntimeAccess) return
    // A damaged legacy interpreter can make discovery fall back to the short layout. Keep the
    // original exact path addressable; the native owner removes only its recorded permissions.
    const prefixes = new Set([
      envPrefix(runtimeRoot, DEFAULT_R_ENV, this.platform),
      legacyDefaultEnvPrefix(runtimeRoot, DEFAULT_R_ENV)
    ])
    for (const prefix of prefixes) {
      // Receipts retain exact executable paths even after a binary disappears or its layout changes.
      // Ask the native owner about both known layouts; it removes only matching owned records.
      for (const architecture of ['', 'x64']) {
        const executable = join(prefix, 'Lib', 'R', 'bin', architecture, 'Rscript.exe')
        const result = await this.setWindowsRuntimeAccess(executable, false)
        if (result.cancelled) {
          throw new Error(
            'R permission removal was cancelled; the existing runtime must be preserved.'
          )
        }
      }
    }
  }

  get supportsWindowsRuntimeAccess(): boolean {
    return this.platform === 'win32'
  }

  async dispose(): Promise<void> {
    await this.runtimeAccessQueue
    this.cancelledRuntimeAccess.clear()
    for (const pending of this.inFlightNetworkDecisions.values()) {
      pending.controller.abort()
    }
    this.inFlightNetworkDecisions.clear()
    await this.initializePromise?.catch(() => undefined)
    try {
      await this.sandbox?.dispose()
      for (const [root, receipt] of this.pendingTemporaryRoots) {
        await this.removeCommandTemporaryRoot(root, receipt)
        this.pendingTemporaryRoots.delete(root)
      }
      this.pendingCommandCleanups.clear()
    } catch (error) {
      this.log.error('sandbox disposal failed', diagnosticErrorFields(error))
      throw error
    }
    this.log.info('sandbox disposed')
    this.initialized = false
    this.releaseWindowsRuntime?.()
    this.sandbox = undefined
    this.blockedDestinationCommands.clear()
  }

  private async initializeInternal(): Promise<void> {
    const operation = startDiagnosticOperation(this.log, {
      operation: 'notebook-network-sandbox-initialize',
      fields: { platform: this.platform }
    })
    try {
      this.settings = normalizeNotebookNetworkSettings(
        this.settings ?? (await this.options.getSettings())
      )
      const parentProxy = await this.options.getParentProxy?.()
      this.trustBundle = await resolveNotebookTrustBundle(await this.options.getCaBundlePath?.())
      this.sandbox = this.createSandbox(this.settings, parentProxy)
      await this.sandbox.initialize()
      this.initialized = true
      operation.complete({
        customDomainCount: this.settings.allowedDomains.length,
        parentProxyConfigured: Boolean(parentProxy),
        trustBundleConfigured: Boolean(this.trustBundle)
      })
    } catch (error) {
      operation.fail(error)
      throw error
    }
  }

  private recordStatus(
    status: NotebookNetworkStatus,
    extraFields: Record<string, unknown> = {}
  ): NotebookNetworkStatus {
    if (this.windowsRuntime)
      status = {
        ...status,
        windowsRuntimeSetup: {
          downloadBytes: this.windowsRuntime.downloadBytes,
          canCancel:
            this.preparingWindowsRuntime &&
            Boolean(this.windowsSetupController && !this.windowsSetupController.signal.aborted),
          cancelled: this.windowsSetupCancelled,
          ...(this.windowsSetupFailure ? { failure: this.windowsSetupFailure } : {})
        }
      }
    const signature = JSON.stringify(status)
    if (signature === this.lastStatusSignature) return status
    this.lastStatusSignature = signature
    const level = statusLogLevel(status)
    this.log[level]('sandbox status changed', { ...statusLogFields(status), ...extraFields })
    return status
  }

  private async reconcilePendingCommandCleanups(target: NotebookSandboxTarget): Promise<void> {
    const pending = [...this.pendingCommandCleanups].filter((cleanup) =>
      sameCleanupDomain(cleanup.target, target)
    )
    const results = await Promise.all(pending.map((cleanup) => cleanup.retry()))
    if (this.platform === 'darwin' && target.kind === 'native') {
      for (const [root, retained] of this.retainedCommandRoots) {
        if (retained.recovered || !retained.debt) continue
        if (retained.preparationCleanupReady) {
          await this.removeCommandTemporaryRoot(root, `${root}.receipt`).then(
            () => this.pendingTemporaryRoots.delete(root),
            () => undefined
          )
        }
        if (!this.retainedCommandRoots.has(root)) continue
        await this.validateRetainedCommandRoot(root, `${root}.receipt`, retained)
        if (retained.blocked) {
          throw new Error('SHELL_CLEANUP_INCOMPLETE: Retained command cleanup is unverified.')
        }
      }
    }
    if (
      results.some(
        (result) =>
          !cleanupComplete(result) &&
          !(
            this.platform === 'darwin' &&
            target.kind === 'native' &&
            result.admission === 'independent-command-allowed'
          )
      )
    ) {
      throw new Error('SHELL_CLEANUP_INCOMPLETE: Previous shell cleanup could not be reconciled.')
    }
  }

  private commandTemporaryRoot(): string {
    return this.options.temporaryRoot ?? join(tmpdir(), 'open-science-notebook')
  }

  private async createCommandTemporaryRoot(
    target: NonNullable<NotebookSandboxInvocation['target']>
  ): Promise<{
    commandTempRoot: string
    receipt: string
    retained?: RetainedCommandRoot
  }> {
    if (this.platform === 'darwin' && target.kind === 'native') {
      // The short creation queue keeps successors from observing partially registered receipts.
      // Execution itself is never serialized by this registration queue.
      const creation = this.commandCreationQueue.then(() =>
        this.createTrackedCommandTemporaryRoot()
      )
      this.commandCreationQueue = creation.then(
        () => undefined,
        () => undefined
      )
      return creation
    }
    const ownerRoot = this.commandTemporaryRoot()
    const id = randomUUID()
    const commandTempRoot = join(ownerRoot, `command-${id}`)
    const receipt = join(ownerRoot, `command-${id}.receipt`)
    await mkdir(ownerRoot, { recursive: true, mode: 0o700 })
    const ownership =
      target.kind === 'wsl2'
        ? `wsl2 ${encodeURIComponent(target.profileId)} ${encodeURIComponent(target.distro)} ${encodeURIComponent(target.user)}`
        : 'native'
    await writeFile(receipt, `v1 command-${id} ${ownership}\n`, { flag: 'wx', mode: 0o600 })
    try {
      await mkdir(commandTempRoot, { mode: 0o700 })
    } catch (error) {
      await rm(receipt, { force: true }).catch(() => undefined)
      throw error
    }
    return { commandTempRoot, receipt }
  }

  private async removeCommandTemporaryRoot(
    root: string,
    receipt: string,
    retained:
      RetainedCommandRoot | ConfirmedShellFileCleanup | undefined = this.retainedCommandRoots.get(
      root
    )
  ): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        if (retained) await this.validateRetainedCommandRoot(root, receipt, retained)
        await rm(root, { recursive: true, force: true })
        if (retained) await this.validateRetainedCommandRoot(root, receipt, retained)
        await rm(receipt, { force: true })
        this.retainedCommandRoots.delete(root)
        return
      } catch (error) {
        // Windows readers can briefly deny deletion even after the workload's Job is empty.
        // Share one bounded retry budget across the directory and its receipt. Only retry
        // fs.rm's transient error codes; process/network cleanup must already have succeeded.
        // EACCES joins the list because Node's fs.rm retries omit it, which hosted Windows
        // runners can surface for a recently exited probe cwd.
        if (
          this.platform !== 'win32' ||
          attempt >= 5 ||
          !['EBUSY', 'EMFILE', 'ENFILE', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(
            (error as NodeJS.ErrnoException)?.code ?? ''
          )
        )
          throw error
        await delay(200 * (attempt + 1))
      }
    }
  }

  private confirmedShellFileCleanupDir(): string | undefined {
    return this.options.configRoot
      ? join(this.options.configRoot, 'notebook-file-cleanup')
      : undefined
  }

  private confirmedShellFileCleanupPath(id: string): string | undefined {
    if (!COMMAND_TEMP_ID.test(id)) return undefined
    const directory = this.confirmedShellFileCleanupDir()
    return directory ? join(directory, `${id}.json`) : undefined
  }

  private async captureShellFileCleanup(
    root: string,
    receipt: string,
    retained?: RetainedCommandRoot
  ): Promise<ConfirmedShellFileCleanup | undefined> {
    if (retained) await this.validateRetainedCommandRoot(root, receipt, retained)
    const [parent, directory, marker] = await Promise.all([
      lstat(this.commandTemporaryRoot()),
      statCommandFile(root),
      statCommandFile(receipt)
    ])
    if (!parent.isDirectory() || (directory && !directory.isDirectory()) || !marker?.isFile())
      return undefined
    const content = await readFile(receipt, 'utf8')
    if (!content.startsWith(`v1 ${basename(root)} `)) return undefined
    return {
      parent: commandFileIdentity(parent),
      ...(directory ? { root: commandFileIdentity(directory) } : {}),
      receipt: commandFileIdentity(marker),
      content
    }
  }

  private async recordShellFileCleanup(
    { projectId, sessionId }: NotebookSandboxInvocation,
    evidence: ConfirmedShellFileCleanup,
    root: string
  ): Promise<string | undefined> {
    const id = basename(root).slice('command-'.length)
    const path = this.confirmedShellFileCleanupPath(id)
    if (!path) return undefined
    try {
      // Publish evidence only after process and network cleanup have completed. The receipt can be
      // retried after Windows releases a held file or after the app restarts.
      await writeDurableJsonFile(path, JSON.stringify({ projectId, sessionId, ...evidence }))
      return id
    } catch (error) {
      this.log.warn('could not retain Notebook file cleanup evidence', diagnosticErrorFields(error))
      return undefined
    }
  }

  private async clearShellFileCleanupEvidence(root: string): Promise<void> {
    const id = basename(root).slice('command-'.length)
    const path = this.confirmedShellFileCleanupPath(id)
    if (!path) return
    await rm(path, { force: true }).catch((error) => {
      this.log.warn('could not remove Notebook file cleanup evidence', diagnosticErrorFields(error))
    })
  }

  private async readConfirmedShellFileCleanup(
    path: string,
    expected?: { projectId: string; sessionId: string }
  ): Promise<PersistedConfirmedShellFileCleanup | undefined> {
    const record = await readDurableJsonFile(
      path,
      (contents): PersistedConfirmedShellFileCleanup => {
        const evidence = JSON.parse(contents)
        if (
          typeof evidence?.projectId !== 'string' ||
          typeof evidence?.sessionId !== 'string' ||
          !isCommandFileIdentity(evidence.parent) ||
          (evidence.root !== undefined && !isCommandFileIdentity(evidence.root)) ||
          !isCommandFileIdentity(evidence.receipt) ||
          typeof evidence.content !== 'string' ||
          !evidence.content.startsWith(`v1 command-${basename(path, '.json')} `) ||
          (expected &&
            (evidence.projectId !== expected.projectId ||
              evidence.sessionId !== expected.sessionId))
        ) {
          throw new Error('Notebook file cleanup evidence does not match its owner.')
        }
        return evidence
      },
      {},
      { maxBytes: 16_384 }
    )
    return record.status === 'found' ? record.value : undefined
  }

  async retryConfirmedShellFileCleanup({
    id,
    projectId,
    sessionId
  }: {
    id: string
    projectId: string
    sessionId: string
  }): Promise<boolean> {
    const path = this.confirmedShellFileCleanupPath(id)
    if (!path) return false
    const root = join(this.commandTemporaryRoot(), `command-${id}`)
    // The in-process cleanup owner still holds the original retry authority.
    if (this.pendingTemporaryRoots.has(root)) return false
    let evidence: PersistedConfirmedShellFileCleanup | undefined
    try {
      evidence = await this.readConfirmedShellFileCleanup(path, { projectId, sessionId })
    } catch (error) {
      this.log.warn('Notebook file cleanup evidence is invalid', diagnosticErrorFields(error))
      return false
    }
    if (!evidence) return false
    await this.removeCommandTemporaryRoot(root, `${root}.receipt`, evidence)
    await rm(path, { force: true })
    return true
  }

  private async retryConfirmedShellFileCleanups(scope?: {
    projectId: string
    sessionId: string
  }): Promise<boolean> {
    const directory = this.confirmedShellFileCleanupDir()
    if (!directory) return true
    const entries = await readdir(directory, { withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return []
        throw error
      }
    )
    let allVerified = true
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const match = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/u.exec(
        entry.name
      )
      if (!match) continue
      const id = match[1]!
      const path = join(directory, entry.name)
      try {
        const evidence = await this.readConfirmedShellFileCleanup(path)
        if (!evidence) continue
        if (
          scope &&
          (evidence.projectId !== scope.projectId || evidence.sessionId !== scope.sessionId)
        ) {
          continue
        }
        const verified = await this.retryConfirmedShellFileCleanup({
          id,
          projectId: evidence.projectId,
          sessionId: evidence.sessionId
        })
        if (!verified) allVerified = false
      } catch (error) {
        allVerified = false
        this.log.warn('Notebook file cleanup recovery failed', diagnosticErrorFields(error))
      }
    }
    return allVerified
  }

  async recoverConfirmedShellFileCleanups(): Promise<void> {
    await this.retryConfirmedShellFileCleanups().catch((error) => {
      this.log.warn('Notebook file cleanup recovery failed', diagnosticErrorFields(error))
    })
  }

  private async validateRetainedCommandRoot(
    root: string,
    receipt: string,
    retained: ConfirmedShellFileCleanup & { blocked?: boolean }
  ): Promise<void> {
    const fail = (): never => {
      retained.blocked = true
      throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary identity changed.')
    }
    const parent = await lstat(this.commandTemporaryRoot()).catch(() => undefined)
    if (!parent?.isDirectory() || !sameFileIdentity(parent, retained.parent)) fail()
    for (const [path, identity, directory] of [
      [root, retained.root, true],
      [receipt, retained.receipt, false]
    ] as const) {
      const current = await lstat(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      })
      if (!current) continue
      if (
        !identity ||
        !sameFileIdentity(current, identity) ||
        (directory ? !current.isDirectory() : !current.isFile())
      )
        fail()
      if (!directory && retained.content !== undefined) {
        const content = await readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => {
          // Another completed cleanup may remove the receipt after lstat observed it.
          if (error.code === 'ENOENT') return undefined
          throw error
        })
        if (content !== undefined && content !== retained.content) fail()
      }
    }
    // Reject accidental replacement; this is not an atomic defense against a malicious
    // same-UID process racing these observations with rm.
  }

  private async createTrackedCommandTemporaryRoot(): Promise<{
    commandTempRoot: string
    receipt: string
    retained?: RetainedCommandRoot
  }> {
    const ownerRoot = this.commandTemporaryRoot()
    await mkdir(ownerRoot, { recursive: true, mode: 0o700 })
    const parent = await lstat(ownerRoot)
    if (!parent.isDirectory()) {
      throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary parent is not a directory.')
    }
    if (this.commandParentIdentity && !sameFileIdentity(parent, this.commandParentIdentity)) {
      throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary parent changed.')
    }
    this.commandParentIdentity ??= parent
    if (!this.commandRootsScanned) {
      const entries = await readdir(ownerRoot, { withFileTypes: true })
      for (const entry of entries) {
        const match = /^command-(.+)\.receipt$/u.exec(entry.name)
        if (!match) continue
        if (!entry.isFile() || !COMMAND_TEMP_ID.test(match[1]!)) {
          throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary receipt is invalid.')
        }
        const receipt = join(ownerRoot, entry.name)
        const content = await readFile(receipt, 'utf8')
        if (content !== `v1 command-${match[1]} native\n`) {
          if (/^v1 command-[0-9a-f-]{36} wsl2 /u.test(content)) continue
          throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary receipt is invalid.')
        }
        const root = join(ownerRoot, `command-${match[1]}`)
        this.retainedCommandRoots.set(root, {
          parent,
          receipt: await lstat(receipt),
          root: await lstat(root).catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return undefined
            throw error
          }),
          content,
          debt: true,
          blocked: false,
          preparationCleanupReady: false,
          recovered: true
        })
      }
      for (const entry of entries) {
        const match = /^command-(.+)$/u.exec(entry.name)
        if (!match || entry.name.endsWith('.receipt')) continue
        if (!entry.isDirectory() || !COMMAND_TEMP_ID.test(match[1]!)) {
          throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary ownership is incomplete.')
        }
        if (!entries.some((candidate) => candidate.name === `${entry.name}.receipt`)) {
          const root = join(ownerRoot, entry.name)
          const identity = await lstat(root).catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return undefined
            throw error
          })
          if (!identity) continue
          // Older versions created UUID directories without receipts. Retain this unproven
          // residue, but never adopt its cleanup authority or manufacture a receipt for it.
          this.retainedCommandRoots.set(root, {
            parent,
            root: identity,
            debt: true,
            blocked: false,
            preparationCleanupReady: false,
            recovered: true
          })
        }
      }
      this.commandRootsScanned = true
    }
    for (const [root, retained] of this.retainedCommandRoots) {
      if (!sameFileIdentity(parent, retained.parent)) {
        throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary parent changed.')
      }
      await this.validateRetainedCommandRoot(root, `${root}.receipt`, retained)
    }
    // Receipt count does not establish process liveness or resource pressure. Admission depends
    // on cleanup's independent-command permission and the identity checks above, never a global
    // count that lets one failed session exhaust every other session's ability to execute.
    const id = randomUUID()
    const commandTempRoot = join(ownerRoot, `command-${id}`)
    const receipt = `${commandTempRoot}.receipt`
    const retained: RetainedCommandRoot = {
      parent,
      debt: false,
      blocked: false,
      preparationCleanupReady: false,
      recovered: false
    }
    try {
      const handle = await open(receipt, 'wx', 0o600)
      this.retainedCommandRoots.set(commandTempRoot, retained)
      this.pendingTemporaryRoots.set(commandTempRoot, receipt)
      try {
        retained.receipt = await handle.stat()
        await handle.writeFile(`v1 command-${id} native\n`)
        retained.content = `v1 command-${id} native\n`
      } finally {
        await handle.close()
      }
      await mkdir(commandTempRoot, { mode: 0o700 })
      retained.root = await lstat(commandTempRoot)
      return { commandTempRoot, receipt, retained }
    } catch (error) {
      if (this.retainedCommandRoots.has(commandTempRoot)) {
        retained.debt = true
        retained.preparationCleanupReady = true
        await this.removeCommandTemporaryRoot(commandTempRoot, receipt).then(
          () => this.pendingTemporaryRoots.delete(commandTempRoot),
          () => undefined
        )
      }
      throw error
    }
  }

  private async reconcileCommandTemporaryRoots(
    target: Extract<NonNullable<NotebookSandboxInvocation['target']>, { kind: 'wsl2' }>
  ): Promise<void> {
    const ownerRoot = this.commandTemporaryRoot()
    await mkdir(ownerRoot, { recursive: true, mode: 0o700 })
    const entries = await readdir(ownerRoot, { withFileTypes: true })
    const receipts = new Map<string, { receipt: string; matchesTarget: boolean }>()
    for (const entry of entries) {
      const match = /^command-(.+)\.receipt$/u.exec(entry.name)
      if (!match) continue
      const id = match[1]!
      if (!entry.isFile() || !COMMAND_TEMP_ID.test(id)) {
        throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary receipt is invalid.')
      }
      const receipt = join(ownerRoot, entry.name)
      const fields = (await readFile(receipt, 'utf8')).match(
        /^v1 command-([0-9a-f-]{36}) (native|wsl2 ([^ ]+) ([^ ]+) ([^ \r\n]+))\n$/u
      )
      if (!fields || fields[1] !== id) {
        throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary receipt is invalid.')
      }
      let matchesTarget = false
      if (fields[2] !== 'native') {
        try {
          const profileId = decodeURIComponent(fields[3]!)
          const distro = decodeURIComponent(fields[4]!)
          const user = decodeURIComponent(fields[5]!)
          if (
            encodeURIComponent(profileId) !== fields[3] ||
            encodeURIComponent(distro) !== fields[4] ||
            encodeURIComponent(user) !== fields[5]
          ) {
            throw new Error('non-canonical ownership')
          }
          matchesTarget =
            profileId === target.profileId && distro === target.distro && user === target.user
        } catch {
          throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary receipt is invalid.')
        }
      }
      receipts.set(id, { receipt, matchesTarget })
    }
    for (const entry of entries) {
      const match = /^command-(.+)$/u.exec(entry.name)
      if (!match || entry.name.endsWith('.receipt')) continue
      const id = match[1]!
      if (!entry.isDirectory() || !COMMAND_TEMP_ID.test(id) || !receipts.has(id)) {
        throw new Error('SHELL_CLEANUP_INCOMPLETE: Command temporary ownership is incomplete.')
      }
    }
    for (const [id, ownership] of receipts) {
      const root = join(ownerRoot, `command-${id}`)
      // Native children can outlive the Electron parent, so a restart does not prove they stopped.
      // Their roots stay retained; only same-process verified cleanup may remove them.
      if (!ownership.matchesTarget || this.pendingTemporaryRoots.has(root)) continue
      await this.removeCommandTemporaryRoot(root, ownership.receipt)
    }
  }

  private networkAccessResult(
    hostname: string,
    status: NotebookNetworkAccessDecisionResult['status'],
    runtime: NotebookCommandRuntime | undefined,
    fields: Pick<NotebookNetworkAccessDecisionResult, 'decisionSource' | 'message'> & {
      validationReason?: string
    } = {}
  ): NotebookNetworkAccessDecisionResult {
    const level = status === 'allowedOnce' || status === 'alwaysAllowed' ? 'info' : 'warn'
    this.log[level]('network access request resolved', {
      status,
      runtime: runtime ?? 'unknown',
      ...fields
    })
    return {
      hostname,
      status,
      ...(fields.decisionSource ? { decisionSource: fields.decisionSource } : {}),
      ...(fields.message ? { message: fields.message } : {})
    }
  }

  private getOrCreateSandbox(): NotebookNetworkSandbox {
    if (!this.sandbox) {
      this.sandbox = this.createSandbox(normalizeNotebookNetworkSettings(this.settings), undefined)
    }
    return this.sandbox
  }

  private createSandbox(
    settings: NotebookNetworkSettings,
    parentProxy: Readonly<{ http?: string; https?: string; noProxy?: string }> | undefined
  ): NotebookNetworkSandbox {
    return new NotebookNetworkSandbox({
      packaged: this.options.packaged,
      policy: buildNotebookNetworkPolicy(settings),
      resources: { root: this.options.resourceRoot },
      onNetworkDestinationDecision: (decision) => this.recordNetworkDestinationDecision(decision),
      ...(parentProxy ? { parentProxy } : {}),
      ...(this.trustBundle
        ? {
            trustBundle: {
              path: this.trustBundle.path,
              certificates: this.trustBundle.certificates
            }
          }
        : {})
    })
  }

  private recordNetworkDestinationDecision(decision: NotebookNetworkDestinationDecision): void {
    try {
      const record = this.dnsEvidenceStore.record(decision)
      if (!record) return
      const fields = {
        hostname: record.hostname,
        port: record.port,
        protocol: record.protocol,
        addresses: record.addresses,
        previousAddresses: record.previousAddresses,
        changed: record.changed,
        dns: record.dns,
        policyDecision: record.policyDecision,
        outcome: record.outcome,
        decisionSource: record.decisionSource,
        ...(record.source ? { source: record.source } : {}),
        ...(record.reason ? { reason: record.reason } : {})
      }
      if (record.changed || record.outcome === 'deny') {
        this.log.warn('notebook destination DNS evidence changed', fields)
      } else {
        this.log.info('notebook destination DNS evidence recorded', fields)
      }
    } catch (error) {
      this.log.warn(
        'notebook destination DNS evidence could not be persisted',
        diagnosticErrorFields(error)
      )
    }
  }

  private async isCommandGrantAllowed(
    sessionId: string,
    projectId: string,
    runtime: NotebookCommandRuntime,
    commandText: string,
    executionActive: boolean,
    commandGrants: ReadonlySet<string>,
    allowedNetworkHosts: ReadonlySet<string>,
    request: {
      host: string
      port?: number
      protocol?: 'http' | 'https'
      signal: AbortSignal
      purpose?: 'probe' | 'block'
    },
    execution: Readonly<{
      executionReference?: string
      provenanceContext?: NotebookRunProvenanceContext
    }>
  ): Promise<boolean> {
    if (request.signal.aborted) return false
    const normalized = normalizeNetworkHostname(request.host)
    if (!normalized || !executionActive) return false
    // The gateway still enforces private-address and explicit-deny rules. Read live authority
    // on every connection/probe so another session or a later downgrade cannot inherit access.
    if (this.options.hasFullAccess?.(sessionId)) return true
    if (allowedNetworkHosts.has(normalized)) return true
    const exactGrant =
      request.port !== undefined && request.protocol
        ? destinationGrantKey(normalized, request.port, request.protocol)
        : undefined
    if (exactGrant ? commandGrants.has(exactGrant) : commandGrants.has(normalized)) {
      return true
    }
    const settings = normalizeNotebookNetworkSettings(
      this.settings ?? (await this.options.getSettings())
    )
    this.settings = settings
    const savedDestinationAllowed = (settings.destinationGrants ?? []).some((grant) => {
      if (grant.revokedAt !== undefined) return false
      if (grant.scope === 'project' && grant.projectId !== projectId) return false
      if (grant.hostname !== normalized || grant.port !== request.port) return false
      if (request.protocol !== undefined) {
        return destinationGrantAllows(grant, projectId, normalized, request.port!, request.protocol)
      }
      // CONNECT/SOCKS preflight has no protocol yet. Let classification proceed only when an
      // exact saved grant exists for this project; the final decision rechecks the protocol.
      return request.purpose === 'probe'
    })
    if (savedDestinationAllowed) return true
    if (request.purpose === 'probe') return false
    const key = blockedDestinationKey(sessionId, normalized)
    const runtimes = this.blockedDestinationCommands.get(key) ?? new Map()
    const existing = runtimes.get(runtime)
    const record = existing ?? { commands: new Map<string, BlockedCommandContext>() }
    record.commands.set(commandText, {
      ...(execution.executionReference ? { executionReference: execution.executionReference } : {}),
      ...(execution.provenanceContext ? { provenanceContext: execution.provenanceContext } : {})
    })
    if (request.port !== undefined) record.port = request.port
    if (request.protocol !== undefined) record.protocol = request.protocol
    runtimes.set(runtime, record)
    this.blockedDestinationCommands.set(key, runtimes)
    return false
  }
}

export { NotebookNetworkSandboxOwner, commandLine }
