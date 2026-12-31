import { create } from 'zustand'

import type { SpecialistsView } from '@/lib/settings-navigation'
import { useNavigationStore } from '@/stores/navigation-store'

import { useSomaNavigationStore } from './soma-navigation-store'

type SomaSpecialistLibraryState = {
  view: SpecialistsView
  setView: (view: SpecialistsView) => void
  reset: () => void
}

const initialView = (): SpecialistsView => ({ kind: 'list' })

export const useSomaSpecialistLibraryStore = create<SomaSpecialistLibraryState>((set) => ({
  view: initialView(),
  setView: (view) => set({ view }),
  reset: () => set({ view: initialView() })
}))

// Opens the first-class Specialist library from any surface (composer, permission card, Settings
// resource usage). The view is an explicit deep link; plain navigation always resets to the list.
export const openSomaSpecialistLibrary = (view: SpecialistsView = { kind: 'list' }): void => {
  useSomaSpecialistLibraryStore.getState().setView(view)
  useSomaNavigationStore.getState().setPage('specialists')
  useNavigationStore.getState().goHome('user')
}

export const resetSomaSpecialistLibraryForTests = (): void => {
  useSomaSpecialistLibraryStore.getState().reset()
}
