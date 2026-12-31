export const SOMA_DAILY_SIGN_STATUS_CHANGED_EVENT = 'soma:daily-sign-status-changed'

export const emitSomaDailySignStatusChanged = (signed: boolean): void => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<{ signed: boolean }>(SOMA_DAILY_SIGN_STATUS_CHANGED_EVENT, {
      detail: { signed }
    })
  )
}
