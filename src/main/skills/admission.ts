import type { SkillAdmissionErrorCode } from '../../shared/skill-admission'
import { somaSkillIdAliases } from '../../shared/soma-skill-aliases'
import { satisfiesSemverRange } from '@aipoch/skills'

// Skill admission is the single decision point for a turn. It models the four states a Skill can be
// in: installed (catalog), enabled for Main Agent, assigned to the active Specialist, and materialized
// by the runtime (Connector Skill names). The evaluator is pure so the Task API preflight, the ACP
// turn boundary, and tests all make the same decision.
export type SkillAdmissionCatalogEntry = {
  id: string
  frameworkName: string
  available: boolean
  mainEnabled: boolean
  versionRange?: string
}

export type SpecialistRunScope = {
  specialistId: string
  skillIds: readonly string[]
  frameworkNames: readonly string[]
  missingSkillIds: readonly string[]
  missingConnectorIds?: readonly string[]
}

export type SpecialistAdmissionUnavailableReason =
  'disabled' | 'setup-pending' | 'missing-skills' | 'missing-connectors' | 'corrupt'

export type SpecialistAdmission =
  | { kind: 'available'; id: string; scope: SpecialistRunScope }
  | { kind: 'not_found'; message: string }
  | {
      kind: 'unavailable'
      message: string
      reason: SpecialistAdmissionUnavailableReason
      specialistId?: string
      missingSkillIds?: readonly string[]
      unavailableSkillIds?: readonly string[]
      missingConnectorIds?: readonly string[]
      unavailableConnectorIds?: readonly string[]
    }

export type SkillAdmissionIssue = {
  code: SkillAdmissionErrorCode
  message: string
  skillIds?: readonly string[]
  missingSkillIds?: readonly string[]
  specialistId?: string
  reason?: string
}

export type SkillAdmissionOutcome =
  | {
      ok: true
      selectedSkillIds: readonly string[]
      forcedSkillIds: readonly string[]
      specialistId?: string
    }
  | { ok: false; issue: SkillAdmissionIssue }

export class SkillAdmissionError extends Error {
  constructor(
    readonly code: SkillAdmissionErrorCode,
    message: string,
    readonly issue?: SkillAdmissionIssue
  ) {
    super(message)
    this.name = 'SkillAdmissionError'
  }
}

export type RunSkillAdmission = (input: {
  role?: 'primary' | 'secondary'
  selectedSkillIds: readonly string[]
  specialistReference?: string
}) => Promise<SkillAdmissionOutcome>

// Session creation has two admission boundaries: the runtime coordinator, which must decide before
// it connects a Provider just to resolve the default framework, and the Provider session creator,
// which guards direct callers. Keeping the decision here makes both boundaries identical.
export const assertSessionSkillAdmission = async (
  runSkillAdmission: RunSkillAdmission | undefined,
  request: { skillIds?: readonly string[]; specialistId?: string }
): Promise<void> => {
  const selectedSkillIds = Array.isArray(request.skillIds)
    ? request.skillIds.map((id) => id.trim()).filter(Boolean)
    : []
  if (selectedSkillIds.length === 0 && !request.specialistId) return
  const admission = await runSkillAdmission?.({
    role: 'primary',
    selectedSkillIds,
    ...(request.specialistId ? { specialistReference: request.specialistId } : {})
  })
  // Selecting Skills without an admission authority cannot be proven safe, so fail closed.
  if (!admission) {
    if (selectedSkillIds.length > 0) {
      throw new Error('Skill admission is unavailable. Restart Soma and try again.')
    }
    return
  }
  if (!admission.ok) {
    throw new SkillAdmissionError(admission.issue.code, admission.issue.message, admission.issue)
  }
}

const unique = (ids: readonly string[]): string[] => [
  ...new Set(ids.map((id) => id.trim()).filter(Boolean))
]

export const formatSkillIds = (ids: readonly string[]): string =>
  unique(ids)
    .map((id) => `"${id}"`)
    .join(', ')

const failure = (issue: SkillAdmissionIssue): SkillAdmissionOutcome => ({ ok: false, issue })

export type SkillAdmissionInput = {
  role?: 'primary' | 'secondary'
  selectedSkillIds: readonly string[]
  specialist?: SpecialistAdmission
  catalog: readonly SkillAdmissionCatalogEntry[]
  connectorSkillNames?: readonly string[]
  appVersion?: string
}

