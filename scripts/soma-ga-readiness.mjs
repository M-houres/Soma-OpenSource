/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Fail-closed GA readiness gate. The release ledger proves artifact integrity; this gate proves
// that the commercial, legal, operational and external conditions around that artifact are truly
// ready. Missing evidence is a failure, never an implicit pass.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { registrableDomain } from './lib/soma-alert-routes.mjs'
import { writeEvidenceTemplates } from './lib/soma-ga-evidence-templates.mjs'
import { validateOffsiteEvidence } from './lib/soma-offsite-evidence.mjs'
import { validateSecurityTxt } from '../website/scripts/lib/security-txt.mjs'

export const GA_READINESS_SCHEMA = 'soma-ga-readiness/v1'
export const DEFAULT_EVIDENCE_DIRECTORY = '.artifacts/ga/evidence'
const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const OPS_MIGRATIONS_DIRECTORY = join(REPO_ROOT, 'services', 'soma-ops', 'migrations')
const opsMigrationFiles = readdirSync(OPS_MIGRATIONS_DIRECTORY)
  .filter((file) => /^[0-9]{3}_.+\.sql$/u.test(file))
  .sort()
if (opsMigrationFiles.length === 0) {
  throw new Error(`No Ops migrations found in ${OPS_MIGRATIONS_DIRECTORY}`)
}
export const REQUIRED_OPS_MIGRATION_COUNT = opsMigrationFiles.length
export const REQUIRED_OPS_LATEST_MIGRATION = opsMigrationFiles.at(-1)

export function onlineTransportBlockers(environment = process.env) {
  if (environment.NODE_TLS_REJECT_UNAUTHORIZED !== '0') return []
  return [
    {
      code: 'ONLINE_TLS_VERIFICATION_DISABLED',
      detail:
        'NODE_TLS_REJECT_UNAUTHORIZED=0 disables certificate verification; run online checks with strict TLS before treating the result as launch evidence'
    }
  ]
}

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const resolvedStatus = (status) => typeof status === 'string' && status.includes('resolved')
const nonEmpty = (value) => typeof value === 'string' && value.trim().length > 0
const isHttp200 = (value) => value === 200

const blockingStatuses = new Set(['open', 'blocked_external_credentials'])
const alertProviders = new Set(['generic', 'wecom', 'feishu', 'dingtalk', 'slack'])
const alertEvidenceMaxAgeMs = 7 * 24 * 60 * 60 * 1000
// Free GA can launch from a locally built, provenance-attested artifact. The paid loop and the
// hosted CI pipeline are real post-launch requirements, not conditions for opening a free service.
const FREE_GA_DEFERRED_SCOPES = new Set(['paid-ga', 'post-ga-automation'])

const gate = (id, checks) => {
  const failures = checks.filter((check) => !check.ok)
  return {
    id,
    status: failures.length === 0 ? 'pass' : 'fail',
    checks: checks.map(({ name, ok, detail }) => ({ name, ok, detail: detail ?? null })),
    failures: failures.map(({ name, detail }) => ({ name, detail: detail ?? null }))
  }
}

const check = (name, ok, detail) => ({ name, ok, detail })

// Free GA may ship with a small, explicitly owned set of post-launch operations risks. The
// acceptance must be time-bounded and attributable; strict GA never honours it. This keeps the
// default gate fail-closed while making the product owner's launch decision auditable.
const FREE_GA_ACCEPTED_RISK_IDS = new Set([
  'production-network-delivery',
  'operations-alerting-and-offsite-recovery'
])

