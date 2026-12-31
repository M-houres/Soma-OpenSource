import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createLogger, errorLogFields } from '@aipoch/diagnostics/node'

import { compareVersions } from '../../shared/update'

const log = createLogger('desktop-health')
const HEALTH_DIRECTORY = 'desktop-health'
const INSTALLATION_FILE = 'installation-id'
const QUEUE_FILE = 'pending-events.json'
const PENDING_UPDATE_FILE = 'pending-update.json'
const MAX_PENDING_EVENTS = 200
const MAX_EVENTS_PER_FLUSH = 20

type StartupOutcome = 'ready' | 'failed'
type HealthEventKind =
  | 'startup-ready'
  | 'startup-failed'
  | 'update-install-started'
  | 'update-install-confirmed'
  | 'update-install-failed'
type Platform = 'win32' | 'darwin' | 'linux'
type Architecture = 'x64' | 'arm64' | 'ia32'

type PendingHealthEvent = {
  schema: 1
  installationId: string
  attemptId: string
  eventKind: HealthEventKind
  appVersion: string
  fromVersion?: string
  toVersion?: string
  errorCode?: string
  platform: Platform
  arch: Architecture
}

type PendingUpdate = {
  schema: 1
  attemptId: string
  fromVersion: string
  toVersion: string
  startedAt: string
}

type DesktopHealthReporter = {
  installationId: string
  reportStartup: (outcome: StartupOutcome, errorCode?: string) => void
  recordUpdateInstallStarted: (input: { fromVersion: string; toVersion: string }) => void
  flush: () => Promise<void>
}

type ReporterOptions = {
  configRoot: string
  appVersion: string
  platform: NodeJS.Platform
  arch: string
  endpoint: string
  fetchImpl?: typeof fetch
  now?: () => Date
  randomId?: () => string
}

const supportedPlatform = (platform: NodeJS.Platform): platform is Platform =>
  platform === 'win32' || platform === 'darwin' || platform === 'linux'

const supportedArch = (arch: string): arch is Architecture =>
  arch === 'x64' || arch === 'arm64' || arch === 'ia32'

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value)

const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown
  } catch {
    return undefined
  }
}

