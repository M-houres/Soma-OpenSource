import { constants as fsConstants } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { copyFile, lstat, mkdir, open, readFile, readdir, rename, unlink } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import {
  compareSomaResourceLock,
  parseSomaResourceLockYaml,
  SOMA_RESOURCE_LOCK_FILE_NAME,
  SOMA_RESOURCE_LOCK_MAX_YAML_BYTES,
  serializeSomaResourceLock,
  type SomaResourceLock,
  type SomaResourceLockCompatibility,
  type SomaResourceLockEntry
} from '../../shared/soma-resource-lock'
import type { SomaCaseResourceCheck, SomaCaseResourceIssue } from '../../shared/soma-case-inspection'
import {
  PROJECT_RESOURCES_MISSING_MESSAGE,
  PROJECT_RESOURCES_MISMATCH_MESSAGE
} from '../../shared/public-error'

export const SOMA_PROJECTS_DIR = 'projects'

const SAFE_PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u

const assertSafeProjectId = (projectId: string): string => {
  if (!SAFE_PROJECT_ID.test(projectId) || projectId === '.' || projectId === '..') {
    throw new Error('Project id is not a safe storage path segment.')
  }
  return projectId
}

const isAlreadyExists = (error: unknown): boolean =>
  Boolean(
    error &&
    typeof error === 'object' &&
    'code' in error &&
    (error as { code?: unknown }).code === 'EEXIST'
  )

export type SomaProjectResourceLockDifference =
  | Readonly<{ code: 'lock-missing' }>
  | Readonly<{
      code: 'missing'
      resource: Pick<SomaResourceLockEntry, 'kind' | 'id'>
      locked: SomaResourceLockEntry
    }>
  | Readonly<{
      code: 'version-mismatch' | 'schema-mismatch'
      resource: Pick<SomaResourceLockEntry, 'kind' | 'id'>
      locked: SomaResourceLockEntry
      available: SomaResourceLockEntry
    }>

export type SomaProjectResourceLockChange = Readonly<{
  kind: SomaResourceLockEntry['kind']
  id: string
  change: 'added' | 'removed' | 'version' | 'content'
  lockedVersion?: string
  availableVersion?: string
}>

export type SomaProjectResourceLockPreview = Readonly<{
  status: 'lock-missing' | 'preview'
  currentResourceCount: number
  nextResourceCount: number
  changes: readonly SomaProjectResourceLockChange[]
}>

const resourceIdentity = (
  entry: SomaResourceLockEntry
): Pick<SomaResourceLockEntry, 'kind' | 'id'> => ({ kind: entry.kind, id: entry.id })

const resourceFingerprint = (entry: SomaResourceLockEntry): string => {
  switch (entry.kind) {
    case 'skill':
    case 'specialist':
      return entry.contentDigest
    case 'connector':
      return entry.toolSchemaHash
    case 'native':
    case 'notebook':
      return `${entry.contentDigest}:${entry.target}`
  }
}

const diffResourceLocks = (
  locked: SomaResourceLock,
  available: SomaResourceLock
): readonly SomaProjectResourceLockChange[] => {
  const lockedByKey = new Map(locked.resources.map((entry) => [`${entry.kind}:${entry.id}`, entry]))
  const availableByKey = new Map(
    available.resources.map((entry) => [`${entry.kind}:${entry.id}`, entry])
  )
  const changes: SomaProjectResourceLockChange[] = []
  for (const [key, entry] of lockedByKey) {
    const next = availableByKey.get(key)
    if (!next) {
      changes.push({
        kind: entry.kind,
        id: entry.id,
        change: 'removed',
        lockedVersion: entry.version
      })
      continue
    }
    if (entry.version !== next.version) {
      changes.push({
        kind: entry.kind,
        id: entry.id,
        change: 'version',
        lockedVersion: entry.version,
        availableVersion: next.version
      })
      continue
    }
    if (resourceFingerprint(entry) !== resourceFingerprint(next)) {
      changes.push({
        kind: entry.kind,
        id: entry.id,
        change: 'content',
        lockedVersion: entry.version,
        availableVersion: next.version
      })
    }
  }
  for (const [key, entry] of availableByKey) {
    if (lockedByKey.has(key)) continue
    changes.push({
      kind: entry.kind,
      id: entry.id,
      change: 'added',
      availableVersion: entry.version
    })
  }
  return changes.sort(
    (left, right) =>
      left.kind.localeCompare(right.kind) ||
      left.id.localeCompare(right.id) ||
      left.change.localeCompare(right.change)
  )
}

