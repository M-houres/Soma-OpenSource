import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  filterInactivePackageIntroduction,
  safePackageAttachmentName
} from '../../shared/package-attachment'
import type { PackageProgress, SessionPackageManifest } from '../../shared/session-package'
import { copyFileWithinBudget } from '../bounded-file-io'
import { resolveStorageKey } from '../artifacts/provenance-storage'
import { readPackageAttachmentIndex } from './archive'
import type { PackageRecords } from './records-contract'

type ImportedPackageAttachment = Readonly<{
  sourcePath: string
  localStorageKey: string
  sizeBytes: number
  checksum: string
}>

export type ImportedPackageAttachments = Readonly<{
  inventory: SessionPackageManifest['inventory']
  files: ImportedPackageAttachment[]
}>

// Upstream supplemental package attachments are adapted into Soma's native immutable Upload
// authority. They then appear in Project files and can be re-exported through ordinary Soma
// package inventory without retaining a second attachment store. Resource-bearing files are
// imported as inert files for manual review; this path never installs or executes a Connector,
// Skill, or Expert package.
export const importPackageAttachments = async (options: {
  sourceDirectory: string
  destinationRoot: string
  manifest: SessionPackageManifest
  records: PackageRecords
  projectId: string
  sessionId: string
  sessionTitle: string
  operationId: string
  signal?: AbortSignal
  onProgress?: (progress: PackageProgress) => void
}): Promise<ImportedPackageAttachments> => {
  const {
    sourceDirectory,
    destinationRoot,
    manifest,
    records,
    projectId,
    sessionId,
    sessionTitle,
    operationId,
    signal,
    onProgress
  } = options
  if (!manifest.requiredFeatures?.includes('attachment')) {
    return { inventory: [], files: [] }
  }
  const index = await readPackageAttachmentIndex(sourceDirectory, signal, manifest.source)
  if (filterInactivePackageIntroduction(index) !== index)
    throw new Error('Session package contains an unselected introduction file.')

  const timestamp = new Date().toISOString()
  if (
    !records.tables.FileOriginSession.some(
      (row) => row.projectId === projectId && row.sessionId === sessionId
    )
  ) {
    records.tables.FileOriginSession.push({
      projectId,
      sessionId,
      titleSnapshot: sessionTitle,
      state: 'active',
      deletedAt: null,
      deletionOperationId: null,
      retainedReviewIdsJson: null,
      createdAt: timestamp,
      updatedAt: timestamp
    })
  }

  const inventory: SessionPackageManifest['inventory'] = []
  const files: ImportedPackageAttachment[] = []
  for (const file of index.files) {
    signal?.throwIfAborted()
    const uploadFileId = randomUUID()
    const versionId = randomUUID()
    const canonicalName = safePackageAttachmentName(file.name)
    const localStorageKey = [
      'uploads',
      projectId,
      sessionId,
      uploadFileId,
      'v1',
      canonicalName
    ].join('/')
    const target = resolveStorageKey(destinationRoot, localStorageKey)
    await mkdir(dirname(target), { recursive: true, mode: 0o700 })
    const copied = await copyFileWithinBudget(
      join(sourceDirectory, 'attachment', file.name),
      target,
      file.size,
      signal
    )
    if (copied.sizeBytes !== file.size || copied.checksum !== file.sha256)
      throw new Error('Session package attachment changed during import.')

    const updatedAt = file.updatedAt ?? file.addedAt
    records.tables.UploadFile.push({
      id: uploadFileId,
      projectId,
      sessionId,
      filename: canonicalName,
      originalFilename: file.originalName,
      currentVersionId: versionId,
      createdAt: file.addedAt,
      updatedAt
    })
    records.tables.UploadVersion.push({
      id: versionId,
      uploadFileId,
      versionNumber: 1,
      state: 'ready',
      originKind: 'user_upload',
      basedOnVersionId: null,
      storageTag: null,
      storedFilename: null,
      writeOperationId: `package-attachment:${operationId}:${file.id}`,
      contentStorageKey: localStorageKey,
      filename: canonicalName,
      originalFilename: file.originalName,
      contentType: file.mimeType,
      sizeBytes: String(file.size),
      checksum: file.sha256,
      createdAt: file.addedAt,
      registeredAt: file.addedAt,
      updatedAt
    })
    inventory.push({
      path: localStorageKey,
      kind: 'file',
      sizeBytes: file.size,
      checksum: file.sha256,
      storageKey: localStorageKey
    })
    files.push({
      sourcePath: `attachment/${file.name}`,
      localStorageKey,
      sizeBytes: file.size,
      checksum: file.sha256
    })
    onProgress?.({
      phase: 'importing',
      completedFiles: files.length,
      totalFiles: index.files.length,
      currentFile: file.originalName
    })
  }
  return { inventory, files }
}
