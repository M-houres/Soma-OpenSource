import { randomUUID } from 'node:crypto'
import { type Dirent } from 'node:fs'
import { link, lstat, mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'

import { NOTEBOOKS_DIR, NOTEBOOK_RUN_FILE } from '../../shared/notebook'
import type {
  EvidenceIntegrityIssue,
  EvidenceIntegrityRepairResult,
  EvidenceIntegrityReport,
  EvidenceIntegrityRunSummary
} from '../../shared/storage'
import { digestFileWithinBudget } from '../bounded-file-io'

const EVIDENCE_DIR = 'execution-file-evidence'
const BLOB_NAME = /^sha256-([a-f0-9]{64})$/u
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/u
const MAX_SCAN_ENTRIES = 500_000
const MAX_REPORTED_ISSUES = 2_000
const MAX_BLOB_DIR_DEPTH = 6
const MAX_RUN_DOCUMENTS = 5_000
const MAX_RUN_DOCUMENT_BYTES = 32 * 1024 * 1024
const MAX_EVIDENCE_FILE_BYTES = 2 * 1024 ** 3
const RUN_WINDOW_DAYS = 30
// A Run whose evidence stopped at the Project budget is the one degradation users can act on.
const BUDGET_REASON = 'generation-budget-exceeded'
// Reasons that mean Soma failed to capture what it was responsible for, as opposed to coverage
// gaps that are inherent to observing a best-effort filesystem.
const CAPTURE_FAILURE_REASONS = new Set([
  'generation-budget-exceeded',
  'generation-freeze-failed',
  'evidence-persistence-failed',
  'observer-failed'
])

type CanonicalBlob = {
  path: string
  sizeBytes: number
  device: number
  inode: number
}

type RepairTarget = {
  projectId: string
  projectRoot: string
  poolDir: string
  entryPath: string
  relativePath: string
  checksum: string
  sizeBytes: number
  mtimeMs: number
  linkCount: number
  kind: 'flattened-copy' | 'unlinked-duplicate'
}

type ScanResult = {
  report: EvidenceIntegrityReport
  targets: RepairTarget[]
}

type ScanOptions = {
  now?: number
  signal?: AbortSignal
}

const isMissing = (error: unknown): boolean => {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

const relativeKey = (dataRoot: string, path: string): string =>
  relative(dataRoot, path).split(sep).join('/')

const readDirectory = async (path: string): Promise<Dirent[]> => {
  try {
    return await readdir(path, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }
}

// Collects every `blobs` directory under one Project, excluding the canonical pool itself.
const collectActivityBlobDirs = async (
  root: string,
  poolDir: string,
  budget: { remaining: number },
  depth = 0
): Promise<string[]> => {
  if (depth > MAX_BLOB_DIR_DEPTH || budget.remaining <= 0) return []
  const dirs: string[] = []
  for (const entry of await readDirectory(root)) {
    budget.remaining -= 1
    if (budget.remaining <= 0) break
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue
    if (!SAFE_SEGMENT.test(entry.name)) continue
    const path = join(root, entry.name)
    if (entry.name === 'blobs') {
      if (path !== poolDir) dirs.push(path)
      continue
    }
    dirs.push(...(await collectActivityBlobDirs(path, poolDir, budget, depth + 1)))
  }
  return dirs
}

const summarizeRecentRuns = async (
  dataRoot: string,
  sinceMs: number,
  now: number,
  signal?: AbortSignal
): Promise<EvidenceIntegrityRunSummary> => {
  const reasons = new Map<string, number>()
  let scannedRuns = 0
  let incompleteRuns = 0
  let captureFailureRuns = 0
  let budgetExceededRuns = 0
  let documents = 0

  const readRunDocument = async (path: string): Promise<unknown[] | undefined> => {
    if (documents >= MAX_RUN_DOCUMENTS) return undefined
    documents += 1
    try {
      const info = await stat(path)
      if (!info.isFile() || info.size > MAX_RUN_DOCUMENT_BYTES) return undefined
      if (info.mtimeMs < sinceMs) return undefined
      signal?.throwIfAborted()
      const parsed: unknown = JSON.parse(await readFile(path, 'utf8'))
      const runs = (parsed as { runs?: unknown }).runs
      return Array.isArray(runs) ? runs : undefined
    } catch {
      return undefined
    }
  }

  for (const project of await readDirectory(join(dataRoot, NOTEBOOKS_DIR))) {
    if (!project.isDirectory() || project.isSymbolicLink()) continue
    if (!SAFE_SEGMENT.test(project.name)) continue
    const projectRoot = join(dataRoot, NOTEBOOKS_DIR, project.name)
    const sessionRoots = (await readDirectory(projectRoot))
      .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
      .filter((entry) => SAFE_SEGMENT.test(entry.name))
      .map((entry) => join(projectRoot, entry.name))
    for (const sessionRoot of sessionRoots) {
      const documentsForSession = [join(sessionRoot, NOTEBOOK_RUN_FILE)]
      for (const frame of await readDirectory(join(sessionRoot, 'frames'))) {
        if (!frame.isDirectory() || frame.isSymbolicLink()) continue
        if (!SAFE_SEGMENT.test(frame.name)) continue
        documentsForSession.push(join(sessionRoot, 'frames', frame.name, NOTEBOOK_RUN_FILE))
      }
      for (const path of documentsForSession) {
        for (const run of (await readRunDocument(path)) ?? []) {
          if (!run || typeof run !== 'object') continue
          const record = run as {
            startedAt?: unknown
            updatedAt?: unknown
            fileEvidence?: { state?: unknown; reasonCodes?: unknown }
          }
          const startedAt =
            typeof record.startedAt === 'number'
              ? record.startedAt
              : typeof record.updatedAt === 'number'
                ? record.updatedAt
                : 0
          if (!Number.isFinite(startedAt) || startedAt < sinceMs || startedAt > now) continue
          scannedRuns += 1
          const evidence = record.fileEvidence
          if (!evidence || (evidence.state !== 'partial' && evidence.state !== 'unavailable')) {
            continue
          }
          incompleteRuns += 1
          const codes = Array.isArray(evidence.reasonCodes) ? evidence.reasonCodes : []
          const safeCodes = codes.filter((code): code is string => typeof code === 'string')
          if (safeCodes.includes(BUDGET_REASON)) budgetExceededRuns += 1
          if (safeCodes.some((code) => CAPTURE_FAILURE_REASONS.has(code))) captureFailureRuns += 1
          for (const code of new Set(safeCodes)) reasons.set(code, (reasons.get(code) ?? 0) + 1)
        }
      }
    }
  }

  return {
    windowDays: RUN_WINDOW_DAYS,
    scannedRuns,
    incompleteRuns,
    captureFailureRuns,
    budgetExceededRuns,
    reasons: [...reasons.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((left, right) => right.count - left.count || left.reason.localeCompare(right.reason))
  }
}

const scan = async (dataRoot: string, options: ScanOptions): Promise<ScanResult> => {
  const now = options.now ?? Date.now()
  const issues: EvidenceIntegrityIssue[] = []
  const targets: RepairTarget[] = []
  const budget = { remaining: MAX_SCAN_ENTRIES }
  let projects = 0
  let canonicalBlobs = 0
  let canonicalBytes = 0
  let activityEntries = 0
  let healthyLinks = 0
  let repairableEntries = 0
  let reclaimableBytes = 0
  let truncated = false

  const evidenceRoot = join(dataRoot, EVIDENCE_DIR)
  for (const project of await readDirectory(evidenceRoot)) {
    if (!project.isDirectory() || project.isSymbolicLink()) continue
    if (!SAFE_SEGMENT.test(project.name)) continue
    projects += 1
    const projectRoot = join(evidenceRoot, project.name)
    const poolDir = join(projectRoot, 'blobs')
    const canonical = new Map<string, CanonicalBlob>()
    for (const entry of await readDirectory(poolDir)) {
      const match = BLOB_NAME.exec(entry.name)
      if (!match) continue
      const path = join(poolDir, entry.name)
      const info = await lstat(path)
      if (info.isSymbolicLink() || !info.isFile()) {
        issues.push({
          kind: 'unsafe-entry',
          projectId: project.name,
          path: relativeKey(dataRoot, path),
          sizeBytes: 0,
          checksum: match[1]
        })
        continue
      }
      canonical.set(match[1], {
        path,
        sizeBytes: info.size,
        device: info.dev,
        inode: info.ino
      })
      canonicalBlobs += 1
      canonicalBytes += info.size
    }

    for (const blobDir of await collectActivityBlobDirs(projectRoot, poolDir, budget)) {
      for (const entry of await readDirectory(blobDir)) {
        budget.remaining -= 1
        if (budget.remaining <= 0) {
          truncated = true
          break
        }
        const match = BLOB_NAME.exec(entry.name)
        if (!match) continue
        const checksum = match[1]
        const path = join(blobDir, entry.name)
        const info = await lstat(path)
        if (info.isSymbolicLink() || !info.isFile()) {
          issues.push({
            kind: 'unsafe-entry',
            projectId: project.name,
            path: relativeKey(dataRoot, path),
            sizeBytes: 0,
            checksum
          })
          continue
        }
        activityEntries += 1
        const blob = canonical.get(checksum)
        if (blob && blob.device === info.dev && blob.inode === info.ino) {
          healthyLinks += 1
          continue
        }
        let digest: { sizeBytes: number; checksum: string }
        try {
          digest = await digestFileWithinBudget(
            path,
            Math.max(info.size, 1) <= MAX_EVIDENCE_FILE_BYTES
              ? Math.max(info.size, 1)
              : MAX_EVIDENCE_FILE_BYTES,
            options.signal
          )
        } catch {
          issues.push({
            kind: 'unsafe-entry',
            projectId: project.name,
            path: relativeKey(dataRoot, path),
            sizeBytes: info.size,
            checksum
          })
          continue
        }
        if (digest.checksum !== checksum || digest.sizeBytes !== info.size) {
          issues.push({
            kind: 'checksum-mismatch',
            projectId: project.name,
            path: relativeKey(dataRoot, path),
            sizeBytes: info.size,
            checksum
          })
          continue
        }
        const kind = blob ? 'flattened-copy' : 'unlinked-duplicate'
        issues.push({
          kind,
          projectId: project.name,
          path: relativeKey(dataRoot, path),
          sizeBytes: info.size,
          checksum
        })
        repairableEntries += 1
        // Replacing a link that already shares its blocks elsewhere frees nothing.
        if (kind === 'flattened-copy' && info.nlink === 1) reclaimableBytes += info.size
        targets.push({
          projectId: project.name,
          projectRoot,
          poolDir,
          entryPath: path,
          relativePath: relativeKey(dataRoot, path),
          checksum,
          sizeBytes: info.size,
          mtimeMs: info.mtimeMs,
          linkCount: info.nlink,
          kind
        })
      }
      if (truncated) break
    }
    if (truncated) break
  }

  const reportedIssues =
    issues.length > MAX_REPORTED_ISSUES ? issues.slice(0, MAX_REPORTED_ISSUES) : issues
  return {
    report: {
      scannedAt: now,
      projects,
      canonicalBlobs,
      canonicalBytes,
      activityEntries,
      healthyLinks,
      issues: reportedIssues,
      repairableEntries,
      reclaimableBytes,
      truncated,
      recentRuns: await summarizeRecentRuns(
        dataRoot,
        now - RUN_WINDOW_DAYS * 24 * 60 * 60 * 1_000,
        now,
        options.signal
      )
    },
    targets
  }
}

export const inspectEvidenceIntegrity = async (
  dataRoot: string,
  options: ScanOptions = {}
): Promise<EvidenceIntegrityReport> => (await scan(dataRoot, options)).report

const sameFile = (info: { dev: number; ino: number }, blob: CanonicalBlob): boolean =>
  info.dev === blob.device && info.ino === blob.inode

const replaceWithLink = async (blobPath: string, targetPath: string): Promise<void> => {
  const temporary = join(dirname(targetPath), `.relink-${randomUUID()}`)
  await link(blobPath, temporary)
  try {
    await rename(temporary, targetPath)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
}

const promoteBlob = async (target: RepairTarget, canonicalPath: string): Promise<void> => {
  await mkdir(target.poolDir, { recursive: true, mode: 0o700 })
  const temporary = join(target.poolDir, `.relink-${randomUUID()}`)
  await link(target.entryPath, temporary)
  await rename(temporary, canonicalPath)
}

// Repairs only checksum-verified entries. A file whose bytes no longer match its content address is
// reported, never rewritten: silent "repair" would destroy the evidence it is meant to protect.
export const repairEvidenceIntegrity = async (
  dataRoot: string,
  options: { now?: number; signal?: AbortSignal } = {}
): Promise<EvidenceIntegrityRepairResult> => {
  const { targets } = await scan(dataRoot, options)
  const skipped: { path: string; reason: string }[] = []
  let repairedEntries = 0
  let promotedBlobs = 0
  let reclaimedBytes = 0
  let failed = 0
  // A repair must never spread corruption: verify the pool copy before linking anything to it.
  const verifiedCanonical = new Set<string>()

  const byProject = new Map<string, RepairTarget[]>()
  for (const target of targets) {
    const list = byProject.get(target.projectId) ?? []
    list.push(target)
    byProject.set(target.projectId, list)
  }

  for (const list of byProject.values()) {
    const canonical = new Map<string, CanonicalBlob>()
    const poolDir = list[0]!.poolDir
    for (const entry of await readDirectory(poolDir)) {
      const match = BLOB_NAME.exec(entry.name)
      if (!match) continue
      const info = await lstat(join(poolDir, entry.name))
      if (!info.isFile() || info.isSymbolicLink()) continue
      canonical.set(match[1], {
        path: join(poolDir, entry.name),
        sizeBytes: info.size,
        device: info.dev,
        inode: info.ino
      })
    }

    for (const target of list) {
      if (canonical.has(target.checksum)) continue
      options.signal?.throwIfAborted()
      const canonicalPath = join(poolDir, `sha256-${target.checksum}`)
      try {
        const current = await lstat(target.entryPath)
        if (current.isSymbolicLink() || !current.isFile()) {
          skipped.push({ path: target.relativePath, reason: 'entry-not-regular' })
          continue
        }
        if (current.size !== target.sizeBytes || current.mtimeMs !== target.mtimeMs) {
          skipped.push({ path: target.relativePath, reason: 'entry-changed-since-scan' })
          continue
        }
        const digest = await digestFileWithinBudget(
          target.entryPath,
          Math.max(current.size, 1),
          options.signal
        )
        if (digest.checksum !== target.checksum || digest.sizeBytes !== current.size) {
          skipped.push({ path: target.relativePath, reason: 'entry-damaged' })
          failed += 1
          continue
        }
        await promoteBlob(target, canonicalPath)
        const info = await lstat(canonicalPath)
        canonical.set(target.checksum, {
          path: canonicalPath,
          sizeBytes: info.size,
          device: info.dev,
          inode: info.ino
        })
        // The promoted blob is exactly the bytes just verified, so no second hash is needed.
        verifiedCanonical.add(target.checksum)
        promotedBlobs += 1
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue
        skipped.push({ path: target.relativePath, reason: 'blob-promotion-failed' })
        failed += 1
      }
    }

    for (const target of list) {
      options.signal?.throwIfAborted()
      const blob = canonical.get(target.checksum)
      if (!blob) {
        skipped.push({ path: target.relativePath, reason: 'canonical-blob-missing' })
        failed += 1
        continue
      }
      let before: Awaited<ReturnType<typeof lstat>>
      try {
        before = await lstat(target.entryPath)
      } catch {
        skipped.push({ path: target.relativePath, reason: 'entry-missing' })
        continue
      }
      if (before.isSymbolicLink() || !before.isFile()) {
        skipped.push({ path: target.relativePath, reason: 'entry-not-regular' })
        continue
      }
      if (sameFile(before, blob)) {
        repairedEntries += 1
        continue
      }
      if (before.size !== target.sizeBytes || before.mtimeMs !== target.mtimeMs) {
        skipped.push({ path: target.relativePath, reason: 'entry-changed-since-scan' })
        continue
      }
      if (!verifiedCanonical.has(target.checksum)) {
        try {
          const blobInfo = await lstat(blob.path)
          const digest = await digestFileWithinBudget(
            blob.path,
            Math.max(blobInfo.size, 1),
            options.signal
          )
          if (digest.checksum !== target.checksum || digest.sizeBytes !== blobInfo.size) {
            skipped.push({ path: target.relativePath, reason: 'canonical-blob-damaged' })
            failed += 1
            continue
          }
          verifiedCanonical.add(target.checksum)
        } catch {
          skipped.push({ path: target.relativePath, reason: 'canonical-blob-unreadable' })
          failed += 1
          continue
        }
      }
      try {
        await replaceWithLink(blob.path, target.entryPath)
        repairedEntries += 1
        if (target.kind === 'flattened-copy' && target.linkCount === 1) {
          reclaimedBytes += target.sizeBytes
        }
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        skipped.push({
          path: target.relativePath,
          reason: code === 'EXDEV' ? 'different-volume' : 'relink-failed'
        })
        failed += 1
      }
    }
  }

  return { repairedEntries, promotedBlobs, reclaimedBytes, skipped, failed }
}
