import { InlineNotice } from '@/components/ui/inline-notice'
import { inlineNoticeClassName } from '@/components/ui/notice-chrome'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { ExternalTextLink } from '@/components/ExternalTextLink'
import { Button } from '@/components/ui/button'
import { SomaAppIcon } from '@/components/soma-app-icon'
import { selectAnyInstalling, useSettingsStore } from '@/stores/settings-store'
import type {
  AgentFrameworkId,
  ClaudeInstallResult,
  ClaudeInstallSource,
  ClaudeInstallSourceInfo
} from '../../../../shared/settings'
import {
  getCodeBuddyInstallSources,
  getClaudeInstallSources,
  getCodexInstallSources,
  getOpencodeInstallSources
} from '../../../../shared/settings'
import {
  isSupportedCodexAcpVersion,
  isSupportedCodexCliVersion,
  MINIMUM_CODEX_CLI_VERSION,
  hasCodexNativeUpdate,
  MANAGED_CODEX_VERSION,
  MINIMUM_CODEX_ACP_VERSION
} from '../../../../shared/codex-runtime'
import { AgentFrameworkCard } from './AgentFrameworkCard'
import { isSupportedClaudeCliVersion } from '../../../../shared/claude-runtime'
import { ModelFrameworkCompatibilityAlert } from './ModelFrameworkCompatibilityAlert'
import { AgentFrameworkIcon } from './provider-icons'
import { RepairFrameworkDialog } from './RepairFrameworkDialog'
import { SettingsSection } from './SettingsLayout'
import { SwitchFrameworkDialog } from './SwitchFrameworkDialog'
import { UninstallRuntimeDialog } from './UninstallRuntimeDialog'
import { SOMA_MANAGED_MODELS_ONLY } from '@/lib/product-mode'

// The agent frameworks the settings page manages, keyed by their short name (used for the
// uninstall dialog target and the framework card descriptors).
type FrameworkKey = 'claude' | 'opencode' | 'codex' | 'codebuddy' | 'soma-agent'
type UninstallableFrameworkKey = Exclude<FrameworkKey, 'soma-agent'>

type AgentPanelProps = {
  variant?: 'settings' | 'onboarding'
  title: string
  description: React.ReactNode
  // Ordinary customer builds keep runtime preparation silent and hide vendor/version diagnostics.
  customerFacing?: boolean
}

type OnboardingSwitchRequest = {
  target: AgentFrameworkId
  intentVersion: number
}

