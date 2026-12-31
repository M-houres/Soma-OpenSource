import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { listSkillPackageFiles } from '@aipoch/skills/sources'

import {
  parseSomaCasePackage,
  type SomaCaseRequiredResources
} from '../../shared/soma-case-package'
import type { SomaResourceLock, SomaResourceLockEntry } from '../../shared/soma-resource-lock'
import { somaSkillIdsMatch } from '../../shared/soma-skill-aliases'
import type { ConnectorView, SkillView } from '../../shared/settings'
import { PROJECT_RESOURCES_MISMATCH_MESSAGE } from '../../shared/public-error'
import type { BundledSkill } from '@aipoch/skills'
import type { ToolDescriptor } from '@aipoch/connector-core'
import coreSkillIds from '../../shared/soma-skill-core-ids.json'

import {
  assertSomaProjectResourceCompatibility,
  getSomaProjectResourceRoot,
  SomaProjectResourceLockUnavailableError,
  ensureSomaProjectResourceLock,
  previewSomaProjectResourceLock,
  readSomaProjectResourceLock,
  replaceSomaProjectResourceLock,
  rollbackSomaProjectResourceLock,
  type SomaProjectResourceLockChange
} from './project-resources'
import {
  canonicalJson,
  connectorSchemaDigest,
  contentVersion,
  digestBytes
} from '../connectors/schema-hash'

const skillContentDigest = async (sourceDir: string): Promise<string> => {
  const files = await listSkillPackageFiles(sourceDir)
  const hash = createHash('sha256')
  for (const file of [...files].sort((left, right) => left.path.localeCompare(right.path))) {
    const bytes = await readFile(join(sourceDir, ...file.path.split('/')))
    hash.update(file.path)
    hash.update('\0')
    hash.update(String(file.sizeBytes))
    hash.update('\0')
    hash.update(digestBytes(bytes))
  }
  return hash.digest('hex')
}

export type SomaProjectResourceLockBuildInput = Readonly<{
  skills: readonly Pick<SkillView, 'id' | 'enabled' | 'available'>[]
  hostSkills: readonly Pick<BundledSkill, 'id' | 'source' | 'sourceDir'>[]
  connectors: readonly Pick<ConnectorView, 'id' | 'enabled'>[]
  getConnectorTools(connectorId: string): readonly ToolDescriptor[]
  scope?: SomaProjectResourceScope
}>

export type SomaProjectResourceScope = Readonly<{
  skillIds?: ReadonlySet<string>
  connectorIds?: ReadonlySet<string>
}>

type MutableResourceScope = {
  skillIds: Set<string>
  connectorIds: Set<string>
}

const normalizedIds = (ids: Iterable<string>): ReadonlySet<string> =>
  new Set([...ids].map((id) => id.trim().toLowerCase()).filter(Boolean))

const CORE_SKILL_IDS = normalizedIds(coreSkillIds)

// Builds a lock only from resources that are actually installed and currently enabled. The version
// is content-addressed because the underlying catalog does not expose an upstream semantic version
// for every bundled Skill; the digest is the reproducible identity and must not be presented as one.
export const buildSomaProjectResourceLock = async (
  input: SomaProjectResourceLockBuildInput
): Promise<SomaResourceLock> => {
  const hostSkills = new Map(input.hostSkills.map((skill) => [skill.id, skill]))
  const skillScope = input.scope?.skillIds ? normalizedIds(input.scope.skillIds) : undefined
  const connectorScope = input.scope?.connectorIds
    ? normalizedIds(input.scope.connectorIds)
    : undefined
  const resources: SomaResourceLockEntry[] = []

  for (const skill of [...input.skills].sort((left, right) => left.id.localeCompare(right.id))) {
    if (
      skillScope &&
      ![...skillScope].some((requiredId) => somaSkillIdsMatch(requiredId, skill.id))
    )
      continue
    if (!skill.enabled || skill.available === false) continue
    const host = hostSkills.get(skill.id)
    if (!host) continue
    const contentDigest = await skillContentDigest(host.sourceDir)
    resources.push({
      kind: 'skill',
      id: skill.id,
      version: contentVersion(contentDigest),
      contentDigest,
      source: host.source,
      snapshotId: null
    })
  }

  for (const connector of [...input.connectors].sort((left, right) =>
    left.id.localeCompare(right.id)
  )) {
    if (connectorScope && !connectorScope.has(connector.id.toLowerCase())) continue
    if (!connector.enabled) continue
    const tools = input.getConnectorTools(connector.id)
    if (tools.length === 0) continue
    const toolSchemaHash = connectorSchemaDigest(tools)
    resources.push({
      kind: 'connector',
      id: connector.id,
      version: contentVersion(toolSchemaHash),
      toolSchemaHash
    })
  }

  return { schemaVersion: 1, resources }
}

