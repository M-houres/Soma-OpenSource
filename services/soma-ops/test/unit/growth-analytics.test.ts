import { describe, expect, it } from 'vitest'

import { growthEventSchema } from '../../src/services/growth-analytics.js'

describe('growth analytics event contract', () => {
  it.each([
    'invite_shared',
    'invite_redeemed',
    'campaign_viewed',
    'campaign_submitted',
    'reward_claimed'
  ])('accepts the reviewed event name %s', (eventName) => {
    expect(
      growthEventSchema.parse({
        eventName,
        metadata: { campaignId: 'campaign-1', pointsGranted: 100, hasCaseReward: false }
      })
    ).toMatchObject({ eventName, channel: 'account' })
  })

  it('rejects arbitrary event names and extra top-level fields', () => {
    expect(() => growthEventSchema.parse({ eventName: 'purchase', metadata: {} })).toThrow()
    expect(() =>
      growthEventSchema.parse({
        eventName: 'invite_shared',
        channel: 'account',
        metadata: {},
        userId: 'forged-user'
      })
    ).toThrow()
  })

  it('rejects oversized channel and metadata payloads', () => {
    expect(() =>
      growthEventSchema.parse({
        eventName: 'invite_shared',
        channel: 'x'.repeat(65),
        metadata: {}
      })
    ).toThrow()
    expect(() =>
      growthEventSchema.parse({
        eventName: 'campaign_viewed',
        metadata: { note: 'x'.repeat(201) }
      })
    ).toThrow()
    expect(() =>
      growthEventSchema.parse({
        eventName: 'campaign_viewed',
        metadata: Object.fromEntries(
          Array.from({ length: 20 }, (_, index) => [`field_${index}`, 'x'.repeat(200)])
        )
      })
    ).toThrow(/metadata/i)
  })
})
