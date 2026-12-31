import { randomUUID } from 'node:crypto'
import type { OpsAlertingConfig } from '../config.js'
import {
  assessAlertResponse,
  buildAlertPayload,
  detectAlertProvider,
  type OpsAlertProvider
} from './alert-payload.js'

export type OpsAlertSeverity = 'info' | 'warning' | 'critical'

export interface OpsAlertEvent {
  incidentId: string
  event: 'firing' | 'recovered'
  severity: OpsAlertSeverity
  title: string
  message: string
  details?: Record<string, unknown>
}

export interface OpsAlertDelivery {
  routeId: string
  provider: OpsAlertProvider
  delivered: boolean
  status?: number
  providerCode?: number
  providerMessage?: string
  latencyMs: number
  errorName?: string
}

export interface OpsAlertDispatchResult {
  eventId: string
  /** True only when every configured route accepted the alert. */
  delivered: boolean
  anyDelivered: boolean
  allDelivered: boolean
  deliveries: OpsAlertDelivery[]
}

type FetchLike = typeof fetch

export class OpsAlertingService {
  constructor(
    private readonly config: OpsAlertingConfig | null,
    private readonly fetcher: FetchLike = fetch
  ) {}

  isConfigured(): boolean {
    return this.config !== null
  }

  async send(event: OpsAlertEvent): Promise<OpsAlertDispatchResult> {
    const eventId = randomUUID()
    if (!this.config) {
      return { eventId, delivered: false, anyDelivered: false, allDelivered: false, deliveries: [] }
    }

    const sentAt = new Date().toISOString()
    const deliveries = await Promise.all(
      this.config.routes.map(async (route): Promise<OpsAlertDelivery> => {
        const startedAt = Date.now()
        const provider = detectAlertProvider(route.host)
        try {
          const payload = buildAlertPayload(provider, { eventId, sentAt, ...event })
          const response = await this.fetcher(route.url, {
            method: 'POST',
            headers: { 'content-type': payload.contentType },
            body: payload.body,
            signal: AbortSignal.timeout(this.config!.timeoutMs)
          })
          const assessment = await assessAlertResponse(provider, response)
          return {
            routeId: route.id,
            provider,
            delivered: assessment.accepted,
            status: response.status,
            providerCode: assessment.providerCode,
            providerMessage: assessment.providerMessage,
            latencyMs: Date.now() - startedAt
          }
        } catch (error) {
          return {
            routeId: route.id,
            provider,
            delivered: false,
            latencyMs: Date.now() - startedAt,
            errorName: error instanceof Error ? error.name : 'Error'
          }
        }
      })
    )

    const anyDelivered = deliveries.some((delivery) => delivery.delivered)
    const allDelivered = deliveries.every((delivery) => delivery.delivered)
    return { eventId, delivered: allDelivered, anyDelivered, allDelivered, deliveries }
  }
}

export interface OpsHealthMonitorOptions {
  check: () => Promise<void>
  alert: (event: OpsAlertEvent) => Promise<OpsAlertDispatchResult>
  onError?: (error: unknown) => void
  intervalMs: number
  failureThreshold: number
  repeatMs: number
  now?: () => number
}

export interface OpsHealthMonitorState {
  consecutiveFailures: number
  consecutiveSuccesses: number
  firing: boolean
  lastAlertedAt: number | null
}

export class OpsHealthMonitor {
  private timer: NodeJS.Timeout | null = null
  private running = false
  private consecutiveFailures = 0
  private consecutiveSuccesses = 0
  private firing = false
  private lastAlertedAt: number | null = null
  private readonly now: () => number

  constructor(private readonly options: OpsHealthMonitorOptions) {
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

  getState(): OpsHealthMonitorState {
    return {
      consecutiveFailures: this.consecutiveFailures,
      consecutiveSuccesses: this.consecutiveSuccesses,
      firing: this.firing,
      lastAlertedAt: this.lastAlertedAt
    }
  }

  async tick(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      try {
        await this.options.check()
        this.consecutiveFailures = 0
        this.consecutiveSuccesses += 1
        if (this.firing && this.consecutiveSuccesses >= this.options.failureThreshold) {
          const result = await this.options.alert({
            incidentId: 'soma-ops-health',
            event: 'recovered',
            severity: 'info',
            title: 'Soma Ops health recovered',
            message: 'The Ops database health check recovered after consecutive successful probes.'
          })
          if (result.delivered) {
            this.firing = false
            this.lastAlertedAt = null
          }
        }
      } catch (error) {
        this.consecutiveSuccesses = 0
        this.consecutiveFailures += 1
        if (this.consecutiveFailures < this.options.failureThreshold) return
        const now = this.now()
        const suppressed =
          this.firing &&
          this.lastAlertedAt !== null &&
          now - this.lastAlertedAt < this.options.repeatMs
        if (suppressed) return

        const wasFiring = this.firing
        this.firing = true
        const result = await this.options.alert({
          incidentId: 'soma-ops-health',
          event: 'firing',
          severity: 'critical',
          title: wasFiring ? 'Soma Ops remains unhealthy' : 'Soma Ops health check failed',
          message: 'The Ops database health check failed after consecutive probes.',
          details: {
            consecutiveFailures: this.consecutiveFailures,
            errorName: error instanceof Error ? error.name : 'Error'
          }
        })
        if (result.delivered) this.lastAlertedAt = now
      }
    } finally {
      this.running = false
    }
  }
}
