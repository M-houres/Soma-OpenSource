import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign
} from 'node:crypto'
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { packSomaCaseDirectory } from '../../../scripts/lib/soma-case-package-pack.mjs'
import { signCasePackageArtifact } from '../../../scripts/lib/soma-case-package-signing.mjs'

import {
  SOMA_CASE_PACKAGE_ARTIFACT_METADATA_KEY,
  somaCasePackageSignaturePayload,
  type SomaCasePackageArtifact
} from '../../shared/soma-case-delivery'
import type { SomaCommerceCaseProduct } from '../../shared/soma-commerce'

import {
  createSomaCasePackageTrustResolver,
  SomaCasePackageDelivery,
  type SomaCasePackageTrust
} from './case-package-delivery'

const sourceCaseDirectory = join(
  process.cwd(),
  'test',
  'fixtures',
  'cases',
  'egfr-protein-evidence-001',
  '1.0.0'
)
const caseId = 'egfr-protein-evidence-001'
const version = '1.0.0'
const stagingPrivateKeyPath = process.env.SOMA_CASE_PACKAGE_STAGING_PRIVATE_KEY?.trim()
const stagingKeyId = 'soma-cases-staging-2026-10'
const downloadCapability = {
  token: 'download-capability-token-1234567890abcdef',
  headerName: 'x-soma-case-download-capability' as const,
  expiresAt: '2026-10-22T00:02:00.000Z'
}

const temporaryRoots: string[] = []

const makeRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-delivery-'))
  temporaryRoots.push(root)
  return root
}

const createZip = async (): Promise<Buffer> =>
  (await packSomaCaseDirectory({ caseRoot: sourceCaseDirectory })).zipBytes

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const createSignedFixture = async (overrides: Partial<SomaCasePackageArtifact> = {}) => {
  const archive = await createZip()
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const trust: SomaCasePackageTrust = {
    keyId: 'soma-cases-test-1',
    publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
  }
  const unsigned: SomaCasePackageArtifact = {
    url: 'https://soma.restin.top/downloads/cases/egfr-protein-evidence-001-1.0.0.zip',
    sha256: sha256(archive),
    bytes: archive.length,
    signatureBase64: 'AA==',
    signingKeyId: trust.keyId,
    ...overrides
  }
  const artifact: SomaCasePackageArtifact = {
    ...unsigned,
    signatureBase64: sign(
      null,
      somaCasePackageSignaturePayload({ caseId, version }, unsigned),
      privateKey
    ).toString('base64')
  }
  const product = {
    id: '22222222-2222-4222-8222-222222222222',
    sku: 'EGFR-CASE-001',
    caseId,
    slug: caseId,
    title: 'EGFR 多域结构证据地图',
    summary: 'EGFR evidence map',
    description: 'EGFR evidence map',
    accessType: 'paid',
    priceCents: 9900,
    currency: 'CNY',
    version,
    isActive: true,
    listingStatus: 'published',
    sortOrder: 1,
    metadata: { [SOMA_CASE_PACKAGE_ARTIFACT_METADATA_KEY]: artifact }
  } satisfies SomaCommerceCaseProduct
  return { archive, artifact, product, trust }
}

