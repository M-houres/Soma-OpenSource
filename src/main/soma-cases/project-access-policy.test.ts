import { describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Project } from '../../shared/projects'
import { createArtifactVersionLocator } from '../../shared/artifact-version-locator'
import type {
  SomaCaseProjectReceipt,
  SomaCaseProjectReceiptInspection
} from '../../shared/soma-cases'
import type { ProjectFilesHandlers } from '../project-files/ipc'
import type { ArtifactHandlers } from '../artifacts/ipc'
import type { FileSaveCommands } from '../file-save'
import type { ManagedFileVersionCommandOwner } from '../managed-file-versions/ipc'
import type { NotebookCommandWorkflows } from '../notebook/notebook-workflows'
import type { ProjectHandlers } from '../projects/ipc'
import type { SessionPersistenceHandlers } from '../session-persistence/ipc'
import type { ComputeHandlers } from '../compute/handler-contract'
import type { JobSummary } from '../../shared/compute'
import { createNotebookInputPreviewKey } from '../../shared/notebook'

import {
  createSessionProjectAccessAssertion,
  createSomaCaseProjectAccessGate,
  assertArtifactPathProjectAccess,
  assertNotebookInputPreviewAccess,
  guardArtifactHandlers,
  guardComputeHandlers,
  guardFileSaveCommands,
  guardManagedPreviewOwnerRegistry,
  guardManagedFileVersionHandlers,
  guardNotebookCommandWorkflows,
  guardProjectFilesHandlers,
  guardProjectHandlers,
  guardProjectSessionAvailability,
  guardSessionPersistenceHandlers,
  SomaCaseProjectAccessPolicy
} from './project-access-policy'

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111'
const ACCOUNT_B = '22222222-2222-4222-8222-222222222222'

const receipt = (overrides: Partial<SomaCaseProjectReceipt> = {}): SomaCaseProjectReceipt => ({
  schemaVersion: 1,
  caseId: 'verified-case-001',
  version: '1.0.0',
  title: 'Complex case',
  importedAt: '2026-10-22T00:00:00.000Z',
  ...overrides
})

const project = (id: string): Project => ({
  id,
  name: id,
  description: '',
  isExample: false,
  createdAt: 1,
  updatedAt: 2
})

const createPolicy = ({
  receipts = {},
  inspections = {},
  accountId,
  pricingEligibility,
  access = 'entitled',
  accessMessage
}: {
  receipts?: Record<string, SomaCaseProjectReceipt>
  inspections?: Record<string, SomaCaseProjectReceiptInspection>
  accountId?: string
  pricingEligibility?: 'free' | 'paid-eligible' | 'not-for-sale'
  access?: string
  accessMessage?: string
} = {}) => {
  const getCurrentAccountId = vi.fn(async () => accountId)
  const getCaseAccess = vi.fn(async () => ({
    access,
    ...(accessMessage ? { message: accessMessage } : {})
  }))
  const policy = new SomaCaseProjectAccessPolicy({
    inspectImportedProjectReceipt: vi.fn(
      async (projectId) =>
        inspections[projectId] ??
        (receipts[projectId]
          ? { status: 'valid' as const, receipt: receipts[projectId] }
          : { status: 'missing' as const })
    ),
    getPricingEligibility: vi.fn(async () => pricingEligibility),
    commerce: { getCurrentAccountId, getCaseAccess }
  })
  return { policy, getCurrentAccountId, getCaseAccess }
}

const bind = (policy: SomaCaseProjectAccessPolicy) => {
  const gate = createSomaCaseProjectAccessGate()
  gate.bind(policy)
  return gate
}

const projectHandlers = (): ProjectHandlers => ({
  list: vi.fn(async () => [project('ordinary-project'), project('case-project')]),
  get: vi.fn(async (id: string) => project(id)),
  create: vi.fn(async () => project('created-project')),
  ensureDefaultResearch: vi.fn(async () => ({
    project: project('created-project'),
    created: true
  })),
  update: vi.fn(async () => project('case-project')),
  updateArchive: vi.fn(async () => project('case-project')),
  refreshResourceLock: vi.fn(async () => ({ status: 'updated' as const, resourceCount: 0 })),
  delete: vi.fn(async () => ({ status: 'deleted' as const })),
  listDeletionCleanup: vi.fn(async () => []),
  retryDeletionCleanup: vi.fn(async () => undefined)
})

