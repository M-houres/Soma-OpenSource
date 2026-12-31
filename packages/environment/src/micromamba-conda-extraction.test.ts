import AdmZip from 'adm-zip'
import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { c as createTar } from 'tar'
import { zstdCompressSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'

import {
  extractCondaPackagesIntoCache,
  isWindowsCondaExtractionFailure
} from './micromamba-conda-extraction'

const temporaryRoots: string[] = []

const temporaryRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-conda-extraction-'))
  temporaryRoots.push(root)
  return root
}

const createTarBytes = async (cwd: string, entries: string[]): Promise<Buffer> => {
  const stream = createTar({ cwd, portable: true }, entries)
  return Buffer.from(await new Response(stream).arrayBuffer())
}

const writeCondaArchive = async (options: {
  sourceDirectory: string
  fileName: string
  packageTar: Buffer
  infoTar: Buffer
}): Promise<string> => {
  const archive = new AdmZip()
  archive.addFile('metadata.json', Buffer.from('{"conda_pkg_format_version":2}\n'))
  const stem = options.fileName.replace(/\.conda$/u, '')
  archive.addFile(`pkg-${stem}.tar.zst`, zstdCompressSync(options.packageTar))
  archive.addFile(`info-${stem}.tar.zst`, zstdCompressSync(options.infoTar))
  const archivePath = join(options.sourceDirectory, options.fileName)
  await writeFile(archivePath, archive.toBuffer())
  return archivePath
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})

describe.runIf(process.platform === 'win32')('Windows conda cache extraction fallback', () => {
  it('extracts verified package and info archives into micromamba URL cache layout', async () => {
    const root = await temporaryRoot()
    const packageSource = join(root, 'pack')
    const packageStage = join(root, 'package-stage')
    const infoStage = join(root, 'info-stage')
    const cacheRoot = join(root, 'cache')
    await Promise.all([
      mkdir(join(packageStage, 'Library', 'bin'), { recursive: true }),
      mkdir(join(infoStage, 'info'), { recursive: true }),
      mkdir(packageSource, { recursive: true }),
      mkdir(cacheRoot, { recursive: true })
    ])
    await writeFile(join(packageStage, 'Library', 'bin', 'probe.dll'), 'verified dll')
    await writeFile(join(infoStage, 'info', 'index.json'), '{"name":"probe"}')
    await writeFile(join(infoStage, 'info', 'repodata_record.json'), '{"name":"probe"}')

    const fileName = 'probe-1.0-h0_0.conda'
    const archivePath = await writeCondaArchive({
      sourceDirectory: packageSource,
      fileName,
      packageTar: await createTarBytes(packageStage, ['Library']),
      infoTar: await createTarBytes(infoStage, ['info'])
    })
    const archiveBytes = await readFile(archivePath)
    const md5 = createHash('md5').update(archiveBytes).digest('hex')
    const lockPath = join(packageSource, 'environment.lock')
    await writeFile(
      lockPath,
      `@EXPLICIT\nhttps://conda.anaconda.org/conda-forge/win-64/${fileName}#${md5}\n`
    )

    const progress: number[][] = []
    await expect(
      extractCondaPackagesIntoCache(packageSource, lockPath, cacheRoot, (completed, total) => {
        progress.push([completed, total])
      })
    ).resolves.toEqual({ extractedPackageCount: 1 })

    const destination = join(
      cacheRoot,
      'https',
      'conda.anaconda.org',
      'conda-forge',
      'win-64',
      'probe-1.0-h0_0'
    )
    await expect(readFile(join(destination, 'Library', 'bin', 'probe.dll'), 'utf8')).resolves.toBe(
      'verified dll'
    )
    await expect(readFile(join(destination, 'info', 'index.json'), 'utf8')).resolves.toBe(
      '{"name":"probe"}'
    )
    await expect(access(join(destination, 'info', 'repodata_record.json'))).resolves.toBeUndefined()
    expect(progress).toEqual([[1, 1]])
  })

  it('accepts the zero-filled package tar used by conda meta packages', async () => {
    const root = await temporaryRoot()
    const packageSource = join(root, 'pack')
    const infoStage = join(root, 'info-stage')
    const cacheRoot = join(root, 'cache')
    await Promise.all([
      mkdir(packageSource, { recursive: true }),
      mkdir(join(infoStage, 'info'), { recursive: true }),
      mkdir(cacheRoot, { recursive: true })
    ])
    await writeFile(join(infoStage, 'info', 'index.json'), '{"name":"meta"}')
    const fileName = 'meta-1.0-0.conda'
    const archivePath = await writeCondaArchive({
      sourceDirectory: packageSource,
      fileName,
      packageTar: Buffer.alloc(10_240),
      infoTar: await createTarBytes(infoStage, ['info'])
    })
    const archiveBytes = await readFile(archivePath)
    const md5 = createHash('md5').update(archiveBytes).digest('hex')
    const lockPath = join(packageSource, 'environment.lock')
    await writeFile(
      lockPath,
      `@EXPLICIT\nhttps://conda.anaconda.org/conda-forge/noarch/${fileName}#${md5}\n`
    )

    await expect(
      extractCondaPackagesIntoCache(packageSource, lockPath, cacheRoot)
    ).resolves.toEqual({ extractedPackageCount: 1 })
    const destination = join(
      cacheRoot,
      'https',
      'conda.anaconda.org',
      'conda-forge',
      'noarch',
      'meta-1.0-0'
    )
    await expect(readFile(join(destination, 'info', 'index.json'), 'utf8')).resolves.toBe(
      '{"name":"meta"}'
    )
  })

  it('fails closed when a package archive no longer matches its locked digest', async () => {
    const root = await temporaryRoot()
    const packageSource = join(root, 'pack')
    const cacheRoot = join(root, 'cache')
    await Promise.all([
      mkdir(packageSource, { recursive: true }),
      mkdir(cacheRoot, { recursive: true })
    ])
    const fileName = 'tampered-1.0-0.conda'
    await writeFile(join(packageSource, fileName), 'tampered')
    const lockPath = join(packageSource, 'environment.lock')
    await writeFile(
      lockPath,
      `@EXPLICIT\nhttps://conda.anaconda.org/conda-forge/win-64/${fileName}#${'a'.repeat(32)}\n`
    )

    await expect(extractCondaPackagesIntoCache(packageSource, lockPath, cacheRoot)).rejects.toThrow(
      'failed md5 verification'
    )
  })

  it('recognizes the Windows security-filter extraction signature', () => {
    expect(
      isWindowsCondaExtractionFailure(
        new Error(
          "critical libmamba Can't create 'C:\\\\cache\\\\icu\\\\Library\\\\bin\\\\icuin.dll'\n" +
            'error libmamba Error when extracting package'
        ),
        'win32'
      )
    ).toBe(true)
    expect(isWindowsCondaExtractionFailure(new Error('ordinary cache mismatch'), 'win32')).toBe(
      false
    )
    expect(
      isWindowsCondaExtractionFailure(
        new Error("Can't create icuin.dll; Error when extracting package"),
        'linux'
      )
    ).toBe(false)
  })
})
