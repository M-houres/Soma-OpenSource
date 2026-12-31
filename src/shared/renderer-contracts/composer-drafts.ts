import { callable, ELECTRON } from './definition'

// Unsent composer drafts are profile state, not Project or Session rows. Keep their durable copy
// behind a main-process-only contract so a forced renderer/process exit cannot lose text that was
// already visible in Chromium's in-memory DOMStorage.
export const contracts = {
  'composerDrafts.load': callable<() => Promise<string | null>>()('composerDrafts', [
    'composer-drafts:load',
    ELECTRON
  ]),
  'composerDrafts.save': callable<(serializedEnvelope: string) => Promise<void>>()(
    'composerDrafts',
    ['composer-drafts:save', ELECTRON]
  )
} as const
