import { access, statfs } from 'node:fs/promises'
import { dirname } from 'node:path'

import type { NotebookLanguage } from '../../shared/notebook-language-contract'

// Measured from the staged v3 packs on a clean Windows profile: the Python environment is about
// 0.5 GB and the R environment about 1.6 GB before the package cache and the retained archive are
// counted. R therefore needs a materially higher floor than Python. The old shared 2 GB floor let a
// machine pass the preflight, download the R pack, and then fail part-way through materialization.
// Keep the Python floor generous enough for cache/seed overhead; probing is best effort, because an
// unreadable path must never turn a healthy install into a false failure.
export const NOTEBOOK_MIN_FREE_BYTES = Math.ceil(1.5 * 1024 * 1024 * 1024)
export const NOTEBOOK_R_MIN_FREE_BYTES = 3 * 1024 * 1024 * 1024

export const minimumFreeBytesFor = (language: NotebookLanguage): number =>
  language === 'r' ? NOTEBOOK_R_MIN_FREE_BYTES : NOTEBOOK_MIN_FREE_BYTES

export type AvailableBytesProbe = (path: string) => Promise<number | undefined>

export const defaultAvailableBytes: AvailableBytesProbe = async (path) => {
  try {
    const stats = await statfs(path)
    const available = Number(stats.bavail) * Number(stats.bsize)
    return Number.isFinite(available) && available >= 0 ? available : undefined
  } catch {
    return undefined
  }
}

const nearestExistingDirectory = async (path: string): Promise<string | undefined> => {
  let current = path
  for (let depth = 0; depth < 16; depth += 1) {
    try {
      await access(current)
      return current
    } catch {
      const parent = dirname(current)
      if (parent === current) return undefined
      current = parent
    }
  }
  return undefined
}

export class InsufficientDiskSpaceError extends Error {
  readonly code = 'INSUFFICIENT_DISK_SPACE'

  constructor(
    readonly path: string,
    readonly availableBytes: number,
    readonly requiredBytes: number
  ) {
    super(
      `INSUFFICIENT_DISK_SPACE: ${path} has ${Math.floor(availableBytes / (1024 * 1024))} MB available but ${Math.ceil(requiredBytes / (1024 * 1024))} MB is required to prepare the analysis environment.`
    )
    this.name = 'InsufficientDiskSpaceError'
  }
}

export const assertSufficientDiskSpace = async ({
  root,
  minimumBytes = NOTEBOOK_MIN_FREE_BYTES,
  probe = defaultAvailableBytes
}: {
  root: string
  minimumBytes?: number
  probe?: AvailableBytesProbe
}): Promise<void> => {
  const probePath = (await nearestExistingDirectory(root)) ?? root
  const availableBytes = await probe(probePath)
  if (availableBytes === undefined) return
  if (availableBytes < minimumBytes) {
    throw new InsufficientDiskSpaceError(probePath, availableBytes, minimumBytes)
  }
}
