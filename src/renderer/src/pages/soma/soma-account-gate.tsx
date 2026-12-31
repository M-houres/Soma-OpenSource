import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { SomaCommerceStatus } from '../../../../shared/soma-commerce'
import { SomaActivityCenterDialog } from './SomaActivityCenterDialog'
import { SomaAccountDialog } from './SomaAccountDialog'
import { SomaAnnouncementsDialog } from './SomaAnnouncementsDialog'
import { SomaLoginDialog } from './SomaLoginGate'
import { SomaNewUserGuideDialog } from './SomaNewUserGuideDialog'
import { SomaRedemptionCodeDialog } from './SomaRedemptionCodeDialog'
import { SomaWechatGroupDialog } from './SomaWechatGroupDialog'
import {
  SomaAccountGateContext,
  type SomaAccountFocus,
  type SomaAccountGatePhase,
  type SomaAnnouncementStatus
} from './soma-account-gate-context'
import { useSomaPublicConfig } from './soma-public-config-context'

export const SomaAccountGateProvider = ({
  phase,
  status,
  refresh,
  children
}: {
  phase: SomaAccountGatePhase
  status?: SomaCommerceStatus
  refresh: () => Promise<void>
  children: React.ReactNode
}): React.JSX.Element => {
  const { config } = useSomaPublicConfig()
  const [accountOpen, setAccountOpen] = useState(false)
  const [accountFocus, setAccountFocus] = useState<SomaAccountFocus | undefined>(undefined)
  const [activityCenterOpen, setActivityCenterOpen] = useState(false)
  const [announcementsOpen, setAnnouncementsOpen] = useState(false)
  const [announcementStatus, setAnnouncementStatus] = useState<SomaAnnouncementStatus>({
    unreadCount: 0,
    state: 'loading'
  })
  const [newUserGuideOpen, setNewUserGuideOpen] = useState(false)
  const [redemptionCodeOpen, setRedemptionCodeOpen] = useState(false)
  const [wechatGroupOpen, setWechatGroupOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const pendingSuccessRef = useRef<(() => void) | undefined>(undefined)
  const loginReturnFocusRef = useRef<HTMLElement | null>(null)
  const accountReturnFocusRef = useRef<HTMLElement | null>(null)

  const openLogin = useCallback((onAuthenticated?: () => void): void => {
    pendingSuccessRef.current = onAuthenticated
    loginReturnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setLoginOpen(true)
  }, [])

  const ensureAuthenticated = useCallback(
    (onAuthenticated?: () => void): boolean => {
      if (phase === 'authenticated') {
        onAuthenticated?.()
        return true
      }
      openLogin(onAuthenticated)
      return false
    },
    [openLogin, phase]
  )

  const openAccount = useCallback(
    (options?: { focus?: SomaAccountFocus }): void => {
      if (phase !== 'authenticated') {
        openLogin(() => {
          accountReturnFocusRef.current = loginReturnFocusRef.current
          setAccountFocus(options?.focus)
          setAccountOpen(true)
        })
        return
      }
      accountReturnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      setAccountFocus(options?.focus)
      setAccountOpen(true)
    },
    [openLogin, phase]
  )

  const openAuthenticatedDialog = useCallback(
    (setter: React.Dispatch<React.SetStateAction<boolean>>): void => {
      if (phase === 'authenticated') {
        setter(true)
        return
      }
      openLogin(() => setter(true))
    },
    [openLogin, phase]
  )

  const openActivityCenter = useCallback((): void => {
    openAuthenticatedDialog(setActivityCenterOpen)
  }, [openAuthenticatedDialog])

  const openAnnouncements = useCallback((): void => {
    openAuthenticatedDialog(setAnnouncementsOpen)
  }, [openAuthenticatedDialog])

  const openNewUserGuide = useCallback((): void => setNewUserGuideOpen(true), [])

  const openRedemptionCode = useCallback((): void => {
    openAuthenticatedDialog(setRedemptionCodeOpen)
  }, [openAuthenticatedDialog])

  const openWechatGroup = useCallback((): void => setWechatGroupOpen(true), [])

  const handleAccountStatusChanged = useCallback((): void => {
    void refresh()
  }, [refresh])

  const handleLoginOpenChange = useCallback((open: boolean): void => {
    if (!open) pendingSuccessRef.current = undefined
    setLoginOpen(open)
  }, [])

  const handleAccountOpenChange = useCallback((open: boolean): void => {
    setAccountOpen(open)
    if (!open) setAccountFocus(undefined)
  }, [])

  const handleSignedIn = useCallback(async (): Promise<void> => {
    const onAuthenticated = pendingSuccessRef.current
    pendingSuccessRef.current = undefined
    setLoginOpen(false)
    await refresh()
    if (onAuthenticated) queueMicrotask(onAuthenticated)
  }, [refresh])

  useEffect(() => {
    if (!loginOpen || phase !== 'authenticated') return
    const onAuthenticated = pendingSuccessRef.current
    pendingSuccessRef.current = undefined
    queueMicrotask(() => {
      setLoginOpen(false)
      onAuthenticated?.()
    })
  }, [loginOpen, phase])

  const value = useMemo(
    () => ({
      phase,
      status,
      announcements: announcementStatus,
      ensureAuthenticated,
      openAccount,
      openActivityCenter,
      openAnnouncements,
      openNewUserGuide,
      openRedemptionCode,
      openWechatGroup,
      refreshStatus: refresh
    }),
    [
      ensureAuthenticated,
      openAccount,
      openActivityCenter,
      openAnnouncements,
      openNewUserGuide,
      openRedemptionCode,
      openWechatGroup,
      announcementStatus,
      phase,
      refresh,
      status
    ]
  )

  return (
    <SomaAccountGateContext.Provider value={value}>
      {children}
      <SomaLoginDialog
        open={loginOpen}
        onOpenChange={handleLoginOpenChange}
        phase={phase === 'authenticated' ? 'signed-out' : phase}
        status={status}
        onRetry={() => void refresh()}
        onSignedIn={handleSignedIn}
        returnFocusRef={loginReturnFocusRef}
      />
      <SomaAccountDialog
        open={accountOpen}
        initialSection={accountFocus}
        onOpenChange={handleAccountOpenChange}
        onStatusChanged={handleAccountStatusChanged}
        returnFocusRef={accountReturnFocusRef}
      />
      <SomaActivityCenterDialog open={activityCenterOpen} onOpenChange={setActivityCenterOpen} />
      <SomaAnnouncementsDialog
        key={status?.account?.id ?? phase}
        open={announcementsOpen}
        authenticated={phase === 'authenticated'}
        autoPopupSuppressed={
          loginOpen ||
          accountOpen ||
          activityCenterOpen ||
          newUserGuideOpen ||
          redemptionCodeOpen ||
          wechatGroupOpen
        }
        onOpenChange={setAnnouncementsOpen}
        onStatusChange={setAnnouncementStatus}
      />
      <SomaNewUserGuideDialog
        open={newUserGuideOpen}
        onOpenChange={setNewUserGuideOpen}
        docsUrl={config?.site?.docsUrl}
      />
      <SomaRedemptionCodeDialog open={redemptionCodeOpen} onOpenChange={setRedemptionCodeOpen} />
      <SomaWechatGroupDialog
        open={wechatGroupOpen}
        onOpenChange={setWechatGroupOpen}
        qrUrl={config?.customerService?.wechatGroupQrUrl}
        groupName={config?.customerService?.wechatGroupName}
        note={config?.customerService?.wechatGroupNote}
      />
    </SomaAccountGateContext.Provider>
  )
}
