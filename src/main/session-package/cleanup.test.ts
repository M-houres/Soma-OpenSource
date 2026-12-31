import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  SESSION_PACKAGE_OS_STAGING_PREFIX,
  SESSION_PACKAGE_OS_STAGING_STALE_MS,
  sweepOrphanedSessionPackageStaging
} from './cleanup'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

const createRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'session-package-cleanup-sweep-'))
  roots.push(root)
  return root
}

describe('Session package OS staging sweep', () => {
  it('removes only stale real staging directories with the private prefix', async () => {
    const root = await createRoot()
    const stale = join(root, `${SESSION_PACKAGE_OS_STAGING_PREFIX}stale`)
    const fresh = join(root, `${SESSION_PACKAGE_OS_STAGING_PREFIX}fresh`)
    const unrelated = join(root, 'other-application-data')
    const lookalike = join(root, `${SESSION_PACKAGE_OS_STAGING_PREFIX}file`)
    await mkdir(join(stale, 'nested'), { recursive: true })
    await writeFile(join(stale, 'nested', 'package.science'), 'stale\n')
    await mkdir(fresh)
    await mkdir(unrelated)
    await writeFile(lookalike, 'not a directory\n')
    const staleTime = new Date(Date.now() - SESSION_PACKAGE_OS_STAGING_STALE_MS - 60_000)
    await utimes(stale, staleTime, staleTime)

    await expect(sweepOrphanedSessionPackageStaging(root)).resolves.toBe(1)
    await expect(stat(stale)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(stat(fresh)).resolves.toMatchObject({})
    await expect(stat(unrelated)).resolves.toMatchObject({})
    await expect(stat(lookalike)).resolves.toMatchObject({})
    await expect(sweepOrphanedSessionPackageStaging(root)).resolves.toBe(0)
  })

  it('treats a missing root as empty and rejects a non-directory root', async () => {
    const root = await createRoot()
    await expect(sweepOrphanedSessionPackageStaging(join(root, 'missing'))).resolves.toBe(0)

    const file = join(root, 'not-a-directory')
    await writeFile(file, 'file\n')
    await expect(sweepOrphanedSessionPackageStaging(file)).rejects.toThrow(
      'The Session package staging root must be a real directory.'
    )
  })
})