export class SomaProjectResourceLockUnavailableError extends Error {
  readonly projectId: string
  readonly compatibility: SomaResourceLockCompatibility | null
  readonly differences: readonly SomaProjectResourceLockDifference[]
  readonly resources: readonly Pick<SomaResourceLockEntry, 'kind' | 'id'>[]

  constructor(projectId: string, compatibility: SomaResourceLockCompatibility | null) {
    const differences: SomaProjectResourceLockDifference[] = compatibility
      ? [
          ...compatibility.missing.map((locked) => ({
            code: 'missing' as const,
            resource: resourceIdentity(locked),
            locked
          })),
          ...compatibility.versionMismatch.map(({ locked, available }) => ({
            code: 'version-mismatch' as const,
            resource: resourceIdentity(locked),
            locked,
            available
          })),
          ...compatibility.schemaMismatch.map(({ locked, available }) => ({
            code: 'schema-mismatch' as const,
            resource: resourceIdentity(locked),
            locked,
            available
          }))
        ]
      : [{ code: 'lock-missing' }]
    const resources: Pick<SomaResourceLockEntry, 'kind' | 'id'>[] = []
    const seen = new Set<string>()
    for (const difference of differences) {
      if (difference.code === 'lock-missing') continue
      const key = `${difference.resource.kind}:${difference.resource.id}`
      if (seen.has(key)) continue
      seen.add(key)
      resources.push(difference.resource)
    }
    super(
      differences[0]?.code === 'lock-missing'
        ? PROJECT_RESOURCES_MISSING_MESSAGE
        : PROJECT_RESOURCES_MISMATCH_MESSAGE
    )
    this.name = 'SomaProjectResourceLockUnavailableError'
    this.projectId = projectId
    this.compatibility = compatibility
    this.differences = differences
    this.resources = resources
  }
}

export const getSomaProjectResourceRoot = (dataRoot: string, projectId: string): string =>
  join(resolve(dataRoot), SOMA_PROJECTS_DIR, assertSafeProjectId(projectId))

export const getSomaProjectResourceLockPath = (dataRoot: string, projectId: string): string =>
  join(getSomaProjectResourceRoot(dataRoot, projectId), SOMA_RESOURCE_LOCK_FILE_NAME)

