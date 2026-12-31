import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { z } from 'zod'

import {
  assertSomaCaseCompatibility,
  SomaCaseCompatibilityError
} from '../../shared/soma-case-compatibility'
import type {
  SomaCommerceCaseDownloadCapability,
  SomaCommerceCaseProduct
} from '../../shared/soma-commerce'
import {
  parseSomaCasePackageArtifact,
  SOMA_CASE_PACKAGE_MAX_BYTES,
  somaCasePackageSignaturePayload,
  type SomaCasePackageArtifact
} from '../../shared/soma-case-delivery'
import type { SomaCaseImportRequest } from '../../shared/soma-cases'
import type { SomaCasePackageProgress } from '../../shared/soma-cases'
import type { ProjectRepository } from '../projects/repository'

import { importSomaCaseArchive } from './case-archive'
import type { SomaCaseCatalogImportValue } from './case-catalog'
import { readSomaCaseVerification } from './case-catalog'
import { createSomaCaseProjectCopy } from './case-project'
import { SOMA_PROJECTS_DIR } from './project-resources'

export type SomaCasePackageTrust = Readonly<{
  keyId: string
  publicKey: string
}>

export type SomaCasePackageDeliveryErrorCode =
  | 'trust-unavailable'
  | 'artifact-invalid'
  | 'signature-invalid'
  | 'origin-rejected'
  | 'authorization-unavailable'
  | 'authorization-rejected'
  | 'network-error'
  | 'download-too-large'
  | 'integrity-mismatch'
  | 'identity-mismatch'
  | 'verification-missing'
  | 'incompatible'
  | 'import-failed'

export class SomaCasePackageDeliveryError extends Error {
  constructor(
    readonly code: SomaCasePackageDeliveryErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'SomaCasePackageDeliveryError'
  }
}

export type SomaCasePackageDeliveryDependencies = Readonly<{
  cacheRoot: string
  dataRoot: string
  somaVersion: string
  platform: NodeJS.Platform
  projectRepository: Pick<ProjectRepository, 'create' | 'delete' | 'get'>
  prepareProjectResources(projectId: string): Promise<void>
  findImportedProject(
    caseId: string,
    version: string,
    entitlementAccountId?: string
  ): Promise<string | undefined>
  getCurrentAccountId(): Promise<string | undefined>
  resolveTrust(keyId: string): SomaCasePackageTrust | undefined
  getDownloadAuthorization(): Promise<string>
  getDownloadCapability(
    product: SomaCommerceCaseProduct
  ): Promise<SomaCommerceCaseDownloadCapability>
  allowedOrigins?: readonly string[]
  fetchImpl?: typeof globalThis.fetch
  downloadTimeoutMs?: number
  reportProgress?: (progress: SomaCasePackageProgress) => void
}>

const DEFAULT_ALLOWED_ORIGINS = ['https://soma.restin.top'] as const
const SHA256_PATTERN = /^[a-f0-9]{64}$/u
const ACCOUNT_CACHE_PARTITION = /^account-[a-f0-9]{64}$/u
const TRUST_FILE_MAX_BYTES = 64 * 1024
const trustFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    keys: z
      .array(
        z
          .object({
            keyId: z.string().trim().min(1).max(128),
            publicKey: z.string().trim().min(1).max(16_384),
            status: z.enum(['active', 'retired'])
          })
          .strict()
      )
      .min(1)
  })
  .strict()

const normalizeOrigins = (origins: readonly string[]): readonly string[] => {
  const normalized: string[] = []
  for (const origin of origins) {
    let url: URL
    try {
      url = new URL(origin)
    } catch {
      throw new SomaCasePackageDeliveryError('origin-rejected', 'Invalid case package origin.')
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/') {
      throw new SomaCasePackageDeliveryError(
        'origin-rejected',
        'Case package origins must be credential-free HTTPS origins.'
      )
    }
    if (!normalized.includes(url.origin)) normalized.push(url.origin)
  }
  if (normalized.length === 0) {
    throw new SomaCasePackageDeliveryError(
      'origin-rejected',
      'At least one case package origin must be configured.'
    )
  }
  return normalized
}

