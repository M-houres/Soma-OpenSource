import type { TFunction } from 'i18next'

import type { ConfiguredModelCatalogEntry } from '../../../../shared/configured-model-catalog'
import type { ChatApiEndpoint } from '../../../../shared/model-preference-contract'
import type { ProviderType, ProviderView } from '../../../../shared/settings'

export const modelUnavailableReason = (
  option: Pick<ConfiguredModelCatalogEntry, 'label' | 'model' | 'unavailableReason'>,
  _provider: Pick<ProviderView, 'type' | 'vendorId' | 'apiEndpoints'>,
  _frameworkName: string,
  _frameworkEndpoints: readonly ChatApiEndpoint[],
  t: TFunction
): string | undefined => {
  if (!option.unavailableReason) return undefined
  return t('Not compatible with the active agent framework.')
}

// Why a provider can't drive the current session. Keep runtime mechanics out of the user-facing
// explanation; the model picker is a product surface, not an agent-framework console.
export const incompatibilityReason = (
  _provider: { apiEndpoints?: readonly ChatApiEndpoint[]; type: ProviderType; name: string },
  _frameworkName: string,
  _frameworkEndpoints: readonly ChatApiEndpoint[],
  t: TFunction
): string => t('Not compatible with the active agent framework.')
