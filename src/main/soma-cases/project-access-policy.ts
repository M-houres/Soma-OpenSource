import type { MessageSearchPage } from '../../shared/message-search'
import { parseArtifactVersionLocator } from '../../shared/artifact-version-locator'
import type { AcquireManagedPreviewRequest } from '../../shared/preview-resources'
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve as resolvePath, sep } from 'node:path'
import type {
  LoadAllSessionsResult,
  ListSessionSummariesResult
} from '../../shared/session-persistence'
import type { Project, ProjectDeletionCleanup } from '../../shared/projects'
import type {
  SomaCaseCatalogEntry,
  SomaCaseProjectReceiptInspection
} from '../../shared/soma-cases'
import type { ProjectFilesHandlers } from '../project-files/ipc'
import type { ArtifactHandlers } from '../artifacts/ipc'
import type { FileSaveCommands } from '../file-save'
import type { NotebookCommandWorkflows } from '../notebook/notebook-workflows'
import { parseNotebookInputPreviewKey } from '../../shared/notebook'
import type { ComputeHandlers } from '../compute/handler-contract'
import type { JobSummary } from '../../shared/compute'
import type { PreviewStateRepository } from '../projects/preview-repository'
import type { ProjectHandlers } from '../projects/ipc'
import type { SessionPersistenceHandlers } from '../session-persistence/ipc'
import type { ManagedFileVersionCommandOwner } from '../managed-file-versions/ipc'
import type { ManagedPreviewOwnerRegistry } from '../managed-preview-owner-registry'
import { ApplicationCommandError } from '../../shared/application-command-contract'

export type SomaCaseProjectAccessDecision =
  Readonly<{ allowed: true }> | Readonly<{ allowed: false; message: string }>

export type SomaCaseProjectAccessPolicyDependencies = Readonly<{
  inspectImportedProjectReceipt(projectId: string): Promise<SomaCaseProjectReceiptInspection>
  getPricingEligibility(
    caseId: string,
    version: string
  ): Promise<SomaCaseCatalogEntry['pricingEligibility'] | undefined>
  commerce: Readonly<{
    getCurrentAccountId(): Promise<string | undefined>
    getCaseAccess(
      caseId: string,
      version: string
    ): Promise<Readonly<{ access: string; message?: string }>>
  }>
}>

const ACCOUNT_MISMATCH_MESSAGE =
  '该付费案例项目属于另一个 Soma 账号。请登录购买该案例的账号后再查看。'
const LOGIN_REQUIRED_MESSAGE = '该付费案例项目需要登录购买该案例的 Soma 账号后才能查看。'
const OWNERSHIP_UNVERIFIED_MESSAGE = '无法确认该案例项目的账号归属。为避免跨账号读取，已阻止访问。'
const ENTITLEMENT_UNAVAILABLE_MESSAGE =
  '暂时无法验证该案例项目的访问权益。为避免跨账号读取，已阻止访问。'

export class SomaCaseProjectAccessError extends ApplicationCommandError {
  constructor(message: string = ACCOUNT_MISMATCH_MESSAGE) {
    super('project-access-denied', message)
    this.name = 'SomaCaseProjectAccessError'
  }
}

export class SomaCaseProjectAccessPolicy {
  constructor(private readonly dependencies: SomaCaseProjectAccessPolicyDependencies) {}

  private async currentAccountId(): Promise<string | undefined> {
    try {
      return await this.dependencies.commerce.getCurrentAccountId()
    } catch {
      return undefined
    }
  }

