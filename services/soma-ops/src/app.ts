import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import Fastify, { type FastifyInstance } from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import type pg from 'pg'
import type { AppConfig } from './config.js'
import { withTransaction } from './db/transaction.js'
import { AppError, isZodError } from './lib/errors.js'
import type { PaymentProvider } from './providers/payment.js'
import type { SmsSender } from './providers/sms.js'
import {
  OpsAlertingService,
  OpsHealthMonitor,
  type OpsAlertDispatchResult
} from './monitoring/ops-alerting.js'
import { finalizeDueSomaAccountDeletions } from './services/account-lifecycle.js'
import { AdminAuthService } from './services/admin-auth-service.js'
import { AuthService } from './services/auth-service.js'
import { WechatLoginService } from './services/wechat-login-service.js'
import { CreditService } from './services/credit-service.js'
import { ModelUsageService } from './services/model-usage-service.js'
import { ModelGatewayService } from './services/model-gateway-service.js'
import { OrderService } from './services/order-service.js'
import { BillingReconciliationService } from './services/billing-reconciliation-service.js'
import { DesktopHealthService } from './services/desktop-health-service.js'
import { DesktopHealthMonitor } from './monitoring/desktop-health-monitor.js'
import {
  createSomaCasePackageStorage,
  type SomaCasePackageStorage
} from './services/case-package-storage.js'
import { registerHealthRoutes } from './routes/health.js'
import { registerDesktopHealthRoutes } from './routes/desktop-health.js'
import { registerAuthRoutes } from './routes/auth.js'
import { registerUserRoutes } from './routes/user.js'
import { registerAccountGrowthRoutes } from './routes/account-growth.js'
import { registerCatalogRoutes } from './routes/catalog.js'
import { registerOrderRoutes } from './routes/orders.js'
import { registerWebhookRoutes } from './routes/webhooks.js'
import { registerInternalRoutes } from './routes/internal.js'
import { registerModelGatewayRoutes } from './routes/model-gateway.js'
import { registerAdminRoutes } from './routes/admin.js'
import { registerConfigRoutes } from './routes/config.js'
import { registerSkillRevocationFeedRoutes } from './routes/skill-revocations.js'
import { registerConnectorCatalogFeedRoutes } from './routes/connector-catalog-feed.js'
import { registerSkillCatalogFeedRoutes } from './routes/skill-catalog-feed.js'
import {
  createSomaSkillRevocationService,
  type SkillRevocationService
} from './services/skill-revocation-service.js'
import {
  createSomaConnectorCatalogService,
  type ConnectorCatalogService
} from './services/connector-catalog-service.js'
import {
  createSomaSkillCatalogService,
  type SkillCatalogService
} from './services/skill-catalog-service.js'

export interface AppDependencies {
  config: AppConfig
  pool: pg.Pool
  smsSender: SmsSender
  paymentProvider: PaymentProvider
  closePoolOnShutdown?: boolean
}

export interface AppServices {
  authService: AuthService
  wechatLoginService: WechatLoginService | null
  adminAuthService: AdminAuthService
  creditService: CreditService
  modelUsageService: ModelUsageService
  modelGatewayService: ModelGatewayService
  orderService: OrderService
  billingReconciliationService: BillingReconciliationService
  desktopHealthService: DesktopHealthService
  casePackageStorage: SomaCasePackageStorage | null
  skillRevocationService: SkillRevocationService | null
  connectorCatalogService: ConnectorCatalogService | null
  skillCatalogService: SkillCatalogService | null
}

