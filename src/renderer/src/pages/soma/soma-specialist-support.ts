import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { SOMA_OFFICIAL_SKILL_METADATA } from './soma-official-skills.generated'
import {
  findSomaSpecialistDependency,
  SOMA_SPECIALIST_DEPENDENCIES
} from './SomaSpecialistDependencyPanel'

export type SomaSpecialistSupportProfile = {
  total: number
  executed: number
  staticChecked: number
  referenceOnly: number
  dependencyBlocked: number
  unverified: number
}

const cloudEvidenceById = new Map<string, string>(
  SOMA_CLOUD_SKILLS.map((skill) => [skill.id, skill.evidenceLevel] as const)
)

const canonical = (id: string): string => id.replace(/^personal-/u, '')

export const somaSpecialistSupportProfile = (
  specialistId: string
): SomaSpecialistSupportProfile | undefined => {
  const dependency = findSomaSpecialistDependency(SOMA_SPECIALIST_DEPENDENCIES, specialistId)
  if (!dependency) return undefined
  const skillIds = [...(dependency.skillIds ?? []), ...(dependency.localSkillIds ?? [])].map(
    canonical
  )
  if (skillIds.length === 0) return undefined
  const profile: SomaSpecialistSupportProfile = {
    total: skillIds.length,
    executed: 0,
    staticChecked: 0,
    referenceOnly: 0,
    dependencyBlocked: 0,
    unverified: 0
  }
  for (const id of skillIds) {
    const evidenceLevel =
      SOMA_OFFICIAL_SKILL_METADATA[id]?.evidenceLevel ??
      cloudEvidenceById.get(id) ??
      'E0-unverified'
    if (evidenceLevel === 'E4-executed') profile.executed += 1
    else if (evidenceLevel === 'E2-static-checked') profile.staticChecked += 1
    else if (evidenceLevel === 'E1-reference') profile.referenceOnly += 1
    else if (evidenceLevel === 'E1-dependency-blocked') profile.dependencyBlocked += 1
    else profile.unverified += 1
  }
  return profile
}

export const somaSpecialistSupportLabel = (
  profile: SomaSpecialistSupportProfile
): 'executed' | 'static' | 'reference-led' | 'unverified' => {
  if (profile.executed > 0) return 'executed'
  if (profile.staticChecked > 0) return 'static'
  if (profile.referenceOnly > 0) return 'reference-led'
  return 'unverified'
}
