import { useEffect } from 'react'

import { useNavigationStore } from '@/stores/navigation-store'

import { SOMA_ACCOUNT_CHANGED_EVENT } from './soma-account-events'
import { useSomaNavigationStore } from './soma-navigation-store'

export const useSomaAccountChangeReset = (retrySessionsLoad: () => void): void => {
  useEffect(() => {
    const handleAccountChanged = (): void => {
      useSomaNavigationStore.getState().setPage('projects')
      useNavigationStore.getState().goHome('automatic')
      retrySessionsLoad()
    }
    window.addEventListener(SOMA_ACCOUNT_CHANGED_EVENT, handleAccountChanged)
    return () =>
      window.removeEventListener(SOMA_ACCOUNT_CHANGED_EVENT, handleAccountChanged)
  }, [retrySessionsLoad])
}
