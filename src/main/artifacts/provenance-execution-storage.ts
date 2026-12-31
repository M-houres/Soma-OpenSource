import { gunzipSync, gzip, gzipSync } from 'node:zlib'
import { promisify } from 'node:util'

const STORAGE_ENCODING = 'gzip-base64-v1'
const STORAGE_ENCODING_KEY = '$somaExecutionSnapshotEncoding'
const STORAGE_ENVELOPE_PREFIX = `{"${STORAGE_ENCODING_KEY}":"${STORAGE_ENCODING}","data":"`
const MAX_DECODED_SNAPSHOT_BYTES = 16 * 1024 * 1024
const gzipAsync = promisify(gzip)

export const ARTIFACT_EXECUTION_SNAPSHOT_STORAGE_ENVELOPE_PREFIX = STORAGE_ENVELOPE_PREFIX

export const encodeArtifactExecutionSnapshotForStorage = (json: string): string => {
  if (!json) return json
  if (json.startsWith(STORAGE_ENVELOPE_PREFIX)) return json
  const sourceBytes = Buffer.byteLength(json, 'utf8')
  const compressed = gzipSync(Buffer.from(json, 'utf8'), { level: 6 }).toString('base64')
  return selectStorageEncoding(json, sourceBytes, compressed)
}

export const encodeArtifactExecutionSnapshotForStorageAsync = async (
  json: string
): Promise<string> => {
  if (!json) return json
  if (json.startsWith(STORAGE_ENVELOPE_PREFIX)) return json
  const sourceBytes = Buffer.byteLength(json, 'utf8')
  const compressed = (await gzipAsync(Buffer.from(json, 'utf8'), { level: 6 })).toString('base64')
  return selectStorageEncoding(json, sourceBytes, compressed)
}

function selectStorageEncoding(json: string, sourceBytes: number, compressed: string): string {
  const envelope = JSON.stringify({
    [STORAGE_ENCODING_KEY]: STORAGE_ENCODING,
    data: compressed
  })
  // The SQLite column carries a JSON CHECK constraint. Both forms are valid JSON objects, so a
  // snapshot that does not benefit from compression stays byte-for-byte compatible with old rows.
  return Buffer.byteLength(envelope, 'utf8') < sourceBytes ? envelope : json
}

export function decodeArtifactExecutionSnapshotFromStorage(value: string): string
export function decodeArtifactExecutionSnapshotFromStorage(value: null): null
export function decodeArtifactExecutionSnapshotFromStorage(value: undefined): undefined
export function decodeArtifactExecutionSnapshotFromStorage(
  value: string | null | undefined
): string | null | undefined
export function decodeArtifactExecutionSnapshotFromStorage(
  value: string | null | undefined
): string | null | undefined {
  if (typeof value !== 'string' || !value.startsWith(STORAGE_ENVELOPE_PREFIX)) return value
  let envelope: unknown
  try {
    envelope = JSON.parse(value)
  } catch (error) {
    throw new Error('Artifact execution snapshot storage envelope is not valid JSON.', {
      cause: error
    })
  }
  if (
    !envelope ||
    typeof envelope !== 'object' ||
    (envelope as Record<string, unknown>)[STORAGE_ENCODING_KEY] !== STORAGE_ENCODING ||
    typeof (envelope as Record<string, unknown>).data !== 'string'
  ) {
    throw new Error('Artifact execution snapshot storage envelope is invalid.')
  }
  try {
    return gunzipSync(Buffer.from((envelope as { data: string }).data, 'base64'), {
      maxOutputLength: MAX_DECODED_SNAPSHOT_BYTES
    }).toString('utf8')
  } catch (error) {
    throw new Error('Artifact execution snapshot storage envelope could not be decompressed.', {
      cause: error
    })
  }
}
