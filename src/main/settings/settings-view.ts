import {
  DEFAULT_SESSION_DETAILS_MODEL_CONFIGURATION,
  resolveAgentFrameworkForSettings,
  resolveReleasedAgentFrameworkId,
  type ProviderView,
  type SettingsSnapshot
} from '../../shared/settings'
import { resolveNetworkProxySettings } from '../../shared/network-proxy'
import {
  DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
  normalizeNotebookNetworkSettings
} from '../../shared/notebook-network'
import {
  listAgentFrameworks,
  listReleasedAgentFrameworks,
  type AgentFrameworkId
} from '../agent-framework'
import { toSettingsPreferencesSnapshot } from './preferences'
import type { StoredProvider, StoredSettings } from './types'

type ManagedRuntimeProjection = {
  isManagedCodexNativePath: (path: string) => boolean
  isManagedRuntimePath: (frameworkId: AgentFrameworkId, path: string) => boolean
}

type ProviderViewProjection = {
  toProviderView: (provider: StoredProvider, activeModel?: string) => ProviderView
}

export const buildSettingsSnapshot = (
  settings: StoredSettings,
  runtimeManager: ManagedRuntimeProjection,
  providers: ProviderViewProjection,
  options: Readonly<{ enforceReleasedAgentFrameworks?: boolean }> = {}
): SettingsSnapshot => {
  const preferences = toSettingsPreferencesSnapshot(settings)
  const agentFrameworks = options.enforceReleasedAgentFrameworks
    ? listReleasedAgentFrameworks()
    : listAgentFrameworks()
  const selectedFrameworkId = resolveAgentFrameworkForSettings(settings)
  const agentFrameworkId = options.enforceReleasedAgentFrameworks
    ? resolveReleasedAgentFrameworkId(selectedFrameworkId)
    : selectedFrameworkId

  return {
    claude: settings.claude ?? {},
    opencode: { resolvedPath: settings.opencodePath, version: settings.opencodeVersion },
    codebuddy: { resolvedPath: settings.codebuddyPath, version: settings.codebuddyVersion },
    codex: {
      resolvedPath: settings.codex?.resolvedPath,
      version: settings.codex?.version,
      nativeVersion: settings.codex?.nativeVersion,
      ...(settings.codex?.nativePath
        ? { nativeManaged: runtimeManager.isManagedCodexNativePath(settings.codex.nativePath) }
        : {})
    },
    claudeManaged: settings.claude?.resolvedPath
      ? runtimeManager.isManagedRuntimePath('claude-code', settings.claude.resolvedPath)
      : false,
    opencodeManaged: settings.opencodePath
      ? runtimeManager.isManagedRuntimePath('opencode', settings.opencodePath)
      : false,
    codebuddyManaged: settings.codebuddyPath
      ? runtimeManager.isManagedRuntimePath('codebuddy', settings.codebuddyPath)
      : false,
    codexManaged: settings.codex?.resolvedPath
      ? runtimeManager.isManagedRuntimePath('codex', settings.codex.resolvedPath)
      : false,
    activeProviderId: settings.activeProviderId,
    claudeSubscriptionProviderId: settings.claudeSubscriptionProviderId,
    activeModel: settings.activeModel,
    providers: settings.providers.map((provider) =>
      providers.toProviderView(
        provider,
        provider.id === settings.activeProviderId ? settings.activeModel : undefined
      )
    ),
    onboardingCompletedAt: preferences.onboardingCompletedAt,
    packageMirror: settings.packageMirror,
    networkProxy: resolveNetworkProxySettings(settings.networkProxy),
    notebookNetwork: settings.notebookNetwork
      ? normalizeNotebookNetworkSettings(settings.notebookNetwork)
      : DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
    reasoningEffort: preferences.reasoningEffort,
    subagentModel: settings.subagentModel ?? { mode: 'inherit' },
    reviewerModel: settings.reviewerModel ?? { mode: 'inherit' },
    sessionDetailsModel:
      settings.sessionDetailsModel ?? DEFAULT_SESSION_DETAILS_MODEL_CONFIGURATION,
    visionModel: settings.visionModel,
    notificationsEnabled: preferences.notificationsEnabled,
    showNotificationContent: preferences.showNotificationContent,
    conversationSkillImportEnabled: preferences.conversationSkillImportEnabled,
    showDisabledSkills: preferences.showDisabledSkills,
    closePreference: preferences.closePreference,
    appIconVariant: preferences.appIconVariant,
    projectFilesFilter: preferences.projectFilesFilter,
    defaultPermissionProfile: preferences.defaultPermissionProfile,

    agentFrameworkId,
    agentFrameworks: agentFrameworks.map((framework) => ({
      id: framework.id,
      displayName: framework.displayName,
      supportsSkills: framework.supportsSkills,
      supportsDelegatedWork: framework.supportsDelegatedWork,
      supportedApiTypes: [...framework.supportedApiTypes]
    }))
  }
}
