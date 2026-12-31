import { create } from 'zustand'

import type { SomaCaseDeepLink } from '../../../../shared/soma-case-deep-link'

export type SomaCaseDeepLinkIntent = Readonly<
  SomaCaseDeepLink & {
    url: string
    requestId: number
  }
>

type SomaCaseDeepLinkState = Readonly<{
  pending: readonly SomaCaseDeepLinkIntent[]
  enqueue: (intent: SomaCaseDeepLink & { url: string }) => void
  take: () => SomaCaseDeepLinkIntent | undefined
  resetForTests: () => void
}>

let nextRequestId = 1

export const useSomaCaseDeepLinkStore = create<SomaCaseDeepLinkState>((set, get) => ({
  pending: [],

  enqueue: (intent) => {
    if (
      get().pending.some(
        (pending) => pending.caseId === intent.caseId && pending.version === intent.version
      )
    )
      return
    set((state) => ({
      pending: Object.freeze([
        ...state.pending,
        Object.freeze({ ...intent, requestId: nextRequestId++ })
      ])
    }))
  },

  take: () => {
    const [first, ...rest] = get().pending
    if (!first) return undefined
    set({ pending: Object.freeze(rest) })
    return first
  },

  resetForTests: () => {
    nextRequestId = 1
    set({ pending: [] })
  }
}))