const assertOwnedResourceRoot = async (root: string): Promise<void> => {
  try {
    const metadata = await lstat(root)
    if (!metadata.isDirectory() || metadata.isSymbolicLink()) {
      throw new Error('Project resource root is not a plain directory.')
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return
    throw error
  }
}

export const readSomaProjectResourceLock = async (
  dataRoot: string,
  projectId: string
): Promise<SomaResourceLock | null> => {
  const path = getSomaProjectResourceLockPath(dataRoot, projectId)
  try {
    const metadata = await lstat(path)
    if (!metadata.isFile() || metadata.isSymbolicLink()) {
      throw new Error('Project resource lock is not a regular file.')
    }
    if (metadata.size > SOMA_RESOURCE_LOCK_MAX_YAML_BYTES) {
      throw new Error('Project resource lock exceeds the supported size limit.')
    }
    return parseSomaResourceLockYaml(await readFile(path, 'utf8'))
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
      return null
    throw error
  }
}

export type EnsureSomaProjectResourceLockResult = Readonly<{
  status: 'created' | 'existing'
  lock: SomaResourceLock
}>

export const ensureSomaProjectResourceLock = async (
  dataRoot: string,
  projectId: string,
  lock: SomaResourceLock
): Promise<EnsureSomaProjectResourceLockResult> => {
  const root = getSomaProjectResourceRoot(dataRoot, projectId)
  const path = join(root, SOMA_RESOURCE_LOCK_FILE_NAME)
  const serialized = serializeSomaResourceLock(lock)
  await mkdir(resolve(dataRoot), { recursive: true })
  await mkdir(root, { recursive: true })
  await assertOwnedResourceRoot(root)

  let handle
  try {
    handle = await open(
      path,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL,
      0o600
    )
  } catch (error) {
    if (!isAlreadyExists(error)) throw error
    const existing = await readSomaProjectResourceLock(dataRoot, projectId)
    if (!existing) throw new Error('Project resource lock disappeared while it was being read.')
    if (serializeSomaResourceLock(existing) !== serialized) {
      throw new Error('Project resource lock already exists with different resources.')
    }
    return Object.freeze({ status: 'existing', lock: existing })
  }

  try {
    await handle.writeFile(serialized, 'utf8')
    await handle.sync()
  } catch (error) {
    await handle.close().catch(() => undefined)
    await unlink(path).catch(() => undefined)
    throw error
  }
  await handle.close()
  return Object.freeze({ status: 'created', lock: parseSomaResourceLockYaml(serialized) })
}

export type ReplaceSomaProjectResourceLockResult = Readonly<{
  status: 'updated' | 'unchanged'
  lock: SomaResourceLock
  backupName?: string
}>

// Replacing a Project lock is deliberately separate from its create-once admission path. The
// caller must obtain explicit user confirmation first; this function only guarantees a durable,
// atomic file replacement after that decision has been made.
export const replaceSomaProjectResourceLock = async (
  dataRoot: string,
  projectId: string,
  lock: SomaResourceLock
): Promise<ReplaceSomaProjectResourceLockResult> => {
  const root = getSomaProjectResourceRoot(dataRoot, projectId)
  const path = join(root, SOMA_RESOURCE_LOCK_FILE_NAME)
  const serialized = serializeSomaResourceLock(lock)
  await assertOwnedResourceRoot(root)
  const existing = await readSomaProjectResourceLock(dataRoot, projectId)
  if (!existing) {
    throw new Error('Project resource lock does not exist. Create the Project Session first.')
  }
  if (serializeSomaResourceLock(existing) === serialized) {
    return Object.freeze({ status: 'unchanged', lock: existing })
  }

  const temporaryPath = join(
    root,
    `.${SOMA_RESOURCE_LOCK_FILE_NAME}.${process.pid}.${randomUUID()}.tmp`
  )
  // A lock refresh is a destructive decision for an existing research record. Keep the previous
  // author-visible lock next to the new one so the user can roll back without an external backup.
  const backupPath = join(
    root,
    `${SOMA_RESOURCE_LOCK_FILE_NAME}.bak-${new Date()
      .toISOString()
      .replace(/[:.]/gu, '-')}-${randomUUID().slice(0, 8)}`
  )
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    await copyFile(path, backupPath, fsConstants.COPYFILE_EXCL).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return
      throw error
    })
    handle = await open(
      temporaryPath,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL,
      0o600
    )
    await handle.writeFile(serialized, 'utf8')
    await handle.sync()
    await handle.close()
    handle = undefined
    await rename(temporaryPath, path)
  } catch (error) {
    await handle?.close().catch(() => undefined)
    await unlink(temporaryPath).catch(() => undefined)
    throw error
  }
  return Object.freeze({
    status: 'updated',
    lock: parseSomaResourceLockYaml(serialized),
    backupName: backupPath.slice(root.length + 1)
  })
}

export const previewSomaProjectResourceLock = async (
  dataRoot: string,
  projectId: string,
  available: SomaResourceLock
): Promise<SomaProjectResourceLockPreview> => {
  const locked = await readSomaProjectResourceLock(dataRoot, projectId)
  if (!locked) {
    return Object.freeze({
      status: 'lock-missing',
      currentResourceCount: 0,
      nextResourceCount: available.resources.length,
      changes: available.resources.map((entry) => ({
        kind: entry.kind,
        id: entry.id,
        change: 'added' as const,
        availableVersion: entry.version
      }))
    })
  }
  return Object.freeze({
    status: 'preview',
    currentResourceCount: locked.resources.length,
    nextResourceCount: available.resources.length,
    changes: diffResourceLocks(locked, available)
  })
}

const RESOURCE_LOCK_BACKUP_PATTERN = /^resources\.lock\.yaml\.bak-[A-Za-z0-9._-]+$/u

export const listSomaProjectResourceLockBackups = async (
  dataRoot: string,
  projectId: string
): Promise<readonly string[]> => {
  const root = getSomaProjectResourceRoot(dataRoot, projectId)
  const entries = await readdir(root, { withFileTypes: true }).catch((error: unknown) => {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return []
    throw error
  })
  return entries
    .filter(
      (entry) =>
        entry.isFile() &&
        !entry.isSymbolicLink() &&
        RESOURCE_LOCK_BACKUP_PATTERN.test(entry.name)
    )
    .map((entry) => entry.name)
    .sort((left, right) => right.localeCompare(left))
}

