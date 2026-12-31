import { describe, expect, it } from 'vitest'

import { shouldEnforceReleasedAgentFrameworks } from './release-policy'

describe('shouldEnforceReleasedAgentFrameworks', () => {
  it('enforces the released surface for packaged builds even when the test switch is set', () => {
    expect(
      shouldEnforceReleasedAgentFrameworks(true, {
        OPEN_SCIENCE_E2E_ALLOW_INTERNAL_AGENT_FRAMEWORKS: '1'
      })
    ).toBe(true)
  })

  it('enforces the released surface for ordinary source runs', () => {
    expect(shouldEnforceReleasedAgentFrameworks(false, {})).toBe(true)
  })

  it('allows internal adapters only for an explicitly switched source-tree acceptance run', () => {
    expect(
      shouldEnforceReleasedAgentFrameworks(false, {
        OPEN_SCIENCE_E2E_ALLOW_INTERNAL_AGENT_FRAMEWORKS: '1'
      })
    ).toBe(false)
  })
})
