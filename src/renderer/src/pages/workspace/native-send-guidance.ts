import { useEffect, useState } from 'react'

export const NATIVE_SEND_WAIT_GUIDANCE_MS = 90_000

type GuidanceSource = 'pending-session' | 'send-preparation'

export type NativeSendWaitGuidance = Readonly<{
  source: GuidanceSource
  sessionId: string
  startedAt: number
}>

type PendingSessionWait = Readonly<{
  sessionId: string
  startedAt: number
}>

type NativeSendWaitGuidanceInput = Readonly<{
  pendingSession?: PendingSessionWait
  sendPreparationSessionId?: string
  sendPreparationStartedAt?: number
}>

type GuidanceClock = Readonly<{
  key: string
  dueAt: number
}>

export const isNativeSendGuidanceDue = (
  startedAt: number,
  now: number = Date.now()
): boolean => now - startedAt >= NATIVE_SEND_WAIT_GUIDANCE_MS

// The indicator is a recovery surface, not a second sender. It appears only after a real native
// preparation has remained unresolved for the same 90 second window used by the original handoff.
export const useNativeSendWaitGuidance = ({
  pendingSession,
  sendPreparationSessionId,
  sendPreparationStartedAt
}: NativeSendWaitGuidanceInput): NativeSendWaitGuidance | undefined => {
  const [preparation, setPreparation] = useState<PendingSessionWait>()
  const [clock, setClock] = useState<GuidanceClock>(() => ({ key: '', dueAt: 0 }))

  useEffect(() => {
    if (!sendPreparationSessionId) {
      const timeout = setTimeout(() => setPreparation(undefined), 0)
      return () => clearTimeout(timeout)
    }
    if (
      preparation?.sessionId === sendPreparationSessionId &&
      (sendPreparationStartedAt === undefined || preparation.startedAt === sendPreparationStartedAt)
    ) {
      return
    }
    const timeout = setTimeout(() => {
      setPreparation({
        sessionId: sendPreparationSessionId,
        startedAt: sendPreparationStartedAt ?? Date.now()
      })
    }, 0)
    return () => clearTimeout(timeout)
  }, [preparation, sendPreparationSessionId, sendPreparationStartedAt])

  const activePreparation =
    preparation?.sessionId === sendPreparationSessionId ? preparation : undefined
  const signal: NativeSendWaitGuidance | undefined = pendingSession
    ? { ...pendingSession, source: 'pending-session' }
    : activePreparation
      ? { ...activePreparation, source: 'send-preparation' }
      : undefined
  const signalKey = signal ? `${signal.source}:${signal.sessionId}:${signal.startedAt}` : undefined
  const signalStartedAt = signal?.startedAt
  const visible =
    signalStartedAt !== undefined &&
    (isNativeSendGuidanceDue(signalStartedAt) ||
      (clock.key === signalKey && isNativeSendGuidanceDue(signalStartedAt, clock.dueAt)))

  useEffect(() => {
    if (signalKey === undefined || signalStartedAt === undefined) return
    const dueAt = signalStartedAt + NATIVE_SEND_WAIT_GUIDANCE_MS
    const remaining = Math.max(0, dueAt - Date.now())
    if (remaining === 0) return
    const timeout = setTimeout(() => setClock({ key: signalKey, dueAt }), remaining)
    return () => clearTimeout(timeout)
  }, [signalKey, signalStartedAt])

  return visible ? signal : undefined
}