// The Agent settings panel: agent-framework management end to end — detection, install, uninstall,
// and the active-framework switch. Callers supply the heading copy while runtime behavior stays
// store-driven; uninstall and switch confirmations live here because only these cards trigger them.
const AgentPanel = ({
  variant = 'settings',
  title,
  description,
  customerFacing = SOMA_MANAGED_MODELS_ONLY
}: AgentPanelProps): React.JSX.Element => {
  const { t } = useTranslation()
  const isOnboarding = variant === 'onboarding'
  const claude = useSettingsStore((state) => state.claude)
  const preflight = useSettingsStore((state) => state.preflight)
  const runtimePreparationPending = useSettingsStore((state) => state.runtimePreparationPending)
  const isDetectingClaude = useSettingsStore((state) => state.isDetectingClaude)
  const agentFrameworkId = useSettingsStore((state) => state.agentFrameworkId)
  const agentFrameworks = useSettingsStore((state) => state.agentFrameworks)
  const setAgentFramework = useSettingsStore((state) => state.setAgentFramework)
  const opencode = useSettingsStore((state) => state.opencode)
  const isDetectingOpencode = useSettingsStore((state) => state.isDetectingOpencode)
  const detectOpencode = useSettingsStore((state) => state.detectOpencode)
  const installOpencode = useSettingsStore((state) => state.installOpencode)
  const codex = useSettingsStore((state) => state.codex)
  const isDetectingCodex = useSettingsStore((state) => state.isDetectingCodex)
  const detectCodex = useSettingsStore((state) => state.detectCodex)
  const installCodex = useSettingsStore((state) => state.installCodex)
  const codebuddy = useSettingsStore((state) => state.codebuddy)
  const isDetectingCodeBuddy = useSettingsStore((state) => state.isDetectingCodeBuddy)
  const detectCodeBuddy = useSettingsStore((state) => state.detectCodeBuddy)
  const installCodeBuddy = useSettingsStore((state) => state.installCodeBuddy)
  // Per-runtime install slices: each card renders only its own progress/logs/error (issue #278).
  const claudeInstall = useSettingsStore((state) => state.installStates['claude-code'])
  const somaAgentInstall = useSettingsStore((state) => state.installStates['soma-agent'])
  const opencodeInstall = useSettingsStore((state) => state.installStates.opencode)
  const codexInstall = useSettingsStore((state) => state.installStates.codex)
  const codebuddyInstall = useSettingsStore((state) => state.installStates.codebuddy)
  // Any install running locks the framework selector and every card's uninstall button.
  const anyInstalling = useSettingsStore(selectAnyInstalling)
  const npmAvailable = useSettingsStore((state) => state.npmAvailable)
  const claudeManaged = useSettingsStore((state) => state.claudeManaged)
  const opencodeManaged = useSettingsStore((state) => state.opencodeManaged)
  const codexManaged = useSettingsStore((state) => state.codexManaged)
  const codebuddyManaged = useSettingsStore((state) => state.codebuddyManaged)
  const uninstallClaude = useSettingsStore((state) => state.uninstallClaude)
  const uninstallOpencode = useSettingsStore((state) => state.uninstallOpencode)
  const uninstallCodex = useSettingsStore((state) => state.uninstallCodex)
  const uninstallCodeBuddy = useSettingsStore((state) => state.uninstallCodeBuddy)
  const detectClaude = useSettingsStore((state) => state.detectClaude)
  const installClaude = useSettingsStore((state) => state.installClaude)
  const checkEnvironment = useSettingsStore((state) => state.checkEnvironment)
  const environmentCheck = useSettingsStore((state) => state.environmentCheck)
  const environmentCheckError = useSettingsStore((state) => state.environmentCheckError)
  const selectedEnvironmentCheck =
    environmentCheck?.agentFrameworkId === agentFrameworkId ? environmentCheck : undefined

  // Track whether an ACP prompt is currently running so the uninstall (a destructive teardown) can be
  // blocked while a task uses the runtime. Settings fails closed until the first snapshot arrives;
  // onboarding hides uninstall entirely, so it does not need this unrelated ACP subscription.
  const [promptInFlight, setPromptInFlight] = useState(!isOnboarding)
  useEffect(() => {
    if (isOnboarding) return

    let mounted = true
    // A live onState broadcast is always fresher than the initial getState() read. Subscribing first
    // is NOT enough — getState() is async, so a live event can arrive before the snapshot resolves and
    // then be clobbered by the stale snapshot when it lands. Latch the first live event and drop any
    // getState() result that arrives after it, so live state always wins the race.
    let liveEventSeen = false
    const removeListener = window.api.acp.onState((s) => {
      if (!mounted) return
      liveEventSeen = true
      setPromptInFlight(s.promptInFlight)
    })
    void window.api.acp.getState().then((s) => {
      if (mounted && !liveEventSeen) setPromptInFlight(s.promptInFlight)
    })
    return () => {
      mounted = false
      removeListener()
    }
  }, [isOnboarding])

  // The app-managed runtime pending an uninstall confirmation (null = dialog closed), plus the
  // in-flight flag so the dialog and status cards can show progress and stay locked during removal.
  const [pendingUninstall, setPendingUninstall] = useState<UninstallableFrameworkKey | null>(null)
  const [pendingRepair, setPendingRepair] = useState<FrameworkKey | null>(null)
  const [isUninstalling, setIsUninstalling] = useState(false)
  // The framework the user picked (via a card) but hasn't confirmed switching to yet.
  const [pendingSwitch, setPendingSwitch] = useState<AgentFrameworkId | null>(null)
  const [isSwitching, setIsSwitching] = useState(false)
  const [frameworkDetectionError, setFrameworkDetectionError] = useState<string | undefined>()
  const [installActionError, setInstallActionError] = useState<string | undefined>()
  const onboardingAutoSelectAttempted = useRef(false)
  const onboardingAutoPrepareAttempted = useRef<string | undefined>(undefined)
  const onboardingSwitchInFlight = useRef(false)
  const onboardingUserIntentVersion = useRef(0)
  const onboardingPendingSwitch = useRef<OnboardingSwitchRequest | null>(null)
  const settingsSwitchInFlight = useRef(false)

  // Removes the app-managed runtime for the framework awaiting confirmation, then closes the dialog.
  // The store applies the refreshed snapshot (which may auto-switch the active framework) and main
  // reconnects the agent, so the cards and readiness gate update without a manual re-detect.
  const handleConfirmUninstall = async (): Promise<void> => {
    if (!pendingUninstall) return
    // Revalidate at confirm time: a prompt may have started after the dialog opened (the card control
    // disables live, but an already-open dialog wouldn't). Uninstalling the runtime out from under a
    // running task is exactly what the guard prevents, so close the dialog instead of proceeding.
    if (promptInFlight) {
      setPendingUninstall(null)
      return
    }

    setIsUninstalling(true)

    try {
      if (pendingUninstall === 'claude') await uninstallClaude()
      else if (pendingUninstall === 'opencode') await uninstallOpencode()
      else if (pendingUninstall === 'codex') await uninstallCodex()
      else await uninstallCodeBuddy()

      setPendingUninstall(null)
    } finally {
      setIsUninstalling(false)
    }
  }

  // Every onboarding switch runs through one queue. A later explicit choice replaces the pending
  // target and runs after the current IPC, so an older response cannot overwrite the user's intent.
  const drainOnboardingSwitches = useCallback(async (): Promise<void> => {
    if (onboardingSwitchInFlight.current) return

    onboardingSwitchInFlight.current = true
    setIsSwitching(true)
    try {
      while (onboardingPendingSwitch.current) {
        const request = onboardingPendingSwitch.current
        onboardingPendingSwitch.current = null

        if (request.intentVersion !== onboardingUserIntentVersion.current) continue

        if (useSettingsStore.getState().agentFrameworkId !== request.target) {
          try {
            await setAgentFramework(request.target)
          } catch {
            // The store already records safe feedback. Do not inspect the still-selected old
            // framework; continue only if a newer user intent was queued during the failed IPC.
            continue
          }
        }

        // If the user changed their mind during the IPC, immediately apply the newer queued target.
        if (request.intentVersion !== onboardingUserIntentVersion.current) continue
        await checkEnvironment({ force: true })
      }
    } finally {
      onboardingSwitchInFlight.current = false
      setIsSwitching(false)
    }
  }, [checkEnvironment, setAgentFramework])

  const queueOnboardingSwitch = useCallback(
    (target: AgentFrameworkId, intentVersion = onboardingUserIntentVersion.current): void => {
      // Invalidate readiness immediately: until this switch is saved and checked, the previous
      // framework's successful result must not leave onboarding's Continue gate enabled.
      useSettingsStore.setState({ environmentCheck: undefined, environmentCheckError: undefined })
      onboardingPendingSwitch.current = { target, intentVersion }
      void drainOnboardingSwitches()
    },
    [drainOnboardingSwitches]
  )

  // Settings keeps its confirmation dialog. Onboarding records every card click as a newer intent,
  // including a click back to the framework that was active before an automatic switch.
  const requestSwitch = (target: AgentFrameworkId): void => {
    if (isOnboarding) {
      onboardingUserIntentVersion.current += 1
      queueOnboardingSwitch(target, onboardingUserIntentVersion.current)
      return
    }

    if (target !== agentFrameworkId) {
      setFrameworkDetectionError(undefined)
      setInstallActionError(undefined)
      setPendingSwitch(target)
    }
  }

  const confirmSwitch = async (): Promise<void> => {
    const target = pendingSwitch
    setPendingSwitch(null)
    if (!target || settingsSwitchInFlight.current) return

    settingsSwitchInFlight.current = true
    setIsSwitching(true)
    try {
      await setAgentFramework(target)
      // Framework detection updates the cards; the full pass owns the Home repair alert.
      await checkEnvironment({ force: true })
    } catch {
      // The Settings-level alert owns the failure copy. Stopping here prevents a stale environment
      // check and consumes the event-handler rejection after the store has recorded diagnostics.
      return
    } finally {
      settingsSwitchInFlight.current = false
      setIsSwitching(false)
    }
  }

  const activeFramework = agentFrameworks.find((framework) => framework.id === agentFrameworkId)
  const pendingSwitchName = agentFrameworks.find(
    (framework) => framework.id === pendingSwitch
  )?.displayName
  const codexReady =
    preflight.codexReady &&
    (!codex.version || isSupportedCodexAcpVersion(codex.version)) &&
    isSupportedCodexCliVersion(codex.nativeVersion)

  // First-run users should land on a runtime they can actually use. Registry order is the stable
  // tie-breaker, and this onboarding-only preference never changes Settings selection behavior.
  useEffect(() => {
    if (
      !isOnboarding ||
      onboardingAutoSelectAttempted.current ||
      onboardingUserIntentVersion.current > 0
    ) {
      return
    }

    const readyByFramework: Record<AgentFrameworkId, boolean> = {
      'claude-code': preflight.claudeReady,
      opencode: preflight.opencodeReady,
      codex: codexReady,
      codebuddy: preflight.codebuddyReady,
      'soma-agent': true
    }
    if (readyByFramework[agentFrameworkId]) return

    // First-run keeps Claude as the product default while its managed runtime is being prepared.
    // Switching to a previously installed alternative here would make the default depend on the
    // user's machine instead of the product contract.
    if (
      agentFrameworkId === 'claude-code' &&
      selectedEnvironmentCheck?.canAutoInstall &&
      !preflight.claudeReady
    ) {
      return
    }

    const installedFramework = agentFrameworks.find((framework) => readyByFramework[framework.id])
    if (!installedFramework) return

    onboardingAutoSelectAttempted.current = true
    queueOnboardingSwitch(installedFramework.id)
  }, [
    agentFrameworkId,
    agentFrameworks,
    isOnboarding,
    preflight.claudeReady,
    codexReady,
    preflight.codebuddyReady,
    preflight.opencodeReady,
    selectedEnvironmentCheck?.canAutoInstall,
    queueOnboardingSwitch
  ])

  // The section-level Re-detect re-scans all frameworks at once; the per-card detect buttons
  // were removed in favor of this single action.
  const isDetectingAnyFramework =
    isDetectingClaude || isDetectingOpencode || isDetectingCodex || isDetectingCodeBuddy
  const handleDetectAllFrameworks = async (): Promise<void> => {
    setFrameworkDetectionError(undefined)
    setInstallActionError(undefined)
    // A non-selected runtime may be broken independently of the framework the user is configuring.
    // Wait for every detector, then refresh the selected environment even when one detector rejected.
    const results = await Promise.allSettled([
      detectClaude(),
      detectOpencode(),
      detectCodex(),
      detectCodeBuddy()
    ])
    await checkEnvironment({ force: true })

    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    if (failure) {
      setFrameworkDetectionError(
        failure.reason instanceof Error
          ? failure.reason.message
          : t('One or more agent runtimes could not be detected.')
      )
    }
  }

  // One descriptor per agent framework, in canonical display order. Cards are grouped by install
  // state (Installed / Available) below, preserving this order within each group. The source link
  // points at each agent's own repository — for Codex that is the ACP adapter repo, since the app
  // talks to Codex through the agentclientprotocol/codex-acp bridge.
  type FrameworkCardModel = {
    key: FrameworkKey
    frameworkId: AgentFrameworkId
    name: string
    icon: React.ReactNode
    description: string
    ready: boolean
    installed: boolean
    updateRequired?: boolean
    minimumVersion?: string
    version?: string
    versionDetail?: string
    updateAvailable?: boolean
    updateHint?: string
    path?: string
    sourceLabel: string
    sourceUrl: string
    notReadyHint: React.ReactNode
    uninstallCommand: string
    managed: boolean
    installSources: ClaudeInstallSourceInfo[]
    // This runtime's own install slice from the store (per-runtime install state, issue #278) —
    // each card renders only its own progress/logs/error.
    install: typeof claudeInstall
    onInstall: (source: ClaudeInstallSource) => Promise<ClaudeInstallResult | undefined>
  }

  const somaAgentCard: FrameworkCardModel = {
    key: 'soma-agent',
    frameworkId: 'soma-agent',
    name: t('Soma Agent'),
    icon: <SomaAppIcon className="size-6 rounded-md" />,
    description: t('Soma prepares and maintains your agent automatically. No setup is required.'),
    ready: true,
    installed: true,
    sourceLabel: 'Soma',
    sourceUrl: 'https://soma.restin.top',
    notReadyHint: '',
    uninstallCommand: '',
    managed: true,
    installSources: [],
    install: somaAgentInstall,
    onInstall: async () => undefined
  }

  const frameworkCards: FrameworkCardModel[] = [
    ...(customerFacing || agentFrameworkId === 'soma-agent' ? [somaAgentCard] : []),
    {
      key: 'claude',
      frameworkId: 'claude-code',
      name: customerFacing ? t('Soma Agent') : 'Claude Agent',
      icon: customerFacing ? (
        <SomaAppIcon className="size-6 rounded-md" />
      ) : (
        <AgentFrameworkIcon frameworkId="claude-code" size={24} />
      ),
      description: t("Anthropic's agentic coding tool for the terminal."),
      ready: preflight.claudeReady && isSupportedClaudeCliVersion(claude.version),
      installed: Boolean(claude.resolvedPath),
      updateRequired: Boolean(claude.resolvedPath && !isSupportedClaudeCliVersion(claude.version)),
      version: claude.version,
      path: claude.resolvedPath,
      sourceLabel: 'anthropics/claude-code',
      sourceUrl: 'https://github.com/anthropics/claude-code',
      notReadyHint:
        claude.resolvedPath && !isSupportedClaudeCliVersion(claude.version)
          ? t(
              'The installed Claude Code CLI is incompatible or its version could not be verified. Update Claude Code to 2.1.118 or later, then re-detect it in Settings.'
            )
          : t('Install Claude Agent below, or install it manually and re-detect.'),
      uninstallCommand: 'npm uninstall -g @anthropic-ai/claude-code',
      managed: claudeManaged,
      installSources: getClaudeInstallSources(window.api?.platform),
      install: claudeInstall,
      onInstall: (source) =>
        installClaude(
          source,
          isOnboarding && source === 'managed'
            ? selectedEnvironmentCheck?.recommendedRegistry
            : undefined
        )
    },
    {
      key: 'opencode',
      frameworkId: 'opencode',
      name: 'OpenCode',
      icon: <AgentFrameworkIcon frameworkId="opencode" size={24} />,
      description: t('Open-source coding agent for the terminal.'),
      ready: preflight.opencodeReady,
      installed: Boolean(opencode.resolvedPath),
      version: opencode.version,
      path: opencode.resolvedPath,
      sourceLabel: 'anomalyco/opencode',
      sourceUrl: 'https://github.com/anomalyco/opencode',
      notReadyHint: (
        <Trans
          i18nKey="OpenCode is required for this framework. Install it below, or install it manually (see <docs>opencode.ai/docs</docs>) and re-detect."
          components={{
            // Trans clones this element and supplies the link text from the catalog, so the
            // placeholder children are discarded. ExternalTextLink requires them at the type level.
            docs: <ExternalTextLink href="https://opencode.ai/docs">{null}</ExternalTextLink>
          }}
        />
      ),
      uninstallCommand: 'npm uninstall -g opencode-ai',
      managed: opencodeManaged,
      installSources: getOpencodeInstallSources(window.api?.platform),
      install: opencodeInstall,
      onInstall: (source) => installOpencode(source)
    },
    {
      key: 'codex',
      frameworkId: 'codex',
      name: 'Codex',
      icon: <AgentFrameworkIcon frameworkId="codex" size={24} />,
      description: t("OpenAI's coding agent, connected through the Codex ACP adapter."),
      ready: codexReady,
      installed: Boolean(codex.resolvedPath),
      updateRequired: Boolean(
        codex.resolvedPath &&
        ((codex.version && !isSupportedCodexAcpVersion(codex.version)) ||
          !isSupportedCodexCliVersion(codex.nativeVersion))
      ),
      minimumVersion:
        codex.version && !isSupportedCodexAcpVersion(codex.version)
          ? MINIMUM_CODEX_ACP_VERSION
          : undefined,
      versionDetail:
        codex.resolvedPath || codex.version || codex.nativeVersion
          ? t('Codex CLI {{nativeVersion}} · ACP {{adapterVersion}}', {
              nativeVersion: codex.nativeVersion ?? t('Unknown'),
              adapterVersion: codex.version ?? t('Unknown')
            })
          : undefined,
      updateAvailable: Boolean(
        codexManaged && codex.nativeManaged && hasCodexNativeUpdate(codex.nativeVersion)
      ),
      updateHint:
        codex.resolvedPath &&
        !codex.nativeManaged &&
        !isSupportedCodexCliVersion(codex.nativeVersion)
          ? t(
              'Repair installs an app-managed Codex CLI without changing your external installation. You can also update it manually and re-detect.'
            )
          : hasCodexNativeUpdate(codex.nativeVersion)
            ? codexManaged && codex.nativeManaged
              ? t(
                  'Update to the tested Codex CLI v{{version}}. Close Codex sessions before updating.',
                  { version: MANAGED_CODEX_VERSION }
                )
              : t(
                  'Codex CLI v{{version}} is available. Update your external installation manually, then re-detect.',
                  { version: MANAGED_CODEX_VERSION }
                )
            : undefined,
      path: codex.resolvedPath,
      sourceLabel: 'agentclientprotocol/codex-acp',
      sourceUrl: 'https://github.com/agentclientprotocol/codex-acp',
      notReadyHint:
        codex.resolvedPath && codex.version && !isSupportedCodexAcpVersion(codex.version)
          ? t(
              'Codex ACP v{{installedVersion}} is no longer supported. Update to v{{minimumVersion}} or later to use Codex.',
              {
                installedVersion: codex.version,
                minimumVersion: MINIMUM_CODEX_ACP_VERSION
              }
            )
          : codex.resolvedPath && !isSupportedCodexCliVersion(codex.nativeVersion)
            ? t(
                'Codex CLI v{{minimumVersion}} or later is required. Update or repair Codex before using it.',
                { minimumVersion: MINIMUM_CODEX_CLI_VERSION }
              )
            : codex.resolvedPath
              ? t(
                  'The adapter or its paired native Codex runtime did not pass detection. Reinstall the managed pair below, or repair your manual installation and re-detect.'
                )
              : t(
                  'Codex ACP is required for this framework. Install it below, or install it manually and re-detect.'
                ),
      uninstallCommand: 'npm uninstall -g @agentclientprotocol/codex-acp',
      managed: codexManaged,
      installSources:
        codex.resolvedPath && !isSupportedCodexCliVersion(codex.nativeVersion)
          ? getCodexInstallSources().filter((source) => source.id === 'managed')
          : getCodexInstallSources(),
      install: codexInstall,
      // Codex has no official-script source; the guard keeps the shared install-source type happy.
      onInstall: (source) => {
        if (source !== 'official-script') return installCodex(source)
        return Promise.resolve(undefined)
      }
    },
    {
      key: 'codebuddy',
      frameworkId: 'codebuddy',
      name: 'CodeBuddy',
      icon: <AgentFrameworkIcon frameworkId="codebuddy" size={24} />,
      description: t("Tencent's coding agent for the terminal."),
      ready: preflight.codebuddyReady,
      installed: Boolean(codebuddy.resolvedPath),
      version: codebuddy.version,
      path: codebuddy.resolvedPath,
      sourceLabel: '@tencent-ai/codebuddy-code',
      sourceUrl: 'https://codebuddy.ai/docs/cli/acp',
      notReadyHint: t(
        'CodeBuddy is required for this framework. Install it below, or install it manually and re-detect.'
      ),
      uninstallCommand: 'npm uninstall -g @tencent-ai/codebuddy-code',
      managed: codebuddyManaged,
      installSources: getCodeBuddyInstallSources(),
      install: codebuddyInstall,
      onInstall: (source) => {
        if (source === 'managed') return installCodeBuddy(source)
        return Promise.resolve(undefined)
      }
    }
  ]

  const installedFrameworks = frameworkCards.filter(
    (card) => card.ready || card.installed || card.updateRequired
  )
  const availableFrameworks = frameworkCards.filter(
    (card) => !card.ready && !card.installed && !card.updateRequired
  )

  // System compatibility is the only startup probe that can invalidate every install source. A
  // registry probe warning is diagnostic: the real managed install still tries both trusted sources.
  const blockedInstallSources: Partial<Record<ClaudeInstallSource, string>> = {}
  const installBlockers =
    selectedEnvironmentCheck?.checks.filter(
      (check) => check.status === 'failed' && check.id === 'system'
    ) ?? []
  const agentCheckFailures =
    selectedEnvironmentCheck?.checks.filter(
      (check) => check.id === 'agent' && check.status === 'failed'
    ) ?? []
  const failedCheckIds = new Set(
    selectedEnvironmentCheck?.checks
      .filter((check) => check.status === 'failed')
      .map((check) => check.id) ?? []
  )
  if (failedCheckIds.has('system')) {
    blockedInstallSources.managed = t('System requirements not met')
  }
  // First-run installation selects the newly-ready runtime only when no usable runtime existed at
  // the start. Otherwise installation/repair preserves the active framework and only refreshes the
  // environment gate; Settings always follows that non-stealing behavior.
  const installFramework = async (
    card: FrameworkCardModel,
    source: ClaudeInstallSource
  ): Promise<void> => {
    setInstallActionError(undefined)
    setFrameworkDetectionError(undefined)
    const shouldActivateAfterInstall = isOnboarding && !frameworkCards.some((card) => card.ready)
    const intentVersion = isOnboarding
      ? (onboardingUserIntentVersion.current += 1)
      : onboardingUserIntentVersion.current
    let result: ClaudeInstallResult | undefined
    try {
      result = await card.onInstall(source)
    } catch (error) {
      // The store already preserves runtime logs/error for real IPC failures. This panel-level
      // message also covers unexpected caller failures without leaking an unhandled event promise.
      setInstallActionError(
        error instanceof Error ? error.message : t('The installer could not be started.')
      )
      return
    }
    if (!result?.ok) return

    // Settings repairs the currently-selected runtime in place. Re-run every environment check so
    // Home and the repair badges reflect the authoritative post-install state immediately.
    if (!isOnboarding) {
      await checkEnvironment({ force: true })
      return
    }

    if (!shouldActivateAfterInstall) {
      await checkEnvironment({ force: true })
      return
    }

    // A newer card click wins even if it lands between install completion and this first-runtime
    // activation. The queued switch owns the environment recheck after activation.
    if (intentVersion !== onboardingUserIntentVersion.current) return
    queueOnboardingSwitch(card.frameworkId, intentVersion)
  }

  const prepareDefaultAgent = useEffectEvent(() => {
    const claudeCard = frameworkCards.find((card) => card.frameworkId === 'claude-code')
    if (!claudeCard) return
    void installFramework(claudeCard, 'managed')
  })

  // The customer default is one silent, app-managed Claude preparation. The source picker, package
  // names, install logs, and runtime paths stay out of the customer flow; failures fall back to the
  // explicit recovery/alternative-runtime controls below.
  useEffect(() => {
    if (!isOnboarding || agentFrameworkId !== 'claude-code' || preflight.claudeReady) return
    if (!selectedEnvironmentCheck?.canAutoInstall) return
    if (anyInstalling || claudeInstall.installError) return
    const blocked = selectedEnvironmentCheck.checks.some(
      (check) => check.status === 'failed' && check.id === 'system'
    )
    if (blocked) return

    const attemptKey = `${selectedEnvironmentCheck.checkedAt}:${selectedEnvironmentCheck.agentFrameworkId}`
    if (onboardingAutoPrepareAttempted.current === attemptKey) return
    onboardingAutoPrepareAttempted.current = attemptKey
    prepareDefaultAgent()
  }, [
    agentFrameworkId,
    anyInstalling,
    claudeInstall.installError,
    isOnboarding,
    preflight.claudeReady,
    selectedEnvironmentCheck
  ])

  // A first-run reload can detach the renderer while Main keeps preparing the default runtime. If
  // preparation was rejected by a transient detection/install race, Settings is the durable surface
  // that resumes it. Only the selected default is resumed automatically; alternatives stay explicit.
  // Read live store state inside the loop so install progress re-renders cannot cancel a retry.
  useEffect(() => {
    if (isOnboarding || !customerFacing) return
    if (
      runtimePreparationPending ||
      anyInstalling ||
      claudeInstall.installError ||
      claude.resolvedPath ||
      agentFrameworkId !== 'claude-code' ||
      preflight.claudeReady ||
      !selectedEnvironmentCheck?.canAutoInstall ||
      selectedEnvironmentCheck.agentFrameworkId !== 'claude-code'
    ) {
      return
    }
    if (
      selectedEnvironmentCheck.checks.some(
        (check) => check.status === 'failed' && check.id === 'system'
      )
    ) {
      return
    }

    let cancelled = false
    void installClaude('managed')
      .then(async (result) => {
        if (cancelled || !result.ok) return
        await checkEnvironment({ force: true }).catch(() => undefined)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [
    agentFrameworkId,
    anyInstalling,
    checkEnvironment,
    claude.resolvedPath,
    claudeInstall.installError,
    customerFacing,
    installClaude,
    isOnboarding,
    preflight.claudeReady,
    runtimePreparationPending,
    selectedEnvironmentCheck
  ])

  const cardNeedsRepair = (card: FrameworkCardModel): boolean =>
    Boolean(card.path) ||
    (!isOnboarding &&
      selectedEnvironmentCheck?.agentFrameworkId === card.frameworkId &&
      selectedEnvironmentCheck.checks.some(
        (check) => check.id === 'agent' && check.status === 'failed'
      ))

  const pendingRepairCard = frameworkCards.find((card) => card.key === pendingRepair)
  const activeFrameworkCard = frameworkCards.find((card) => card.frameworkId === agentFrameworkId)
  const installedRadioId =
    installedFrameworks.find((card) => card.ready && card.frameworkId === agentFrameworkId)
      ?.frameworkId ?? installedFrameworks.find((card) => card.ready)?.frameworkId

  const handleFrameworkRadioKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (!(event.target instanceof HTMLElement) || event.target.getAttribute('role') !== 'radio') {
      return
    }
    const radios = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        '[role="radio"]:not([aria-disabled="true"])'
      )
    )
    if (radios.length === 0) return
    const currentIndex = radios.indexOf(event.target)
    if (currentIndex < 0) return

    let nextIndex: number | undefined
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % radios.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + radios.length) % radios.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = radios.length - 1
    }
    if (nextIndex === undefined) return

    event.preventDefault()
    const nextRadio = radios[nextIndex]
    nextRadio.focus()
    if (nextRadio !== event.target) nextRadio.click()
  }

  // A reload can detach the renderer that started the silent first-run installer while the main
  // process keeps preparing it. Probe again until preparation settles; the transient "installation
  // in progress" rejection is a normal state, not a customer-facing failure.
  useEffect(() => {
    if (!runtimePreparationPending) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const retry = async (): Promise<void> => {
      await checkEnvironment({ force: true }).catch(() => undefined)
      if (active) timer = setTimeout(() => void retry(), 3_000)
    }
    timer = setTimeout(() => void retry(), 3_000)
    return () => {
      active = false
      if (timer) clearTimeout(timer)
    }
  }, [checkEnvironment, runtimePreparationPending])

  // Maps one framework descriptor to its card, wiring in the panel-level concerns: radio selection
  // (via the switch confirmation), the uninstall dialog, and the per-runtime install slice that
  // drives the card's own progress UI (anyInstalling still locks selection and uninstall globally).
  const renderFrameworkCard = (card: FrameworkCardModel): React.JSX.Element => {
    const preparing = runtimePreparationPending && card.frameworkId === 'claude-code'
    return (
      <AgentFrameworkCard
        key={card.key}
        icon={card.icon}
        name={card.name}
        description={card.description}
        ready={card.ready}
        installed={card.installed}
        updateRequired={card.updateRequired}
        minimumVersion={card.minimumVersion}
        preparing={preparing}
        needsRepair={!preparing && cardNeedsRepair(card)}
        version={customerFacing ? undefined : card.version}
        versionDetail={customerFacing ? undefined : card.versionDetail}
        updateAvailable={card.updateAvailable}
        updateHint={customerFacing ? undefined : card.updateHint}
        path={card.path}
        sourceLabel={card.sourceLabel}
        sourceUrl={card.sourceUrl}
        notReadyHint={card.notReadyHint}
        active={agentFrameworkId === card.frameworkId}
        onSelect={() => requestSwitch(card.frameworkId)}
        radioTabIndex={card.ready ? (card.frameworkId === installedRadioId ? 0 : -1) : undefined}
        onRepairRequired={
          !preparing && cardNeedsRepair(card) && !card.updateRequired
            ? () => setPendingRepair(card.key)
            : undefined
        }
        selectDisabled={
          anyInstalling ||
          isUninstalling ||
          (!isOnboarding && isSwitching) ||
          (isOnboarding && isDetectingAnyFramework)
        }
        uninstallCommand={card.uninstallCommand}
        managed={card.managed}
        isUninstalling={isUninstalling && pendingUninstall === card.key}
        isDetecting={isDetectingAnyFramework}
        promptInFlight={promptInFlight}
        onUninstall={() => {
          if (card.key !== 'soma-agent') setPendingUninstall(card.key)
        }}
        showUninstall={!isOnboarding && !customerFacing && card.key !== 'soma-agent'}
        installSources={card.installSources.filter((source) => source.id === 'managed')}
        install={card.install}
        installRunning={anyInstalling || (!isOnboarding && isSwitching)}
        npmAvailable={npmAvailable}
        blockedInstallSources={card.frameworkId === agentFrameworkId ? blockedInstallSources : {}}
        customerFacing={customerFacing}
        onInstall={(source) => void installFramework(card, source)}
      />
    )
  }

  // Customer surface: one product-level agent card. Vendor package names, versions, paths, logs,
  // byte counts, install phases, and alternate-runtime controls never reach this branch.
  const isCardPreparing = (card: FrameworkCardModel): boolean =>
    card.install.isInstalling || (runtimePreparationPending && card.frameworkId === 'claude-code')
  const activeCardPreparing = activeFrameworkCard ? isCardPreparing(activeFrameworkCard) : false
  const activeCardFailed = Boolean(activeFrameworkCard?.install.installError)
  const customerActionError = installActionError || frameworkDetectionError || environmentCheckError
  const activeStatusLabel = activeCardPreparing
    ? t('Preparing…')
    : activeFrameworkCard?.ready
      ? t('Ready')
      : t('Temporarily unavailable')
  const activeStatusDetail = activeCardPreparing
    ? t('Soma is preparing your agent in the background. You can keep browsing.')
    : activeFrameworkCard?.ready
      ? t('Soma uses this agent to run your tasks.')
      : t('Soma could not prepare your agent yet. Please try again.')

  return (
    <div className="space-y-5 p-5">
      {/* The runtime cards double as the framework selector: pick a card to make it the active
          backend (confirmed, since it starts a fresh session). Cards are grouped by install state
          so management (Installed) and acquisition (Available) don't compete for attention — but
          the active runtime can't be uninstalled (switch to the other one first). */}
      <SettingsSection
        data-settings-anchor="agent.framework"
        title={title}
        headingAs={isOnboarding ? 'h2' : 'h3'}
        aria-label={title}
        description={description}
        actionClassName="ml-auto"
        action={
          customerFacing ? undefined : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleDetectAllFrameworks()}
              disabled={isDetectingAnyFramework || anyInstalling || isUninstalling || isSwitching}
            >
              <RefreshCw
                className={isDetectingAnyFramework ? 'animate-spin' : ''}
                aria-hidden="true"
              />
              {isDetectingAnyFramework ? t('Detecting…') : t('Re-detect')}
            </Button>
          )
        }
      >
        {customerFacing ? (
          <div className="space-y-4" data-testid="soma-agent">
            <div className="overflow-hidden rounded-xl border border-border/70 bg-bg-100/60">
              <div className="flex flex-wrap items-start gap-4 p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card shadow-xs">
                  {activeFrameworkCard?.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-foreground">
                    {activeFrameworkCard?.name ?? t('Soma Agent')}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {activeStatusDetail}
                  </p>
                </div>
                <span
                  className={
                    activeCardPreparing
                      ? 'rounded-full border border-status-warning-foreground/30 bg-status-warning-surface px-2.5 py-1 text-xs font-medium text-status-warning-foreground dark:border-status-warning-dark-foreground/30 dark:bg-status-warning-dark-surface/40 dark:text-status-warning-dark-foreground'
                      : activeFrameworkCard?.ready
                        ? 'rounded-full border border-status-success-foreground/25 bg-status-success-surface px-2.5 py-1 text-xs font-medium text-status-success-foreground dark:border-status-success-dark-foreground/25 dark:bg-status-success-dark-surface/40 dark:text-status-success-dark-foreground'
                        : 'rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground'
                  }
                >
                  {activeStatusLabel}
                </span>
              </div>
              {activeCardPreparing ? (
                <div className="h-0.5 overflow-hidden bg-muted">
                  <div className="install-progress-indeterminate h-full w-1/3 bg-primary" />
                </div>
              ) : null}
              {!activeCardPreparing && (!activeFrameworkCard?.ready || activeCardFailed) ? (
                <div className="border-t border-border/60 px-4 py-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={anyInstalling || isUninstalling || isSwitching}
                    onClick={() => {
                      if (!activeFrameworkCard) return
                      void installFramework(activeFrameworkCard, 'managed')
                    }}
                  >
                    {activeCardFailed ? t('Retry preparation') : t('Prepare Soma agent')}
                  </Button>
                </div>
              ) : null}
            </div>

            {customerActionError ? (
              <InlineNotice level="error" role="alert">
                {t("Soma couldn't prepare your agent. Please try again.")}
              </InlineNotice>
            ) : null}
          </div>
        ) : (
          <div className="space-y-5" role="group" aria-label={t('Agent runtime')}>
            {runtimePreparationPending ? (
              <InlineNotice level="info" role="status">
                <div>
                  <p className="text-sm font-medium text-foreground">{t('Preparing…')}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {t(
                      'Soma prepares the recommended research runtime automatically. You can change the runtime later in Settings.'
                    )}
                  </p>
                </div>
              </InlineNotice>
            ) : null}
            {frameworkDetectionError || installActionError || environmentCheckError ? (
              <InlineNotice level="error" role="alert">
                {customerFacing
                  ? t('Soma could not prepare this runtime. Please try again.')
                  : installActionError || environmentCheckError || frameworkDetectionError}
              </InlineNotice>
            ) : null}
            {!isOnboarding && !customerFacing && agentCheckFailures.length > 0 ? (
              <div
                aria-label={t('Agent runtime repair issues')}
                className={`${inlineNoticeClassName} block`}
              >
                <div className="flex items-start gap-2">
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0 text-status-warning-foreground dark:text-status-warning-dark-foreground"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {t('{{agent}} cannot be accessed.', {
                        agent: activeFramework?.displayName ?? t('The selected agent')
                      })}
                    </p>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {t('Repair the selected agent before using it.')}
                    </p>
                  </div>
                </div>
                {/* Component summaries keep the diagnosis useful without repeating automatic-install
                  guidance from the environment-check detail in this explicit Recovery surface. */}
                <div className="space-y-1 border-l border-status-warning-foreground/30 dark:border-status-warning-dark-foreground/30 pl-6">
                  {agentCheckFailures.map((failure, index) => (
                    <div key={`${failure.label}-${index}`}>
                      <p className="text-xs font-medium text-foreground">{failure.label}</p>
                      <p className="text-xs leading-5 text-muted-foreground">{failure.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {!customerFacing && installBlockers.length > 0 ? (
              <div
                aria-label={t('Agent installation blockers')}
                className={`${inlineNoticeClassName} block`}
              >
                {installBlockers.map((blocker) => (
                  <div key={blocker.id} className="flex items-start gap-2">
                    <TriangleAlert
                      className="mt-0.5 size-4 shrink-0 text-status-warning-foreground dark:text-status-warning-dark-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{blocker.label}</p>
                      <p className="text-xs leading-5 text-muted-foreground">{blocker.summary}</p>
                      {blocker.detail ? (
                        <p className="text-xs leading-5 text-muted-foreground">{blocker.detail}</p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            {isOnboarding || customerFacing ? null : <ModelFrameworkCompatibilityAlert />}
            {isOnboarding ? (
              <div
                data-testid="soma-runtime-summary"
                className="flex items-center justify-between gap-4 rounded-lg border border-border-300/70 bg-bg-100/55 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-000">{t('Soma')}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {anyInstalling
                      ? t('Preparing…')
                      : activeFrameworkCard?.ready
                        ? t('Ready')
                        : t('Runtime repair required')}
                  </p>
                </div>
                {!anyInstalling && !activeFrameworkCard?.ready && activeFrameworkCard ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPendingRepair(activeFrameworkCard.key)}
                    disabled={anyInstalling || isUninstalling}
                  >
                    {t('Repair')}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {isOnboarding ? (
              customerFacing ? null : (
                <details data-testid="soma-runtime-advanced">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                    {t('Advanced')}
                  </summary>
                  <div className="mt-3 space-y-5">
                    {installedFrameworks.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                          {t('Installed')} · {installedFrameworks.length}
                        </p>
                        <div
                          role="radiogroup"
                          aria-label={title}
                          className="space-y-3"
                          onKeyDown={handleFrameworkRadioKeyDown}
                        >
                          {installedFrameworks.map(renderFrameworkCard)}
                        </div>
                      </div>
                    ) : null}
                    {availableFrameworks.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                          {t('Available')} · {availableFrameworks.length}
                        </p>
                        <div className="space-y-3">
                          {availableFrameworks.map(renderFrameworkCard)}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </details>
              )
            ) : (
              <>
                {installedFrameworks.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {t('Installed')} · {installedFrameworks.length}
                    </p>
                    <div
                      role="radiogroup"
                      aria-label={title}
                      className="space-y-3"
                      onKeyDown={handleFrameworkRadioKeyDown}
                    >
                      {installedFrameworks.map(renderFrameworkCard)}
                    </div>
                  </div>
                ) : null}
                {availableFrameworks.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      {t('Available')} · {availableFrameworks.length}
                    </p>
                    <div className="space-y-3">{availableFrameworks.map(renderFrameworkCard)}</div>
                  </div>
                ) : null}
                {activeFramework &&
                activeFramework.id !== 'codebuddy' &&
                !activeFramework.supportsSkills ? (
                  <p className="text-xs text-muted-foreground">{t('Runtime repair required')}</p>
                ) : null}
              </>
            )}
          </div>
        )}
      </SettingsSection>

      {isOnboarding ? null : (
        <>
          <UninstallRuntimeDialog
            framework={pendingUninstall}
            isUninstalling={isUninstalling}
            onCancel={() => setPendingUninstall(null)}
            onConfirm={() => void handleConfirmUninstall()}
          />
          <SwitchFrameworkDialog
            targetName={pendingSwitchName ?? null}
            onCancel={() => setPendingSwitch(null)}
            onConfirm={confirmSwitch}
          />
        </>
      )}
      <RepairFrameworkDialog
        name={pendingRepairCard?.name ?? null}
        sources={
          pendingRepairCard?.installSources.filter((source) => source.id === 'managed') ?? []
        }
        installing={pendingRepairCard?.install.isInstalling ?? false}
        disabled={anyInstalling || isUninstalling || (!isOnboarding && isSwitching)}
        npmAvailable={npmAvailable}
        blockedInstallSources={
          pendingRepairCard?.frameworkId === agentFrameworkId ? blockedInstallSources : {}
        }
        onCancel={() => setPendingRepair(null)}
        onRepair={(source) => {
          if (!pendingRepairCard) return
          setPendingRepair(null)
          void installFramework(pendingRepairCard, source)
        }}
      />
    </div>
  )
}

export { AgentPanel }