  async evaluate(projectId: string): Promise<SomaCaseProjectAccessDecision> {
    let inspection: SomaCaseProjectReceiptInspection
    try {
      inspection = await this.dependencies.inspectImportedProjectReceipt(projectId)
    } catch {
      return { allowed: false, message: OWNERSHIP_UNVERIFIED_MESSAGE }
    }
    if (inspection.status === 'missing') return { allowed: true }
    if (inspection.status === 'invalid') {
      return { allowed: false, message: OWNERSHIP_UNVERIFIED_MESSAGE }
    }
    const { receipt } = inspection

    if (receipt.entitlementAccountId) {
      const accountId = await this.currentAccountId()
      return accountId === receipt.entitlementAccountId
        ? { allowed: true }
        : { allowed: false, message: accountId ? ACCOUNT_MISMATCH_MESSAGE : LOGIN_REQUIRED_MESSAGE }
    }

    let pricingEligibility: SomaCaseCatalogEntry['pricingEligibility'] | undefined
    try {
      pricingEligibility = await this.dependencies.getPricingEligibility(
        receipt.caseId,
        receipt.version
      )
    } catch {
      return { allowed: false, message: OWNERSHIP_UNVERIFIED_MESSAGE }
    }

    // Bundled offline cases are device-local learning assets. Every other case is account-bound,
    // including a free claimed case. Unknown legacy receipts fail closed rather than becoming public.
    if (pricingEligibility === 'not-for-sale') return { allowed: true }
    if (pricingEligibility !== 'free' && pricingEligibility !== 'paid-eligible') {
      return { allowed: false, message: OWNERSHIP_UNVERIFIED_MESSAGE }
    }

    const accountId = await this.currentAccountId()
    if (!accountId) return { allowed: false, message: LOGIN_REQUIRED_MESSAGE }
    try {
      const access = await this.dependencies.commerce.getCaseAccess(receipt.caseId, receipt.version)
      return access.access === 'entitled'
        ? { allowed: true }
        : {
            allowed: false,
            message: access.message ?? ENTITLEMENT_UNAVAILABLE_MESSAGE
          }
    } catch {
      return { allowed: false, message: ENTITLEMENT_UNAVAILABLE_MESSAGE }
    }
  }

  async assertProjectAccess(projectId: string): Promise<void> {
    const decision = await this.evaluate(projectId)
    if (!decision.allowed) throw new SomaCaseProjectAccessError(decision.message)
  }

  async canAccessProject(projectId: string): Promise<boolean> {
    return (await this.evaluate(projectId)).allowed
  }

  async filterProjectIds(projectIds: readonly string[]): Promise<ReadonlySet<string>> {
    const unique = [...new Set(projectIds)]
    const decisions = await Promise.all(
      unique.map(async (projectId) => ({
        projectId,
        decision: await this.evaluate(projectId)
      }))
    )
    return new Set(
      decisions.filter(({ decision }) => decision.allowed).map(({ projectId }) => projectId)
    )
  }
}

export type SomaCaseProjectAccessGate = Readonly<{
  bind(policy: SomaCaseProjectAccessPolicy): void
  assertProjectAccess(projectId: string): Promise<void>
  canAccessProject(projectId: string): Promise<boolean>
  filterProjectIds(projectIds: readonly string[]): Promise<ReadonlySet<string>>
}>

export type SessionProjectAccessAssertion = (
  sessionId: string,
  expectedProjectId?: string
) => Promise<string>

export const createSessionProjectAccessAssertion =
  (
    resolveSessionProjectId: (sessionId: string) => Promise<string | undefined>,
    gate: SomaCaseProjectAccessGate
  ): SessionProjectAccessAssertion =>
  async (sessionId, expectedProjectId) => {
    const projectId = await resolveSessionProjectId(sessionId)
    if (!projectId) {
      throw new Error('Cannot use a Session whose Project owner is unavailable.')
    }
    if (expectedProjectId && expectedProjectId !== projectId) {
      throw new Error('Session does not belong to the requested Project.')
    }
    await gate.assertProjectAccess(projectId)
    return projectId
  }

export type ProjectSessionAvailability = Readonly<{
  withSessionAvailable<Result>(
    projectId: string,
    sessionId: string,
    operation: () => Promise<Result>
  ): Promise<Result>
  withSessionAvailableById<Result>(
    sessionId: string,
    operation: (projectId: string) => Promise<Result>
  ): Promise<Result>
}>

