import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { prepareSomaCandidate } from './prepare-soma-candidate.mjs'
import { writeBuildProvenance } from './stage-build-provenance.mjs'

const roots: string[] = []

const sha256 = (value: Buffer) => createHash('sha256').update(value).digest('hex')
const sha512 = (value: Buffer) => createHash('sha512').update(value).digest('base64')
const git = (root: string, args: string[]) =>
  execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()

const makeRepo = () => {
  const root = mkdtempSync(join(tmpdir(), 'soma-candidate-'))
  roots.push(root)
  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify(
      {
        name: 'soma',
        productName: 'Soma',
        version: '1.0.0',
        devDependencies: { electron: '43.8.3', 'electron-builder': '26.0.12' }
      },
      null,
      2
    )}\n`
  )
  writeFileSync(join(root, 'package-lock.json'), '{}\n')
  writeFileSync(join(root, '.gitignore'), 'dist/\nout/\n')
  git(root, ['init', '-q'])
  git(root, ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'add', '.'])
  git(root, [
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.test',
    'commit',
    '-q',
    '-m',
    'init'
  ])
  return root
}

const prepare = (root: string) => {
  const dist = join(root, 'dist')
  const staged = writeBuildProvenance({ repoRoot: root })
  mkdirSync(join(dist, 'win-unpacked', 'resources'), { recursive: true })
  writeFileSync(
    join(dist, 'win-unpacked', 'resources', 'soma-build-provenance.json'),
    readFileSync(staged.target)
  )
  const installer = Buffer.from('installer-bytes')
  const blockmap = Buffer.from('blockmap')
  writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe'), installer)
  writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe.blockmap'), blockmap)
  writeFileSync(
    join(dist, 'latest.yml'),
    `version: 1.0.0\nfiles:\n  - url: Soma-1.0.0-win-x64-setup.exe\n    sha512: ${sha512(installer)}\n    size: ${installer.length}\n`
  )
  const manifest = prepareSomaCandidate({
    distDirectory: dist,
    repoRoot: root,
    version: '1.0.0',
    notesDirectory: join(root, 'release-notes', '1.0.0'),
    releaseDate: '2026-10-24T00:00:00.000Z'
  })
  return { dist, installer, manifest }
}

describe('Soma candidate build provenance', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  })

  it('binds the packaged provenance to the installer and checksum manifest', () => {
    const root = makeRepo()
    const { dist, installer, manifest } = prepare(root)
    const attestation = JSON.parse(readFileSync(join(dist, 'soma-build-provenance.json'), 'utf8'))
    expect(attestation.source.commit).toBe(git(root, ['rev-parse', 'HEAD']))
    expect(attestation.source.dirty).toBe(false)
    expect(attestation.artifacts.installer.sha256).toBe(sha256(installer))
    expect(attestation.artifacts.installer.bytes).toBe(installer.length)
    const checksums = readFileSync(join(dist, 'SHA256SUMS.txt'), 'utf8')
    for (const name of ['soma-build-provenance.json', 'latest.yml', 'version.json']) {
      expect(checksums).toContain(name)
    }
    expect(manifest.downloads['win-x64'].sha256).toBe(sha256(installer))
    const releasePath = `releases/1.0.0/${sha256(installer).slice(0, 16)}/Soma-1.0.0-win-x64-setup.exe`
    expect(manifest.downloads['win-x64'].url.endsWith(releasePath)).toBe(true)
    expect(readFileSync(join(dist, 'latest.yml'), 'utf8')).toContain(releasePath)
  })

  it('rejects a dirty checkout', () => {
    const root = makeRepo()
    const staged = writeBuildProvenance({ repoRoot: root })
    const dist = join(root, 'dist')
    mkdirSync(join(dist, 'win-unpacked', 'resources'), { recursive: true })
    writeFileSync(
      join(dist, 'win-unpacked', 'resources', 'soma-build-provenance.json'),
      readFileSync(staged.target)
    )
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe'), Buffer.from('installer-bytes'))
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe.blockmap'), Buffer.from('blockmap'))
    writeFileSync(join(dist, 'latest.yml'), 'version: 1.0.0\nfiles: []\n')
    writeFileSync(join(root, 'uncommitted.txt'), 'not part of the candidate')
    expect(() =>
      prepareSomaCandidate({
        distDirectory: dist,
        repoRoot: root,
        version: '1.0.0',
        notesDirectory: join(root, 'release-notes', '1.0.0')
      })
    ).toThrow(/dirty worktree/)
  })

  it('allows an explicitly marked internal candidate while preserving dirty provenance', () => {
    const root = makeRepo()
    writeFileSync(join(root, 'uncommitted.txt'), 'internal exception input')
    const staged = writeBuildProvenance({ repoRoot: root })
    const dist = join(root, 'dist')
    mkdirSync(join(dist, 'win-unpacked', 'resources'), { recursive: true })
    writeFileSync(
      join(dist, 'win-unpacked', 'resources', 'soma-build-provenance.json'),
      readFileSync(staged.target)
    )
    const installer = Buffer.from('installer-bytes')
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe'), installer)
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe.blockmap'), Buffer.from('blockmap'))
    writeFileSync(
      join(dist, 'latest.yml'),
      `version: 1.0.0\nfiles:\n  - url: Soma-1.0.0-win-x64-setup.exe\n    sha512: ${sha512(installer)}\n    size: ${installer.length}\n`
    )

    const manifest = prepareSomaCandidate({
      distDirectory: dist,
      repoRoot: root,
      version: '1.0.0',
      notesDirectory: join(root, 'release-notes', '1.0.0'),
      releaseDate: '2026-10-24T00:00:00.000Z',
      allowDirtyInternal: true
    })
    const attestation = JSON.parse(readFileSync(join(dist, 'soma-build-provenance.json'), 'utf8'))
    expect(attestation.source.dirty).toBe(true)
    expect(attestation.source.dirtyEntries).toBe(1)
    expect(manifest.downloads['win-x64'].sha256).toBe(sha256(installer))
  })

  it('rejects a packaged provenance resource that differs from the staged source', () => {
    const root = makeRepo()
    const dist = join(root, 'dist')
    const staged = writeBuildProvenance({ repoRoot: root })
    mkdirSync(join(dist, 'win-unpacked', 'resources'), { recursive: true })
    writeFileSync(join(dist, 'win-unpacked', 'resources', 'soma-build-provenance.json'), '{}\n')
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe'), Buffer.from('installer-bytes'))
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe.blockmap'), Buffer.from('blockmap'))
    writeFileSync(join(dist, 'latest.yml'), 'version: 1.0.0\nfiles: []\n')
    expect(() =>
      prepareSomaCandidate({
        distDirectory: dist,
        repoRoot: root,
        version: '1.0.0',
        notesDirectory: join(root, 'release-notes', '1.0.0')
      })
    ).toThrow(/packaged provenance does not match/)
    expect(staged.provenance.source.commit).toBe(git(root, ['rev-parse', 'HEAD']))
  })

  it('ignores supporting evidence left behind by an earlier build', () => {
    const root = makeRepo()
    const dist = join(root, 'dist')
    const staged = writeBuildProvenance({ repoRoot: root })
    mkdirSync(join(dist, 'win-unpacked', 'resources'), { recursive: true })
    writeFileSync(
      join(dist, 'win-unpacked', 'resources', 'soma-build-provenance.json'),
      readFileSync(staged.target)
    )
    const installer = Buffer.from('installer-bytes')
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe'), installer)
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe.blockmap'), Buffer.from('blockmap'))
    writeFileSync(
      join(dist, 'latest.yml'),
      `version: 1.0.0\nfiles:\n  - url: Soma-1.0.0-win-x64-setup.exe\n    sha512: ${sha512(installer)}\n    size: ${installer.length}\n`
    )
    writeFileSync(
      join(dist, 'windows-authenticode.json'),
      JSON.stringify({
        schemaVersion: 1,
        kind: 'windows-authenticode-verification',
        installer: { bytes: 1, sha256: '0'.repeat(64) }
      })
    )
    writeFileSync(join(dist, 'database-migration-certification.json'), '{}\n')
    const earlierBuild = new Date('2020-01-01T00:00:00.000Z')
    utimesSync(join(dist, 'windows-authenticode.json'), earlierBuild, earlierBuild)
    utimesSync(join(dist, 'database-migration-certification.json'), earlierBuild, earlierBuild)

    prepareSomaCandidate({
      distDirectory: dist,
      repoRoot: root,
      version: '1.0.0',
      notesDirectory: join(root, 'release-notes', '1.0.0'),
      releaseDate: '2026-10-24T00:00:00.000Z'
    })

    const checksums = readFileSync(join(dist, 'SHA256SUMS.txt'), 'utf8')
    expect(checksums).not.toContain('windows-authenticode.json')
    expect(checksums).not.toContain('database-migration-certification.json')
    expect(checksums).toContain('Soma-1.0.0-win-x64-setup.exe')
  })

  it('checksums a signature report that describes this installer', () => {
    const root = makeRepo()
    const dist = join(root, 'dist')
    const staged = writeBuildProvenance({ repoRoot: root })
    mkdirSync(join(dist, 'win-unpacked', 'resources'), { recursive: true })
    writeFileSync(
      join(dist, 'win-unpacked', 'resources', 'soma-build-provenance.json'),
      readFileSync(staged.target)
    )
    const installer = Buffer.from('installer-bytes')
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe'), installer)
    writeFileSync(join(dist, 'Soma-1.0.0-win-x64-setup.exe.blockmap'), Buffer.from('blockmap'))
    writeFileSync(
      join(dist, 'latest.yml'),
      `version: 1.0.0\nfiles:\n  - url: Soma-1.0.0-win-x64-setup.exe\n    sha512: ${sha512(installer)}\n    size: ${installer.length}\n`
    )
    writeFileSync(
      join(dist, 'windows-authenticode.json'),
      JSON.stringify({
        schemaVersion: 1,
        kind: 'windows-authenticode-verification',
        installer: { bytes: installer.length, sha256: sha256(installer) }
      })
    )

    prepareSomaCandidate({
      distDirectory: dist,
      repoRoot: root,
      version: '1.0.0',
      notesDirectory: join(root, 'release-notes', '1.0.0'),
      releaseDate: '2026-10-24T00:00:00.000Z'
    })

    expect(readFileSync(join(dist, 'SHA256SUMS.txt'), 'utf8')).toContain('windows-authenticode.json')
  })
})
