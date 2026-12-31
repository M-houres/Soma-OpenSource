import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DesktopRuntimeDisconnectedError } from '../../../../shared/desktop-runtime-recovery'
import type { PersistedChatSession } from '../../../../shared/session-persistence'
import { useDesktopRuntimeRecoveryStore } from '../../stores/desktop-runtime-recovery-store'
import { createOrderedSessionPersistence } from './session-persistence'

const session = (overrides: Partial<PersistedChatSession> = {}): PersistedChatSession => ({
  id: 'session-1',
  projectId: 'project-1',
  title: 'Original',
  cwd: '/workspace',
  status: 'idle',
  messages: [],
  createdAt: 1,
  updatedAt: 1,
  revision: 1,
  runtimeTranscriptOwner: 'main',
  ...overrides
})

const harness = (base = session()) => {
  const saveSession = vi.fn(async (candidate: PersistedChatSession) => candidate)
  const saveManifest = vi.fn(async () => undefined)
  const persistence = createOrderedSessionPersistence({ saveSession, saveManifest })
  persistence.seedAcknowledgedSessions([base])
  return { persistence, saveSession, base }
}

beforeEach(() =>
  useDesktopRuntimeRecoveryStore.setState({ phase: 'connected', epoch: 0, closing: false })
)
afterEach(() => vi.restoreAllMocks())

describe('unconfirmed Session writes', () => {
  it('retains compact field intent after a disconnected write and clears it after authority confirms', async () => {
    const h = harness(
      session({
        messages: [
          {
            id: 'large-message',
            role: 'user',
            content: 'x'.repeat(1024 * 1024),
            status: 'complete',
            eventIds: [],
            createdAt: 1,
            updatedAt: 1
          }
        ]
      })
    )
    const desired = { ...h.base, title: 'Renamed' }
    h.saveSession.mockRejectedValueOnce(new DesktopRuntimeDisconnectedError())

    await expect(
      h.persistence.saveSession(desired, { conflictRebaseFields: ['title'] })
    ).rejects.toThrow()
    const retained = h.persistence.recovery.get('session:session-1')
    expect(retained?.intent).toMatchObject({
      kind: 'fields',
      changes: { title: { before: 'Original', after: 'Renamed' } }
    })
    expect(retained?.intent).not.toHaveProperty('base')
    expect(JSON.stringify(retained?.intent).length).toBeLessThan(4096)

    await h.persistence.recovery.reconcile(
      async () => desired,
      {},
      () => true
    )
    expect(h.persistence.recovery.getSnapshot()).toEqual([])
    await expect(h.persistence.flush('session:session-1')).resolves.toBeUndefined()
  })

  it('waits for an unconfirmed write before allowing a follow-up send flush', async () => {
    const h = harness()
    const desired = { ...h.base, title: 'Recovered title' }
    h.saveSession.mockRejectedValueOnce(new DesktopRuntimeDisconnectedError())
    await expect(h.persistence.saveSession(desired)).rejects.toThrow()

    const pending = h.persistence.recovery.get('session:session-1')!
    const cancellation = new AbortController()
    const flushing = h.persistence.flush('session:session-1', cancellation.signal)
    let settled = false
    void flushing.then(
      () => {
        settled = true
      },
      () => {
        settled = true
      }
    )
    await Promise.resolve()
    expect(settled).toBe(false)

    h.persistence.recovery.confirmAuthority(pending, desired)
    await expect(flushing).resolves.toBeUndefined()
    expect(h.persistence.recovery.getSnapshot()).toEqual([])
  })

  it('aborts a pending send flush without treating the write as confirmed', async () => {
    const h = harness()
    h.saveSession.mockRejectedValueOnce(new DesktopRuntimeDisconnectedError())
    await expect(h.persistence.saveSession({ ...h.base, title: 'Unconfirmed' })).rejects.toThrow()

    const cancellation = new AbortController()
    const reason = new Error('send cancelled')
    const flushing = h.persistence.flush('session:session-1', cancellation.signal)
    cancellation.abort(reason)
    await expect(flushing).rejects.toBe(reason)
    expect(h.persistence.recovery.get('session:session-1')?.state).toBe('checking')
  })
})
