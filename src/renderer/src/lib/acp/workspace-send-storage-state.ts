import { create } from 'zustand'

type WorkspaceSendStorageState = {
  slowSessionIds: Readonly<Record<string, true>>
  setSlow(sessionId: string, slow: boolean): void
}

export const useWorkspaceSendStorageState = create<WorkspaceSendStorageState>((set) => ({
  slowSessionIds: {},
  setSlow: (sessionId, slow) =>
    set((state) => {
      if (Boolean(state.slowSessionIds[sessionId]) === slow) return state
      if (slow) {
        return { slowSessionIds: { ...state.slowSessionIds, [sessionId]: true } }
      }
      const next = { ...state.slowSessionIds }
      delete next[sessionId]
      return { slowSessionIds: next }
    })
}))

export const setWorkspaceSendStorageSlow = (sessionId: string, slow: boolean): void => {
  useWorkspaceSendStorageState.getState().setSlow(sessionId, slow)
}

export const useWorkspaceSendStorageSlow = (sessionId: string | undefined): boolean =>
  useWorkspaceSendStorageState((state) =>
    sessionId ? Boolean(state.slowSessionIds[sessionId]) : false
  )

export const resetWorkspaceSendStorageStateForTests = (): void => {
  useWorkspaceSendStorageState.setState({ slowSessionIds: {} })
}
