import { mkdir, mkdtemp, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  SOMA_CASE_IMPORT_OWNER_SUFFIX,
  SOMA_CASE_IMPORT_STAGING_PREFIX,
  SOMA_CASE_IMPORT_STALE_MS,
  sweepSomaCaseImportStaging
} from './case-archive'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

const createProjectsRoot = async (): Promise<{ root: string; projectsRoot: string }> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-import-sweep-'))
  roots.push(root)
  const projectsRoot = join(root, 'projects')
  await mkdir(projectsRoot)
  return { root, projectsRoot }
}

const writeOwner = async (staging: string, pid: number): Promise<void> => {
  await writeFile(
    `${staging}${SOMA_CASE_IMPORT_OWNER_SUFFIX}`,
    JSON.stringify({
      schemaVersion: 1,
      pid,
      startedAt: '2026-10-23T00:00:00.000Z'
    })
  )
}

describe('Soma case import staging sweep', () => {
  it('removes orphaned staging directories without touching projects or ordinary files', async () => {
    const { projectsRoot } = await createProjectsRoot()
    const staging = join(projectsRoot, `${SOMA_CASE_IMPORT_STAGING_PREFIX}abc123`)
    await mkdir(join(staging, 'nested'), { recursive: true })
    await writeFile(join(staging, 'nested', 'case.yaml'), 'stale case\n')
    await writeOwner(staging, 99122)

    const project = join(projectsRoot, 'project-1')
    await mkdir(project)
    await writeFile(join(project, 'README.md'), 'keep this Project\n')

    const similarlyNamedFile = join(projectsRoot, `${SOMA_CASE_IMPORT_STAGING_PREFIX}file`)
    await writeFile(similarlyNamedFile, 'not a staging directory\n')

    const unrelated = join(projectsRoot, 'unrelated')
    await mkdir(unrelated)

    await expect(
      sweepSomaCaseImportStaging(projectsRoot, { isProcessAlive: () => false })
    ).resolves.toBe(1)
    await expect(stat(staging)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(stat(project)).resolves.toMatchObject({})
    await expect(stat(similarlyNamedFile)).resolves.toMatchObject({})
    await expect(stat(unrelated)).resolves.toMatchObject({})
    expect((await readdir(projectsRoot)).sort()).toEqual(
      ['project-1', `${SOMA_CASE_IMPORT_STAGING_PREFIX}file`, 'unrelated'].sort()
    )
    await expect(sweepSomaCaseImportStaging(projectsRoot)).resolves.toBe(0)
  })

  it('does not follow a link that shares the staging prefix', async () => {
    const { root, projectsRoot } = await createProjectsRoot()
    const outside = join(root, 'outside')
    await mkdir(outside)
    await writeFile(join(outside, 'sentinel.txt'), 'must survive\n')
    const link = join(projectsRoot, `${SOMA_CASE_IMPORT_STAGING_PREFIX}linked`)
    try {
      await symlink(outside, link, 'junction')
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
      if (code === 'EPERM' || code === 'EACCES' || code === 'UNKNOWN') return
      throw error
    }

    await expect(sweepSomaCaseImportStaging(projectsRoot)).resolves.toBe(0)
    await expect(stat(join(outside, 'sentinel.txt'))).resolves.toMatchObject({})
    await expect(stat(link)).resolves.toMatchObject({})
  })

  it('keeps staging owned by a live process, including this process', async () => {
    const { projectsRoot } = await createProjectsRoot()
    const live = join(projectsRoot, `${SOMA_CASE_IMPORT_STAGING_PREFIX}live`)
    const current = join(projectsRoot, `${SOMA_CASE_IMPORT_STAGING_PREFIX}current`)
    await mkdir(live)
    await mkdir(current)
    await writeOwner(live, 99123)
    await writeOwner(current, process.pid)

    await expect(
      sweepSomaCaseImportStaging(projectsRoot, {
        now: () => Date.now() + SOMA_CASE_IMPORT_STALE_MS * 2,
        isProcessAlive: (pid) => pid === 99123
      })
    ).resolves.toBe(0)
    await expect(stat(live)).resolves.toMatchObject({})
    await expect(stat(current)).resolves.toMatchObject({})
  })

  it('removes staging whose recorded owner is no longer alive', async () => {
    const { projectsRoot } = await createProjectsRoot()
    const orphan = join(projectsRoot, `${SOMA_CASE_IMPORT_STAGING_PREFIX}orphan`)
    await mkdir(orphan)
    await writeOwner(orphan, 99124)

    await expect(
      sweepSomaCaseImportStaging(projectsRoot, { isProcessAlive: () => false })
    ).resolves.toBe(1)
    await expect(stat(orphan)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('ages out only unmarked legacy staging beyond the stale threshold', async () => {
    const { projectsRoot } = await createProjectsRoot()
    const legacy = join(projectsRoot, `${SOMA_CASE_IMPORT_STAGING_PREFIX}legacy`)
    await mkdir(legacy)

    await expect(sweepSomaCaseImportStaging(projectsRoot)).resolves.toBe(0)
    await expect(
      sweepSomaCaseImportStaging(projectsRoot, {
        now: () => Date.now() + SOMA_CASE_IMPORT_STALE_MS + 60_000
      })
    ).resolves.toBe(1)
    await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('treats a missing projects root as empty and rejects a non-directory root', async () => {
    const { root } = await createProjectsRoot()
    const missing = join(root, 'missing-projects')
    await expect(sweepSomaCaseImportStaging(missing)).resolves.toBe(0)
    await expect(stat(missing)).rejects.toMatchObject({ code: 'ENOENT' })

    const file = join(root, 'not-a-directory')
    await writeFile(file, 'file\n')
    await expect(sweepSomaCaseImportStaging(file)).rejects.toThrow(
      'The case import staging root must be a real directory.'
    )
  })
})
