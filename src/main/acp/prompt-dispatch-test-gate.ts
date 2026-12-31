import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import type { AcpPromptRequest } from '../../shared/acp'

const HOLD_MARKER = '.e2e-hold-prompt-dispatch'
const CAPTURE_MARKER = '.e2e-hold-prompt-dispatch-captured.json'
const RELEASE_MARKER = '.e2e-release-prompt-dispatch'
const HOLD_TIMEOUT_MS = 90_000

const isolatedRoot = (): string | undefined => {
  const root = process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT
  if (
    !root ||
    root !== process.env.OPEN_SCIENCE_CONFIG_ROOT ||
    root !== process.env.OPEN_SCIENCE_STORAGE_ROOT ||
    !root.includes('open-science-electron-e2e-')
  )
    return undefined
  return resolve(root)
}

const pathExists = async (path: string): Promise<boolean> => {
  try {
    await readFile(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

// Playwright installs this marker only in fixture-owned storage. The hold occurs after the
// renderer has flushed its prepared prompt but before Main calls runtime.startPrompt.
export const holdPromptDispatchBeforeAdmission = async (
  request: Pick<AcpPromptRequest, 'sessionId' | 'text' | 'provenanceContext'>
): Promise<void> => {
  const root = isolatedRoot()
  if (!root) return
  const markerPath = join(root, HOLD_MARKER)
  let expectedPrompt: string
  try {
    const marker = JSON.parse(await readFile(markerPath, 'utf8')) as { prompt?: unknown }
    if (typeof marker.prompt !== 'string') return
    expectedPrompt = marker.prompt
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  if (request.text !== expectedPrompt) return

  const capturePath = join(root, CAPTURE_MARKER)
  await writeFile(
    `${capturePath}.tmp`,
    JSON.stringify({
      sessionId: request.sessionId,
      promptMessageId: request.provenanceContext?.promptMessageId
    }),
    'utf8'
  )
  await rename(`${capturePath}.tmp`, capturePath)

  const releasePath = join(root, RELEASE_MARKER)
  const deadline = Date.now() + HOLD_TIMEOUT_MS
  while (!(await pathExists(releasePath))) {
    if (Date.now() >= deadline) {
      await rm(markerPath, { force: true })
      throw new Error('The isolated E2E prompt dispatch hold timed out.')
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 25))
  }
}
