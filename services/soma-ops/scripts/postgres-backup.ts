import { spawn } from 'node:child_process'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  type CipherGCM
} from 'node:crypto'
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'

const MAGIC = Buffer.from('SOMA-PGBACKUP-V1\n', 'utf8')
const AUTH_TAG_BYTES = 16
const IV_BYTES = 12
const SALT_BYTES = 32
const KEY_BYTES = 32
const MAX_HEADER_BYTES = 64 * 1024
const DEFAULT_MAX_BUFFER_BYTES = 512 * 1024 * 1024
const DEFAULT_MAX_STREAM_BYTES = 16 * 1024 * 1024 * 1024
const MAX_STDERR_BYTES = 64 * 1024
const DEFAULT_RETENTION_COUNT = 30
const DEFAULT_RETENTION_DAYS = 30
const STALE_LOCK_MS = 24 * 60 * 60 * 1000
const STALE_PARTIAL_MS = 24 * 60 * 60 * 1000
const BACKUP_LOCK_FILE = '.soma-pgbackup.lock'
const BACKUP_STATUS_FILE = '.soma-pgbackup-status.json'
const SCRYPT = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const

export type BackupMode = 'docker' | 'direct'

export interface BackupSource {
  container: string
  database: string
  user: string
}

interface BackupHeader {
  version: 1
  createdAt: string
  cipher: 'aes-256-gcm'
  kdf: 'scrypt'
  scrypt: { N: number; r: number; p: number }
  salt: string
  iv: string
  source: Omit<BackupSource, 'user'>
  pgDumpFormat: 'custom'
}

export interface EncryptedBackup {
  archive: Buffer
  header: BackupHeader
  sha256: string
}

export interface BackupManifest {
  version: 1
  createdAt: string
  archiveBytes: number
  archiveSha256: string
  encryption: 'aes-256-gcm'
  pgDumpFormat: 'custom'
  source: Omit<BackupSource, 'user'>
  transport?: BackupMode
  pgDumpVersion?: string
}

export interface StreamedEncryptedBackup {
  archivePath: string
  header: BackupHeader
  sha256: string
  archiveBytes: number
}

export interface BackupLock {
  release(): Promise<void>
}

function runProcess(
  command: string,
  args: string[],
  options: { input?: Buffer; maxBufferBytes?: number; env?: NodeJS.ProcessEnv } = {}
): Promise<Buffer> {
  const maxBufferBytes = options.maxBufferBytes ?? DEFAULT_MAX_BUFFER_BYTES
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: options.env
    })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let stdoutBytes = 0
    let settled = false

    const fail = (error: Error): void => {
      if (settled) return
      settled = true
      child.kill()
      rejectPromise(error)
    }

    child.on('error', (error) => fail(error))
    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length
      if (stdoutBytes > maxBufferBytes) {
        fail(
          new Error(`${command} produced more than the configured ${maxBufferBytes} byte buffer.`)
        )
        return
      }
      stdout.push(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk))
    child.on('close', (code) => {
      if (settled) return
      settled = true
      if (code !== 0) {
        const detail = Buffer.concat(stderr).toString('utf8').trim()
        rejectPromise(
          new Error(
            `${command} ${args.join(' ')} exited with code ${String(code)}${detail ? `: ${detail}` : ''}`
          )
        )
        return
      }
      resolvePromise(Buffer.concat(stdout))
    })

    child.stdin.end(options.input)
  })
}

async function runDocker(
  container: string,
  args: string[],
  input?: Buffer,
  maxBufferBytes = DEFAULT_MAX_BUFFER_BYTES
): Promise<Buffer> {
  const dockerArgs = ['exec', ...(input ? ['-i'] : []), container, ...args]
  return runProcess('docker', dockerArgs, { input, maxBufferBytes })
}

async function writeAll(
  handle: Awaited<ReturnType<typeof open>>,
  chunk: Uint8Array
): Promise<void> {
  let offset = 0
  while (offset < chunk.length) {
    const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset, null)
    if (bytesWritten <= 0) {
      throw new Error('Backup write made no progress.')
    }
    offset += bytesWritten
  }
}

async function writeTextAtomic(path: string, contents: string): Promise<void> {
  const temporaryPath = join(
    dirname(path),
    `.${basename(path)}.partial-${randomBytes(8).toString('hex')}`
  )
  const handle = await open(temporaryPath, 'wx', 0o600)
  try {
    await writeAll(handle, Buffer.from(contents, 'utf8'))
    await handle.sync()
  } finally {
    await handle.close()
  }
  try {
    await rename(temporaryPath, path)
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => undefined)
    throw error
  }
}

async function removeBackupFileSet(archivePath: string): Promise<void> {
  await Promise.all([
    rm(archivePath, { force: true }),
    rm(`${archivePath}.sha256`, { force: true }),
    rm(`${archivePath}.manifest.json`, { force: true })
  ])
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, 'postgres://<redacted>')
    .replace(/(PGPASSWORD=)[^\s]+/gi, '$1<redacted>')
}

function parseBackupMode(value: string | undefined): BackupMode {
  if (!value || value === 'docker') return 'docker'
  if (value === 'direct') return 'direct'
  throw new Error(`Unsupported backup mode: ${value}. Expected docker or direct.`)
}

