import { lstat, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Only exact private staging paths belong to cleanup; retry never repeats the transfer.
export const SESSION_PACKAGE_OS_STAGING_PREFIX = 'open-science-package-dialog-'
export const SESSION_PACKAGE_OS_STAGING_STALE_MS = 24 * 60 * 60 * 1_000

export class PackageCleanupPendingError<T = unknown> extends Error {
  constructor(
    readonly outcome: { value: T } | { error: unknown },
    readonly retryCleanup: () => Promise<void>,
    cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : 'Session package cleanup failed.', { cause })
  }
}

export async function withPackageCleanup<T>(
  work: () => Promise<T>,
  cleanup: () => Promise<void>
): Promise<T> {
  const outcome = await Promise.resolve()
    .then(work)
    .then(
      (value) => ({ value }),
      (error: unknown) => ({ error })
    )
  try {
    await cleanup()
  } catch (error) {
    throw new PackageCleanupPendingError(outcome, cleanup, error)
  }
  if ('error' in outcome) throw outcome.error
  return outcome.value
}

export const sweepOrphanedSessionPackageStaging = async (
  root = tmpdir(),
  options: Readonly<{ now?: () => number }> = {}
): Promise<number> => {
  const stagingRoot = resolve(root)
  let rootDetails
  try {
    rootDetails = await lstat(stagingRoot)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return 0
    throw error
  }
  if (!rootDetails.isDirectory() || rootDetails.isSymbolicLink()) {
    throw new Error('The Session package staging root must be a real directory.')
  }

  const now = options.now?.() ?? Date.now()
  let removed = 0
  for (const name of await readdir(stagingRoot)) {
    if (!name.startsWith(SESSION_PACKAGE_OS_STAGING_PREFIX)) continue
    const candidate = join(stagingRoot, name)
    let details
    try {
      details = await lstat(candidate)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') continue
      throw error
    }
    if (!details.isDirectory() || details.isSymbolicLink()) continue
    if (now - details.mtimeMs < SESSION_PACKAGE_OS_STAGING_STALE_MS) continue
    await rm(candidate, { recursive: true, force: true })
    removed += 1
  }
  return removed
}