function acceptedFreeGaRisk(baseline, id, profile) {
  if (profile !== 'free-ga') return null
  const risks = Array.isArray(baseline.acceptedRisks) ? baseline.acceptedRisks : []
  const risk = risks.find((item) => isRecord(item) && item.id === id && item.accepted === true)
  if (!risk) return null
  if (
    !nonEmpty(risk.acceptedBy) ||
    !nonEmpty(risk.acceptedAt) ||
    !nonEmpty(risk.reviewBy) ||
    !nonEmpty(risk.reason) ||
    !nonEmpty(risk.mitigation)
  )
    return null
  const acceptedAt = Date.parse(risk.acceptedAt)
  const reviewBy = Date.parse(risk.reviewBy)
  if (!Number.isFinite(acceptedAt) || acceptedAt > Date.now() + 5 * 60 * 1000) return null
  if (!Number.isFinite(reviewBy) || reviewBy <= Date.now()) return null
  return risk
}

function releaseChecks(release) {
  const value = isRecord(release) ? release : {}
  const snapshot = isRecord(value.publicReleaseSnapshot) ? value.publicReleaseSnapshot : {}
  const signatureRiskAccepted = value.signatureRiskAccepted === true
  const publicSignatureRiskAccepted = snapshot.signatureRiskAccepted === true
  return [
    check(
      'manifest-available',
      value.releaseManifestAvailable === true,
      'release-manifest.json must be published'
    ),
    check(
      'stable-channel-eligible',
      value.stableChannelEligible === true,
      'stable channel must be eligible'
    ),
    check(
      'candidate-manifest-allowed',
      value.candidateManifestAllowed === true,
      'candidate manifest must be allowed'
    ),
    check('published', value.published === true, 'installer must be published'),
    check(
      'authenticode',
      nonEmpty(value.authenticode) && (value.authenticode !== 'NotSigned' || signatureRiskAccepted),
      `Authenticode=${value.authenticode ?? 'missing'}`
    ),
    check(
      'public-eligible',
      snapshot.releaseEligible === true,
      'public release snapshot must be eligible'
    ),
    check(
      'public-authenticode',
      nonEmpty(snapshot.authenticode) &&
        (snapshot.authenticode !== 'NotSigned' || publicSignatureRiskAccepted),
      `public Authenticode=${snapshot.authenticode ?? 'missing'}`
    ),
    check(
      'website-integrity',
      value.websiteIntegrityConsistent === true,
      'website release metadata must be internally consistent'
    )
  ]
}

function legalChecks(siteSettings) {
  const settings = isRecord(siteSettings) ? siteSettings : {}
  const legal = isRecord(settings.legalPages) ? settings.legalPages : {}
  return [
    check(
      'operator-identity',
      legal.operatorIdentityPresent === true,
      'operator identity must be published'
    ),
    check(
      'support-contact',
      legal.supportContactPresent === true,
      'support contact must be published'
    ),
    check(
      'paid-refund-terms',
      legal.paidRefundTermsPresent === true,
      'paid refund/cancellation terms must be published'
    ),
    check('terms-page', legal.terms === 'present', `terms=${legal.terms ?? 'missing'}`),
    check('privacy-page', legal.privacy === 'present', `privacy=${legal.privacy ?? 'missing'}`)
  ]
}

function supportChecks(siteSettings) {
  const settings = isRecord(siteSettings) ? siteSettings : {}
  const support = isRecord(settings.support) ? settings.support : {}
  const service = isRecord(settings.customerService) ? settings.customerService : {}
  const channels = [support.email, service.email, service.phone, service.wechat, service.qq].filter(
    nonEmpty
  )
  return [
    check(
      'reachable-channel',
      channels.length > 0,
      channels.length > 0 ? `${channels.length} channel(s)` : 'no support channel is configured'
    ),
    check(
      'response-window',
      Number(support.responseWindowHours) > 0 || Number(service.responseWindowHours) > 0,
      'support response window must be positive'
    )
  ]
}

// Free GA and paid GA are different launch states. A free launch must prove that paid sales are
// *closed* (disabled flag, empty catalog, closed storefront) instead of pretending a paid loop is
// live. Paid GA keeps the strict checks: real payment, callback, credit and reconciliation evidence.
const paidSalesVerifiablyClosed = (gateValue) =>
  gateValue.paidSalesEnabled !== true &&
  Number(gateValue.catalogItems ?? 0) === 0 &&
  gateValue.purchaseEndpointsClosed === true &&
  gateValue.storefrontHidden === true

