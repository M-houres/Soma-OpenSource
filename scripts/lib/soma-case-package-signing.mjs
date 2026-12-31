import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'

export const SOMA_CASE_PACKAGE_MAX_BYTES = 128 * 1024 * 1024

const CASE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u
const SHA256_PATTERN = /^[a-f0-9]{64}$/u

const assertIdentity = (caseId, version) => {
  if (!CASE_ID_PATTERN.test(caseId ?? '')) {
    throw new Error('caseId must be a lowercase hyphenated Soma case identifier.')
  }
  if (!VERSION_PATTERN.test(version ?? '')) {
    throw new Error('version must be a semantic version such as 1.0.0.')
  }
}

export const normalizeCasePackagePublicBaseUrl = (value) => {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('publicBaseUrl must be an absolute HTTPS URL.')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('publicBaseUrl must be HTTPS without credentials, query, or fragment.')
  }
  if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`
  return url.toString()
}

export const somaCasePackageFileName = (caseId, version, sha256) => {
  assertIdentity(caseId, version)
  if (!SHA256_PATTERN.test(sha256 ?? '')) throw new Error('sha256 must be lowercase hexadecimal.')
  return `${caseId}-${version}-${sha256}.zip`
}

export const somaCasePackageSignaturePayload = ({ caseId, version, url, sha256, bytes, signingKeyId }) =>
  Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      caseId,
      version,
      url,
      sha256,
      bytes,
      signingKeyId
    }),
    'utf8'
  )

export const signCasePackageArtifact = ({
  caseId,
  version,
  zipBytes,
  publicBaseUrl,
  signingKeyId,
  privateKeyPem
}) => {
  assertIdentity(caseId, version)
  const bytes = Buffer.from(zipBytes ?? [])
  if (bytes.length === 0 || bytes.length > SOMA_CASE_PACKAGE_MAX_BYTES) {
    throw new Error(`zipBytes must contain between 1 and ${SOMA_CASE_PACKAGE_MAX_BYTES} bytes.`)
  }
  if (!signingKeyId?.trim() || signingKeyId.trim().length > 128) {
    throw new Error('signingKeyId must contain between 1 and 128 characters.')
  }
  const keyId = signingKeyId.trim()
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const url = new URL(
    somaCasePackageFileName(caseId, version, sha256),
    normalizeCasePackagePublicBaseUrl(publicBaseUrl)
  ).toString()
  const unsigned = { url, sha256, bytes: bytes.length, signingKeyId: keyId }
  const payload = somaCasePackageSignaturePayload({ caseId, version, ...unsigned })
  const signatureBase64 = sign(null, payload, createPrivateKey(privateKeyPem)).toString('base64')
  return {
    caseId,
    version,
    metadata: {
      casePackageArtifact: {
        ...unsigned,
        signatureBase64
      }
    }
  }
}

export const verifyCasePackageArtifact = ({
  caseId,
  version,
  artifact,
  publicKeyPem
}) => {
  assertIdentity(caseId, version)
  if (!artifact || artifact.bytes < 1 || artifact.bytes > SOMA_CASE_PACKAGE_MAX_BYTES) return false
  if (!SHA256_PATTERN.test(artifact.sha256 ?? '')) return false
  try {
    return verify(
      null,
      somaCasePackageSignaturePayload({ caseId, version, ...artifact }),
      createPublicKey(publicKeyPem),
      Buffer.from(artifact.signatureBase64, 'base64')
    )
  } catch {
    return false
  }
}