function parseNonNegativeInteger(
  value: string | undefined,
  fallback: number,
  label: string
): number {
  if (value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`${label} must be a non-negative integer.`)
  }
  return parsed
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function safeSqlIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(value)) {
    throw new Error(`Unsafe PostgreSQL identifier: ${value}`)
  }
  return `"${value}"`
}

function headerBytes(header: BackupHeader): Buffer {
  return Buffer.from(`${JSON.stringify(header)}\n`, 'utf8')
}

function deriveKey(
  passphrase: string,
  salt: Buffer,
  params: { N: number; r: number; p: number } = SCRYPT
): Buffer {
  if (passphrase.length < 16) {
    throw new Error('Backup passphrase must contain at least 16 characters.')
  }
  if (params.N > 1_048_576 || params.r > 32 || params.p > 16) {
    throw new Error('Backup scrypt parameters exceed the supported safety limit.')
  }
  const requiredMemory = 128 * params.N * params.r + 64 * 1024
  return scryptSync(passphrase, salt, KEY_BYTES, {
    ...params,
    maxmem: Math.max(SCRYPT.maxmem, requiredMemory)
  })
}

function parseHeader(value: string): BackupHeader {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('Backup header is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup header is not an object.')
  }
  const header = parsed as Partial<BackupHeader>
  if (
    header.version !== 1 ||
    header.cipher !== 'aes-256-gcm' ||
    header.kdf !== 'scrypt' ||
    header.pgDumpFormat !== 'custom' ||
    typeof header.createdAt !== 'string' ||
    typeof header.salt !== 'string' ||
    typeof header.iv !== 'string' ||
    !header.scrypt ||
    !Number.isInteger(header.scrypt.N) ||
    !Number.isInteger(header.scrypt.r) ||
    !Number.isInteger(header.scrypt.p) ||
    !header.source ||
    typeof header.source.container !== 'string' ||
    typeof header.source.database !== 'string'
  ) {
    throw new Error('Backup header does not match the supported format.')
  }
  return header as BackupHeader
}

function createEncryptionContext(input: {
  passphrase: string
  source: Omit<BackupSource, 'user'>
  now?: Date
}): { header: BackupHeader; encodedHeader: Buffer; cipher: CipherGCM } {
  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const header: BackupHeader = {
    version: 1,
    createdAt: (input.now ?? new Date()).toISOString(),
    cipher: 'aes-256-gcm',
    kdf: 'scrypt',
    scrypt: { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p },
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    source: input.source,
    pgDumpFormat: 'custom'
  }
  const encodedHeader = headerBytes(header)
  const key = deriveKey(input.passphrase, salt, header.scrypt)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.concat([MAGIC, encodedHeader]))
  return { header, encodedHeader, cipher }
}

export function encryptBackup(input: {
  payload: Buffer
  passphrase: string
  source: Omit<BackupSource, 'user'>
  now?: Date
}): EncryptedBackup {
  const { header, encodedHeader, cipher } = createEncryptionContext(input)
  const ciphertext = Buffer.concat([cipher.update(input.payload), cipher.final()])
  const archive = Buffer.concat([MAGIC, encodedHeader, ciphertext, cipher.getAuthTag()])
  return {
    archive,
    header,
    sha256: createHash('sha256').update(archive).digest('hex')
  }
}

export async function writeEncryptedBackupStream(input: {
  outputPath: string
  passphrase: string
  source: Omit<BackupSource, 'user'>
  now?: Date
  writePayload: (sink: (chunk: Buffer) => Promise<void>) => Promise<void>
}): Promise<StreamedEncryptedBackup> {
  const outputPath = resolve(input.outputPath)
  const outputDirectory = dirname(outputPath)
  await mkdir(outputDirectory, { recursive: true })
  const temporaryPath = join(
    outputDirectory,
    `.${basename(outputPath)}.partial-${randomBytes(8).toString('hex')}`
  )
  const handle = await open(temporaryPath, 'wx', 0o600)
  const hash = createHash('sha256')
  let archiveBytes = 0
  const writeArchiveChunk = async (chunk: Uint8Array): Promise<void> => {
    if (chunk.length === 0) return
    hash.update(chunk)
    archiveBytes += chunk.length
    await writeAll(handle, chunk)
  }

  try {
    const { header, encodedHeader, cipher } = createEncryptionContext(input)
    await writeArchiveChunk(MAGIC)
    await writeArchiveChunk(encodedHeader)
    await input.writePayload(async (chunk) => {
      const ciphertext = cipher.update(chunk)
      if (ciphertext.length > 0) await writeArchiveChunk(ciphertext)
    })
    const finalChunk = cipher.final()
    if (finalChunk.length > 0) await writeArchiveChunk(finalChunk)
    await writeArchiveChunk(cipher.getAuthTag())
    await handle.sync()
    await handle.close()
    await rename(temporaryPath, outputPath)
    return {
      archivePath: outputPath,
      header,
      sha256: hash.digest('hex'),
      archiveBytes
    }
  } catch (error) {
    await handle.close().catch(() => undefined)
    await rm(temporaryPath, { force: true }).catch(() => undefined)
    throw error
  }
}

