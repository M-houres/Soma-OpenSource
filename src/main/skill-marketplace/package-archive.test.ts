import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { marketplaceContentDigest, type MarketplacePackage } from './package'
import { FileMarketplacePackageArchive } from './package-archive'

const hash = (character: string): string => character.repeat(64)
const pkg = (version: string, body = `Body ${version}`): MarketplacePackage => {
  const files = [
    { relativePath: 'SKILL.md', content: Buffer.from(`# Test Skill\n\n${body}\n`) },
    { relativePath: 'references/note.txt', content: Buffer.from(`Note ${version}`) }
  ]
  return {
    files,
    receipt: {
      marketplace: 'openscience-skills',
      id: 'test-skill',
      version,
      snapshotId: hash('a'),
      revision: hash('b'),
      descriptorSha256: hash('c'),
      artifactSha256: hash('d'),
      contentSha256: marketplaceContentDigest(files)
    }
  }
}

const directories: string[] = []
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

describe('Marketplace package archive', () => {
  it('round-trips verified package bytes and exposes only lower previous versions', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-marketplace-packages-'))
    directories.push(directory)
    const archive = new FileMarketplacePackageArchive(directory)
    await archive.save(pkg('1.0.0'))
    await archive.save(pkg('1.1.0'))

    const restored = await archive.read('test-skill', '1.0.0')
    expect(restored?.receipt).toMatchObject({ id: 'test-skill', version: '1.0.0' })
    expect(restored?.files.map((file) => file.relativePath)).toEqual([
      'SKILL.md',
      'references/note.txt'
    ])
    expect(await archive.previousVersion('test-skill', '1.1.0')).toBe('1.0.0')
    expect(await archive.previousVersion('test-skill', '1.0.0')).toBeUndefined()
  })

  it('rejects a package whose content no longer matches its receipt before writing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-marketplace-packages-'))
    directories.push(directory)
    const archive = new FileMarketplacePackageArchive(directory)
    const invalid = pkg('1.0.0')
    invalid.files[0].content = Buffer.from('# Changed after verification\n')
    await expect(archive.save(invalid)).rejects.toThrow('content changed')
  })

  it('keeps a bounded version history', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'soma-marketplace-packages-'))
    directories.push(directory)
    const archive = new FileMarketplacePackageArchive(directory)
    for (const version of ['1.0.0', '1.1.0', '1.2.0', '1.3.0'])
      await archive.save(pkg(version))
    expect(await archive.read('test-skill', '1.0.0')).toBeNull()
    expect(await archive.previousVersion('test-skill', '1.3.0')).toBe('1.2.0')
  })
})
