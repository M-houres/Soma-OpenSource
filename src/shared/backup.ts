// Local, user-owned backup contracts. Soma never uploads these archives or stores them in a cloud
// service; the renderer only sees summaries and opaque archive identifiers.

export const BACKUP_FORMAT_VERSION = 1 as const
export const BACKUP_RESTORE_CONFIRMATION = 'RESTORE_MY_SOMA_DATA' as const

export type BackupKind = 'automatic' | 'manual' | 'pre-restore'

export type BackupArchiveSummary = {
  id: string
  kind: BackupKind
  createdAt: string
  completedAt: string
  appVersion: string
  sizeBytes: number
  fileCount: number
}

export type BackupWarning = 'failed' | 'overdue' | 'directory-unavailable'

export type BackupStatus = {
  enabled: boolean
  directory: string
  defaultDirectory: string
  lastAttemptAt?: string
  lastSuccessAt?: string
  lastError?: string
  nextBackupAt?: string
  warning?: BackupWarning
  pendingRestore: boolean
  archives: BackupArchiveSummary[]
  excludedDirectories: string[]
}

export type SetBackupEnabledRequest = {
  enabled: boolean
}

export type SetBackupDirectoryRequest = {
  directory: string
}

export type BackupOperationResult =
  { ok: true; status: BackupStatus } | { ok: false; error: string; status: BackupStatus }

export type BackupRestoreRequest = {
  id: string
  confirmation: typeof BACKUP_RESTORE_CONFIRMATION
}

export type BackupRestoreResult = { ok: true; relaunching: true } | { ok: false; error: string }

export type RevealBackupDirectoryResult = {
  revealed: boolean
  error?: string
}
