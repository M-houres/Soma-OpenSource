import { spawn } from 'node:child_process'
import { isAbsolute, join } from 'node:path'

import type { AgentFramework } from './types'
import {
  SOMA_AGENT_AUTH_METHOD,
  SOMA_AGENT_EPHEMERAL_SESSION,
  SOMA_AGENT_INSTRUCTIONS,
  SOMA_AGENT_TOOL_LESS,
  somaAgentAcpConfigSchema
} from '../soma-agent/acp'
import { resolveSomaAgentModelTarget } from '../soma-agent/model'
import { SOMA_AGENT_ACP_ARG } from '../mcp-server-args'
import { nodeRuntimeEnvironment } from '../node-process-host'
import { SOMA_AGENT_DEFAULT_MAX_STEPS } from '../soma-agent/defaults'
import {
  PermissionProfileUnavailableError,
  type PermissionProfileApplication
} from '../acp/permission-profile-controller'
import {
  OPEN_SCIENCE_SKILL_RUNTIME_SESSION_OPTION,
  createSkillRuntimeAcpServerConfig
} from '../skills/runtime-mcp-server'
import { resolveProviderCoreReasoningParameters } from '../settings/provider-core-adapter'
import { isProductionDelegatedWorkFramework } from '../delegation/production-readiness'

const DEFAULT_CONTEXT_WINDOW = 128_000

const brokerOwnedPermissionProfile = (
  profile: import('../../shared/permission-profiles').PermissionProfileId,
  modes: import('@agentclientprotocol/sdk').SessionModeState | null | undefined
): PermissionProfileApplication => {
  const availableModeIds = modes?.availableModes.map((mode) => mode.id) ?? []
  if (modes && !availableModeIds.includes('default')) {
    throw new PermissionProfileUnavailableError(profile)
  }
  return {
    ...(modes && modes.currentModeId !== 'default' ? { modeId: 'default' } : {}),
    state: {
      selectedProfile: profile,
      effectiveProfile: profile,
      currentModeId: modes ? 'default' : undefined,
      availableModeIds,
      ...(profile === 'auto' ? { autoReviewStrategy: 'conservative' as const } : {}),
      fullAccessAvailable: true
    }
  }
}

