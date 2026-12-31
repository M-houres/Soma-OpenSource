import { OFFICIAL_MARKETPLACE_TRUST, type MarketplaceTrust } from './protocol'

// Official transport locations only. Publisher metadata cannot choose download hosts.
export type SkillMarketplaceSource = {
  repository: string
  ref: string
  cdnBaseUrl: string
  trust: MarketplaceTrust
  githubFallback: boolean
}

export const OFFICIAL_SKILL_MARKETPLACE_SOURCE: SkillMarketplaceSource = {
  repository: 'M-houres/Soma',
  ref: 'skill-marketplace',
  cdnBaseUrl: 'https://soma.restin.top/skill-marketplace/v1/',
  trust: OFFICIAL_MARKETPLACE_TRUST,
  // The signed Soma catalog is self-hosted. Never depend on an upstream repository being reachable.
  githubFallback: false
}

const environmentSource = (environment: NodeJS.ProcessEnv): SkillMarketplaceSource | undefined => {
  const cdnBaseUrl = environment.SOMA_SKILL_MARKETPLACE_BASE_URL?.trim()
  const keyId = environment.SOMA_SKILL_MARKETPLACE_KEY_ID?.trim()
  const publicKey = environment.SOMA_SKILL_MARKETPLACE_PUBLIC_KEY?.trim()
  const configured = [cdnBaseUrl, keyId, publicKey].filter(Boolean)
  if (configured.length === 0) return undefined
  if (configured.length !== 3)
    throw new Error('Soma Marketplace source configuration is incomplete')
  const url = new URL(cdnBaseUrl!)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error('Soma Marketplace source must be a credential-free HTTPS URL')
  return {
    repository:
      environment.SOMA_SKILL_MARKETPLACE_REPOSITORY?.trim() ||
      OFFICIAL_SKILL_MARKETPLACE_SOURCE.repository,
    ref: environment.SOMA_SKILL_MARKETPLACE_REF?.trim() || OFFICIAL_SKILL_MARKETPLACE_SOURCE.ref,
    cdnBaseUrl: url.href.endsWith('/') ? url.href : `${url.href}/`,
    trust: { keyId: keyId!, publicKey: publicKey! },
    githubFallback: environment.SOMA_SKILL_MARKETPLACE_GITHUB_FALLBACK === '1'
  }
}

// A controlled build can point discovery at Soma's signed mirror without changing the protocol.
export const resolveSkillMarketplaceSource = (
  environment: NodeJS.ProcessEnv = process.env
): SkillMarketplaceSource => environmentSource(environment) ?? OFFICIAL_SKILL_MARKETPLACE_SOURCE