export function decryptBackup(input: { archive: Buffer; passphrase: string }): Buffer {
  const { archive } = input
  if (
    archive.length < MAGIC.length + AUTH_TAG_BYTES ||
    !archive.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new Error('Backup does not start with the Soma PostgreSQL archive magic.')
  }
  const headerEnd = archive.indexOf(0x0a, MAGIC.length)
  if (headerEnd < 0 || headerEnd > MAGIC.length + MAX_HEADER_BYTES) {
    throw new Error('Backup header is missing or too large.')
  }
  const encodedHeader = archive.subarray(MAGIC.length, headerEnd + 1)
  const header = parseHeader(encodedHeader.subarray(0, encodedHeader.length - 1).toString('utf8'))
  const ciphertextEnd = archive.length - AUTH_TAG_BYTES
  const ciphertext = archive.subarray(headerEnd + 1, ciphertextEnd)
  const authTag = archive.subarray(ciphertextEnd)
  const salt = Buffer.from(header.salt, 'base64')
  const iv = Buffer.from(header.iv, 'base64')
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES) {
    throw new Error('Backup header contains invalid cryptographic parameters.')
  }
  const key = deriveKey(input.passphrase, salt, header.scrypt)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(Buffer.concat([MAGIC, encodedHeader]))
  decipher.setAuthTag(authTag)
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()])
  } catch {
    throw new Error(
      'Backup authentication failed; the archive is corrupt or the passphrase is wrong.'
    )
  }
}

export async function readPassphraseFile(path: string): Promise<string> {
  const value = (await readFile(path, 'utf8')).replace(/\r?\n$/, '')
  if (value.length < 16) {
    throw new Error('Backup passphrase file must contain at least 16 characters.')
  }
  return value
}

export async function dumpDatabase(source: BackupSource): Promise<Buffer> {
  return runDocker(source.container, [
    'pg_dump',
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    '--username',
    source.user,
    '--dbname',
    source.database
  ])
}

export async function pgDumpVersion(container: string): Promise<string> {
  const output = await runDocker(container, ['pg_dump', '--version'])
  return output.toString('utf8').trim()
}

interface DirectConnection {
  host: string
  port: string
  user: string
  database: string
  password: string
  sslMode: string | null
}

function connectionFromDatabaseUrl(databaseUrl: string): DirectConnection {
  let parsed: URL
  try {
    parsed = new URL(databaseUrl)
  } catch {
    throw new Error('DATABASE_URL is not a valid PostgreSQL URL.')
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must use the postgres or postgresql protocol.')
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
  const user = decodeURIComponent(parsed.username)
  const password = decodeURIComponent(parsed.password)
  const host = parsed.hostname
  const port = parsed.port || '5432'
  if (!database || database.includes('/') || !user || !host) {
    throw new Error('DATABASE_URL must include a host, user, and database name.')
  }
  if (!/^\d{1,5}$/.test(port) || Number(port) > 65_535) {
    throw new Error('DATABASE_URL contains an invalid port.')
  }
  return {
    host,
    port,
    user,
    database,
    password,
    sslMode: parsed.searchParams.get('sslmode')
  }
}

function directEnvironment(connection: DirectConnection): NodeJS.ProcessEnv {
  const environment = { ...process.env }
  if (connection.password) environment.PGPASSWORD = connection.password
  if (connection.sslMode) environment.PGSSLMODE = connection.sslMode
  return environment
}

async function psqlDirect(
  connection: DirectConnection,
  database: string,
  sql: string
): Promise<string> {
  const output = await runProcess(
    'psql',
    [
      '--no-psqlrc',
      '--no-align',
      '--tuples-only',
      '--set',
      'ON_ERROR_STOP=1',
      '--host',
      connection.host,
      '--port',
      connection.port,
      '--username',
      connection.user,
      '--dbname',
      database,
      '--command',
      sql
    ],
    { env: directEnvironment(connection) }
  )
  return output.toString('utf8')
}

async function restoreDirect(
  connection: DirectConnection,
  database: string,
  payload: Buffer
): Promise<void> {
  await runProcess(
    'pg_restore',
    [
      '--no-owner',
      '--no-privileges',
      '--exit-on-error',
      '--host',
      connection.host,
      '--port',
      connection.port,
      '--username',
      connection.user,
      '--dbname',
      database
    ],
    { input: payload, env: directEnvironment(connection) }
  )
}

async function pgDumpVersionForMode(input: {
  mode: BackupMode
  source: BackupSource
}): Promise<string> {
  if (input.mode === 'docker') return pgDumpVersion(input.source.container)
  return (await runProcess('pg_dump', ['--version'])).toString('utf8').trim()
}

async function streamPgDump(input: {
  mode: BackupMode
  source: BackupSource
  databaseUrl?: string
  sink: (chunk: Buffer) => Promise<void>
  maxPayloadBytes?: number
}): Promise<{ payloadBytes: number; stderr: string }> {
  const maxPayloadBytes = input.maxPayloadBytes ?? DEFAULT_MAX_STREAM_BYTES
  let command = 'docker'
  let args: string[] = [
    'exec',
    input.source.container,
    'pg_dump',
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    '--username',
    input.source.user,
    '--dbname',
    input.source.database
  ]
  let environment: NodeJS.ProcessEnv | undefined

  if (input.mode === 'direct') {
    if (!input.databaseUrl) {
      throw new Error('DATABASE_URL is required in direct backup mode.')
    }
    const connection = connectionFromDatabaseUrl(input.databaseUrl)
    command = 'pg_dump'
    args = [
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      '--host',
      connection.host,
      '--port',
      connection.port,
      '--username',
      connection.user,
      '--dbname',
      connection.database
    ]
    environment = { ...process.env }
    if (connection.password) environment.PGPASSWORD = connection.password
    if (connection.sslMode) environment.PGSSLMODE = connection.sslMode
  }

  const child = spawn(command, args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: environment
  })
  const stderrChunks: Buffer[] = []
  let stderrBytes = 0
  child.stderr.on('data', (chunk: Buffer) => {
    if (stderrBytes >= MAX_STDERR_BYTES) return
    const remaining = MAX_STDERR_BYTES - stderrBytes
    const captured = chunk.subarray(0, remaining)
    stderrChunks.push(captured)
    stderrBytes += captured.length
  })

  const completion = new Promise<{ code: number | null; error?: Error }>((resolvePromise) => {
    let settled = false
    child.once('error', (error) => {
      if (settled) return
      settled = true
      resolvePromise({ code: null, error })
    })
    child.once('close', (code) => {
      if (settled) return
      settled = true
      resolvePromise({ code })
    })
  })

  let payloadBytes = 0
  try {
    for await (const rawChunk of child.stdout) {
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk)
      payloadBytes += chunk.length
      if (payloadBytes > maxPayloadBytes) {
        throw new Error(`pg_dump exceeded the configured ${maxPayloadBytes} byte backup limit.`)
      }
      await input.sink(chunk)
    }
    const completed = await completion
    if (completed.error) throw completed.error
    const stderr = Buffer.concat(stderrChunks).toString('utf8').trim()
    if (completed.code !== 0) {
      throw new Error(
        `pg_dump exited with code ${String(completed.code)}${stderr ? `: ${stderr}` : ''}`
      )
    }
    return { payloadBytes, stderr }
  } catch (error) {
    if (child.exitCode === null) child.kill()
    await completion.catch(() => undefined)
    throw error
  }
}

