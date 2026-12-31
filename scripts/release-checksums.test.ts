import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { writeReleaseChecksumManifest } from './release-checksums.mjs'

const roots: string[] = []
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('release checksum manifest', () => {
  it('binds all release inputs and ignores missing optional reports', () => {
    const root = mkdtempSync(join(tmpdir(), 'soma-release-checksums-'))
    roots.push(root)
    writeFileSync(join(root, 'installer.exe'), 'installer')
    writeFileSync(join(root, 'latest.yml'), 'feed')
    writeFileSync(join(root, 'version.json'), 'version')

    const names = writeReleaseChecksumManifest({
      directory: root,
      requiredFiles: ['installer.exe', 'latest.yml', 'version.json'],
      optionalFiles: ['windows-authenticode.json']
    })

    expect(names).toEqual(['installer.exe', 'latest.yml', 'version.json'])
    expect(readFileSync(join(root, 'SHA256SUMS.txt'), 'utf8')).toBe(
      [
        `${sha256('installer')}  installer.exe`,
        `${sha256('feed')}  latest.yml`,
        `${sha256('version')}  version.json`,
        ''
      ].join('\n')
    )
  })

  it('rejects missing required inputs and self-referential generated files', () => {
    const root = mkdtempSync(join(tmpdir(), 'soma-release-checksums-'))
    roots.push(root)
    writeFileSync(join(root, 'installer.exe'), 'installer')

    expect(() =>
      writeReleaseChecksumManifest({
        directory: root,
        requiredFiles: ['installer.exe', 'version.json']
      })
    ).toThrow(/Missing release checksum input/u)

    writeFileSync(join(root, 'release-ledger.json'), '{}')
    expect(() =>
      writeReleaseChecksumManifest({
        directory: root,
        requiredFiles: ['installer.exe', 'release-ledger.json']
      })
    ).toThrow(/generated release metadata/u)
  })
})