const createProjectRepository = () => {
  let sequence = 0
  const projects = new Map<string, { id: string; name: string }>()
  const create = vi.fn(async (input: { name: string }) => {
    sequence += 1
    const project = { id: `project-${sequence}`, name: input.name }
    projects.set(project.id, project)
    return project as never
  })
  const remove = vi.fn(async (projectId: string) => {
    projects.delete(projectId)
  })
  const get = vi.fn(async (projectId: string) => (projects.get(projectId) ?? null) as never)
  return { create, delete: remove, get, projects }
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})
describe('Soma remote case package delivery', () => {
  it.skipIf(!stagingPrivateKeyPath)(
    'imports the real EGFR package signed by an explicitly configured staging key',
    async () => {
      const root = await makeRoot()
      const dataRoot = join(root, 'data')
      await mkdir(dataRoot)
      const packed = await packSomaCaseDirectory({ caseRoot: sourceCaseDirectory })
      const signed = signCasePackageArtifact({
        caseId: packed.caseId,
        version: packed.version,
        zipBytes: packed.zipBytes,
        publicBaseUrl: 'https://soma.restin.top/v1/case-packages/',
        signingKeyId: stagingKeyId,
        privateKeyPem: await readFile(String(stagingPrivateKeyPath), 'utf8')
      })
      const repository = createProjectRepository()
      const fetchImpl = vi.fn(
        async () =>
          new Response(packed.zipBytes as unknown as BodyInit, {
            status: 200,
            headers: { 'content-length': String(packed.bytes) }
          })
      )
      const privateKeyPem = await readFile(String(stagingPrivateKeyPath), 'utf8')
      const anchors = [
        {
          keyId: stagingKeyId,
          publicKey: createPublicKey(createPrivateKey(privateKeyPem))
            .export({ format: 'der', type: 'spki' })
            .toString('base64')
        }
      ]
      const delivery = new SomaCasePackageDelivery({
        cacheRoot: join(root, 'cache'),
        dataRoot,
        somaVersion: '1.0.0',
        platform: 'win32',
        projectRepository: repository as never,
        prepareProjectResources: async () => undefined,
        findImportedProject: async () => undefined,
        getCurrentAccountId: async () => '11111111-1111-4111-8111-111111111111',
        resolveTrust: createSomaCasePackageTrustResolver(anchors),
        getDownloadAuthorization: async () => 'Bearer test-session-token',
        getDownloadCapability: async () => downloadCapability,
        fetchImpl: fetchImpl as unknown as typeof fetch
      })

      const product = {
        id: '22222222-2222-4222-8222-222222222222',
        sku: 'EGFR-CASE-001',
        caseId: packed.caseId,
        slug: packed.caseId,
        title: 'EGFR 多域结构证据地图',
        summary: 'EGFR evidence map',
        description: 'EGFR evidence map',
        accessType: 'paid',
        priceCents: 9900,
        currency: 'CNY',
        version: packed.version,
        isActive: true,
        listingStatus: 'published',
        sortOrder: 1,
        metadata: signed.metadata
      } satisfies SomaCommerceCaseProduct

      const installed = await delivery.installCase(product, {
        caseId: packed.caseId,
        version: packed.version
      })
      expect(installed.output).toMatchObject({
        caseId: packed.caseId,
        version: packed.version,
        created: true
      })
      expect(repository.create).toHaveBeenCalledTimes(1)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
  )

  it('verifies, caches, imports and reuses one project from a signed package', async () => {
    const root = await makeRoot()
    const dataRoot = join(root, 'data')
    await mkdir(dataRoot)
    const fixture = await createSignedFixture()
    const repository = createProjectRepository()
    const importedProject = { id: undefined as string | undefined }
    const fetchImpl = vi.fn(
      async () =>
        new Response(fixture.archive as unknown as BodyInit, {
          status: 200,
          headers: { 'content-length': String(fixture.archive.length) }
        })
    )
    const delivery = new SomaCasePackageDelivery({
      cacheRoot: join(root, 'cache'),
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: repository as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => importedProject.id,
      getCurrentAccountId: async () => '11111111-1111-4111-8111-111111111111',
      resolveTrust: (keyId) => (keyId === fixture.trust.keyId ? fixture.trust : undefined),
      getDownloadAuthorization: async () => 'Bearer test-session-token',
      getDownloadCapability: async () => downloadCapability,
      fetchImpl: fetchImpl as unknown as typeof fetch
    })

    const first = await delivery.installCase(fixture.product, { caseId, version })
    importedProject.id = first.project.id
    expect(first.output).toMatchObject({ caseId, version, created: true })
    expect(repository.create).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledWith(
      fixture.artifact.url,
      expect.objectContaining({
        redirect: 'error',
        credentials: 'omit',
        headers: {
          accept: 'application/zip',
          authorization: 'Bearer test-session-token',
          [downloadCapability.headerName]: downloadCapability.token
        }
      })
    )

    const second = await delivery.installCase(fixture.product, { caseId, version })
    expect(second.output).toMatchObject({ projectId: first.project.id, created: false })
    expect(repository.create).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('does not reuse another account cache to bypass a missing paid entitlement', async () => {
    const root = await makeRoot()
    const dataRoot = join(root, 'data')
    await mkdir(dataRoot)
    const fixture = await createSignedFixture()
    const repository = createProjectRepository()
    let accountId = '11111111-1111-4111-8111-111111111111'
    let capabilityError: Error | undefined
    const fetchImpl = vi.fn(
      async () =>
        new Response(fixture.archive as unknown as BodyInit, {
          status: 200,
          headers: { 'content-length': String(fixture.archive.length) }
        })
    )
    const delivery = new SomaCasePackageDelivery({
      cacheRoot: join(root, 'cache'),
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: repository as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => undefined,
      getCurrentAccountId: async () => accountId,
      resolveTrust: (keyId) => (keyId === fixture.trust.keyId ? fixture.trust : undefined),
      getDownloadAuthorization: async () => 'Bearer test-session-token',
      getDownloadCapability: async () => {
        if (capabilityError) throw capabilityError
        return downloadCapability
      },
      fetchImpl: fetchImpl as unknown as typeof fetch
    })

    await delivery.installCase(fixture.product, { caseId, version })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(repository.create).toHaveBeenCalledTimes(1)
    const firstAccountDirectories = await readdir(join(root, 'cache'))
    expect(firstAccountDirectories).toHaveLength(1)
    expect(firstAccountDirectories[0]).toMatch(/^account-[a-f0-9]{64}$/u)

    accountId = '22222222-2222-4222-8222-222222222222'
    capabilityError = new Error('Account B has no paid-case entitlement.')

    await expect(delivery.installCase(fixture.product, { caseId, version })).rejects.toMatchObject({
      code: 'authorization-unavailable'
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(repository.create).toHaveBeenCalledTimes(1)
    expect(await readdir(join(root, 'cache'))).toHaveLength(1)

    capabilityError = undefined
    await delivery.installCase(fixture.product, { caseId, version })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(repository.create).toHaveBeenCalledTimes(2)
    const bothAccountDirectories = await readdir(join(root, 'cache'))
    expect(bothAccountDirectories).toHaveLength(2)

    capabilityError = new Error('Account B lost its paid-case entitlement.')
    await expect(delivery.installCase(fixture.product, { caseId, version })).rejects.toMatchObject({
      code: 'authorization-unavailable'
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(repository.create).toHaveBeenCalledTimes(2)
  })

  it('removes legacy unpartitioned case caches while preserving account partitions', async () => {
    const root = await makeRoot()
    const dataRoot = join(root, 'data')
    await mkdir(dataRoot)
    const fixture = await createSignedFixture()
    const repository = createProjectRepository()
    const cacheRoot = join(root, 'cache')
    const legacy = join(cacheRoot, caseId, version, `${fixture.artifact.sha256}.zip`)
    await mkdir(dirname(legacy), { recursive: true })
    await writeFile(legacy, fixture.archive)
    const preserved = join(cacheRoot, `account-${'a'.repeat(64)}`, 'keep.txt')
    await mkdir(dirname(preserved), { recursive: true })
    await writeFile(preserved, 'preserve\n')
    const delivery = new SomaCasePackageDelivery({
      cacheRoot,
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: repository as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => undefined,
      getCurrentAccountId: async () => '11111111-1111-4111-8111-111111111111',
      resolveTrust: (keyId) => (keyId === fixture.trust.keyId ? fixture.trust : undefined),
      getDownloadAuthorization: async () => 'Bearer test-session-token',
      getDownloadCapability: async () => downloadCapability,
      fetchImpl: vi.fn(
        async () =>
          new Response(fixture.archive as unknown as BodyInit, {
            status: 200,
            headers: { 'content-length': String(fixture.archive.length) }
          })
      ) as unknown as typeof fetch
    })

    await delivery.installCase(fixture.product, { caseId, version })

    const entries = await readdir(cacheRoot)
    expect(entries).toContain(`account-${'a'.repeat(64)}`)
    expect(entries).not.toContain(caseId)
    await expect(access(legacy)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(preserved, 'utf8')).resolves.toBe('preserve\n')
  })

  it('sweeps legacy shared cache without network or entitlement', async () => {
    const root = await makeRoot()
    const cacheRoot = join(root, 'cache')
    await mkdir(join(cacheRoot, 'legacy-case', '1.0.0'), { recursive: true })
    await writeFile(join(cacheRoot, 'legacy-case', '1.0.0', 'old.zip'), 'old')
    const delivery = new SomaCasePackageDelivery({
      cacheRoot,
      dataRoot: join(root, 'data'),
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: createProjectRepository() as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => undefined,
      getCurrentAccountId: async () => undefined,
      resolveTrust: () => undefined,
      getDownloadAuthorization: async () => 'Bearer test-session-token',
      getDownloadCapability: async () => downloadCapability
    })

    await delivery.sweepLegacySharedCache()

    await expect(readdir(cacheRoot)).resolves.toEqual([])
  })

  it('rejects tampered package bytes before creating a project', async () => {
    const root = await makeRoot()
    const dataRoot = join(root, 'data')
    await mkdir(dataRoot)
    const fixture = await createSignedFixture()
    const repository = createProjectRepository()
    const tampered = Buffer.from(fixture.archive)
    tampered[0] = tampered[0]! ^ 0xff
    const delivery = new SomaCasePackageDelivery({
      cacheRoot: join(root, 'cache'),
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: repository as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => undefined,
      getCurrentAccountId: async () => '11111111-1111-4111-8111-111111111111',
      resolveTrust: (keyId) => (keyId === fixture.trust.keyId ? fixture.trust : undefined),
      getDownloadAuthorization: async () => 'Bearer test-session-token',
      getDownloadCapability: async () => downloadCapability,
      fetchImpl: vi.fn(
        async () => new Response(tampered as unknown as BodyInit)
      ) as unknown as typeof fetch
    })

    await expect(delivery.installCase(fixture.product, { caseId, version })).rejects.toMatchObject({
      code: 'integrity-mismatch'
    })
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('rejects a package download when the operations session is not entitled', async () => {
    const root = await makeRoot()
    const dataRoot = join(root, 'data')
    await mkdir(dataRoot)
    const fixture = await createSignedFixture()
    const repository = createProjectRepository()
    const delivery = new SomaCasePackageDelivery({
      cacheRoot: join(root, 'cache'),
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: repository as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => undefined,
      getCurrentAccountId: async () => '11111111-1111-4111-8111-111111111111',
      resolveTrust: (keyId) => (keyId === fixture.trust.keyId ? fixture.trust : undefined),
      getDownloadAuthorization: async () => 'Bearer expired-session-token',
      getDownloadCapability: async () => downloadCapability,
      fetchImpl: vi.fn(async () => new Response(null, { status: 401 })) as unknown as typeof fetch
    })

    await expect(delivery.installCase(fixture.product, { caseId, version })).rejects.toMatchObject({
      code: 'authorization-rejected'
    })
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('rejects a signed package from an origin outside the Soma allowlist', async () => {
    const root = await makeRoot()
    const dataRoot = join(root, 'data')
    await mkdir(dataRoot)
    const fixture = await createSignedFixture({
      url: 'https://untrusted.example/cases/egfr-1.0.0.zip'
    })
    const repository = createProjectRepository()
    const fetchImpl = vi.fn()
    const delivery = new SomaCasePackageDelivery({
      cacheRoot: join(root, 'cache'),
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: repository as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => undefined,
      getCurrentAccountId: async () => '11111111-1111-4111-8111-111111111111',
      resolveTrust: (keyId) => (keyId === fixture.trust.keyId ? fixture.trust : undefined),
      getDownloadAuthorization: async () => 'Bearer test-session-token',
      getDownloadCapability: async () => downloadCapability,
      fetchImpl: fetchImpl as unknown as typeof fetch
    })

    await expect(delivery.installCase(fixture.product, { caseId, version })).rejects.toMatchObject({
      code: 'origin-rejected'
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('fails closed when the desktop build has no case package trust anchor', async () => {
    const root = await makeRoot()
    const dataRoot = join(root, 'data')
    await mkdir(dataRoot)
    const fixture = await createSignedFixture()
    const delivery = new SomaCasePackageDelivery({
      cacheRoot: join(root, 'cache'),
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'win32',
      projectRepository: createProjectRepository() as never,
      prepareProjectResources: async () => undefined,
      findImportedProject: async () => undefined,
      getCurrentAccountId: async () => '11111111-1111-4111-8111-111111111111',
      resolveTrust: () => undefined,
      getDownloadAuthorization: async () => 'Bearer test-session-token',
      getDownloadCapability: async () => downloadCapability
    })

    await expect(delivery.installCase(fixture.product, { caseId, version })).rejects.toMatchObject({
      code: 'trust-unavailable'
    })
  })
})