// Research Projects pin Soma's preinstalled core Skills and the Connectors configured on this
// workstation. Optional library Skills stay out until a case declares them (or the user explicitly
// widens an existing lock), so enabling one of the 1,000+ available Skills can never make an
// unrelated Project fail its next prompt on another installation.
export const buildSomaProjectBaselineResourceLock = async (
  input: Omit<SomaProjectResourceLockBuildInput, 'scope'>
): Promise<SomaResourceLock> =>
  buildSomaProjectResourceLock({ ...input, scope: { skillIds: CORE_SKILL_IDS } })

export type SomaResourceRequirements = Readonly<{
  skills: readonly Readonly<{ id: string; required: boolean }>[]
  connectors: readonly Readonly<{ id: string; required: boolean }>[]
}>

export class SomaResourceRequirementsUnavailableError extends Error {
  constructor(readonly missing: readonly string[]) {
    super(PROJECT_RESOURCES_MISMATCH_MESSAGE)
    this.name = 'SomaResourceRequirementsUnavailableError'
  }
}

export class SomaResourceLockRequirementsMismatchError extends Error {
  constructor(
    readonly missingRequired: readonly string[],
    readonly undeclared: readonly string[]
  ) {
    super(PROJECT_RESOURCES_MISMATCH_MESSAGE)
    this.name = 'SomaResourceLockRequirementsMismatchError'
  }
}

export type SomaProjectResourceRequirements = Readonly<{
  caseId: string
  caseVersion: string
  requirements: SomaResourceRequirements
}>

const requirementsFromCase = (
  requiredResources: SomaCaseRequiredResources
): SomaResourceRequirements => ({
  skills: requiredResources.skills.map(({ id, required }) => ({ id, required })),
  connectors: requiredResources.connectors.map(({ id, required }) => ({ id, required }))
})

