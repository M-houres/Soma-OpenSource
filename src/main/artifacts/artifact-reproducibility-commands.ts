/* eslint-disable @typescript-eslint/explicit-function-return-type */
import type {
  SessionReproducibilityCommand,
  SessionReproducibilityBatch
} from '../../shared/session-reproducibility'
import { sessionReproducibilityCommandSchema } from '../../shared/session-reproducibility'

import type {
  ArtifactEnvironmentLockBundleInfo,
  ArtifactReproducibilityOutputPreview,
  ArtifactReproducibilityReceiptScope,
  ArtifactReproducibilityOutputStorage,
  ReadArtifactReproducibilityOutputRequest,
  ArtifactReproducibilityCheckRequest,
  ArtifactReproducibilityCheckState,
  CancelArtifactReproducibilityCheckRequest,
  CreateArtifactEnvironmentFromLockRequest,
  CreateArtifactEnvironmentFromLockResult,
  ExportArtifactEnvironmentLockRequest,
  ExportArtifactEnvironmentLockResult,
  ExportArtifactReproducibilityReceiptRequest,
  ExportArtifactReproducibilityReceiptResult,
  GetArtifactReproducibilityCheckLogRequest,
  GetArtifactReproducibilityCheckRequest,
  ImportArtifactEnvironmentLockRequest,
  ImportArtifactEnvironmentLockResult,
  ListArtifactReproducibilityReceiptsRequest
} from '../../shared/artifact-reproducibility'
import type { ArtifactReproducibilityAttemptOwner } from './artifact-reproducibility-lifecycle'

import type { ApplicationCallerLease, ApplicationInvocation } from '../application-command-router'
import { requireDesktopCaller } from '../caller-context'
import type { SomaCaseProjectAccessGate } from '../soma-cases/project-access-policy'
export type ArtifactReproducibilityCommandOwner = Pick<
  ArtifactReproducibilityAttemptOwner,
  | 'start'
  | 'cancel'
  | 'cancelOwner'
  | 'getCheck'
  | 'getCheckLog'
  | 'listReceipts'
  | 'sessionCommand'
>

export type ArtifactReproducibilityCommandDependencies = {
  outputStorage: (
    request: ArtifactReproducibilityReceiptScope
  ) => Promise<ArtifactReproducibilityOutputStorage>
  clearOutputs: (
    request: ArtifactReproducibilityReceiptScope
  ) => Promise<ArtifactReproducibilityOutputStorage>
  previewOutput: (
    request: ReadArtifactReproducibilityOutputRequest
  ) => Promise<ArtifactReproducibilityOutputPreview>
  withSessionAvailable: <Result>(
    request: Pick<ArtifactReproducibilityCheckRequest, 'projectId' | 'appSessionId'>,
    start: () => Promise<Result>
  ) => Promise<Result>
  describeEnvironmentLock: (
    request: ExportArtifactEnvironmentLockRequest
  ) => Promise<ArtifactEnvironmentLockBundleInfo>
  createEnvironmentFromLock: (
    request: CreateArtifactEnvironmentFromLockRequest
  ) => Promise<CreateArtifactEnvironmentFromLockResult>
  exportEnvironmentLock: (
    clientId: string,
    request: ExportArtifactEnvironmentLockRequest
  ) => Promise<ExportArtifactEnvironmentLockResult>
  exportReceipt: (
    clientId: string,
    request: ExportArtifactReproducibilityReceiptRequest
  ) => Promise<ExportArtifactReproducibilityReceiptResult>
  importEnvironmentLock: (
    clientId: string,
    request: ImportArtifactEnvironmentLockRequest
  ) => Promise<ImportArtifactEnvironmentLockResult>
}

