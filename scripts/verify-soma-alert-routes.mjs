import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  assessAlertResponse,
  buildAlertPayload,
  detectAlertProvider,
  parseAlertRoutes,
  redactAlertRoute
} from './lib/soma-alert-routes.mjs'

const args = new Map()
for (let index = 2; index < process.argv.length; index += 1) {
  const argument = process.argv[index]
  if (!argument.startsWith('--')) continue
  const key = argument.slice(2)
  const next = process.argv[index + 1]
  if (next && !next.startsWith('--')) {
    args.set(key, next)
    index += 1
  } else {
    args.set(key, 'true')
  }
}

const configPath = args.get('config')
if (!configPath) {
  console.error(
    'Usage: node scripts/verify-soma-alert-routes.mjs --config <routes.json> [--live] [--out <evidence.json>] [--timeout-ms 10000]'
  )
  process.exit(2)
}

let routes
try {
  routes = parseAlertRoutes(JSON.parse(readFileSync(resolve(configPath), 'utf8')))
} catch (error) {
  console.error('[alert-routes] ' + error.message)
  process.exit(1)
}

const live = args.get('live') === 'true'
const timeoutMs = Number(args.get('timeout-ms') ?? 10000)
if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
  console.error('[alert-routes] --timeout-ms must be between 1000 and 60000.')
  process.exit(2)
}

const checkedAt = new Date().toISOString()
const incidentId = 'alert-route-check-' + checkedAt.replace(/[:.]/g, '-')
const results = []

for (const route of routes) {
  const redacted = redactAlertRoute(route)
  if (!live) {
    results.push({ ...redacted, delivered: null })
    continue
  }
  const startedAt = Date.now()
  try {
    const provider = route.provider ?? detectAlertProvider(route.host)
    const response = await fetch(route.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: buildAlertPayload(provider, {
        source: 'soma-alert-route-check',
        incidentId,
        sentAt: checkedAt,
        severity: 'test',
        event: 'firing',
        title: 'Soma alert route verification',
        eventId: incidentId,
        message: 'Soma alert route verification. No customer impact.'
      }),
      signal: AbortSignal.timeout(timeoutMs)
    })
    const assessment = await assessAlertResponse(provider, response)
    results.push({
      ...redacted,
      delivered: assessment.accepted,
      status: response.status,
      providerCode: assessment.providerCode,
      providerMessage: assessment.providerMessage,
      latencyMs: Date.now() - startedAt
    })
  } catch (error) {
    results.push({
      ...redacted,
      delivered: false,
      errorName: error?.name ?? 'Error',
      errorCode: error?.cause?.code ?? error?.code ?? undefined,
      latencyMs: Date.now() - startedAt
    })
  }
}

const liveDeliveryProven = live && results.every((result) => result.delivered === true)
const evidence = {
  schema: 'soma-alert-route-check/v1',
  checkedAt,
  incidentId,
  liveDeliveryProven,
  routes: results
}

const outputPath = args.get('out')
if (outputPath) {
  const target = resolve(outputPath)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, JSON.stringify(evidence, null, 2) + '\n')
  console.log('[alert-routes] evidence written to ' + target)
}

for (const result of results) {
  const detail =
    result.delivered === null
      ? 'configured (delivery not tested)'
      : result.delivered
        ? 'delivered ' + result.status + ' in ' + result.latencyMs + 'ms'
        : 'FAILED ' +
          (result.status ?? result.errorName ?? 'unknown') +
          (result.errorCode ? ' (' + result.errorCode + ')' : '')
  console.log('[alert-routes] ' + result.id + ' @ ' + result.host + ': ' + detail)
}

if (!live) {
  console.log(
    '[alert-routes] Config is structurally valid. Live delivery is NOT proven; rerun with --live during the drill.'
  )
  process.exit(0)
}

if (!liveDeliveryProven) {
  console.error('[alert-routes] At least one alert route did not deliver. GA gate stays open.')
  process.exit(1)
}

console.log('[alert-routes] Both independent routes delivered the test alert.')
