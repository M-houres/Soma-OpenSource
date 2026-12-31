import { createHash } from 'node:crypto'

export const CASE_SNAPSHOT_CANONICALIZATION = 'soma-json-sorted-keys-v1'

const SHA256_PATTERN = /^[a-f0-9]{64}$/u
const decodePointerToken = (token) => token.replaceAll('~1', '/').replaceAll('~0', '~')

const parsePointer = (pointer) => {
  if (typeof pointer !== 'string' || !pointer.startsWith('/') || pointer === '/') {
    throw new Error(`Invalid JSON pointer for volatile source content: ${String(pointer)}`)
  }
  return pointer
    .slice(1)
    .split('/')
    .map(decodePointerToken)
}

export const normalizeCaseContentVerification = (value, label = 'source dataset') => {
  if (value === undefined || value === null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} has an invalid content verification declaration.`)
  }
  if (value.algorithm !== 'sha256') {
    throw new Error(`${label} content verification must use SHA-256.`)
  }
  if (value.canonicalization !== CASE_SNAPSHOT_CANONICALIZATION) {
    throw new Error(`${label} has an unsupported JSON canonicalization rule.`)
  }
  if (typeof value.canonicalSha256 !== 'string' || !SHA256_PATTERN.test(value.canonicalSha256)) {
    throw new Error(`${label} has an invalid canonical SHA-256.`)
  }
  if (!Array.isArray(value.volatileJsonPointers) || value.volatileJsonPointers.length === 0) {
    throw new Error(`${label} must declare at least one volatile JSON pointer.`)
  }
  const pointers = value.volatileJsonPointers.map((pointer) => {
    parsePointer(pointer)
    return pointer
  })
  if (new Set(pointers).size !== pointers.length) {
    throw new Error(`${label} declares a volatile JSON pointer more than once.`)
  }
  return {
    algorithm: 'sha256',
    canonicalization: CASE_SNAPSHOT_CANONICALIZATION,
    canonicalSha256: value.canonicalSha256,
    volatileJsonPointers: pointers
  }
}

const canonicalize = (value) => {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .filter((key) => value[key] !== undefined)
      .map((key) => [key, canonicalize(value[key])])
  )
}

const removePointer = (document, pointer) => {
  const tokens = parsePointer(pointer)
  let current = document
  for (const token of tokens.slice(0, -1)) {
    if (!current || typeof current !== 'object' || !(token in current)) return false
    current = current[token]
  }
  if (!current || typeof current !== 'object' || !(tokens.at(-1) in current)) return false
  delete current[tokens.at(-1)]
  return true
}

const readPointer = (document, pointer) => {
  let current = document
  for (const token of parsePointer(pointer)) {
    if (!current || typeof current !== 'object' || !(token in current)) return undefined
    current = current[token]
  }
  return current
}

const canonicalJsonSha256 = (buffer, declaration) => {
  const document = JSON.parse(buffer.toString('utf8'))
  const original = JSON.parse(buffer.toString('utf8'))
  for (const pointer of declaration.volatileJsonPointers) {
    if (!removePointer(document, pointer)) {
      throw new Error(`Declared volatile JSON pointer is missing from the source: ${pointer}`)
    }
  }
  return {
    sha256: createHash('sha256')
      .update(Buffer.from(JSON.stringify(canonicalize(document)), 'utf8'))
      .digest('hex'),
    volatileValues: declaration.volatileJsonPointers.map((pointer) => ({
      pointer,
      value: readPointer(original, pointer) ?? null
    }))
  }
}

export const verifyCaseSnapshotBytes = (buffer, dataset) => {
  if (typeof dataset?.sha256 !== 'string' || !SHA256_PATTERN.test(dataset.sha256)) {
    throw new Error('The pinned source dataset has an invalid SHA-256 declaration.')
  }
  const rawSha256 = createHash('sha256').update(buffer).digest('hex')
  if (rawSha256 === dataset.sha256) {
    if (Number.isSafeInteger(dataset.sizeBytes) && buffer.byteLength !== dataset.sizeBytes) {
      throw new Error(
        `Source snapshot size mismatch: expected ${dataset.sizeBytes}, received ${buffer.byteLength}.`
      )
    }
    return { mode: 'pinned', rawSha256, sizeBytes: buffer.byteLength }
  }

  const contentVerification = normalizeCaseContentVerification(
    dataset.contentVerification,
    `source snapshot ${dataset.path ?? dataset.id ?? ''}`
  )
  if (!contentVerification) {
    throw new Error(
      `Source snapshot SHA-256 mismatch: expected ${dataset.sha256}, received ${rawSha256}.`
    )
  }
  const canonical = canonicalJsonSha256(buffer, contentVerification)
  if (canonical.sha256 !== contentVerification.canonicalSha256) {
    throw new Error(
      `Source content fingerprint mismatch: expected ${contentVerification.canonicalSha256}, received ${canonical.sha256}; raw SHA-256 expected ${dataset.sha256}, received ${rawSha256}.`
    )
  }
  return {
    mode: 'canonical-content',
    rawSha256,
    sizeBytes: buffer.byteLength,
    canonicalSha256: canonical.sha256,
    contentVerification,
    volatileValues: canonical.volatileValues
  }
}
