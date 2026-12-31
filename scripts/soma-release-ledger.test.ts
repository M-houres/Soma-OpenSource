import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  auditProductionRelease,
  buildReleaseManifest,
  buildProvenanceBindingBlockers,
  catalogInventoryBlockers,
  caseResourceLockBlockers,
  declaredStringBody,
  finalizeReleaseLedger,
  generatedCatalogIds,
  hashTree,
  releaseManifestBlockers,
  resolvePreviousVersion,
  resolveWindowsSignatureReport,
  skillMetadataIndexBlockers,
  websiteVersionBlockers,
  windowsSignatureBlockers
} from './soma-release-ledger.mjs'

describe('Soma release ledger helpers', () => {
  const roots: string[] = []
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  })

  const root = (): string => {
    const value = mkdtempSync(join(tmpdir(), 'soma-release-ledger-'))
    roots.push(value)
    return value
  }

  it('shows CLI help without writing release artifacts', () => {
    const directory = root()
    const distDirectory = join(directory, 'dist')
    mkdirSync(distDirectory, { recursive: true })
    const result = spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL('./soma-release-ledger.mjs', import.meta.url)),
        '--help',
        '--dist',
        distDirectory
      ],
      { encoding: 'utf8' }
    )

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Usage: node scripts/soma-release-ledger.mjs')
    expect(existsSync(join(distDirectory, 'release-ledger.json'))).toBe(false)
    expect(existsSync(join(distDirectory, 'release-manifest.json'))).toBe(false)
  })

  it('keeps the candidate release sequence fail-closed and migration-gated', () => {
    const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
      .scripts as Record<string, string>
    const sequence = scripts['release:candidate'].split(' && ')
    expect(sequence.map((command) => command.split(' ').slice(0, 5).join(' '))).toEqual([
      'npm run build:win',
      'node scripts/windows-installer-smoke.mjs --installer-dir dist',
      'npm run release:ledger',
      'npm run release:manifest:verify'
    ])
    expect(scripts['release:ledger']).toContain('--require-eligible')
    expect(scripts['release:manifest:verify']).toContain('--require-eligible')
    for (const name of ['release:ledger:verify', 'release:production:verify']) {
      expect(scripts[name]).toContain('--require-eligible')
      expect(scripts[name]).toContain('--manifest dist/release-manifest.verify.json')
    }
    expect(scripts['release:manifest:verify']).not.toContain('--require-website-aligned')
    expect(scripts['release:launch:verify']).toContain('--require-website-aligned')
    expect(scripts['release:launch:verify']).toContain('--allow-non-runtime-source-commits')
  })

  const releaseCase = (overrides: Record<string, unknown> = {}) => ({
    id: 'case-alpha-001',
    version: '1.0.0',
    compatibility: { runtimes: ['node'] },
    requiredResources: { skills: [], connectors: [] },
    ...overrides
  })

  const releaseLock = (overrides: Record<string, unknown> = {}) => ({
    schemaVersion: 1,
    caseId: 'case-alpha-001',
    caseVersion: '1.0.0',
    resources: [],
    resourceRationale: 'Locked scripts do not call Soma Skills or Connectors.',
    runtimes: [{ name: 'node', version: '24.15.0', target: 'windows-x64' }],
    modelPolicy: {
      executionDependency: false,
      rationale: 'The deterministic result is produced by locked scripts only.'
    },
    ...overrides
  })

  const manifestLedger = () => {
    const sha512 = `${'A'.repeat(86)}==`
    return {
      generatedAt: '2026-10-24T00:00:00.000Z',
      product: {
        version: '1.0.0',
        source: {
          commit: 'a'.repeat(40),
          tree: 'b'.repeat(40),
          branch: 'soma/main',
          dirty: false,
          dirtyEntries: 0
        }
      },
      website: {
        commit: 'a'.repeat(40),
        branch: 'soma/main',
        dirty: false,
        dirtyEntries: 0,
        advertisedVersion: '1.0.0',
        catalog: {
          path: 'assets/catalog.js',
          sha256: 'a'.repeat(64),
          skills: 1,
          connectors: 1,
          coverage: {
            skillsNotCuratedByWebsite: [],
            unknownWebsiteSkills: [],
            connectorsNotCuratedByWebsite: [],
            unknownWebsiteConnectors: []
          }
        }
      },
      runtime: { managedCodex: '1.0.0' },
      content: {
        skills: {
          directoryCount: 491,
          manifestSha256: 'c'.repeat(64),
          metadataIndexSha256: 'd'.repeat(64),
          metadataIndexSkillCount: 491,
          treeSha256: '1'.repeat(64),
          fileCount: 3397
        },
        connectors: {
          ids: ['pubmed'],
          sourcePath: 'packages/connector-builtins/src/catalog.ts',
          sourceSha256: '2'.repeat(64)
        },
        cases: []
      },
      assets: {
        installer: {
          name: 'Soma-1.0.0-win-x64-setup.exe',
          bytes: 10,
          sha256: '3'.repeat(64),
          sha512Base64: sha512
        },
        blockmap: {
          name: 'Soma-1.0.0-win-x64-setup.exe.blockmap',
          bytes: 5,
          sha256: '4'.repeat(64),
          sha512Base64: sha512
        },
        latest: {
          bytes: 20,
          sha256: '5'.repeat(64),
          parsed: {
            version: '1.0.0',
            files: [{ url: 'Soma-1.0.0-win-x64-setup.exe', size: 10, sha512 }]
          }
        },
        versionJson: {
          sha256: '6'.repeat(64),
          parsed: {
            version: '1.0.0',
            releaseDate: '2026-10-24T00:00:00.000Z',
            notes: 'Notes',
            downloads: {
              'win-x64': {
                url: 'https://example.test/Soma-1.0.0-win-x64-setup.exe',
                size: 10,
                sha256: '3'.repeat(64)
              }
            }
          }
        },
        checksums: { sha256: '7'.repeat(64), entries: 3 },
        buildProvenance: {
          name: 'soma-build-provenance.json',
          bytes: 123,
          sha256: '8'.repeat(64),
          parsed: {
            schemaVersion: 1,
            kind: 'soma-build-provenance-attestation',
            product: { name: 'Soma', version: '1.0.0' },
            source: {
              commit: 'a'.repeat(40),
              tree: 'b'.repeat(40),
              branch: 'soma/main',
              dirty: false,
              dirtyEntries: 0
            },
            dependencyLock: { path: 'package-lock.json', sha256: '9'.repeat(64) },
            build: { completedAt: '2026-10-24T00:01:00.000Z' },
            packagedResource: {
              path: 'win-unpacked/resources/soma-build-provenance.json',
              bytes: 123,
              sha256: '6'.repeat(64)
            },
            artifacts: {
              installer: {
                name: 'Soma-1.0.0-win-x64-setup.exe',
                bytes: 10,
                sha256: '3'.repeat(64)
              },
              blockmap: {
                name: 'Soma-1.0.0-win-x64-setup.exe.blockmap',
                bytes: 5,
                sha256: '4'.repeat(64)
              }
            }
          }
        }
      },
      rollback: { previousVersion: '0.37.3' },
      signing: { windows: 'unsigned', report: null },
      production: null,
      releaseEligible: false,
      blockers: [{ code: 'WINDOWS_INSTALLER_UNSIGNED', detail: 'unsigned' }]
    }
  }

  it('accepts a statically empty curation map and rejects malformed declarations', () => {
    const directory = root()
    writeFileSync(
      join(directory, 'curation.ts'),
      'export const SOMA_MARKETPLACE_SKILL_EXCLUSIONS: ReadonlyMap<string, string> = new Map()\n'
    )
    const accepted: Array<{ code: string; detail: string }> = []
    expect(
      declaredStringBody(
        directory,
        'curation.ts',
        'SOMA_MARKETPLACE_SKILL_EXCLUSIONS',
        'SKILLS_CURATION_MISSING',
        accepted,
        { allowStaticallyEmptyMap: true }
      )
    ).toBe('')
    expect(accepted).toEqual([])

    writeFileSync(
      join(directory, 'bad.ts'),
      'export const SOMA_MARKETPLACE_SKILL_EXCLUSIONS = new Map(foo)\n'
    )
    const rejected: Array<{ code: string; detail: string }> = []
    expect(
      declaredStringBody(
        directory,
        'bad.ts',
        'SOMA_MARKETPLACE_SKILL_EXCLUSIONS',
        'SKILLS_CURATION_MISSING',
        rejected,
        { allowStaticallyEmptyMap: true }
      )
    ).toBeNull()
    expect(rejected.map(({ code }) => code)).toEqual(['SKILLS_CURATION_MISSING'])
  })

  it('hashes a tree deterministically and detects content changes', () => {
    const first = root()
    const second = root()
    mkdirSync(join(first, 'a'))
    mkdirSync(join(second, 'a'))
    writeFileSync(join(first, 'a', 'one.txt'), 'same')
    writeFileSync(join(second, 'a', 'one.txt'), 'same')
    expect(hashTree(first)).toEqual(hashTree(second))
    writeFileSync(join(first, 'a', 'one.txt'), 'changed')
    expect(hashTree(first).sha256).not.toBe(hashTree(second).sha256)
  })

  it('never marks a dirty or incomplete ledger as release eligible', () => {
    const ledger = finalizeReleaseLedger({
      releaseEligible: true,
      blockers: [{ code: 'PRODUCT_WORKTREE_DIRTY', detail: 'uncommitted' }]
    })
    expect(ledger.releaseEligible).toBe(false)
    expect(ledger.blockers[0].code).toBe('PRODUCT_WORKTREE_DIRTY')
  })

  it('accepts only a signature verified for the staged installer', () => {
    expect(windowsSignatureBlockers('unsigned')).toEqual([
      expect.objectContaining({ code: 'WINDOWS_INSTALLER_UNSIGNED' })
    ])
    expect(windowsSignatureBlockers('signed')).toEqual([])
    // A manual acceptance string is just an unknown state now: publication cannot assert a
    // signature the installer never received.
    expect(windowsSignatureBlockers('unsigned-accepted')).toEqual([
      expect.objectContaining({ code: 'WINDOWS_SIGNATURE_UNKNOWN' })
    ])
    expect(windowsSignatureBlockers('missing')).toEqual([
      expect.objectContaining({ code: 'WINDOWS_SIGNATURE_REPORT_MISSING' })
    ])
  })

  it('binds the Authenticode report to the exact installer identity', () => {
    const installer = { name: 'Soma-1.0.0-win-x64-setup.exe', sha256: 'a'.repeat(64) }
    const report = {
      schemaVersion: 1,
      kind: 'windows-authenticode-verification',
      status: 'valid',
      installer
    }
    expect(resolveWindowsSignatureReport(report, installer)).toBe('signed')
    expect(
      resolveWindowsSignatureReport(
        { ...report, installer: { ...installer, sha256: 'b'.repeat(64) } },
        installer
      )
    ).toBe('mismatch')
    expect(resolveWindowsSignatureReport({ ...report, status: 'unsigned' }, installer)).toBe(
      'unsigned'
    )
    expect(resolveWindowsSignatureReport(null, installer)).toBe('missing')
  })

  it('accepts the current or previous website version during a candidate release', () => {
    expect(websiteVersionBlockers(null, '1.0.1', '1.0.0')).toEqual([
      expect.objectContaining({ code: 'WEBSITE_VERSION_MISSING' })
    ])
    expect(websiteVersionBlockers('1.0.1', '1.0.1', '1.0.0')).toEqual([])
    expect(websiteVersionBlockers('1.0.0', '1.0.1', '1.0.0')).toEqual([])
    expect(websiteVersionBlockers('1.0.0', '1.0.1', undefined)).toEqual([
      expect.objectContaining({ code: 'WEBSITE_VERSION_MISMATCH' })
    ])
    expect(websiteVersionBlockers('0.9.9', '1.0.1', '1.0.0')).toEqual([
      expect.objectContaining({ code: 'WEBSITE_VERSION_MISMATCH' })
    ])
    expect(websiteVersionBlockers('1.0.0', '1.0.1', '1.0.0', { allowPrevious: false })).toEqual([
      expect.objectContaining({ code: 'WEBSITE_VERSION_MISMATCH' })
    ])
  })

  it('resolves the rollback point from the published snapshot instead of a hard-coded version', () => {
    const repo = root()
    mkdirSync(join(repo, 'website', 'data'), { recursive: true })
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ version: '1.6.7' }))
    writeFileSync(
      join(repo, 'website', 'data', 'public-release.json'),
      JSON.stringify({ version: '1.6.6' })
    )

    expect(resolvePreviousVersion(repo)).toMatchObject({
      version: '1.6.6',
      source: 'website/data/public-release.json'
    })
    expect(resolvePreviousVersion(repo, '1.6.5')).toMatchObject({
      version: '1.6.5',
      source: 'argument'
    })
    expect(resolvePreviousVersion(repo, '1.6.7').version).toBeNull()
    expect(resolvePreviousVersion(repo, '1.6.8').version).toBeNull()

    writeFileSync(
      join(repo, 'website', 'data', 'public-release.json'),
      JSON.stringify({ version: '1.6.7' })
    )
    expect(resolvePreviousVersion(repo).version).toBeNull()
  })

  it('derives one release manifest from the ledger without losing updater compatibility', () => {
    const ledger = manifestLedger()
    const manifest = buildReleaseManifest(ledger, {
      ledgerPath: 'dist/release-ledger.json',
      ledgerSha256: 'f'.repeat(64)
    })
    expect(manifest).toMatchObject({
      kind: 'soma-release-manifest',
      version: '1.0.0',
      releaseId: `soma-1.0.0-${'a'.repeat(12)}`,
      downloads: { 'win-x64': { size: 10, sha256: '3'.repeat(64) } },
      release: {
        clean: true,
        ledger: { path: 'dist/release-ledger.json', sha256: 'f'.repeat(64) },
        buildProvenance: {
          sha256: '8'.repeat(64),
          commit: 'a'.repeat(40),
          tree: 'b'.repeat(40),
          clean: true,
          packagedResourceSha256: '6'.repeat(64)
        },
        releaseEligible: false
      },
      artifacts: {
        installer: { bytes: 10 },
        buildProvenance: { name: 'soma-build-provenance.json', bytes: 123, sha256: '8'.repeat(64) }
      },
      content: { skills: { count: 491 }, connectors: { count: 1 }, cases: { count: 0 } }
    })
    expect(releaseManifestBlockers(manifest)).toEqual([])
  })

  it('rejects a manifest whose feed or installer bytes disagree', () => {
    const ledger = manifestLedger()
    const manifest = buildReleaseManifest(ledger, {
      ledgerPath: 'dist/release-ledger.json',
      ledgerSha256: 'f'.repeat(64)
    })
    manifest.artifacts.updateFeed.files[0].size = 11
    expect(releaseManifestBlockers(manifest)).toEqual([
      expect.objectContaining({ code: 'RELEASE_MANIFEST_FEED_MISMATCH' })
    ])
    manifest.artifacts.updateFeed.files[0].size = 10
    manifest.downloads['win-x64'].sha256 = '9'.repeat(64)
    expect(releaseManifestBlockers(manifest)).toEqual([
      expect.objectContaining({ code: 'RELEASE_MANIFEST_INSTALLER_MISMATCH' })
    ])
  })

  it('allows the previous stable website version for a candidate, but not for a final launch', () => {
    const ledger = manifestLedger()
    ledger.website.advertisedVersion = '0.37.3'
    const manifest = buildReleaseManifest(ledger, {
      ledgerPath: 'dist/release-ledger.json',
      ledgerSha256: 'f'.repeat(64)
    })
    expect(releaseManifestBlockers(manifest)).toEqual([])
    expect(releaseManifestBlockers(manifest, { requireWebsiteAligned: true })).toEqual([
      expect.objectContaining({ code: 'WEBSITE_VERSION_MISMATCH' })
    ])

    ledger.website.advertisedVersion = '0.9.0'
    expect(() =>
      buildReleaseManifest(ledger, {
        ledgerPath: 'dist/release-ledger.json',
        ledgerSha256: 'f'.repeat(64)
      })
    ).toThrow(/WEBSITE_VERSION_MISMATCH/)
  })

  it('allows a dirty website only for the explicit internal-unsigned manifest path', () => {
    const ledger = manifestLedger()
    ledger.website.dirty = true
    ledger.website.dirtyEntries = 4
    expect(() =>
      buildReleaseManifest(ledger, {
        ledgerPath: 'dist/release-ledger.json',
        ledgerSha256: 'f'.repeat(64)
      })
    ).toThrow(/RELEASE_MANIFEST_WEBSITE_DIRTY/)

    const manifest = buildReleaseManifest(ledger, {
      ledgerPath: 'dist/release-ledger.json',
      ledgerSha256: 'f'.repeat(64),
      allowDirtyWebsite: true
    })
    expect(manifest.website).toMatchObject({ clean: false, sourceEntries: 4 })
    expect(releaseManifestBlockers(manifest, { allowDirtyWebsite: true })).toEqual([])
  })

  it('rejects a release manifest when the website omits product resources', () => {
    const ledger = manifestLedger()
    ledger.website.catalog.coverage.skillsNotCuratedByWebsite = ['new-skill']
    expect(() =>
      buildReleaseManifest(ledger, {
        ledgerPath: 'dist/release-ledger.json',
        ledgerSha256: 'f'.repeat(64)
      })
    ).toThrow(/WEBSITE_SKILLS_INCOMPLETE/)
  })

  it('rejects a release manifest without a complete website coverage declaration', () => {
    const ledger = manifestLedger()
    delete ledger.website.catalog.coverage
    expect(() =>
      buildReleaseManifest(ledger, {
        ledgerPath: 'dist/release-ledger.json',
        ledgerSha256: 'f'.repeat(64)
      })
    ).toThrow(/RELEASE_MANIFEST_WEBSITE_COVERAGE_INVALID/)
  })

  it('rejects a manifest without a bound build provenance artifact', () => {
    const ledger = manifestLedger()
    const manifest = buildReleaseManifest(ledger, {
      ledgerPath: 'dist/release-ledger.json',
      ledgerSha256: 'f'.repeat(64)
    })
    delete manifest.artifacts.buildProvenance
    expect(releaseManifestBlockers(manifest)).toEqual([
      expect.objectContaining({ code: 'RELEASE_MANIFEST_PROVENANCE_ARTIFACT_MISSING' })
    ])

    const released = buildReleaseManifest(ledger, {
      ledgerPath: 'dist/release-ledger.json',
      ledgerSha256: 'f'.repeat(64)
    })
    released.release.buildProvenance.commit = 'c'.repeat(40)
    expect(releaseManifestBlockers(released)).toEqual([
      expect.objectContaining({ code: 'RELEASE_MANIFEST_PROVENANCE_SOURCE_MISMATCH' })
    ])
  })

  it('binds the build provenance to the ledger source and dependency lock', () => {
    const provenance = manifestLedger().assets.buildProvenance
    expect(
      buildProvenanceBindingBlockers(provenance, {
        source: { commit: 'a'.repeat(40), tree: 'b'.repeat(40) },
        dependencyLock: { sha256: '9'.repeat(64) }
      })
    ).toEqual([])
    expect(
      buildProvenanceBindingBlockers(provenance, {
        source: { commit: 'c'.repeat(40), tree: 'b'.repeat(40) },
        dependencyLock: { sha256: '0'.repeat(64) }
      })
    ).toEqual([
      expect.objectContaining({ code: 'BUILD_PROVENANCE_SOURCE_MISMATCH' }),
      expect.objectContaining({ code: 'BUILD_PROVENANCE_DEPENDENCY_LOCK_MISMATCH' })
    ])
  })

  it('refuses to derive a manifest from an unbound or incomplete ledger', () => {
    expect(() => buildReleaseManifest(manifestLedger())).toThrow(/incomplete/)
    expect(() =>
      buildReleaseManifest(manifestLedger(), {
        ledgerPath: 'dist/release-ledger.json',
        ledgerSha256: 'not-a-hash'
      })
    ).toThrow(/incomplete/)
  })

  it('keeps an empty ledger eligible only when there are no blockers', () => {
    expect(finalizeReleaseLedger({ releaseEligible: false, blockers: [] })).toMatchObject({
      releaseEligible: true,
      blockers: []
    })
  })

  it('accepts an empty lock when a case declares no Soma resources', () => {
    const result = caseResourceLockBlockers(releaseCase(), releaseLock())
    expect(result).toEqual({ blockers: [], count: 0 })
  })

  it('requires every declared Skill and Connector to be pinned', () => {
    const result = caseResourceLockBlockers(
      releaseCase({
        requiredResources: {
          skills: [{ id: 'pubmed-search', required: true }],
          connectors: [{ id: 'pubmed', required: true }]
        }
      }),
      releaseLock({
        resources: [
          {
            kind: 'skill',
            id: 'pubmed-search',
            version: '1.0.0',
            contentDigest: 'a'.repeat(64),
            source: 'featured',
            snapshotId: null
          }
        ]
      })
    )
    expect(result.blockers).toEqual([
      expect.objectContaining({
        code: 'CASE_RESOURCE_REQUIREMENT_UNPINNED',
        detail: expect.stringContaining('connector:pubmed')
      })
    ])
  })

  it('rejects pins that the case manifest does not declare', () => {
    const result = caseResourceLockBlockers(
      releaseCase(),
      releaseLock({
        resources: [
          {
            kind: 'skill',
            id: 'unused-skill',
            version: '1.0.0',
            contentDigest: 'b'.repeat(64),
            source: 'featured',
            snapshotId: null
          }
        ]
      })
    )
    expect(result.blockers).toEqual([
      expect.objectContaining({ code: 'CASE_RESOURCE_LOCK_UNDECLARED' })
    ])
  })

  it('rejects malformed locks instead of treating them as empty', () => {
    const result = caseResourceLockBlockers(
      { requiredResources: { skills: [], connectors: [] } },
      { schemaVersion: 1, resources: 'not-an-array' }
    )
    expect(result.blockers).toEqual([
      expect.objectContaining({ code: 'CASE_RESOURCE_LOCK_INVALID' })
    ])
  })

  it('rejects a lock that is not bound to the case, runtime and model policy', () => {
    const result = caseResourceLockBlockers(
      releaseCase({ compatibility: { runtimes: ['python'] } }),
      releaseLock({ caseVersion: '0.9.0', runtimes: [], resourceRationale: '' })
    )
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'CASE_RESOURCE_LOCK_IDENTITY' }),
        expect.objectContaining({ code: 'CASE_RESOURCE_LOCK_RATIONALE' }),
        expect.objectContaining({ code: 'CASE_RESOURCE_LOCK_RUNTIME' })
      ])
    )
  })

  it('extracts top-level website catalog IDs without evaluating the generated script', () => {
    const source = `window.SOMA_CATALOG = {\n  "groups": { "skills": {} },\n  "skills": [\n    { "id": "b", "summary": "contains ] inside a string" },\n    { "id": "a" }\n  ],\n  "connectors": [{ "id": "pubmed" }]\n};\n`
    expect(generatedCatalogIds(source)).toEqual({
      skills: ['a', 'b'],
      connectors: ['pubmed']
    })
  })

  it('blocks only website IDs that do not exist in the product catalog', () => {
    expect(
      catalogInventoryBlockers({
        websiteSkills: ['a', 'b', 'legacy'],
        websiteConnectors: ['pubmed', 'curated'],
        productSkills: ['a', 'b', 'new'],
        productConnectors: ['pubmed']
      })
    ).toEqual([
      expect.objectContaining({
        code: 'WEBSITE_CATALOG_UNKNOWN_SKILL_IDS',
        detail: expect.stringContaining('not present in the product')
      }),
      expect.objectContaining({
        code: 'WEBSITE_CATALOG_UNKNOWN_CONNECTOR_IDS',
        detail: expect.stringContaining('not present in the product')
      })
    ])
  })

  it('requires the runtime Skill metadata index to match manifest bytes and IDs', () => {
    const manifestSha256 = 'a'.repeat(64)
    const valid = {
      schemaVersion: 1,
      source: { manifestSha256, skillCount: 2 },
      skills: [{ id: 'alpha' }, { id: 'beta' }]
    }
    expect(skillMetadataIndexBlockers(manifestSha256, ['alpha', 'beta'], valid)).toEqual([])
    expect(
      skillMetadataIndexBlockers(manifestSha256, ['alpha', 'beta'], {
        ...valid,
        source: { manifestSha256: 'b'.repeat(64), skillCount: 2 }
      })
    ).toEqual([expect.objectContaining({ code: 'SKILLS_METADATA_INDEX_DRIFT' })])
    expect(
      skillMetadataIndexBlockers(manifestSha256, ['alpha', 'beta'], {
        ...valid,
        skills: [{ id: 'alpha' }]
      })
    ).toEqual([expect.objectContaining({ code: 'SKILLS_METADATA_INDEX_DRIFT' })])
  })

  it('does not block when the website curates only a subset of product resources', () => {
    expect(
      catalogInventoryBlockers({
        websiteSkills: ['a'],
        websiteConnectors: ['pubmed'],
        productSkills: ['a', 'b', 'new'],
        productConnectors: ['pubmed', 'uncurated']
      })
    ).toEqual([])
  })

  it('accepts a production release only when installer bytes and feed match', async () => {
    const fetchImpl = async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({
        version: '1.0.0',
        downloads: {
          'win-x64': { url: `${url}/asset`, size: 10, sha256: 'a'.repeat(64) }
        }
      }),
      text: async () =>
        'version: 1.0.0\nfiles:\n  - url: Soma-1.0.0-win-x64-setup.exe\n    sha512: abc\n    size: 10\n'
    })
    const result = await auditProductionRelease({
      baseUrl: 'https://example.test/app/stable',
      version: '1.0.0',
      asset: { bytes: 10, sha256: 'a'.repeat(64) },
      latest: {
        parsed: {
          files: [{ url: 'Soma-1.0.0-win-x64-setup.exe', sha512: 'abc', size: 10 }]
        }
      },
      fetchImpl,
      tlsVerificationDisabled: false
    })
    expect(result.blockers).toEqual([])
  })

  it('blocks a production release whose installer hash differs from the candidate', async () => {
    const fetchImpl = async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({
        version: '1.0.0',
        downloads: {
          'win-x64': { url: `${url}/asset`, size: 10, sha256: 'b'.repeat(64) }
        }
      }),
      text: async () =>
        'version: 1.0.0\nfiles:\n  - url: Soma-1.0.0-win-x64-setup.exe\n    sha512: abc\n    size: 10\n'
    })
    const result = await auditProductionRelease({
      baseUrl: 'https://example.test/app/stable',
      version: '1.0.0',
      asset: { bytes: 10, sha256: 'a'.repeat(64) },
      latest: {
        parsed: {
          files: [{ url: 'Soma-1.0.0-win-x64-setup.exe', sha512: 'abc', size: 10 }]
        }
      },
      fetchImpl,
      tlsVerificationDisabled: false
    })
    expect(result.blockers).toEqual([
      expect.objectContaining({ code: 'PRODUCTION_RELEASE_MISMATCH' })
    ])
  })

  it('refuses a production audit with TLS verification disabled', async () => {
    let called = false
    const result = await auditProductionRelease({
      baseUrl: 'https://example.test/app/stable',
      version: '1.0.0',
      asset: { bytes: 10, sha256: 'a'.repeat(64) },
      latest: { parsed: { files: [] } },
      fetchImpl: async () => {
        called = true
        throw new Error('network must not run')
      },
      tlsVerificationDisabled: true
    })
    expect(called).toBe(false)
    expect(result.blockers).toEqual([
      expect.objectContaining({ code: 'PRODUCTION_TLS_VERIFICATION_DISABLED' })
    ])
  })
})
