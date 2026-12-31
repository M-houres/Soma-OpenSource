import { describe, expect, it, vi } from 'vitest'
import { DestinationPolicy } from '../../packages/notebook-network-sandbox/runtime/src/gateway/address-policy'
import { createRuntimeConfig } from '../../packages/notebook-network-sandbox/src/config'

import {
  DEFAULT_NOTEBOOK_NETWORK_SETTINGS,
  OPEN_SCIENCE_DOMAIN_GROUP_IDS,
  buildNotebookNetworkPolicy,
  destinationGrantAllows,
  normalizeDestinationGrants,
  normalizePendingNetworkApprovals,
  normalizeNotebookNetworkSettings,
  notebookNetworkSettingsAllowDomain,
  sanitizeNotebookNetworkCommandSummary,
  validateCustomAllowedDomain
} from './notebook-network'

import { OPEN_SCIENCE_DOMAIN_GROUP_IDS as settingDomainGroups } from './notebook-network-settings'

it('preserves the public domain group identity across the settings boundary', () => {
  expect(OPEN_SCIENCE_DOMAIN_GROUP_IDS).toBe(settingDomainGroups)
})

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async () => [{ address: '8.8.8.8', family: 4 }])
}))

describe('disabled automatic domain access', () => {
  it.each([
    ['rest.uniprot.org', 'rest.uniprot.org', 'www.uniprot.org'],
    ['*.ncbi.nlm.nih.gov', 'eutils.ncbi.nlm.nih.gov', 'www.nih.gov'],
    ['*.uniprot.org', 'rest.uniprot.org', 'www.rcsb.org']
  ])('asks for %s despite overlapping built-in rules', async (disabled, host, sibling) => {
    const settings = normalizeNotebookNetworkSettings({ disabledOpenScienceDomains: [disabled] })
    const inspect = (value: typeof settings): DestinationPolicy =>
      new DestinationPolicy(
        createRuntimeConfig({
          policy: buildNotebookNetworkPolicy(value),
          resources: { root: '/resources' }
        })
      )

    expect
      .soft(await inspect(settings).inspect(host, 443))
      .toMatchObject({ kind: 'ask', source: 'explicit', host })
    expect.soft(notebookNetworkSettingsAllowDomain(settings, host)).toBe(false)
    expect(await inspect(settings).inspect(sibling, 443)).toMatchObject({ kind: 'allow' })

    // A later explicit approval remains effective; turning off auto-allow is not a permanent ban.
    const approved = { ...settings, allowedDomains: [host] }
    expect(await inspect(approved).inspect(host, 443)).toMatchObject({ kind: 'allow' })
    expect(notebookNetworkSettingsAllowDomain(approved, host)).toBe(true)
  })
})

