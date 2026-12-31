import { useEffect, useState } from 'react'

import { useSettingsStore } from '@/stores/settings-store'
import { RuntimePreparationNotice } from './RuntimePreparationNotice'

// First-run setup has one default runtime. The normal app keeps preparation in the background;
// errors-only surfaces still expose an actionable failure without vendor names, package sources,
// byte counts, or installer logs. Settings remains the explicit place to inspect or switch runtimes.
const COORDINATION_RETRY_DELAY_MS = 1_500
const NETWORK_AUTO_RETRY_DELAY_MS = 3_000

const isRetryableCoordinationFailure = (message: string | undefined): boolean =>
  Boolean(
    message &&
    /^(?:Runtime installation is in progress|Runtime detection is in progress|Another install is already in progress)\b/u.test(
      message
    )
  )

const SilentAgentPreparation = ({
  variant = 'floating',
  noticeMode = 'full'
}: Readonly<{
  variant?: 'floating' | 'inline'
  noticeMode?: 'full' | 'errors-only'
}>): React.JSX.Element | null => {
  const agentFrameworkId = useSettingsStore((state) => state.agentFrameworkId)
  const preflight = useSettingsStore((state) => state.preflight)
  const environmentCheck = useSettingsStore((state) => state.environmentCheck)
  const runtimePreparationPending = useSettingsStore((state) => state.runtimePreparationPending)
  const installClaude = useSettingsStore((state) => state.installClaude)
  const checkEnvironment = useSettingsStore((state) => state.checkEnvironment)
  const installState = useSettingsStore((state) => state.installStates['claude-code'])
  const isCheckingEnvironment = useSettingsStore((state) => state.isCheckingEnvironment)
  const environmentCheckError = useSettingsStore((state) => state.environmentCheckError)
  const [autoRetrying, setAutoRetrying] = useState(false)
  useEffect(() => {
    if (agentFrameworkId !== 'claude-code' || preflight.claudeReady) return
    if (!environmentCheck?.canAutoInstall) return
    if (environmentCheck.agentFrameworkId !== 'claude-code') return
    if (
      environmentCheck.checks.some((check) => check.status === 'failed' && check.id === 'system')
    ) {
      return
    }

    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let networkRetries = 0

    const attemptPreparation = async (): Promise<void> => {
      if (cancelled) return
      const state = useSettingsStore.getState()
      if (state.agentFrameworkId !== 'claude-code' || state.preflight.claudeReady) return

      // A reload or a rejected probe can leave the previous owner's install running in Main. Probe
      // first so a completed install is adopted instead of being installed a second time.
      if (state.runtimePreparationPending) {
        const refreshed = await state.checkEnvironment({ force: true }).catch(() => undefined)
        if (cancelled) return
        if (useSettingsStore.getState().preflight.claudeReady) return
        if (!refreshed) {
          retryTimer = setTimeout(() => void attemptPreparation(), COORDINATION_RETRY_DELAY_MS)
          return
        }
      }

      const currentCheck = state.environmentCheck
      if (!currentCheck?.canAutoInstall || currentCheck.agentFrameworkId !== 'claude-code') return
      if (currentCheck.checks.some((check) => check.status === 'failed' && check.id === 'system')) {
        return
      }

      let result: Awaited<ReturnType<typeof state.installClaude>> | undefined
      try {
        result = await state.installClaude('managed')
      } catch {
        // Installation diagnostics remain available in Settings. First-run setup stays usable and
        // must not surface a vendor-specific installer failure while the user is configuring Soma.
        setAutoRetrying(false)
        return
      }
      if (cancelled) return

      if (result.ok || isRetryableCoordinationFailure(result.error)) {
        await state.checkEnvironment({ force: true }).catch(() => undefined)
      }

      if (result.ok) {
        setAutoRetrying(false)
        return
      }
      const afterCheck = useSettingsStore.getState()
      if (afterCheck.preflight.claudeReady) return
      // Detection and another preparation can briefly overlap the first-run request. Both are
      // normal coordination states: wait for ownership and retry without surfacing an error.
      if (isRetryableCoordinationFailure(result.error) || afterCheck.runtimePreparationPending) {
        retryTimer = setTimeout(() => void attemptPreparation(), COORDINATION_RETRY_DELAY_MS)
        return
      }

      // One extra attempt covers a transient Wi-Fi/DNS drop. The download itself already retries
      // each request and switches registries, so further automatic cycles would only hide a real
      // failure from the user.
      if (result.failureReason === 'network' && networkRetries < 1) {
        networkRetries += 1
        setAutoRetrying(true)
        retryTimer = setTimeout(() => {
          if (cancelled) return
          setAutoRetrying(false)
          void attemptPreparation()
        }, NETWORK_AUTO_RETRY_DELAY_MS)
      }
    }

    void attemptPreparation()
    return () => {
      cancelled = true
      if (retryTimer) clearTimeout(retryTimer)
    }
  }, [
    agentFrameworkId,
    checkEnvironment,
    environmentCheck,
    installClaude,
    preflight.claudeReady,
    runtimePreparationPending
  ])

  if (agentFrameworkId !== 'claude-code') return null

  const hasBlockingEnvironmentFailure =
    !isCheckingEnvironment &&
    (Boolean(environmentCheckError) ||
      (environmentCheck?.agentFrameworkId === 'claude-code' &&
        !environmentCheck.runtime.found &&
        environmentCheck.checks.some((check) => check.status === 'failed')))
  // A fresh profile reports the runtime as "not installed yet" before the automatic installer has
  // had a chance to start. That gap must read as preparation, not as a failure the reader has to fix,
  // so the calm first-run state is not replaced by an error card on launch.
  const blockedBySystemCheck =
    environmentCheck?.checks.some((check) => check.status === 'failed' && check.id === 'system') ??
    false
  const waitingForAutomaticPreparation =
    !preflight.claudeReady &&
    environmentCheck?.agentFrameworkId === 'claude-code' &&
    environmentCheck?.canAutoInstall === true &&
    !blockedBySystemCheck &&
    !installState.installError
  const isPreparing =
    (!preflight.claudeReady && (installState.isInstalling || runtimePreparationPending)) ||
    waitingForAutomaticPreparation

  const retryPreparation = async (): Promise<void> => {
    const state = useSettingsStore.getState()
    if (state.agentFrameworkId !== 'claude-code' || state.preflight.claudeReady) return

    let check = state.environmentCheck
    if (!check?.canAutoInstall) {
      check = await state.checkEnvironment({ force: true }).catch(() => undefined)
    }
    if (!check?.canAutoInstall) return

    const result = await state.installClaude('managed')
    if (result.ok) await state.checkEnvironment({ force: true }).catch(() => undefined)
  }

  return (
    <RuntimePreparationNotice
      ready={preflight.claudeReady}
      isPreparing={isPreparing}
      autoRetrying={autoRetrying}
      installProgress={installState.installProgress}
      installError={installState.installError}
      failureReason={installState.installFailureReason}
      canAutoInstall={environmentCheck?.canAutoInstall === true}
      hasBlockingEnvironmentFailure={hasBlockingEnvironmentFailure}
      onRetry={retryPreparation}
      variant={variant}
      noticeMode={noticeMode}
    />
  )
}

export { SilentAgentPreparation }