describe('Soma case Project access policy', () => {
  it('keeps ordinary local Projects device-scoped', async () => {
    const { policy, getCurrentAccountId, getCaseAccess } = createPolicy()
    await expect(policy.evaluate('ordinary-project')).resolves.toEqual({ allowed: true })
    expect(getCurrentAccountId).not.toHaveBeenCalled()
    expect(getCaseAccess).not.toHaveBeenCalled()
  })

  it('fails closed when an import receipt exists but is invalid', async () => {
    const { policy, getCurrentAccountId, getCaseAccess } = createPolicy({
      inspections: { 'case-project': { status: 'invalid' } }
    })

    await expect(policy.evaluate('case-project')).resolves.toEqual({
      allowed: false,
      message: '无法确认该案例项目的账号归属。为避免跨账号读取，已阻止访问。'
    })
    expect(getCurrentAccountId).not.toHaveBeenCalled()
    expect(getCaseAccess).not.toHaveBeenCalled()
  })

  it('hides and blocks an account-bound case Project from another account', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const handlers = projectHandlers()
    const guarded = guardProjectHandlers(handlers, bind(policy))

    await expect(guarded.list()).resolves.toEqual([project('ordinary-project')])
    await expect(guarded.get('case-project')).resolves.toBeNull()
    await expect(
      guarded.update({ id: 'case-project', expectedUpdatedAt: 2 })
    ).rejects.toThrow('属于另一个 Soma 账号')
    await expect(guarded.refreshResourceLock({ id: 'case-project' })).rejects.toThrow(
      '属于另一个 Soma 账号'
    )
    await expect(guarded.delete('case-project')).rejects.toThrow('属于另一个 Soma 账号')
    expect(handlers.update).not.toHaveBeenCalled()
    expect(handlers.refreshResourceLock).not.toHaveBeenCalled()
    expect(handlers.delete).not.toHaveBeenCalled()
  })

  it('allows the owning account to open its case Project', async () => {
    const { policy, getCaseAccess } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_A
    })
    await expect(policy.evaluate('case-project')).resolves.toEqual({ allowed: true })
    expect(getCaseAccess).not.toHaveBeenCalled()
  })

  it('rechecks entitlement for a legacy commercial receipt without an account binding', async () => {
    const { policy, getCaseAccess } = createPolicy({
      receipts: { 'case-project': receipt() },
      accountId: ACCOUNT_B,
      pricingEligibility: 'paid-eligible',
      access: 'purchase-required',
      accessMessage: '需要购买该案例'
    })

    await expect(policy.evaluate('case-project')).resolves.toEqual({
      allowed: false,
      message: '需要购买该案例'
    })
    expect(getCaseAccess).toHaveBeenCalledWith('verified-case-001', '1.0.0')
  })

  it('keeps bundled offline cases available without a Soma account', async () => {
    const { policy, getCurrentAccountId, getCaseAccess } = createPolicy({
      receipts: { 'case-project': receipt() },
      pricingEligibility: 'not-for-sale'
    })
    await expect(policy.evaluate('case-project')).resolves.toEqual({ allowed: true })
    expect(getCurrentAccountId).not.toHaveBeenCalled()
    expect(getCaseAccess).not.toHaveBeenCalled()
  })

  it('fails closed when a legacy receipt cannot be matched to a local case', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt() },
      accountId: ACCOUNT_A
    })
    await expect(policy.evaluate('case-project')).resolves.toMatchObject({ allowed: false })
  })
})

