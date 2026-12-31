import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

import { afterEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const patchVersion = require('../build/patch-appx-manifest-version.cjs') as (
  manifestPath: string
) => Promise<void>

const roots: string[] = []

afterEach(async () => {
  delete process.env.SOMA_STORE_PACKAGE_VERSION
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('patch-appx-manifest-version', () => {
  it('replaces only the package identity version', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-appx-manifest-'))
    roots.push(root)
    const manifest = join(root, 'AppxManifest.xml')
    await writeFile(
      manifest,
      '<Package><Identity Name="top.restin.soma" Publisher="CN=Soma" Version="4.5.7.0" /><Properties Version="keep" /></Package>'
    )
    process.env.SOMA_STORE_PACKAGE_VERSION = '1.0.0.0'

    await patchVersion(manifest)

    await expect(readFile(manifest, 'utf8')).resolves.toBe(
      '<Package><Identity Name="top.restin.soma" Publisher="CN=Soma" Version="1.0.0.0" /><Properties Version="keep" /></Package>'
    )
  })

  it('rejects a non-MSIX version', async () => {
    const root = await mkdtemp(join(tmpdir(), 'soma-appx-manifest-'))
    roots.push(root)
    const manifest = join(root, 'AppxManifest.xml')
    await writeFile(manifest, '<Package><Identity Version="4.5.7.0" /></Package>')
    process.env.SOMA_STORE_PACKAGE_VERSION = '1.0.0'

    await expect(patchVersion(manifest)).rejects.toThrow(
      'four-part Microsoft Store package version'
    )
  })
})
