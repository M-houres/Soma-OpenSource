import { describe, expect, it } from 'vitest'

import {
  CLAUDE_EXECUTABLE_MISSING_MESSAGE,
  NO_ACTIVE_PROVIDER_MESSAGE
} from '../../../../shared/run-error-classification'
import { isAgentSetupRequired, resolveAgentSetupRecovery } from './agent-setup-error'

describe('agent setup recovery', () => {
  it('routes a missing provider to Model settings', () => {
    expect(isAgentSetupRequired(NO_ACTIVE_PROVIDER_MESSAGE)).toBe(true)
    expect(
      resolveAgentSetupRecovery(`Error invoking remote method: ${NO_ACTIVE_PROVIDER_MESSAGE}`)
    ).toMatchObject({
      panel: 'model',
      actionLabelKey: 'Model settings'
    })
  })

  it.each([
    CLAUDE_EXECUTABLE_MISSING_MESSAGE,
    'Claude executable path is not configured. Complete Claude detection in settings first.',
    'ACP connection closed before the session started.',
    'opencode executable not found. Install opencode or set its path in settings.',
    'Soma Codex ACP adapter not found. Install Codex in settings.'
  ])('routes a missing execution runtime to Soma setup: %s', (message) => {
    expect(isAgentSetupRequired(message)).toBe(true)
    expect(resolveAgentSetupRecovery(message)).toMatchObject({
      panel: 'agent',
      actionLabelKey: 'Finish setup'
    })
  })

  it('does not classify ordinary provider failures as setup failures', () => {
    expect(isAgentSetupRequired('Could not connect to the model provider: timeout')).toBe(false)
  })
})
