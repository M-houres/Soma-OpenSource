import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { c as createTar, x as extractTar } from 'tar'
import { afterEach, expect, it, vi } from 'vitest'
import type { PackageAttachmentIndex } from '../../shared/package-attachment'
import type { SessionPackageManifest } from '../../shared/session-package'
import { sha256 } from '../artifacts/provenance-canonical'
import { createProvenanceTestFixture } from '../artifacts/provenance-test-fixtures'
import { SessionRepository } from '../session-persistence/repository'
import { initDataRoot } from '../storage-root'
import { fileChecksum } from './archive'
import { importPackageAttachments } from './package-attachments'
import { COLUMNS, type PackageRecords } from './records-contract'
import { SessionPackageService } from './service'

const roots: string[] = []
const fixtures: Awaited<ReturnType<typeof createProvenanceTestFixture>>[] = []
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((fixture) => fixture.dispose()))
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
vi.mock('electron', () => ({
  app: { getPath: () => '/home/user', isPackaged: true },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const emptyRecords = (): PackageRecords => ({
  schemaVersion: 1,
  tables: Object.fromEntries(
    Object.keys(COLUMNS).map((table) => [table, []])
  ) as unknown as PackageRecords['tables']
})

const manifest = (
  requiredFeatures: SessionPackageManifest['requiredFeatures']
): SessionPackageManifest => ({
  format: 'open-science-session',
  ...(requiredFeatures ? { requiredFeatures } : {}),
  schemaVersion: 1,
  createdAt: 1,
  source: {
    projectId: 'project',
    sessionId: 'session',
    projectName: 'Research',
    title: 'Attachment source'
  },
  inventory: [],
  excludedFiles: [],
  omissions: []
})

it('adapts supplemental package attachments into native immutable Upload rows', async () => {
  const source = await mkdtemp(join(tmpdir(), 'soma-package-attachment-source-'))
  const destination = await mkdtemp(join(tmpdir(), 'soma-package-attachment-dest-'))
  roots.push(source, destination)
  const bytes = Buffer.from('name,value\nalpha,1\n')
  const addedAt = '2026-01-01T00:00:00.000Z'
  const index: PackageAttachmentIndex = {
    schemaVersion: 1,
    projectId: 'project',
    sessionId: 'session',
    revision: 1,
    categories: [{ id: 'cat_inputs', name: 'Inputs', createdAt: addedAt }],
    files: [
      {
        id: 'att_data',
        name: 'data.csv',
        originalName: 'Research data.csv',
        categoryId: 'cat_inputs',
        size: bytes.byteLength,
        sha256: sha256(bytes),
        mimeType: 'text/csv',
        addedAt
      }
    ]
  }
  await mkdir(join(source, 'attachment'))
  await writeFile(join(source, 'attachment', 'attachment.json'), JSON.stringify(index))
  await writeFile(join(source, 'attachment', 'data.csv'), bytes)
  const records = emptyRecords()

  const imported = await importPackageAttachments({
    sourceDirectory: source,
    destinationRoot: destination,
    manifest: manifest(['attachment', 'attachment-folders-v1']),
    records,
    projectId: 'local-project',
    sessionId: 'local-session',
    sessionTitle: 'Imported attachments',
    operationId: 'operation-1'
  })

  expect(imported.files).toEqual([
    expect.objectContaining({
      sourcePath: 'attachment/data.csv',
      sizeBytes: bytes.byteLength,
      checksum: sha256(bytes)
    })
  ])
  expect(imported.inventory).toEqual([
    expect.objectContaining({
      kind: 'file',
      sizeBytes: bytes.byteLength,
      checksum: sha256(bytes)
    })
  ])
  expect(records.tables.FileOriginSession).toEqual([
    expect.objectContaining({
      projectId: 'local-project',
      sessionId: 'local-session',
      state: 'active'
    })
  ])
  expect(records.tables.UploadFile).toEqual([
    expect.objectContaining({
      projectId: 'local-project',
      sessionId: 'local-session',
      filename: 'data.csv',
      originalFilename: 'Research data.csv'
    })
  ])
  expect(records.tables.UploadVersion).toEqual([
    expect.objectContaining({
      state: 'ready',
      originKind: 'user_upload',
      contentType: 'text/csv',
      checksum: sha256(bytes),
      sizeBytes: String(bytes.byteLength)
    })
  ])
  expect(await readFile(join(destination, imported.inventory[0]!.path))).toEqual(bytes)
})

it('does nothing without the attachment feature and imports resource files inertly', async () => {
  const source = await mkdtemp(join(tmpdir(), 'soma-package-attachment-source-'))
  const destination = await mkdtemp(join(tmpdir(), 'soma-package-attachment-dest-'))
  roots.push(source, destination)
  const records = emptyRecords()
  await expect(
    importPackageAttachments({
      sourceDirectory: source,
      destinationRoot: destination,
      manifest: manifest(undefined),
      records,
      projectId: 'local-project',
      sessionId: 'local-session',
      sessionTitle: 'No attachments',
      operationId: 'operation-2'
    })
  ).resolves.toEqual({ inventory: [], files: [] })

  const resourceJson = Buffer.from('{"kind":"connector"}')
  const connectorZip = Buffer.from('PK\\u0003\\u0004connector-archive')
  const specialistZip = Buffer.from('PK\\u0003\\u0004specialist-archive')
  const addedAt = '2026-01-01T00:00:00.000Z'
  await mkdir(join(source, 'attachment'))
  await writeFile(
    join(source, 'attachment', 'attachment.json'),
    JSON.stringify({
      schemaVersion: 1,
      projectId: 'project',
      sessionId: 'session',
      revision: 1,
      categories: [],
      resourceReferences: [{ kind: 'skill', id: 'skill-ref', name: 'Skill reference' }],
      files: [
        {
          id: 'att_resource',
          name: 'resource.json',
          originalName: 'resource.json',
          categoryId: null,
          size: resourceJson.byteLength,
          sha256: sha256(resourceJson),
          mimeType: 'application/json',
          resource: { kind: 'connector', id: 'connector-1', name: 'Connector' },
          addedAt
        },
        {
          id: 'att_connectorzip',
          name: 'connector.zip',
          originalName: 'connector.zip',
          categoryId: null,
          size: connectorZip.byteLength,
          sha256: sha256(connectorZip),
          mimeType: 'application/zip',
          resource: { kind: 'connector', id: 'connector-zip', name: 'Connector ZIP' },
          addedAt
        },
        {
          id: 'att_specialist',
          name: 'specialist.zip',
          originalName: 'specialist.zip',
          categoryId: null,
          size: specialistZip.byteLength,
          sha256: sha256(specialistZip),
          mimeType: 'application/zip',
          resource: { kind: 'specialist', id: 'specialist-1', name: 'Specialist' },
          wholeSpecialistPackage: true,
          addedAt
        }
      ]
    })
  )
  await writeFile(join(source, 'attachment', 'resource.json'), resourceJson)
  await writeFile(join(source, 'attachment', 'connector.zip'), connectorZip)
  await writeFile(join(source, 'attachment', 'specialist.zip'), specialistZip)
  const imported = await importPackageAttachments({
    sourceDirectory: source,
    destinationRoot: destination,
    manifest: manifest(['attachment', 'attachment-resources-v1', 'attachment-connector-zip-v1']),
    records,
    projectId: 'local-project',
    sessionId: 'local-session',
    sessionTitle: 'Resource files',
    operationId: 'operation-3'
  })
  expect(imported.files).toHaveLength(3)
  expect(imported.files.map(({ sourcePath }) => sourcePath)).toEqual([
    'attachment/resource.json',
    'attachment/connector.zip',
    'attachment/specialist.zip'
  ])
  expect(records.tables.UploadFile.map(({ filename }) => filename)).toEqual([
    'resource.json',
    'connector.zip',
    'specialist.zip'
  ])
  expect(records.tables.UploadVersion).toHaveLength(3)
  expect(records.tables.UploadVersion.map(({ checksum }) => checksum)).toEqual([
    sha256(resourceJson),
    sha256(connectorZip),
    sha256(specialistZip)
  ])
})

it('imports an upstream attachment package as native Soma uploads and re-exports them', async () => {
  const source = await createProvenanceTestFixture()
  const target = await createProvenanceTestFixture()
  fixtures.push(source, target)
  initDataRoot(source.storageRoot)
  initDataRoot(target.storageRoot)
  await source.client.project.create({ data: { id: 'project-1', name: 'Research' } })
  await new SessionRepository(source.storageRoot).saveSession({
    id: 'session-1',
    projectId: 'project-1',
    title: 'Upstream attachments',
    cwd: '',
    status: 'idle',
    messages: [],
    createdAt: 1,
    updatedAt: 2
  })
  const exporter = new SessionPackageService({
    storageRoot: source.storageRoot,
    getClient: async () => source.client
  })
  const importer = new SessionPackageService({
    storageRoot: target.storageRoot,
    getClient: async () => target.client
  })
  try {
    const archive = join(source.storageRoot, 'upstream.science')
    await exporter.exportTo({ projectId: 'project-1', sessionId: 'session-1' }, archive)
    const expanded = join(source.storageRoot, 'upstream-expanded')
    await mkdir(expanded)
    await extractTar({ file: archive, cwd: expanded })
    const bytes = Buffer.from('name,value\nalpha,1\n')
    const connectorZip = Buffer.from('PK\\u0003\\u0004connector')
    const addedAt = '2026-01-01T00:00:00.000Z'
    await mkdir(join(expanded, 'attachment'))
    await writeFile(join(expanded, 'attachment', 'data.csv'), bytes)
    await writeFile(join(expanded, 'attachment', 'connector.zip'), connectorZip)
    await writeFile(
      join(expanded, 'attachment', 'attachment.json'),
      JSON.stringify({
        schemaVersion: 1,
        projectId: 'project-1',
        sessionId: 'session-1',
        revision: 1,
        categories: [],
        resourceReferences: [{ kind: 'skill', id: 'skill-ref', name: 'Skill reference' }],
        files: [
          {
            id: 'att_data',
            name: 'data.csv',
            originalName: 'Research data.csv',
            categoryId: null,
            size: bytes.byteLength,
            sha256: sha256(bytes),
            mimeType: 'text/csv',
            addedAt
          },
          {
            id: 'att_connector',
            name: 'connector.zip',
            originalName: 'connector.zip',
            categoryId: null,
            size: connectorZip.byteLength,
            sha256: sha256(connectorZip),
            mimeType: 'application/zip',
            resource: { kind: 'connector', id: 'connector-zip', name: 'Connector ZIP' },
            addedAt
          }
        ]
      })
    )
    const manifest = JSON.parse(await readFile(join(expanded, 'manifest.json'), 'utf8')) as {
      requiredFeatures?: string[]
      inventory: { path: string; sizeBytes: number; checksum: string }[]
    }
    manifest.requiredFeatures = [
      ...(manifest.requiredFeatures ?? []),
      'attachment',
      'attachment-resources-v1',
      'attachment-connector-zip-v1'
    ]
    for (const entry of manifest.inventory) {
      entry.sizeBytes = (await readFile(join(expanded, entry.path))).byteLength
      entry.checksum = await fileChecksum(join(expanded, entry.path))
    }
    await writeFile(join(expanded, 'manifest.json'), JSON.stringify(manifest))
    await createTar({ cwd: expanded, file: archive, gzip: true }, [
      'manifest.json',
      ...manifest.inventory.map((entry) => entry.path),
      'attachment'
    ])

    const imported = await importer.importFrom(archive)
    const uploads = await target.client.uploadFile.findMany({
      where: { projectId: imported.projectId, sessionId: imported.sessionId },
      include: { versions: true }
    })
    expect(uploads).toHaveLength(2)
    const dataUpload = uploads.find((upload) => upload.filename === 'data.csv')
    const resourceUpload = uploads.find((upload) => upload.filename === 'connector.zip')
    expect(dataUpload).toMatchObject({
      filename: 'data.csv',
      originalFilename: 'Research data.csv'
    })
    expect(dataUpload?.versions).toHaveLength(1)
    expect(dataUpload?.versions[0]).toMatchObject({
      state: 'ready',
      originKind: 'user_upload',
      contentType: 'text/csv',
      checksum: sha256(bytes)
    })
    expect(resourceUpload).toMatchObject({
      filename: 'connector.zip',
      originalFilename: 'connector.zip'
    })
    expect(resourceUpload?.versions).toHaveLength(1)
    expect(resourceUpload?.versions[0]).toMatchObject({
      state: 'ready',
      contentType: 'application/zip',
      checksum: sha256(connectorZip)
    })
    expect(
      await readFile(join(target.storageRoot, dataUpload!.versions[0]!.contentStorageKey))
    ).toEqual(bytes)
    expect(
      await readFile(join(target.storageRoot, resourceUpload!.versions[0]!.contentStorageKey))
    ).toEqual(connectorZip)

    const roundTrip = join(target.storageRoot, 'roundtrip.science')
    await importer.exportTo(imported, roundTrip)
    const roundTripDirectory = join(target.storageRoot, 'roundtrip-expanded')
    await mkdir(roundTripDirectory)
    await extractTar({ file: roundTrip, cwd: roundTripDirectory })
    const roundTripManifest = JSON.parse(
      await readFile(join(roundTripDirectory, 'manifest.json'), 'utf8')
    ) as {
      requiredFeatures?: string[]
      inventory: { path: string; storageKey?: string }[]
    }
    expect(roundTripManifest.requiredFeatures).toContain('attachment')
    expect(roundTripManifest.requiredFeatures).toContain('attachment-resources-v1')
    expect(roundTripManifest.requiredFeatures).toContain('attachment-connector-zip-v1')
    expect(await readFile(join(roundTripDirectory, 'attachment', 'data.csv'))).toEqual(bytes)
    expect(await readFile(join(roundTripDirectory, 'attachment', 'connector.zip'))).toEqual(
      connectorZip
    )
  } finally {
    await Promise.all([exporter.close(), importer.close()])
  }
}, 60_000)
