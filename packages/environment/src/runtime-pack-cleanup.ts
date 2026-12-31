import { lstat, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { DEFAULT_ENV_VERSION } from './runtime-paths'

type ObsoleteRuntimePackCleanup = {
  removedVersions: number[]
}

const missing = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 'ENOENT'

const listNumericDirectories = async (directory: string): Promise<number[]> => {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
    if (missing(error)) return []
    throw error
  })
  return entries
    .filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
    .map((entry) => Number(entry.name))
    .filter((version) => Number.isSafeInteger(version) && version > 0)
}

/**
 * Removes immutable runtime pack directories and resumable download caches produced by older
 * default-environment generations. A newer directory is retained so downgrades never damage packs
 * that the installed newer app may still use.
 */
const removeObsoleteRuntimePacks = async (
  runtimeRoot: string,
  currentVersion: number = DEFAULT_ENV_VERSION
): Promise<ObsoleteRuntimePackCleanup> => {
  if (!Number.isSafeInteger(currentVersion) || currentVersion <= 0) {
    return { removedVersions: [] }
  }
  const packsRoot = join(runtimeRoot, 'packs')
  const currentEntries = await readdir(packsRoot, { withFileTypes: true }).catch(
    (error: unknown) => {
      if (missing(error)) return []
      throw error
    }
  )
  const obsolete = new Set(
    (await listNumericDirectories(packsRoot)).filter((version) => version < currentVersion)
  )

  const cacheEntry = currentEntries.find(
    (entry) => entry.name === '.cache' && entry.isDirectory() && !entry.isSymbolicLink()
  )
  const cacheRoot = cacheEntry ? join(packsRoot, '.cache') : undefined
  if (cacheRoot) {
    for (const version of await listNumericDirectories(cacheRoot)) {
      if (version < currentVersion) obsolete.add(version)
    }
  }

  const removedVersions: number[] = []
  for (const version of [...obsolete].sort((left, right) => left - right)) {
    const packDirectory = join(packsRoot, String(version))
    const metadata = await lstat(packDirectory).catch((error: unknown) => {
      if (missing(error)) return undefined
      throw error
    })
    if (metadata && (metadata.isDirectory() || metadata.isSymbolicLink())) {
      await rm(packDirectory, { recursive: true, force: true })
      removedVersions.push(version)
    }
    if (cacheRoot) {
      const cacheDirectory = join(cacheRoot, String(version))
      const cacheMetadata = await lstat(cacheDirectory).catch((error: unknown) => {
        if (missing(error)) return undefined
        throw error
      })
      if (cacheMetadata && (cacheMetadata.isDirectory() || cacheMetadata.isSymbolicLink())) {
        await rm(cacheDirectory, { recursive: true, force: true })
        if (!removedVersions.includes(version)) removedVersions.push(version)
      }
    }
  }

  return { removedVersions }
}

export { removeObsoleteRuntimePacks }
export type { ObsoleteRuntimePackCleanup }