// Session availability owns archive/deletion ordering, but it does not know account/case
// ownership. Keep both checks on every Project-scoped Session admission so a hidden renderer path
// cannot turn a resolved Session id into access to another account's paid case Project.
export const guardProjectSessionAvailability = (
  availability: ProjectSessionAvailability,
  gate: SomaCaseProjectAccessGate
): ProjectSessionAvailability => ({
  withSessionAvailable: <Result>(
    projectId: string,
    sessionId: string,
    operation: () => Promise<Result>
  ): Promise<Result> =>
    availability.withSessionAvailable(projectId, sessionId, async () => {
      await gate.assertProjectAccess(projectId)
      return operation()
    }),
  withSessionAvailableById: <Result>(
    sessionId: string,
    operation: (projectId: string) => Promise<Result>
  ): Promise<Result> =>
    availability.withSessionAvailableById(sessionId, async (projectId) => {
      await gate.assertProjectAccess(projectId)
      return operation(projectId)
    })
})

export const createSomaCaseProjectAccessGate = (): SomaCaseProjectAccessGate => {
  let policy: SomaCaseProjectAccessPolicy | undefined
  const bound = (): SomaCaseProjectAccessPolicy => {
    if (!policy) throw new Error('Soma case project access policy is not ready.')
    return policy
  }
  return Object.freeze({
    bind: (next: SomaCaseProjectAccessPolicy): void => {
      if (policy) throw new Error('Soma case project access policy is already bound.')
      policy = next
    },
    assertProjectAccess: (projectId: string) => bound().assertProjectAccess(projectId),
    canAccessProject: (projectId: string) => bound().canAccessProject(projectId),
    filterProjectIds: (projectIds: readonly string[]) => bound().filterProjectIds(projectIds)
  })
}

const filterById = async <T>(
  items: readonly T[],
  gate: SomaCaseProjectAccessGate,
  projectId: (item: T) => string
): Promise<T[]> => {
  const allowed = await gate.filterProjectIds(items.map(projectId))
  return items.filter((item) => allowed.has(projectId(item)))
}

export const guardProjectHandlers = (
  handlers: ProjectHandlers,
  gate: SomaCaseProjectAccessGate
): ProjectHandlers => ({
  list: async () => filterById(await handlers.list(), gate, (project) => project.id),
  get: async (id: string): Promise<Project | null> =>
    (await gate.canAccessProject(id)) ? handlers.get(id) : null,
  create: handlers.create,
  ensureDefaultResearch: handlers.ensureDefaultResearch,
  update: async (request) => {
    await gate.assertProjectAccess(request.id)
    return handlers.update(request)
  },
  updateArchive: async (request) => {
    await gate.assertProjectAccess(request.id)
    return handlers.updateArchive(request)
  },
  refreshResourceLock: async (request) => {
    await gate.assertProjectAccess(request.id)
    return handlers.refreshResourceLock(request)
  },
  delete: async (id: string) => {
    await gate.assertProjectAccess(id)
    return handlers.delete(id)
  },
  listDeletionCleanup: async (): Promise<ProjectDeletionCleanup[]> =>
    filterById(await handlers.listDeletionCleanup(), gate, (item) => item.projectId),
  retryDeletionCleanup: handlers.retryDeletionCleanup
})

const emptyArtifactSearch = (): Awaited<ReturnType<ProjectFilesHandlers['searchArtifacts']>> => ({
  primary: { items: [], totalCount: 0 },
  other: [],
  isIndexComplete: true
})

