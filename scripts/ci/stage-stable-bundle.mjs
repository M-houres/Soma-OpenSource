#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Assemble the stable-channel directory from merged CI artifacts. This does not build or sign
// anything: it fails closed unless every requested platform has its complete artifact set, rewrites
// the Windows feed to its content-addressed URLs, merges the macOS per-architecture feeds into
// latest-mac.yml, and writes version.json + SHA256SUMS.txt for scripts/ops/soma-release-deploy.sh.
//
// Usage:
//   node scripts/ci/stage-stable-bundle.mjs --artifacts <dir> --output <dir> --version <x.y.z> \
//     --platforms win-x64,mac-arm64,mac-x64 [--cdn-base URL] [--prefix PATH] [--notes DIR]

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { dump as dumpYaml, load as loadYaml } from 'js-yaml'

import { artifactHash, releaseAssetPath } from '../release-artifact-validation.mjs'
import { writeReleaseChecksumManifest } from '../release-checksums.mjs'
import { buildManifest, readReleaseNotes } from '../generate-version-manifest.mjs'
import { mergeMacFeeds } from '../merge-mac-feed.mjs'

const PLATFORM_ARTIFACTS = {
  'win-x64': ['win-x64-setup.exe', 'win-x64-setup.exe.blockmap'],
  'mac-arm64': ['mac-arm64.dmg', 'mac-arm64.zip'],
  'mac-x64': ['mac-x64.dmg', 'mac-x64.zip']
}

const SUPPORTING = new Set([
  'windows-authenticode.json',
  'database-migration-certification.json',
  'soma-build-provenance.json'
])

const fail = (message) => {
  throw new Error(`[stable-bundle] ${message}`)
}

const artifactName = (version, suffix) => `Soma-${version}-${suffix}`

export function requiredArtifacts(version, platforms) {
  const names = new Set()
  for (const platform of platforms) {
    const suffixes = PLATFORM_ARTIFACTS[platform]
    if (!suffixes) fail(`unsupported platform: ${platform}`)
    for (const suffix of suffixes) names.add(artifactName(version, suffix))
  }
  return [...names]
}

export function stageStableBundle({
  artifacts,
  output,
  version,
  platforms,
  cdnBase,
  prefix,
  notesDirectory,
  releaseDate = new Date().toISOString()
}) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) fail(`invalid version: ${version}`)
  if (!cdnBase || !prefix) fail('CDN_BASE_URL and S3_PREFIX are required')
  if (!Array.isArray(platforms) || platforms.length === 0) fail('at least one platform is required')
  if (!existsSync(artifacts) || !statSync(artifacts).isDirectory()) {
    fail(`missing artifacts directory: ${artifacts}`)
  }
  if (existsSync(output) && readdirSync(output).length > 0) {
    fail(`output directory must be empty: ${output}`)
  }
  mkdirSync(output, { recursive: true })

  const available = new Set(
    readdirSync(artifacts).filter((name) => statSync(join(artifacts, name)).isFile())
  )
  const installers = requiredArtifacts(version, platforms)
  for (const name of installers) if (!available.has(name)) fail(`missing ${name}`)

  const macPlatforms = platforms.filter((platform) => platform.startsWith('mac-'))
  if (macPlatforms.length > 0 && macPlatforms.length !== 2) {
    fail('mac-arm64 and mac-x64 must ship together so latest-mac.yml lists both')
  }
  if (platforms.includes('win-x64') && !available.has('latest.yml')) fail('missing latest.yml')
  for (const feed of ['arm64-mac.yml', 'x64-mac.yml']) {
    if (macPlatforms.length === 2 && !available.has(feed)) fail(`missing ${feed}`)
  }

  const selected = new Set(installers)
  for (const name of available) {
    if (SUPPORTING.has(name)) selected.add(name)
    if (platforms.includes('win-x64') && name === 'latest.yml') selected.add(name)
    if (macPlatforms.length === 2 && /^(?:arm64|x64)-mac\.yml$/.test(name)) selected.add(name)
  }
  for (const name of selected) copyFileSync(join(artifacts, name), join(output, name))

  if (platforms.includes('win-x64')) {
    const installer = artifactName(version, 'win-x64-setup.exe')
    const sha256 = artifactHash(join(output, installer), 'sha256')
    const feedPath = join(output, 'latest.yml')
    const feed = loadYaml(readFileSync(feedPath, 'utf8'))
    if (!Array.isArray(feed?.files) || feed.files.length === 0) fail('latest.yml has no files')
    for (const entry of feed.files) {
      entry.url = releaseAssetPath(version, basename(entry.url), sha256)
    }
    if (typeof feed.path === 'string') {
      feed.path = releaseAssetPath(version, basename(feed.path), sha256)
    }
    writeFileSync(feedPath, dumpYaml(feed), 'utf8')
  }
  if (macPlatforms.length === 2) {
    for (const feedName of ['arm64-mac.yml', 'x64-mac.yml']) {
      const feedPath = join(output, feedName)
      const feed = loadYaml(readFileSync(feedPath, 'utf8'))
      if (!Array.isArray(feed?.files) || feed.files.length === 0) {
        fail(`${feedName} has no files`)
      }
      for (const entry of feed.files) {
        entry.url = `releases/${version}/${basename(entry.url)}`
      }
      if (typeof feed.path === 'string') {
        feed.path = `releases/${version}/${basename(feed.path)}`
      }
      writeFileSync(feedPath, dumpYaml(feed), 'utf8')
    }
    if (!mergeMacFeeds(output)) fail('macOS feed merge produced no latest-mac.yml')
  }

  const checksumInputs = [
    ...selected,
    ...(macPlatforms.length === 2 ? ['latest-mac.yml'] : [])
  ].filter((name) => existsSync(join(output, name)))
  writeReleaseChecksumManifest({ directory: output, requiredFiles: checksumInputs })

  const notes =
    notesDirectory && existsSync(notesDirectory)
      ? readReleaseNotes(notesDirectory)
      : { notes: '', localizedNotes: undefined }
  const manifest = buildManifest({
    dir: output,
    version,
    ...notes,
    releaseDate,
    cdnBase,
    prefix
  })
  for (const platform of platforms) {
    if (!manifest.downloads?.[platform]) fail(`version.json has no ${platform} download`)
  }
  writeFileSync(join(output, 'version.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  writeReleaseChecksumManifest({
    directory: output,
    requiredFiles: [...new Set([...checksumInputs, 'version.json'])]
  })

  return {
    version,
    platforms,
    downloads: Object.keys(manifest.downloads),
    files: readdirSync(output).sort()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const value = (name, fallback = null) => {
    const index = process.argv.indexOf(name)
    return index === -1 ? fallback : process.argv[index + 1]
  }
  try {
    const artifacts = value('--artifacts')
    const output = value('--output')
    if (!artifacts) fail('--artifacts is required')
    if (!output) fail('--output is required')
    const version = value('--version')
    const result = stageStableBundle({
      artifacts: resolve(artifacts),
      output: resolve(output),
      version,
      platforms: (value('--platforms', 'win-x64') ?? '').split(',').filter(Boolean),
      cdnBase: value('--cdn-base', process.env.CDN_BASE_URL ?? 'https://soma.restin.top'),
      prefix: value('--prefix', process.env.S3_PREFIX ?? 'app/stable'),
      notesDirectory: value('--notes', join(process.cwd(), 'release-notes', version ?? '')),
      releaseDate: value('--release-date', new Date().toISOString())
    })
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