async function writeBackupMetadata(
  archivePath: string,
  manifest: BackupManifest,
  sha256: string
): Promise<string> {
  const manifestPath = `${archivePath}.manifest.json`
  await writeTextAtomic(`${archivePath}.sha256`, `${sha256}  ${archivePath}\n`)
  await writeTextAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return manifestPath
}

export async function acquireBackupLock(directory: string, now = new Date()): Promise<BackupLock> {
  await mkdir(directory, { recursive: true })
  const lockPath = join(directory, BACKUP_LOCK_FILE)
  const token = randomBytes(16).toString('hex')
  const contents = `${JSON.stringify({
    version: 1,
    token,
    pid: process.pid,
    hostname: hostname(),
    createdAt: now.toISOString()
  })}\n`

  const createLock = async (): Promise<Awaited<ReturnType<typeof open>>> => {
    const handle = await open(lockPath, 'wx', 0o600)
    try {
      await writeAll(handle, Buffer.from(contents, 'utf8'))
      await handle.sync()
      return handle
    } catch (error) {
      await handle.close().catch(() => undefined)
      await rm(lockPath, { force: true }).catch(() => undefined)
      throw error
    }
  }

  let handle: Awaited<ReturnType<typeof open>>
  try {
    handle = await createLock()
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EEXIST') throw error
    const existing = await stat(lockPath)
    if (now.getTime() - existing.mtimeMs <= STALE_LOCK_MS) {
      throw new Error(`Another backup is already running: ${lockPath}`)
    }
    await rm(lockPath, { force: true })
    handle = await createLock()
  }

  return {
    async release(): Promise<void> {
      await handle.close().catch(() => undefined)
      try {
        const current = await readFile(lockPath, 'utf8')
        if (current.includes(`"token":"${token}"`)) {
          await rm(lockPath, { force: true })
        }
      } catch {
        // A missing or replaced lock is already released.
      }
    }
  }
}

export async function pruneBackupArchives(input: {
  directory: string
  database: string
  retentionCount?: number
  retentionDays?: number
  now?: Date
  protectPath?: string
}): Promise<string[]> {
  const retentionCount = input.retentionCount ?? DEFAULT_RETENTION_COUNT
  const retentionDays = input.retentionDays ?? DEFAULT_RETENTION_DAYS
  const now = input.now ?? new Date()
  if (retentionCount < 1) throw new Error('Backup retention count must be at least 1.')
  if (retentionDays < 0) throw new Error('Backup retention days cannot be negative.')

  const archivePattern = new RegExp(`^${escapeRegExp(input.database)}-.*\\.soma-pgbackup$`)
  const entries = await readdir(input.directory, { withFileTypes: true })
  const archives: Array<{ name: string; mtimeMs: number; size: number }> = []
  for (const entry of entries) {
    if (!entry.isFile() || !archivePattern.test(entry.name)) continue
    const details = await stat(join(input.directory, entry.name))
    archives.push({ name: entry.name, mtimeMs: details.mtimeMs, size: details.size })
  }
  archives.sort((left, right) => right.mtimeMs - left.mtimeMs)

  const removed: string[] = []
  const protectedName = input.protectPath ? basename(input.protectPath) : null
  for (const [index, archive] of archives.entries()) {
    if (archive.name === protectedName) continue
    const ageMs = now.getTime() - archive.mtimeMs
    const exceedsCount = index >= retentionCount
    const exceedsAge = retentionDays > 0 && ageMs > retentionDays * 24 * 60 * 60 * 1000
    if (!exceedsCount && !exceedsAge) continue
    await removeBackupFileSet(join(input.directory, archive.name))
    removed.push(archive.name)
  }

  const partialPrefix = `.${input.database}-`
  for (const entry of entries) {
    if (
      !entry.isFile() ||
      !entry.name.startsWith(partialPrefix) ||
      !entry.name.includes('.partial-')
    ) {
      continue
    }
    const path = join(input.directory, entry.name)
    const details = await stat(path)
    if (now.getTime() - details.mtimeMs > STALE_PARTIAL_MS) {
      await rm(path, { force: true })
    }
  }
  return removed
}

