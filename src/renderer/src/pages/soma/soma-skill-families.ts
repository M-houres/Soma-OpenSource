import type { SomaResourceSection, SomaSkillCatalogItem } from './resource-catalog'

// The taxonomy now ships 36 balanced groups, so the page renders the published
// structure directly instead of re-splitting groups with a second heuristic layer.
export const subdivideOversizedSkillGroups = (
  sections: readonly SomaResourceSection<SomaSkillCatalogItem>[],
  _language: string
): SomaResourceSection<SomaSkillCatalogItem>[] => [...sections]
