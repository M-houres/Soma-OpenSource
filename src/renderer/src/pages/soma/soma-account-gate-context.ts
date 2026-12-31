import { createContext, useContext } from 'react'

import type { SomaCommerceStatus } from '../../../../shared/soma-commerce'

export type SomaAccountGatePhase = 'checking' | 'authenticated' | 'signed-out' | 'unavailable'

export type SomaAccountFocus = 'topup' | 'usage'

export type SomaAnnouncementStatus = Readonly<{
  unreadCount: number
  state: 'loading' | 'ready' | 'error'
}>

export type SomaAccountGateValue = Readonly<{
  phase: SomaAccountGatePhase
  status?: SomaCommerceStatus
  announcements: SomaAnnouncementStatus
  ensureAuthenticated: (onAuthenticated?: () => void) => boolean
  openAccount: (options?: { focus?: SomaAccountFocus }) => void
  openActivityCenter: () => void
  openAnnouncements: () => void
  openNewUserGuide: () => void
  openRedemptionCode: () => void
  openWechatGroup: () => void
  refreshStatus: () => Promise<void>
}>

export const SomaAccountGateContext = createContext<SomaAccountGateValue>({
  phase: 'authenticated',
  announcements: { unreadCount: 0, state: 'ready' },
  ensureAuthenticated: () => true,
  openAccount: () => undefined,
  openActivityCenter: () => undefined,
  openAnnouncements: () => undefined,
  openNewUserGuide: () => undefined,
  openRedemptionCode: () => undefined,
  openWechatGroup: () => undefined,
  refreshStatus: async () => undefined
})

export const useSomaAccountGate = (): SomaAccountGateValue => useContext(SomaAccountGateContext)
