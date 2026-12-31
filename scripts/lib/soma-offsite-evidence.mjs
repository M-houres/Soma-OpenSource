/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Validate the evidence bundle produced by an off-host backup read-back and isolated restore drill.
//
// This does not perform the drill. It prevents an operator from closing the GA gate with an
// incomplete claim such as "rsync exited 0" or a same-host restore that never read the offsite copy.

const SHA256_PATTERN = /^[a-f0-9]{64}$/i
const MAX_BACKUP_AGE_MS = 36 * 60 * 60 * 1000
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000

const isTimestamp = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return false
  const parsed = Date.parse(value)
  return Number.isFinite(parsed)
}

const findSecretLikeKeys = (value, path = '') => {
  const hits = []
  if (Array.isArray(value)) {
    value.forEach((item, index) => hits.push(...findSecretLikeKeys(item, path + '[' + index + ']')))
    return hits
  }
  if (!value || typeof value !== 'object') return hits
  for (const [key, child] of Object.entries(value)) {
    const current = path ? path + '.' + key : key
    if (/passphrase|secret|password|token|access[_-]?key|private[_-]?key/i.test(key))
      hits.push(current)
    hits.push(...findSecretLikeKeys(child, current))
  }
  return hits
}

export const validateOffsiteEvidence = (evidence, now = new Date()) => {
  const errors = []
  const requireString = (value, field) => {
    if (typeof value !== 'string' || value.trim() === '') errors.push(field + ' is required.')
  }
  const requireTrue = (value, field) => {
    if (value !== true) errors.push(field + ' must be true.')
  }

  if (evidence?.schema !== 'soma-offsite-restore-drill/v1')
    errors.push('schema must be soma-offsite-restore-drill/v1.')
  requireString(evidence?.drillId, 'drillId')
  requireString(evidence?.operator, 'operator')
  if (!isTimestamp(evidence?.performedAt)) errors.push('performedAt must be an ISO timestamp.')

  const source = evidence?.source ?? {}
  requireString(source.backupHost, 'source.backupHost')
  requireString(source.archiveFile, 'source.archiveFile')
  if (!isTimestamp(source.backupCreatedAt))
    errors.push('source.backupCreatedAt must be an ISO timestamp.')
  if (!Number.isFinite(source.archiveBytes) || source.archiveBytes <= 0)
    errors.push('source.archiveBytes must be a positive number.')
  if (!SHA256_PATTERN.test(String(source.archiveSha256 ?? '')))
    errors.push('source.archiveSha256 must be a SHA-256 hex digest.')

  const readback = evidence?.readback ?? {}
  requireTrue(readback.downloadedFromOffsite, 'readback.downloadedFromOffsite')
  requireTrue(readback.matched, 'readback.matched')
  if (!SHA256_PATTERN.test(String(readback.sha256 ?? '')))
    errors.push('readback.sha256 must be a SHA-256 hex digest.')
  if (readback.sha256 !== source.archiveSha256)
    errors.push('readback.sha256 must equal source.archiveSha256.')
  if (readback.bytes !== source.archiveBytes)
    errors.push('readback.bytes must equal source.archiveBytes.')

  const restore = evidence?.restore ?? {}
  requireString(restore.isolatedHost, 'restore.isolatedHost')
  requireString(restore.database, 'restore.database')
  if (restore.database === 'soma_ops' || restore.database === 'postgres')
    errors.push('restore.database must not be a production database.')
  requireTrue(restore.markerVerified, 'restore.markerVerified')
  requireTrue(restore.productionUntouched, 'restore.productionUntouched')
  if (
    typeof restore.isolatedHost === 'string' &&
    restore.isolatedHost.trim() !== '' &&
    restore.isolatedHost === source.backupHost
  )
    errors.push('restore.isolatedHost must differ from source.backupHost.')
  if (!Number.isFinite(restore.tables) || restore.tables <= 0)
    errors.push('restore.tables must be a positive number.')
  if (!isTimestamp(restore.restoredAt)) errors.push('restore.restoredAt must be an ISO timestamp.')

  if (evidence?.result !== 'passed') errors.push('result must be "passed".')
  if (findSecretLikeKeys(evidence).length > 0)
    errors.push(
      'evidence must not contain secret-like fields: ' + findSecretLikeKeys(evidence).join(', ')
    )

  if (isTimestamp(source.backupCreatedAt) && isTimestamp(evidence?.performedAt)) {
    const age = Date.parse(evidence.performedAt) - Date.parse(source.backupCreatedAt)
    if (age < 0) errors.push('source.backupCreatedAt must be before performedAt.')
    if (age > MAX_BACKUP_AGE_MS)
      errors.push('source.backupCreatedAt must be no more than 36 hours before the drill.')
  }
  if (isTimestamp(evidence?.performedAt)) {
    if (Date.parse(evidence.performedAt) > now.getTime() + MAX_CLOCK_SKEW_MS)
      errors.push('performedAt must not be in the future.')
  }
  if (isTimestamp(source.backupCreatedAt) && isTimestamp(restore.restoredAt)) {
    if (Date.parse(restore.restoredAt) < Date.parse(source.backupCreatedAt))
      errors.push('restore.restoredAt must not precede source.backupCreatedAt.')
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      drillId: evidence?.drillId,
      performedAt: evidence?.performedAt,
      archiveSha256: source.archiveSha256,
      archiveBytes: source.archiveBytes,
      database: restore.database,
      tables: restore.tables
    }
  }
}
