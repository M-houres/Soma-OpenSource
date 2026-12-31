type SaveBlobFileRequest = {
  suggestedName: string
  mimeType: string
  /** Raw file bytes from the renderer process. */
  data: ArrayBuffer
}

const WEB_MANAGED_FILE_SIZE_LIMIT_ERROR_NAME = 'WebManagedFileSizeLimitError'

type SaveBlobFileResult = {
  saved: boolean
  filePath?: string
}

type SaveManagedVersionFileRequest = {
  source: 'artifact' | 'upload'
  projectId: string
  fileId: string
  versionId?: string
  suggestedName: string
  acknowledgeLiteratureIntegrity?: string
}

type SavePathFileRequest = {
  source: 'notebook-input' | 'literature' | 'local'
  path: string
  suggestedName: string
}

type SaveManagedFileRequest = SaveManagedVersionFileRequest | SavePathFileRequest

type SaveArtifactLiteratureIntegrityNotice = {
  type: string
  date?: string
  source: 'publisher' | 'retraction-watch' | 'crossref'
}

type SaveArtifactLiteratureIntegrityReference = {
  fileId: string
  versionId: string
  suggestedName: string
  itemId: string
  title: string
  doi?: string
  checkedAt?: number
  notices: SaveArtifactLiteratureIntegrityNotice[]
}

type SaveArtifactLiteratureIntegrityBlock = {
  key: string
  references: SaveArtifactLiteratureIntegrityReference[]
}

type SaveManagedFileResult = SaveBlobFileResult & {
  literatureIntegrity?: SaveArtifactLiteratureIntegrityBlock
  literatureIntegrityOverride?: string
}

type SaveSessionArtifactFile = {
  fileId: string
  versionId: string
  suggestedName: string
}

type SaveSessionArtifactsRequest = {
  projectId: string
  sessionId: string
  files: SaveSessionArtifactFile[]
  acknowledgeLiteratureIntegrity?: string
}

type SaveSessionArtifactFailure = SaveSessionArtifactFile & {
  message: string
}

type SaveSessionArtifactsResult =
  | { saved: false; literatureIntegrity?: SaveArtifactLiteratureIntegrityBlock }
  | {
      saved: true
      filePaths: string[]
      failures?: SaveSessionArtifactFailure[]
      literatureIntegrityOverride?: string
    }

type SaveProjectArtifactFile = {
  source: 'artifact' | 'upload'
  sessionId: string
  fileId: string
  versionId: string
  suggestedName: string
}

type SaveProjectArtifactsRequest = {
  projectId: string
  // Presentation-only filename seed prepared by the renderer. Project identity stays with projectId.
  suggestedArchiveName: string
  files: SaveProjectArtifactFile[]
  acknowledgeLiteratureIntegrity?: string
}

type SaveProjectArtifactFailure = SaveProjectArtifactFile & {
  message: string
}

// filePath is absent when every file fails after Save As confirmation: no archive is written.
type SaveProjectArtifactsResult =
  | { saved: false; literatureIntegrity?: SaveArtifactLiteratureIntegrityBlock }
  | {
      saved: true
      filePath?: string
      failures?: SaveProjectArtifactFailure[]
      literatureIntegrityOverride?: string
    }

export { WEB_MANAGED_FILE_SIZE_LIMIT_ERROR_NAME }
export type {
  SaveBlobFileRequest,
  SaveBlobFileResult,
  SaveArtifactLiteratureIntegrityBlock,
  SaveArtifactLiteratureIntegrityNotice,
  SaveArtifactLiteratureIntegrityReference,
  SaveManagedFileRequest,
  SaveManagedFileResult,
  SaveProjectArtifactFailure,
  SaveProjectArtifactFile,
  SaveProjectArtifactsRequest,
  SaveProjectArtifactsResult,
  SaveSessionArtifactFailure,
  SaveSessionArtifactFile,
  SaveSessionArtifactsRequest,
  SaveSessionArtifactsResult
}
