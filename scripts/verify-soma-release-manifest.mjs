/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Verify a published or candidate release manifest without network access. The manifest is the
// public release identity; this command proves its detached digest, artifact bytes, catalog hashes,
// ledger binding and (optionally) that it describes the current source checkout.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { hashFile, releaseManifestBlockers } from './soma-release-ledger.mjs'

const parseSha256Sidecar = (text, expectedName) => {
  const match = /^([a-f0-9]{64})\s+\*?(.+?)\s*$/i.exec(text.trim())
  if (!match || match[2] !== expectedName) return null
  return match[1].toLowerCase()
}

const readGitIdentity = (repoRoot) => ({
  commit: execFileSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  tree: execFileSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD^{tree}'], {
    encoding: 'utf8'
  }).trim()
})

// The manifest records the website version at build time, when the new installer does not exist
// yet and the public site can only advertise the previous release. Post-publish verification
// therefore has to read the website that is actually checked out now, not the build-time snapshot.
export const readWebsiteAdvertisedVersion = (repoRoot) => {
  try {
    const html = readFileSync(join(repoRoot, 'website', 'about.html'), 'utf8')
    return /<h2>Soma <b>(\d+\.\d+\.\d+)<\/b><\/h2>/.exec(html)?.[1] ?? null
  } catch {
    return null
  }
}

// These paths are repository guidance, release tooling, operations documentation, the public
// website, or separately deployed services. They cannot change code executed by the packaged
// desktop app. electron-builder explicitly excludes `services` and `website`; AGENTS.md is
// instruction text only; older installers may include a stale copy because electron-builder's
// broad `**/*` rule predates an explicit exclusion, but it is not loaded by Soma at runtime.
const NON_RUNTIME_RELEASE_PATHS = ['AGENTS.md', 'docs/', 'scripts/', 'website/', 'services/']
const TEST_ONLY_SOURCE_PATH =
  /(?:^|\/)(?:__tests__|test|tests)\/|\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/u

const isNonRuntimeReleasePath = (path) =>
  path === 'AGENTS.md' ||
  NON_RUNTIME_RELEASE_PATHS.slice(1).some((prefix) => path.startsWith(prefix)) ||
  TEST_ONLY_SOURCE_PATH.test(path)

const isScriptsOnlyPackageJsonChange = (repoRoot, manifestCommit, headCommit) => {
  try {
    const read = (revision) =>
      JSON.parse(
        execFileSync('git', ['-C', repoRoot, 'show', `${revision}:package.json`], {
          encoding: 'utf8'
        })
      )
    const runtimeShape = (packageJson) => {
      const copy = { ...packageJson }
      delete copy.scripts
      return JSON.stringify(copy)
    }
    return runtimeShape(read(manifestCommit)) === runtimeShape(read(headCommit))
  } catch {
    return false
  }
}

export function evaluateReleaseSourceCompatibility({ repoRoot, manifestCommit, headCommit }) {
  if (manifestCommit === headCommit) {
    return { compatible: true, drift: 'none', changedPaths: [], runtimePaths: [] }
  }
  try {
    execFileSync(
      'git',
      ['-C', repoRoot, 'merge-base', '--is-ancestor', manifestCommit, headCommit],
      {
        stdio: 'ignore'
      }
    )
  } catch {
    return {
      compatible: false,
      drift: 'not-ancestor',
      changedPaths: [],
      runtimePaths: [],
      reason: 'manifest source commit is not an ancestor of HEAD'
    }
  }

  const changedPaths = execFileSync(
    'git',
    ['-C', repoRoot, 'diff', '--name-only', `${manifestCommit}..${headCommit}`],
    { encoding: 'utf8' }
  )
    .split(/\r?\n/u)
    .filter(Boolean)
  const runtimePaths = changedPaths.filter(
    (path) =>
      !isNonRuntimeReleasePath(path) &&
      !(
        path === 'package.json' &&
        isScriptsOnlyPackageJsonChange(repoRoot, manifestCommit, headCommit)
      )
  )
  if (runtimePaths.length > 0) {
    return {
      compatible: false,
      drift: 'runtime-change',
      changedPaths,
      runtimePaths,
      reason: `runtime files changed after the release commit: ${runtimePaths.join(', ')}`
    }
  }
  return { compatible: true, drift: 'non-runtime', changedPaths, runtimePaths: [] }
}

