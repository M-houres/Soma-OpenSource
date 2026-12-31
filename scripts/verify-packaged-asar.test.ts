import { mkdir, mkdtemp, open, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { verifyPackagedAsar } from './verify-packaged-asar.mjs'

const require = createRequire(join(process.cwd(), 'package.json'))
type AsarNode = {
  files?: Record<string, AsarNode>
  offset?: string
  size?: number
}
const { createPackage, getRawHeader } = require('@electron/asar') as {
  createPackage: (source: string, archive: string) => Promise<void>
  getRawHeader: (archive: string) => {
    headerSize: number
    header: AsarNode
  }
}
const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

const createArchive = async (version = '1.0.0'): Promise<{ archive: string; source: string }> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-asar-'))
  roots.push(root)
  const source = join(root, 'source')
  const archive = join(root, 'app.asar')
  await mkdir(join(source, 'out', 'main'), { recursive: true })
  await mkdir(join(source, 'out', 'preload'), { recursive: true })
  await mkdir(join(source, 'out', 'renderer'), { recursive: true })
  await mkdir(join(source, 'out', 'web'), { recursive: true })
  await writeFile(
    join(source, 'package.json'),
    JSON.stringify({
      name: 'soma',
      productName: 'Soma',
      version,
      main: './out/main/index.js'
    })
  )
  await writeFile(join(source, 'out', 'main', 'index.js'), "console.log('Soma')\n")
  await writeFile(join(source, 'out', 'preload', 'index.js'), "console.log('preload')\n")
  await writeFile(join(source, 'out', 'renderer', 'index.html'), '<div id="root"></div>\n')
  await writeFile(join(source, 'out', 'web', 'index.html'), '<div id="web-root"></div>\n')
  await createPackage(source, archive)
  return { archive, source }
}

describe('packaged ASAR integrity gate', () => {
  it('validates every packed entry and the packaged application identity', async () => {
    const { archive } = await createArchive()

    await expect(verifyPackagedAsar(archive, { expectedVersion: '1.0.0' })).resolves.toMatchObject({
      packedEntries: 5,
      unpackedEntries: 0,
      package: { name: 'soma', version: '1.0.0', main: './out/main/index.js' }
    })
    await expect(verifyPackagedAsar(archive, { expectedVersion: '0.99.0' })).rejects.toThrow(
      /version/
    )
  })

  it('rejects a changed payload even when the header still parses', async () => {
    const { archive } = await createArchive()
    const rawHeader = getRawHeader(archive)
    const entry = rawHeader.header.files.out.files.main.files['index.js']
    const position = 8 + rawHeader.headerSize + Number(entry.offset)
    const handle = await open(archive, 'r+')
    try {
      await handle.write(Buffer.from([0]), 0, 1, position)
    } finally {
      await handle.close()
    }

    await expect(verifyPackagedAsar(archive)).rejects.toThrow(/SHA-256 mismatch/)
  })

  it('rejects local evidence directories and invalid application identity', async () => {
    const { archive, source } = await createArchive()
    await expect(verifyPackagedAsar(archive)).resolves.toBeDefined()
    await mkdir(join(source, '$d'), { recursive: true })
    await writeFile(join(source, '$d', 'local-trace.txt'), 'private evidence')
    const forbiddenArchive = join(source, '..', 'forbidden.asar')
    await createPackage(source, forbiddenArchive)
    await expect(verifyPackagedAsar(forbiddenArchive)).rejects.toThrow(/forbidden local evidence/)

    await rm(join(source, '$d'), { recursive: true, force: true })
    await writeFile(
      join(source, 'package.json'),
      JSON.stringify({
        name: 'unexpected-name',
        version: '1.0.0',
        main: './wrong-main.js'
      })
    )
    const invalidArchive = join(source, '..', 'invalid.asar')
    await createPackage(source, invalidArchive)
    await expect(verifyPackagedAsar(invalidArchive)).rejects.toThrow(/application name/)
  })

  it('rejects every case source directory from the packaged ASAR', async () => {
    const { source } = await createArchive()
    const caseDirectory = join(source, 'resources', 'cases', 'example-case', '1.0.0')
    await mkdir(caseDirectory, { recursive: true })
    await writeFile(join(caseDirectory, 'case.yaml'), 'id: example-case\n')
    const caseArchive = join(source, '..', 'case.asar')
    await createPackage(source, caseArchive)

    await expect(verifyPackagedAsar(caseArchive)).rejects.toThrow(/forbidden local evidence/)
  })

  it.each([
    ['skill-packages', 'resources/skill-packages/example.zip'],
    ['marketplace snapshot', 'resources/marketplace/marketplace.json'],
    ['cloud skill source', 'resources/cloud-skills/marketplace.json']
  ])('rejects upload-only %s content from the packaged ASAR', async (_label, entryPath) => {
    const { source } = await createArchive()
    const target = join(source, ...entryPath.split('/'))
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, 'upload-only\n')
    const archive = join(source, '..', 'upload-only.asar')
    await createPackage(source, archive)

    await expect(verifyPackagedAsar(archive)).rejects.toThrow(/forbidden local evidence/)
  })

  it('rejects local log files at the package root', async () => {
    const { source } = await createArchive()
    await writeFile(join(source, '..soma-web-typecheck.log'), 'local build evidence\n')
    const logArchive = join(source, '..', 'log.asar')
    await createPackage(source, logArchive)

    await expect(verifyPackagedAsar(logArchive)).rejects.toThrow(/forbidden local evidence file/)
  })
})
