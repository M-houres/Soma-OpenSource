import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron'

import {
  createComposerDraftStore,
  MAX_COMPOSER_DRAFT_BYTES,
  registerComposerDraftIpc
} from './composer-drafts'

const roots: string[] = []

const temporaryProfile = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-composer-drafts-'))
  roots.push(root)
  return root
}

const envelope = (scope: string, text: string, updatedAt = Date.now()): string =>
  JSON.stringify({
    version: 1,
    scope,
    updatedAt,
    drafts: [
      {
        projectId: 'project',
        key: 'new:project',
        text,
        annotations: [],
        files: [],
        automaticReadingEnabled: true
      }
    ]
  })

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })))
})

describe('main-process composer draft recovery', () => {
  it('publishes and reads the exact serialized profile envelope', async () => {
    const profile = await temporaryProfile()
    const store = createComposerDraftStore(profile)
    const serialized = envelope('desktop-profile', 'unsent research')

    await store.save(serialized)

    await expect(store.load()).resolves.toBe(serialized)
    await expect(readFile(join(profile, 'composer-drafts.json'), 'utf8')).resolves.toBe(serialized)
  })

  it('rejects malformed, wrongly scoped and oversized envelopes without replacing the last copy', async () => {
    const profile = await temporaryProfile()
    const store = createComposerDraftStore(profile)
    const valid = envelope('desktop-profile', 'keep this')
    await store.save(valid)

    await expect(store.save('{bad json')).rejects.toThrow()
    await expect(
      store.save(JSON.stringify({ version: 1, scope: '', drafts: [] }))
    ).rejects.toThrow()
    await expect(store.save('x'.repeat(MAX_COMPOSER_DRAFT_BYTES + 1))).rejects.toThrow()

    await expect(store.load()).resolves.toBe(valid)
  })
})

describe('composer draft IPC boundary', () => {
  const install = async () => {
    const profile = await temporaryProfile()
    const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) {
        handlers.set(channel, handler)
      },
      removeHandler(channel: string) {
        handlers.delete(channel)
      }
    } as unknown as IpcMain
    const mainFrame = { id: 'main-frame' }
    const sender = { id: 7, mainFrame } as unknown as WebContents
    const dispose = registerComposerDraftIpc({
      ipcMain,
      profilePath: profile,
      isTrustedSender: (candidate) => candidate === sender
    })
    const invoke = (channel: string, event: IpcMainInvokeEvent, ...args: unknown[]) =>
      handlers.get(channel)!(event, ...args)
    return { dispose, handlers, invoke, mainFrame, sender }
  }

  it('accepts only the trusted sender main frame and removes both handlers on dispose', async () => {
    const { dispose, handlers, invoke, mainFrame, sender } = await install()
    const trusted = { sender, senderFrame: mainFrame } as unknown as IpcMainInvokeEvent
    const forgedFrame = { sender, senderFrame: {} } as unknown as IpcMainInvokeEvent
    const forgedSender = {
      sender: { id: 8, mainFrame },
      senderFrame: mainFrame
    } as unknown as IpcMainInvokeEvent
    const serialized = envelope('desktop-profile', 'boundary check')

    await expect(invoke('composer-drafts:load', forgedFrame)).rejects.toThrow('trusted main window')
    await expect(invoke('composer-drafts:save', forgedSender, serialized)).rejects.toThrow(
      'trusted main window'
    )
    await expect(invoke('composer-drafts:save', trusted, serialized)).resolves.toBeUndefined()
    await expect(invoke('composer-drafts:load', trusted)).resolves.toBe(serialized)

    dispose()
    expect(handlers.size).toBe(0)
  })

  it('rejects non-string saves after the trusted sender check', async () => {
    const { invoke, mainFrame, sender } = await install()
    const trusted = { sender, senderFrame: mainFrame } as unknown as IpcMainInvokeEvent

    await expect(
      invoke('composer-drafts:save', trusted, { draft: 'not serialized' })
    ).rejects.toThrow('serialized JSON')
    await expect(invoke('composer-drafts:load', trusted)).resolves.toBeNull()
  })
})
