import { createHash } from 'node:crypto'
import { link, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { inspectEvidenceIntegrity, repairEvidenceIntegrity } from './evidence-integrity'

const content = Buffer.from('execution-evidence-bytes')
const checksum = createHash('sha256').update(content).digest('hex')
const blobName = `sha256-${checksum}`

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'soma-evidence-integrity-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const writeFileAt = async (path: string, bytes: Buffer): Promise<void> => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, bytes)
}

const poolPath = (projectId = 'project-1'): string =>
  join(root, 'execution-file-evidence', projectId, 'blobs', blobName)

const activityPath = (activity = 'activity-1'): string =>
  join(root, 'execution-file-evidence', 'project-1', 'session-1', activity, 'blobs', blobName)

describe('inspectEvidenceIntegrity', () => {
  it('accepts a hard-linked activity entry as healthy', async () => {
    await writeFileAt(poolPath(), content)
    await mkdir(dirname(activityPath()), { recursive: true })
    await link(poolPath(), activityPath())

    const report = await inspectEvidenceIntegrity(root, { now: Date.now() })

    expect(report.canonicalBlobs).toBe(1)
    expect(report.activityEntries).toBe(1)
    expect(report.healthyLinks).toBe(1)
    expect(report.issues).toEqual([])
    expect(report.repairableEntries).toBe(0)
  })

  it('reports a copied entry as repairable without touching it', async () => {
    await writeFileAt(poolPath(), content)
    await writeFileAt(activityPath(), content)

    const report = await inspectEvidenceIntegrity(root, { now: Date.now() })

    expect(report.issues).toEqual([
      expect.objectContaining({ kind: 'flattened-copy', projectId: 'project-1' })
    ])
    expect(report.repairableEntries).toBe(1)
    expect(report.reclaimableBytes).toBe(content.byteLength)
    expect((await stat(activityPath())).nlink).toBe(1)
  })

  it('reports content that no longer matches its address instead of repairing it', async () => {
    await writeFileAt(poolPath(), content)
    await writeFileAt(activityPath(), Buffer.from('corrupted'))

    const report = await inspectEvidenceIntegrity(root, { now: Date.now() })

    expect(report.issues).toEqual([expect.objectContaining({ kind: 'checksum-mismatch' })])
    expect(report.repairableEntries).toBe(0)
  })
})

describe('repairEvidenceIntegrity', () => {
  it('replaces a verified copy with a hard link', async () => {
    await writeFileAt(poolPath(), content)
    await writeFileAt(activityPath(), content)

    const result = await repairEvidenceIntegrity(root, { now: Date.now() })

    expect(result.repairedEntries).toBe(1)
    expect(result.failed).toBe(0)
    expect(result.reclaimedBytes).toBe(content.byteLength)
    const [poolInfo, activityInfo] = await Promise.all([stat(poolPath()), stat(activityPath())])
    expect(activityInfo.ino).toBe(poolInfo.ino)
    expect(activityInfo.nlink).toBe(2)
    const after = await inspectEvidenceIntegrity(root, { now: Date.now() })
    expect(after.issues).toEqual([])
    expect(after.healthyLinks).toBe(1)
  })

  it('promotes a duplicate back into the canonical pool', async () => {
    await writeFileAt(activityPath(), content)

    const before = await inspectEvidenceIntegrity(root, { now: Date.now() })
    expect(before.issues).toEqual([expect.objectContaining({ kind: 'unlinked-duplicate' })])

    const result = await repairEvidenceIntegrity(root, { now: Date.now() })

    expect(result.promotedBlobs).toBe(1)
    expect(result.failed).toBe(0)
    expect((await stat(poolPath())).isFile()).toBe(true)
    const after = await inspectEvidenceIntegrity(root, { now: Date.now() })
    expect(after.issues).toEqual([])
    expect(after.canonicalBlobs).toBe(1)
  })

  it('refuses to link to a damaged pool blob', async () => {
    await writeFileAt(poolPath(), Buffer.from('damaged-pool-bytes'))
    await writeFileAt(activityPath(), content)

    const result = await repairEvidenceIntegrity(root, { now: Date.now() })

    expect(result.repairedEntries).toBe(0)
    expect(result.failed).toBe(1)
    expect(result.skipped).toEqual([expect.objectContaining({ reason: 'canonical-blob-damaged' })])
    expect((await stat(activityPath())).nlink).toBe(1)
  })
})

describe('recent run summary', () => {
  it('counts incomplete Runs and separates budget exhaustion', async () => {
    const runPath = join(root, 'notebooks', 'project-1', 'session-1', 'run.json')
    await writeFileAt(
      runPath,
      Buffer.from(
        JSON.stringify({
          runs: [
            {
              runId: 'run-1',
              status: 'succeeded',
              startedAt: Date.now() - 1_000,
              fileEvidence: {
                state: 'partial',
                reasonCodes: ['generation-budget-exceeded']
              }
            },
            {
              runId: 'run-2',
              status: 'succeeded',
              startedAt: Date.now() - 2_000,
              fileEvidence: { state: 'available', reasonCodes: [] }
            }
          ]
        })
      )
    )

    const report = await inspectEvidenceIntegrity(root, { now: Date.now() })

    expect(report.recentRuns.scannedRuns).toBe(2)
    expect(report.recentRuns.incompleteRuns).toBe(1)
    expect(report.recentRuns.captureFailureRuns).toBe(1)
    expect(report.recentRuns.budgetExceededRuns).toBe(1)
    expect(report.recentRuns.reasons).toEqual([{ reason: 'generation-budget-exceeded', count: 1 }])
  })
})