const validateTrustAnchor = (anchor: SomaCasePackageTrust): SomaCasePackageTrust => {
  try {
    createPublicKey({ key: Buffer.from(anchor.publicKey, 'base64'), format: 'der', type: 'spki' })
  } catch {
    throw new SomaCasePackageDeliveryError(
      'trust-unavailable',
      `Soma case package public key is invalid for key id ${anchor.keyId}.`
    )
  }
  return anchor
}

export const loadSomaCasePackageTrustAnchors = (
  options: {
    environment?: NodeJS.ProcessEnv
    builtinTrustFile?: string
  } = {}
): readonly SomaCasePackageTrust[] => {
  const environment = options.environment ?? process.env
  const keyId = environment.SOMA_CASE_PACKAGE_KEY_ID?.trim()
  const publicKey = environment.SOMA_CASE_PACKAGE_PUBLIC_KEY?.trim()
  if (!keyId && !publicKey) {
    if (!options.builtinTrustFile) return []
    let serialized: string
    try {
      serialized = readFileSync(options.builtinTrustFile, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new SomaCasePackageDeliveryError(
        'trust-unavailable',
        'The bundled Soma case package trust store could not be read.'
      )
    }
    if (Buffer.byteLength(serialized, 'utf8') > TRUST_FILE_MAX_BYTES) {
      throw new SomaCasePackageDeliveryError(
        'trust-unavailable',
        'The bundled Soma case package trust store is too large.'
      )
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(serialized)
    } catch {
      throw new SomaCasePackageDeliveryError(
        'trust-unavailable',
        'The bundled Soma case package trust store is not valid JSON.'
      )
    }
    const result = trustFileSchema.safeParse(parsed)
    if (!result.success) {
      throw new SomaCasePackageDeliveryError(
        'trust-unavailable',
        'The bundled Soma case package trust store does not match its schema.'
      )
    }
    return result.data.keys
      .filter((entry) => entry.status === 'active')
      .map((entry) => validateTrustAnchor({ keyId: entry.keyId, publicKey: entry.publicKey }))
  }
  if (!keyId || !publicKey) {
    throw new SomaCasePackageDeliveryError(
      'trust-unavailable',
      'Soma case package trust configuration is incomplete.'
    )
  }
  return [validateTrustAnchor({ keyId, publicKey })]
}

export const createSomaCasePackageTrustResolver = (
  anchors: readonly SomaCasePackageTrust[]
): ((keyId: string) => SomaCasePackageTrust | undefined) => {
  const byKeyId = new Map(anchors.map((anchor) => [anchor.keyId, anchor]))
  return (keyId) => byKeyId.get(keyId)
}

export const resolveSomaCasePackageAllowedOrigins = (
  environment: NodeJS.ProcessEnv = process.env
): readonly string[] => {
  const configured = environment.SOMA_CASE_PACKAGE_ALLOWED_ORIGINS?.trim()
  return configured
    ? configured
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export class SomaCasePackageDelivery {
  private readonly allowedOrigins: readonly string[]
  private readonly fetchImpl: typeof globalThis.fetch | undefined
  private readonly downloadTimeoutMs: number

  constructor(private readonly dependencies: SomaCasePackageDeliveryDependencies) {
    this.allowedOrigins = normalizeOrigins(dependencies.allowedOrigins ?? DEFAULT_ALLOWED_ORIGINS)
    this.fetchImpl = dependencies.fetchImpl
    this.downloadTimeoutMs = dependencies.downloadTimeoutMs ?? 90_000
  }

  private verifyDescriptor(
    product: SomaCommerceCaseProduct,
    artifact: SomaCasePackageArtifact
  ): void {
    const trust = this.dependencies.resolveTrust(artifact.signingKeyId)
    if (!trust) {
      throw new SomaCasePackageDeliveryError(
        'trust-unavailable',
        'This Soma build does not trust the signing key used by this case package.'
      )
    }
    let publicKey
    try {
      publicKey = createPublicKey({
        key: Buffer.from(trust.publicKey, 'base64'),
        format: 'der',
        type: 'spki'
      })
    } catch {
      throw new SomaCasePackageDeliveryError(
        'trust-unavailable',
        'The configured case package public key is invalid.'
      )
    }
    const payload = somaCasePackageSignaturePayload(
      { caseId: product.caseId, version: product.version },
      artifact
    )
    if (!verify(null, payload, publicKey, Buffer.from(artifact.signatureBase64, 'base64'))) {
      throw new SomaCasePackageDeliveryError(
        'signature-invalid',
        'The case package descriptor signature is invalid.'
      )
    }
    let artifactUrl: URL
    try {
      artifactUrl = new URL(artifact.url)
    } catch {
      throw new SomaCasePackageDeliveryError('artifact-invalid', 'The case package URL is invalid.')
    }
    if (!this.allowedOrigins.includes(artifactUrl.origin)) {
      throw new SomaCasePackageDeliveryError(
        'origin-rejected',
        'The case package download origin is not allowed by this Soma build.'
      )
    }
  }

  async sweepLegacySharedCache(): Promise<void> {
    const root = resolve(this.dependencies.cacheRoot)
    let entries
    try {
      entries = await readdir(root, { withFileTypes: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }
    await Promise.all(
      entries
        .filter((entry) => !ACCOUNT_CACHE_PARTITION.test(entry.name))
        .map((entry) => rm(join(root, entry.name), { recursive: true, force: true }))
    )
  }

  private cachePath(
    product: SomaCommerceCaseProduct,
    artifact: SomaCasePackageArtifact,
    entitlementAccountId: string
  ): string {
    const accountPartition = createHash('sha256').update(entitlementAccountId).digest('hex')
    return join(
      resolve(this.dependencies.cacheRoot),
      `account-${accountPartition}`,
      product.caseId,
      product.version,
      `${artifact.sha256}.zip`
    )
  }

  private async readCache(path: string, artifact: SomaCasePackageArtifact): Promise<Buffer | null> {
    let bytes: Buffer
    try {
      bytes = await readFile(path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
    if (bytes.length !== artifact.bytes || sha256(bytes) !== artifact.sha256) {
      await rm(path, { force: true }).catch(() => undefined)
      return null
    }
    return bytes
  }

  private async writeCache(path: string, bytes: Buffer): Promise<void> {
    const directory = dirname(path)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const temporary = join(directory, `.${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' })
      await rename(temporary, path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined)
    }
  }

  private async resolveDownloadCredentials(product: SomaCommerceCaseProduct): Promise<{
    authorization: string
    capability: SomaCommerceCaseDownloadCapability
  }> {
    let authorization: string
    let capability: SomaCommerceCaseDownloadCapability
    try {
      authorization = await this.dependencies.getDownloadAuthorization()
      capability = await this.dependencies.getDownloadCapability(product)
    } catch (error) {
      throw new SomaCasePackageDeliveryError(
        'authorization-unavailable',
        `The case package download authorization is unavailable: ${error instanceof Error ? error.message : String(error)}`
      )
    }
    return { authorization, capability }
  }

  private async download(
    artifact: SomaCasePackageArtifact,
    credentials: {
      authorization: string
      capability: SomaCommerceCaseDownloadCapability
    },
    onProgress?: (downloadedBytes: number, totalBytes: number) => void
  ): Promise<Buffer> {
    let response: Response
    try {
      response = await (this.fetchImpl ?? globalThis.fetch)(artifact.url, {
        method: 'GET',
        redirect: 'error',
        credentials: 'omit',
        headers: {
          accept: 'application/zip',
          authorization: credentials.authorization,
          [credentials.capability.headerName]: credentials.capability.token
        },
        signal: AbortSignal.timeout(this.downloadTimeoutMs)
      })
    } catch (error) {
      throw new SomaCasePackageDeliveryError(
        'network-error',
        `The case package could not be downloaded: ${error instanceof Error ? error.message : String(error)}`
      )
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => undefined)
      if (response.status === 401 || response.status === 403) {
        throw new SomaCasePackageDeliveryError(
          'authorization-rejected',
          `The case package download was rejected with HTTP ${response.status}.`
        )
      }
      throw new SomaCasePackageDeliveryError(
        'network-error',
        `The case package download failed with HTTP ${response.status}.`
      )
    }
    const declaredLength = Number(response.headers.get('content-length'))
    if (Number.isFinite(declaredLength) && declaredLength > artifact.bytes) {
      await response.body.cancel().catch(() => undefined)
      throw new SomaCasePackageDeliveryError(
        'download-too-large',
        'The case package response exceeds its signed byte length.'
      )
    }

    const reader = response.body.getReader()
    const chunks: Buffer[] = []
    let total = 0
    let lastReportedBytes = 0
    let lastReportedAt = 0
    onProgress?.(0, artifact.bytes)
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        total += value.byteLength
        if (total > artifact.bytes || total > SOMA_CASE_PACKAGE_MAX_BYTES) {
          await reader.cancel().catch(() => undefined)
          throw new SomaCasePackageDeliveryError(
            'download-too-large',
            'The case package exceeds its signed byte length.'
          )
        }
        chunks.push(Buffer.from(value))
        const now = Date.now()
        if (total - lastReportedBytes >= 512 * 1024 || now - lastReportedAt >= 100) {
          lastReportedBytes = total
          lastReportedAt = now
          onProgress?.(total, artifact.bytes)
        }
      }
    } catch (error) {
      if (error instanceof SomaCasePackageDeliveryError) throw error
      throw new SomaCasePackageDeliveryError(
        'network-error',
        `The case package stream failed: ${error instanceof Error ? error.message : String(error)}`
      )
    }
    const bytes = Buffer.concat(chunks, total)
    onProgress?.(total, artifact.bytes)
    if (
      bytes.length !== artifact.bytes ||
      !SHA256_PATTERN.test(artifact.sha256) ||
      sha256(bytes) !== artifact.sha256
    ) {
      throw new SomaCasePackageDeliveryError(
        'integrity-mismatch',
        'The case package bytes do not match the signed hash and length.'
      )
    }
    return bytes
  }

  private async ensureArchive(
    product: SomaCommerceCaseProduct,
    artifact: SomaCasePackageArtifact,
    entitlementAccountId: string,
    onDownloadProgress?: (downloadedBytes: number, totalBytes: number) => void
  ): Promise<string> {
    this.verifyDescriptor(product, artifact)
    await this.sweepLegacySharedCache()
    // A local cache is a delivery optimization, not an authorization. Re-check the current
    // session and entitlement before reading it so a stale or another account's cached ZIP
    // cannot become a paid-case bypass.
    const credentials = await this.resolveDownloadCredentials(product)
    const path = this.cachePath(product, artifact, entitlementAccountId)
    const cached = await this.readCache(path, artifact)
    if (cached) return path
    const downloaded = await this.download(artifact, credentials, onDownloadProgress)
    await this.writeCache(path, downloaded)
    return path
  }

  async installCase(
    product: SomaCommerceCaseProduct,
    request: SomaCaseImportRequest
  ): Promise<SomaCaseCatalogImportValue> {
    const report = (progress: SomaCasePackageProgress): void => {
      try {
        this.dependencies.reportProgress?.(progress)
      } catch {
        // Progress is advisory UI state and must never make a verified install fail.
      }
    }
    const progressBase = { caseId: product.caseId, version: product.version }
    report({ ...progressBase, phase: 'checking', downloadedBytes: 0, totalBytes: 0 })
    const entitlementAccountId = await this.dependencies.getCurrentAccountId()
    if (!entitlementAccountId) {
      throw new SomaCasePackageDeliveryError(
        'authorization-unavailable',
        'A signed-in Soma account is required to bind this paid case Project.'
      )
    }
    const artifact = parseSomaCasePackageArtifact(product.metadata)
    if (!artifact.ok) {
      throw new SomaCasePackageDeliveryError('artifact-invalid', artifact.message)
    }
    const archivePath = await this.ensureArchive(
      product,
      artifact.value,
      entitlementAccountId,
      (downloadedBytes, totalBytes) =>
        report({ ...progressBase, phase: 'downloading', downloadedBytes, totalBytes })
    )
    report({
      ...progressBase,
      phase: 'verifying',
      downloadedBytes: artifact.value.bytes,
      totalBytes: artifact.value.bytes
    })
    const imported = await importSomaCaseArchive(archivePath, {
      stagingRoot: join(resolve(this.dependencies.dataRoot), SOMA_PROJECTS_DIR)
    })
    if (!imported.ok) {
      throw new SomaCasePackageDeliveryError(
        'import-failed',
        imported.issues.map(({ path, message }) => `${path}: ${message}`).join('\n')
      )
    }
    const stage = imported.value
    try {
      if (
        stage.casePackage.id !== product.caseId ||
        stage.casePackage.version !== product.version
      ) {
        throw new SomaCasePackageDeliveryError(
          'identity-mismatch',
          'The downloaded case package identity does not match its store product.'
        )
      }
      const verification = await readSomaCaseVerification(stage.stagingDirectory, stage.casePackage)
      if (!verification || verification.status !== 'passed') {
        throw new SomaCasePackageDeliveryError(
          'verification-missing',
          'The downloaded case package has no valid execution verification evidence.'
        )
      }
      try {
        assertSomaCaseCompatibility(stage.casePackage, {
          somaVersion: this.dependencies.somaVersion,
          platform: this.dependencies.platform
        })
      } catch (error) {
        if (error instanceof SomaCaseCompatibilityError) {
          throw new SomaCasePackageDeliveryError('incompatible', error.message)
        }
        throw error
      }
      report({
        ...progressBase,
        phase: 'importing',
        downloadedBytes: artifact.value.bytes,
        totalBytes: artifact.value.bytes
      })

      const existingProjectId = await this.dependencies.findImportedProject(
        product.caseId,
        product.version,
        entitlementAccountId
      )
      if (existingProjectId) {
        const existingProject = await this.dependencies.projectRepository.get(existingProjectId)
        if (existingProject) {
          return {
            project: existingProject,
            summary: stage.summary,
            output: {
              projectId: existingProject.id,
              caseId: stage.casePackage.id,
              version: stage.casePackage.version,
              title: stage.casePackage.title,
              created: false
            }
          }
        }
      }

      const copy = await createSomaCaseProjectCopy(stage, {
        projectRepository: this.dependencies.projectRepository,
        dataRoot: this.dependencies.dataRoot,
        entitlementAccountId,
        prepareProjectResources: (projectId) =>
          this.dependencies.prepareProjectResources(projectId),
        ...(request.projectName ? { projectName: request.projectName } : {})
      })
      if (!copy.ok) {
        throw new SomaCasePackageDeliveryError(
          'import-failed',
          copy.issues.map(({ path, message }) => `${path}: ${message}`).join('\n')
        )
      }
      const project = await this.dependencies.projectRepository.get(copy.value.projectId)
      if (!project) {
        throw new SomaCasePackageDeliveryError(
          'import-failed',
          'The Project was created but could not be read back.'
        )
      }
      report({
        ...progressBase,
        phase: 'complete',
        downloadedBytes: artifact.value.bytes,
        totalBytes: artifact.value.bytes
      })
      return {
        project,
        summary: copy.value.summary,
        output: {
          projectId: project.id,
          caseId: stage.casePackage.id,
          version: stage.casePackage.version,
          title: stage.casePackage.title,
          created: true
        }
      }
    } finally {
      await stage.discard().catch(() => undefined)
    }
  }
}
