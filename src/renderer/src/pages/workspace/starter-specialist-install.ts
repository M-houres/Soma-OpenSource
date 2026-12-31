import { specialistSkillConflicts } from '@/pages/settings/specialist-skill-conflicts'
import { useSpecialistStore } from '@/stores/specialist-store'
import type { MarketplaceSpecialistListing } from '../../../../shared/specialist-marketplace'

export type StarterSpecialistInstallResult = 'installed' | 'review-required'

// The new-conversation cards are an install entry point for an Expert, not for an arbitrary
// package. Keep the same review rules as the Marketplace: never overwrite a locally modified
// Specialist and never resolve Skill conflicts implicitly. Anything that needs a decision returns
// to the signed release page instead of pretending the click succeeded.
export const installStarterSpecialist = async (
  listing: MarketplaceSpecialistListing
): Promise<StarterSpecialistInstallResult> => {
  const specialistApi = window.api?.specialist
  if (
    typeof specialistApi?.getMarketplaceRelease !== 'function' ||
    typeof specialistApi.prepareMarketplaceInstall !== 'function' ||
    typeof specialistApi.installMarketplace !== 'function'
  ) {
    return 'review-required'
  }

  let candidateToken: string | undefined
  try {
    const release = await specialistApi.getMarketplaceRelease({
      sourceId: listing.sourceId,
      specialistId: listing.id,
      version: listing.version
    })
    const preview = await specialistApi.prepareMarketplaceInstall({
      sourceId: listing.sourceId,
      specialistId: listing.id,
      version: listing.version,
      selectedSkillIds: release.defaultSkillIds,
      selectedConnectorIds: [
        ...release.defaultConnectorIds,
        ...release.connectors
          .filter((connector) => connector.required)
          .map((connector) => connector.id)
      ]
    })
    candidateToken = preview.package.candidateToken
    const conflicts = specialistSkillConflicts(preview.package.summary?.skills)
    if (
      !preview.package.installable ||
      conflicts.length > 0 ||
      preview.package.overwrite?.modifiedSinceImport === true
    ) {
      await specialistApi.cancelMarketplaceCandidate({ candidateToken })
      candidateToken = undefined
      return 'review-required'
    }

    const result = await specialistApi.installMarketplace({
      candidateToken,
      skillConflictResolutions: []
    })
    candidateToken = undefined
    if (result.status !== 'installed') return 'review-required'

    await useSpecialistStore.getState().load({ force: true })
    return 'installed'
  } finally {
    if (candidateToken) {
      await specialistApi.cancelMarketplaceCandidate({ candidateToken }).catch(() => undefined)
    }
  }
}
