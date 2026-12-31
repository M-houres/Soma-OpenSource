import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

export type SkillProvenanceStatus = 'recorded' | 'missing'

export type SkillVerificationLevel =
  | 'workflow-verified'
  | 'syntax-ok'
  | 'reference-only'
  | 'dependency-blocked'
  | 'r-runtime-unavailable'
  | 'unverified'

export type SkillProvenanceEvidence = {
  provenanceStatus: SkillProvenanceStatus
  verificationLevel: SkillVerificationLevel
  workflowPassed: boolean
  runtimeClass?: string
  provenanceLicense?: string
  upstreamRepoUrl?: string
}

const MAX_PROVENANCE_BYTES = 256 * 1024
const VERIFICATION_LEVELS = new Set<SkillVerificationLevel>([
  'workflow-verified',
  'syntax-ok',
  'reference-only',
  'dependency-blocked',
  'r-runtime-unavailable',
  'unverified'
])

export const isSkillVerificationLevel = (value: unknown): value is SkillVerificationLevel =>
  typeof value === 'string' && VERIFICATION_LEVELS.has(value as SkillVerificationLevel)

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

export const isSkillRepositoryUrl = (value: unknown): value is string => {
  const candidate = nonEmptyString(value)
  if (!candidate) return false
  try {
    const parsed = new URL(candidate)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const safeRepositoryUrl = (value: unknown): string | undefined =>
  isSkillRepositoryUrl(value) ? new URL(value).href : undefined

// The projection intentionally reads only user-visible provenance fields. It never infers a
// verification level from package availability, and malformed or oversized evidence fails closed.
export const readSkillProvenance = async (sourceDir: string): Promise<SkillProvenanceEvidence> => {
  try {
    const path = join(sourceDir, 'PROVENANCE.json')
    const info = await stat(path)
    if (!info.isFile() || info.size > MAX_PROVENANCE_BYTES) throw new Error('Invalid provenance.')
    const parsed = JSON.parse(await readFile(path, 'utf8')) as {
      license?: unknown
      sourceLicenseDeclared?: unknown
      rootRepositoryLicense?: unknown
      upstreamRepoUrl?: unknown
      runtimeClass?: unknown
      verification?: {
        level?: unknown
        executionStatus?: unknown
        workflowPassed?: unknown
      }
    }
    // Imports made before the projection was standardized recorded the same evidence under
    // executionStatus. Accept that field as an alias, but never infer a level from availability.
    const declaredLevel = parsed.verification?.level ?? parsed.verification?.executionStatus
    const verificationLevel = isSkillVerificationLevel(declaredLevel) ? declaredLevel : 'unverified'
    const runtimeClass = nonEmptyString(parsed.runtimeClass)
    const provenanceLicense =
      nonEmptyString(parsed.license) ??
      nonEmptyString(parsed.sourceLicenseDeclared) ??
      nonEmptyString(parsed.rootRepositoryLicense)
    const upstreamRepoUrl = safeRepositoryUrl(parsed.upstreamRepoUrl)
    return {
      provenanceStatus: 'recorded',
      verificationLevel,
      workflowPassed: parsed.verification?.workflowPassed === true,
      ...(runtimeClass ? { runtimeClass } : {}),
      ...(provenanceLicense ? { provenanceLicense } : {}),
      ...(upstreamRepoUrl ? { upstreamRepoUrl } : {})
    }
  } catch {
    return {
      provenanceStatus: 'missing',
      verificationLevel: 'unverified',
      workflowPassed: false
    }
  }
}
