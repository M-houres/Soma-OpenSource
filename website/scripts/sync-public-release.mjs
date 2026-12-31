import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'

import {
  isApprovedInstallerDelivery,
  isApprovedMacInstallerDelivery,
  publicInstallerUrl
} from './lib/verify-installer-delivery.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUTPUT = resolve(REPO_ROOT, 'website', 'data', 'public-release.json')
const argv = process.argv.slice(2)
const value = (name, fallback) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}
const checkOnly = argv.includes('--check')
const baseUrl = value(
  '--base-url',
  process.env.SOMA_RELEASE_URL?.trim() || 'https://soma.restin.top/app/stable'
).replace(/\/+$/u, '')
const explicitAuthenticode = value('--authenticode', null)
const explicitTimestamped = argv.includes('--timestamped')
const acceptUnsignedRisk = argv.includes('--accept-unsigned-risk')
const SHA256 = /^[a-f0-9]{64}$/u
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u

const fail = (message) => {
  throw new Error(`[public-release] ${message}`)
}
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readJson = (text, label) => {
  try {
    return JSON.parse(text)
  } catch (error) {
    fail(`${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
}
const parseChecksums = (text) => {
  const result = new Map()
  for (const line of text.split(/\r?\n/u)) {
    if (!line.trim()) continue
    const match = /^([a-f0-9]{64})\s+\*?(.+?)\s*$/iu.exec(line)
    if (!match) fail(`SHA256SUMS.txt has an invalid line: ${line}`)
    if (result.has(match[2])) fail(`SHA256SUMS.txt lists ${match[2]} more than once`)
    result.set(match[2], match[1].toLowerCase())
  }
  return result
}
const fetchBytes = async (url, { allowNotFound = false } = {}) => {
  const response = await fetch(url, {
    cache: 'no-store',
    headers: { accept: '*/*', 'cache-control': 'no-cache' },
    redirect: 'error',
    signal: AbortSignal.timeout(45_000)
  })
  if (allowNotFound && response.status === 404) return null
  if (!response.ok) fail(`${url} returned HTTP ${response.status}`)
  return { response, bytes: Buffer.from(await response.arrayBuffer()) }
}
const loadExistingSignature = async () => {
  try {
    const existing = JSON.parse(await readFile(OUTPUT, 'utf8'))
    return existing?.signature && typeof existing.signature === 'object' ? existing.signature : null
  } catch {
    return null
  }
}

const priorSignature = await loadExistingSignature()
const authenticode = explicitAuthenticode ?? priorSignature?.authenticode ?? null
if (authenticode !== 'Signed' && authenticode !== 'NotSigned') {
  fail('pass --authenticode Signed|NotSigned when creating the first public-release snapshot')
}
const timestamped = explicitTimestamped || priorSignature?.timestamped === true
const signatureRiskAccepted =
  authenticode === 'NotSigned' &&
  (acceptUnsignedRisk || priorSignature?.signatureRiskAccepted === true)

const probeRangedDownload = async (url, expectedSize, label) => {
  const response = await fetch(url, {
    method: 'GET',
    headers: { Range: 'bytes=0-0' },
    cache: 'no-store',
    redirect: 'follow',
    signal: AbortSignal.timeout(45_000)
  })
  await response.body?.cancel().catch(() => undefined)
  if (response.status !== 200 && response.status !== 206) {
    fail(`${label} probe returned HTTP ${response.status}`)
  }
  const contentRange = response.headers.get('content-range') ?? ''
  const rangedTotal = Number(/[/](\d+)$/u.exec(contentRange)?.[1] ?? Number.NaN)
  const remoteSize = Number.isSafeInteger(rangedTotal)
    ? rangedTotal
    : Number(response.headers.get('content-length'))
  if (!Number.isSafeInteger(remoteSize) || remoteSize !== expectedSize) {
    fail(
      `${label} size ${remoteSize} (content-range ${contentRange || 'none'}, content-length ${response.headers.get('content-length')}) does not match ${expectedSize}`
    )
  }
  return new URL(response.url)
}

const versionUrl = `${baseUrl}/version.json`
const checksumsUrl = `${baseUrl}/SHA256SUMS.txt`
const versionResource = await fetchBytes(versionUrl)
const checksumsResource = await fetchBytes(checksumsUrl)
const version = readJson(versionResource.bytes.toString('utf8'), 'version.json')
const checksums = parseChecksums(checksumsResource.bytes.toString('utf8'))

if (typeof version.version !== 'string' || !VERSION.test(version.version)) {
  fail('version.json has an invalid version')
}
if (sha256(versionResource.bytes) !== checksums.get('version.json')) {
  fail('SHA256SUMS.txt does not match the bytes served for version.json')
}

const downloads =
  version.downloads && typeof version.downloads === 'object' ? version.downloads : {}
const hasWindows = Boolean(downloads['win-x64'])
const hasMacArm = Boolean(downloads['mac-arm64'])
const hasMacX64 = Boolean(downloads['mac-x64'])
if (!hasWindows && !hasMacArm && !hasMacX64) fail('version.json has no supported downloads')
if (hasMacArm !== hasMacX64) fail('version.json must list both mac-arm64 and mac-x64')
const hasMac = hasMacArm && hasMacX64

const verifiedSha256 = {
  versionJson: sha256(versionResource.bytes),
  checksums: sha256(checksumsResource.bytes)
}
const platformDownloads = {}

const validateVersionDownload = (key, expectedFile) => {
  const download = downloads[key]
  if (!download || typeof download.url !== 'string') fail(`version.json has no ${key} download`)
  const url = new URL(download.url)
  if (url.protocol !== 'https:') fail(`${key} URL must use HTTPS`)
  const file = basename(url.pathname)
  if (file !== expectedFile) fail(`${key} file ${file} does not match ${expectedFile}`)
  if (!Number.isSafeInteger(download.size) || download.size <= 0) {
    fail(`version.json has an invalid ${key} size`)
  }
  if (typeof download.sha256 !== 'string' || !SHA256.test(download.sha256)) {
    fail(`version.json has an invalid ${key} SHA-256`)
  }
  if (checksums.get(file) !== download.sha256) {
    fail(`${key} SHA-256 differs between version.json and SHA256SUMS.txt`)
  }
  return { download, url, file }
}

let latestUrl = null
if (hasWindows) {
  latestUrl = `${baseUrl}/latest.yml`
  const latestResource = await fetchBytes(latestUrl)
  if (sha256(latestResource.bytes) !== checksums.get('latest.yml')) {
    fail('SHA256SUMS.txt does not match the bytes served for latest.yml')
  }
  let latest
  try {
    latest = YAML.parse(latestResource.bytes.toString('utf8'))
  } catch (error) {
    fail(`latest.yml is invalid YAML: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (latest?.version !== version.version) {
    fail(`latest.yml declares ${latest?.version ?? 'no version'}, expected ${version.version}`)
  }
  const installerFile = `Soma-${version.version}-win-x64-setup.exe`
  const { download, url } = validateVersionDownload('win-x64', installerFile)
  const latestFile = Array.isArray(latest?.files)
    ? latest.files.find(
        (entry) => typeof entry?.url === 'string' && basename(entry.url) === installerFile
      )
    : null
  if (!latestFile || latestFile.size !== download.size) {
    fail('latest.yml installer size does not match version.json')
  }
  const resolvedInstallerUrl = await probeRangedDownload(url, download.size, 'Windows installer')
  if (
    !isApprovedInstallerDelivery({
      requestUrl: url,
      finalUrl: resolvedInstallerUrl,
      installerFile,
      version: version.version
    })
  ) {
    fail(`installer redirect is not an approved release delivery: ${resolvedInstallerUrl.href}`)
  }
  platformDownloads['win-x64'] = {
    label: 'Windows 10 19041+ / 11 x64 · Win11 ARM64 模拟运行',
    file: installerFile,
    bytes: download.size,
    sha256: download.sha256,
    url: publicInstallerUrl({ requestUrl: url })
  }
  verifiedSha256.latestYml = sha256(latestResource.bytes)
}

let latestMacUrl = null
if (hasMac) {
  latestMacUrl = `${baseUrl}/latest-mac.yml`
  const latestMacResource = await fetchBytes(latestMacUrl)
  if (sha256(latestMacResource.bytes) !== checksums.get('latest-mac.yml')) {
    fail('SHA256SUMS.txt does not match the bytes served for latest-mac.yml')
  }
  let latestMac
  try {
    latestMac = YAML.parse(latestMacResource.bytes.toString('utf8'))
  } catch (error) {
    fail(
      `latest-mac.yml is invalid YAML: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  if (latestMac?.version !== version.version) {
    fail(
      `latest-mac.yml declares ${latestMac?.version ?? 'no version'}, expected ${version.version}`
    )
  }
  verifiedSha256.latestMacYml = sha256(latestMacResource.bytes)
  for (const arch of ['arm64', 'x64']) {
    const key = `mac-${arch}`
    const installerFile = `Soma-${version.version}-mac-${arch}.dmg`
    const updateFile = `Soma-${version.version}-mac-${arch}.zip`
    const { download, url } = validateVersionDownload(key, installerFile)
    const feedFile = Array.isArray(latestMac?.files)
      ? latestMac.files.find(
          (entry) => typeof entry?.url === 'string' && basename(entry.url) === updateFile
        )
      : null
    if (!feedFile || !Number.isSafeInteger(feedFile.size) || feedFile.size <= 0) {
      fail(`latest-mac.yml has no valid ${updateFile} entry`)
    }
    if (!checksums.has(updateFile)) fail(`SHA256SUMS.txt does not list ${updateFile}`)
    const resolvedInstallerUrl = await probeRangedDownload(url, download.size, `${key} DMG`)
    if (
      !isApprovedMacInstallerDelivery({
        requestUrl: url,
        finalUrl: resolvedInstallerUrl,
        installerFile,
        version: version.version
      })
    ) {
      fail(`${key} redirect is not an approved release delivery: ${resolvedInstallerUrl.href}`)
    }
    platformDownloads[key] = {
      label: arch === 'arm64' ? 'macOS 12+ · Apple 芯片' : 'macOS 12+ · Intel',
      file: installerFile,
      bytes: download.size,
      sha256: download.sha256,
      url: publicInstallerUrl({ requestUrl: url })
    }
  }
}

// Eligibility is only claimed when the public channel serves a manifest with a matching detached
// digest and an explicit eligible verdict. A missing manifest keeps the website in the honest,
// downloadable-but-not-GA state.
let releaseEligible = false
let releaseManifest = null
const manifestResource = await fetchBytes(`${baseUrl}/release-manifest.json`, {
  allowNotFound: true
})
if (manifestResource) {
  const manifest = readJson(manifestResource.bytes.toString('utf8'), 'release-manifest.json')
  if (manifest?.version !== version.version) {
    fail('public release manifest does not describe the published version')
  }
  // A stable channel may carry an explicitly internal, unsigned exception build. Its manifest is
  // still useful evidence that the version matches the feed, but it can never make the release
  // eligible. Unknown manifest kinds remain a hard failure so a malformed publication is caught.
  if (
    manifest?.kind !== 'soma-release-manifest' &&
    manifest?.kind !== 'soma-internal-release-manifest'
  ) {
    fail('public release manifest has an unsupported kind')
  }
  if (manifest.kind === 'soma-release-manifest' && manifest.releaseEligible === true) {
    const sidecarResource = await fetchBytes(`${baseUrl}/release-manifest.json.sha256`)
    const sidecar = /^([a-f0-9]{64})\s+\*?release-manifest\.json\s*$/iu.exec(
      sidecarResource.bytes.toString('utf8').trim()
    )
    if (!sidecar || sidecar[1].toLowerCase() !== sha256(manifestResource.bytes)) {
      fail('public release manifest has no valid detached SHA-256')
    }
    releaseEligible = true
    releaseManifest = {
      sha256: sha256(manifestResource.bytes),
      digestUrl: `${baseUrl}/release-manifest.json.sha256`
    }
  }
}

const blockers = []
if (!releaseEligible) blockers.push('PUBLIC_RELEASE_NOT_ELIGIBLE')
if (authenticode !== 'Signed' && !signatureRiskAccepted) blockers.push('WINDOWS_INSTALLER_UNSIGNED')
if (hasMac) blockers.push('MACOS_SIGNATURE_UNREPORTED')
blockers.sort()

const primaryDownload = platformDownloads['win-x64'] ?? Object.values(platformDownloads)[0]
const snapshot = {
  schema: 'soma-public-release/v2',
  channel: 'stable',
  capturedAt: new Date().toISOString(),
  source: {
    baseUrl,
    versionUrl,
    checksumsUrl,
    ...(latestUrl ? { latestUrl } : {}),
    ...(latestMacUrl ? { latestMacUrl } : {}),
    installerUrl: primaryDownload.url,
    verifiedSha256,
    releaseManifest
  },
  version: version.version,
  releaseDate: typeof version.releaseDate === 'string' ? version.releaseDate : null,
  downloads: platformDownloads,
  installer: platformDownloads['win-x64'] ?? null,
  signature: {
    authenticode,
    timestamped,
    signatureRiskAccepted,
    platforms: {
      ...(hasWindows
        ? { 'win-x64': { kind: 'authenticode', status: authenticode, timestamped } }
        : {}),
      ...(hasMac
        ? {
            'mac-arm64': { kind: 'developer-id', status: 'not-recorded', notarized: false },
            'mac-x64': { kind: 'developer-id', status: 'not-recorded', notarized: false }
          }
        : {})
    }
  },
  releaseEligible,
  blockers
}

if (checkOnly) {
  let existing
  try {
    existing = JSON.parse(await readFile(OUTPUT, 'utf8'))
  } catch (error) {
    fail(`cannot read ${OUTPUT}: ${error instanceof Error ? error.message : String(error)}`)
  }
  const comparable = (entry) => JSON.stringify({ ...entry, capturedAt: null })
  if (comparable(existing) !== comparable(snapshot)) {
    fail('website public-release snapshot is stale; run npm run website:sync-release')
  }
  console.log(
    `[public-release] current: ${snapshot.version} ${Object.keys(platformDownloads).join(',')}`
  )
} else {
  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  console.log(
    `[public-release] wrote ${snapshot.version} ${Object.keys(platformDownloads).join(',')}`
  )
}