export function verifyReleaseManifestFiles(
  manifest,
  {
    manifestPath,
    distDirectory,
    repoRoot,
    requireCurrentSource = false,
    allowNonRuntimeSourceCommits = false,
    requireEligible = false,
    requireWebsiteAligned = false
  }
) {
  // Final-launch verification must prove both the manifest snapshot and the checked-out website
  // advertise this exact release. Candidate verification keeps accepting the previous website.
  const blockers = releaseManifestBlockers(manifest, { requireWebsiteAligned })
  const warnings = []
  const add = (code, detail) => blockers.push({ code, detail })
  if (requireWebsiteAligned) {
    const advertised = readWebsiteAdvertisedVersion(repoRoot)
    if (!advertised) {
      add('WEBSITE_VERSION_MISSING', 'website about.html has no readable advertised version')
    } else if (advertised !== manifest.version) {
      add(
        'WEBSITE_VERSION_MISMATCH',
        `website advertises ${advertised}; final release requires ${manifest.version}`
      )
    }
  }
  const verifyFile = (label, path, expectedBytes, expectedSha256, code) => {
    if (!existsSync(path)) {
      add(code, `${label} is missing: ${path}`)
      return
    }
    const stat = statSync(path)
    if (!stat.isFile()) {
      add(code, `${label} is not a file: ${path}`)
      return
    }
    if (expectedBytes !== undefined && stat.size !== expectedBytes) {
      add(code, `${label} size ${stat.size} does not match ${expectedBytes}`)
    }
    if (expectedSha256 && hashFile(path) !== expectedSha256) {
      add(code, `${label} SHA-256 does not match the manifest`)
    }
  }

  if (manifest.artifacts?.installer) {
    verifyFile(
      'installer',
      join(distDirectory, manifest.artifacts.installer.name),
      manifest.artifacts.installer.bytes,
      manifest.artifacts.installer.sha256,
      'RELEASE_MANIFEST_INSTALLER_FILE_MISMATCH'
    )
  }
  if (manifest.artifacts?.buildProvenance) {
    verifyFile(
      'build provenance',
      join(distDirectory, manifest.artifacts.buildProvenance.name),
      manifest.artifacts.buildProvenance.bytes,
      manifest.artifacts.buildProvenance.sha256,
      'RELEASE_MANIFEST_PROVENANCE_FILE_MISMATCH'
    )
  }
  if (manifest.artifacts?.blockmap) {
    verifyFile(
      'blockmap',
      join(distDirectory, manifest.artifacts.blockmap.name),
      manifest.artifacts.blockmap.bytes,
      manifest.artifacts.blockmap.sha256,
      'RELEASE_MANIFEST_BLOCKMAP_FILE_MISMATCH'
    )
  }
  for (const [label, record, code] of [
    ['update feed', manifest.artifacts?.updateFeed, 'RELEASE_MANIFEST_FEED_FILE_MISMATCH'],
    [
      'version manifest',
      manifest.artifacts?.versionManifest,
      'RELEASE_MANIFEST_VERSION_FILE_MISMATCH'
    ],
    ['checksum manifest', manifest.artifacts?.checksums, 'RELEASE_MANIFEST_CHECKSUM_FILE_MISMATCH']
  ]) {
    if (!record?.path) continue
    verifyFile(label, join(distDirectory, basename(record.path)), record.bytes, record.sha256, code)
  }

  const ledger = manifest.release?.ledger
  if (ledger?.path) {
    verifyFile(
      'release ledger',
      resolve(repoRoot, ledger.path),
      undefined,
      ledger.sha256,
      'RELEASE_MANIFEST_LEDGER_FILE_MISMATCH'
    )
  }
  verifyFile(
    'Skill manifest',
    join(repoRoot, 'resources/skills/manifest.json'),
    undefined,
    manifest.content?.skills?.manifestSha256,
    'RELEASE_MANIFEST_SKILL_MANIFEST_MISMATCH'
  )
  verifyFile(
    'Skill metadata index',
    join(repoRoot, 'resources/skills/metadata-index.json'),
    undefined,
    manifest.content?.skills?.metadataIndexSha256,
    'RELEASE_MANIFEST_SKILL_INDEX_MISMATCH'
  )
  if (manifest.content?.connectors?.sourcePath) {
    verifyFile(
      'Connector catalog',
      join(repoRoot, manifest.content.connectors.sourcePath),
      undefined,
      manifest.content.connectors.sourceSha256,
      'RELEASE_MANIFEST_CONNECTOR_CATALOG_MISMATCH'
    )
  }

  if (requireCurrentSource) {
    const head = readGitIdentity(repoRoot)
    if (manifest.release?.commit !== head.commit || manifest.release?.tree !== head.tree) {
      const sourceCompatibility = allowNonRuntimeSourceCommits
        ? evaluateReleaseSourceCompatibility({
            repoRoot,
            manifestCommit: manifest.release?.commit,
            headCommit: head.commit
          })
        : null
      if (!sourceCompatibility?.compatible) {
        add(
          'RELEASE_MANIFEST_SOURCE_MISMATCH',
          sourceCompatibility?.reason ??
            'manifest source commit/tree does not match the current checkout'
        )
      } else if (sourceCompatibility.drift === 'non-runtime') {
        warnings.push({
          code: 'RELEASE_MANIFEST_NON_RUNTIME_SOURCE_DRIFT',
          detail: `${sourceCompatibility.changedPaths.length} non-runtime path(s) changed after the release commit: ${sourceCompatibility.changedPaths.join(', ')}`
        })
      }
    }
    if (manifest.release?.clean !== true) {
      add('RELEASE_MANIFEST_SOURCE_DIRTY', 'manifest was generated from a dirty checkout')
    }
  }
  if (requireEligible && manifest.releaseEligible !== true) {
    add('RELEASE_MANIFEST_NOT_ELIGIBLE', `${manifest.blockers?.length ?? 0} blockers remain`)
  }
  return { blockers, warnings, manifestPath }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`Usage: node scripts/verify-soma-release-manifest.mjs [options]

Options:
  --repo-root <path>              Repository root (default: current directory)
  --dist <path>                   Candidate artifact directory (default: <repo>/dist)
  --manifest <path>               Manifest path (default: <dist>/release-manifest.json)
  --require-current-source        Require the manifest commit/tree to match HEAD and be clean
  --allow-non-runtime-source-commits
                                  Allow later AGENTS.md/docs/scripts/website commits and package.json
                                  scripts-only edits when they cannot alter packaged runtime behavior
  --require-eligible              Require releaseEligible=true
  --require-website-aligned       Require the checked-out website (website/about.html) to
                                  advertise this exact release version
  -h, --help                      Show this help`)
    process.exitCode = 0
  } else {
    const value = (name, fallback) => {
      const index = argv.indexOf(name)
      return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
    }
    const repoRoot = resolve(value('--repo-root', process.cwd()))
    const distDirectory = resolve(value('--dist', join(repoRoot, 'dist')))
    const manifestPath = resolve(value('--manifest', join(distDirectory, 'release-manifest.json')))
    const blockers = []
    const warnings = []
    let manifest
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    } catch (error) {
      blockers.push({
        code: 'RELEASE_MANIFEST_UNREADABLE',
        detail: error instanceof Error ? error.message : String(error)
      })
    }
    if (manifest) {
      const sidecarPath = `${manifestPath}.sha256`
      let expectedManifestHash = null
      try {
        expectedManifestHash = parseSha256Sidecar(
          readFileSync(sidecarPath, 'utf8'),
          basename(manifestPath)
        )
        if (!expectedManifestHash) {
          blockers.push({
            code: 'RELEASE_MANIFEST_DIGEST_INVALID',
            detail: 'detached SHA-256 file does not name this manifest'
          })
        } else if (hashFile(manifestPath) !== expectedManifestHash) {
          blockers.push({
            code: 'RELEASE_MANIFEST_DIGEST_MISMATCH',
            detail: 'manifest bytes do not match the detached SHA-256'
          })
        }
      } catch (error) {
        blockers.push({
          code: 'RELEASE_MANIFEST_DIGEST_MISSING',
          detail: error instanceof Error ? error.message : String(error)
        })
      }
      const result = verifyReleaseManifestFiles(manifest, {
        manifestPath,
        distDirectory,
        repoRoot,
        requireCurrentSource: argv.includes('--require-current-source'),
        allowNonRuntimeSourceCommits: argv.includes('--allow-non-runtime-source-commits'),
        requireEligible: argv.includes('--require-eligible'),
        requireWebsiteAligned: argv.includes('--require-website-aligned')
      })
      blockers.push(...result.blockers)
      warnings.push(...result.warnings)
    }

    if (blockers.length > 0) {
      for (const blocker of blockers)
        console.error(`[release-manifest] ${blocker.code}: ${blocker.detail}`)
      process.exitCode = 1
    } else {
      for (const warning of warnings) {
        console.warn(`[release-manifest] ${warning.code}: ${warning.detail}`)
      }
      console.log(
        `[release-manifest] verified ${manifestPath} version=${manifest.version} eligible=${manifest.releaseEligible}`
      )
    }
  }
}
