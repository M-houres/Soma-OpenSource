import { describe, expect, it, vi } from 'vitest'

import type { LoadAllSessionsResult, PersistedChatSession } from '../../shared/session-persistence'
import { composeSessionProjection } from './session-projection'

const session = {
  id: 'session-1',
  projectId: 'project-1',
  title: 'Startup session',
  cwd: '/workspace',
  status: 'idle',
  messages: [],
  createdAt: 1,
  updatedAt: 1
} satisfies PersistedChatSession

const createProjection = () => {
  const authorityResult: LoadAllSessionsResult = {
    sessions: [session],
    manifest: { version: 1 },
    diagnostics: {
      isComplete: true,
      isProjectDeletionRecoveryComplete: true,
      warnings: []
    }
  }
  const loadAll = vi.fn(async () => structuredClone(authorityResult))
  const ensureSessionProjection = vi.fn(
    async (loadAuthority: () => Promise<LoadAllSessionsResult>) => ({
      result: await loadAuthority(),
      sessions: []
    })
  )
  const projection = composeSessionProjection({
    wslSetupSessions: {
      reconcileBoundSessions: vi.fn(async () => undefined),
      projectSessionSummaries: vi.fn(async (sessions) => sessions)
    } as never,
    settingsService: {} as never,
    sessionRepository: {
      reconcilePendingSessionProjection: vi.fn(async () => undefined),
      ensureSessionProjection,
      summarizeReadOnlyAuthority: vi.fn(async () => []),
      loadManifest: vi.fn(async () => ({ version: 1 }))
    } as never,
    auxiliaryUsageRecorder: {} as never,
    permissionGrantRegistry: {} as never,
    sessionPersistenceCoordinator: {
      loadAll,
      replaceSessionMetadata: vi.fn(async () => undefined),
      projectRuntimeSession: vi.fn((value) => value),
      projectRuntimeSessionSummaries: vi.fn(async (value) => value)
    } as never,
    projectDeletionCoordinator: {
      recoverPendingDeletions: vi.fn(async () => undefined)
    } as never,
    archiveCoordinator: {} as never,
    sessionEnabledComputeHostsOwnerRef: {
      current: {
        hydrateFromSessionCatalog: vi.fn(async (loadCatalog) => loadCatalog()),
        reconcileSession: vi.fn(async (value) => value)
      } as never
    }
  })
  return { projection, loadAll, ensureSessionProjection }
}

describe('composeSessionProjection startup reuse', () => {
  it('reuses the startup catalog for the first renderer projection', async () => {
    const { projection, loadAll, ensureSessionProjection } = createProjection()

    await projection.loadAllSessions()
    await projection.ensureSessionProjection()

    expect(loadAll).toHaveBeenCalledOnce()
    expect(ensureSessionProjection).toHaveBeenCalledOnce()
  })

  it('does not reuse the startup catalog after another full authority scan', async () => {
    const { projection, loadAll } = createProjection()

    await projection.loadAllSessions()
    await projection.loadAllSessions()
    await projection.ensureSessionProjection()

    expect(loadAll).toHaveBeenCalledTimes(3)
  })
})
