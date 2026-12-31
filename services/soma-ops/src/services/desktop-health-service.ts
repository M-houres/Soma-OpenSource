import type pg from 'pg'

export type DesktopHealthEventKind =
  | 'startup-ready'
  | 'startup-failed'
  | 'update-install-started'
  | 'update-install-confirmed'
  | 'update-install-failed'

export type DesktopHealthEventInput = {
  installationId: string
  attemptId: string
  eventKind: DesktopHealthEventKind
  appVersion: string
  fromVersion?: string
  toVersion?: string
  errorCode?: string
  platform: 'win32' | 'darwin' | 'linux'
  arch: 'x64' | 'arm64' | 'ia32'
}

export type DesktopHealthConfig = {
  windowMs: number
  updateSettleMs: number
  alertIntervalMs: number
  minUpdateAttempts: number
  minStartupAttempts: number
  updateSuccessThresholdPercent: number
  startupFailureThresholdPercent: number
}

export type DesktopHealthMetrics = {
  generatedAt: string
  windowStart: string
  windowEnd: string
  update: {
    attempts: number
    confirmed: number
    failed: number
    pending: number
    successRatePercent: number | null
    minAttempts: number
    thresholdPercent: number
  }
  startup: {
    attempts: number
    ready: number
    failed: number
    failureRatePercent: number | null
    minAttempts: number
    thresholdPercent: number
  }
}

type Queryable = Pick<pg.Pool, 'query'>

const count = (value: unknown): number => Number(value ?? 0)
const percent = (numerator: number, denominator: number): number | null =>
  denominator === 0 ? null : Math.round((numerator / denominator) * 10_000) / 100

export class DesktopHealthService {
  constructor(
    private readonly pool: Queryable,
    private readonly config: DesktopHealthConfig,
    private readonly now: () => number = Date.now
  ) {}

  async record(event: DesktopHealthEventInput): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO desktop_health_events (
         installation_id, attempt_id, event_kind, app_version, from_version, to_version,
         error_code, platform, arch
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (installation_id, attempt_id, event_kind) DO NOTHING
       RETURNING id`,
      [
        event.installationId,
        event.attemptId,
        event.eventKind,
        event.appVersion,
        event.fromVersion ?? null,
        event.toVersion ?? null,
        event.errorCode ?? null,
        event.platform,
        event.arch
      ]
    )
    return result.rowCount === 1
  }

  async metrics(): Promise<DesktopHealthMetrics> {
    const nowMs = this.now()
    const windowEnd = new Date(nowMs)
    const windowStart = new Date(nowMs - this.config.windowMs)
    const settledBefore = new Date(nowMs - this.config.updateSettleMs)

    const [updateResult, startupResult] = await Promise.all([
      this.pool.query<{ attempts: string; confirmed: string; failed: string }>(
        `WITH started AS (
           SELECT installation_id, attempt_id
           FROM desktop_health_events
           WHERE event_kind = 'update-install-started'
             AND created_at >= $1
             AND created_at <= $2
         ), terminal AS (
           SELECT started.installation_id, started.attempt_id,
             bool_or(events.event_kind = 'update-install-confirmed') AS confirmed,
             bool_or(events.event_kind = 'update-install-failed') AS failed
           FROM started
           LEFT JOIN desktop_health_events events
             ON events.installation_id = started.installation_id
            AND events.attempt_id = started.attempt_id
            AND events.event_kind IN ('update-install-confirmed', 'update-install-failed')
           GROUP BY started.installation_id, started.attempt_id
         )
         SELECT
           count(*)::text AS attempts,
           count(*) FILTER (WHERE confirmed)::text AS confirmed,
           count(*) FILTER (WHERE failed AND NOT confirmed)::text AS failed
         FROM terminal`,
        [windowStart, settledBefore]
      ),
      this.pool.query<{ ready: string; failed: string }>(
        `SELECT
           count(*) FILTER (WHERE event_kind = 'startup-ready')::text AS ready,
           count(*) FILTER (WHERE event_kind = 'startup-failed')::text AS failed
         FROM desktop_health_events
         WHERE created_at >= $1 AND created_at <= $2
           AND event_kind IN ('startup-ready', 'startup-failed')`,
        [windowStart, windowEnd]
      )
    ])

    const updateAttempts = count(updateResult.rows[0]?.attempts)
    const updateConfirmed = count(updateResult.rows[0]?.confirmed)
    const updateFailed = count(updateResult.rows[0]?.failed)
    const startupReady = count(startupResult.rows[0]?.ready)
    const startupFailed = count(startupResult.rows[0]?.failed)
    const startupAttempts = startupReady + startupFailed

    return {
      generatedAt: windowEnd.toISOString(),
      windowStart: windowStart.toISOString(),
      windowEnd: windowEnd.toISOString(),
      update: {
        attempts: updateAttempts,
        confirmed: updateConfirmed,
        failed: updateFailed,
        pending: Math.max(0, updateAttempts - updateConfirmed - updateFailed),
        successRatePercent: percent(updateConfirmed, updateAttempts),
        minAttempts: this.config.minUpdateAttempts,
        thresholdPercent: this.config.updateSuccessThresholdPercent
      },
      startup: {
        attempts: startupAttempts,
        ready: startupReady,
        failed: startupFailed,
        failureRatePercent: percent(startupFailed, startupAttempts),
        minAttempts: this.config.minStartupAttempts,
        thresholdPercent: this.config.startupFailureThresholdPercent
      }
    }
  }

  async pruneExpired(batchSize = 2_000): Promise<number> {
    const result = await this.pool.query(
      `WITH expired AS (
         DELETE FROM desktop_health_events
         WHERE id IN (
           SELECT id FROM desktop_health_events
           WHERE created_at < now() - interval '90 days'
           ORDER BY created_at
           LIMIT $1
         )
         RETURNING 1
       )
       SELECT count(*)::text AS deleted FROM expired`,
      [batchSize]
    )
    return count(result.rows[0]?.deleted)
  }
}
