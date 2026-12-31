export type SomaMarketplaceSkillDomainId =
  'clinical' | 'life-sciences' | 'drug-structure' | 'methods' | 'academic' | 'data-tools'

export type SomaMarketplaceSkill = {
  id: string
  // A signed catalog can still publish a Skill under its retired ID after this desktop release
  // renamed it. Install and lookup must use the live ID, while the library keeps the canonical one.
  legacyId?: string
  // The ID the signed catalog currently publishes for this Skill. Defaults to `id`.
  marketplaceId?: string
  // False when a complete signed catalog is loaded but no longer lists this Skill. The card stays
  // browsable with its generated presentation, but it must not offer an install that cannot resolve.
  available?: boolean
  name: string
  description: string
  domainId: SomaMarketplaceSkillDomainId
  subjectId: string
  subjectLabel: string
  directionId: string
  directionLabel: string
  englishName: string
  tags: readonly string[]
  requirements: readonly string[]
  output: string
  version: string
  license: string
  evaluationScore?: number
  snapshotId: string
  overview?: string
  scope?: string
  groupId?: string
  groupName?: string
  catalogNumber?: string
}

export type SomaMarketplaceTaxonomyDirection = {
  id: string
  label: string
}

export type SomaMarketplaceTaxonomySubject = {
  id: string
  label: string
  directions: readonly SomaMarketplaceTaxonomyDirection[]
}

export type SomaMarketplaceTaxonomyDomain = {
  id: SomaMarketplaceSkillDomainId
  subjects: readonly SomaMarketplaceTaxonomySubject[]
}

export type SomaMarketplaceSkillCatalog = {
  schemaVersion: number
  generatedAt: string
  sourceSnapshotId: string
  selection: {
    targetMarketplaceSkills: number
    compatibleLicenses: readonly string[]
    source: string
  }
  taxonomy: readonly SomaMarketplaceTaxonomyDomain[]
  skills: readonly SomaMarketplaceSkill[]
}