function commerceChecks(paidSalesGate, externalConfiguration, profile = 'strict') {
  const gateValue = isRecord(paidSalesGate) ? paidSalesGate : {}
  const external = isRecord(externalConfiguration) ? externalConfiguration : {}
  const base = [
    check(
      'sms-configured',
      external.aliyunSmsConfigured === true,
      'Aliyun SMS production credentials are required'
    ),
    check(
      'wechat-pay-configured',
      external.wechatPayConfigured === true,
      'WeChat Pay production credentials are required'
    )
  ]
  if (profile === 'free-ga' && paidSalesVerifiablyClosed(gateValue)) {
    return [
      ...base,
      check(
        'paid-sales-closed',
        true,
        'paid sales disabled with an empty catalog, closed purchase endpoints and no storefront entry'
      )
    ]
  }
  return [
    ...base,
    check(
      'paid-sales-enabled',
      gateValue.paidSalesEnabled === true,
      'paid sales must be enabled only after legal/support readiness'
    ),
    check(
      'catalog-ready',
      Number(gateValue.catalogItems) > 0,
      'at least one paid catalog item is required'
    ),
    check(
      'production-verified',
      gateValue.productionVerification === 'passed',
      'paid sales must be production-verified'
    )
  ]
}

function operationsChecks(ops, production) {
  const deployment = isRecord(ops) ? ops : {}
  const prod = isRecord(production) ? production : {}
  return [
    check(
      'container-healthy',
      deployment.containerHealthy === true,
      'Ops container must be healthy'
    ),
    check('healthz', isHttp200(deployment.healthz), `healthz=${deployment.healthz ?? 'missing'}`),
    check('readyz', isHttp200(deployment.readyz), `readyz=${deployment.readyz ?? 'missing'}`),
    check(
      'migration-count',
      Number(deployment.migrationCount) === REQUIRED_OPS_MIGRATION_COUNT,
      `migrationCount=${deployment.migrationCount ?? 'missing'} expected=${REQUIRED_OPS_MIGRATION_COUNT}`
    ),
    check(
      'latest-migration',
      deployment.latestMigration === REQUIRED_OPS_LATEST_MIGRATION,
      `latestMigration=${deployment.latestMigration ?? 'missing'} expected=${REQUIRED_OPS_LATEST_MIGRATION}`
    ),
    check(
      'public-healthz',
      isHttp200(prod.healthz),
      `production.healthz=${prod.healthz ?? 'missing'}`
    ),
    check('public-readyz', isHttp200(prod.readyz), `production.readyz=${prod.readyz ?? 'missing'}`)
  ]
}

function backupChecks(production) {
  const backup = isRecord(production?.backup) ? production.backup : {}
  return [
    check('restore-verified', backup.restoreVerified === true, 'isolated restore must be verified'),
    check(
      'offsite-readback',
      backup.offsiteReadBackVerified === true,
      'offsite copy must be read back and hash-checked'
    ),
    check(
      'offsite-disaster-recovery',
      backup.offsiteDisasterRecoveryVerified === true,
      'offsite restore must be drilled'
    ),
    check('cleanup', backup.cleanup === 'passed', `cleanup=${backup.cleanup ?? 'missing'}`)
  ]
}

function securityChecks(production) {
  const security = isRecord(production?.securityBaseline) ? production.securityBaseline : {}
  return [
    check(
      'security-txt',
      nonEmpty(security.securityTxt) && security.securityTxt !== 'missing',
      `security.txt=${security.securityTxt ?? 'missing'}`
    ),
    check(
      'least-privilege-sudo',
      nonEmpty(security.operationsSudo) && !/NOPASSWD/i.test(security.operationsSudo),
      `operationsSudo=${security.operationsSudo ?? 'missing'}`
    ),
    check(
      'edge-forwarded-for',
      security.edgeForwardedFor === 'overwritten-remote-addr',
      `edgeForwardedFor=${security.edgeForwardedFor ?? 'missing'}`
    ),
    check(
      'no-root-login',
      security.sshPermitRootLogin === false,
      'root SSH login must be disabled'
    ),
    check(
      'no-password-auth',
      security.sshPasswordAuthentication === false,
      'SSH password authentication must be disabled'
    )
  ]
}

