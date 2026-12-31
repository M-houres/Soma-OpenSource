import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { AppConfig } from '../config.js'
import { AppError } from '../lib/errors.js'

const CASE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u
const PACKAGE_FILE_PATTERN = /^[a-z0-9][a-z0-9-]*-[0-9A-Za-z][0-9A-Za-z._+-]*-[a-f0-9]{64}\.zip$/u
const SHA256_PATTERN = /^[a-f0-9]{64}$/u
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/u

export const SOMA_CASE_PACKAGE_MAX_BYTES = 128 * 1024 * 1024

export type StoredCasePackageArtifact = Readonly<{
  url: string
  sha256: string
  bytes: number
  signatureBase64: string
  signingKeyId: string
}>

export type SomaCasePackageStorageOptions = Readonly<{
  root: string
  publicBaseUrl: string
  signingPublicKeyBase64: string
  signingKeyId: string
  previousSigningPublicKeyBase64?: string
  previousSigningKeyId?: string
}>

const normalizePublicBaseUrl = (value: string): string => {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new AppError(
      500,
      'case_package_configuration_invalid',
      'CASE_PACKAGE_PUBLIC_BASE_URL must be an absolute HTTPS URL.'
    )
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new AppError(
      500,
      'case_package_configuration_invalid',
      'CASE_PACKAGE_PUBLIC_BASE_URL must be HTTPS without credentials, query, or fragment.'
    )
  }
  if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`
  return url.toString()
}

const assertIdentity = (caseId: string, version: string): void => {
  if (!CASE_ID_PATTERN.test(caseId)) {
    throw new AppError(400, 'invalid_case_id', 'The case product has an invalid case ID.')
  }
  if (!VERSION_PATTERN.test(version)) {
    throw new AppError(400, 'invalid_case_version', 'The case product has an invalid version.')
  }
}

const packageFileName = (caseId: string, version: string, sha256: string): string =>
  `${caseId}-${version}-${sha256}.zip`

const signaturePayload = (input: {
  caseId: string
  version: string
  url: string
  sha256: string
  bytes: number
  signingKeyId: string
}): Buffer =>
  Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      caseId: input.caseId,
      version: input.version,
      url: input.url,
      sha256: input.sha256,
      bytes: input.bytes,
      signingKeyId: input.signingKeyId
    }),
    'utf8'
  )

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export class SomaCasePackageStorage {
  private readonly root: string
  private readonly publicBaseUrl: string
  private readonly publicKey: ReturnType<typeof createPublicKey>
  private readonly signingKeyId: string
  private readonly trustedPublicKeys = new Map<string, ReturnType<typeof createPublicKey>>()

  constructor(options: SomaCasePackageStorageOptions) {
    this.root = resolve(options.root)
    this.publicBaseUrl = normalizePublicBaseUrl(options.publicBaseUrl)
    this.signingKeyId = options.signingKeyId.trim()
    if (!this.signingKeyId || this.signingKeyId.length > 128) {
      throw new AppError(
        500,
        'case_package_configuration_invalid',
        'CASE_PACKAGE_SIGNING_KEY_ID must contain between 1 and 128 characters.'
      )
    }
    try {
      this.publicKey = createPublicKey({
        key: Buffer.from(options.signingPublicKeyBase64, 'base64'),
        format: 'der',
        type: 'spki'
      })
    } catch {
      throw new AppError(
        500,
        'case_package_configuration_invalid',
        'CASE_PACKAGE_SIGNING_PUBLIC_KEY is not a valid SPKI public key.'
      )
    }
    this.trustedPublicKeys.set(this.signingKeyId, this.publicKey)

    const hasPreviousPublicKey = Boolean(options.previousSigningPublicKeyBase64)
    const hasPreviousKeyId = Boolean(options.previousSigningKeyId)
    if (hasPreviousPublicKey !== hasPreviousKeyId) {
      throw new AppError(
        500,
        'case_package_configuration_invalid',
        'The previous case package signing key ID and public key must be configured together.'
      )
    }
    if (hasPreviousPublicKey && options.previousSigningKeyId) {
      const previousKeyId = options.previousSigningKeyId.trim()
      if (!previousKeyId || previousKeyId.length > 128 || previousKeyId === this.signingKeyId) {
        throw new AppError(
          500,
          'case_package_configuration_invalid',
          'The previous case package signing key ID is invalid or duplicates the active key ID.'
        )
      }
      try {
        this.trustedPublicKeys.set(
          previousKeyId,
          createPublicKey({
            key: Buffer.from(options.previousSigningPublicKeyBase64!, 'base64'),
            format: 'der',
            type: 'spki'
          })
        )
      } catch {
        throw new AppError(
          500,
          'case_package_configuration_invalid',
          'CASE_PACKAGE_PREVIOUS_SIGNING_PUBLIC_KEY is not a valid SPKI public key.'
        )
      }
    }
  }

  private async ensureRoot(): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const details = await lstat(this.root)
    if (!details.isDirectory() || details.isSymbolicLink()) {
      throw new AppError(
        500,
        'case_package_storage_invalid',
        'The case package storage root must be a real directory.'
      )
    }
  }

  async store(input: {
    caseId: string
    version: string
    bytes: Uint8Array
    signatureBase64: string
    signingKeyId: string
  }): Promise<StoredCasePackageArtifact> {
    assertIdentity(input.caseId, input.version)
    const bytes = Buffer.from(input.bytes)
    if (bytes.length < 1 || bytes.length > SOMA_CASE_PACKAGE_MAX_BYTES) {
      throw new AppError(
        413,
        'case_package_too_large',
        `Case packages must contain between 1 and ${SOMA_CASE_PACKAGE_MAX_BYTES} bytes.`
      )
    }
    if (input.signingKeyId !== this.signingKeyId) {
      throw new AppError(
        400,
        'case_package_key_unknown',
        'The case package was signed by a key this operations service does not trust.'
      )
    }
    if (!BASE64_PATTERN.test(input.signatureBase64)) {
      throw new AppError(
        400,
        'case_package_signature_invalid',
        'The case package signature is invalid.'
      )
    }

    const digest = sha256(bytes)
    if (!SHA256_PATTERN.test(digest)) {
      throw new AppError(500, 'case_package_hash_failed', 'Could not hash the case package.')
    }
    const fileName = packageFileName(input.caseId, input.version, digest)
    const url = new URL(fileName, this.publicBaseUrl).toString()
    const unsigned = {
      caseId: input.caseId,
      version: input.version,
      url,
      sha256: digest,
      bytes: bytes.length,
      signingKeyId: this.signingKeyId
    }
    const validSignature = verify(
      null,
      signaturePayload(unsigned),
      this.publicKey,
      Buffer.from(input.signatureBase64, 'base64')
    )
    if (!validSignature) {
      throw new AppError(
        400,
        'case_package_signature_invalid',
        'The case package signature does not match its identity, URL, bytes, or signing key.'
      )
    }
    const artifact = {
      url: unsigned.url,
      sha256: unsigned.sha256,
      bytes: unsigned.bytes,
      signingKeyId: unsigned.signingKeyId,
      signatureBase64: input.signatureBase64
    }

    await this.ensureRoot()
    const target = join(this.root, fileName)
    const existing = await lstat(target).catch(() => null)
    if (existing) {
      if (!existing.isFile() || existing.isSymbolicLink() || existing.size !== bytes.length) {
        throw new AppError(
          409,
          'case_package_cache_corrupt',
          'An immutable package with this hash exists but does not match the uploaded bytes.'
        )
      }
      const existingBytes = await readFile(target)
      if (sha256(existingBytes) !== digest) {
        throw new AppError(
          409,
          'case_package_cache_corrupt',
          'An immutable package with this hash exists but does not match the uploaded bytes.'
        )
      }
      return artifact
    }

    const temporary = join(this.root, `.${fileName}.${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 })
      await rename(temporary, target)
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined)
      throw error
    }
    return artifact
  }

  /**
   * Re-verify a historical artifact before it becomes the live descriptor.
   * Database history is not trusted on its own: identity, URL, signature,
   * size, presence and content hash must all still agree.
   */
  async verifyArtifact(input: {
    caseId: string
    version: string
    artifact: StoredCasePackageArtifact
  }): Promise<void> {
    assertIdentity(input.caseId, input.version)
    const artifact = input.artifact
    const trustedKey = this.trustedPublicKeys.get(artifact.signingKeyId)
    if (!trustedKey) {
      throw new AppError(
        409,
        'case_package_artifact_untrusted',
        'The historical package was signed by a key this operations service no longer trusts.'
      )
    }
    if (
      !SHA256_PATTERN.test(artifact.sha256) ||
      !BASE64_PATTERN.test(artifact.signatureBase64) ||
      !Number.isSafeInteger(artifact.bytes) ||
      artifact.bytes < 1 ||
      artifact.bytes > SOMA_CASE_PACKAGE_MAX_BYTES
    ) {
      throw new AppError(
        409,
        'case_package_artifact_invalid',
        'The historical package descriptor is invalid.'
      )
    }
    const fileName = packageFileName(input.caseId, input.version, artifact.sha256)
    const expectedUrl = new URL(fileName, this.publicBaseUrl).toString()
    if (artifact.url !== expectedUrl) {
      throw new AppError(
        409,
        'case_package_artifact_invalid',
        'The historical package URL does not match its case identity and content hash.'
      )
    }
    const validSignature = verify(
      null,
      signaturePayload({
        caseId: input.caseId,
        version: input.version,
        url: artifact.url,
        sha256: artifact.sha256,
        bytes: artifact.bytes,
        signingKeyId: artifact.signingKeyId
      }),
      trustedKey,
      Buffer.from(artifact.signatureBase64, 'base64')
    )
    if (!validSignature) {
      throw new AppError(
        409,
        'case_package_artifact_invalid',
        'The historical package signature does not match its recorded identity.'
      )
    }
    const file = await this.resolvePublicFile(fileName)
    if (!file) {
      throw new AppError(
        409,
        'case_package_artifact_unavailable',
        'The historical package file is no longer available in immutable storage.'
      )
    }
    if (file.bytes !== artifact.bytes) {
      throw new AppError(
        409,
        'case_package_artifact_corrupt',
        'The historical package file size does not match its recorded descriptor.'
      )
    }
    const actualSha256 = sha256(await readFile(file.path))
    if (actualSha256 !== artifact.sha256) {
      throw new AppError(
        409,
        'case_package_artifact_corrupt',
        'The historical package file content does not match its recorded hash.'
      )
    }
  }

  async resolvePublicFile(fileName: string): Promise<{ path: string; bytes: number } | null> {
    if (!PACKAGE_FILE_PATTERN.test(fileName)) return null
    await this.ensureRoot()
    const path = join(this.root, fileName)
    const details = await lstat(path).catch(() => null)
    if (!details?.isFile() || details.isSymbolicLink()) return null
    return { path, bytes: details.size }
  }
}

export const createSomaCasePackageStorage = (config: AppConfig): SomaCasePackageStorage | null => {
  if (
    !config.casePackageStorageDir ||
    !config.casePackagePublicBaseUrl ||
    !config.casePackageSigningPublicKey ||
    !config.casePackageSigningKeyId
  ) {
    return null
  }
  return new SomaCasePackageStorage({
    root: config.casePackageStorageDir,
    publicBaseUrl: config.casePackagePublicBaseUrl,
    signingPublicKeyBase64: config.casePackageSigningPublicKey,
    signingKeyId: config.casePackageSigningKeyId,
    ...(config.casePackagePreviousSigningPublicKey && config.casePackagePreviousSigningKeyId
      ? {
          previousSigningPublicKeyBase64: config.casePackagePreviousSigningPublicKey,
          previousSigningKeyId: config.casePackagePreviousSigningKeyId
        }
      : {})
  })
}