export const evaluateSkillAdmission = (input: SkillAdmissionInput): SkillAdmissionOutcome => {
  const selected = unique(input.selectedSkillIds)
  const role = input.role ?? 'primary'
  if (role !== 'primary' && selected.length > 0) {
    return failure({
      code: 'skill_not_allowed',
      message: 'Skills are not available to this session.'
    })
  }

  const specialist = input.specialist
  if (specialist?.kind === 'not_found') {
    return failure({
      code: 'specialist_unavailable',
      message: specialist.message
    })
  }
  if (specialist?.kind === 'unavailable') {
    return failure({
      code: 'specialist_unavailable',
      message: specialist.message,
      ...(specialist.missingSkillIds ? { missingSkillIds: specialist.missingSkillIds } : {}),
      ...(specialist.specialistId ? { specialistId: specialist.specialistId } : {}),
      reason: specialist.reason
    })
  }
  const scope = specialist?.kind === 'available' ? specialist.scope : undefined
  const byId = new Map<string, SkillAdmissionCatalogEntry>()
  for (const entry of input.catalog) {
    byId.set(entry.id, entry)
    for (const alias of somaSkillIdAliases(entry.id)) {
      byId.set(alias, entry)
      byId.set(alias.startsWith('imported-') ? alias : `imported-${alias}`, entry)
    }
  }
  const lookup = (id: string): SkillAdmissionCatalogEntry | undefined =>
    byId.get(id) ?? byId.get(id.toLocaleLowerCase('en-US'))
  const connectorNames = new Set(input.connectorSkillNames ?? [])
  const accepted: string[] = []
  const forced = new Set<string>()
  const missing: string[] = []
  const outOfScope: string[] = []
  const unavailable: Array<{ id: string; reason: string }> = []

  for (const id of selected) {
    if (id.startsWith('mcp-')) {
      if (scope) {
        if (!scope.frameworkNames.includes(id)) outOfScope.push(id)
        else accepted.push(id)
      } else if (!connectorNames.has(id)) {
        unavailable.push({ id, reason: 'Connector is not provisioned' })
      } else {
        accepted.push(id)
      }
      continue
    }
    const entry = lookup(id)
    if (!entry) {
      missing.push(id)
      continue
    }
    if (!entry.available) {
      unavailable.push({ id: entry.id, reason: 'installed but unavailable' })
      continue
    }
    if (entry.versionRange) {
      if (!input.appVersion) {
        unavailable.push({ id: entry.id, reason: 'requires a verified Soma version' })
        continue
      }
      if (!satisfiesSemverRange(input.appVersion, entry.versionRange)) {
        unavailable.push({ id: entry.id, reason: `requires Soma ${entry.versionRange}` })
        continue
      }
    }
    const canonicalId = entry.id
    if (scope) {
      if (!scope.skillIds.includes(canonicalId)) {
        outOfScope.push(id)
        continue
      }
      if (!entry.mainEnabled) forced.add(canonicalId)
    } else if (!entry.mainEnabled) {
      unavailable.push({ id: canonicalId, reason: 'disabled for the Main Agent' })
      continue
    }
    accepted.push(canonicalId)
  }

  if (missing.length > 0) {
    const assignedMissing = new Set(scope?.missingSkillIds ?? [])
    const allAssignedMissing = missing.every((id) =>
      somaSkillIdAliases(id).some((alias) => assignedMissing.has(alias))
    )
    return failure({
      code: 'skill_not_found',
      message: allAssignedMissing
        ? `This Expert's selected Skills are not installed: ${formatSkillIds(missing)}. Open the Expert's settings to install or replace them, or remove them from this message.`
        : `Unknown Skill IDs: ${formatSkillIds(missing)}. Remove them from this message, or install those Skills in Skills settings and try again.`,
      skillIds: missing,
      ...(scope ? { specialistId: scope.specialistId } : {})
    })
  }
  if (outOfScope.length > 0) {
    return failure({
      code: 'skill_not_allowed',
      message: `Skill IDs not assigned to this Expert: ${formatSkillIds(outOfScope)}. Add them in the Expert's Skills settings, or remove them from this message.`,
      skillIds: outOfScope,
      ...(scope ? { specialistId: scope.specialistId } : {})
    })
  }
  if (unavailable.length > 0) {
    return failure({
      code: 'skill_not_available',
      message: `Unavailable Skill IDs: ${unavailable
        .map(({ id, reason }) => `"${id}" (${reason})`)
        .join(', ')}. Enable or repair them in Skills settings, or remove them from this message.`,
      skillIds: unavailable.map(({ id }) => id),
      ...(scope ? { specialistId: scope.specialistId } : {})
    })
  }

  if (scope) {
    for (const id of scope.skillIds) {
      const entry = lookup(id)
      const compatible =
        !entry?.versionRange ||
        (Boolean(input.appVersion) && satisfiesSemverRange(input.appVersion!, entry.versionRange))
      if (entry?.available && compatible && !entry.mainEnabled) forced.add(id)
    }
    if (scope.skillIds.length === 0 && scope.missingSkillIds.length > 0) {
      return failure({
        code: 'specialist_unavailable',
        message: `This Expert cannot run because none of its selected Skills are installed: ${formatSkillIds(scope.missingSkillIds)}. Open the Expert's settings to install or replace them, or switch this Session to the Main Agent.`,
        missingSkillIds: scope.missingSkillIds,
        specialistId: scope.specialistId,
        reason: 'missing-skills'
      })
    }
  }

  return {
    ok: true,
    selectedSkillIds: accepted,
    forcedSkillIds: [...forced].sort(),
    ...(scope ? { specialistId: scope.specialistId } : {})
  }
}