export async function writeBackupArtifact(input: {
  outputPath: string
  payload: Buffer
  passphrase: string
  source: BackupSource
  now?: Date
  transport?: BackupMode
  pgDumpVersion?: string
}): Promise<{ archivePath: string; manifestPath: string; manifest: BackupManifest }> {
  const streamed = await writeEncryptedBackupStream({
    outputPath: input.outputPath,
    passphrase: input.passphrase,
    source: { container: input.source.container, database: input.source.database },
    now: input.now,
    writePayload: async (sink) => {
      await sink(input.payload)
    }
  })
  const manifest: BackupManifest = {
    version: 1,
    createdAt: streamed.header.createdAt,
    archiveBytes: streamed.archiveBytes,
    archiveSha256: streamed.sha256,
    encryption: 'aes-256-gcm',
    pgDumpFormat: 'custom',
    source: streamed.header.source,
    transport: input.transport ?? 'docker',
    ...(input.pgDumpVersion ? { pgDumpVersion: input.pgDumpVersion } : {})
  }
  try {
    const manifestPath = await writeBackupMetadata(streamed.archivePath, manifest, streamed.sha256)
    return { archivePath: streamed.archivePath, manifestPath, manifest }
  } catch (error) {
    await removeBackupFileSet(streamed.archivePath).catch(() => undefined)
    throw error
  }
}

export async function restoreDatabase(input: {
  container: string
  user: string
  database: string
  payload: Buffer
}): Promise<void> {
  await runDocker(
    input.container,
    [
      'pg_restore',
      '--no-owner',
      '--no-privileges',
      '--exit-on-error',
      '--username',
      input.user,
      '--dbname',
      input.database
    ],
    input.payload
  )
}

async function psql(
  container: string,
  user: string,
  database: string,
  sql: string
): Promise<string> {
  const output = await runDocker(container, [
    'psql',
    '--no-psqlrc',
    '--no-align',
    '--tuples-only',
    '--set',
    'ON_ERROR_STOP=1',
    '--username',
    user,
    '--dbname',
    database,
    '--command',
    sql
  ])
  return output.toString('utf8')
}

async function createDatabase(container: string, user: string, database: string): Promise<void> {
  await psql(container, user, 'postgres', `CREATE DATABASE ${safeSqlIdentifier(database)}`)
}

async function dropDatabase(container: string, user: string, database: string): Promise<void> {
  const identifier = safeSqlIdentifier(database)
  const literal = database.replaceAll("'", "''")
  await psql(
    container,
    user,
    'postgres',
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${literal}' AND pid <> pg_backend_pid()`
  )
  await psql(container, user, 'postgres', `DROP DATABASE IF EXISTS ${identifier}`)
}

function parseArgs(argv: string[]): Map<string, string> {
  const result = new Map<string, string>()
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token?.startsWith('--')) continue
    const key = token.slice(2)
    const next = argv[index + 1]
    if (next && !next.startsWith('--')) {
      result.set(key, next)
      index += 1
    } else {
      result.set(key, 'true')
    }
  }
  return result
}

function requiredArg(args: Map<string, string>, key: string, envKey: string): string {
  const value = args.get(key) ?? process.env[envKey]
  if (!value) throw new Error(`Missing required option --${key} or ${envKey}.`)
  return value
}

function optionalArg(
  args: Map<string, string>,
  key: string,
  envKey: string,
  fallback: string
): string {
  return args.get(key) ?? process.env[envKey] ?? fallback
}

function defaultArchivePath(output: string, database: string, now = new Date()): string {
  const stamp = now.toISOString().replaceAll(':', '-').replaceAll('.', '-')
  const suffix = randomBytes(4).toString('hex')
  if (extname(output) === '.soma-pgbackup') return resolve(output)
  return resolve(output, `${database}-${stamp}-${suffix}.soma-pgbackup`)
}

interface BackupStatusFile {
  version: 1
  status: 'passed' | 'failed'
  startedAt: string
  finishedAt: string
  durationMs: number
  mode: BackupMode
  database: string
  outputDirectory: string
  archivePath?: string
  manifestPath?: string
  archiveBytes?: number
  archiveSha256?: string
  pgDumpVersion?: string
  retentionRemoved?: string[]
  error?: string
}

async function writeBackupStatus(outputDirectory: string, status: BackupStatusFile): Promise<void> {
  await mkdir(outputDirectory, { recursive: true })
  await writeTextAtomic(
    join(outputDirectory, BACKUP_STATUS_FILE),
    `${JSON.stringify(status, null, 2)}\n`
  )
}

