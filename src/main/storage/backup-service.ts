import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, type Dirent } from 'node:fs'
import {
  access,
  copyFile,
  link,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat
} from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { backup as sqliteBackup, DatabaseSync } from 'node:sqlite'

import { createLogger, diagnosticErrorFields } from '@aipoch/diagnostics/node'
import { writeDurableJsonFile } from '@aipoch/durable-files'

import {
  BACKUP_FORMAT_VERSION,
  BACKUP_RESTORE_CONFIRMATION,
  type BackupArchiveSummary,
  type BackupKind,
  type BackupOperationResult,
  type BackupRestoreRequest,
  type BackupStatus,
  type RevealBackupDirectoryResult
} from '../../shared/backup'
import { toErrorMessage } from '../error-message'
import { MIGRATABLE_DATA_DIRS } from './data-directories'
import { isPathInsideOrEqual, samePath } from '../storage-root'

export const BACKUP_EXCLUDED_DATA_DIRS = ['compute', 'models', 'pdf-structure', 'runtime'] as const
export const BACKUP_DATA_DIRS = MIGRATABLE_DATA_DIRS.filter(
  (directory) => !(BACKUP_EXCLUDED_DATA_DIRS as readonly string[]).includes(directory)
)

const BACKUP_CONFIG_FILE = 'backup-settings.json'
const RESTORE_MARKER_FILE = 'restore-pending.json'
const SUMMARY_FILE = 'backup.json'
const MANIFEST_FILE = 'manifest.json'
const DATABASE_FILE = 'open-science.db'
const AUTOMATIC_RETENTION_DAILY = 7
const AUTOMATIC_RETENTION_WEEKLY = 4
const OVERDUE_AFTER_MS = 48 * 60 * 60 * 1_000
const SCHEDULE_INTERVAL_MS = 60 * 60 * 1_000
const STARTUP_CATCH_UP_DELAY_MS = 10_000
const ARCHIVE_ID_PATTERN = /^[0-9T-]+-(?:automatic|manual|pre-restore)-[0-9a-f]{8}$/u

type BackupConfig = {
  version: 1
  enabled: boolean
  directory?: string
  createdAt: string
  lastAttemptAt?: string
  lastSuccessAt?: string
  lastError?: string
}

type BackupManifestEntry = {
  path: string
  sizeBytes: number
  sha256: string
}

type BackupManifest = {
  formatVersion: typeof BACKUP_FORMAT_VERSION
  id: string
  kind: BackupKind
  createdAt: string
  completedAt: string
  appVersion: string
  sourceDataRoot: string
  dataDirectories: string[]
  excludedDataDirectories: string[]
  database?: string
  physicalSizeBytes?: number
  files: BackupManifestEntry[]
}

type PendingRestore = {
  version: 1
  id: string
  createdAt: string
  targetDataRoot: string
  stagingDataRoot: string
  stagingConfigRoot: string
  completedSteps: string[]
}

type BackupServiceOptions = {
  configRoot: string
  appVersion: string
  dataRoot: () => string
  now?: () => number
  logger?: ReturnType<typeof createLogger>
}

const exists = async (path: string): Promise<boolean> => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

const hashFile = async (path: string): Promise<string> => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}

const readJson = async <Value>(path: string): Promise<Value> => {
  const contents = await readFile(path, 'utf8')
  return JSON.parse(contents) as Value
}

const writeJson = async (path: string, value: unknown): Promise<void> =>
  writeDurableJsonFile(path, `${JSON.stringify(value, null, 2)}\n`)

const archiveTimestamp = (value: number): string => new Date(value).toISOString()

const defaultBackupDirectory = (dataRoot: string): string =>
  join(dirname(resolve(dataRoot)), 'Soma Backups')

const createBackupConfig = (now: number): BackupConfig => ({
  version: 1,
  enabled: true,
  createdAt: archiveTimestamp(now)
})

const safeArchiveId = (id: string): boolean => ARCHIVE_ID_PATTERN.test(id)