function alertingChecks(production, acceptedRisk = null) {
  const alerting = isRecord(production?.alerting) ? production.alerting : {}
  const routes = Array.isArray(alerting.routes) ? alerting.routes.filter(isRecord) : []
  const accepted = acceptedRisk !== null
  const domains = new Set(
    routes
      .map((route) =>
        nonEmpty(route.host)
          ? registrableDomain(route.host)
          : nonEmpty(route.domain)
            ? String(route.domain).toLowerCase()
            : ''
      )
      .filter(Boolean)
  )
  return [
    check(
      'two-independent-routes',
      accepted || (routes.length >= 2 && domains.size >= 2),
      accepted
        ? `accepted-risk until ${acceptedRisk.reviewBy}; routes=${routes.length} domains=${domains.size}`
        : `alert routes=${routes.length} domains=${domains.size}`
    ),
    check(
      'live-delivery-proven',
      accepted || alerting.liveDeliveryProven === true,
      accepted
        ? `accepted-risk until ${acceptedRisk.reviewBy}; live delivery not proven`
        : 'both alert routes must deliver a real test alert'
    ),
    check(
      'delivery-timestamp',
      accepted || nonEmpty(alerting.lastDeliveryAt),
      accepted
        ? `accepted-risk until ${acceptedRisk.reviewBy}; lastDeliveryAt=${alerting.lastDeliveryAt ?? 'missing'}`
        : `lastDeliveryAt=${alerting.lastDeliveryAt ?? 'missing'}`
    )
  ]
}

function networkChecks(production, productionNetwork, acceptedRisk = null) {
  const gzip = isRecord(production?.staticGzip) ? production.staticGzip : {}
  const accepted = acceptedRisk !== null
  return [
    check(
      'network-slo',
      accepted || (nonEmpty(productionNetwork?.status) && !/open/i.test(productionNetwork.status)),
      accepted
        ? `accepted-risk until ${acceptedRisk.reviewBy}; network status=${productionNetwork?.status ?? 'missing'}`
        : `network status=${productionNetwork?.status ?? 'missing'}`
    ),
    check(
      'static-gzip-slo',
      nonEmpty(gzip.sloStatus) && !/open/i.test(gzip.sloStatus),
      `gzip SLO=${gzip.sloStatus ?? 'missing'}`
    )
  ]
}

/**
 * Overlay machine-checked drill evidence onto a baseline before evaluation.
 *
 * Evidence never becomes a boolean just because a file exists: each artifact is re-validated here
 * and any malformed artifact is returned as an error so the CLI fails closed.
 */
