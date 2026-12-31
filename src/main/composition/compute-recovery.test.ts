import { describe, expect, it, vi } from 'vitest'

const events: string[] = []

vi.mock('../compute/job-runtime', () => ({
  createComputeJobRuntime: () => ({
    start: async () => {
      events.push('poller-started')
    },
    stop: vi.fn()
  })
}))

vi.mock('../compute/ipc', () => ({
  broadcastJobUpdated: vi.fn(),
  createComputeIpcModule: vi.fn(),
  toJobSummary: vi.fn()
}))

vi.mock('../lifecycle-settlement', () => ({
  QUIT_SHUTDOWN_BUDGET_MS: 1000,
  trackLifecycleSettlement: (work: Promise<unknown>) => work
}))

vi.mock('../session-details/startup-catalog', () => ({
  selectSessionDetailsStartupCandidates: () => []
}))

import { composeComputeRecovery } from './compute-recovery'

describe('composeComputeRecovery', () => {
  it('releases Compute result authority before slow historical recovery', async () => {
    events.length = 0
    const markComputeResultAuthorityReady = vi.fn(() => {
      events.push('authority-ready')
    })
    const modules = {
      add: async (
        dependencies: unknown,
        factory: (input: unknown) => Promise<{
          capability: unknown
          start?: () => Promise<void>
        }>
      ) => {
        const module = await factory(dependencies)
        await module.start?.()
        return module.capability
      }
    }

    await composeComputeRecovery({
      markComputeResultAuthorityReady,
      computeJobResultDelivery: {},
      loadAllSessions: async () => {
        events.push('catalog-loaded')
        return { sessions: [] }
      },
      startupSessionDetails: { current: undefined },
      computeIpcModule: {},
      computeService: {},
      connectionBroker: {},
      jobDeletionOwner: {},
      jobRepository: {
        listOwners: () => {
          events.push('historical-recovery')
          return new Promise(() => undefined)
        }
      },
      operationRepository: {},
      hostRepository: {},
      dataRoot: '/soma',
      notificationInbox: { record: vi.fn() },
      translate: (value: string) => value,
      modules,
      composition: { phase: vi.fn() }
    } as never)

    expect(markComputeResultAuthorityReady).toHaveBeenCalledOnce()
    expect(events).toContain('authority-ready')
    expect(events.indexOf('authority-ready')).toBeGreaterThan(
      Math.max(events.indexOf('poller-started'), events.indexOf('catalog-loaded'))
    )
    expect(events.at(-1)).toBe('historical-recovery')
  })
})
