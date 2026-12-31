/** Desktop attachment state, independent of database startup and persisted business state. */
export type DesktopRuntimeRecoveryState = Readonly<{
  phase: 'connected' | 'disconnected' | 'reconnecting' | 'reconciling' | 'unavailable'
  epoch: number
  closing: boolean
}>

export class DesktopRuntimeDisconnectedError extends Error {
  readonly code = 'desktop-runtime-disconnected'

  constructor(message = 'The local service connection was lost.', options?: ErrorOptions) {
    super(message, options)
    this.name = 'DesktopRuntimeDisconnectedError'
  }
}

/** The connection changed before this operation was submitted. No side effect was admitted. */
export class DesktopRuntimeWriteNotSubmittedError extends Error {
  readonly code = 'desktop-runtime-not-submitted'

  constructor(
    message = 'The connection changed before the operation was submitted.',
    options?: ErrorOptions
  ) {
    super(message, options)
    this.name = 'DesktopRuntimeWriteNotSubmittedError'
  }
}

export function isDesktopRuntimeConnectionError(
  error: unknown
): error is Readonly<{ code: 'desktop-runtime-disconnected' | 'desktop-runtime-not-submitted' }> {
  if (!error || typeof error !== 'object') return false
  return (
    'code' in error &&
    (error.code === 'desktop-runtime-disconnected' ||
      error.code === 'desktop-runtime-not-submitted')
  )
}

export const DESKTOP_RUNTIME_RECOVERY_CHANNELS = {
  getState: 'desktop-runtime:get-state',
  reconnect: 'desktop-runtime:reconnect',
  quit: 'desktop-runtime:quit',
  reconciled: 'desktop-runtime:reconciled',
  stateChanged: 'desktop-runtime:state-changed'
} as const
