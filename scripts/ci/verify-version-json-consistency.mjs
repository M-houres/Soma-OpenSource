/* eslint-disable @typescript-eslint/explicit-function-return-type */

// The release manifest binds the build-time version.json by SHA-256. The mirror workflow must
// publish those exact bytes instead of regenerating a second manifest with a different releaseDate.
// This check proves the two projections describe the same release before the published file wins.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

export function compareVersionManifests(generated, published) {
  const errors = []
  for (const manifest of [generated, published]) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      errors.push('version manifest must be an object')
      return errors
    }
    if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
      errors.push(`invalid version: ${manifest.version ?? 'missing'}`)
    }
    if (!manifest.downloads || typeof manifest.downloads !== 'object') {
      errors.push('downloads must be an object')
    }
  }
  if (errors.length > 0) return errors
  if (generated.version !== published.version) {
    errors.push(`version differs: generated=${generated.version} published=${published.version}`)
  }
  for (const field of ['downloads', 'notes', 'localizedNotes']) {
    if (stableStringify(generated[field]) !== stableStringify(published[field])) {
      errors.push(`${field} differs between the generated and release-published manifest`)
    }
  }
  return errors
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [generatedPath, publishedPath] = process.argv.slice(2)
  if (!generatedPath || !publishedPath) {
    console.error(
      'Usage: node scripts/ci/verify-version-json-consistency.mjs <generated> <published>'
    )
    process.exit(1)
  }
  let generated
  let published
  try {
    generated = JSON.parse(readFileSync(resolve(generatedPath), 'utf8'))
    published = JSON.parse(readFileSync(resolve(publishedPath), 'utf8'))
  } catch (error) {
    console.error(
      `[version-json] unreadable manifest: ${error instanceof Error ? error.message : String(error)}`
    )
    process.exit(1)
  }
  const errors = compareVersionManifests(generated, published)
  if (errors.length > 0) {
    for (const error of errors) console.error(`[version-json] ${error}`)
    process.exit(1)
  }
  console.log(
    `[version-json] consistent version=${published.version} downloads=${Object.keys(published.downloads).sort().join(',')}`
  )
}
