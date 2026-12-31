/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Complete the local Windows release candidate after electron-builder has produced its outputs.
// electron-builder writes the installer, blockmap and latest.yml, but not the website/version.json
// projection or the detached checksum list required by the release ledger. Regenerating both here
// keeps every build self-consistent instead of silently reusing metadata from an older installer.
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { dump as dumpYaml, load as loadYaml } from 'js-yaml'

import { artifactHash, releaseAssetPath } from './release-artifact-validation.mjs'
import { buildManifest, readReleaseNotes } from './generate-version-manifest.mjs'
import { writeReleaseChecksumManifest } from './release-checksums.mjs'
import {
  BUILD_PROVENANCE_ATTESTATION_KIND,
  BUILD_PROVENANCE_SCHEMA_VERSION,
  readSourceIdentity
} from './stage-build-provenance.mjs'

const CDN_BASE_URL = 'https://soma.restin.top'
const S3_PREFIX = 'app/stable'
const SUPPORTING_ARTIFACT_NAMES = [
  'database-migration-certification.json',
  'windows-authenticode.json'
]

// dist/ survives between builds. Checksumming a leftover signature report or migration
// certification would bind this candidate's manifest to evidence produced for a different
// installer, so only accept supporting artifacts that this build created and that describe the
// installer being published.
const currentSupportingArtifacts = (directory, { startedAtMs, installerSha256, installerBytes }) =>
  SUPPORTING_ARTIFACT_NAMES.filter((name) => {
    const path = join(directory, name)
    if (!existsSync(path) || !statSync(path).isFile()) return false
    if (Number.isFinite(startedAtMs) && statSync(path).mtimeMs < startedAtMs) {
      console.warn(`[soma-candidate] ignoring stale supporting artifact: ${name}`)
      return false
    }
    if (name === 'windows-authenticode.json') {
      try {
        const report = JSON.parse(readFileSync(path, 'utf8'))
        if (
          report?.installer?.sha256 !== installerSha256 ||
          report?.installer?.bytes !== installerBytes
        ) {
          console.warn(`[soma-candidate] ignoring authenticode report for a different installer: ${name}`)
          return false
        }
      } catch {
        console.warn(`[soma-candidate] ignoring unreadable authenticode report: ${name}`)
        return false
      }
    }
    return true
  })

