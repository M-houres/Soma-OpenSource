export const SOMA_ACCOUNT_CHANGED_EVENT = 'soma:account-changed'
export const SOMA_ACCOUNT_BALANCE_CHANGED_EVENT = 'soma:account-balance-changed'

const emit = (name: string): void => {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  window.dispatchEvent(new Event(name))
}

export const emitSomaAccountChanged = (): void => {
  emit(SOMA_ACCOUNT_CHANGED_EVENT)
}

// Balance and usage change on every settled model call. Unlike SOMA_ACCOUNT_CHANGED_EVENT this
// must not reset navigation or re-run sign-in onboarding, so it has its own channel.
export const emitSomaAccountBalanceChanged = (): void => {
  emit(SOMA_ACCOUNT_BALANCE_CHANGED_EVENT)
}
