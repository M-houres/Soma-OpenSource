/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyGaEvidence,
  evaluateGaReadiness,
  GA_READINESS_SCHEMA,
  ONLINE_PROBE_ATTEMPTS,
  ONLINE_PROBE_PATHS,
  probeOnline,
  onlineTransportBlockers,
  REQUIRED_OPS_LATEST_MIGRATION,
  REQUIRED_OPS_MIGRATION_COUNT
} from './soma-ga-readiness.mjs'
import { GA_EVIDENCE_FILES, writeEvidenceTemplates } from './lib/soma-ga-evidence-templates.mjs'

const readyBaseline = () => ({
  status: 'launch_ready',
  source: { repository: 'Soma' },
  blockers: [
    { level: 'P0', id: 'case-store-content', status: 'resolved' },
    {
      level: 'P1',
      id: 'tutorials-and-docs-depth',
      status: 'coverage-resolved-continuous-maintenance'
    }
  ],
  release: {
    releaseManifestAvailable: true,
    stableChannelEligible: true,
    candidateManifestAllowed: true,
    published: true,
    authenticode: 'Valid',
    publicReleaseSnapshot: { releaseEligible: true, authenticode: 'Valid' },
    websiteIntegrityConsistent: true
  },
  paidSalesGate: { paidSalesEnabled: true, catalogItems: 2, productionVerification: 'passed' },
  production: {
    healthz: 200,
    readyz: 200,
    externalConfiguration: { aliyunSmsConfigured: true, wechatPayConfigured: true },
    siteSettings: {
      legalPages: {
        operatorIdentityPresent: true,
        supportContactPresent: true,
        paidRefundTermsPresent: true,
        terms: 'present',
        privacy: 'present'
      },
      support: { email: 'support@example.com', responseWindowHours: 24 },
      customerService: { email: null, phone: null, wechat: null, qq: null }
    },
    backup: {
      restoreVerified: true,
      offsiteReadBackVerified: true,
      offsiteDisasterRecoveryVerified: true,
      cleanup: 'passed'
    },
    securityBaseline: {
      securityTxt: 'present',
      operationsSudo: 'restricted-command-set',
      edgeForwardedFor: 'overwritten-remote-addr',
      sshPermitRootLogin: false,
      sshPasswordAuthentication: false
    },
    alerting: {
      routes: [
        { id: 'primary', host: 'alerts.one-monitor.example.net' },
        { id: 'secondary', host: 'paging.two-backup.example.org' }
      ],
      liveDeliveryProven: true,
      lastDeliveryAt: '2026-10-27T00:00:00.000Z'
    },
    staticGzip: { sloStatus: 'closed' },
    database: { activeCampaigns: 1 }
  },
  currentOpsDeployment: {
    containerHealthy: true,
    healthz: 200,
    readyz: 200,
    migrationCount: REQUIRED_OPS_MIGRATION_COUNT,
    latestMigration: REQUIRED_OPS_LATEST_MIGRATION
  },
  productionNetwork: { status: 'slo-closed' }
})

