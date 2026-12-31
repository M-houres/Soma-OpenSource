import { describe, expect, it } from 'vitest'
import { parseSystemSettingValue } from '../../src/db/settings.js'

const legacyFeatureFlags = {
  caseStore: false,
  skillMarketplace: true,
  invitations: true,
  campaigns: true,
  notifications: true,
  scheduledTasks: false,
  remoteSkillUpdates: true,
  computerUse: false,
  trial: true
}

describe('feature flag settings', () => {
  it('defaults goalMode to false for rows created before the 1.4 flag existed', () => {
    const parsed = parseSystemSettingValue('feature_flags', legacyFeatureFlags)

    expect(parsed).toMatchObject({ goalMode: false })
  })

  it('preserves an explicit operator value', () => {
    const parsed = parseSystemSettingValue('feature_flags', {
      ...legacyFeatureFlags,
      goalMode: true
    })

    expect(parsed).toMatchObject({ goalMode: true })
  })
})