export async function buildApp(dependencies: AppDependencies): Promise<FastifyInstance> {
  const { config, pool, smsSender, paymentProvider } = dependencies
  const app = Fastify({
    routerOptions: { maxParamLength: 256 },
    logger:
      config.nodeEnv === 'test'
        ? false
        : {
            level: config.logLevel,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                "req.headers['x-internal-token']",
                "res.headers['set-cookie']",
                'req.body.code',
                'req.body.password',
                'req.body.token',
                'req.body.challengeToken',
                'req.query.code',
                'req.query.state',
                '*.code_hash',
                '*.token_hash',
                '*.password_hash',
                '*.mfa_secret_encrypted',
                '*.mfa_pending_secret_encrypted'
              ],
              censor: '[REDACTED]'
            }
          },
    trustProxy: config.trustProxy,
    bodyLimit: config.bodyLimitBytes,
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
    requestTimeout: 20_000
  })

  await app.register(cookie)
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'none'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'"],
        styleSrcAttr: ["'none'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"]
      }
    }
  })
  await app.register(rateLimit, {
    global: true,
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindow
  })

  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    const raw = typeof body === 'string' ? body : body.toString('utf8')
    request.rawBody = raw
    if (!raw.trim()) {
      done(null, undefined)
      return
    }
    try {
      done(null, JSON.parse(raw))
    } catch {
      done(new AppError(400, 'invalid_json', 'The request body is not valid JSON.'))
    }
  })

  for (const contentType of ['application/zip', 'application/octet-stream']) {
    app.addContentTypeParser(contentType, { parseAs: 'buffer' }, (_request, body, done) => {
      done(null, body)
    })
  }

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      const retryAfterSeconds = (error.details as { retryAfterSeconds?: unknown } | undefined)
        ?.retryAfterSeconds
      if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds)) {
        reply.header('retry-after', String(Math.max(1, Math.ceil(retryAfterSeconds))))
      }
      reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? null,
          requestId: request.id
        }
      })
      return
    }
    if (isZodError(error)) {
      reply.code(400).send({
        error: {
          code: 'validation_error',
          message: 'The request payload is invalid.',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message
          })),
          requestId: request.id
        }
      })
      return
    }
    if ((error as { statusCode?: unknown }).statusCode === 429) {
      reply.code(429).send({
        error: {
          code: 'rate_limited',
          message: 'Too many requests.',
          details: null,
          requestId: request.id
        }
      })
      return
    }
    if ((error as { statusCode?: unknown }).statusCode === 413) {
      reply.header('x-should-retry', 'false')
      reply.code(413).send({
        error: {
          code: 'payload_too_large',
          message: 'The request body is too large for this endpoint.',
          details: null,
          requestId: request.id
        }
      })
      return
    }
    request.log.error({ err: error }, 'unhandled request error')
    reply.code(500).send({
      error: {
        code: 'internal_error',
        message: 'An internal error occurred.',
        details: null,
        requestId: request.id
      }
    })
  })

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: {
        code: 'not_found',
        message: 'Route not found.',
        details: null,
        requestId: request.id
      }
    })
  })

  const alerting = new OpsAlertingService(config.alerting)
  const logAlertDispatch = async (
    event: Parameters<OpsAlertingService['send']>[0]
  ): Promise<OpsAlertDispatchResult> => {
    const result = await alerting.send(event)
    const logFields = {
      alertEvent: event.event,
      incidentId: event.incidentId,
      eventId: result.eventId,
      delivered: result.delivered,
      anyDelivered: result.anyDelivered,
      allDelivered: result.allDelivered,
      deliveries: result.deliveries
    }
    if (event.event === 'recovered') {
      app.log.info(logFields, 'ops alert dispatched')
    } else {
      app.log.error(logFields, 'ops alert dispatched')
    }
    return result
  }
  const creditService = new CreditService(pool)
  const desktopHealthService = new DesktopHealthService(pool, config.desktopHealth)
  const modelUsageService = new ModelUsageService(config, creditService, pool)
  const casePackageStorage = createSomaCasePackageStorage(config)
  const authService = new AuthService(pool, config, smsSender)
  const services: AppServices = {
    authService,
    wechatLoginService: config.wechatLogin
      ? new WechatLoginService(pool, config, authService)
      : null,
    adminAuthService: new AdminAuthService(pool, config),
    creditService,
    modelUsageService,
    modelGatewayService: new ModelGatewayService(pool, config, modelUsageService, app.log),
    orderService: new OrderService(pool, config, paymentProvider, casePackageStorage),
    billingReconciliationService: new BillingReconciliationService(pool, {
      alert: logAlertDispatch
    }),
    desktopHealthService,
    casePackageStorage,
    skillRevocationService: createSomaSkillRevocationService(config),
    connectorCatalogService: createSomaConnectorCatalogService(config),
    skillCatalogService: createSomaSkillCatalogService(config)
  }

  if (config.nodeEnv !== 'test' && alerting.isConfigured()) {
    const healthMonitor = new OpsHealthMonitor({
      check: async () => {
        await pool.query('SELECT 1')
      },
      alert: logAlertDispatch,
      onError: (error) => {
        app.log.error(
          { errorName: error instanceof Error ? error.name : 'Error' },
          'ops health monitor failed'
        )
      },
      intervalMs: config.alerting!.intervalMs,
      failureThreshold: config.alerting!.failureThreshold,
      repeatMs: config.alerting!.repeatMs
    })
    healthMonitor.start()
    app.addHook('onClose', async () => {
      healthMonitor.stop()
    })

    const desktopHealthMonitor = new DesktopHealthMonitor({
      provider: desktopHealthService,
      alert: logAlertDispatch,
      intervalMs: config.desktopHealth.alertIntervalMs,
      repeatMs: config.alerting!.repeatMs,
      onError: (error) => {
        app.log.error(
          { errorName: error instanceof Error ? error.name : 'Error' },
          'desktop health monitor failed'
        )
      }
    })
    desktopHealthMonitor.start()
    app.addHook('onClose', async () => {
      desktopHealthMonitor.stop()
    })
  }

  if (config.nodeEnv !== 'test') {
    let sweepInFlight = false
    const sweepTimer = setInterval(() => {
      if (sweepInFlight) return
      sweepInFlight = true
      void withTransaction(pool, (client) =>
        modelUsageService.expireStaleReservationsWithClient(client)
      )
        .then((result) => {
          if (result.expiredCount > 0 || result.reviewRequiredCount > 0) {
            app.log[result.reviewRequiredCount > 0 ? 'warn' : 'info'](
              {
                expiredCount: result.expiredCount,
                expiredPoints: result.expiredPoints,
                reviewRequiredCount: result.reviewRequiredCount,
                reviewRequiredPoints: result.reviewRequiredPoints
              },
              'expired stale model reservations'
            )
          }
        })
        .catch((error: unknown) => {
          app.log.error({ err: error }, 'model reservation expiry sweep failed')
        })
        .finally(() => {
          sweepInFlight = false
        })
    }, config.modelGatewaySweepIntervalMs)
    sweepTimer.unref()
    app.addHook('onClose', async () => {
      clearInterval(sweepTimer)
    })

    let settlementSweepInFlight = false
    let settlementBacklogFiring = false
    let lastSettlementBacklogAlertAt = 0
    const reportSettlementBacklog = async (): Promise<void> => {
      const backlog = await modelUsageService.pendingSettlementBacklog()
      if (backlog.stuck === 0) {
        if (!settlementBacklogFiring) return
        const result = await alerting.send({
          incidentId: 'soma-ops-pending-settlements',
          event: 'recovered',
          severity: 'info',
          title: 'Soma Ops pending settlements recovered',
          message: 'No model settlement has exceeded the retry threshold.'
        })
        settlementBacklogFiring = false
        lastSettlementBacklogAlertAt = 0
        app.log.info(
          { eventId: result.eventId, delivered: result.delivered },
          'pending settlement recovery alert dispatched'
        )
        return
      }

      const now = Date.now()
      const repeatMs = config.alerting?.repeatMs ?? 60 * 60 * 1000
      if (settlementBacklogFiring && now - lastSettlementBacklogAlertAt < repeatMs) return
      const result = await alerting.send({
        incidentId: 'soma-ops-pending-settlements',
        event: 'firing',
        severity: 'critical',
        title: 'Soma Ops has stuck model settlements',
        message: 'One or more completed model calls failed to settle after repeated retries.',
        details: {
          pending: backlog.pending,
          stuck: backlog.stuck,
          maxAttempts: backlog.maxAttempts,
          oldestPendingAt: backlog.oldestPendingAt?.toISOString() ?? null,
          oldestStuckAt: backlog.oldestStuckAt?.toISOString() ?? null
        }
      })
      settlementBacklogFiring = true
      lastSettlementBacklogAlertAt = now
      app.log.error(
        {
          ...backlog,
          eventId: result.eventId,
          delivered: result.delivered,
          anyDelivered: result.anyDelivered
        },
        'stuck model settlements require operator attention'
      )
    }
    const settlementSweepTimer = setInterval(() => {
      if (settlementSweepInFlight) return
      settlementSweepInFlight = true
      void (async () => {
        const result = await modelUsageService.retryPendingSettlements()
        if (result.checked > 0) {
          app.log.info({ ...result }, 'retried pending model settlements')
        }
        if (result.failed > 0) {
          app.log.warn({ ...result }, 'some pending model settlements still failed')
        }
        const orphaned = await modelUsageService.releaseOrphanedPendingSettlements()
        if (orphaned.released > 0) {
          app.log.warn({ ...orphaned }, 'released orphaned pending model settlements')
        }
        await reportSettlementBacklog()
      })()
        .catch((error: unknown) => {
          app.log.error({ err: error }, 'pending model settlement sweep failed')
        })
        .finally(() => {
          settlementSweepInFlight = false
        })
    }, config.modelGatewaySweepIntervalMs)
    settlementSweepTimer.unref()
    app.addHook('onClose', async () => {
      clearInterval(settlementSweepTimer)
    })

    let orderSweepInFlight = false
    const orderSweepTimer = setInterval(() => {
      if (orderSweepInFlight) return
      orderSweepInFlight = true
      void services.orderService
        .closeExpiredPaymentOrders(config.orderReconcileBatchSize)
        .then(async (closed) => {
          if (closed.closed > 0 || closed.alreadyPaid > 0 || closed.failed > 0) {
            app.log[closed.failed > 0 ? 'warn' : 'info'](
              { ...closed },
              'closed expired payment orders'
            )
          }
          return services.orderService.reconcilePendingPayments()
        })
        .then((result) => {
          if (result.failed > 0) {
            app.log.error({ ...result }, 'payment reconciliation completed with failures')
          } else if (result.checked > 0) {
            app.log.info({ ...result }, 'reconciled pending payment orders')
          }
        })
        .catch((error: unknown) => {
          app.log.error({ err: error }, 'payment reconciliation sweep failed')
        })
        .finally(() => {
          orderSweepInFlight = false
        })
    }, config.orderReconcileIntervalMs)
    orderSweepTimer.unref()
    app.addHook('onClose', async () => {
      clearInterval(orderSweepTimer)
    })

    // Account deletion promises a grace period, then finalization. Opportunistic finalization
    // during login is not enough for users who never come back, so sweep due requests on a
    // schedule and leave the request visible to operators if a finalization fails.
    let deletionSweepInFlight = false
    const deletionSweepTimer = setInterval(() => {
      if (deletionSweepInFlight) return
      deletionSweepInFlight = true
      void finalizeDueSomaAccountDeletions(pool)
        .then((result) => {
          if (result.finalized > 0 || result.failed > 0) {
            app.log[result.failed > 0 ? 'error' : 'info'](
              { ...result },
              'finalized due account deletions'
            )
          }
        })
        .catch((error: unknown) => {
          app.log.error({ err: error }, 'account deletion sweep failed')
        })
        .finally(() => {
          deletionSweepInFlight = false
        })
    }, config.accountDeletionSweepIntervalMs)
    deletionSweepTimer.unref()
    app.addHook('onClose', async () => {
      clearInterval(deletionSweepTimer)
    })

    let reconciliationInFlight = false
    const runBillingReconciliation = (): void => {
      if (reconciliationInFlight) return
      reconciliationInFlight = true
      void services.billingReconciliationService
        .runScheduledIfDue()
        .then((result) => {
          if (!result) return
          app.log[result.status === 'healthy' ? 'info' : 'warn'](
            {
              reconciliationId: result.id,
              date: result.reconciliationDate,
              status: result.status,
              findings: result.findings.map((finding) => ({
                id: finding.id,
                severity: finding.severity,
                count: finding.count
              }))
            },
            'daily billing reconciliation completed'
          )
        })
        .catch((error: unknown) => {
          app.log.error({ err: error }, 'daily billing reconciliation failed')
        })
        .finally(() => {
          reconciliationInFlight = false
        })
    }
    const reconciliationStartupTimer = setTimeout(runBillingReconciliation, 30_000)
    reconciliationStartupTimer.unref()
    const reconciliationTimer = setInterval(runBillingReconciliation, 60 * 60 * 1000)
    reconciliationTimer.unref()
    app.addHook('onClose', async () => {
      clearTimeout(reconciliationStartupTimer)
      clearInterval(reconciliationTimer)
    })
  }

  await registerHealthRoutes(app, { config, pool })
  await registerDesktopHealthRoutes(app, { service: desktopHealthService })
  await registerAuthRoutes(app, { config, pool, services })
  await registerUserRoutes(app, { config, pool, services })
  await registerAccountGrowthRoutes(app, { config, pool, services })
  await registerCatalogRoutes(app, { config, pool, services })
  await registerConfigRoutes(app, { pool, services })
  await registerOrderRoutes(app, { pool, services })
  await registerWebhookRoutes(app, { paymentProvider, services })
  await registerInternalRoutes(app, { config, pool, services })
  await registerModelGatewayRoutes(app, { config, pool, services })
  await registerSkillRevocationFeedRoutes(app, { pool, services })
  await registerConnectorCatalogFeedRoutes(app, { pool, services })
  await registerSkillCatalogFeedRoutes(app, { pool, services })
  await registerAdminRoutes(app, { config, pool, services })

  const adminDirectory = [
    resolve(process.cwd(), 'admin'),
    resolve(import.meta.dirname, '..', 'admin'),
    resolve(import.meta.dirname, '..', '..', 'admin')
  ].find((candidate) => existsSync(candidate))
  if (adminDirectory) {
    await app.register(fastifyStatic, {
      root: adminDirectory,
      prefix: '/admin/',
      decorateReply: false,
      index: ['index.html']
    })
    app.get('/admin', async (_request, reply) => reply.redirect('/admin/'))
  }

  if (dependencies.closePoolOnShutdown !== false) {
    app.addHook('onClose', async () => {
      await pool.end()
    })
  }

  return app
}