describe('Soma GA readiness gate', () => {
  it('passes only when every commercial and operational condition is evidenced', () => {
    const report = evaluateGaReadiness(readyBaseline(), { checkedAt: '2026-10-27T00:00:00.000Z' })
    expect(report.schema).toBe(GA_READINESS_SCHEMA)
    expect(report.ready).toBe(true)
    expect(report.blockers).toEqual([])
  })

  it('rejects online evidence collected with TLS verification disabled', () => {
    expect(onlineTransportBlockers({ NODE_TLS_REJECT_UNAUTHORIZED: '0' })).toEqual([
      expect.objectContaining({ code: 'ONLINE_TLS_VERIFICATION_DISABLED' })
    ])
    expect(onlineTransportBlockers({ NODE_TLS_REJECT_UNAUTHORIZED: '1' })).toEqual([])
    expect(onlineTransportBlockers({})).toEqual([])
  })

  it('fails closed on a non-launch baseline', () => {
    const baseline = readyBaseline()
    baseline.status = 'not_launch_ready'
    const report = evaluateGaReadiness(baseline)
    expect(report.ready).toBe(false)
    expect(report.blockers.map((item) => item.code)).toContain('BASELINE_NOT_LAUNCH_READY')
  })

  it('fails when the production Ops schema is behind the current migration set', () => {
    const baseline = readyBaseline()
    baseline.currentOpsDeployment.migrationCount = 30
    baseline.currentOpsDeployment.latestMigration = '030_disable_case_store_public.sql'

    const report = evaluateGaReadiness(baseline)
    const codes = report.blockers.map((item) => item.code)

    expect(codes).toContain('GATE_OPERATIONS_MIGRATION_COUNT')
    expect(codes).toContain('GATE_OPERATIONS_LATEST_MIGRATION')
  })

  it('treats missing release evidence as a failure', () => {
    const baseline = readyBaseline()
    delete (baseline.release as Record<string, unknown>).authenticode
    const report = evaluateGaReadiness(baseline)
    expect(report.ready).toBe(false)
    expect(report.blockers.map((item) => item.code)).toContain('GATE_RELEASE_AUTHENTICODE')
  })

  it('accepts an unsigned installer only with explicit risk acceptance', () => {
    const baseline = readyBaseline()
    baseline.release.authenticode = 'NotSigned'
    baseline.release.publicReleaseSnapshot.authenticode = 'NotSigned'
    ;(baseline.release as Record<string, unknown>).signatureRiskAccepted = true
    ;(baseline.release.publicReleaseSnapshot as Record<string, unknown>).signatureRiskAccepted =
      true

    const report = evaluateGaReadiness(baseline)
    expect(report.ready).toBe(true)
    expect(report.warnings.map((item) => item.code)).toContain('RELEASE_SIGNATURE_RISK_ACCEPTED')

    delete (baseline.release as Record<string, unknown>).signatureRiskAccepted
    expect(evaluateGaReadiness(baseline).ready).toBe(false)
  })

  it('blocks on unresolved P0/P1 but only warns on P2', () => {
    const baseline = readyBaseline()
    baseline.blockers.push(
      { level: 'P0', id: 'windows-signing', status: 'open' },
      { level: 'P2', id: 'growth', status: 'pending' }
    )
    const report = evaluateGaReadiness(baseline)
    expect(report.blockers.map((item) => item.code)).toContain('BASELINE_WINDOWS_SIGNING')
    expect(report.warnings.map((item) => item.code)).toContain('BASELINE_GROWTH')
    expect(report.ready).toBe(false)
  })

  it('does not let paid sales pass without credentials, legal terms and support', () => {
    const baseline = readyBaseline()
    baseline.production.externalConfiguration.wechatPayConfigured = false
    baseline.production.siteSettings.legalPages.operatorIdentityPresent = false
    baseline.production.siteSettings.support.email = null
    const report = evaluateGaReadiness(baseline)
    const codes = report.blockers.map((item) => item.code)
    expect(codes).toContain('GATE_COMMERCE_WECHAT_PAY_CONFIGURED')
    expect(codes).toContain('GATE_LEGAL_OPERATOR_IDENTITY')
    expect(codes).toContain('GATE_SUPPORT_REACHABLE_CHANNEL')
  })

  it('lets a free GA launch pass only when paid sales are verifiably closed', () => {
    const baseline = readyBaseline()
    baseline.paidSalesGate = {
      paidSalesEnabled: false,
      catalogItems: 0,
      productionVerification: 'merchant-api-read-only-verified-subject-unverified',
      purchaseEndpointsClosed: true,
      storefrontHidden: true
    } as typeof baseline.paidSalesGate
    baseline.blockers.push({
      level: 'P0',
      id: 'paid-credit-loop',
      status: 'blocked_external_credentials',
      scope: 'paid-ga'
    } as never)

    const report = evaluateGaReadiness(baseline, { profile: 'free-ga' })

    expect(report.ready).toBe(true)
    expect(report.profile).toBe('free-ga')
    expect(report.blockers).toEqual([])
    expect(report.warnings.map((item) => item.code)).toContain('PAID_SALES_DEFERRED_FOR_FREE_GA')
    expect(report.warnings.map((item) => item.code)).toContain('BASELINE_PAID_CREDIT_LOOP')
  })

  it('keeps paid sales as a blocker in the strict profile', () => {
    const baseline = readyBaseline()
    baseline.paidSalesGate = {
      paidSalesEnabled: false,
      catalogItems: 0,
      productionVerification: 'not-enabled',
      purchaseEndpointsClosed: true,
      storefrontHidden: true
    } as typeof baseline.paidSalesGate

    const report = evaluateGaReadiness(baseline)

    expect(report.ready).toBe(false)
    expect(report.blockers.map((item) => item.code)).toContain('GATE_COMMERCE_PAID_SALES_ENABLED')
  })

  it('defers hosted CI automation for free GA but keeps it blocking in the strict profile', () => {
    const baseline = readyBaseline()
    baseline.blockers.push({
      level: 'P0',
      id: 'ci-release-automation',
      status: 'blocked_external',
      scope: 'post-ga-automation'
    } as never)

    const freeReport = evaluateGaReadiness(baseline, { profile: 'free-ga' })
    expect(freeReport.ready).toBe(true)
    expect(freeReport.warnings.map((item) => item.code)).toContain('BASELINE_CI_RELEASE_AUTOMATION')

    const strictReport = evaluateGaReadiness(baseline)
    expect(strictReport.ready).toBe(false)
    expect(strictReport.blockers.map((item) => item.code)).toContain(
      'BASELINE_CI_RELEASE_AUTOMATION'
    )
  })

  it('does not treat free GA as closed when the storefront or purchase API is still open', () => {
    const baseline = readyBaseline()
    baseline.paidSalesGate = {
      paidSalesEnabled: false,
      catalogItems: 0,
      productionVerification: 'not-enabled',
      purchaseEndpointsClosed: false,
      storefrontHidden: true
    } as typeof baseline.paidSalesGate

    const report = evaluateGaReadiness(baseline, { profile: 'free-ga' })

    expect(report.ready).toBe(false)
    expect(report.blockers.map((item) => item.code)).toContain('GATE_COMMERCE_PAID_SALES_ENABLED')
  })

  it('still enforces the full paid loop when paid sales are enabled', () => {
    const baseline = readyBaseline()
    baseline.paidSalesGate = {
      paidSalesEnabled: true,
      catalogItems: 0,
      productionVerification: 'not-enabled',
      purchaseEndpointsClosed: false,
      storefrontHidden: false
    } as typeof baseline.paidSalesGate

    const report = evaluateGaReadiness(baseline, { profile: 'free-ga' })

    expect(report.ready).toBe(false)
    expect(report.blockers.map((item) => item.code)).toContain('GATE_COMMERCE_CATALOG_READY')
    expect(report.blockers.map((item) => item.code)).toContain('GATE_COMMERCE_PRODUCTION_VERIFIED')
  })

  it('keeps offsite recovery and network SLO as hard gates', () => {
    const baseline = readyBaseline()
    baseline.production.backup.offsiteReadBackVerified = false
    baseline.productionNetwork.status = 'improved-but-SLO-open'
    const report = evaluateGaReadiness(baseline)
    const codes = report.blockers.map((item) => item.code)
    expect(codes).toContain('GATE_BACKUP_OFFSITE_READBACK')
    expect(codes).toContain('GATE_NETWORK_NETWORK_SLO')
  })

  it('blocks a trusted-proxy edge that appends client-controlled forwarding headers', () => {
    const baseline = readyBaseline()
    baseline.production.securityBaseline.edgeForwardedFor = 'appended'
    const report = evaluateGaReadiness(baseline)
    expect(report.blockers.map((item) => item.code)).toContain('GATE_SECURITY_EDGE_FORWARDED_FOR')
  })

  it('blocks launch without two independently proven alert routes', () => {
    const baseline = readyBaseline()
    delete (baseline.production as Record<string, unknown>).alerting
    const report = evaluateGaReadiness(baseline)
    const codes = report.blockers.map((item) => item.code)
    expect(codes).toContain('GATE_ALERTING_TWO_INDEPENDENT_ROUTES')
    expect(codes).toContain('GATE_ALERTING_LIVE_DELIVERY_PROVEN')
  })

  it('allows free-ga to accept only the two named operations risks with a time-bounded owner record', () => {
    const baseline = readyBaseline() as ReturnType<typeof readyBaseline> & {
      acceptedRisks?: unknown[]
    }
    delete (baseline.production as Record<string, unknown>).alerting
    baseline.productionNetwork.status = 'improved-but-SLO-open'
    baseline.acceptedRisks = [
      {
        id: 'production-network-delivery',
        accepted: true,
        acceptedBy: 'product-owner',
        acceptedAt: '2026-10-27T00:00:00.000Z',
        reviewBy: '2999-01-01T00:00:00.000Z',
        reason: 'Free GA launch with measured p95 and a known tail',
        mitigation: 'Monitor and add CDN after launch'
      },
      {
        id: 'operations-alerting-and-offsite-recovery',
        accepted: true,
        acceptedBy: 'product-owner',
        acceptedAt: '2026-10-27T00:00:00.000Z',
        reviewBy: '2999-01-01T00:00:00.000Z',
        reason: 'Two webhook credentials are not available yet',
        mitigation: 'Daily health check until routes are configured'
      }
    ]

    const report = evaluateGaReadiness(baseline, { profile: 'free-ga' })
    expect(report.ready).toBe(true)
    expect(report.warnings.map((item) => item.code)).toContain(
      'ACCEPTED_RISK_PRODUCTION_NETWORK_DELIVERY'
    )
    expect(report.warnings.map((item) => item.code)).toContain(
      'ACCEPTED_RISK_OPERATIONS_ALERTING_AND_OFFSITE_RECOVERY'
    )

    const strict = evaluateGaReadiness(baseline)
    expect(strict.ready).toBe(false)
  })

  it('does not honour an expired free-ga risk acceptance', () => {
    const baseline = readyBaseline() as ReturnType<typeof readyBaseline> & {
      acceptedRisks?: unknown[]
    }
    baseline.productionNetwork.status = 'improved-but-SLO-open'
    baseline.acceptedRisks = [
      {
        id: 'production-network-delivery',
        accepted: true,
        acceptedBy: 'product-owner',
        acceptedAt: '2026-10-27T00:00:00.000Z',
        reviewBy: '2020-01-01T00:00:00.000Z',
        reason: 'expired',
        mitigation: 'none'
      }
    ]

    const report = evaluateGaReadiness(baseline, { profile: 'free-ga' })
    expect(report.ready).toBe(false)
  })
})

