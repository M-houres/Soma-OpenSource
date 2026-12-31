/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createHash } from 'node:crypto'
import { closeSync, openSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Release installers can exceed a gigabyte. Keep hashing bounded without changing the synchronous
// manifest API used by the CLI and its consumers.
export function artifactHash(file, algorithm, encoding = 'hex') {
  const fd = openSync(file, 'r')
  try {
    const hash = createHash(algorithm)
    const buffer = Buffer.alloc(1024 * 1024)
    let length
    while ((length = readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, length))
    }
    return hash.digest(encoding)
  } finally {
    closeSync(fd)
  }
}

// Windows installers and their blockmaps are immutable CDN objects. Including a content digest in
// the directory keeps a rebuilt candidate at the same semantic version from reusing an older edge
// cache entry, while leaving every other platform's established layout unchanged.
export function releaseAssetPath(version, filename, installerSha256) {
  const windows = /-win-x64-setup\.exe(?:\.blockmap)?$/.test(filename)
  if (!windows) return `releases/${version}/${filename}`
  if (!/^[a-f0-9]{64}$/i.test(installerSha256 ?? '')) {
    throw new Error(`A full SHA-256 is required for the Windows release asset: ${filename}`)
  }
  return `releases/${version}/${installerSha256.toLowerCase().slice(0, 16)}/${filename}`
}

export function validateArtifactName(name, version, allowLegacyNames = false) {
  if (
    typeof name !== 'string' ||
    /[/\\\r\n]/.test(name) ||
    !(
      name.startsWith(`Soma-${version}-`) ||
      name.startsWith(`Soma_${version}_`) ||
      name.startsWith(`aipoch-open-science-${version}-`) ||
      name.startsWith(`aipoch-open-science_${version}_`) ||
      (allowLegacyNames &&
        (name.startsWith(`open-science-${version}-`) ||
          name.startsWith(`open-science_${version}_`)))
    )
  ) {
    throw new Error(`Artifact name does not match release ${version}: ${name}`)
  }
}

// The published Windows feed points at a content-addressed release object, while the local dist directory
// keeps installers flat. Resolve each entry to its on-disk file name so both layouts verify the
// same bytes, but reject anything that could escape the release directory.
function feedArtifactName(url) {
  if (typeof url !== 'string' || url.length === 0 || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) {
    throw new Error(`Invalid update feed artifact path: ${url}`)
  }
  const segments = url.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(`Invalid update feed artifact path: ${url}`)
  }
  return segments[segments.length - 1]
}

export function validateUpdateFeed(
  feed,
  dir,
  version,
  metadataOnly = false,
  allowLegacyNames = false
) {
  if (feed?.version !== version || !Array.isArray(feed.files) || feed.files.length === 0) {
    throw new Error(`Invalid update feed for release ${version}`)
  }
  const seen = new Set()
  for (const file of feed.files) {
    const artifactName = feedArtifactName(file.url)
    validateArtifactName(artifactName, version, allowLegacyNames)
    if (seen.has(file.url)) throw new Error(`Duplicate feed artifact: ${file.url}`)
    seen.add(file.url)
    const stat = statSync(join(dir, artifactName))
    if (
      !stat.isFile() ||
      !Number.isSafeInteger(file.size) ||
      file.size <= 0 ||
      file.size !== stat.size
    ) {
      throw new Error(`Feed artifact size mismatch: ${file.url}`)
    }
    if (typeof file.sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512)) {
      throw new Error(`Invalid feed SHA512: ${file.url}`)
    }
    if (
      !metadataOnly &&
      artifactHash(join(dir, artifactName), 'sha512', 'base64') !== file.sha512
    ) {
      throw new Error(`Feed artifact SHA512 mismatch: ${file.url}`)
    }
  }
  if (feed.path !== undefined || feed.sha512 !== undefined) {
    const legacy = feed.files.find((file) => file.url === feed.path)
    if (!legacy || legacy.sha512 !== feed.sha512)
      throw new Error('Legacy feed fields disagree with files')
  }
  return feed
}
