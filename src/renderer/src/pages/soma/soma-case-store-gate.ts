import type { SomaCommercePublicConfig } from '../../../../shared/soma-commerce'

// Temporary GA kill switch. The server flag and this client flag must both opt in. Keep this off
// until migration 030 and production siteSettings.caseStore=false are confirmed.
export const SOMA_CASE_STORE_CLIENT_ENABLED = false

let testOverride: boolean | undefined

export const isSomaCaseStoreEnabled = (
  config: Pick<SomaCommercePublicConfig, 'features'> | undefined | null
): boolean =>
  (testOverride ?? SOMA_CASE_STORE_CLIENT_ENABLED) && config?.features.caseStore === true

export const setSomaCaseStoreClientEnabledForTests = (enabled: boolean | undefined): void => {
  testOverride = enabled
}