const evidenceDirectory = () => mkdtempSync(join(tmpdir(), 'soma-ga-evidence-'))
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString()

const writeValidEvidence = (directory: string) => {
  writeFileSync(
    join(directory, 'security.txt'),
    [
      'Contact: mailto:security@soma.restin.top',
      'Expires: ' + iso(30 * 24 * 60 * 60 * 1000),
      'Canonical: https://soma.restin.top/.well-known/security.txt'
    ].join('\n') + '\n'
  )
  writeFileSync(
    join(directory, 'offsite-restore-drill.json'),
    JSON.stringify({
      schema: 'soma-offsite-restore-drill/v1',
      drillId: 'drill-test',
      performedAt: iso(-10 * 60 * 1000),
      operator: 'ops-oncall',
      source: {
        backupHost: 'soma-prod-origin',
        archiveFile: 'backup.soma-pgbackup',
        archiveBytes: 1024,
        archiveSha256: 'a'.repeat(64),
        backupCreatedAt: iso(-2 * 60 * 60 * 1000)
      },
      readback: {
        downloadedFromOffsite: true,
        sha256: 'a'.repeat(64),
        bytes: 1024,
        matched: true
      },
      restore: {
        isolatedHost: 'soma-drill-host',
        database: 'soma_ops_restore_verify_test',
        restoredAt: iso(-5 * 60 * 1000),
        tables: 38,
        markerVerified: true,
        productionUntouched: true
      },
      result: 'passed'
    })
  )
  writeFileSync(
    join(directory, 'alert-route-delivery.json'),
    JSON.stringify({
      schema: 'soma-alert-route-check/v1',
      checkedAt: iso(-10 * 60 * 1000),
      incidentId: 'alert-test',
      liveDeliveryProven: true,
      routes: [
        {
          id: 'primary',
          host: 'alerts.one-monitor.example.net',
          provider: 'generic',
          delivered: true,
          status: 200
        },
        {
          id: 'secondary',
          host: 'paging.two-backup.example.org',
          provider: 'generic',
          delivered: true,
          status: 200
        }
      ]
    })
  )
}

