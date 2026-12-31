import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  evaluateReleaseSourceCompatibility,
  readWebsiteAdvertisedVersion,
  verifyReleaseManifestFiles
} from './verify-soma-release-manifest.mjs'

const roots: string[] = []
const sha256 = (value: Buffer) => createHash('sha256').update(value).digest('hex')

const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'soma-release-manifest-'))
  roots.push(root)
  const dist = join(root, 'dist')
  mkdirSync(dist, { recursive: true })
  const bytes = Buffer.from('{"kind":"soma-build-provenance-attestation"}\n')
  const name = 'soma-build-provenance.json'
  writeFileSync(join(dist, name), bytes)
  return {
    root,
    dist,
    name,
    manifest: {
      artifacts: { buildProvenance: { name, bytes: bytes.length, sha256: sha256(bytes) } },
      content: {}
    }
  }
}

const codes = (result: { blockers: Array<{ code: string }> }) =>
  result.blockers.map((blocker) => blocker.code)

const gitRepository = () => {
  const root = mkdtempSync(join(tmpdir(), 'soma-release-source-'))
  roots.push(root)
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', root])
  const commit = (message: string) => {
    execFileSync('git', ['-C', root, 'add', '--all'])
    execFileSync('git', [
      '-C',
      root,
      '-c',
      'user.name=Soma Test',
      '-c',
      'user.email=soma-test@example.invalid',
      'commit',
      '--quiet',
      '-m',
      message
    ])
    return execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  }
  const tree = (revision: string) =>
    execFileSync('git', ['-C', root, 'rev-parse', `${revision}^{tree}`], {
      encoding: 'utf8'
    }).trim()
  return { root, commit, tree }
}

describe('release manifest provenance verification', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  })

  it('binds the published provenance bytes to the manifest digest', () => {
    const { root, dist, manifest } = fixture()
    const result = verifyReleaseManifestFiles(manifest, {
      manifestPath: join(dist, 'release-manifest.json'),
      distDirectory: dist,
      repoRoot: root
    })
    expect(codes(result)).not.toContain('RELEASE_MANIFEST_PROVENANCE_FILE_MISMATCH')
  })

  it('rejects a missing or replaced provenance artifact', () => {
    const missing = fixture()
    rmSync(join(missing.dist, missing.name))
    expect(
      codes(
        verifyReleaseManifestFiles(missing.manifest, {
          manifestPath: join(missing.dist, 'release-manifest.json'),
          distDirectory: missing.dist,
          repoRoot: missing.root
        })
      )
    ).toContain('RELEASE_MANIFEST_PROVENANCE_FILE_MISMATCH')

    const replaced = fixture()
    writeFileSync(join(replaced.dist, replaced.name), 'replaced\n')
    expect(
      codes(
        verifyReleaseManifestFiles(replaced.manifest, {
          manifestPath: join(replaced.dist, 'release-manifest.json'),
          distDirectory: replaced.dist,
          repoRoot: replaced.root
        })
      )
    ).toContain('RELEASE_MANIFEST_PROVENANCE_FILE_MISMATCH')
  })
})

