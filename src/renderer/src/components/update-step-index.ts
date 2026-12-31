import type { UpdateStatus } from '../../../shared/update'

export type UpdateStepIndex = 0 | 1 | 2

// Download → ready → install/restart. Derived from observed status only, so the rail never
// advances ahead of the work that actually completed.
export const updateStepIndex = (status: UpdateStatus): UpdateStepIndex => {
  if (status.state === 'applying') return 2
  if (
    status.recovery?.phase === 'stopping' ||
    status.recovery?.phase === 'stopped' ||
    status.recovery?.phase === 'install-check' ||
    status.recovery?.phase === 'handoff'
  ) {
    return 2
  }
  if (status.state === 'ready') return 1
  return 0
}
