// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useNavigationStore } from '@/stores/navigation-store'

import { SOMA_ACCOUNT_CHANGED_EVENT } from './soma-account-events'
import {
  resetSomaNavigationForTests,
  useSomaNavigationStore
} from './soma-navigation-store'
import { useSomaAccountChangeReset } from './useSomaAccountChangeReset'

afterEach(() => resetSomaNavigationForTests())

describe('useSomaAccountChangeReset', () => {
  it('resets the Soma route, returns home and reloads account-scoped Sessions', () => {
    const originalGoHome = useNavigationStore.getState().goHome
    const goHome = vi.fn()
    useNavigationStore.setState({ goHome })
    useSomaNavigationStore.getState().setPage('cases')
    const retrySessionsLoad = vi.fn()
    const hook = renderHook(() => useSomaAccountChangeReset(retrySessionsLoad))

    act(() => window.dispatchEvent(new Event(SOMA_ACCOUNT_CHANGED_EVENT)))

    expect(useSomaNavigationStore.getState().page).toBe('projects')
    expect(goHome).toHaveBeenCalledWith('automatic')
    expect(retrySessionsLoad).toHaveBeenCalledTimes(1)

    hook.unmount()
    act(() => window.dispatchEvent(new Event(SOMA_ACCOUNT_CHANGED_EVENT)))
    expect(retrySessionsLoad).toHaveBeenCalledTimes(1)
    useNavigationStore.setState({ goHome: originalGoHome })
  })
})