describe('release source compatibility', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  })

  it('accepts an exact source match', () => {
    const repo = gitRepository()
    writeFileSync(join(repo.root, 'AGENTS.md'), 'instructions\n')
    const commit = repo.commit('initial')

    expect(
      evaluateReleaseSourceCompatibility({
        repoRoot: repo.root,
        manifestCommit: commit,
        headCommit: commit
      })
    ).toMatchObject({ compatible: true, drift: 'none', changedPaths: [], runtimePaths: [] })
  })

  it('accepts later documentation, operations, and website-only commits', () => {
    const repo = gitRepository()
    writeFileSync(join(repo.root, 'AGENTS.md'), 'instructions\n')
    const releaseCommit = repo.commit('release')
    for (const path of [
      'docs/operations/runbook.md',
      'scripts/ops/check.mjs',
      'website/index.html',
      'services/soma-ops/src/app.ts'
    ]) {
      mkdirSync(join(repo.root, path, '..'), { recursive: true })
      writeFileSync(join(repo.root, path), `${path}\n`)
    }
    writeFileSync(join(repo.root, 'AGENTS.md'), 'updated instructions\n')
    const headCommit = repo.commit('docs only')

    expect(
      evaluateReleaseSourceCompatibility({
        repoRoot: repo.root,
        manifestCommit: releaseCommit,
        headCommit
      })
    ).toMatchObject({
      compatible: true,
      drift: 'non-runtime',
      runtimePaths: []
    })
  })

  it('accepts a scripts-only package.json change', () => {
    const repo = gitRepository()
    writeFileSync(
      join(repo.root, 'package.json'),
      JSON.stringify({ name: 'soma', version: '1.2.0', main: 'out/main/index.js', scripts: {} })
    )
    const releaseCommit = repo.commit('release')
    writeFileSync(
      join(repo.root, 'package.json'),
      JSON.stringify({
        name: 'soma',
        version: '1.2.0',
        main: 'out/main/index.js',
        scripts: { verify: 'node scripts/verify.mjs' }
      })
    )
    const headCommit = repo.commit('scripts only')

    expect(
      evaluateReleaseSourceCompatibility({
        repoRoot: repo.root,
        manifestCommit: releaseCommit,
        headCommit
      })
    ).toMatchObject({ compatible: true, drift: 'non-runtime', runtimePaths: [] })
  })

  it('rejects a package.json change outside the scripts section', () => {
    const repo = gitRepository()
    writeFileSync(
      join(repo.root, 'package.json'),
      JSON.stringify({ name: 'soma', version: '1.2.0', main: 'out/main/index.js', scripts: {} })
    )
    const releaseCommit = repo.commit('release')
    writeFileSync(
      join(repo.root, 'package.json'),
      JSON.stringify({
        name: 'soma',
        version: '1.2.0',
        main: 'out/main/changed.js',
        scripts: { verify: 'node scripts/verify.mjs' }
      })
    )
    const headCommit = repo.commit('runtime entry change')

    expect(
      evaluateReleaseSourceCompatibility({
        repoRoot: repo.root,
        manifestCommit: releaseCommit,
        headCommit
      })
    ).toMatchObject({
      compatible: false,
      drift: 'runtime-change',
      runtimePaths: ['package.json']
    })
  })

  it('rejects any later runtime change', () => {
    const repo = gitRepository()
    writeFileSync(join(repo.root, 'AGENTS.md'), 'instructions\n')
    const releaseCommit = repo.commit('release')
    mkdirSync(join(repo.root, 'src/main'), { recursive: true })
    writeFileSync(join(repo.root, 'src/main/index.ts'), 'export const changed = true\n')
    const headCommit = repo.commit('runtime change')

    expect(
      evaluateReleaseSourceCompatibility({
        repoRoot: repo.root,
        manifestCommit: releaseCommit,
        headCommit
      })
    ).toMatchObject({
      compatible: false,
      drift: 'runtime-change',
      runtimePaths: ['src/main/index.ts']
    })
  })

  it('rejects a release commit that is not an ancestor of HEAD', () => {
    const repo = gitRepository()
    writeFileSync(join(repo.root, 'AGENTS.md'), 'instructions\n')
    const baseCommit = repo.commit('base')
    mkdirSync(join(repo.root, 'src/main'), { recursive: true })
    writeFileSync(join(repo.root, 'src/main/index.ts'), 'export const release = true\n')
    const unrelatedCommit = repo.commit('other branch')
    execFileSync('git', ['-C', repo.root, 'reset', '--hard', '--quiet', baseCommit])
    writeFileSync(join(repo.root, 'docs.md'), 'docs\n')
    const headCommit = repo.commit('current branch')

    expect(
      evaluateReleaseSourceCompatibility({
        repoRoot: repo.root,
        manifestCommit: unrelatedCommit,
        headCommit
      })
    ).toMatchObject({
      compatible: false,
      drift: 'not-ancestor',
      changedPaths: [],
      runtimePaths: []
    })
  })

  it('returns a warning when the verifier allows non-runtime source drift', () => {
    const repo = gitRepository()
    writeFileSync(join(repo.root, 'AGENTS.md'), 'instructions\n')
    const releaseCommit = repo.commit('release')
    mkdirSync(join(repo.root, 'docs'), { recursive: true })
    writeFileSync(join(repo.root, 'docs/audit.md'), 'audit\n')
    const headCommit = repo.commit('docs only')
    const dist = join(repo.root, 'dist')
    mkdirSync(dist, { recursive: true })
    const bytes = Buffer.from('{"kind":"soma-build-provenance-attestation"}\n')
    const name = 'soma-build-provenance.json'
    writeFileSync(join(dist, name), bytes)

    const result = verifyReleaseManifestFiles(
      {
        artifacts: { buildProvenance: { name, bytes: bytes.length, sha256: sha256(bytes) } },
        content: {},
        release: { commit: releaseCommit, tree: repo.tree(releaseCommit), clean: true }
      },
      {
        manifestPath: join(dist, 'release-manifest.json'),
        distDirectory: dist,
        repoRoot: repo.root,
        requireCurrentSource: true,
        allowNonRuntimeSourceCommits: true
      }
    )

    expect(codes(result)).not.toContain('RELEASE_MANIFEST_SOURCE_MISMATCH')
    expect(result.warnings).toEqual([
      expect.objectContaining({
        code: 'RELEASE_MANIFEST_NON_RUNTIME_SOURCE_DRIFT',
        detail: expect.stringContaining('docs/audit.md')
      })
    ])
    expect(headCommit).not.toBe(releaseCommit)
  })
})

describe('website alignment', () => {
  const websiteFixture = (version: string | null) => {
    const fixtureRoot = fixture()
    if (version !== null) {
      mkdirSync(join(fixtureRoot.root, 'website'), { recursive: true })
      writeFileSync(
        join(fixtureRoot.root, 'website', 'about.html'),
        `<h2>Soma <b>${version}</b></h2>\n`
      )
    }
    return fixtureRoot
  }

  it('reads the advertised version from the checked-out website', () => {
    const aligned = websiteFixture('1.4.3')
    expect(readWebsiteAdvertisedVersion(aligned.root)).toBe('1.4.3')
    expect(readWebsiteAdvertisedVersion(websiteFixture(null).root)).toBeNull()
  })

  it('rejects a website that still advertises another release', () => {
    const stale = websiteFixture('1.4.2')
    const result = verifyReleaseManifestFiles(
      { ...stale.manifest, version: '1.4.3' },
      {
        manifestPath: join(stale.dist, 'release-manifest.json'),
        distDirectory: stale.dist,
        repoRoot: stale.root,
        requireWebsiteAligned: true
      }
    )
    expect(codes(result)).toContain('WEBSITE_VERSION_MISMATCH')
  })

  it('accepts a website that advertises the release', () => {
    const aligned = websiteFixture('1.4.3')
    const result = verifyReleaseManifestFiles(
      { ...aligned.manifest, version: '1.4.3' },
      {
        manifestPath: join(aligned.dist, 'release-manifest.json'),
        distDirectory: aligned.dist,
        repoRoot: aligned.root,
        requireWebsiteAligned: true
      }
    )
    expect(codes(result)).not.toContain('WEBSITE_VERSION_MISMATCH')
  })
})
