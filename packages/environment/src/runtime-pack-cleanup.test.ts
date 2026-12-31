import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { removeObsoleteRuntimePacks } from './runtime-pack-cleanup'

let root: string | undefined

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
})

describe('obsolete runtime pack cleanup', () => {
  it('removes older pack and download-cache generations while retaining current and future packs', async () => {
    root = await mkdtemp(join(tmpdir(), 'soma-runtime-pack-cleanup-'))
    for (const relative of [
      'packs/1/win-64/python-3.11',
      'packs/2/win-64/python-3.12',
      'packs/3/win-64/python-3.12',
      'packs/4/win-64/r-4.4',
      'packs/.cache/1/win-64',
      'packs/.cache/2/win-64',
      'packs/.cache/3/win-64',
      'packs/keep/win-64'
    ]) {
      await mkdir(join(root, relative), { recursive: true })
      await writeFile(join(root, relative, 'marker.txt'), relative)
    }

    await expect(removeObsoleteRuntimePacks(root, 3)).resolves.toEqual({
      removedVersions: [1, 2]
    })

    await expect(removeObsoleteRuntimePacks(root, 3)).resolves.toEqual({
      removedVersions: []
    })
    await expect(stat(join(root, 'packs/2'))).rejects.toMatchObject({ code: 'ENOENT' })
    expect((await stat(join(root, 'packs/3'))).isDirectory()).toBe(true)
    expect((await stat(join(root, 'packs/4'))).isDirectory()).toBe(true)
    expect((await stat(join(root, 'packs/keep'))).isDirectory()).toBe(true)
  })

  it('does nothing when no runtime pack directory exists', async () => {
    root = await mkdtemp(join(tmpdir(), 'soma-runtime-pack-cleanup-empty-'))
    await expect(removeObsoleteRuntimePacks(root, 3)).resolves.toEqual({
      removedVersions: []
    })
  })
})
