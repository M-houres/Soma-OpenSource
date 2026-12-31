import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

import type { SomaCaseDataManifest } from '../../shared/soma-case-package'

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

const resolveInside = (root: string, path: string, label: string): string => {
  const target = resolve(root, ...path.split('/'))
  const relation = relative(root, target)
  if (!relation || relation.startsWith('..') || isAbsolute(relation)) {
    throw new SomaCaseBundledSnapshotError(`The ${label} escapes the case project: ${path}`)
  }
  return target
}

const matches = (bytes: Buffer, expected: { sizeBytes: number; sha256: string }): boolean =>
  bytes.byteLength === expected.sizeBytes && sha256(bytes) === expected.sha256

const readIfPresent = async (path: string): Promise<Buffer | null> => {
  try {
    return await readFile(path)
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
      return null
    throw error
  }
}

export class SomaCaseBundledSnapshotError extends Error {
  readonly code = 'case-bundled-snapshot-invalid'

  constructor(message: string) {
    super(message)
    this.name = 'SomaCaseBundledSnapshotError'
  }
}

export const materializeSomaCaseBundledSnapshots = async (
  root: string,
  manifest: SomaCaseDataManifest
): Promise<number> => {
  let materialized = 0
  for (const dataset of manifest.datasets) {
    for (const file of dataset.files) {
      if (!file.bundledPath) continue
      const bundledPath = resolveInside(root, file.bundledPath, 'bundled snapshot')
      const targetPath = resolveInside(root, file.path, 'cache target')
      const bundled = await readFile(bundledPath).catch((error: unknown) => {
        throw new SomaCaseBundledSnapshotError(
          `The declared bundled snapshot is missing or unreadable: ${file.bundledPath} (${
            error instanceof Error ? error.message : String(error)
          })`
        )
      })
      if (!matches(bundled, file)) {
        throw new SomaCaseBundledSnapshotError(
          `The bundled snapshot does not match its declared size and SHA-256: ${file.bundledPath}`
        )
      }

      const existing = await readIfPresent(targetPath)
      if (existing && matches(existing, file)) continue

      await mkdir(dirname(targetPath), { recursive: true })
      const temporaryPath = `${targetPath}.${process.pid}.${randomUUID()}.tmp`
      try {
        await writeFile(temporaryPath, bundled, { flag: 'wx', mode: 0o600 })
        await rm(targetPath, { force: true })
        await rename(temporaryPath, targetPath)
      } finally {
        await rm(temporaryPath, { force: true }).catch(() => undefined)
      }
      materialized += 1
    }
  }
  return materialized
}