export function applyGaEvidence(baseline, { evidenceDirectory }) {
  const directory = resolve(evidenceDirectory)
  const errors = []
  if (!existsSync(directory)) return ['evidence directory does not exist: ' + directory]
  const securityPath = join(directory, 'security.txt')
  const offsitePath = join(directory, 'offsite-restore-drill.json')
  const alertPath = join(directory, 'alert-route-delivery.json')
  if (!existsSync(securityPath) && !existsSync(offsitePath) && !existsSync(alertPath))
    return ['no GA evidence artifacts found in ' + directory]
  if (!baseline.production || typeof baseline.production !== 'object') baseline.production = {}
  const production = baseline.production

  const readJson = (path, label) => {
    try {
      return JSON.parse(readFileSync(path, 'utf8'))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      errors.push(label + ': not valid JSON (' + message + ')')
      return null
    }
  }

  if (existsSync(securityPath)) {
    const result = validateSecurityTxt(readFileSync(securityPath, 'utf8'))
    if (result.ok) {
      production.securityBaseline = production.securityBaseline ?? {}
      production.securityBaseline.securityTxt = 'published-valid'
    } else {
      errors.push(...result.errors.map((error) => 'security.txt: ' + error))
    }
  }

  if (existsSync(offsitePath)) {
    const evidence = readJson(offsitePath, 'offsite-restore-drill')
    const result = evidence === null ? null : validateOffsiteEvidence(evidence)
    if (result?.ok) {
      production.backup = production.backup ?? {}
      production.backup.offsiteReadBackVerified = true
      production.backup.offsiteDisasterRecoveryVerified = true
    } else if (result) {
      errors.push(...result.errors.map((error) => 'offsite-restore-drill: ' + error))
    }
  }

  if (existsSync(alertPath)) {
    const evidence = readJson(alertPath, 'alert-route-delivery')
    const routes =
      isRecord(evidence) && Array.isArray(evidence.routes) ? evidence.routes.filter(isRecord) : []
    const validRoutes = routes.filter((route) => {
      if (!nonEmpty(route.id) || !nonEmpty(route.host)) return false
      if (route.delivered !== true) return false
      if (!alertProviders.has(route.provider)) return false
      if (['wecom', 'feishu', 'dingtalk'].includes(route.provider)) {
        return route.providerCode === 0
      }
      return true
    })
    const domains = new Set(
      validRoutes
        .map((route) => (nonEmpty(route.host) ? registrableDomain(route.host) : ''))
        .filter(Boolean)
    )
    const checkedAtMs = isRecord(evidence) ? Date.parse(evidence.checkedAt) : Number.NaN
    const fresh =
      Number.isFinite(checkedAtMs) &&
      checkedAtMs <= Date.now() + 5 * 60 * 1000 &&
      Date.now() - checkedAtMs <= alertEvidenceMaxAgeMs
    if (
      !isRecord(evidence) ||
      evidence.schema !== 'soma-alert-route-check/v1' ||
      evidence.liveDeliveryProven !== true ||
      !nonEmpty(evidence.incidentId) ||
      !fresh ||
      routes.length < 2 ||
      validRoutes.length !== routes.length ||
      domains.size < 2
    ) {
      errors.push(
        'alert-route-delivery: requires fresh soma-alert-route-check/v1 evidence, liveDeliveryProven=true, every route delivered with provider proof on two independent domains.'
      )
    } else {
      production.alerting = {
        routes: validRoutes.map((route) => ({ id: route.id, host: route.host })),
        liveDeliveryProven: true,
        lastDeliveryAt: evidence.checkedAt
      }
    }
  }

  return errors
}