async function runBackup(args: Map<string, string>): Promise<void> {
  const mode = parseBackupMode(optionalArg(args, 'mode', 'SOMA_BACKUP_MODE', 'docker'))
  const output = optionalArg(args, 'output', 'SOMA_BACKUP_OUTPUT', 'backups/postgres')
  const retentionCount = parseNonNegativeInteger(
    args.get('retention-count') ?? process.env.SOMA_BACKUP_RETENTION_COUNT,
    DEFAULT_RETENTION_COUNT,
    'Backup retention count'
  )
  const retentionDays = parseNonNegativeInteger(
    args.get('retention-days') ?? process.env.SOMA_BACKUP_RETENTION_DAYS,
    DEFAULT_RETENTION_DAYS,
    'Backup retention days'
  )
  if (retentionCount < 1) throw new Error('Backup retention count must be at least 1.')
  const passphraseFile = requiredArg(args, 'passphrase-file', 'SOMA_BACKUP_PASSPHRASE_FILE')
  const startedAt = new Date()
  let database = optionalArg(args, 'database', 'SOMA_BACKUP_DATABASE', 'soma_ops')
  let user = optionalArg(args, 'user', 'SOMA_BACKUP_USER', 'soma')
  let container = optionalArg(args, 'container', 'SOMA_BACKUP_CONTAINER', 'soma-ops-postgres-1')
  let databaseUrl: string | undefined

  if (mode === 'direct') {
    databaseUrl = process.env.DATABASE_URL
    const connection = connectionFromDatabaseUrl(databaseUrl ?? '')
    database = connection.database
    user = connection.user
    container = 'direct'
  }

  const source = { container, database, user }
  const archivePath = defaultArchivePath(output, database, startedAt)
  const outputLockDirectory = dirname(archivePath)
  const statusBase = {
    version: 1 as const,
    mode,
    database,
    outputDirectory: outputLockDirectory
  }
  let publishedArchivePath: string | null = null
  let lock: BackupLock | null = null

  await mkdir(outputLockDirectory, { recursive: true })
  try {
    const passphrase = await readPassphraseFile(passphraseFile)
    lock = await acquireBackupLock(outputLockDirectory, startedAt)
    const streamed = await writeEncryptedBackupStream({
      outputPath: archivePath,
      passphrase,
      source: { container: source.container, database: source.database },
      now: startedAt,
      writePayload: (sink) =>
        streamPgDump({
          mode,
          source,
          databaseUrl,
          sink,
          maxPayloadBytes: parseNonNegativeInteger(
            process.env.SOMA_BACKUP_MAX_PAYLOAD_BYTES,
            DEFAULT_MAX_STREAM_BYTES,
            'Backup payload limit'
          )
        }).then(() => undefined)
    })
    publishedArchivePath = streamed.archivePath
    const pgDumpVersionValue = await pgDumpVersionForMode({ mode, source })
    const manifest: BackupManifest = {
      version: 1,
      createdAt: streamed.header.createdAt,
      archiveBytes: streamed.archiveBytes,
      archiveSha256: streamed.sha256,
      encryption: 'aes-256-gcm',
      pgDumpFormat: 'custom',
      source: streamed.header.source,
      transport: mode,
      pgDumpVersion: pgDumpVersionValue
    }
    const manifestPath = await writeBackupMetadata(streamed.archivePath, manifest, streamed.sha256)
    const retentionRemoved = await pruneBackupArchives({
      directory: outputLockDirectory,
      database,
      retentionCount,
      retentionDays,
      now: new Date(),
      protectPath: streamed.archivePath
    })
    const finishedAt = new Date()
    await writeBackupStatus(outputLockDirectory, {
      ...statusBase,
      status: 'passed',
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      archivePath: streamed.archivePath,
      manifestPath,
      archiveBytes: streamed.archiveBytes,
      archiveSha256: streamed.sha256,
      pgDumpVersion: pgDumpVersionValue,
      retentionRemoved
    })
    process.stdout.write(
      `${JSON.stringify({
        event: 'postgres_backup_complete',
        mode,
        archivePath: streamed.archivePath,
        manifestPath,
        archiveBytes: streamed.archiveBytes,
        archiveSha256: streamed.sha256,
        pgDumpVersion: pgDumpVersionValue,
        retentionRemoved
      })}\n`
    )
  } catch (error) {
    if (publishedArchivePath) {
      await removeBackupFileSet(publishedArchivePath).catch(() => undefined)
    }
    const finishedAt = new Date()
    await writeBackupStatus(outputLockDirectory, {
      ...statusBase,
      status: 'failed',
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      error: safeErrorMessage(error)
    }).catch(() => undefined)
    throw error
  } finally {
    await lock?.release()
  }
}

