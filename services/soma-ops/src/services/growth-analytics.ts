import { z } from 'zod'

export const growthEventSchema = z
  .object({
    eventName: z.enum([
      'invite_shared',
      'invite_redeemed',
      'campaign_viewed',
      'campaign_submitted',
      'reward_claimed'
    ]),
    channel: z.string().trim().min(1).max(64).default('account'),
    metadata: z
      .record(
        z.string().trim().min(1).max(64),
        z.union([z.string().max(200), z.number(), z.boolean()])
      )
      .default({})
  })
  .strict()
  .refine((value) => JSON.stringify(value.metadata).length <= 2048, {
    message: 'Growth event metadata is too large.',
    path: ['metadata']
  })

export type GrowthEventInput = z.infer<typeof growthEventSchema>
