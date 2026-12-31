import type { OfficialMarketplaceSourceConfig } from './service'
import signingKeys from '../../../../resources/specialists/marketplace-signing-keys.json'

// Soma publishes medical public-data Specialists independently of the OpenScience catalog.
// Packages are self-contained (specialist.json plus every required Skill) and are installed
// locally; only metadata and artifacts are fetched from the CDN.
export const SOMA_CLOUD_MARKETPLACE_SOURCE: OfficialMarketplaceSourceConfig = {
  id: 'soma-cloud',
  name: 'Soma 云端专家市场',
  repositoryUrl: 'https://github.com/M-houres/Soma',
  ref: 'main',
  metadataBaseUrls: ['https://soma.restin.top/specialist-marketplace/v2/'],
  artifactBaseUrls: ['https://soma.restin.top/specialist-marketplace/v2/'],
  trustedKeys: signingKeys.keys
}