// A document lease owns running checks. The service retains its numeric process-local owner key;
// Node documents use disjoint negative keys and never derive authority from renderer data.
let nextOwnerId = -1
export function createArtifactReproducibilityCommands(
  getOwner: () => ArtifactReproducibilityCommandOwner,
  dependencies: ArtifactReproducibilityCommandDependencies,
  report: (clientId: string, state: ArtifactReproducibilityCheckState) => void,
  projectAccessGate?: Pick<SomaCaseProjectAccessGate, 'assertProjectAccess'>
) {
  const callers = new Map<ApplicationCallerLease, { id: number; release(): void }>()
  const attemptProjects = new Map<string, string>()
  const callerFor = (invocation: ApplicationInvocation<readonly unknown[]>): number => {
    requireDesktopCaller(invocation.callerContext)
    const lease = invocation.callerLease
    if (lease.signal.aborted || !lease.isCurrent())
      throw new Error('Reproducibility check owner is unavailable.')
    let caller = callers.get(lease)
    if (!caller) {
      const legacyId = Number(invocation.callerContext.clientId)
      const id = Number.isSafeInteger(legacyId) && legacyId > 0 ? legacyId : nextOwnerId--
      caller = {
        id,
        release: () => {
          callers.delete(lease)
          lease.signal.removeEventListener('abort', caller!.release)
          getOwner().cancelOwner(id)
        }
      }
      callers.set(lease, caller)
      lease.signal.addEventListener('abort', caller.release, { once: true })
    }
    return caller.id
  }
  const publishFor =
    (invocation: ApplicationInvocation<readonly unknown[]>, projectId?: string) =>
    (state: ArtifactReproducibilityCheckState): void => {
      if (!invocation.callerLease.signal.aborted && invocation.callerLease.isCurrent())
        report(invocation.callerContext.clientId, state)
      if (state.attemptId && projectId) attemptProjects.set(state.attemptId, projectId)
      if (state.attemptId && state.status !== 'running') attemptProjects.delete(state.attemptId)
    }
  const assertScope = (value: ArtifactReproducibilityReceiptScope): void => {
    assertScopeIdentity(value)
    if (Object.keys(value).length !== 4) throw new Error('Invalid reproduced output scope.')
  }
  const assertScopeIdentity = (value: ArtifactReproducibilityReceiptScope): void => {
    const keys: Array<keyof ArtifactReproducibilityReceiptScope> = [
      'projectId',
      'appSessionId',
      'artifactId',
      'versionId'
    ]
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      keys.some((key) => typeof value[key] !== 'string' || !value[key].trim())
    )
      throw new Error('Invalid reproduced output scope.')
  }
  const assertScopeAccess = async (value: ArtifactReproducibilityReceiptScope): Promise<void> => {
    assertScopeIdentity(value)
    await projectAccessGate?.assertProjectAccess(value.projectId)
  }
  return {
    sessionCommand: async (
      invocation: ApplicationInvocation<readonly [SessionReproducibilityCommand]>
    ): Promise<SessionReproducibilityBatch | undefined> => {
      const request = sessionReproducibilityCommandSchema.parse(invocation.args[0])
      callerFor(invocation)
      await projectAccessGate?.assertProjectAccess(request.projectId)
      const invoke = async (): Promise<SessionReproducibilityBatch | undefined> =>
        getOwner().sessionCommand(
          request,
          callerFor(invocation),
          publishFor(invocation, request.projectId)
        )
      return request.action === 'prepare' || request.action === 'start'
        ? dependencies.withSessionAvailable(request, invoke)
        : invoke()
    },
    outputStorage: (
      invocation: ApplicationInvocation<readonly [ArtifactReproducibilityReceiptScope]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      assertScope(invocation.args[0])
      return assertScopeAccess(invocation.args[0]).then(() =>
        dependencies.outputStorage(invocation.args[0])
      )
    },
    clearOutputs: (
      invocation: ApplicationInvocation<readonly [ArtifactReproducibilityReceiptScope]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      assertScope(invocation.args[0])
      return assertScopeAccess(invocation.args[0]).then(() =>
        dependencies.clearOutputs(invocation.args[0])
      )
    },
    previewOutput: (
      invocation: ApplicationInvocation<readonly [ReadArtifactReproducibilityOutputRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() => dependencies.previewOutput(request))
    },
    describeEnvironmentLock: (
      invocation: ApplicationInvocation<readonly [ExportArtifactEnvironmentLockRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() => dependencies.describeEnvironmentLock(request))
    },
    createEnvironmentFromLock: (
      invocation: ApplicationInvocation<readonly [CreateArtifactEnvironmentFromLockRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() => dependencies.createEnvironmentFromLock(request))
    },
    exportEnvironmentLock: (
      invocation: ApplicationInvocation<readonly [ExportArtifactEnvironmentLockRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() =>
        dependencies.exportEnvironmentLock(invocation.callerContext.clientId, request)
      )
    },
    exportReceipt: (
      invocation: ApplicationInvocation<readonly [ExportArtifactReproducibilityReceiptRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() =>
        dependencies.exportReceipt(invocation.callerContext.clientId, request)
      )
    },
    importEnvironmentLock: async (
      invocation: ApplicationInvocation<readonly [ImportArtifactEnvironmentLockRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      if (request?.projectId) await projectAccessGate?.assertProjectAccess(request.projectId)
      return dependencies.importEnvironmentLock(invocation.callerContext.clientId, request)
    },
    getCheck: (
      invocation: ApplicationInvocation<readonly [GetArtifactReproducibilityCheckRequest]>
    ) => {
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() =>
        getOwner().getCheck(request, callerFor(invocation))
      )
    },
    getCheckLog: (
      invocation: ApplicationInvocation<readonly [GetArtifactReproducibilityCheckLogRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() => getOwner().getCheckLog(request))
    },
    listReceipts: (
      invocation: ApplicationInvocation<readonly [ListArtifactReproducibilityReceiptsRequest]>
    ) => {
      requireDesktopCaller(invocation.callerContext)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() => getOwner().listReceipts(request))
    },
    start: (invocation: ApplicationInvocation<readonly [ArtifactReproducibilityCheckRequest]>) => {
      callerFor(invocation)
      const request = invocation.args[0]
      assertScopeIdentity(request)
      return assertScopeAccess(request).then(() =>
        dependencies.withSessionAvailable(request, async () => {
          const state = getOwner().start(
            request,
            callerFor(invocation),
            publishFor(invocation, request.projectId)
          )
          if (state.attemptId) attemptProjects.set(state.attemptId, request.projectId)
          return state
        })
      )
    },
    cancel: async (
      invocation: ApplicationInvocation<readonly [CancelArtifactReproducibilityCheckRequest]>
    ) => {
      const request = invocation.args[0]
      const ownerId = callerFor(invocation)
      if (projectAccessGate) {
        const projectId = attemptProjects.get(request.attemptId)
        if (!projectId) throw new Error('Reproducibility attempt is unavailable.')
        await projectAccessGate.assertProjectAccess(projectId)
      }
      getOwner().cancel(request, ownerId)
      attemptProjects.delete(request.attemptId)
    },
    dispose: (): void => {
      for (const caller of callers.values()) caller.release()
    }
  }
}
export type ArtifactReproducibilityCommands = ReturnType<
  typeof createArtifactReproducibilityCommands
>

export const artifactReproducibilityMethods = {
  'artifacts:session-reproducibility': 'sessionCommand',
  'artifacts:get-reproducibility-output-storage': 'outputStorage',
  'artifacts:clear-reproducibility-outputs': 'clearOutputs',
  'artifacts:read-reproducibility-output': 'previewOutput',
  'artifacts:describe-environment-lock': 'describeEnvironmentLock',
  'artifacts:create-environment-from-lock': 'createEnvironmentFromLock',
  'artifacts:export-environment-lock': 'exportEnvironmentLock',
  'artifacts:export-reproducibility-receipt': 'exportReceipt',
  'artifacts:import-environment-lock': 'importEnvironmentLock',
  'artifacts:get-reproducibility-check': 'getCheck',
  'artifacts:get-reproducibility-check-log': 'getCheckLog',
  'artifacts:list-reproducibility-receipts': 'listReceipts',
  'artifacts:start-reproducibility-check': 'start',
  'artifacts:cancel-reproducibility-check': 'cancel'
} as const