export const guardProjectFilesHandlers = (
  handlers: ProjectFilesHandlers,
  gate: SomaCaseProjectAccessGate
): ProjectFilesHandlers => ({
  getOverview: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getOverview(request)
  },
  listFiles: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.listFiles(request)
  },
  readExportFiles: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.readExportFiles(request)
  },
  resolveFile: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.resolveFile(request)
  },
  listArtifactGroups: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.listArtifactGroups(request)
  },
  searchArtifacts: async (request) => {
    const requestedIds = [...request.primaryProjectIds, ...request.otherProjectIds]
    const allowed = await gate.filterProjectIds(requestedIds)
    if (allowed.size === 0) return emptyArtifactSearch()
    const filteredRequest = {
      ...request,
      primaryProjectIds: request.primaryProjectIds.filter((id) => allowed.has(id)),
      otherProjectIds: request.otherProjectIds.filter((id) => allowed.has(id))
    }
    const result = await handlers.searchArtifacts(filteredRequest)
    return {
      ...result,
      primary: {
        ...result.primary,
        items: result.primary.items.filter((item) => allowed.has(item.projectId))
      },
      other: result.other.filter((item) => allowed.has(item.projectId))
    }
  },
  repairIndex: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.repairIndex(request)
  }
})

export const guardPreviewStateRepository = (
  repository: Pick<PreviewStateRepository, 'get' | 'save' | 'delete'>,
  gate: SomaCaseProjectAccessGate
): Pick<PreviewStateRepository, 'get' | 'save' | 'delete'> => ({
  get: async (projectId: string) =>
    (await gate.canAccessProject(projectId)) ? repository.get(projectId) : null,
  save: async (projectId, state, expectedRevision) => {
    await gate.assertProjectAccess(projectId)
    return repository.save(projectId, state, expectedRevision)
  },
  delete: async (projectId: string) => {
    await gate.assertProjectAccess(projectId)
    return repository.delete(projectId)
  }
})

export const guardArtifactHandlers = (
  handlers: ArtifactHandlers,
  gate: SomaCaseProjectAccessGate,
  options: Readonly<{
    resolveFinalizeProjectId?: (claimId: string) => string | undefined
  }> = {}
): ArtifactHandlers => ({
  ...handlers,
  finalizeRunArtifacts: async (request) => {
    const projectId = options.resolveFinalizeProjectId?.(request.claimId)
    if (projectId) await gate.assertProjectAccess(projectId)
    return handlers.finalizeRunArtifacts(request)
  },
  reconcilePendingArtifacts: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.reconcilePendingArtifacts(request)
  },
  openFile: async (request) => {
    const locator = parseArtifactVersionLocator(request.path)
    if (locator) await gate.assertProjectAccess(locator.projectId)
    return handlers.openFile(request)
  },
  readPreview: async (request) => {
    const projectId = request.projectId ?? parseArtifactVersionLocator(request.path)?.projectId
    if (projectId) await gate.assertProjectAccess(projectId)
    return handlers.readPreview(request)
  },
  getLineage: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getLineage(request)
  },
  getVersionLiterature: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getVersionLiterature(request)
  },
  getVersionProvenance: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getVersionProvenance(request)
  },
  getVersionExecution: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getVersionExecution(request)
  },
  getVersionMessages: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getVersionMessages(request)
  },
  getVersionReview: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getVersionReview(request)
  },
  getCodeReconstruction: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.getCodeReconstruction(request)
  },
  generateCodeReconstruction: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.generateCodeReconstruction(request)
  },
  resolveVersionDescriptors: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.resolveVersionDescriptors(request)
  }
})

export const assertArtifactPathProjectAccess = async (
  dataRoot: string,
  filePath: string,
  gate: SomaCaseProjectAccessGate
): Promise<void> => {
  const artifactRoot = await realpath(resolvePath(dataRoot, 'artifacts'))
  const relativePath = relative(artifactRoot, resolvePath(filePath))
  if (
    !relativePath ||
    relativePath === '..' ||
    relativePath.startsWith('..' + sep) ||
    isAbsolute(relativePath)
  ) {
    throw new Error('Artifact file is outside artifact storage.')
  }
  const [projectId] = relativePath.split(sep)
  if (!projectId) throw new Error('Artifact file has no Project owner.')
  await gate.assertProjectAccess(projectId)
}

const denyManagedFileVersionAccess = (
  error: unknown
): { ok: false; error: { code: 'PERMISSION_DENIED'; message: string } } => {
  if (error instanceof SomaCaseProjectAccessError) {
    return { ok: false, error: { code: 'PERMISSION_DENIED', message: error.message } }
  }
  throw error
}

