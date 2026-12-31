import { describe, expect, it } from 'vitest'

import {
  assertAgentRoutingSnapshot,
  buildClaudeFallbackSettings,
  buildCustomProviderSettings
} from './soma-agent-windows-certification.mjs'

const snapshot = (
  agentFrameworkId: string,
  frameworks = ['soma-agent', 'claude-code']
): {
  agentFrameworkId: string
  agentFrameworks: Array<{ id: string }>
} => ({
  agentFrameworkId,
  agentFrameworks: frameworks.map((id) => ({ id }))
})

describe('Soma Agent Windows certification fixtures', () => {
  it('leaves the custom-provider framework unset so packaged Soma resolves its default', () => {
    const settings = buildCustomProviderSettings()

    expect(settings).not.toHaveProperty('agentFrameworkId')
    expect(settings.providers).toEqual([
      expect.objectContaining({
        id: 'certification-custom-provider',
        type: 'custom',
        apiEndpoints: ['openai']
      })
    ])
    expect(settings.activeProviderId).toBe('certification-custom-provider')
  })

  it('models Claude subscription fallback without forcing a persisted framework override', () => {
    const settings = buildClaudeFallbackSettings()

    expect(settings).not.toHaveProperty('agentFrameworkId')
    expect(settings.providers).toEqual([
      expect.objectContaining({
        id: 'builtin-claude-shared',
        type: 'claude-shared'
      })
    ])
    expect(settings.activeProviderId).toBe('builtin-claude-shared')
  })

  it('accepts the resolved framework and rejects mismatches or a missing fallback engine', () => {
    expect(() =>
      assertAgentRoutingSnapshot(snapshot('soma-agent'), 'soma-agent', 'Custom Provider default')
    ).not.toThrow()
    expect(() =>
      assertAgentRoutingSnapshot(snapshot('claude-code'), 'claude-code', 'Claude fallback')
    ).not.toThrow()
    expect(() =>
      assertAgentRoutingSnapshot(snapshot('claude-code'), 'soma-agent', 'Custom Provider default')
    ).toThrow('resolved to claude-code instead of soma-agent')
    expect(() =>
      assertAgentRoutingSnapshot(
        snapshot('soma-agent', ['soma-agent']),
        'soma-agent',
        'Custom Provider default'
      )
    ).toThrow('did not expose both Soma Agent and Claude Code')
  })
})