export function evaluateGaReadiness(
  baseline,
  { checkedAt = new Date().toISOString(), profile = 'strict' } = {}
) {
  if (!isRecord(baseline)) throw new Error('baseline must be an object')

  const blockers = []
  const warnings = []
  const add = (target, code, detail) => target.push({ code, detail })
  const freeGaPaidClosed =
    profile === 'free-ga' &&
    paidSalesVerifiablyClosed(isRecord(baseline.paidSalesGate) ? baseline.paidSalesGate : {})
  const acceptedFreeGaRisks =
    profile === 'free-ga'
      ? [...FREE_GA_ACCEPTED_RISK_IDS]
          .map((id) => acceptedFreeGaRisk(baseline, id, profile))
          .filter(Boolean)
      : []
  const acceptedRiskById = new Map(acceptedFreeGaRisks.map((risk) => [risk.id, risk]))

  if (baseline.status !== 'launch_ready') {
    add(blockers, 'BASELINE_NOT_LAUNCH_READY', `baseline.status=${baseline.status ?? 'missing'}`)
  }

  for (const item of Array.isArray(baseline.blockers) ? baseline.blockers : []) {
    if (!isRecord(item) || resolvedStatus(item.status)) continue
    const code = `BASELINE_${String(item.id ?? 'unknown')
      .replace(/[^a-z0-9]+/gi, '_')
      .toUpperCase()}`
    const detail = `${item.level ?? 'unknown'} ${item.id ?? 'unknown'} status=${item.status ?? 'missing'}`
    const deferForFreeGa =
      profile === 'free-ga' &&
      FREE_GA_DEFERRED_SCOPES.has(item.scope) &&
      (item.scope !== 'paid-ga' || freeGaPaidClosed)
    if (deferForFreeGa) {
      add(
        warnings,
        code,
        `${detail}; deferred for free GA${item.scope === 'paid-ga' ? ' (paid sales verifiably closed)' : ' (post-GA automation)'}`
      )
      continue
    }
    if (item.level === 'P0' || item.level === 'P1' || blockingStatuses.has(item.status)) {
      add(blockers, code, detail)
    } else {
      add(warnings, code, detail)
    }
  }

  if (freeGaPaidClosed) {
    add(
      warnings,
      'PAID_SALES_DEFERRED_FOR_FREE_GA',
      'Paid sales are disabled and verifiably closed. Real payment, callback, credit posting, refund and reconciliation remain post-GA requirements; do not enable paid_sales until they pass.'
    )
  }

  for (const risk of acceptedFreeGaRisks) {
    add(
      warnings,
      'ACCEPTED_RISK_' + risk.id.replace(/[^a-z0-9]+/gi, '_').toUpperCase(),
      `${risk.id} accepted by ${risk.acceptedBy} until ${risk.reviewBy}: ${risk.reason}`
    )
  }

  const gates = [
    gate('release', releaseChecks(baseline.release)),
    gate(
      'commerce',
      commerceChecks(baseline.paidSalesGate, baseline.production?.externalConfiguration, profile)
    ),
    gate('legal', legalChecks(baseline.production?.siteSettings)),
    gate('support', supportChecks(baseline.production?.siteSettings)),
    gate('operations', operationsChecks(baseline.currentOpsDeployment, baseline.production)),
    gate('backup', backupChecks(baseline.production)),
    gate('security', securityChecks(baseline.production)),
    gate(
      'alerting',
      alertingChecks(
        baseline.production,
        acceptedRiskById.get('operations-alerting-and-offsite-recovery')
      )
    ),
    gate(
      'network',
      networkChecks(
        baseline.production,
        baseline.productionNetwork,
        acceptedRiskById.get('production-network-delivery')
      )
    )
  ]

  if (
    baseline.release?.signatureRiskAccepted === true &&
    (baseline.release?.authenticode === 'NotSigned' ||
      baseline.release?.publicReleaseSnapshot?.authenticode === 'NotSigned')
  ) {
    add(
      warnings,
      'RELEASE_SIGNATURE_RISK_ACCEPTED',
      'Windows installer is unsigned with explicit risk acceptance; SmartScreen may warn users'
    )
  }

  for (const item of gates) {
    for (const failure of item.failures) {
      add(
        blockers,
        `GATE_${item.id.toUpperCase()}_${failure.name.replace(/[^a-z0-9]+/gi, '_').toUpperCase()}`,
        failure.detail ?? failure.name
      )
    }
  }

  const activeCampaigns = Number(baseline.production?.database?.activeCampaigns)
  if (Number.isFinite(activeCampaigns) && activeCampaigns === 0) {
    add(
      warnings,
      'GROWTH_CAMPAIGNS_INACTIVE',
      'No campaign is active; configure a real budget and time window before launch promotion'
    )
  }

  return {
    schema: GA_READINESS_SCHEMA,
    checkedAt,
    profile,
    source: baseline.source ?? null,
    ready: blockers.length === 0,
    blockers,
    warnings,
    gates
  }
}

// Keep these in lockstep with src/shared/app-config.ts (update.manifestUrl) and
// website/scripts/sync-public-release.mjs: the stable-channel manifest lives under /app/stable,
// not at the site root. Probing the root path produced a permanent false blocker.
export const ONLINE_PROBE_PATHS = ['/healthz', '/readyz', '/app/stable/release-manifest.json']