export const rollbackSomaProjectResourceLock = async (
  dataRoot: string,
  projectId: string,
  backupName?: string
): Promise<ReplaceSomaProjectResourceLockResult> => {
  const root = getSomaProjectResourceRoot(dataRoot, projectId)
  const backups = await listSomaProjectResourceLockBackups(dataRoot, projectId)
  const selected = backupName ?? backups[0]
  if (!selected || !RESOURCE_LOCK_BACKUP_PATTERN.test(selected)) {
    throw new Error('No previous project resource lock snapshot is available.')
  }
  if (backupName && !backups.includes(backupName)) {
    throw new Error('The selected project resource lock snapshot is not available.')
  }
  const backupPath = join(root, selected)
  const metadata = await lstat(backupPath)
  if (!metadata.isFile() || metadata.isSymbolicLink()) {
    throw new Error('Project resource lock snapshot is not a regular file.')
  }
  if (metadata.size > SOMA_RESOURCE_LOCK_MAX_YAML_BYTES) {
    throw new Error('Project resource lock snapshot exceeds the supported size limit.')
  }
  return replaceSomaProjectResourceLock(
    dataRoot,
    projectId,
    parseSomaResourceLockYaml(await readFile(backupPath, 'utf8'))
  )
}

export const compareSomaProjectResourceLock = async (
  dataRoot: string,
  projectId: string,
  available: SomaResourceLock
): Promise<SomaResourceLockCompatibility | null> => {
  const locked = await readSomaProjectResourceLock(dataRoot, projectId)
  return locked ? compareSomaResourceLock(locked, available) : null
}

export const assertSomaProjectResourceCompatibility = async (
  dataRoot: string,
  projectId: string,
  available: SomaResourceLock
): Promise<SomaResourceLockCompatibility> => {
  const locked = await readSomaProjectResourceLock(dataRoot, projectId)
  if (!locked) throw new SomaProjectResourceLockUnavailableError(projectId, null)
  const compatibility = compareSomaResourceLock(locked, available)
  if (!compatibility.compatible) {
    throw new SomaProjectResourceLockUnavailableError(projectId, compatibility)
  }
  return compatibility
}

export const assertSomaProjectResourceLockPresent = async (
  dataRoot: string,
  projectId: string
): Promise<SomaResourceLock> => {
  const locked = await readSomaProjectResourceLock(dataRoot, projectId)
  if (!locked) {
    throw new SomaProjectResourceLockUnavailableError(projectId, null)
  }
  return locked
}

// Import must not fail just because this workstation has not installed every skill or Connector
// yet. The author lock is still preserved exactly; this check is the explicit pre-flight that the
// case workbench shows before a run is allowed to start.
export const inspectSomaProjectResources = async (
  dataRoot: string,
  projectId: string,
  available: SomaResourceLock
): Promise<SomaCaseResourceCheck> => {
  const locked = await readSomaProjectResourceLock(dataRoot, projectId)
  if (!locked) {
    return {
      status: 'action-required',
      checked: 0,
      issues: [
        {
          kind: 'lock',
          id: SOMA_RESOURCE_LOCK_FILE_NAME,
          reason: 'lock-missing',
          message: PROJECT_RESOURCES_MISSING_MESSAGE
        }
      ]
    }
  }
  const compatibility = compareSomaResourceLock(locked, available)
  const issues: SomaCaseResourceIssue[] = [
    ...compatibility.missing.map((entry) => ({
      kind: entry.kind,
      id: entry.id,
      reason: 'missing' as const,
      lockedVersion: entry.version,
      message: 'A required resource is not installed or enabled.'
    })),
    ...compatibility.versionMismatch.map(({ locked: required, available: installed }) => ({
      kind: required.kind,
      id: required.id,
      reason: 'version-mismatch' as const,
      lockedVersion: required.version,
      availableVersion: installed.version,
      message: 'A required resource has a different version on this installation.'
    })),
    ...compatibility.schemaMismatch.map(({ locked: required, available: installed }) => ({
      kind: required.kind,
      id: required.id,
      reason: 'schema-mismatch' as const,
      lockedVersion: required.version,
      availableVersion: installed.version,
      message: 'A required resource no longer matches the version this case was verified with.'
    }))
  ]
  return {
    status: compatibility.compatible ? 'ready' : 'action-required',
    checked: compatibility.checked,
    issues
  }
}
