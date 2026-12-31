import { randomBytes } from 'node:crypto'
import { loadConfig } from '../src/config.js'
import { AppError } from '../src/lib/errors.js'
import { UnconfiguredPaymentProvider } from '../src/providers/payment.js'
import { AliyunSmsSender, HttpSmsSender, UnconfiguredSmsSender } from '../src/providers/sms.js'
import { WechatPayProvider } from '../src/providers/wechat-pay.js'
import { runSmsPreflight, runWechatPreflight } from '../src/services/provider-preflight.js'

const command = process.argv[2] ?? 'all'
const sendToIndex = process.argv.indexOf('--send-to')
const phoneArgument = sendToIndex >= 0 ? process.argv[sendToIndex + 1]?.trim() : undefined
const phone = process.env.SOMA_SMS_TEST_PHONE?.trim() || phoneArgument

if (phoneArgument) {
  process.stderr.write(
    '--send-to is deprecated because phone numbers can leak through shell history and process listings. Set SOMA_SMS_TEST_PHONE instead.\n'
  )
}

if (!['all', 'wechat', 'sms'].includes(command)) {
  process.stderr.write('Usage: provider-preflight.ts <all|wechat|sms> [--send-to +8613...]\n')
  process.exitCode = 2
} else if (sendToIndex >= 0 && !phone) {
  process.stderr.write('--send-to requires a phone number.\n')
  process.exitCode = 2
} else if (phone && command !== 'sms' && command !== 'all') {
  process.stderr.write('--send-to is only valid for sms or all.\n')
  process.exitCode = 2
} else {
  await main()
}

async function main(): Promise<void> {
  try {
    const config = loadConfig()
    const results: Record<string, unknown> = {}
    const failures: Array<{ target: string; code: string; message: string; details?: unknown }> = []

    if (command === 'all' || command === 'wechat') {
      try {
        const provider = config.wechat
          ? new WechatPayProvider(config.wechat)
          : new UnconfiguredPaymentProvider()
        const probeOrderNo = `PF${Date.now().toString(36).toUpperCase()}${randomBytes(4).toString('hex').toUpperCase()}`
        results.wechat = await runWechatPreflight(provider, probeOrderNo)
      } catch (error) {
        failures.push(toFailure('wechat', error))
      }
    }

    if (command === 'all' || command === 'sms') {
      try {
        const sender = !config.sms
          ? new UnconfiguredSmsSender()
          : config.sms.kind === 'aliyun'
            ? new AliyunSmsSender(config.sms)
            : new HttpSmsSender(config.sms)
        results.sms = await runSmsPreflight(sender, phone ? { phone } : {})
      } catch (error) {
        failures.push(toFailure('sms', error))
      }
    }

    const payload = {
      ok: failures.length === 0,
      environment: config.nodeEnv,
      command,
      results,
      failures
    }
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`)
    if (failures.length > 0) process.exitCode = 1
  } catch (error) {
    process.stderr.write(
      `${JSON.stringify({ ok: false, error: toFailure('configuration', error) }, null, 2)}\n`
    )
    process.exitCode = 1
  }
}

function toFailure(
  target: string,
  error: unknown
): {
  target: string
  code: string
  message: string
  details?: unknown
} {
  if (error instanceof AppError) {
    return {
      target,
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details })
    }
  }
  return {
    target,
    code: 'preflight_failed',
    message: error instanceof Error ? error.message : 'Unknown preflight failure.'
  }
}