async function runDrill(args: Map<string, string>): Promise<void> {
  const container = optionalArg(
    args,
    'container',
    'SOMA_BACKUP_CONTAINER',
    'soma-ops-test-postgres'
  )
  const user = optionalArg(args, 'user', 'SOMA_BACKUP_USER', 'soma')
  const passphraseFile = args.get('passphrase-file') ?? process.env.SOMA_BACKUP_PASSPHRASE_FILE
  const passphrase = passphraseFile
    ? await readPassphraseFile(passphraseFile)
    : randomBytes(32).toString('base64url')
  const now = new Date()
  const stamp = now.toISOString().replaceAll(':', '-').replaceAll('.', '-').toLowerCase()
  const suffix = randomBytes(4).toString('hex')
  const sourceDatabase = `soma_ops_backup_source_${suffix}`
  const targetDatabase = `soma_ops_backup_restore_${suffix}`
  const archivePath = join(resolve('backups/drills'), `${stamp}-${suffix}.soma-pgbackup`)
  const keepArchive = args.get('keep-archive') === 'true'
  const reportPath = args.get('report') ? resolve(args.get('report') as string) : null
  const startedAt = new Date().toISOString()
  let archiveSha256 = ''
  let archiveBytes = 0

  try {
    await createDatabase(container, user, sourceDatabase)
    await psql(
      container,
      user,
      sourceDatabase,
      `CREATE TABLE backup_drill_marker (
         id integer PRIMARY KEY,
         label text NOT NULL,
         payload jsonb NOT NULL
       );
       INSERT INTO backup_drill_marker (id, label, payload)
       SELECT i, 'row-' || i, jsonb_build_object('id', i, 'sha', md5(i::text))
       FROM generate_series(1, 1000) AS i;`
    )
    const payload = await dumpDatabase({ container, database: sourceDatabase, user })
    const artifact = await writeBackupArtifact({
      outputPath: archivePath,
      payload,
      passphrase,
      source: { container, database: sourceDatabase, user }
    })
    archiveSha256 = artifact.manifest.archiveSha256
    archiveBytes = artifact.manifest.archiveBytes
    const readBack = await readFile(artifact.archivePath)
    const readBackSha256 = createHash('sha256').update(readBack).digest('hex')
    if (readBackSha256 !== archiveSha256) {
      throw new Error('Backup file hash changed between write and restore drill read-back.')
    }
    await createDatabase(container, user, targetDatabase)
    await restoreDatabase({
      container,
      user,
      database: targetDatabase,
      payload: decryptBackup({ archive: readBack, passphrase })
    })
    const verification = (
      await psql(
        container,
        user,
        targetDatabase,
        "SELECT count(*) || '|' || min(id) || '|' || max(id) || '|' || count(DISTINCT label) FROM backup_drill_marker"
      )
    ).trim()
    if (verification !== '1000|1|1000|1000') {
      throw new Error(`Restore verification returned unexpected result: ${verification}`)
    }
    const report = {
      version: 1,
      status: 'passed',
      evidenceBoundary:
        'Local Docker PostgreSQL drill only. No production deployment, off-host copy, WAL archive, or PITR was proven.',
      startedAt,
      finishedAt: new Date().toISOString(),
      container,
      sourceDatabase,
      targetDatabase,
      archiveSha256,
      archiveBytes,
      pgDumpVersion: await pgDumpVersion(container),
      verification: {
        rows: 1000,
        minId: 1,
        maxId: 1000,
        distinctLabels: 1000
      }
    }
    if (reportPath) {
      await mkdir(dirname(reportPath), { recursive: true })
      await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 })
    }
    process.stdout.write(
      `${JSON.stringify({ event: 'postgres_backup_restore_drill', ...report })}\n`
    )
  } finally {
    await dropDatabase(container, user, targetDatabase).catch(() => undefined)
    await dropDatabase(container, user, sourceDatabase).catch(() => undefined)
    if (!keepArchive) {
      await rm(archivePath, { force: true })
      await rm(`${archivePath}.sha256`, { force: true })
      await rm(`${archivePath}.manifest.json`, { force: true })
    }
  }
}

async function loadVerifiedBackup(
  archivePath: string,
  passphrase: string
): Promise<{
  archive: Buffer
  manifest: Partial<BackupManifest>
  decrypted: Buffer
  digest: string
}> {
  const manifestPath = `${archivePath}.manifest.json`
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Partial<BackupManifest>
  const archive = await readFile(archivePath)
  const digest = createHash('sha256').update(archive).digest('hex')
  if (manifest.archiveSha256 !== digest) {
    throw new Error('Backup archive SHA-256 does not match its manifest.')
  }
  if (manifest.archiveBytes !== archive.length) {
    throw new Error('Backup archive byte count does not match its manifest.')
  }
  const digestFile = (await readFile(`${archivePath}.sha256`, 'utf8')).trim().split(/\s+/, 1)[0]
  if (digestFile !== digest) {
    throw new Error('Backup archive SHA-256 does not match its sidecar file.')
  }
  const decrypted = decryptBackup({ archive, passphrase })
  return { archive, manifest, decrypted, digest }
}

async function runVerify(args: Map<string, string>): Promise<void> {
  const archivePath = resolve(requiredArg(args, 'archive', 'SOMA_BACKUP_ARCHIVE'))
  const passphraseFile = requiredArg(args, 'passphrase-file', 'SOMA_BACKUP_PASSPHRASE_FILE')
  const passphrase = await readPassphraseFile(passphraseFile)
  const { archive, manifest, decrypted, digest } = await loadVerifiedBackup(archivePath, passphrase)
  process.stdout.write(
    `${JSON.stringify({
      event: 'postgres_backup_verify',
      status: 'passed',
      archivePath,
      archiveBytes: archive.length,
      archiveSha256: digest,
      decryptedBytes: decrypted.length,
      createdAt: manifest.createdAt
    })}\n`
  )
}

async function dropDirectDatabase(connection: DirectConnection, database: string): Promise<void> {
  const literal = database.replaceAll("'", "''")
  await psqlDirect(
    connection,
    'postgres',
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${literal}' AND pid <> pg_backend_pid()`
  )
  await psqlDirect(connection, 'postgres', `DROP DATABASE IF EXISTS ${safeSqlIdentifier(database)}`)
}