export function prepareSomaCandidate({
  distDirectory,
  repoRoot = resolve(process.cwd()),
  version,
  notesDirectory,
  releaseDate = new Date().toISOString(),
  allowDirtyInternal = false
}) {
  const installerName = `Soma-${version}-win-x64-setup.exe`
  const blockmapName = `${installerName}.blockmap`
  for (const name of [installerName, blockmapName, 'latest.yml']) {
    const path = join(distDirectory, name)
    if (!existsSync(path) || !statSync(path).isFile()) {
      throw new Error(`[soma-candidate] missing build output: ${path}`)
    }
  }

  const installerPath = join(distDirectory, installerName)
  const installerSha256 = artifactHash(installerPath, 'sha256')

  // electron-builder writes a bare file name into latest.yml, but the release origin serves
  // installers from their published, content-addressed path. Rewrite the feed before checksums are
  // computed so the updater and the website resolve the exact immutable object.
  const latestYmlPath = join(distDirectory, 'latest.yml')
  const latestFeed = loadYaml(readFileSync(latestYmlPath, 'utf8'))
  if (Array.isArray(latestFeed?.files) && latestFeed.files.length > 0) {
    for (const entry of latestFeed.files) {
      if (entry && typeof entry.url === 'string') {
        entry.url = releaseAssetPath(version, entry.url.split('/').pop(), installerSha256)
      }
    }
    if (typeof latestFeed.path === 'string') {
      latestFeed.path = releaseAssetPath(version, latestFeed.path.split('/').pop(), installerSha256)
    }
    writeFileSync(latestYmlPath, dumpYaml(latestFeed), 'utf8')
  }
  const stagedProvenancePath = join(repoRoot, 'out/soma-build-provenance.json')
  if (!existsSync(stagedProvenancePath)) {
    throw new Error(
      `[soma-candidate] missing build provenance: ${stagedProvenancePath}; run scripts/stage-build-provenance.mjs before packaging`
    )
  }
  const provenance = JSON.parse(readFileSync(stagedProvenancePath, 'utf8'))
  if (
    provenance.schemaVersion !== BUILD_PROVENANCE_SCHEMA_VERSION ||
    provenance.kind !== 'soma-build-provenance'
  ) {
    throw new Error('[soma-candidate] unsupported build provenance schema')
  }
  if (provenance.product?.version !== version) {
    throw new Error('[soma-candidate] build provenance version does not match package.json')
  }
  if (provenance.source?.dirty && !allowDirtyInternal) {
    throw new Error('[soma-candidate] refusing to prepare a candidate from a dirty source tree')
  }
  const currentSource = readSourceIdentity(repoRoot)
  if (currentSource.dirty && !allowDirtyInternal) {
    throw new Error('[soma-candidate] refusing to prepare a candidate from a dirty worktree')
  }
  if (
    currentSource.commit !== provenance.source.commit ||
    currentSource.tree !== provenance.source.tree
  ) {
    throw new Error(
      '[soma-candidate] build provenance source does not match the current checkout; rebuild from the recorded commit'
    )
  }

  const packagedProvenancePath = join(
    distDirectory,
    'win-unpacked',
    'resources',
    'soma-build-provenance.json'
  )
  if (!existsSync(packagedProvenancePath)) {
    throw new Error(
      `[soma-candidate] packaged app has no provenance resource: ${packagedProvenancePath}`
    )
  }
  const stagedProvenanceSha256 = artifactHash(stagedProvenancePath, 'sha256')
  if (artifactHash(packagedProvenancePath, 'sha256') !== stagedProvenanceSha256) {
    throw new Error('[soma-candidate] packaged provenance does not match the staged provenance')
  }

  const blockmapPath = join(distDirectory, blockmapName)

  const attestation = {
    schemaVersion: BUILD_PROVENANCE_SCHEMA_VERSION,
    kind: BUILD_PROVENANCE_ATTESTATION_KIND,
    product: provenance.product,
    source: provenance.source,
    dependencyLock: provenance.dependencyLock,
    build: {
      ...provenance.build,
      completedAt: new Date().toISOString()
    },
    packagedResource: {
      path: 'win-unpacked/resources/soma-build-provenance.json',
      bytes: statSync(packagedProvenancePath).size,
      sha256: artifactHash(packagedProvenancePath, 'sha256')
    },
    artifacts: {
      installer: {
        name: installerName,
        bytes: statSync(installerPath).size,
        sha256: installerSha256,
        sha512Base64: artifactHash(installerPath, 'sha512', 'base64')
      },
      blockmap: {
        name: blockmapName,
        bytes: statSync(blockmapPath).size,
        sha256: artifactHash(blockmapPath, 'sha256')
      }
    }
  }
  writeFileSync(
    join(distDirectory, 'soma-build-provenance.json'),
    `${JSON.stringify(attestation, null, 2)}\n`,
    'utf8'
  )

  // buildManifest reads SHA256SUMS.txt to bind the installer URL, so write the build inputs first
  // and rewrite the list once version.json exists. The final list must be complete before the
  // ledger records its digest.
  writeReleaseChecksumManifest({
    directory: distDirectory,
    requiredFiles: [installerName, blockmapName, 'latest.yml']
  })

  const releaseNotes =
    notesDirectory && existsSync(notesDirectory)
      ? readReleaseNotes(notesDirectory)
      : { notes: '', localizedNotes: undefined }
  const manifest = buildManifest({
    dir: distDirectory,
    version,
    ...releaseNotes,
    releaseDate,
    cdnBase: CDN_BASE_URL,
    prefix: S3_PREFIX
  })
  writeFileSync(join(distDirectory, 'version.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  const installerBytes = statSync(installerPath).size
  writeReleaseChecksumManifest({
    directory: distDirectory,
    requiredFiles: [
      installerName,
      blockmapName,
      'latest.yml',
      'version.json',
      'soma-build-provenance.json'
    ],
    optionalFiles: currentSupportingArtifacts(distDirectory, {
      startedAtMs: Date.parse(provenance.build.startedAt),
      installerSha256,
      installerBytes
    })
  })
  return manifest
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repoRoot = resolve(process.cwd())
  const version = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version
  const allowDirtyInternal = process.argv.includes('--allow-dirty-internal')
  if (allowDirtyInternal) {
    console.warn(
      '[soma-candidate] internal exception: packaging from a dirty worktree; the release ledger will remain ineligible'
    )
  }
  const manifest = prepareSomaCandidate({
    distDirectory: join(repoRoot, 'dist'),
    repoRoot,
    version,
    notesDirectory: join(repoRoot, 'release-notes', version),
    allowDirtyInternal
  })
  console.log(
    `[soma-candidate] version.json and SHA256SUMS.txt bound to ${version} (${manifest.downloads['win-x64'].sha256})`
  )
}