describe('notebook network policy', () => {
  it('passes the application default policy to the sandbox including label wildcards', () => {
    expect(() =>
      createRuntimeConfig({
        policy: buildNotebookNetworkPolicy(DEFAULT_NOTEBOOK_NETWORK_SETTINGS),
        resources: { root: '/resources' }
      })
    ).not.toThrow()
  })

  it('enables every Open-Science domain group by default', () => {
    const policy = buildNotebookNetworkPolicy(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)

    expect(policy.allowedDomains).toContain('pypi.org')
    expect(policy.allowedDomains).toContain('rest.uniprot.org')
    expect(policy.allowedDomains).toContain('clinicaltrials.gov')
  })

  it('removes disabled groups and individual built-in domains', () => {
    const policy = buildNotebookNetworkPolicy({
      allowedDomains: ['research.example'],
      disabledOpenScienceDomainGroups: ['literature'],
      disabledOpenScienceDomains: ['rest.uniprot.org']
    })

    expect(policy.allowedDomains).toContain('research.example')
    expect(policy.allowedDomains).not.toContain('api.crossref.org')
    expect(policy.allowedDomains).not.toContain('rest.uniprot.org')
  })

  it('keeps the required package-registry group enabled', () => {
    const settings = normalizeNotebookNetworkSettings({
      disabledOpenScienceDomainGroups: ['packageRegistries'],
      disabledOpenScienceDomains: ['pypi.org']
    })

    expect(settings.disabledOpenScienceDomainGroups).toEqual([])
    expect(settings.disabledOpenScienceDomains).toEqual([])
    expect(buildNotebookNetworkPolicy(settings).allowedDomains).toContain('pypi.org')
  })

  it('allows only catalogued package-mirror redirect hosts', () => {
    const policy = buildNotebookNetworkPolicy(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)

    expect(policy.allowedDomains).toContain('mirrors.nju.edu.cn')
    expect(policy.allowedDomains).not.toContain('redirect.example')
  })

  it('rejects URLs, wildcards, local targets, IP literals, and single-label domains', () => {
    expect(validateCustomAllowedDomain('https://example.com')).toEqual({
      ok: false,
      reason: 'format'
    })
    expect(validateCustomAllowedDomain('*.example.com')).toEqual({ ok: false, reason: 'format' })
    expect(validateCustomAllowedDomain('localhost')).toEqual({ ok: false, reason: 'reserved' })
    expect(validateCustomAllowedDomain('127.0.0.1')).toEqual({ ok: false, reason: 'reserved' })
    expect(validateCustomAllowedDomain('intranet')).toEqual({ ok: false, reason: 'format' })
    expect(validateCustomAllowedDomain('hooks.slack.com')).toEqual({
      ok: true,
      hostname: 'hooks.slack.com'
    })
  })

  it('normalizes safe international and case-variant hostnames', () => {
    expect(validateCustomAllowedDomain('DATA.Example.COM')).toEqual({
      ok: true,
      hostname: 'data.example.com'
    })
    expect(validateCustomAllowedDomain('例子.测试')).toEqual({
      ok: true,
      hostname: 'xn--fsqu00a.xn--0zwm56d'
    })
  })

  it('sanitizes persisted settings and preserves only known built-in switches', () => {
    expect(
      normalizeNotebookNetworkSettings({
        allowedDomains: ['DATA.Example.COM', 'localhost', 'data.example.com'],
        disabledOpenScienceDomainGroups: ['literature', 'unknown'],
        disabledOpenScienceDomains: ['rest.uniprot.org', 'unknown.example']
      })
    ).toEqual({
      allowedDomains: ['data.example.com'],
      disabledOpenScienceDomainGroups: ['literature'],
      disabledOpenScienceDomains: ['rest.uniprot.org']
    })
  })

  it('does not give unknown public reads persistent target or preview permission', async () => {
    const settings = DEFAULT_NOTEBOOK_NETWORK_SETTINGS
    const policy = buildNotebookNetworkPolicy(settings)
    const destination = new DestinationPolicy(policy)

    expect(await destination.inspect('unknown.research.example', 443)).toMatchObject({
      kind: 'ask',
      source: 'unknown'
    })
    expect(notebookNetworkSettingsAllowDomain(settings, 'unknown.research.example')).toBe(false)
    expect(buildNotebookNetworkPolicy(settings)).toEqual(policy)
  })

  it('leaves public domains to request inspection and target approval', () => {
    const policy = buildNotebookNetworkPolicy(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)

    expect(policy.deniedDomains).toEqual([])
    expect(policy.deniedDomainReasons).toEqual({})
  })
})

describe('private trust persistence contract', () => {
  it('preserves historical defaults and never promotes a private grant to a public domain grant', () => {
    expect(normalizeNotebookNetworkSettings({})).toEqual(DEFAULT_NOTEBOOK_NETWORK_SETTINGS)
    const rule = { hostname: 'lab.internal.example', port: 8443, approvedAddresses: ['10.32.0.7'] }
    const settings = normalizeNotebookNetworkSettings({ trustedPrivateDestinations: [rule] })
    expect(buildNotebookNetworkPolicy(settings).trustedPrivateDestinations).toEqual([rule])
    expect(notebookNetworkSettingsAllowDomain(settings, rule.hostname)).toBe(false)
    expect(settings.allowedDomains).toEqual([])
    expect(normalizeNotebookNetworkSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings)
  })
  it('fails closed for ambiguous duplicate services and malformed records', () => {
    const rule = { hostname: 'lab.internal.example', port: 8443, approvedAddresses: ['10.32.0.7'] }
    expect(
      normalizeNotebookNetworkSettings({
        trustedPrivateDestinations: [rule, { ...rule, approvedAddresses: ['10.32.0.8'] }]
      }).trustedPrivateDestinations
    ).toEqual([])
    expect(
      normalizeNotebookNetworkSettings({ trustedPrivateDestinations: [{ ...rule, port: 0 }] })
        .trustedPrivateDestinations
    ).toEqual([])
  })
  it('preserves an exact shared HTTP model destination without weakening private review', () => {
    const shared = {
      hostname: 'gateway.example',
      port: 8080,
      protocol: 'http' as const,
      sharedWithAgent: true as const,
      approvedAddresses: []
    }
    const privateRule = {
      hostname: 'gateway.example',
      port: 8080,
      protocol: 'http' as const,
      approvedAddresses: ['10.32.0.7']
    }
    const settings = normalizeNotebookNetworkSettings({
      trustedPrivateDestinations: [shared, privateRule]
    })
    expect(settings.trustedPrivateDestinations).toEqual([privateRule, shared])
    expect(
      normalizeNotebookNetworkSettings({
        trustedPrivateDestinations: [
          shared,
          { ...shared, sharedWithAgent: undefined, approvedAddresses: [] }
        ]
      }).trustedPrivateDestinations
    ).toEqual([shared])
    expect(
      normalizeNotebookNetworkSettings({
        trustedPrivateDestinations: [shared, shared]
      }).trustedPrivateDestinations
    ).toEqual([])
    expect(
      normalizeNotebookNetworkSettings({
        trustedPrivateDestinations: [{ ...shared, protocol: 'https' }]
      }).trustedPrivateDestinations
    ).toEqual([])
  })
})