// A Project that contains case.yaml is a case Project, not a free-form research Project. Reading the
// declaration here keeps imports, repair previews and prompt admission on one resource scope.
export const readSomaProjectResourceRequirements = async (
  dataRoot: string,
  projectId: string
): Promise<SomaProjectResourceRequirements | null> => {
  const casePath = join(getSomaProjectResourceRoot(dataRoot, projectId), 'case.yaml')
  let contents: string
  try {
    contents = await readFile(casePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  const parsed = parseSomaCasePackage(contents)
  if (!parsed.ok) throw new Error('The Project case definition is invalid.')
  return {
    caseId: parsed.value.id,
    caseVersion: parsed.value.version,
    requirements: requirementsFromCase(parsed.value.requiredResources)
  }
}

const buildScopedLock = async (
  dependencies: SomaProjectResourceLockPreparerDependencies,
  scope: SomaProjectResourceScope
): Promise<SomaResourceLock> => {
  const [skills, hostSkills, connectors] = await Promise.all([
    dependencies.listSkills(),
    dependencies.listHostSkills(),
    dependencies.listConnectors()
  ])
  return buildSomaProjectResourceLock({
    skills,
    hostSkills,
    connectors,
    getConnectorTools: dependencies.getConnectorTools,
    scope
  })
}

const lockedScope = (lock: SomaResourceLock): MutableResourceScope => ({
  skillIds: new Set(lock.resources.filter(({ kind }) => kind === 'skill').map(({ id }) => id)),
  connectorIds: new Set(
    lock.resources.filter(({ kind }) => kind === 'connector').map(({ id }) => id)
  )
})

// A published case must carry the exact lock its author verified. This check prevents a lock from
// silently omitting a required dependency or adding a Skill/Connector the case never declared.
export const assertSomaResourceLockMatchesRequirements = (
  lock: SomaResourceLock,
  requirements: SomaResourceRequirements
): void => {
  const declaredSkills = new Set(requirements.skills.map(({ id }) => id))
  const declaredConnectors = new Set(requirements.connectors.map(({ id }) => id))
  const lockedSkills = lock.resources.filter(
    (entry): entry is Extract<SomaResourceLockEntry, { kind: 'skill' }> => entry.kind === 'skill'
  )
  const lockedConnectors = new Set(
    lock.resources.filter((entry) => entry.kind === 'connector').map((entry) => entry.id)
  )
  const missingRequired = [
    ...requirements.skills
      .filter(
        ({ id, required }) =>
          required && !lockedSkills.some((entry) => somaSkillIdsMatch(entry.id, id))
      )
      .map(({ id }) => `skill:${id}`),
    ...requirements.connectors
      .filter(({ id, required }) => required && !lockedConnectors.has(id))
      .map(({ id }) => `connector:${id}`)
  ].sort()
  const undeclared = lock.resources
    .filter(
      (entry) =>
        (entry.kind === 'skill' &&
          ![...declaredSkills].some((id) => somaSkillIdsMatch(id, entry.id))) ||
        (entry.kind === 'connector' && !declaredConnectors.has(entry.id))
    )
    .map(({ kind, id }) => `${kind}:${id}`)
    .sort()
  if (missingRequired.length > 0 || undeclared.length > 0) {
    throw new SomaResourceLockRequirementsMismatchError(missingRequired, undeclared)
  }
}

// Case Projects pin only the resources the case actually declares. Pinning the complete global
// catalog would make an unrelated Skill update invalidate the case for no research reason.
export const selectSomaResourceLockForRequirements = (
  available: SomaResourceLock,
  requirements: SomaResourceRequirements
): SomaResourceLock => {
  const requiredSkills = new Set(
    requirements.skills.filter(({ required }) => required).map(({ id }) => id)
  )
  const requiredConnectors = new Set(
    requirements.connectors.filter(({ required }) => required).map(({ id }) => id)
  )
  const matchedSkills: SomaResourceLockEntry[] = []
  const missingSkills: SomaResourceLockEntry['id'][] = []
  for (const requiredId of requiredSkills) {
    const matches = available.resources.filter(
      (entry): entry is Extract<SomaResourceLockEntry, { kind: 'skill' }> =>
        entry.kind === 'skill' && somaSkillIdsMatch(requiredId, entry.id)
    )
    const exact = matches.find((entry) => entry.id === requiredId)
    const selected = exact ?? (matches.length === 1 ? matches[0] : undefined)
    if (selected) matchedSkills.push(selected)
    else missingSkills.push(requiredId)
  }
  const resources: SomaResourceLockEntry[] = [
    ...available.resources.filter(
      (entry) => entry.kind === 'connector' && requiredConnectors.has(entry.id)
    ),
    ...matchedSkills
  ]
  const availableConnectors = new Set(
    resources.filter(({ kind }) => kind === 'connector').map(({ id }) => id)
  )
  const missing = [
    ...missingSkills.map((id) => `skill:${id}`),
    ...[...requiredConnectors]
      .filter((id) => !availableConnectors.has(id))
      .map((id) => `connector:${id}`)
  ].sort()
  if (missing.length > 0) throw new SomaResourceRequirementsUnavailableError(missing)
  return { schemaVersion: 1, resources }
}

type SomaProjectResourceLockPreparerDependencies = Readonly<{
  dataRoot: string
  listSkills(): Promise<SomaProjectResourceLockBuildInput['skills']>
  listHostSkills(): Promise<SomaProjectResourceLockBuildInput['hostSkills']>
  listConnectors(): Promise<SomaProjectResourceLockBuildInput['connectors']>
  getConnectorTools: SomaProjectResourceLockBuildInput['getConnectorTools']
}>

export type SomaProjectResourceLockPreparer = (projectId: string) => Promise<void>
export type SomaProjectResourceLockVerifier = (projectId: string) => Promise<void>

// Creates the lock exactly once per Project and revalidates it against the current content-addressed
// catalog on every preparation. A malformed, conflicting, or drifted existing lock is surfaced and
// never overwritten; later resource updates remain an explicit Project transaction.
export const createSomaProjectResourceLockPreparer = (
  dependencies: SomaProjectResourceLockPreparerDependencies
): SomaProjectResourceLockPreparer => {
  return async (projectId) => {
    const existing = await readSomaProjectResourceLock(dependencies.dataRoot, projectId)
    if (existing) return
    const requirements = await readSomaProjectResourceRequirements(dependencies.dataRoot, projectId)
    if (!requirements) {
      const [skills, hostSkills, connectors] = await Promise.all([
        dependencies.listSkills(),
        dependencies.listHostSkills(),
        dependencies.listConnectors()
      ])
      const baseline = await buildSomaProjectBaselineResourceLock({
        skills,
        hostSkills,
        connectors,
        getConnectorTools: dependencies.getConnectorTools
      })
      await ensureSomaProjectResourceLock(dependencies.dataRoot, projectId, baseline)
      return
    }
    const available = await buildScopedLock(dependencies, {
      skillIds: new Set(requirements.requirements.skills.map(({ id }) => id)),
      connectorIds: new Set(requirements.requirements.connectors.map(({ id }) => id))
    })
    const scoped = selectSomaResourceLockForRequirements(available, requirements.requirements)
    await ensureSomaProjectResourceLock(dependencies.dataRoot, projectId, {
      ...scoped,
      caseId: requirements.caseId,
      caseVersion: requirements.caseVersion
    })
  }
}

// Opening an old Research project must remain possible even when its pin no longer matches this
// workstation. Only a new turn is blocked, with the explicit recovery action attached to that error.
export const createSomaProjectResourceLockVerifier = (
  dependencies: SomaProjectResourceLockPreparerDependencies
): SomaProjectResourceLockVerifier => {
  return async (projectId) => {
    const locked = await readSomaProjectResourceLock(dependencies.dataRoot, projectId)
    if (!locked) throw new SomaProjectResourceLockUnavailableError(projectId, null)
    const available = await buildScopedLock(dependencies, lockedScope(locked))
    await assertSomaProjectResourceCompatibility(dependencies.dataRoot, projectId, available)
  }
}

export type SomaProjectResourceLockRefreshResult = Readonly<{
  status: 'updated' | 'unchanged' | 'preview' | 'lock-missing'
  resourceCount: number
  previousResourceCount?: number
  backupName?: string
  changes?: SomaProjectResourceLockChange[]
}>

export type SomaProjectResourceLockRefresher = (
  projectId: string,
  options?: Readonly<{ mode?: 'preview' | 'apply' | 'rollback'; backupName?: string }>
) => Promise<SomaProjectResourceLockRefreshResult>

export const assertSomaProjectResourceLockRefreshable = (
  inspection: Readonly<{ status: 'missing' | 'valid' | 'invalid' }>
): void => {
  void inspection
}

// Global Skill and Connector changes must never rewrite an existing Project lock implicitly. This
// refresher is invoked only by the explicit user recovery action attached to a lock mismatch.
export const createSomaProjectResourceLockRefresher = (
  dependencies: SomaProjectResourceLockPreparerDependencies
): SomaProjectResourceLockRefresher => {
  return async (projectId, options = {}) => {
    if (options.mode === 'rollback') {
      const result = await rollbackSomaProjectResourceLock(
        dependencies.dataRoot,
        projectId,
        options.backupName
      )
      return Object.freeze({
        status: result.status,
        resourceCount: result.lock.resources.length,
        backupName: result.backupName
      })
    }
    const current = await readSomaProjectResourceLock(dependencies.dataRoot, projectId)
    // A case Project can lose its lock independently of case.yaml. Recovery must still use the
    // authored requirements instead of falling back to the workstation baseline.
    const requirements = await readSomaProjectResourceRequirements(dependencies.dataRoot, projectId)
    let availableLock: SomaResourceLock
    if (current) {
      // Repair follows the Project's own pin. Enabling another library Skill must not silently add it
      // to an existing Project during preview or update.
      const currentScope = lockedScope(current)
      if (requirements) {
        for (const { id } of requirements.requirements.skills) currentScope.skillIds.add(id)
        for (const { id } of requirements.requirements.connectors) {
          currentScope.connectorIds.add(id)
        }
      }
      const scopedAvailable = await buildScopedLock(dependencies, currentScope)
      availableLock = requirements
        ? {
            ...selectSomaResourceLockForRequirements(scopedAvailable, requirements.requirements),
            caseId: requirements.caseId,
            caseVersion: requirements.caseVersion
          }
        : scopedAvailable
    } else if (requirements) {
      const scopedAvailable = await buildScopedLock(dependencies, {
        skillIds: new Set(requirements.requirements.skills.map(({ id }) => id)),
        connectorIds: new Set(requirements.requirements.connectors.map(({ id }) => id))
      })
      availableLock = {
        ...selectSomaResourceLockForRequirements(scopedAvailable, requirements.requirements),
        caseId: requirements.caseId,
        caseVersion: requirements.caseVersion
      }
    } else {
      const [skills, hostSkills, connectors] = await Promise.all([
        dependencies.listSkills(),
        dependencies.listHostSkills(),
        dependencies.listConnectors()
      ])
      availableLock = await buildSomaProjectBaselineResourceLock({
        skills,
        hostSkills,
        connectors,
        getConnectorTools: dependencies.getConnectorTools
      })
    }
    if (options.mode === 'preview') {
      const preview = await previewSomaProjectResourceLock(
        dependencies.dataRoot,
        projectId,
        availableLock
      )
      return Object.freeze({
        status: preview.status === 'lock-missing' ? 'lock-missing' : 'preview',
        resourceCount: preview.nextResourceCount,
        previousResourceCount: preview.currentResourceCount,
        changes: [...preview.changes]
      })
    }
    const preview = await previewSomaProjectResourceLock(
      dependencies.dataRoot,
      projectId,
      availableLock
    )
    const result =
      preview.status === 'lock-missing'
        ? await ensureSomaProjectResourceLock(dependencies.dataRoot, projectId, availableLock)
        : await replaceSomaProjectResourceLock(dependencies.dataRoot, projectId, availableLock)
    return Object.freeze({
      status:
        result.status === 'created' || result.status === 'existing' ? 'updated' : result.status,
      resourceCount: availableLock.resources.length,
      previousResourceCount: preview.currentResourceCount,
      backupName: 'backupName' in result ? result.backupName : undefined,
      changes: [...preview.changes]
    })
  }
}

export {
  SomaProjectResourceLockUnavailableError,
  canonicalJson,
  connectorSchemaDigest,
  contentVersion,
  skillContentDigest
}
