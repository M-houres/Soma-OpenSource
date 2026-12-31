import { describe, expect, it } from 'vitest'
import { validateOffsiteEvidence } from './lib/soma-offsite-evidence.mjs'

const now = new Date('2026-10-28T12:00:00.000Z')
const sha = 'a'.repeat(64)
const validEvidence = {
  schema: 'soma-offsite-restore-drill/v1',
  drillId: 'g7-offsite-20261028T090000Z',
  performedAt: '2026-10-28T09:00:00.000Z',
  operator: 'ops-oncall',
  source: {
    backupHost: 'soma-prod-origin',
    archiveFile: '20261028T021500Z.soma-pgbackup',
    archiveBytes: 123456,
    archiveSha256: sha,
    backupCreatedAt: '2026-10-28T02:15:00.000Z'
  },
  readback: {
    downloadedFromOffsite: true,
    sha256: sha,
    bytes: 123456,
    matched: true
  },
  restore: {
    isolatedHost: 'soma-drill-host',
    database: 'soma_ops_restore_verify_20261028',
    restoredAt: '2026-10-28T09:10:00.000Z',
    tables: 48,
    markerVerified: true,
    productionUntouched: true
  },
  result: 'passed'
}

describe('offsite restore evidence', () => {
  it('accepts a complete offsite read-back and isolated restore', () => {
    const result = validateOffsiteEvidence(validEvidence, now)
    expect(result).toMatchObject({ ok: true, errors: [] })
    expect(result.summary).toMatchObject({ database: 'soma_ops_restore_verify_20261028' })
  })

  it('rejects an rsync-push-only claim without an offsite read-back', () => {
    const evidence = structuredClone(validEvidence)
    evidence.readback.downloadedFromOffsite = false
    expect(validateOffsiteEvidence(evidence, now).errors.join(' ')).toMatch(/downloadedFromOffsite/)
  })

  it('rejects a read-back whose digest or size differs', () => {
    const evidence = structuredClone(validEvidence)
    evidence.readback.sha256 = 'b'.repeat(64)
    evidence.readback.bytes = 1
    const errors = validateOffsiteEvidence(evidence, now).errors.join(' ')
    expect(errors).toMatch(/sha256 must equal/)
    expect(errors).toMatch(/bytes must equal/)
  })

  it('rejects a production database or a same-host drill', () => {
    const evidence = structuredClone(validEvidence)
    evidence.restore.database = 'soma_ops'
    evidence.restore.isolatedHost = evidence.source.backupHost
    const errors = validateOffsiteEvidence(evidence, now).errors.join(' ')
    expect(errors).toMatch(/must not be a production database/)
    expect(errors).toMatch(/must differ from source.backupHost/)
  })

  it('rejects a backup older than 36 hours', () => {
    const evidence = structuredClone(validEvidence)
    evidence.source.backupCreatedAt = '2026-10-26T00:00:00.000Z'
    expect(validateOffsiteEvidence(evidence, now).errors.join(' ')).toMatch(/36 hours/)
  })

  it('rejects evidence that leaks secret-like fields', () => {
    const evidence = structuredClone(validEvidence) as Record<string, unknown>
    evidence.backupPassphrase = 'should-never-be-recorded'
    expect(validateOffsiteEvidence(evidence, now).errors.join(' ')).toMatch(/secret-like fields/)
  })

  it('requires a passed result', () => {
    const evidence = structuredClone(validEvidence)
    ;(evidence as { result: string }).result = 'failed'
    expect(validateOffsiteEvidence(evidence, now).errors.join(' ')).toMatch(/result must be/)
  })
})