export const ONLINE_PROBE_ATTEMPTS = 3
export const ONLINE_PROBE_RETRY_DELAY_MS = 500
const ONLINE_PROBE_TIMEOUT_MS = 10_000

const RETRYABLE_NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ENOTFOUND',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET'
])

// A cross-border request can hit a transient long tail even while the service is healthy. Retry
// only transport failures, and only a bounded number of times: a non-200 response is evidence and
// must fail immediately rather than being hidden by a later attempt.
export function isRetryableProbeError(error) {
  if (!(error instanceof Error)) return false
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true
  if (error.name === 'TypeError') return true
  return RETRYABLE_NETWORK_CODES.has(error.cause?.code)
}

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

async function fetchProbe(url, options) {
  const {
    fetchImpl = fetch,
    attempts = ONLINE_PROBE_ATTEMPTS,
    retryDelayMs = ONLINE_PROBE_RETRY_DELAY_MS
  } = options
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetchImpl(url, { signal: AbortSignal.timeout(ONLINE_PROBE_TIMEOUT_MS) })
    } catch (error) {
      lastError = error
      if (attempt === attempts || !isRetryableProbeError(error)) break
      await sleep(retryDelayMs * attempt)
    }
  }
  throw lastError
}

export async function probeOnline(baseUrl, options = {}) {
  const root = String(baseUrl).replace(/\/+$/, '')
  const paths = ONLINE_PROBE_PATHS
  const checks = []
  for (const path of paths) {
    try {
      const response = await fetchProbe(`${root}${path}`, options)
      checks.push(
        check(`online${path.replace(/[^a-z0-9]+/gi, '-')}`, response.ok, `HTTP ${response.status}`)
      )
    } catch (error) {
      checks.push(
        check(
          `online${path.replace(/[^a-z0-9]+/gi, '-')}`,
          false,
          error instanceof Error ? error.message : String(error)
        )
      )
    }
  }
  return gate('online', checks)
}

