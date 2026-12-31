import type { SomaCommercePublicConfig } from '../../../../shared/soma-commerce'
import { somaReleaseFeatures } from '../../../../shared/soma-release-features'

// Goal mode follows the same two-lock rule as scheduled tasks: the public build decides whether the
// feature exists at all, and operations may disable it again without shipping a new client.
export const resolveGoalModeEnabled = (
  buildEnabled: boolean,
  config: Pick<SomaCommercePublicConfig, 'features'> | undefined | null
): boolean => buildEnabled && config?.features.goalMode !== false

export const isSomaGoalModeEnabled = (
  config: Pick<SomaCommercePublicConfig, 'features'> | undefined | null
): boolean => resolveGoalModeEnabled(somaReleaseFeatures.goalMode, config)
