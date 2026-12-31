import { createHash } from 'node:crypto'
import { join } from 'node:path'

// Completed-run environment manifests are immutable, content-addressed documents. A Run record keeps
// the checksum; the body is stored here once per distinct capture. A long Session that keeps the
// same environment therefore stops copying tens of kilobytes into run.json for every Run.
export const environmentManifestDirectory = (dataRoot: string): string =>
  join(dataRoot, 'runtime', 'provenance', 'environment-manifests')

// Checksums come from the Run document on the read path, so the path builder is a trust boundary:
// an unvalidated value would let a corrupted or imported run.json address files outside this store.
export const ENVIRONMENT_MANIFEST_CHECKSUM_PATTERN = /^[a-f0-9]{64}$/u

export const isEnvironmentManifestChecksum = (value: unknown): value is string =>
  typeof value === 'string' && ENVIRONMENT_MANIFEST_CHECKSUM_PATTERN.test(value)

export const environmentManifestPath = (dataRoot: string, checksum: string): string => {
  if (!isEnvironmentManifestChecksum(checksum)) {
    throw new Error('Environment manifest checksum must be a lowercase SHA-256 digest.')
  }
  return join(environmentManifestDirectory(dataRoot), `${checksum}.json`)
}

// The checksum covers this exact serialization, so readers can verify a sidecar before trusting it.
export const serializeEnvironmentManifest = (manifest: unknown): string =>
  `${JSON.stringify(manifest, null, 2)}\n`

export const environmentManifestChecksum = (serialized: string): string =>
  createHash('sha256').update(serialized).digest('hex')
