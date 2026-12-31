import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import {
  OPEN_SCIENCE_SKILL_RUNTIME_SESSION_OPTION,
  SKILL_RUNTIME_MCP_SERVER_NAME
} from '../skills/runtime-mcp-server'
import { SOMA_AGENT_ACP_ARG } from '../mcp-server-args'
import { SOMA_AGENT_AUTH_METHOD, SOMA_AGENT_INSTRUCTIONS } from '../soma-agent/acp'
import { somaAgentFramework } from './soma-agent'

const storageRoot = join(process.cwd(), 'runtime-test')
const entryPath = join(storageRoot, 'out', 'backend', 'index.cjs')

const provider = {
  type: 'custom' as const,
  baseUrl: 'http://127.0.0.1:43123/v1',
  openaiBaseUrl: 'http://127.0.0.1:43123/v1',
  responsesBaseUrl: 'http://127.0.0.1:43123/v1',
  model: 'scientific-model',
  key: 'secret-key',
  apiEndpoints: ['openai'] as const,
  contextWindow: 64_000,
  maxOutputTokens: 4_096,
  supportsImageInput: true
}

describe('somaAgentFramework', () => {
  it('builds a host-owned ACP model configuration without putting the key in env', () => {
    const config = somaAgentFramework.prepareModelConfig(provider, {
      storageRoot,
      executablePath: entryPath,
      reasoningEffort: 'high'
    })

    expect(config.env).toEqual({
      SOMA_AGENT_STORAGE_DIR: join(storageRoot, 'soma-agent')
    })
    expect(JSON.stringify(config.env)).not.toContain('secret-key')
    expect(config.authentication).toMatchObject({
      methodId: SOMA_AGENT_AUTH_METHOD,
      _meta: {
        [SOMA_AGENT_AUTH_METHOD]: {
          protocol: 'chat-completions',
          endpoint: 'http://127.0.0.1:43123/v1/chat/completions',
          token: 'secret-key',
          model: 'scientific-model',
          maxSteps: 64,
          maxOutputTokens: 4_096,
          contextWindow: 64_000,
          inputCapabilities: { images: true }
        }
      }
    })
  })

  it('launches the backend runtime helper with isolated storage arguments', () => {
    const spawnProcess = vi.fn().mockReturnValue({})
    somaAgentFramework.spawn({
      executablePath: entryPath,
      env: { SOMA_AGENT_STORAGE_DIR: join(storageRoot, 'soma-agent') },
      args: [],
      spawnProcess
    })

    expect(spawnProcess).toHaveBeenCalledWith(
      process.execPath,
      [entryPath, SOMA_AGENT_ACP_ARG, join(storageRoot, 'soma-agent')],
      expect.objectContaining({
        stdio: 'pipe',
        windowsHide: true,
        env: expect.objectContaining({
          SOMA_AGENT_STORAGE_DIR: join(storageRoot, 'soma-agent')
        })
      })
    )
  })

  it('uses the provider output default when no model output cap is configured', () => {
    const config = somaAgentFramework.prepareModelConfig(
      { ...provider, maxOutputTokens: undefined },
      { storageRoot, executablePath: entryPath }
    )
    const authentication = config.authentication?._meta?.[SOMA_AGENT_AUTH_METHOD] as
      Record<string, unknown> | undefined

    expect(authentication).toBeDefined()
    expect(authentication).not.toHaveProperty('maxOutputTokens')
  })

  it('mounts the scoped Skill runtime MCP server through session setup', () => {
    const setup = somaAgentFramework.buildSessionSetup({
      systemPromptAppends: ['Soma system guidance'],
      turnPromptReminders: ['Current turn reminder'],
      skillRuntimeScope: ['literature-review'],
      sessionOptions: {
        [OPEN_SCIENCE_SKILL_RUNTIME_SESSION_OPTION]: {
          command: process.execPath,
          entryPath: join(storageRoot, 'skills-runner.js'),
          root: join(storageRoot, 'skills'),
          skillsDirectory: join(storageRoot, 'skills', 'catalog')
        }
      }
    })

    expect(setup.meta).toMatchObject({
      [SOMA_AGENT_INSTRUCTIONS]: 'Soma system guidance'
    })
    expect(setup.persistentSystemPrompt).toBe('Soma system guidance')
    expect(setup.promptPrefix).toBe('Current turn reminder')
    expect(setup.mcpServers).toEqual([
      expect.objectContaining({
        name: SKILL_RUNTIME_MCP_SERVER_NAME,
        command: process.execPath,
        args: expect.arrayContaining([
          join(storageRoot, 'skills-runner.js'),
          '--open-science-skill-runtime-mcp'
        ]),
        env: expect.arrayContaining([
          {
            name: 'OPEN_SCIENCE_SKILL_RUNTIME_DIRECTORY',
            value: join(storageRoot, 'skills', 'catalog')
          }
        ])
      })
    ])
  })

  it('keeps every permission profile broker-owned in the default ACP mode', () => {
    const modes = {
      currentModeId: 'default',
      availableModes: [{ id: 'default', name: 'Default' }]
    }
    expect(somaAgentFramework.mapPermissionProfile('full', modes)).toMatchObject({
      state: {
        selectedProfile: 'full',
        effectiveProfile: 'full',
        currentModeId: 'default',
        fullAccessAvailable: true
      }
    })
    expect(somaAgentFramework.mapPermissionProfile('auto', modes)).toMatchObject({
      state: {
        selectedProfile: 'auto',
        autoReviewStrategy: 'conservative',
        currentModeId: 'default'
      }
    })
    expect(() =>
      somaAgentFramework.mapPermissionProfile('ask', {
        currentModeId: 'bypassPermissions',
        availableModes: [{ id: 'bypassPermissions', name: 'Bypass' }]
      })
    ).toThrow('Permission profile is not available')
  })

  it('accepts stdio MCP and is certified for delegated work', () => {
    expect(somaAgentFramework.acceptsStdioMcp).toBe(true)
    expect(somaAgentFramework.supportedApiTypes).toEqual(['responses', 'anthropic', 'openai'])
    expect(somaAgentFramework.supportsDelegatedWork).toBe(true)
  })

  it('prepares an isolated storage root and preserves backend launch inputs for delegation', async () => {
    const backend = {
      framework: somaAgentFramework,
      executablePath: entryPath,
      env: { EXISTING: 'value', SOMA_AGENT_STORAGE_DIR: '/shared/soma-agent' },
      args: ['--runtime-flag'],
      proxyEnvironmentMode: 'replace' as const
    }
    await expect(
      somaAgentFramework.prepareDelegatedSpawn?.(
        backend,
        join(storageRoot, 'delegation/runtime/a1')
      )
    ).resolves.toEqual({
      executablePath: entryPath,
      args: ['--runtime-flag'],
      env: {
        EXISTING: 'value',
        SOMA_AGENT_STORAGE_DIR: join(storageRoot, 'delegation/runtime/a1', 'soma-agent')
      },
      proxyEnvironmentMode: 'replace'
    })
  })
})
