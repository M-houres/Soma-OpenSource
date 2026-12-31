import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import { createPool } from './db/pool.js'
import { AliyunSmsSender, HttpSmsSender, UnconfiguredSmsSender } from './providers/sms.js'
import { UnconfiguredPaymentProvider } from './providers/payment.js'
import { WechatPayProvider } from './providers/wechat-pay.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const pool = createPool(config)
  const smsSender = !config.sms
    ? new UnconfiguredSmsSender()
    : config.sms.kind === 'aliyun'
      ? new AliyunSmsSender(config.sms)
      : new HttpSmsSender(config.sms)
  const paymentProvider = config.wechat
    ? new WechatPayProvider(config.wechat)
    : new UnconfiguredPaymentProvider()

  const app = await buildApp({ config, pool, smsSender, paymentProvider })

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down')
    try {
      await app.close()
      process.exitCode = 0
    } catch (error) {
      app.log.error({ err: error }, 'shutdown failed')
      process.exitCode = 1
    }
  }

  process.once('SIGINT', () => void shutdown('SIGINT'))
  process.once('SIGTERM', () => void shutdown('SIGTERM'))

  await app.listen({ host: config.host, port: config.port })
  app.log.info(
    {
      service: 'soma-ops',
      environment: config.nodeEnv,
      smsConfigured: smsSender.isConfigured(),
      paymentConfigured: paymentProvider.isConfigured(),
      alertingConfigured: config.alerting !== null
    },
    'soma-ops listening'
  )
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown startup error'
  process.stderr.write(`${JSON.stringify({ level: 'fatal', event: 'startup_failed', message })}\n`)
  process.exitCode = 1
})