export const guardManagedFileVersionHandlers = (
  handlers: ManagedFileVersionCommandOwner,
  gate: SomaCaseProjectAccessGate
): ManagedFileVersionCommandOwner => {
  const deny = async (
    projectId: string
  ): Promise<ReturnType<typeof denyManagedFileVersionAccess> | undefined> => {
    try {
      await gate.assertProjectAccess(projectId)
      return undefined
    } catch (error) {
      return denyManagedFileVersionAccess(error)
    }
  }

  return {
    inspect: async (request) => (await deny(request.projectId)) ?? handlers.inspect(request),
    saveTextEdit: async (request) =>
      (await deny(request.projectId)) ?? handlers.saveTextEdit(request),
    diffText: async (invocation) => {
      const request = invocation.args[0]
      if (!request || typeof request.projectId !== 'string') {
        return {
          ok: false,
          error: { code: 'INVALID_REQUEST', message: 'Managed file Project is missing.' }
        }
      }
      return (await deny(request.projectId)) ?? handlers.diffText(invocation)
    },
    cancelDiff: handlers.cancelDiff
  }
}

export const guardFileSaveCommands = (
  commands: FileSaveCommands,
  gate: SomaCaseProjectAccessGate
): FileSaveCommands => ({
  ...commands,
  'file:save-managed': async (invocation) => {
    const request = invocation.args[0]
    if (request.source === 'artifact' || request.source === 'upload') {
      await gate.assertProjectAccess(request.projectId)
    } else if (request.source === 'notebook-input') {
      await assertNotebookInputPreviewAccess(request.path, gate)
    }
    return commands['file:save-managed'](invocation)
  },
  'file:save-session-artifacts': async (invocation) => {
    await gate.assertProjectAccess(invocation.args[0].projectId)
    return commands['file:save-session-artifacts'](invocation)
  },
  'file:save-project-artifacts': async (invocation) => {
    await gate.assertProjectAccess(invocation.args[0].projectId)
    return commands['file:save-project-artifacts'](invocation)
  }
})

export const guardNotebookCommandWorkflows = (
  workflows: NotebookCommandWorkflows,
  gate: SomaCaseProjectAccessGate
): NotebookCommandWorkflows => {
  const access = async (request: { projectId?: string }): Promise<void> => {
    if (typeof request.projectId === 'string' && request.projectId) {
      await gate.assertProjectAccess(request.projectId)
    }
  }
  return {
    runIndex: async (request) => (await access(request), workflows.runIndex(request)),
    state: async (request) => (await access(request), workflows.state(request)),
    projectActivity: async (request) => (await access(request), workflows.projectActivity(request)),
    inspectNamespace: async (request) => (
      await access(request),
      workflows.inspectNamespace(request)
    ),
    reference: async (request) => (await access(request), workflows.reference(request)),
    beginCodeCell: async (request) => (await access(request), workflows.beginCodeCell(request)),
    appendCodeCell: async (request) => (await access(request), workflows.appendCodeCell(request)),
    abortCodeCell: async (request) => (await access(request), workflows.abortCodeCell(request)),
    finishCodeCell: async (request) => (await access(request), workflows.finishCodeCell(request)),
    runCell: async (request) => (await access(request), workflows.runCell(request)),
    execute: async (request) => (await access(request), workflows.execute(request)),
    exportIpynb: async (request) => (await access(request), workflows.exportIpynb(request)),
    exportIpynbAll: async (request) => (await access(request), workflows.exportIpynbAll(request)),
    restart: async (request) => (await access(request), workflows.restart(request)),
    shutdown: async (request) => (await access(request), workflows.shutdown(request)),
    getBackgroundRun: async (request) => (
      await access(request),
      workflows.getBackgroundRun(request)
    ),
    cancelBackgroundRun: async (request) => (
      await access(request),
      workflows.cancelBackgroundRun(request)
    )
  }
}

