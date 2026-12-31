import { create } from 'zustand'

import { useNavigationStore } from '@/stores/navigation-store'

import { useSomaNavigationStore, type SomaPage } from './soma-navigation-store'

type SomaResourceSearchPage = Extract<SomaPage, 'skills' | 'connectors'>

export type SomaResourceSearchIntent = {
  requestId: number
  kind: SomaResourceSearchPage
  query: string
  detailsKey?: string
}

type SomaResourceSearchIntentState = {
  intent?: SomaResourceSearchIntent
  request: (input: { kind: SomaResourceSearchPage; query: string; detailsKey?: string }) => void
  consume: (requestId: number) => void
  clear: () => void
}

let nextRequestId = 0

// Global search and in-conversation resource links can land on a Skill or Connector before the
// resource catalog is mounted. Keeping the intent here lets the destination page apply the query
// and open the matching entry once it is ready.
export const useSomaResourceSearchIntentStore = create<SomaResourceSearchIntentState>((set) => ({
  intent: undefined,
  request: ({ kind, query, detailsKey }) =>
    set({
      intent: {
        requestId: ++nextRequestId,
        kind,
        query,
        ...(detailsKey ? { detailsKey } : {})
      }
    }),
  consume: (requestId) =>
    set((state) => (state.intent?.requestId === requestId ? { intent: undefined } : state)),
  clear: () => set({ intent: undefined })
}))

const openResource = (kind: SomaResourceSearchPage, detailsKey?: string): void => {
  useSomaResourceSearchIntentStore.getState().request({
    kind,
    query: '',
    ...(detailsKey ? { detailsKey } : {})
  })
  useSomaNavigationStore.getState().setPage(kind)
  useNavigationStore.getState().goHome('user')
}

export const openSomaSkillLibrary = (): void => {
  openResource('skills')
}

export const openSomaSkillDetail = (skillId: string): void => {
  openResource('skills', `installed:${skillId}`)
}

export const openSomaConnectorDetail = (connectorId: string): void => {
  openResource('connectors', `builtin:${connectorId}`)
}

export const resetSomaResourceSearchIntentForTests = (): void => {
  nextRequestId = 0
  useSomaResourceSearchIntentStore.setState({ intent: undefined })
}