describe('GA evidence overlay', () => {
  it('promotes only validated evidence into the baseline', () => {
    const directory = evidenceDirectory()
    try {
      writeValidEvidence(directory)
      const baseline = readyBaseline()
      const production = baseline.production as Record<string, unknown>
      ;(production.securityBaseline as Record<string, unknown>).securityTxt = 'missing'
      ;(production.backup as Record<string, unknown>).offsiteReadBackVerified = false
      ;(production.backup as Record<string, unknown>).offsiteDisasterRecoveryVerified = false
      delete production.alerting

      const errors = applyGaEvidence(baseline, { evidenceDirectory: directory })
      expect(errors).toEqual([])
      expect((production.securityBaseline as Record<string, unknown>).securityTxt).toBe(
        'published-valid'
      )
      expect((production.alerting as Record<string, unknown>).liveDeliveryProven).toBe(true)
      expect((production.backup as Record<string, unknown>).offsiteDisasterRecoveryVerified).toBe(
        true
      )
      expect(evaluateGaReadiness(baseline).ready).toBe(true)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('rejects native webhook evidence whose provider business code is not zero', () => {
    const directory = evidenceDirectory()
    try {
      writeValidEvidence(directory)
      const path = join(directory, 'alert-route-delivery.json')
      const evidence = JSON.parse(readFileSync(path, 'utf8'))
      evidence.routes[0] = {
        id: 'primary',
        host: 'alerts.one-monitor.example.net',
        provider: 'wecom',
        providerCode: 93000,
        delivered: true,
        status: 200
      }
      writeFileSync(path, JSON.stringify(evidence))

      const errors = applyGaEvidence(readyBaseline(), { evidenceDirectory: directory })

      expect(errors.join(' ')).toMatch(/alert-route-delivery/)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('rejects stale alert delivery evidence', () => {
    const directory = evidenceDirectory()
    try {
      writeValidEvidence(directory)
      const path = join(directory, 'alert-route-delivery.json')
      const evidence = JSON.parse(readFileSync(path, 'utf8'))
      evidence.checkedAt = iso(-8 * 24 * 60 * 60 * 1000)
      writeFileSync(path, JSON.stringify(evidence))

      const errors = applyGaEvidence(readyBaseline(), { evidenceDirectory: directory })

      expect(errors.join(' ')).toMatch(/alert-route-delivery/)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('fails closed on malformed evidence', () => {
    const directory = evidenceDirectory()
    try {
      writeFileSync(
        join(directory, 'security.txt'),
        'Contact: mailto:security@example.com\nExpires: 2020-01-01T00:00:00Z\nCanonical: http://x\n'
      )
      writeFileSync(join(directory, 'offsite-restore-drill.json'), '{"schema":"wrong"}')
      writeFileSync(
        join(directory, 'alert-route-delivery.json'),
        '{"schema":"soma-alert-route-check/v1","liveDeliveryProven":false,"routes":[]}'
      )

      const errors = applyGaEvidence(readyBaseline(), { evidenceDirectory: directory })
      const text = errors.join(' ')
      expect(text).toMatch(/security\.txt/)
      expect(text).toMatch(/offsite-restore-drill/)
      expect(text).toMatch(/alert-route-delivery/)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('reports malformed evidence JSON instead of throwing', () => {
    const directory = evidenceDirectory()
    try {
      writeFileSync(join(directory, 'offsite-restore-drill.json'), '{"schema":')
      writeFileSync(join(directory, 'alert-route-delivery.json'), 'not json at all')
      const errors = applyGaEvidence(readyBaseline(), { evidenceDirectory: directory })
      const text = errors.join(' ')
      expect(text).toMatch(/offsite-restore-drill: not valid JSON/)
      expect(text).toMatch(/alert-route-delivery: not valid JSON/)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})

describe('GA evidence templates', () => {
  it('scaffolds every required artifact and never validates as real evidence', () => {
    const root = mkdtempSync(join(tmpdir(), 'soma-ga-template-'))
    const directory = join(root, 'evidence')
    try {
      const created = writeEvidenceTemplates(directory)
      expect(created.files).toEqual([...GA_EVIDENCE_FILES])
      for (const file of created.files) {
        expect(readFileSync(join(directory, file), 'utf8')).toMatch(/TODO/)
      }
      const baseline = readyBaseline()
      const production = baseline.production as Record<string, unknown>
      ;(production.securityBaseline as Record<string, unknown>).securityTxt = 'missing'
      ;(production.backup as Record<string, unknown>).offsiteReadBackVerified = false
      delete production.alerting
      const errors = applyGaEvidence(baseline, { evidenceDirectory: directory })
      expect(errors.length).toBeGreaterThan(0)
      expect((production.securityBaseline as Record<string, unknown>).securityTxt).toBe('missing')
      expect((production.backup as Record<string, unknown>).offsiteReadBackVerified).toBe(false)
      expect(production.alerting).toBeUndefined()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('refuses to overwrite an existing evidence directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'soma-ga-template-'))
    try {
      writeEvidenceTemplates(root)
      expect(() => writeEvidenceTemplates(root)).toThrow()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('GA online probe paths', () => {
  it('probes the stable-channel manifest where the app and website read it', () => {
    expect(ONLINE_PROBE_PATHS).toContain('/app/stable/release-manifest.json')
    expect(ONLINE_PROBE_PATHS).not.toContain('/release-manifest.json')
    expect(ONLINE_PROBE_PATHS).not.toContain('/release.json')
    const appConfig = readFileSync(join(process.cwd(), 'src/shared/app-config.ts'), 'utf8')
    expect(appConfig).toContain('/stable/release-manifest.json')
  })
})

describe('GA online probe retries', () => {
  const timeoutError = () =>
    Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })

  it('passes when a transient timeout is followed by success', async () => {
    let calls = 0
    const fetchImpl = async () => {
      calls += 1
      if (calls === 1) throw timeoutError()
      return { ok: true, status: 200 }
    }

    const result = await probeOnline('https://soma.example', { fetchImpl, retryDelayMs: 0 })

    expect(result.status).toBe('pass')
    expect(result.failures).toEqual([])
    expect(calls).toBe(ONLINE_PROBE_PATHS.length + 1)
  })

  it('still fails after the bounded retry budget is exhausted', async () => {
    let calls = 0
    const fetchImpl = async () => {
      calls += 1
      throw timeoutError()
    }

    const result = await probeOnline('https://soma.example', { fetchImpl, retryDelayMs: 0 })

    expect(result.status).toBe('fail')
    expect(result.failures).toHaveLength(ONLINE_PROBE_PATHS.length)
    expect(calls).toBe(ONLINE_PROBE_PATHS.length * ONLINE_PROBE_ATTEMPTS)
  })

  it('does not retry or mask an HTTP failure', async () => {
    let calls = 0
    const fetchImpl = async () => {
      calls += 1
      return { ok: false, status: 503 }
    }

    const result = await probeOnline('https://soma.example', { fetchImpl, retryDelayMs: 0 })

    expect(result.status).toBe('fail')
    expect(result.failures[0].detail).toBe('HTTP 503')
    expect(calls).toBe(ONLINE_PROBE_PATHS.length)
  })
})