export const assertNotebookInputPreviewAccess = async (
  path: string,
  gate: Pick<SomaCaseProjectAccessGate, 'assertProjectAccess'>
): Promise<void> => {
  await gate.assertProjectAccess(parseNotebookInputPreviewKey(path).projectId)
}

// Every renderer-accessible preview source must pass the same Project check before its bytes are
// opened. Path-backed local/literature previews remain device-scoped unless they carry a Project.
export const assertManagedPreviewRequestAccess = async (
  request: AcquireManagedPreviewRequest,
  gate: Pick<SomaCaseProjectAccessGate, 'assertProjectAccess'>
): Promise<void> => {
  if (request.source === 'artifact' || request.source === 'upload') {
    await gate.assertProjectAccess(request.projectId)
    return
  }
  if (request.source === 'notebook-input') {
    await assertNotebookInputPreviewAccess(request.path, gate)
    return
  }
  if (request.projectId) await gate.assertProjectAccess(request.projectId)
}

export const guardManagedPreviewOwnerRegistry = (
  owners: ManagedPreviewOwnerRegistry,
  gate: Pick<SomaCaseProjectAccessGate, 'assertProjectAccess'>
): ManagedPreviewOwnerRegistry => ({
  acquire: async (lease, request) => {
    await assertManagedPreviewRequestAccess(request, gate)
    return owners.acquire(lease, request)
  },
  readRange: (lease, request) => owners.readRange(lease, request),
  release: (lease, request) => owners.release(lease, request),
  register: (lease) => owners.register(lease)
})

export const guardComputeHandlers = (
  handlers: ComputeHandlers,
  gate: SomaCaseProjectAccessGate,
  resolve: Readonly<{
    resolveSessionProjectId(sessionId: string): Promise<string | undefined>
    resolveJobProjectId(jobId: string): Promise<string | undefined>
  }>
): ComputeHandlers => {
  const resolveJobProject = async (job: JobSummary): Promise<string | undefined> => {
    if (job.project_id) return job.project_id
    try {
      return await resolve.resolveSessionProjectId(job.session_id)
    } catch {
      return undefined
    }
  }
  const filterJobs = async (jobs: JobSummary[]): Promise<JobSummary[]> => {
    const projectIds = await Promise.all(jobs.map(resolveJobProject))
    const allowed = await gate.filterProjectIds(
      projectIds.filter((projectId): projectId is string => projectId !== undefined)
    )
    return jobs.filter((_, index) => {
      const projectId = projectIds[index]
      return projectId !== undefined && allowed.has(projectId)
    })
  }
  const assertJob = async (jobId: string): Promise<void> => {
    const projectId = await resolve.resolveJobProjectId(jobId)
    if (!projectId) {
      throw new SomaCaseProjectAccessError(
        '无法确认该 Compute 任务的项目归属。为避免跨账号或跨项目读取，已阻止操作。'
      )
    }
    await gate.assertProjectAccess(projectId)
  }
  const assertSession = async (sessionId: string): Promise<string> => {
    const projectId = await resolve.resolveSessionProjectId(sessionId)
    if (!projectId) throw new Error('Session not found: ' + sessionId)
    await gate.assertProjectAccess(projectId)
    return projectId
  }

  return {
    ...handlers,
    jobsList: async (filter) => {
      if ('nonTerminal' in filter) return filterJobs(await handlers.jobsList(filter))
      if ('projectId' in filter) {
        await gate.assertProjectAccess(filter.projectId)
        return filterJobs(await handlers.jobsList(filter))
      }
      const projectId = await resolve.resolveSessionProjectId(filter.sessionId)
      if (!projectId) return []
      await gate.assertProjectAccess(projectId)
      return filterJobs(await handlers.jobsList(filter))
    },
    jobsCancel: async (request) => {
      await assertJob(request.jobId)
      return handlers.jobsCancel(request)
    },
    jobsRetryHarvest: async (request) => {
      await assertJob(request.jobId)
      return handlers.jobsRetryHarvest(request)
    },
    jobsSetRemoteCleanup: async (request) => {
      await assertJob(request.jobId)
      return handlers.jobsSetRemoteCleanup(request)
    },
    jobsPendingNotification: async (filter) =>
      filterJobs(await handlers.jobsPendingNotification(filter)),
    jobsMarkConsumed: async (sessionId, jobIds) => {
      await assertSession(sessionId)
      for (const jobId of jobIds) await assertJob(jobId)
      return handlers.jobsMarkConsumed(sessionId, jobIds)
    },
    jobsTransitionAnalysis: async (request) => {
      await assertSession(request.sessionId)
      for (const jobId of request.jobIds) await assertJob(jobId)
      return filterJobs(await handlers.jobsTransitionAnalysis(request))
    },
    setSessionConcurrencyLimit: async (sessionId, limit) => {
      await assertSession(sessionId)
      return handlers.setSessionConcurrencyLimit(sessionId, limit)
    },
    getSessionConcurrencyStatus: async (sessionId) => {
      await assertSession(sessionId)
      return handlers.getSessionConcurrencyStatus(sessionId)
    },
    download: async (providerId, remotePath, dest) => {
      if (dest.kind === 'artifact') await gate.assertProjectAccess(dest.projectId)
      return handlers.download(providerId, remotePath, dest)
    }
  }
}

