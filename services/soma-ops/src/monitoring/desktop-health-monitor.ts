import type { OpsAlertDispatchResult, OpsAlertEvent } from './ops-alerting.js'
import type { DesktopHealthMetrics } from '../services/desktop-health-service.js'

export type DesktopHealthMonitorProvider = {
  metrics(): Promise<DesktopHealthMetrics>
  pruneExpired?(): Promise<number>
}

type IncidentState = {
  firing: boolean
  lastAlertedAt: number | null
}

export class DesktopHealthMonitor {
  private timer: NodeJS.Timeout | null = null
  private running = false
  private lastPrunedAt = 0
  private readonly update: IncidentState = { firing: false, lastAlertedAt: null }
  private readonly startup: IncidentState = { firing: false, lastAlertedAt: null }
  private readonly now: () => number

  constructor(
    private readonly options: {
      provider: DesktopHealthMonitorProvider
      alert: (event: OpsAlertEvent) => Promise<OpsAlertDispatchResult>
      intervalMs: number
      repeatMs: number
      onError?: (error: unknown) => void
      now?: () => number
    }
  ) {
    this.now = options.now ?? Date.now
  }

  start(): void {
    if (this.timer) return
    const run = (): void => {
      void this.tick().catch((error: unknown) => this.options.onError?.(error))
    }
    run()
    this.timer = setInterval(run, this.options.intervalMs)
    this.timer.unref()
  }

  stop(): void {
    if (!this.timer) return
    clearInterval(this.timer)
    this.timer = null
  }

  async tick(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      const metrics = await this.options.provider.metrics()
      await this.evaluateUpdate(metrics)
      await this.evaluateStartup(metrics)

      const now = this.now()
      if (this.options.provider.pruneExpired && now - this.lastPrunedAt >= 60 * 60 * 1000) {
        this.lastPrunedAt = now
        await this.options.provider.pruneExpired()
      }
    } finally {
      this.running = false
    }
  }

  private async evaluateUpdate(metrics: DesktopHealthMetrics): Promise<void> {
    const sample = metrics.update
    // Insufficient volume is intentionally indeterminate: it may neither open nor close an incident.
    if (sample.attempts < sample.minAttempts) return
    const rate = sample.successRatePercent
    if (rate === null) return
    const bad = rate < sample.thresholdPercent
    const now = this.now()

    if (!bad) {
      if (!this.update.firing) return
      const result = await this.options.alert({
        incidentId: 'desktop-update-success',
        event: 'recovered',
        severity: 'info',
        title: 'Soma Desktop update success rate recovered',
        message: 'Desktop update installs are completing at or above the configured threshold.',
        details: { ...sample }
      })
      if (result.delivered) {
        this.update.firing = false
        this.update.lastAlertedAt = null
      }
      return
    }

    if (
      this.update.firing &&
      this.update.lastAlertedAt !== null &&
      now - this.update.lastAlertedAt < this.options.repeatMs
    )
      return

    const result = await this.options.alert({
      incidentId: 'desktop-update-success',
      event: 'firing',
      severity: 'critical',
      title: 'Soma Desktop update success rate is below threshold',
      message: 'Too few Desktop update attempts have reached the target version.',
      details: { ...sample }
    })
    this.update.firing = true
    if (result.delivered) this.update.lastAlertedAt = now
  }

  private async evaluateStartup(metrics: DesktopHealthMetrics): Promise<void> {
    const sample = metrics.startup
    if (sample.attempts < sample.minAttempts) return
    const rate = sample.failureRatePercent
    if (rate === null) return
    const bad = rate > sample.thresholdPercent
    const now = this.now()

    if (!bad) {
      if (!this.startup.firing) return
      const result = await this.options.alert({
        incidentId: 'desktop-startup-failure',
        event: 'recovered',
        severity: 'info',
        title: 'Soma Desktop startup failure rate recovered',
        message: 'Desktop startup failures are at or below the configured threshold.',
        details: { ...sample }
      })
      if (result.delivered) {
        this.startup.firing = false
        this.startup.lastAlertedAt = null
      }
      return
    }

    if (
      this.startup.firing &&
      this.startup.lastAlertedAt !== null &&
      now - this.startup.lastAlertedAt < this.options.repeatMs
    )
      return

    const result = await this.options.alert({
      incidentId: 'desktop-startup-failure',
      event: 'firing',
      severity: 'critical',
      title: 'Soma Desktop startup failure rate is above threshold',
      message: 'Too many Desktop launches are ending before the app becomes ready.',
      details: { ...sample }
    })
    this.startup.firing = true
    if (result.delivered) this.startup.lastAlertedAt = now
  }
}