export const somaAgentFramework: AgentFramework = {
  id: 'soma-agent',
  displayName: 'Soma Agent',
  commandShellDialect: process.platform === 'win32' ? 'powershell' : 'posix',
  contextCompaction: { kind: 'framework-managed' },
  supportsSkills: true,
  supportsDelegatedWork: isProductionDelegatedWorkFramework('soma-agent'),
  acceptsStdioMcp: true,
  supportsLiveEffortChange: false,
  supportedApiTypes: ['responses', 'anthropic', 'openai'],

  spawn(input) {
    const storageDirectory = input.env.SOMA_AGENT_STORAGE_DIR
    if (!isAbsolute(input.executablePath) || !storageDirectory || !isAbsolute(storageDirectory)) {
      throw new Error('Invalid Soma Agent launch configuration.')
    }
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      USERPROFILE: process.env.USERPROFILE,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      APPDATA: process.env.APPDATA,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      ...nodeRuntimeEnvironment(),
      ...input.env
    }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'OPEN_SCIENCE_INSTALLATION_OWNER'] as const) {
      if (env[key] === undefined) delete env[key]
    }
    return (input.spawnProcess ?? spawn)(
      process.execPath,
      [input.executablePath, SOMA_AGENT_ACP_ARG, storageDirectory],
      {
        env,
        stdio: 'pipe',
        windowsHide: true
      }
    )
  },

  async prepareDelegatedSpawn(backend, runtimeHome) {
    return {
      executablePath: backend.executablePath,
      args: [...(backend.args ?? [])],
      env: {
        ...backend.env,
        SOMA_AGENT_STORAGE_DIR: join(runtimeHome, 'soma-agent')
      },
      proxyEnvironmentMode: backend.proxyEnvironmentMode
    }
  },

  prepareModelConfig(provider, context) {
    if (!isAbsolute(context.storageRoot)) {
      throw new Error('Soma Agent requires an absolute storage root.')
    }
    const target = resolveSomaAgentModelTarget(provider)
    if (!provider.key) {
      throw new Error('Soma Agent requires an authorized model key or Soma loopback route.')
    }
    const contextWindow = provider.contextWindow ?? DEFAULT_CONTEXT_WINDOW
    const config = somaAgentAcpConfigSchema.parse({
      protocol: target.protocol,
      endpoint: target.endpoint,
      token: provider.key,
      model: target.model,
      maxSteps: SOMA_AGENT_DEFAULT_MAX_STEPS,
      ...(provider.maxOutputTokens === undefined
        ? {}
        : { maxOutputTokens: provider.maxOutputTokens }),
      contextWindow,
      inputCapabilities: { images: provider.supportsImageInput === true },
      ...(context.reasoningEffort
        ? {
            reasoningEffort: context.reasoningEffort,
            parameters: resolveProviderCoreReasoningParameters(
              { ...provider, model: target.model },
              target.protocol,
              context.reasoningEffort
            )
          }
        : {})
    })
    return {
      env: {
        SOMA_AGENT_STORAGE_DIR: join(context.storageRoot, 'soma-agent')
      },
      args: [],
      authentication: {
        methodId: SOMA_AGENT_AUTH_METHOD,
        _meta: { [SOMA_AGENT_AUTH_METHOD]: config }
      },
      sessionModel: target.model
    }
  },

  buildSessionSetup(context) {
    const instructions = context.systemPromptAppends.filter(Boolean).join('\n\n')
    const runtime = context.sessionOptions?.[OPEN_SCIENCE_SKILL_RUNTIME_SESSION_OPTION] as
      | {
          command?: string
          entryPath?: string
          root?: string
          skillsDirectory?: string
          installedCount?: number
          enabledCount?: number
          installedNames?: string[]
          enabledNames?: string[]
        }
      | undefined
    const scope = context.skillRuntimeScope
    const skillRuntime =
      !context.toolLess &&
      runtime &&
      scope !== undefined &&
      (scope === 'all' || scope.length > 0) &&
      typeof runtime.command === 'string' &&
      typeof runtime.entryPath === 'string' &&
      typeof runtime.root === 'string'
        ? createSkillRuntimeAcpServerConfig({
            command: runtime.command,
            entryPath: runtime.entryPath,
            root: runtime.root,
            ...(typeof runtime.skillsDirectory === 'string'
              ? { skillsDirectory: runtime.skillsDirectory }
              : {}),
            ...(typeof runtime.installedCount === 'number'
              ? { installedCount: runtime.installedCount }
              : {}),
            ...(typeof runtime.enabledCount === 'number'
              ? { enabledCount: runtime.enabledCount }
              : {}),
            ...(runtime.installedNames ? { installedNames: runtime.installedNames } : {}),
            ...(runtime.enabledNames ? { enabledNames: runtime.enabledNames } : {}),
            ...(scope !== 'all' ? { allowedNames: scope } : {})
          })
        : undefined
    return {
      ...(skillRuntime ? { mcpServers: [skillRuntime] } : {}),
      meta: {
        [SOMA_AGENT_INSTRUCTIONS]: instructions,
        ...(context.toolLess
          ? {
              [SOMA_AGENT_TOOL_LESS]: true,
              [SOMA_AGENT_EPHEMERAL_SESSION]: true
            }
          : {})
      },
      persistentSystemPrompt: instructions,
      ...(context.turnPromptReminders?.length
        ? { promptPrefix: context.turnPromptReminders.join('\n\n') }
        : {})
    }
  },

  mapPermissionProfile: brokerOwnedPermissionProfile
}
