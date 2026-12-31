import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  findMigrationCertification,
  findPackagedProvenance,
  stageReleaseCandidate,
  selectReleaseArtifacts
} from './stage-release-candidate.mjs'

const roots: string[] = []

const fixture = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'soma-release-candidate-'))
  roots.push(root)
  return root
}

type CandidateFixture = { root: string; artifacts: string; output: string }

const candidateFixture = ({
  includeInstaller = true,
  includeFeed = true,
  includeProvenance = true,
  includePackaged = true,
  includeMigration = true
} = {}): CandidateFixture => {
  const root = fixture()
  const artifacts = join(root, 'artifacts')
  mkdirSync(artifacts, { recursive: true })
  if (includeInstaller) {
    writeFileSync(join(artifacts, 'Soma-1.0.1-win-x64-setup.exe'), 'installer')
    writeFileSync(join(artifacts, 'Soma-1.0.1-win-x64-setup.exe.blockmap'), 'blockmap')
  }
  if (includeFeed) writeFileSync(join(artifacts, 'latest.yml'), 'version: 1.0.1')
  writeFileSync(join(artifacts, 'SHA256SUMS.txt'), 'checksums')
  if (includeProvenance) writeFileSync(join(artifacts, 'soma-build-provenance.json'), '{}')
  if (includePackaged) {
    writeFileSync(join(artifacts, 'soma-build-provenance.packaged.json'), '{}')
  }
  if (includeMigration) {
    writeFileSync(join(artifacts, 'database-migration-certification-win.json'), '{}')
  }
  return { root, artifacts, output: join(root, 'output') }
}

const stage = ({
  root,
  artifacts,
  output
}: CandidateFixture): ReturnType<typeof stageReleaseCandidate> =>
  stageReleaseCandidate({
    artifactsDirectory: artifacts,
    outputDirectory: output,
    repoRoot: root,
    version: '1.0.1',
    previousVersion: '1.0.0',
    cdnBase: 'https://soma.restin.top',
    prefix: 'app/stable'
  })

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('release candidate staging', () => {
  it('selects installers, feeds and the detached checksum manifest only', () => {
    expect(
      selectReleaseArtifacts([
        'Soma-1.0.1-win-x64-setup.exe',
        'Soma-1.0.1-win-x64-setup.exe.blockmap',
        'Soma-1.0.1-mac-arm64.dmg',
        'Soma-1.0.1-linux-x64.AppImage',
        'latest.yml',
        'latest-mac.yml',
        'SHA256SUMS.txt',
        'version.json',
        'release-manifest.json',
        'release-manifest.json.sha256',
        'certification-win.json',
        'soma-build-provenance.json'
      ])
    ).toEqual([
      'SHA256SUMS.txt',
      'Soma-1.0.1-linux-x64.AppImage',
      'Soma-1.0.1-mac-arm64.dmg',
      'Soma-1.0.1-win-x64-setup.exe',
      'Soma-1.0.1-win-x64-setup.exe.blockmap',
      'latest-mac.yml',
      'latest.yml'
    ])
  })

  it('finds the packaged provenance and Windows migration certification in merged artifacts', () => {
    const root = fixture()
    mkdirSync(join(root, 'win-unpacked', 'resources'), { recursive: true })
    writeFileSync(join(root, 'win-unpacked', 'resources', 'soma-build-provenance.json'), '{}')
    writeFileSync(join(root, 'database-migration-certification-win.json'), '{}')

    expect(findPackagedProvenance(root)).toBe(
      join(root, 'win-unpacked', 'resources', 'soma-build-provenance.json')
    )
    expect(findMigrationCertification(root)).toBe(
      join(root, 'database-migration-certification-win.json')
    )
  })

  it('prefers the Windows x64 certification used by package smoke', () => {
    const root = fixture()
    writeFileSync(join(root, 'database-migration-certification-win.json'), '{}')
    writeFileSync(join(root, 'database-migration-certification-windows-x64.json'), '{}')

    expect(findMigrationCertification(root)).toBe(
      join(root, 'database-migration-certification-windows-x64.json')
    )
  })

  it('never substitutes another platform certification for Windows', () => {
    const root = fixture()
    writeFileSync(join(root, 'database-migration-certification-macos-arm64.json'), '{}')

    expect(findMigrationCertification(root)).toBeNull()
  })

  it('prefers the explicitly flattened provenance copy', () => {
    const root = fixture()
    writeFileSync(join(root, 'soma-build-provenance.packaged.json'), '{}')
    mkdirSync(join(root, 'win-unpacked', 'resources'), { recursive: true })
    writeFileSync(join(root, 'win-unpacked', 'resources', 'soma-build-provenance.json'), '{}')

    expect(findPackagedProvenance(root)).toBe(join(root, 'soma-build-provenance.packaged.json'))
  })

  it.each([
    [
      'installer',
      { includeInstaller: false },
      /Missing release artifact: Soma-1\.0\.1-win-x64-setup\.exe/
    ],
    ['update feed', { includeFeed: false }, /Missing release artifact: latest\.yml/],
    ['build provenance', { includeProvenance: false }, /Missing Windows build provenance/],
    [
      'packaged provenance',
      { includePackaged: false },
      /Missing packaged Windows build provenance/
    ],
    [
      'migration certification',
      { includeMigration: false },
      /Missing database migration certification/
    ]
  ])('fails closed when %s is missing', (_label, options, expected) => {
    expect(() => stage(candidateFixture(options))).toThrow(expected)
  })
})