const writeJson = (path: string, value: unknown): void => {
  const temporary = `${path}.${randomUUID()}.tmp`
  writeFileSync(temporary, `${JSON.stringify(value)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
    flag: 'wx'
  })
  try {
    renameSync(temporary, path)
  } catch {
    rmSync(path, { force: true })
    renameSync(temporary, path)
  }
}

const readPendingUpdate = (path: string): PendingUpdate | undefined => {
  const value = readJson(path)
  if (!value || typeof value !== 'object') return undefined
  const record = value as Partial<PendingUpdate>
  return record.schema === 1 &&
    isUuid(record.attemptId) &&
    typeof record.fromVersion === 'string' &&
    typeof record.toVersion === 'string' &&
    typeof record.startedAt === 'string'
    ? {
        schema: 1,
        attemptId: record.attemptId,
        fromVersion: record.fromVersion,
        toVersion: record.toVersion,
        startedAt: record.startedAt
      }
    : undefined
}

const createDesktopHealthReporter = (options: ReporterOptions): DesktopHealthReporter => {
  const directory = join(options.configRoot, HEALTH_DIRECTORY)
  const installationPath = join(directory, INSTALLATION_FILE)
  const queuePath = join(directory, QUEUE_FILE)
  const pendingUpdatePath = join(directory, PENDING_UPDATE_FILE)
  const now = options.now ?? (() => new Date())
  const randomId = options.randomId ?? randomUUID
  const fetcher = options.fetchImpl ?? fetch
  const platform = supportedPlatform(options.platform) ? options.platform : 'win32'
  const arch = supportedArch(options.arch) ? options.arch : 'x64'

  mkdirSync(directory, { recursive: true, mode: 0o700 })
  let installationId = existsSync(installationPath)
    ? readFileSync(installationPath, 'utf8').trim()
    : ''
  if (!isUuid(installationId)) {
    installationId = randomId()
    writeFileSync(installationPath, `${installationId}\n`, { encoding: 'utf8', mode: 0o600 })
  }

  const readQueue = (): PendingHealthEvent[] => {
    const value = readJson(queuePath)
    return Array.isArray(value)
      ? value.filter((event): event is PendingHealthEvent =>
          Boolean(
            event &&
            typeof event === 'object' &&
            (event as PendingHealthEvent).schema === 1 &&
            isUuid((event as PendingHealthEvent).installationId) &&
            isUuid((event as PendingHealthEvent).attemptId) &&
            typeof (event as PendingHealthEvent).eventKind === 'string'
          )
        )
      : []
  }

  let queue = readQueue()
  let startupTerminal = false
  let flushPromise: Promise<void> | undefined

  const enqueue = (event: PendingHealthEvent): void => {
    queue.push(event)
    if (queue.length > MAX_PENDING_EVENTS) queue = queue.slice(-MAX_PENDING_EVENTS)
    try {
      writeJson(queuePath, queue)
    } catch (error) {
      log.warn('desktop health event could not be queued', errorLogFields(error))
    }
  }

  const eventFor = (
    eventKind: HealthEventKind,
    attemptId: string,
    extra: Partial<Pick<PendingHealthEvent, 'fromVersion' | 'toVersion' | 'errorCode'>> = {}
  ): PendingHealthEvent => ({
    schema: 1,
    installationId,
    attemptId,
    eventKind,
    appVersion: options.appVersion,
    platform,
    arch,
    ...extra
  })

  // If this process is the first launch after an installer handoff, convert the durable intent into
  // one terminal receipt. An unchanged version means the installer did not replace the app.
  const pendingUpdate = readPendingUpdate(pendingUpdatePath)
  if (pendingUpdate) {
    const reachedTarget = compareVersions(options.appVersion, pendingUpdate.toVersion) >= 0
    enqueue(
      eventFor(
        reachedTarget ? 'update-install-confirmed' : 'update-install-failed',
        pendingUpdate.attemptId,
        {
          fromVersion: pendingUpdate.fromVersion,
          toVersion: pendingUpdate.toVersion,
          ...(reachedTarget ? {} : { errorCode: 'version-unchanged' })
        }
      )
    )
    rmSync(pendingUpdatePath, { force: true })
  }

  const runFlush = async (): Promise<void> => {
    if (queue.length === 0) return
    let sent = 0
    while (queue.length > 0 && sent < MAX_EVENTS_PER_FLUSH) {
      const event = queue[0]!
      try {
        const response = await fetcher(options.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            installationId: event.installationId,
            attemptId: event.attemptId,
            eventKind: event.eventKind,
            appVersion: event.appVersion,
            ...(event.fromVersion ? { fromVersion: event.fromVersion } : {}),
            ...(event.toVersion ? { toVersion: event.toVersion } : {}),
            ...(event.errorCode ? { errorCode: event.errorCode } : {}),
            platform: event.platform,
            arch: event.arch
          }),
          signal: AbortSignal.timeout(5_000)
        })
        if (!response.ok && response.status !== 409) {
          if (response.status < 400 || response.status >= 500 || response.status === 429) return
          // A malformed receipt must not block every later receipt in the queue.
          log.warn('desktop health event was rejected', { status: response.status })
        }
      } catch (error) {
        log.warn('desktop health event delivery deferred', errorLogFields(error))
        return
      }
      queue.shift()
      sent += 1
      try {
        writeJson(queuePath, queue)
      } catch (error) {
        log.warn('desktop health queue could not be updated', errorLogFields(error))
        return
      }
    }
  }

  const flush = (): Promise<void> => {
    flushPromise ??= runFlush().finally(() => {
      flushPromise = undefined
    })
    return flushPromise
  }

  return {
    installationId,
    reportStartup: (outcome, errorCode) => {
      if (startupTerminal) return
      startupTerminal = true
      enqueue(
        eventFor(
          outcome === 'ready' ? 'startup-ready' : 'startup-failed',
          randomId(),
          outcome === 'failed' && errorCode ? { errorCode } : {}
        )
      )
      void flush()
    },
    recordUpdateInstallStarted: ({ fromVersion, toVersion }) => {
      const attemptId = randomId()
      try {
        const pending: PendingUpdate = {
          schema: 1,
          attemptId,
          fromVersion,
          toVersion,
          startedAt: now().toISOString()
        }
        writeJson(pendingUpdatePath, pending)
        enqueue(eventFor('update-install-started', attemptId, { fromVersion, toVersion }))
        void flush()
      } catch (error) {
        log.warn('update install receipt could not be recorded', errorLogFields(error))
      }
    },
    flush
  }
}

export { createDesktopHealthReporter }
export type { DesktopHealthReporter }
