import { SpecialistReferenceError, type SpecialistView } from '@aipoch/specialists'
import type { SpecialistService } from './service'
import {
  resolveSpecialistRuntimeCapabilities,
  type SpecialistResourceSettings
} from '../resource-catalog/capabilities'
import {
  evaluateSkillAdmission,
  formatSkillIds,
  type SkillAdmissionCatalogEntry,
  type SkillAdmissionOutcome,
  type SpecialistAdmission,
  type SpecialistRunScope
} from '../skills/admission'
import { runtimeMetadataIfConfigured } from '../runtime-metadata'

type RunAdmissionSettings = Pick<
  SpecialistResourceSettings,
  'listSpecialistSkillCatalog' | 'getConnectors' | 'provisionedConnectorSkillNames'
>

const findProfile = async (
  specialistService: SpecialistService,
  reference: string
): Promise<SpecialistView | undefined> => {
  const items = await specialistService.listCatalog()
  const byId = items.find((item) => item.id === reference)
  if (byId) return byId
  const byName = items.filter((item) => item.name === reference)
  return byName.length === 1 ? byName[0] : undefined
}

// Resolves one Specialist reference into the exact run scope used by the Task API preflight and the
// ACP turn boundary. Disabled, setup-pending, corrupt, all-Skills-missing, and
// all-Connectors-unavailable Specialists become structured admission failures instead of surfacing
// later as provider-session errors.
export const resolveSpecialistAdmission = async (
  specialistService: SpecialistService,
  settings: RunAdmissionSettings,
  reference: string
): Promise<SpecialistAdmission> => {
  let profile: SpecialistView
  try {
    profile = await specialistService.resolveRunnableByReference(reference)
  } catch (error) {
    if (!(error instanceof SpecialistReferenceError)) throw error
    const existing = await findProfile(specialistService, reference)
    if (!existing) return { kind: 'not_found', message: error.message }
    if (error.reason === 'ambiguous') return { kind: 'not_found', message: error.message }
    if (!existing.enabled) {
      return {
        kind: 'unavailable',
        reason: 'disabled',
        specialistId: existing.id,
        message: `${error.message} Enable it in Expert settings, or switch this Session to the Main Agent.`
      }
    }
    if (existing.setupPending === true) {
      return {
        kind: 'unavailable',
        reason: 'setup-pending',
        specialistId: existing.id,
        message: `${error.message} Finish its setup in Expert settings, or switch this Session to the Main Agent.`
      }
    }
    return {
      kind: 'unavailable',
      reason: 'corrupt',
      specialistId: existing.id,
      message: `${error.message} Repair it in Expert settings, or switch this Session to the Main Agent.`
    }
  }

  const { resolution, connectorSkillNames } = await resolveSpecialistRuntimeCapabilities(
    settings,
    profile
  )
  const unavailableSkillIds = resolution.issues
    .filter((issue) => issue.code === 'skill-unavailable')
    .map((issue) => issue.id)
  const missingConnectorIds = [...new Set(resolution.missingConnectorIds)]
  const unavailableConnectorIds = [
    ...new Set(
      resolution.issues
        .filter(
          (issue) =>
            issue.code === 'connector-unavailable' || issue.code === 'database-connector-missing'
        )
        .map((issue) => issue.id)
    )
  ]
  const missingSkillIds = [...new Set([...resolution.missingSkillIds, ...unavailableSkillIds])]
  const selectedSkillCount =
    profile.capabilityMode === 'selected' ? profile.selectedCapabilities.skillIds.length : 0
  if (selectedSkillCount > 0 && resolution.skillIds.length === 0) {
    return {
      kind: 'unavailable',
      reason: 'missing-skills',
      specialistId: profile.id,
      missingSkillIds,
      unavailableSkillIds,
      message: `This Expert cannot run because none of its selected Skills are installed or available: ${formatSkillIds(
        missingSkillIds
      )}. Open the Expert's settings to install or replace them, or switch this Session to the Main Agent.`
    }
  }
  const selectedConnectorCount =
    profile.capabilityMode === 'selected' ? profile.selectedCapabilities.connectorIds.length : 0
  if (selectedConnectorCount > 0 && resolution.connectorIds.length === 0) {
    const missingOrUnavailable = [...new Set([...missingConnectorIds, ...unavailableConnectorIds])]
    return {
      kind: 'unavailable',
      reason: 'missing-connectors',
      specialistId: profile.id,
      missingConnectorIds,
      unavailableConnectorIds,
      message: `This Expert cannot run because none of its selected Connectors are enabled and ready: ${formatSkillIds(
        missingOrUnavailable
      )}. Enable or configure them in Research data, or switch this Session to the Main Agent.`
    }
  }
  const scope: SpecialistRunScope = {
    specialistId: profile.id,
    skillIds: resolution.skillIds,
    frameworkNames: [...new Set([...resolution.frameworkNames, ...connectorSkillNames])],
    missingSkillIds,
    missingConnectorIds: [...new Set([...missingConnectorIds, ...unavailableConnectorIds])]
  }
  return { kind: 'available', id: profile.id, scope }
}

export type RunAdmissionInput = {
  role?: 'primary' | 'secondary'
  selectedSkillIds: readonly string[]
  specialistReference?: string
  specialist?: SpecialistAdmission
}

export const evaluateRunSkillAdmission = async (
  specialistService: SpecialistService,
  settings: RunAdmissionSettings,
  input: RunAdmissionInput
): Promise<SkillAdmissionOutcome> => {
  const specialist =
    input.specialist ??
    (input.specialistReference
      ? await resolveSpecialistAdmission(specialistService, settings, input.specialistReference)
      : undefined)
  const [catalog, connectorSkillNames] = await Promise.all([
    settings.listSpecialistSkillCatalog(),
    settings.provisionedConnectorSkillNames()
  ])
  const appVersion =
    runtimeMetadataIfConfigured()?.version ?? process.env.OPEN_SCIENCE_APPLICATION_VERSION
  return evaluateSkillAdmission({
    role: input.role ?? 'primary',
    selectedSkillIds: input.selectedSkillIds,
    ...(specialist ? { specialist } : {}),
    catalog: catalog satisfies readonly SkillAdmissionCatalogEntry[],
    connectorSkillNames,
    ...(appVersion ? { appVersion } : {})
  })
}