describe('Soma case Project access wrappers', () => {
  it('filters inaccessible Sessions and message searches', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const handlers = {
      listRuntimeTerminalFailures: vi.fn(async () => []),
      retryRuntimeTerminalCommit: vi.fn(async () => undefined),
      searchMessages: vi.fn(async (request) => ({
        items: request.projectIds.map((projectId: string) => ({
          projectId,
          sessionId: `${projectId}-session`,
          sessionTitle: projectId,
          sessionNumber: 1,
          messageId: 'message-1',
          role: 'user' as const,
          content: 'content',
          createdAt: 1
        })),
        totalCount: request.projectIds.length,
        isComplete: true
      })),
      loadAll: vi.fn(async () => ({
        sessions: [
          { id: 'ordinary-session', projectId: 'ordinary-project' },
          { id: 'case-session', projectId: 'case-project' }
        ],
        manifest: { version: 1 as const, lastSessionId: 'case-session' }
      })),
      list: vi.fn(async () => ({
        sessions: [
          { id: 'ordinary-session', projectId: 'ordinary-project' },
          { id: 'case-session', projectId: 'case-project' }
        ],
        manifest: { version: 1 as const, lastSessionId: 'case-session' }
      })),
      loadUsage: vi.fn(async () => ({
        sessionCreatedAt: [],
        messageCreatedAt: [],
        inputTokens: 0,
        outputTokens: 0
      })),
      loadOne: vi.fn(),
      saveSession: vi.fn(),
      setDelegationPolicy: vi.fn(),
      updateArchive: vi.fn(),
      deleteSession: vi.fn(),
      saveManifest: vi.fn()
    } as unknown as SessionPersistenceHandlers
    const guarded = guardSessionPersistenceHandlers(handlers, gate)

    await expect(guarded.loadAll()).resolves.toMatchObject({
      sessions: [{ id: 'ordinary-session', projectId: 'ordinary-project' }],
      manifest: { version: 1 }
    })
    await expect(guarded.list()).resolves.toMatchObject({
      sessions: [{ id: 'ordinary-session', projectId: 'ordinary-project' }]
    })
    await expect(
      guarded.searchMessages({
        projectIds: ['ordinary-project', 'case-project'],
        query: 'content',
        limit: 10
      })
    ).resolves.toMatchObject({ items: [{ projectId: 'ordinary-project' }], totalCount: 1 })
    expect(handlers.searchMessages).toHaveBeenCalledWith(
      expect.objectContaining({ projectIds: ['ordinary-project'] })
    )
  })

  it('removes inaccessible Project ids from artifact search', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const handlers = {
      getOverview: vi.fn(),
      listFiles: vi.fn(),
      readExportFiles: vi.fn(),
      resolveFile: vi.fn(),
      listArtifactGroups: vi.fn(),
      searchArtifacts: vi.fn(async (request) => ({
        primary: {
          items: request.primaryProjectIds.map((projectId: string) => ({ projectId })),
          totalCount: request.primaryProjectIds.length
        },
        other: request.otherProjectIds.map((projectId: string) => ({ projectId })),
        isIndexComplete: true
      })),
      repairIndex: vi.fn()
    } as unknown as ProjectFilesHandlers
    const guarded = guardProjectFilesHandlers(handlers, gate)

    await expect(
      guarded.searchArtifacts({
        primaryProjectIds: ['ordinary-project', 'case-project'],
        otherProjectIds: ['case-project'],
        filenameContains: '',
        primaryLimit: 10,
        otherLimit: 1
      })
    ).resolves.toMatchObject({
      primary: { items: [{ projectId: 'ordinary-project' }] },
      other: []
    })
    expect(handlers.searchArtifacts).toHaveBeenCalledWith(
      expect.objectContaining({ primaryProjectIds: ['ordinary-project'], otherProjectIds: [] })
    )
  })

  it('blocks Artifact previews and provenance from another account', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const handlers = {
      finalizeRunArtifacts: vi.fn(),
      reconcilePendingArtifacts: vi.fn(),
      openFile: vi.fn(),
      readPreview: vi.fn(),
      getLineage: vi.fn(),
      getVersionLiterature: vi.fn(),
      getVersionProvenance: vi.fn(),
      getVersionExecution: vi.fn(),
      getVersionMessages: vi.fn(),
      getVersionReview: vi.fn(),
      getCodeReconstruction: vi.fn(),
      generateCodeReconstruction: vi.fn(),
      resolveVersionDescriptors: vi.fn()
    } as unknown as ArtifactHandlers
    const guarded = guardArtifactHandlers(handlers, gate)
    const locator = createArtifactVersionLocator({
      projectId: 'case-project',
      appSessionId: 'session-1',
      artifactId: 'artifact-1',
      versionId: 'version-1'
    })

    await expect(guarded.readPreview({ path: locator })).rejects.toThrow(
      '属于另一个 Soma 账号'
    )
    await expect(
      guarded.getVersionProvenance({
        projectId: 'case-project',
        appSessionId: 'session-1',
        artifactId: 'artifact-1',
        versionId: 'version-1'
      })
    ).rejects.toThrow('属于另一个 Soma 账号')
    expect(handlers.readPreview).not.toHaveBeenCalled()
    expect(handlers.getVersionProvenance).not.toHaveBeenCalled()
  })

  it('blocks managed file versions from another account', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const handlers = {
      inspect: vi.fn(async () => ({ ok: true as const, value: { fileId: 'file-1' } })),
      saveTextEdit: vi.fn(async () => ({ ok: true as const, value: { kind: 'noop' } })),
      diffText: vi.fn(async () => ({ ok: true as const, value: { lines: [] } })),
      cancelDiff: vi.fn(() => ({ ok: true as const, value: { cancelled: true } }))
    } as unknown as ManagedFileVersionCommandOwner
    const guarded = guardManagedFileVersionHandlers(handlers, gate)
    const identity = {
      source: 'artifact' as const,
      projectId: 'case-project',
      fileId: 'file-1'
    }

    await expect(guarded.inspect(identity)).resolves.toMatchObject({
      ok: false,
      error: { code: 'PERMISSION_DENIED' }
    })
    await expect(
      guarded.saveTextEdit({
        ...identity,
        basedOnVersionId: 'version-1',
        expectedHeadVersionId: 'version-1',
        content: '# edited',
        operationId: 'operation-1'
      })
    ).resolves.toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } })
    await expect(
      guarded.diffText({
        callerContext: {} as never,
        callerLease: {} as never,
        args: [{ ...identity, versionId: 'version-1', requestId: 'request-1' }]
      })
    ).resolves.toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } })
    expect(handlers.inspect).not.toHaveBeenCalled()
    expect(handlers.saveTextEdit).not.toHaveBeenCalled()
    expect(handlers.diffText).not.toHaveBeenCalled()
  })

  it('blocks project artifact exports from another account', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const commands = {
      'file:save-blob': vi.fn(),
      'file:save-managed': vi.fn(),
      'file:save-session-artifacts': vi.fn(),
      'file:save-project-artifacts': vi.fn()
    } as unknown as FileSaveCommands
    const guarded = guardFileSaveCommands(commands, gate)
    const invocation = (request: unknown) =>
      ({
        callerContext: {} as never,
        callerLease: {} as never,
        args: [request] as never
      }) as never

    await expect(
      guarded['file:save-project-artifacts'](
        invocation({ projectId: 'case-project', suggestedArchiveName: 'case', files: [] })
      )
    ).rejects.toThrow('属于另一个 Soma 账号')
    await expect(
      guarded['file:save-managed'](
        invocation({
          source: 'artifact',
          projectId: 'case-project',
          fileId: 'file-1',
          suggestedName: 'result.md'
        })
      )
    ).rejects.toThrow('属于另一个 Soma 账号')
    await expect(
      guarded['file:save-managed'](
        invocation({
          source: 'notebook-input',
          path: createNotebookInputPreviewKey({
            projectId: 'case-project',
            sourceKind: 'artifact-version',
            sourceFileId: 'file-1',
            inputFileVersionId: 'version-1'
          }),
          suggestedName: 'result.xlsx'
        })
      )
    ).rejects.toThrow('属于另一个 Soma 账号')
    expect(commands['file:save-project-artifacts']).not.toHaveBeenCalled()
    expect(commands['file:save-managed']).not.toHaveBeenCalled()
  })

  it('blocks raw Artifact paths owned by another account after path resolution', async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'soma-artifact-access-'))
    try {
      await mkdir(join(dataRoot, 'artifacts', 'case-project'), { recursive: true })
      const { policy } = createPolicy({
        receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
        accountId: ACCOUNT_B
      })
      const gate = bind(policy)

      await expect(
        assertArtifactPathProjectAccess(
          dataRoot,
          join(dataRoot, 'artifacts', 'case-project', 'session-1', 'file.txt'),
          gate
        )
      ).rejects.toThrow(/Soma/)
    } finally {
      await rm(dataRoot, { recursive: true, force: true })
    }
  })

  it('blocks finalization when the opaque claim belongs to another account', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const handlers = {
      finalizeRunArtifacts: vi.fn(async () => [])
    } as unknown as ArtifactHandlers
    const guarded = guardArtifactHandlers(handlers, gate, {
      resolveFinalizeProjectId: () => 'case-project'
    })

    await expect(
      guarded.finalizeRunArtifacts({ claimId: 'claim-a', messageId: 'message-1' })
    ).rejects.toThrow(/Soma/)
    expect(handlers.finalizeRunArtifacts).not.toHaveBeenCalled()
  })

  it('blocks Notebook workflows and preview capabilities from another account', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const workflows = {
      runIndex: vi.fn(),
      state: vi.fn(),
      projectActivity: vi.fn(),
      inspectNamespace: vi.fn(),
      reference: vi.fn(),
      beginCodeCell: vi.fn(),
      appendCodeCell: vi.fn(),
      abortCodeCell: vi.fn(),
      finishCodeCell: vi.fn(),
      runCell: vi.fn(),
      execute: vi.fn(),
      exportIpynb: vi.fn(),
      exportIpynbAll: vi.fn(),
      restart: vi.fn(),
      shutdown: vi.fn(),
      getBackgroundRun: vi.fn(),
      cancelBackgroundRun: vi.fn()
    } as unknown as NotebookCommandWorkflows
    const guarded = guardNotebookCommandWorkflows(workflows, gate)

    await expect(
      guarded.execute({
        projectId: 'case-project',
        sessionId: 'session-1',
        code: '1 + 1'
      } as never)
    ).rejects.toThrow(/Soma/)
    expect(workflows.execute).not.toHaveBeenCalled()

    const previewKey = createNotebookInputPreviewKey({
      projectId: 'case-project',
      sourceKind: 'artifact-version',
      sourceFileId: 'file-1',
      inputFileVersionId: 'version-1'
    })
    await expect(assertNotebookInputPreviewAccess(previewKey, gate)).rejects.toThrow(/Soma/)
  })

  it('blocks managed Artifact, upload and Notebook previews before acquiring bytes', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const owners = {
      acquire: vi.fn(),
      readRange: vi.fn(),
      release: vi.fn(),
      register: vi.fn()
    }
    const guarded = guardManagedPreviewOwnerRegistry(owners, gate)
    const lease = {} as never
    const previewKey = createNotebookInputPreviewKey({
      projectId: 'case-project',
      sourceKind: 'artifact-version',
      sourceFileId: 'file-1',
      inputFileVersionId: 'version-1'
    })

    for (const request of [
      { source: 'artifact' as const, projectId: 'case-project', fileId: 'file-1' },
      { source: 'upload' as const, projectId: 'case-project', fileId: 'file-1' },
      { source: 'notebook-input' as const, path: previewKey }
    ]) {
      await expect(guarded.acquire(lease, request)).rejects.toThrow('属于另一个 Soma 账号')
    }
    expect(owners.acquire).not.toHaveBeenCalled()
  })
})

