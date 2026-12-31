import type { SomaCommerceBalanceSummary } from '../../../../shared/soma-commerce'

const expiredTrialPoints = (summary: SomaCommerceBalanceSummary | undefined): number =>
  summary?.trial && !summary.trial.active ? Math.max(0, summary.trial.pointsRemaining) : 0

export const somaSpendablePoints = (
  summary: SomaCommerceBalanceSummary | undefined,
  fallbackBalance: number
): number => Math.max(0, (summary?.balance ?? fallbackBalance) - expiredTrialPoints(summary))

export const formatSomaTrialDate = (value: string, locale: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)
}

export type SomaTrialState = 'active' | 'expired' | 'used_up'

// `active` is false both when the grant expired and when the points were fully spent. They are
// different user stories, so every trial surface asks this helper instead of treating both as
// "expired" (which used to read "Points expired · Expires <future date>").
export const somaTrialState = (
  trial: NonNullable<SomaCommerceBalanceSummary['trial']>,
  now: number = Date.now()
): SomaTrialState => {
  if (trial.active) return 'active'
  return new Date(trial.expiresAt).getTime() <= now ? 'expired' : 'used_up'
}
