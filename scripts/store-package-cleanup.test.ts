import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const removeStoreOnlyResources = require('../build/adhoc-sign.cjs').removeStoreOnlyResources as (
  resources: string
) => void

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Store package resource cleanup', () => {
  it('removes direct-download update resources while preserving Store runtime resources', async () => {
    const resources = await mkdtemp(join(tmpdir(), 'soma-store-resources-'))
    roots.push(resources)
    const removed = [
      'app-update.yml',
      'open-science-update-progress.exe',
      'windows-notebook-sandbox-uninstall.ps1',
      'windows-runtime-cache-uninstall.ps1',
      'windows-update-handoff-uninstall.ps1'
    ]
    for (const name of removed) await writeFile(join(resources, name), name)
    await writeFile(join(resources, 'micromamba.exe'), 'runtime')

    removeStoreOnlyResources(resources)

    for (const name of removed) await expect(readFile(join(resources, name))).rejects.toThrow()
    await expect(readFile(join(resources, 'micromamba.exe'), 'utf8')).resolves.toBe('runtime')
  })
})