async function runRestoreVerify(args: Map<string, string>): Promise<void> {
  const archivePath = resolve(requiredArg(args, 'archive', 'SOMA_BACKUP_ARCHIVE'))
  const passphraseFile = requiredArg(args, 'passphrase-file', 'SOMA_BACKUP_PASSPHRASE_FILE')
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is required for restore verification.')
  const passphrase = await readPassphraseFile(passphraseFile)
  const connection = connectionFromDatabaseUrl(databaseUrl)
  const targetDatabase = `soma_ops_restore_verify_${randomBytes(6).toString('hex')}`
  const startedAt = new Date()
  let created = false
  try {
    const { archive, manifest, decrypted, digest } = await loadVerifiedBackup(
      archivePath,
      passphrase
    )
    const sourceTables = (
      await psqlDirect(
        connection,
        connection.database,
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      )
    ).trim()
    await psqlDirect(connection, 'postgres', `CREATE DATABASE ${safeSqlIdentifier(targetDatabase)}`)
    created = true
    await restoreDirect(connection, targetDatabase, decrypted)
    const targetTables = (
      await psqlDirect(
        connection,
        targetDatabase,
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      )
    ).trim()
    if (Number(sourceTables) !== Number(targetTables)) {
      throw new Error(
        `Restored database has ${targetTables} public tables; source has ${sourceTables}.`
      )
    }
    await dropDirectDatabase(connection, targetDatabase)
    created = false
    const remaining = (
      await psqlDirect(
        connection,
        'postgres',
        `SELECT count(*) FROM pg_database WHERE datname = '${targetDatabase}'`
      )
    ).trim()
    if (remaining !== '0') {
      throw new Error('Temporary restore database was not removed.')
    }
    const finishedAt = new Date()
    process.stdout.write(
      `${JSON.stringify({
        event: 'postgres_backup_restore_verify',
        status: 'passed',
        evidenceBoundary:
          'Real encrypted backup restored into a temporary database on the same PostgreSQL server. This proves backup readability and schema restore, not off-host disaster recovery, WAL archive, or PITR.',
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        archivePath,
        archiveBytes: archive.length,
        archiveSha256: digest,
        createdAt: manifest.createdAt,
        sourceDatabase: connection.database,
        targetDatabase,
        publicTables: Number(targetTables),
        cleanup: 'passed'
      })}\n`
    )
  } finally {
    if (created) {
      await dropDirectDatabase(connection, targetDatabase).catch((error: unknown) => {
        process.stderr.write(
          `${JSON.stringify({
            event: 'postgres_backup_restore_cleanup_failed',
            targetDatabase,
            message: safeErrorMessage(error)
          })}\n`
        )
      })
    }
  }
}

async function runCheck(args: Map<string, string>): Promise<void> {
  const output = optionalArg(args, 'output', 'SOMA_BACKUP_OUTPUT', 'backups/postgres')
  const outputDirectory =
    extname(output) === '.soma-pgbackup' ? dirname(resolve(output)) : resolve(output)
  const maxAgeHours = parseNonNegativeInteger(
    args.get('max-age-hours') ?? process.env.SOMA_BACKUP_MAX_AGE_HOURS,
    36,
    'Backup maximum age hours'
  )
  if (maxAgeHours < 1) throw new Error('Backup maximum age hours must be at least 1.')
  const statusPath = join(outputDirectory, BACKUP_STATUS_FILE)
  const status = JSON.parse(await readFile(statusPath, 'utf8')) as Partial<BackupStatusFile>
  if (status.status !== 'passed') {
    throw new Error(`Latest backup status is ${status.status ?? 'unknown'}.`)
  }
  if (!status.archivePath || !status.archiveSha256) {
    throw new Error('Latest backup status is incomplete.')
  }
  const finishedAt = Date.parse(status.finishedAt ?? '')
  if (!Number.isFinite(finishedAt)) {
    throw new Error('Latest backup status has an invalid finish time.')
  }
  const ageHours = (Date.now() - finishedAt) / (60 * 60 * 1000)
  if (ageHours < -0.1) {
    throw new Error('Latest backup finish time is in the future.')
  }
  if (ageHours > maxAgeHours) {
    throw new Error(`Latest successful backup is ${ageHours.toFixed(1)} hours old.`)
  }
  const archive = await stat(status.archivePath)
  if (!archive.isFile() || archive.size === 0) {
    throw new Error('Latest backup archive is missing or empty.')
  }
  if (archive.size !== status.archiveBytes) {
    throw new Error('Latest backup archive byte count no longer matches its status record.')
  }
  process.stdout.write(
    `${JSON.stringify({
      event: 'postgres_backup_health',
      status: 'passed',
      ageHours: Number(ageHours.toFixed(3)),
      maxAgeHours,
      archivePath: status.archivePath,
      archiveBytes: status.archiveBytes,
      archiveSha256: status.archiveSha256,
      finishedAt: status.finishedAt
    })}\n`
  )
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const action = args.get('action') ?? 'backup'
  if (action === 'backup') {
    await runBackup(args)
    return
  }
  if (action === 'drill') {
    await runDrill(args)
    return
  }
  if (action === 'verify') {
    await runVerify(args)
    return
  }
  if (action === 'restore-verify') {
    await runRestoreVerify(args)
    return
  }
  if (action === 'check') {
    await runCheck(args)
    return
  }
  throw new Error(`Unsupported action: ${action}`)
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (invokedPath.endsWith('postgres-backup.ts') || invokedPath.endsWith('postgres-backup.js')) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `${JSON.stringify({ event: 'postgres_backup_failed', message: safeErrorMessage(error) })}\n`
    )
    process.exitCode = 1
  })
}