describe('destination grant persistence contract', () => {
  const grant = {
    id: 'grant-1',
    hostname: 'api.example',
    port: 8443,
    protocol: 'http' as const,
    approvedAddresses: ['93.184.216.34'],
    scope: 'global' as const,
    projectId: 'project-1',
    sessionId: 'session-1',
    recordId: 'record-1',
    createdAt: 100
  }

  it('normalizes exact grants and preserves project and global scopes', () => {
    const projectGrant = {
      ...grant,
      id: 'grant-2',
      scope: 'project' as const,
      projectId: 'project-2'
    }
    const normalized = normalizeDestinationGrants([grant, projectGrant])
    expect(normalized).toEqual([grant, projectGrant])
    expect(destinationGrantAllows(grant, 'other-project', 'API.EXAMPLE', 8443, 'http')).toBe(true)
    expect(destinationGrantAllows(projectGrant, 'project-1', 'api.example', 8443, 'http')).toBe(
      false
    )
    expect(destinationGrantAllows(grant, 'project-1', 'api.example', 8443, 'https')).toBe(false)
    expect(
      destinationGrantAllows({ ...grant, revokedAt: 200 }, 'project-1', 'api.example', 8443, 'http')
    ).toBe(false)
  })

  it('fails closed for duplicate or malformed grants', () => {
    expect(normalizeDestinationGrants([grant, { ...grant, port: 9443 }])).toEqual([])
    expect(normalizeDestinationGrants([{ ...grant, port: 0 }])).toEqual([])
    expect(normalizeDestinationGrants([{ ...grant, scope: 'session' }])).toEqual([])
    expect(
      normalizeDestinationGrants([{ ...grant, hostname: 'https://api.example/path' }])
    ).toEqual([])
  })

  it('keeps project-scoped grants out of the unscoped sandbox policy', async () => {
    const settings = normalizeNotebookNetworkSettings({ destinationGrants: [grant] })
    const policy = buildNotebookNetworkPolicy(settings)
    const config = createRuntimeConfig({
      policy,
      resources: { root: '/resources' }
    })
    const runtimePolicy = new DestinationPolicy(config)

    expect(settings.destinationGrants).toEqual([grant])
    expect(policy).not.toHaveProperty('destinationGrants')
    expect(config).not.toHaveProperty('destinationGrants')
    expect(await runtimePolicy.inspect('api.example', 8443)).toMatchObject({ kind: 'ask' })
  })
})

describe('pending network approval contracts', () => {
  const approval = {
    version: 1 as const,
    kind: 'notebook-network' as const,
    requestId: 'approval-1',
    state: 'continuing' as const,
    decision: 'allow-once' as const,
    sessionId: 'session-1',
    projectId: 'project-1',
    hostname: 'data.example.org',
    port: 443,
    protocol: 'https' as const,
    runtime: 'python' as const,
    commandFingerprint: 'a'.repeat(64),
    commandSummary: 'python --output-data data.example.org',
    executionId: 'execution-1',
    agentFrameId: 'root-frame',
    messageBranchId: 'branch-1',
    promptMessageId: 'prompt-1',
    createdAt: 100,
    expiresAt: 200
  }

  it('normalizes exact execution-bound approval records', () => {
    expect(normalizePendingNetworkApprovals([approval])).toEqual([approval])
  })

  it('fails closed for malformed, duplicate or inconsistent records', () => {
    expect(normalizePendingNetworkApprovals([approval, approval])).toEqual([])
    expect(normalizePendingNetworkApprovals([{ ...approval, expiresAt: 100 }])).toEqual([])
    expect(normalizePendingNetworkApprovals([{ ...approval, state: 'pending' }])).toEqual([])
    expect(
      normalizePendingNetworkApprovals([{ ...approval, commandFingerprint: 'not-a-digest' }])
    ).toEqual([])
  })

  it('persists only a redacted operational command summary', () => {
    const summary = sanitizeNotebookNetworkCommandSummary(
      'curl --silent --token super-secret https://data.example.org/private/patient.csv?key=secret-value'
    )
    expect(summary).toBe('curl --silent data.example.org')
    expect(summary).not.toContain('secret')
    expect(summary).not.toContain('/private/')
  })
})