const parseArgs = (argv) => {
  const value = (name, fallback) => {
    const index = argv.indexOf(name)
    return index >= 0 && argv[index + 1] && !argv[index + 1].startsWith('--')
      ? argv[index + 1]
      : fallback
  }
  return {
    baselinePath: value('--baseline', 'docs/audit/Soma_Current_Launch_Baseline_20261213.json'),
    jsonPath: value('--json', null),
    baseUrl: value('--base-url', 'https://soma.restin.top'),
    evidenceDirectory: value('--evidence', null),
    writeEvidenceTemplate: value('--write-evidence-template', null),
    profile: value('--profile', 'strict'),
    online: argv.includes('--online'),
    requireReady: argv.includes('--require-ready'),
    jsonOnly: argv.includes('--json-only')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = parseArgs(process.argv.slice(2))

  if (!['strict', 'free-ga'].includes(args.profile)) {
    console.error('Unknown --profile: ' + args.profile + ' (expected strict or free-ga)')
    process.exit(1)
  }

  if (args.writeEvidenceTemplate) {
    try {
      const created = writeEvidenceTemplates(args.writeEvidenceTemplate)
      console.log('Wrote GA evidence templates to ' + created.directory)
      for (const file of created.files) console.log('  - ' + file)
      console.log(
        'Every TODO value must be replaced with real drill output; templates fail validation.'
      )
    } catch (error) {
      console.error(
        'Could not write GA evidence templates: ' +
          (error instanceof Error ? error.message : String(error))
      )
      process.exitCode = 1
    }
    process.exit()
  }

  const baselinePath = resolve(args.baselinePath)
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  // A launch baseline is only evidence for the release it was captured against. Reusing an older
  // baseline silently turns stale backup/alerting/security facts into green gates for a new build.
  const baselineVersion = baseline?.release?.publicReleaseSnapshot?.version
  const releaseBlockers = Array.isArray(baseline.blockers) ? baseline.blockers : []
  const addBaselineBlocker = (id, detail) => {
    releaseBlockers.push({ id, level: 'release', status: 'open', detail })
  }
  baseline.blockers = releaseBlockers

  // The checkout version is authoritative even when no candidate manifest exists yet. A baseline
  // captured for another release cannot certify this build.
  let packageVersion = null
  try {
    packageVersion = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).version
  } catch {
    addBaselineBlocker('version_unreadable', 'package.json could not be read')
  }
  const currentManifestPath = resolve('dist/release-manifest.json')
  let manifestVersion = null
  if (existsSync(currentManifestPath)) {
    try {
      manifestVersion = JSON.parse(readFileSync(currentManifestPath, 'utf8')).version
    } catch {
      addBaselineBlocker('manifest_unreadable', 'dist/release-manifest.json is malformed')
    }
  }
  if (packageVersion && manifestVersion && manifestVersion !== packageVersion) {
    addBaselineBlocker(
      'version_mismatch',
      `package.json declares ${packageVersion}; candidate manifest declares ${manifestVersion}`
    )
  }
  if (baselineVersion && packageVersion && packageVersion !== baselineVersion) {
    addBaselineBlocker(
      'version_mismatch',
      `baseline captured for ${baselineVersion}; current release is ${packageVersion}`
    )
  }
  const observedAt = Date.parse(baseline?.observedAt ?? '')
  const maximumBaselineAgeMs = 30 * 24 * 60 * 60 * 1000
  if (Number.isFinite(observedAt) && Date.now() - observedAt > maximumBaselineAgeMs) {
    addBaselineBlocker(
      'baseline_stale',
      `baseline was observed at ${baseline.observedAt}, more than 30 days before this report`
    )
  }
  const defaultEvidenceDirectory = resolve(DEFAULT_EVIDENCE_DIRECTORY)
  const evidenceDirectory =
    args.evidenceDirectory ??
    (existsSync(defaultEvidenceDirectory) ? DEFAULT_EVIDENCE_DIRECTORY : null)
  const evidenceErrors = evidenceDirectory ? applyGaEvidence(baseline, { evidenceDirectory }) : []
  const report = evaluateGaReadiness(baseline, { profile: args.profile })
  for (const detail of evidenceErrors) {
    report.blockers.push({ code: 'GA_EVIDENCE_INVALID', detail })
  }
  report.ready = report.blockers.length === 0

  if (args.online) {
    for (const blocker of onlineTransportBlockers()) {
      report.blockers.push(blocker)
    }
    const online = await probeOnline(args.baseUrl)
    report.gates.push(online)
    for (const failure of online.failures) {
      report.blockers.push({
        code: `GATE_ONLINE_${failure.name.replace(/[^a-z0-9]+/gi, '_').toUpperCase()}`,
        detail: failure.detail ?? failure.name
      })
    }
    report.ready = report.blockers.length === 0
  }

  if (args.jsonPath) {
    const outputPath = resolve(args.jsonPath)
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`)
  }

  if (args.jsonOnly) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(`Soma GA readiness: ${report.ready ? 'READY' : 'NOT READY'}`)
    if (!evidenceDirectory)
      console.log(
        `GA evidence: not supplied. Put artifacts in ${DEFAULT_EVIDENCE_DIRECTORY} or pass --evidence <dir>; scaffold with --write-evidence-template ${DEFAULT_EVIDENCE_DIRECTORY}`
      )
    else console.log(`GA evidence: ${resolve(evidenceDirectory)}`)
    for (const item of report.gates) {
      console.log(`[${item.status.toUpperCase()}] ${item.id}`)
      for (const failure of item.failures)
        console.log(`  - ${failure.name}: ${failure.detail ?? ''}`)
    }
    console.log(`Blocking items: ${report.blockers.length}`)
    for (const blocker of report.blockers) console.log(`  - ${blocker.code}: ${blocker.detail}`)
    console.log(`Warnings: ${report.warnings.length}`)
    for (const warning of report.warnings) console.log(`  - ${warning.code}: ${warning.detail}`)
  }

  if (args.requireReady && !report.ready) process.exitCode = 1
}