const jobSummary = (
  overrides: Partial<JobSummary> & Pick<JobSummary, 'job_id' | 'session_id'>
): JobSummary => {
  const { job_id, session_id, ...rest } = overrides
  return {
    job_id,
    provider_id: 'ssh:test',
    display_name: 'test host',
    shape: 'direct_ssh',
    session_id,
    status: 'running',
    intent: 'test job',
    created_at: 1,
    started_at: undefined,
    finished_at: undefined,
    exit_code: undefined,
    error_code: undefined,
    remote_workdir: undefined,
    stdout_tail: undefined,
    stderr_tail: undefined,
    notified_at: undefined,
    notification_consumed_at: undefined,
    ...rest
  }
}

describe('Soma case Compute access wrappers', () => {
  it('hides inaccessible and unresolved Jobs from cross-account feeds', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const jobs = [
      jobSummary({ job_id: 'ordinary-job', session_id: 'ordinary-session', project_id: 'ordinary-project' }),
      jobSummary({ job_id: 'case-job', session_id: 'case-session', project_id: 'case-project' }),
      jobSummary({ job_id: 'legacy-case-job', session_id: 'case-session' }),
      jobSummary({ job_id: 'orphan-job', session_id: 'unknown-session' })
    ]
    const handlers = {
      jobsList: vi.fn(async () => jobs),
      jobsPendingNotification: vi.fn(async () => jobs)
    } as unknown as ComputeHandlers
    const guarded = guardComputeHandlers(handlers, gate, {
      resolveSessionProjectId: async (sessionId) =>
        ({
          'ordinary-session': 'ordinary-project',
          'case-session': 'case-project'
        })[sessionId],
      resolveJobProjectId: async () => undefined
    })

    await expect(guarded.jobsList({ nonTerminal: true })).resolves.toEqual([
      expect.objectContaining({ job_id: 'ordinary-job' })
    ])
    await expect(guarded.jobsPendingNotification({ allSessions: true })).resolves.toEqual([
      expect.objectContaining({ job_id: 'ordinary-job' })
    ])
  })

  it('blocks cancellation by the real Job owner even when the request forges a local Project', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const handlers = {
      jobsCancel: vi.fn()
    } as unknown as ComputeHandlers
    const guarded = guardComputeHandlers(handlers, gate, {
      resolveSessionProjectId: async () => 'ordinary-project',
      resolveJobProjectId: async (jobId) => (jobId === 'case-job' ? 'case-project' : undefined)
    })

    await expect(
      guarded.jobsCancel({
        jobId: 'case-job',
        providerId: 'ssh:test',
        sessionId: 'ordinary-session',
        projectId: 'ordinary-project'
      })
    ).rejects.toThrow('属于另一个 Soma 账号')
    await expect(
      guarded.jobsCancel({
        jobId: 'missing-job',
        providerId: 'ssh:test',
        sessionId: 'ordinary-session',
        projectId: 'ordinary-project'
      })
    ).rejects.toThrow('无法确认该 Compute 任务的项目归属')
    expect(handlers.jobsCancel).not.toHaveBeenCalled()
  })

  it('blocks Session settings, list filters, and Artifact downloads outside the account boundary', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const handlers = {
      jobsList: vi.fn(async () => []),
      setSessionConcurrencyLimit: vi.fn(),
      getSessionConcurrencyStatus: vi.fn(),
      download: vi.fn()
    } as unknown as ComputeHandlers
    const guarded = guardComputeHandlers(handlers, gate, {
      resolveSessionProjectId: async (sessionId) =>
        sessionId === 'case-session' ? 'case-project' : undefined,
      resolveJobProjectId: async () => undefined
    })

    await expect(guarded.setSessionConcurrencyLimit('case-session', 2)).rejects.toThrow(
      '属于另一个 Soma 账号'
    )
    await expect(guarded.getSessionConcurrencyStatus('case-session')).rejects.toThrow(
      '属于另一个 Soma 账号'
    )
    await expect(
      guarded.jobsList({ projectId: 'case-project', since: 1 })
    ).rejects.toThrow('属于另一个 Soma 账号')
    await expect(
      guarded.download('ssh:test', '/remote/result.csv', {
        kind: 'artifact',
        projectId: 'case-project'
      })
    ).rejects.toThrow('属于另一个 Soma 账号')
    expect(handlers.setSessionConcurrencyLimit).not.toHaveBeenCalled()
    expect(handlers.getSessionConcurrencyStatus).not.toHaveBeenCalled()
    expect(handlers.jobsList).not.toHaveBeenCalled()
    expect(handlers.download).not.toHaveBeenCalled()
  })

  it('blocks Session work when the resolved Project belongs to another account', async () => {
    const { policy } = createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    })
    const gate = bind(policy)
    const assertSessionProjectAccess = createSessionProjectAccessAssertion(
      async (sessionId) => (sessionId === 'case-session' ? 'case-project' : undefined),
      gate
    )

    await expect(assertSessionProjectAccess('case-session')).rejects.toThrow(
      '属于另一个 Soma 账号'
    )
    await expect(assertSessionProjectAccess('case-session', 'ordinary-project')).rejects.toThrow(
      'does not belong to the requested Project'
    )
  })

  it('does not run Session work when Project access is denied', async () => {
    const gate = createSomaCaseProjectAccessGate()
    gate.bind(createPolicy({
      receipts: { 'case-project': receipt({ entitlementAccountId: ACCOUNT_A }) },
      accountId: ACCOUNT_B
    }).policy)
    const operation = vi.fn(async () => 'ok')
    const availability = guardProjectSessionAvailability(
      {
        withSessionAvailable: async <Result>(
          _projectId: string,
          _sessionId: string,
          run: () => Promise<Result>
        ): Promise<Result> => run(),
        withSessionAvailableById: async <Result>(
          _sessionId: string,
          run: (projectId: string) => Promise<Result>
        ): Promise<Result> => run('case-project')
      },
      gate
    )

    await expect(
      availability.withSessionAvailable('case-project', 'case-session', operation)
    ).rejects.toThrow('属于另一个 Soma 账号')
    await expect(
      availability.withSessionAvailableById('case-session', operation)
    ).rejects.toThrow('属于另一个 Soma 账号')
    expect(operation).not.toHaveBeenCalled()
  })
})
