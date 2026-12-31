import { readDurableJsonFile, writeDurableJsonFile } from '@aipoch/durable-files'
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron'
import { join } from 'node:path'

const COMPOSER_DRAFT_FILE = 'composer-drafts.json'
const MAX_COMPOSER_DRAFT_BYTES = 4 * 1024 * 1024
const MAX_COMPOSER_DRAFT_ENTRIES = 10_000

type ComposerDraftEnvelope = {
  version: 1
  scope: string
  drafts: unknown[]
  updatedAt?: number
}

type ComposerDraftStore = {
  load(): Promise<string | null>
  save(serializedEnvelope: string): Promise<void>
}

type ComposerDraftIpcTarget = Pick<IpcMain, 'handle' | 'removeHandler'>

type ComposerDraftIpcOptions = {
  ipcMain: ComposerDraftIpcTarget
  profilePath: string
  isTrustedSender(sender: WebContents): boolean
  logWarn?(message: string, data: Record<string, unknown>): void
}

const isComposerDraftEnvelope = (value: unknown): value is ComposerDraftEnvelope => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  return (
    candidate.version === 1 &&
    typeof candidate.scope === 'string' &&
    candidate.scope.length > 0 &&
    Array.isArray(candidate.drafts) &&
    candidate.drafts.length <= MAX_COMPOSER_DRAFT_ENTRIES &&
    (candidate.updatedAt === undefined ||
      (typeof candidate.updatedAt === 'number' &&
        Number.isFinite(candidate.updatedAt) &&
        candidate.updatedAt >= 0))
  )
}

const decodeComposerDraftEnvelope = (contents: string): string => {
  if (Buffer.byteLength(contents, 'utf8') > MAX_COMPOSER_DRAFT_BYTES) {
    throw new Error('Composer draft envelope exceeds the size limit.')
  }
  const parsed: unknown = JSON.parse(contents)
  if (!isComposerDraftEnvelope(parsed)) {
    throw new Error('Composer draft envelope is invalid.')
  }
  return contents
}

export const createComposerDraftStore = (profilePath: string): ComposerDraftStore => {
  const filePath = join(profilePath, COMPOSER_DRAFT_FILE)
  return {
    async load() {
      const result = await readDurableJsonFile(
        filePath,
        decodeComposerDraftEnvelope,
        {},
        { maxBytes: MAX_COMPOSER_DRAFT_BYTES }
      )
      return result.status === 'found' ? result.value : null
    },
    async save(serializedEnvelope) {
      const checked = decodeComposerDraftEnvelope(serializedEnvelope)
      await writeDurableJsonFile(filePath, checked)
    }
  }
}

const isTrustedMainFrame = (
  event: IpcMainInvokeEvent,
  isTrustedSender: (sender: WebContents) => boolean
): boolean =>
  isTrustedSender(event.sender) &&
  event.senderFrame !== null &&
  event.senderFrame === event.sender.mainFrame

export const registerComposerDraftIpc = ({
  ipcMain,
  profilePath,
  isTrustedSender,
  logWarn
}: ComposerDraftIpcOptions): (() => void) => {
  const store = createComposerDraftStore(profilePath)
  const assertTrusted = (event: IpcMainInvokeEvent): void => {
    if (!isTrustedMainFrame(event, isTrustedSender)) {
      throw new Error('Composer draft storage is available only to the trusted main window.')
    }
  }

  ipcMain.handle('composer-drafts:load', async (event) => {
    assertTrusted(event)
    try {
      return await store.load()
    } catch (error) {
      // A damaged crash-recovery copy must not prevent the app from starting. The renderer still has
      // its independently written localStorage copy and can replace this file on the next edit.
      logWarn?.('discarded unreadable composer draft recovery file', {
        error: error instanceof Error ? error.message : String(error)
      })
      return null
    }
  })
  ipcMain.handle('composer-drafts:save', async (event, serializedEnvelope: unknown) => {
    assertTrusted(event)
    if (typeof serializedEnvelope !== 'string') {
      throw new Error('Composer draft envelope must be serialized JSON.')
    }
    await store.save(serializedEnvelope)
  })

  return () => {
    ipcMain.removeHandler('composer-drafts:load')
    ipcMain.removeHandler('composer-drafts:save')
  }
}

export { MAX_COMPOSER_DRAFT_BYTES, MAX_COMPOSER_DRAFT_ENTRIES }
