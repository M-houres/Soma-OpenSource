// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  configureComposerDraftStorage,
  readComposerDraft,
  writeComposerDraft,
  revokeComposerDraftStorage,
  removeComposerDrafts,
  flushComposerDrafts,
  flushComposerDraftDurability,
  observePersistedComposerDrafts,
  preserveComposerDraftsForRecovery,
  restoreComposerDraftStorage
} from './composer-draft-storage'
import type { ComposerDraft } from './workspace-composer-upload-controller'
const draft = (text: string): ComposerDraft => ({
  doc: { nodes: [{ type: 'text', text }] },
  annotations: [],
  attachments: [],
  attachmentTransfers: [],
  automaticReadingEnabled: true
})
afterEach(() => {
  vi.restoreAllMocks()
  revokeComposerDraftStorage()
  Reflect.deleteProperty(window, 'api')
  sessionStorage.clear()
  localStorage.clear()
})
describe('composer refresh storage', () => {
  it('restores desktop drafts after a new browser session without sharing Web tab storage', () => {
    configureComposerDraftStorage('desktop-profile', 'profile')
    writeComposerDraft('project', 'session', draft('unsent across update'))
    sessionStorage.clear()
    configureComposerDraftStorage('desktop-profile', 'profile')
    expect(readComposerDraft('project', 'session', 'retry')?.doc.nodes).toEqual([
      { type: 'text', text: 'unsent across update' }
    ])
    configureComposerDraftStorage('web-principal')
    expect(readComposerDraft('project', 'session', 'retry')).toBeUndefined()
    configureComposerDraftStorage('desktop-profile', 'profile')
    expect(readComposerDraft('project', 'session', 'retry')?.doc.nodes).toEqual([
      { type: 'text', text: 'unsent across update' }
    ])
    writeComposerDraft('project', 'session', draft(''))
    configureComposerDraftStorage('desktop-profile', 'profile')
    expect(readComposerDraft('project', 'session', 'retry')).toBeUndefined()
  })

  it('keeps an explicitly selected research source structured across a restart', () => {
    configureComposerDraftStorage('desktop-profile', 'profile')
    const value = draft('Analyze ')
    value.doc.nodes.push(
      {
        type: 'source',
        sourceKind: 'database',
        sourceId: 'SOMA-DB-0008',
        name: 'CHARLS',
        context: 'Use CHARLS from the official source.',
        skillId: 'mcp-research-browser'
      },
      { type: 'text', text: ' for this cohort.' }
    )
    writeComposerDraft('project', 'session', value)

    configureComposerDraftStorage('desktop-profile', 'profile')
    expect(readComposerDraft('project', 'session', 'retry')?.doc.nodes).toEqual([
      { type: 'text', text: 'Analyze ' },
      {
        type: 'source',
        sourceKind: 'database',
        sourceId: 'SOMA-DB-0008',
        name: 'CHARLS',
        context: 'Use CHARLS from the official source.',
        skillId: 'mcp-research-browser'
      },
      { type: 'text', text: ' for this cohort.' }
    ])
  })

  it('keeps a hidden workflow reference with its compact draft chip', () => {
    configureComposerDraftStorage('desktop-profile', 'profile')
    const value = draft('')
    value.doc.nodes.push({
      type: 'source',
      sourceKind: 'workflow',
      sourceId: 'workflow-wgs',
      name: 'WGS germline variant analysis',
      context: '<soma-workflow-reference>Full workflow</soma-workflow-reference>'
    })
    writeComposerDraft('project', 'session', value)

    configureComposerDraftStorage('desktop-profile', 'profile')
    expect(readComposerDraft('project', 'session', 'retry')?.doc.nodes).toEqual([
      value.doc.nodes[1]
    ])
  })

  it('keeps an unsent goal with the draft across a restart', () => {
    configureComposerDraftStorage('desktop-profile', 'profile')
    const goal = {
      objective: 'Validate the biomarker',
      successCriteria: 'Two cohorts agree',
      constraints: 'Public data only',
      status: 'active' as const,
      createdAt: 1,
      updatedAt: 2
    }
    const value = draft('')
    value.goal = goal
    writeComposerDraft('project', 'new:project', value)

    configureComposerDraftStorage('desktop-profile', 'profile')
    expect(readComposerDraft('project', 'new:project', 'retry')?.goal).toEqual(goal)
  })

  it('restores long paste text, pending states and receipts without trusting saved attachment paths', () => {
    configureComposerDraftStorage('host/principal')
    const value = draft('before ')
    value.doc.nodes.push({ type: 'pasted-text', id: 'paste', text: 'long text'.repeat(1000) })
    value.attachments.push({
      id: 'file',
      name: 'data.csv',
      originalName: 'data.csv',
      sessionId: '.pending',
      path: '/untrusted',
      size: 4,
      draftReceipt: 'signed-receipt'
    })
    value.attachmentTransfers.push({
      transferId: 'job',
      name: 'pending.csv',
      totalBytes: 8,
      receivedBytes: 2,
      status: 'uploading'
    })
    writeComposerDraft('project', 'session', value)
    expect(sessionStorage.getItem('open-science-composer-drafts-v1')).not.toContain('/untrusted')
    configureComposerDraftStorage('host/principal')
    const restored = readComposerDraft('project', 'session', 'retry')!
    expect(restored.doc.nodes).toEqual([
      { type: 'text', text: 'before ' + 'long text'.repeat(1000) }
    ])
    expect(restored.attachments).toEqual([])
    expect(restored.attachmentTransfers).toEqual([
      expect.objectContaining({
        name: 'data.csv',
        recoveryReceipt: 'signed-receipt',
        status: 'error'
      }),
      expect.objectContaining({ name: 'pending.csv', status: 'error', error: 'retry' })
    ])
  })
  it('isolates project, host and pairing identity and clears revoked access', () => {
    configureComposerDraftStorage('host/principal-a')
    writeComposerDraft('project-a', 'same-session', draft('secret'))
    expect(readComposerDraft('project-b', 'same-session', 'retry')).toBeUndefined()
    configureComposerDraftStorage('host/principal-b')
    expect(flushComposerDrafts().count).toBe(0)
    configureComposerDraftStorage('host/principal-a')
    expect(flushComposerDrafts().count).toBe(0)
    writeComposerDraft('project-a', 'same-session', draft('secret'))
    revokeComposerDraftStorage()
    writeComposerDraft('project-a', 'same-session', draft('late write'))
    expect(sessionStorage.getItem('open-science-composer-drafts-v1')).toBeNull()
  })
  it('preserves drafts only for the same authorization scope during recovery', () => {
    configureComposerDraftStorage('host/principal-a')
    writeComposerDraft('project', 'session', draft('keep me'))
    preserveComposerDraftsForRecovery()

    configureComposerDraftStorage('host/principal-a')
    expect(readComposerDraft('project', 'session', 'retry')?.doc.nodes).toEqual([
      { type: 'text', text: 'keep me' }
    ])
    expect(sessionStorage.getItem('open-science-composer-drafts-recovery-v1')).toBeNull()

    configureComposerDraftStorage('host/principal-a')
    writeComposerDraft('project', 'session', draft('discard me'))
    preserveComposerDraftsForRecovery()
    configureComposerDraftStorage('host/principal-b')
    expect(readComposerDraft('project', 'session', 'retry')).toBeUndefined()
  })
  it('does not revive deleted sessions or projects from late writes', () => {
    configureComposerDraftStorage('scope')
    writeComposerDraft('p', 's', draft('old'))
    removeComposerDrafts('p', 's')
    writeComposerDraft('p', 's', draft('late'))
    expect(flushComposerDrafts().count).toBe(0)
    writeComposerDraft('p', 'new:p', draft('new'))
    removeComposerDrafts('p')
    writeComposerDraft('p', 'new:p', draft('late'))
    expect(flushComposerDrafts().count).toBe(0)
  })
  it('retains exportable text when storage refuses writes', () => {
    configureComposerDraftStorage('scope')
    vi.spyOn(Object.getPrototypeOf(sessionStorage), 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    writeComposerDraft('p', 's', draft('copy me'))
    expect(flushComposerDrafts()).toMatchObject({ failed: true, count: 1, text: 'p\ns\ncopy me' })
  })

  it('notifies persisted-draft observers only after a successful storage write', () => {
    configureComposerDraftStorage('scope')
    const observer = vi.fn()
    const unsubscribe = observePersistedComposerDrafts(observer)

    writeComposerDraft('p', 'new:p', draft('durable'))
    expect(observer).toHaveBeenCalledWith(
      'p',
      'new:p',
      expect.objectContaining({ doc: { nodes: [{ type: 'text', text: 'durable' }] } })
    )

    vi.spyOn(Object.getPrototypeOf(sessionStorage), 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    observer.mockClear()
    writeComposerDraft('p', 'new:p', draft('not durable'))
    expect(observer).not.toHaveBeenCalled()
    unsubscribe()
  })
  it('removes stale saved text when a cleared draft cannot be persisted', () => {
    configureComposerDraftStorage('scope')
    writeComposerDraft('p', 's', draft('already sent'))
    vi.spyOn(Object.getPrototypeOf(sessionStorage), 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    writeComposerDraft('p', 's', draft(''))
    expect(sessionStorage.getItem('open-science-composer-drafts-v1')).toBeNull()
    expect(flushComposerDrafts()).toMatchObject({ failed: true, count: 0 })
  })

  it('ignores corrupt and unsupported formats', () => {
    sessionStorage.setItem('open-science-composer-drafts-v1', '{bad')
    expect(() => configureComposerDraftStorage('scope')).not.toThrow()
    expect(readComposerDraft('p', 's', 'retry')).toBeUndefined()
  })

  it('restores a newer main-process envelope when local profile storage is missing', async () => {
    const durable = JSON.stringify({
      version: 1,
      scope: 'desktop-profile',
      updatedAt: 200,
      drafts: [
        {
          projectId: 'project',
          key: 'new:project',
          text: 'recovered after crash',
          annotations: [],
          files: [],
          automaticReadingEnabled: true
        }
      ]
    })
    const save = vi.fn().mockResolvedValue(undefined)
    window.api = {
      composerDrafts: { load: vi.fn().mockResolvedValue(durable), save }
    } as unknown as Window['api']

    configureComposerDraftStorage('desktop-profile', 'profile')
    await restoreComposerDraftStorage()

    expect(readComposerDraft('project', 'new:project', 'retry')?.doc.nodes).toEqual([
      { type: 'text', text: 'recovered after crash' }
    ])
    expect(localStorage.getItem('open-science-composer-drafts-v1')).toBe(durable)
    expect(save).not.toHaveBeenCalled()
  })

  it('keeps a newer local envelope and repairs an older main-process copy', async () => {
    const local = JSON.stringify({
      version: 1,
      scope: 'desktop-profile',
      updatedAt: 300,
      drafts: [
        {
          projectId: 'project',
          key: 'new:project',
          text: 'newer local draft',
          annotations: [],
          files: [],
          automaticReadingEnabled: true
        }
      ]
    })
    const durable = JSON.stringify({
      version: 1,
      scope: 'desktop-profile',
      updatedAt: 100,
      drafts: []
    })
    localStorage.setItem('open-science-composer-drafts-v1', local)
    const save = vi.fn().mockResolvedValue(undefined)
    window.api = {
      composerDrafts: { load: vi.fn().mockResolvedValue(durable), save }
    } as unknown as Window['api']

    configureComposerDraftStorage('desktop-profile', 'profile')
    await restoreComposerDraftStorage()
    await expect(flushComposerDraftDurability()).resolves.toBe(true)

    expect(readComposerDraft('project', 'new:project', 'retry')?.doc.nodes).toEqual([
      { type: 'text', text: 'newer local draft' }
    ])
    expect(save).toHaveBeenCalledWith(local)
  })
})