const filterSessionCatalog = async <
  TSession extends Readonly<{ id: string; projectId: string }>,
  TResult extends Readonly<{
    sessions: TSession[]
    manifest: Readonly<{ version: 1; lastSessionId?: string }>
  }>
>(
  result: TResult,
  gate: SomaCaseProjectAccessGate
): Promise<TResult> => {
  const allowed = await gate.filterProjectIds(result.sessions.map(({ projectId }) => projectId))
  const sessions = result.sessions.filter(({ projectId }) => allowed.has(projectId))
  const lastSessionId =
    result.manifest.lastSessionId && sessions.some(({ id }) => id === result.manifest.lastSessionId)
      ? result.manifest.lastSessionId
      : undefined
  return {
    ...result,
    sessions,
    manifest: {
      version: result.manifest.version,
      ...(lastSessionId ? { lastSessionId } : {})
    }
  }
}

const emptyMessageSearch = (): MessageSearchPage => ({
  items: [],
  totalCount: 0,
  isComplete: true
})

export const guardSessionPersistenceHandlers = (
  handlers: SessionPersistenceHandlers,
  gate: SomaCaseProjectAccessGate
): SessionPersistenceHandlers => ({
  ...handlers,
  retryRuntimeTerminalCommit: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.retryRuntimeTerminalCommit(request)
  },
  searchMessages: async (request) => {
    const allowed = await gate.filterProjectIds(request.projectIds)
    if (allowed.size === 0) return emptyMessageSearch()
    const result = await handlers.searchMessages({
      ...request,
      projectIds: request.projectIds.filter((id) => allowed.has(id))
    })
    const items = result.items.filter(({ projectId }) => allowed.has(projectId))
    return { ...result, items, totalCount: items.length }
  },
  loadAll: async (): Promise<LoadAllSessionsResult> =>
    filterSessionCatalog(await handlers.loadAll(), gate),
  list: async (): Promise<ListSessionSummariesResult> =>
    filterSessionCatalog(await handlers.list(), gate),
  loadOne: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.loadOne(request)
  },
  saveSession: async (session, options, authority) => {
    await gate.assertProjectAccess(session.projectId)
    return authority
      ? handlers.saveSession(session, options, authority)
      : handlers.saveSession(session, options)
  },
  setDelegationPolicy: async (projectId, sessionId, policy) => {
    await gate.assertProjectAccess(projectId)
    return handlers.setDelegationPolicy(projectId, sessionId, policy)
  },
  updateArchive: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.updateArchive(request)
  },
  deleteSession: async (request) => {
    await gate.assertProjectAccess(request.projectId)
    return handlers.deleteSession(request)
  }
})