const summaryFromManifest = (manifest: BackupManifest): BackupArchiveSummary => ({
  id: manifest.id,
  kind: manifest.kind,
  createdAt: manifest.createdAt,
  completedAt: manifest.completedAt,
  appVersion: manifest.appVersion,
  sizeBytes:
    manifest.physicalSizeBytes ??
    manifest.files.reduce((total, entry) => total + entry.sizeBytes, 0),
  fileCount: manifest.files.length
})

const assertPathWithin = (root: string, candidate: string): string => {
  const resolvedRoot = resolve(root)
  const resolvedCandidate = resolve(candidate)
  if (!isPathInsideOrEqual(resolvedRoot, resolvedCandidate))
    throw new Error('Backup archive contains an unsafe path.')
  return resolvedCandidate
}

type ArchiveCopyState = {
  readonly inodes: Map<string, BackupManifestEntry>
  uniqueBytes: number
}

const hardlinkKey = (metadata: Awaited<ReturnType<typeof stat>>): string | undefined =>
  metadata.nlink > 1 && metadata.ino !== 0 ? `${metadata.dev}:${metadata.ino}` : undefined

const hardlinkUnsupportedCodes = new Set(['EACCES', 'ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'EXDEV'])

const linkOrCopyFile = async (
  sourcePath: string,
  destinationPath: string,
  state: ArchiveCopyState
): Promise<BackupManifestEntry> => {
  const sourceMetadata = await stat(sourcePath)
  const key = hardlinkKey(sourceMetadata)
  const existing = key ? state.inodes.get(key) : undefined
  if (existing) {
    try {
      await link(existing.path, destinationPath)
      return existing
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (!code || !hardlinkUnsupportedCodes.has(code)) throw error
    }
  }
  await copyFile(sourcePath, destinationPath)
  const metadata = await stat(destinationPath)
  state.uniqueBytes += metadata.size
  const copied: BackupManifestEntry = {
    path: destinationPath,
    sizeBytes: metadata.size,
    sha256: existing?.sha256 ?? (await hashFile(destinationPath))
  }
  if (key) state.inodes.set(key, copied)
  return copied
}

const copyFiles = async (
  sourceRoot: string,
  archiveRoot: string,
  archivePrefix: string,
  files: BackupManifestEntry[],
  state: ArchiveCopyState
): Promise<void> => {
  if (!(await exists(sourceRoot))) return
  const pending = ['']
  while (pending.length > 0) {
    const relativeDirectory = pending.pop() as string
    const directory = join(sourceRoot, relativeDirectory)
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      const relativePath = relativeDirectory ? join(relativeDirectory, entry.name) : entry.name
      const sourcePath = join(sourceRoot, relativePath)
      const archivePath = join(archivePrefix, relativePath)
      const destinationPath = assertPathWithin(archiveRoot, join(archiveRoot, archivePath))
      if (entry.isDirectory()) {
        await mkdir(destinationPath, { recursive: true })
        pending.push(relativePath)
      } else if (entry.isFile()) {
        await mkdir(dirname(destinationPath), { recursive: true })
        const copied = await linkOrCopyFile(sourcePath, destinationPath, state)
        files.push({
          path: archivePath.split(sep).join('/'),
          sizeBytes: copied.sizeBytes,
          sha256: copied.sha256
        })
      }
    }
  }
}

const copyTreePreservingHardlinks = async (
  sourceRoot: string,
  destinationRoot: string
): Promise<void> => {
  const inodes = new Map<string, string>()
  const visit = async (sourceDirectory: string, destinationDirectory: string): Promise<void> => {
    await mkdir(destinationDirectory, { recursive: true })
    for (const entry of await readdir(sourceDirectory, { withFileTypes: true })) {
      const sourcePath = join(sourceDirectory, entry.name)
      const destinationPath = join(destinationDirectory, entry.name)
      if (entry.isSymbolicLink()) throw new Error('Backup archive contains a symbolic link.')
      if (entry.isDirectory()) {
        await visit(sourcePath, destinationPath)
        continue
      }
      if (!entry.isFile()) continue
      const metadata = await stat(sourcePath)
      const key = hardlinkKey(metadata)
      const existing = key ? inodes.get(key) : undefined
      if (existing) {
        try {
          await link(existing, destinationPath)
          continue
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code
          if (!code || !hardlinkUnsupportedCodes.has(code)) throw error
        }
      }
      await copyFile(sourcePath, destinationPath)
      if (key) inodes.set(key, destinationPath)
    }
  }
  await visit(sourceRoot, destinationRoot)
}

const snapshotDatabase = async (sourcePath: string, destinationPath: string): Promise<void> => {
  if (!(await exists(sourcePath)))
    throw new Error('The Soma database was not found, so the backup was not created.')
  await mkdir(dirname(destinationPath), { recursive: true })
  const database = new DatabaseSync(sourcePath)
  try {
    database.exec('PRAGMA busy_timeout = 15000')
    await sqliteBackup(database, destinationPath)
  } finally {
    database.close()
  }
}

const verifyDatabase = async (path: string): Promise<void> => {
  const database = new DatabaseSync(path, { readOnly: true })
  try {
    const result = database.prepare('PRAGMA integrity_check').get() as
      Record<string, unknown> | undefined
    const value = result ? Object.values(result)[0] : undefined
    if (value !== 'ok') throw new Error('The backup database failed its integrity check.')
  } finally {
    database.close()
  }
}

const weekKey = (iso: string): string => {
  const date = new Date(iso)
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return `${utc.getUTCFullYear()}-${String(week).padStart(2, '0')}`
}

class LocalBackupService {
  private readonly configPath: string
  private readonly restoreMarkerPath: string
  private readonly logger: ReturnType<typeof createLogger>
  private readonly now: () => number
  private activeBackup: Promise<BackupArchiveSummary> | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private interval: ReturnType<typeof setInterval> | undefined
  private started = false

  constructor(private readonly options: BackupServiceOptions) {
    this.configPath = join(options.configRoot, BACKUP_CONFIG_FILE)
    this.restoreMarkerPath = join(options.configRoot, RESTORE_MARKER_FILE)
    this.logger = options.logger ?? createLogger('backup')
    this.now = options.now ?? Date.now
  }

  private getDefaultDirectory(): string {
    return defaultBackupDirectory(this.options.dataRoot())
  }

  private async readConfig(): Promise<BackupConfig> {
    try {
      const value = await readJson<BackupConfig>(this.configPath)
      if (value.version !== 1 || typeof value.enabled !== 'boolean')
        return createBackupConfig(this.now())
      return value
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn('backup configuration could not be read', diagnosticErrorFields(error))
      }
      return createBackupConfig(this.now())
    }
  }

  private async writeConfig(config: BackupConfig): Promise<void> {
    await writeJson(this.configPath, config)
  }

  private directoryFor(config: BackupConfig): string {
    return resolve(config.directory ?? this.getDefaultDirectory())
  }

  private assertUsableDirectory(directory: string): string {
    const resolved = resolve(directory)
    const dataRoot = resolve(this.options.dataRoot())
    if (samePath(resolved, dataRoot) || isPathInsideOrEqual(dataRoot, resolved))
      throw new Error('Choose a backup folder outside the Soma data folder.')
    return resolved
  }

  private async listArchives(): Promise<
    Array<{ summary: BackupArchiveSummary; manifest: BackupManifest }>
  > {
    const config = await this.readConfig()
    const directory = this.directoryFor(config)
    let entries: Dirent<string>[]
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      this.logger.warn('backup folder could not be listed', diagnosticErrorFields(error))
      return []
    }
    const archives: Array<{ summary: BackupArchiveSummary; manifest: BackupManifest }> = []
    for (const entry of entries) {
      if (!entry.isDirectory() || !safeArchiveId(entry.name)) continue
      const manifestPath = join(directory, entry.name, MANIFEST_FILE)
      try {
        const manifest = await readJson<BackupManifest>(manifestPath)
        if (manifest.formatVersion !== BACKUP_FORMAT_VERSION || manifest.id !== entry.name) continue
        archives.push({ manifest, summary: summaryFromManifest(manifest) })
      } catch {
        // A partial or hand-edited archive must not prevent the remaining backups from being listed.
      }
    }
    return archives.sort(
      (left, right) => Date.parse(right.summary.createdAt) - Date.parse(left.summary.createdAt)
    )
  }

  private nextBackupAt(config: BackupConfig): string | undefined {
    if (!config.enabled) return undefined
    const baseline = config.lastSuccessAt
      ? Date.parse(config.lastSuccessAt)
      : Date.parse(config.createdAt)
    if (!Number.isFinite(baseline)) return undefined
    return archiveTimestamp(Math.max(this.now(), baseline) + 24 * 60 * 60 * 1_000)
  }

  private warningFor(config: BackupConfig): BackupStatus['warning'] {
    if (!config.enabled) return undefined
    if (config.lastError && (!config.lastSuccessAt || config.lastAttemptAt)) return 'failed'
    const last = config.lastSuccessAt
      ? Date.parse(config.lastSuccessAt)
      : Date.parse(config.createdAt)
    if (Number.isFinite(last) && this.now() - last > OVERDUE_AFTER_MS) return 'overdue'
    return undefined
  }

  async getStatus(): Promise<BackupStatus> {
    const config = await this.readConfig()
    const directory = this.directoryFor(config)
    const archives = await this.listArchives()
    let warning = this.warningFor(config)
    try {
      await mkdir(directory, { recursive: true })
      await access(directory)
    } catch {
      warning = 'directory-unavailable'
    }
    return {
      enabled: config.enabled,
      directory,
      defaultDirectory: resolve(this.getDefaultDirectory()),
      lastAttemptAt: config.lastAttemptAt,
      lastSuccessAt: config.lastSuccessAt,
      lastError: config.lastError,
      nextBackupAt: this.nextBackupAt(config),
      warning,
      pendingRestore: await exists(this.restoreMarkerPath),
      archives: archives.map(({ summary }) => summary),
      excludedDirectories: [...BACKUP_EXCLUDED_DATA_DIRS]
    }
  }

  async setEnabled(enabled: boolean): Promise<BackupOperationResult> {
    const config = await this.readConfig()
    config.enabled = enabled
    config.lastError = undefined
    await this.writeConfig(config)
    this.reschedule()
    return { ok: true, status: await this.getStatus() }
  }

  async setDirectory(directory: string): Promise<BackupOperationResult> {
    try {
      const requested = directory.trim()
      if (!requested || !isAbsolute(requested))
        throw new Error('Choose an absolute backup folder path.')
      const resolved = this.assertUsableDirectory(requested)
      await mkdir(resolved, { recursive: true })
      const config = await this.readConfig()
      config.directory = resolved
      config.lastError = undefined
      await this.writeConfig(config)
      return { ok: true, status: await this.getStatus() }
    } catch (error) {
      return { ok: false, error: toErrorMessage(error), status: await this.getStatus() }
    }
  }

  async reveal(): Promise<RevealBackupDirectoryResult> {
    try {
      const config = await this.readConfig()
      const directory = this.directoryFor(config)
      await mkdir(directory, { recursive: true })
      return { revealed: true }
    } catch (error) {
      return { revealed: false, error: toErrorMessage(error) }
    }
  }

  async run(kind: BackupKind = 'manual'): Promise<BackupOperationResult> {
    if (this.activeBackup) {
      return { ok: false, error: 'A backup is already running.', status: await this.getStatus() }
    }
    const operation = this.performBackup(kind)
    this.activeBackup = operation
    try {
      await operation
      return { ok: true, status: await this.getStatus() }
    } catch (error) {
      const config = await this.readConfig()
      config.lastAttemptAt = archiveTimestamp(this.now())
      config.lastError = toErrorMessage(error)
      await this.writeConfig(config).catch(() => undefined)
      this.logger.warn('backup failed', diagnosticErrorFields(error))
      return { ok: false, error: toErrorMessage(error), status: await this.getStatus() }
    } finally {
      this.activeBackup = undefined
    }
  }

  private async performBackup(kind: BackupKind): Promise<BackupArchiveSummary> {
    const config = await this.readConfig()
    const backupRoot = this.assertUsableDirectory(this.directoryFor(config))
    const startedAt = this.now()
    const createdAt = archiveTimestamp(startedAt)
    const id = `${createdAt.replace(/[:.]/g, '-').replace('Z', '')}-${kind}-${randomUUID().slice(0, 8)}`
    const partialRoot = join(backupRoot, `.${id}.partial`)
    const finalRoot = join(backupRoot, id)
    config.lastAttemptAt = createdAt
    config.lastError = undefined
    await this.writeConfig(config)
    await mkdir(partialRoot, { recursive: true })
    const files: BackupManifestEntry[] = []
    const copyState: ArchiveCopyState = { inodes: new Map(), uniqueBytes: 0 }
    try {
      const sourceDatabase = join(this.options.configRoot, DATABASE_FILE)
      const archivedDatabase = join(partialRoot, 'config', DATABASE_FILE)
      await snapshotDatabase(sourceDatabase, archivedDatabase)
      const databaseStat = await stat(archivedDatabase)
      copyState.uniqueBytes += databaseStat.size
      files.push({
        path: `config/${DATABASE_FILE}`,
        sizeBytes: databaseStat.size,
        sha256: await hashFile(archivedDatabase)
      })

      const settingsPath = join(this.options.configRoot, 'settings.json')
      if (await exists(settingsPath)) {
        const destination = join(partialRoot, 'config', 'settings.json')
        await mkdir(dirname(destination), { recursive: true })
        await copyFile(settingsPath, destination)
        const metadata = await stat(destination)
        copyState.uniqueBytes += metadata.size
        files.push({
          path: 'config/settings.json',
          sizeBytes: metadata.size,
          sha256: await hashFile(destination)
        })
      }
      await copyFiles(
        join(this.options.configRoot, 'skills'),
        partialRoot,
        'config/skills',
        files,
        copyState
      )
      await copyFiles(
        join(this.options.configRoot, 'sessions'),
        partialRoot,
        'config/sessions',
        files,
        copyState
      )

      const dataRoot = this.options.dataRoot()
      for (const directory of BACKUP_DATA_DIRS) {
        await copyFiles(
          join(dataRoot, directory),
          partialRoot,
          join('data', directory),
          files,
          copyState
        )
      }

      const completedAt = archiveTimestamp(this.now())
      const manifest: BackupManifest = {
        formatVersion: BACKUP_FORMAT_VERSION,
        id,
        kind,
        createdAt,
        completedAt,
        appVersion: this.options.appVersion,
        sourceDataRoot: dataRoot,
        dataDirectories: [...BACKUP_DATA_DIRS],
        excludedDataDirectories: [...BACKUP_EXCLUDED_DATA_DIRS],
        database: `config/${DATABASE_FILE}`,
        physicalSizeBytes: copyState.uniqueBytes,
        files
      }
      await verifyDatabase(archivedDatabase)
      await writeJson(join(partialRoot, MANIFEST_FILE), manifest)
      await writeJson(join(partialRoot, SUMMARY_FILE), summaryFromManifest(manifest))
      await rename(partialRoot, finalRoot)

      config.lastSuccessAt = completedAt
      config.lastError = undefined
      await this.writeConfig(config)
      await this.prune(backupRoot).catch((error: unknown) => {
        this.logger.warn('backup retention cleanup failed', diagnosticErrorFields(error))
      })
      return summaryFromManifest(manifest)
    } catch (error) {
      await rm(partialRoot, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }
  }

  private async prune(backupRoot: string): Promise<void> {
    const archives = await this.listArchives()
    const automatic = archives.filter(({ summary }) => summary.kind === 'automatic')
    const keep = new Set(
      automatic.slice(0, AUTOMATIC_RETENTION_DAILY).map(({ summary }) => summary.id)
    )
    const weeks = new Set<string>()
    for (const { summary } of automatic) {
      if (keep.has(summary.id)) continue
      const key = weekKey(summary.createdAt)
      if (weeks.has(key)) continue
      weeks.add(key)
      if (weeks.size <= AUTOMATIC_RETENTION_WEEKLY) keep.add(summary.id)
    }
    for (const { summary } of automatic) {
      if (keep.has(summary.id)) continue
      await rm(join(backupRoot, summary.id), { recursive: true, force: true })
    }
  }

  async verifyArchive(id: string): Promise<BackupArchiveSummary> {
    if (!safeArchiveId(id)) throw new Error('The selected backup is invalid.')
    const config = await this.readConfig()
    const archiveRoot = join(this.directoryFor(config), id)
    const archiveRealRoot = await realpath(archiveRoot)
    const resolveArchiveEntry = async (relativePath: string): Promise<string> => {
      const candidate = assertPathWithin(archiveRoot, join(archiveRoot, relativePath))
      const resolved = await realpath(candidate)
      if (!isPathInsideOrEqual(archiveRealRoot, resolved))
        throw new Error(`Backup archive entry escapes through a symbolic link: ${relativePath}`)
      return resolved
    }
    const manifest = await readJson<BackupManifest>(join(archiveRoot, MANIFEST_FILE))
    if (
      manifest.formatVersion !== BACKUP_FORMAT_VERSION ||
      manifest.id !== id ||
      !Array.isArray(manifest.files)
    )
      throw new Error('The selected backup manifest is invalid.')
    const verifiedInodes = new Map<string, string>()
    for (const file of manifest.files) {
      const path = await resolveArchiveEntry(file.path)
      const metadata = await stat(path)
      if (metadata.size !== file.sizeBytes)
        throw new Error(`Backup file size mismatch: ${file.path}`)
      const key = hardlinkKey(metadata)
      const verifiedHash = key ? verifiedInodes.get(key) : undefined
      if (verifiedHash !== undefined) {
        if (verifiedHash !== file.sha256) throw new Error(`Backup checksum mismatch: ${file.path}`)
        continue
      }
      const actualHash = await hashFile(path)
      if (actualHash !== file.sha256) throw new Error(`Backup checksum mismatch: ${file.path}`)
      if (key) verifiedInodes.set(key, actualHash)
    }
    if (manifest.database) {
      const databasePath = await resolveArchiveEntry(manifest.database)
      await verifyDatabase(databasePath)
    }
    return summaryFromManifest(manifest)
  }

  async prepareRestore(request: BackupRestoreRequest): Promise<RestorePreparation> {
    if (request.confirmation !== BACKUP_RESTORE_CONFIRMATION)
      throw new Error('Restore confirmation is required.')
    if (this.activeBackup)
      throw new Error('Wait for the current backup to finish before restoring.')
    if (await exists(this.restoreMarkerPath))
      throw new Error('A restore is already waiting for the next Soma restart.')
    const summary = await this.verifyArchive(request.id)
    const config = await this.readConfig()
    const archiveRoot = join(this.directoryFor(config), summary.id)
    const targetDataRoot = resolve(this.options.dataRoot())
    const stagingDataRoot = join(dirname(targetDataRoot), `.soma-restore-${summary.id}`)
    const stagingConfigRoot = join(this.options.configRoot, 'restore-staging', summary.id)
    await rm(stagingDataRoot, { recursive: true, force: true })
    await rm(stagingConfigRoot, { recursive: true, force: true })
    await mkdir(stagingDataRoot, { recursive: true })
    await mkdir(stagingConfigRoot, { recursive: true })
    try {
      await copyTreePreservingHardlinks(join(archiveRoot, 'data'), stagingDataRoot)
      const archivedConfig = join(archiveRoot, 'config')
      if (await exists(join(archivedConfig, 'settings.json')))
        await copyFile(
          join(archivedConfig, 'settings.json'),
          join(stagingConfigRoot, 'settings.json')
        )
      if (await exists(join(archivedConfig, 'skills')))
        await copyTreePreservingHardlinks(
          join(archivedConfig, 'skills'),
          join(stagingConfigRoot, 'skills')
        )
      if (await exists(join(archivedConfig, 'sessions')))
        await copyTreePreservingHardlinks(
          join(archivedConfig, 'sessions'),
          join(stagingConfigRoot, 'sessions')
        )
      if (await exists(join(archivedConfig, DATABASE_FILE)))
        await copyFile(join(archivedConfig, DATABASE_FILE), join(stagingConfigRoot, DATABASE_FILE))
      if (await exists(join(stagingConfigRoot, DATABASE_FILE)))
        await verifyDatabase(join(stagingConfigRoot, DATABASE_FILE))
      const marker: PendingRestore = {
        version: 1,
        id: summary.id,
        createdAt: archiveTimestamp(this.now()),
        targetDataRoot,
        stagingDataRoot,
        stagingConfigRoot,
        completedSteps: []
      }
      await writeJson(this.restoreMarkerPath, marker)
      return { id: summary.id, summary }
    } catch (error) {
      await rm(stagingDataRoot, { recursive: true, force: true }).catch(() => undefined)
      await rm(stagingConfigRoot, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }
  }

  async discardPreparedRestore(id: string): Promise<void> {
    if (!safeArchiveId(id)) return
    try {
      const marker = await readJson<PendingRestore>(this.restoreMarkerPath)
      if (marker.id !== id) return
      await rm(this.restoreMarkerPath, { force: true })
      await rm(resolve(marker.stagingDataRoot), { recursive: true, force: true })
      await rm(resolve(marker.stagingConfigRoot), { recursive: true, force: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  startAutomaticBackups(): void {
    if (this.started) return
    this.started = true
    this.timer = setTimeout(() => void this.runScheduledBackup(), STARTUP_CATCH_UP_DELAY_MS)
    this.timer.unref?.()
    this.interval = setInterval(() => void this.runScheduledBackup(), SCHEDULE_INTERVAL_MS)
    this.interval.unref?.()
  }

  private reschedule(): void {
    if (!this.started) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.runScheduledBackup(), STARTUP_CATCH_UP_DELAY_MS)
    this.timer.unref?.()
  }

  private async runScheduledBackup(): Promise<void> {
    try {
      const config = await this.readConfig()
      if (!config.enabled || this.activeBackup) return
      const baseline = config.lastSuccessAt
        ? Date.parse(config.lastSuccessAt)
        : Date.parse(config.createdAt)
      if (Number.isFinite(baseline) && this.now() - baseline < 24 * 60 * 60 * 1_000) return
      await this.run('automatic')
    } catch (error) {
      this.logger.warn('scheduled backup check failed', diagnosticErrorFields(error))
    }
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    if (this.interval) clearInterval(this.interval)
    this.timer = undefined
    this.interval = undefined
    this.started = false
  }
}

export type RestorePreparation = {
  id: string
  summary: BackupArchiveSummary
}

export const applyPendingRestore = async (configRoot: string): Promise<void> => {
  const markerPath = join(configRoot, RESTORE_MARKER_FILE)
  let marker: PendingRestore
  try {
    marker = await readJson<PendingRestore>(markerPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw new Error(
      `A pending data restore could not be read. Keep ${markerPath} and retry startup.`,
      {
        cause: error
      }
    )
  }
  if (marker.version !== 1 || !safeArchiveId(marker.id))
    throw new Error('The pending Soma restore marker is invalid. Do not delete the safety copies.')
  const targetDataRoot = resolve(marker.targetDataRoot)
  const stagingDataRoot = resolve(marker.stagingDataRoot)
  const stagingConfigRoot = resolve(marker.stagingConfigRoot)
  const expectedStagingData = join(dirname(targetDataRoot), `.soma-restore-${marker.id}`)
  const expectedStagingConfig = join(resolve(configRoot), 'restore-staging', marker.id)
  if (
    !samePath(stagingDataRoot, expectedStagingData) ||
    !samePath(stagingConfigRoot, expectedStagingConfig)
  )
    throw new Error('The pending Soma restore paths are invalid. Do not delete the staging copy.')
  if (!(await exists(stagingDataRoot)))
    throw new Error(`The staged restore copy is missing: ${stagingDataRoot}`)
  const safetyConfigRoot = join(resolve(configRoot), 'restore-safety', marker.id)
  const safetyDataRoot = join(dirname(targetDataRoot), `.soma-pre-restore-${marker.id}`)
  await mkdir(safetyConfigRoot, { recursive: true })
  const completed = new Set(marker.completedSteps)
  const persist = async (): Promise<void> => {
    marker.completedSteps = [...completed]
    await writeJson(markerPath, marker)
  }

  const stagedDatabase = join(stagingConfigRoot, DATABASE_FILE)
  if (!completed.has('database') && (await exists(stagedDatabase))) {
    const currentDatabase = join(resolve(configRoot), DATABASE_FILE)
    const safetyDatabase = join(safetyConfigRoot, DATABASE_FILE)
    if ((await exists(currentDatabase)) && !(await exists(safetyDatabase)))
      await snapshotDatabase(currentDatabase, safetyDatabase)
    await rm(`${currentDatabase}-wal`, { force: true })
    await rm(`${currentDatabase}-shm`, { force: true })
    await rename(stagedDatabase, currentDatabase)
    completed.add('database')
    await persist()
  }

  const stagedSettings = join(stagingConfigRoot, 'settings.json')
  if (!completed.has('settings') && (await exists(stagedSettings))) {
    const currentSettings = join(resolve(configRoot), 'settings.json')
    const safetySettings = join(safetyConfigRoot, 'settings.json')
    if ((await exists(currentSettings)) && !(await exists(safetySettings)))
      await copyFile(currentSettings, safetySettings)
    const value = await readJson<Record<string, unknown>>(stagedSettings)
    value.dataRoot = targetDataRoot
    await writeJson(currentSettings, value)
    completed.add('settings')
    await persist()
  }

  const stagedSkills = join(stagingConfigRoot, 'skills')
  if (!completed.has('config-skills') && (await exists(stagedSkills))) {
    const currentSkills = join(resolve(configRoot), 'skills')
    const safetySkills = join(safetyConfigRoot, 'skills')
    if ((await exists(currentSkills)) && !(await exists(safetySkills)))
      await rename(currentSkills, safetySkills)
    else if (await exists(currentSkills)) await rm(currentSkills, { recursive: true, force: true })
    await rename(stagedSkills, currentSkills)
    completed.add('config-skills')
    await persist()
  }

  const stagedSessions = join(stagingConfigRoot, 'sessions')
  if (!completed.has('config-sessions') && (await exists(stagedSessions))) {
    const currentSessions = join(resolve(configRoot), 'sessions')
    const safetySessions = join(safetyConfigRoot, 'sessions')
    if ((await exists(currentSessions)) && !(await exists(safetySessions)))
      await rename(currentSessions, safetySessions)
    else if (await exists(currentSessions))
      await rm(currentSessions, { recursive: true, force: true })
    await rename(stagedSessions, currentSessions)
    completed.add('config-sessions')
    await persist()
  }

  const stagedDirectories = (await readdir(stagingDataRoot, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  for (const directory of stagedDirectories) {
    if (!(BACKUP_DATA_DIRS as readonly string[]).includes(directory))
      throw new Error(`The staged restore contains an unsupported directory: ${directory}`)
    const step = `data:${directory}`
    if (completed.has(step)) continue
    const staged = join(stagingDataRoot, directory)
    const target = join(targetDataRoot, directory)
    const safety = join(safetyDataRoot, directory)
    await mkdir(dirname(safety), { recursive: true })
    if (await exists(target)) {
      if (await exists(safety)) await rm(target, { recursive: true, force: true })
      else await rename(target, safety)
    }
    await rename(staged, target)
    completed.add(step)
    await persist()
  }

  await rm(markerPath, { force: true })
  await rm(stagingDataRoot, { recursive: true, force: true }).catch(() => undefined)
  await rm(stagingConfigRoot, { recursive: true, force: true }).catch(() => undefined)
}

export { LocalBackupService }
