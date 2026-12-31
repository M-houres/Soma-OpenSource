import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { load } from 'js-yaml'
import { stageStableBundle } from './stage-stable-bundle.mjs'

const roots: string[] = []

const root = () => {
  const value = mkdtempSync(join(tmpdir(), 'soma-stable-bundle-'))
  roots.push(value)
  return value
}

const feedEntry = (path: string) => {
  const bytes = readFileSync(path)
  return {
    url: path.split(/[\\/]/u).pop(),
    sha512: createHash('sha512').update(bytes).digest('base64'),
    size: statSync(path).size
  }
}

const writeFeed = (
  directory: string,
  version: string,
  name: string,
  entry: ReturnType<typeof feedEntry>
) => {
  writeFileSync(
    join(directory, name),
    JSON.stringify({ version, files: [entry], path: entry.url, sha512: entry.sha512 })
  )
}

describe('stageStableBundle', () => {
  afterEach(() => {
    for (const value of roots.splice(0)) rmSync(value, { recursive: true, force: true })
  })

  it('stages Windows, both macOS architectures, and a merged latest-mac.yml', () => {
    const directory = root()
    const artifacts = join(directory, 'artifacts')
    const output = join(directory, 'output')
    mkdirSync(artifacts)
    const version = '1.2.3'
    const names = [
      `Soma-${version}-win-x64-setup.exe`,
      `Soma-${version}-win-x64-setup.exe.blockmap`,
      `Soma-${version}-mac-arm64.dmg`,
      `Soma-${version}-mac-arm64.zip`,
      `Soma-${version}-mac-x64.dmg`,
      `Soma-${version}-mac-x64.zip`
    ]
    for (const name of names) writeFileSync(join(artifacts, name), `bytes:${name}`)
    writeFeed(artifacts, version, 'latest.yml', feedEntry(join(artifacts, names[0])))
    writeFeed(artifacts, version, 'arm64-mac.yml', feedEntry(join(artifacts, names[3])))
    writeFeed(artifacts, version, 'x64-mac.yml', feedEntry(join(artifacts, names[5])))

    stageStableBundle({
      artifacts,
      output,
      version,
      platforms: ['win-x64', 'mac-arm64', 'mac-x64'],
      cdnBase: 'https://soma.restin.top',
      prefix: 'app/stable',
      releaseDate: '2026-12-01T00:00:00.000Z'
    })

    const manifest = JSON.parse(readFileSync(join(output, 'version.json'), 'utf8'))
    expect(Object.keys(manifest.downloads).sort()).toEqual(['mac-arm64', 'mac-x64', 'win-x64'])
    expect(manifest.downloads['win-x64'].url).toMatch(
      new RegExp(`/releases/${version}/[a-f0-9]{16}/Soma-${version}-win-x64-setup\\.exe$`)
    )
    expect(manifest.downloads['mac-arm64'].url).toBe(
      `https://soma.restin.top/app/stable/releases/${version}/Soma-${version}-mac-arm64.dmg`
    )
    const macFeed = load(readFileSync(join(output, 'latest-mac.yml'), 'utf8')) as {
      files: Array<{ url: string }>
    }
    expect(macFeed.files.map((file) => file.url)).toEqual([
      `releases/${version}/Soma-${version}-mac-arm64.zip`,
      `releases/${version}/Soma-${version}-mac-x64.zip`
    ])
    const sums = readFileSync(join(output, 'SHA256SUMS.txt'), 'utf8')
    expect(sums).toContain(`  Soma-${version}-mac-arm64.dmg`)
    expect(sums).toContain(`  Soma-${version}-mac-x64.zip`)
    expect(sums).toContain('  latest-mac.yml')
    expect(sums).toContain('  version.json')
  })

  it('rejects a single macOS architecture instead of publishing a misleading feed', () => {
    const directory = root()
    const artifacts = join(directory, 'artifacts')
    mkdirSync(artifacts)
    writeFileSync(join(artifacts, 'Soma-1.2.3-mac-arm64.dmg'), 'dmg')
    writeFileSync(join(artifacts, 'Soma-1.2.3-mac-arm64.zip'), 'zip')

    expect(() =>
      stageStableBundle({
        artifacts,
        output: join(directory, 'output'),
        version: '1.2.3',
        platforms: ['mac-arm64'],
        cdnBase: 'https://soma.restin.top',
        prefix: 'app/stable'
      })
    ).toThrow(/must ship together/)
  })

  it('does not leak stale macOS feeds into a Windows-only bundle', () => {
    const directory = root()
    const artifacts = join(directory, 'artifacts')
    const output = join(directory, 'output')
    mkdirSync(artifacts)
    const version = '1.2.3'
    for (const name of [
      `Soma-${version}-win-x64-setup.exe`,
      `Soma-${version}-win-x64-setup.exe.blockmap`,
      `Soma-${version}-mac-arm64.zip`,
      `Soma-${version}-mac-x64.zip`
    ]) {
      writeFileSync(join(artifacts, name), `bytes:${name}`)
    }
    writeFeed(
      artifacts,
      version,
      'latest.yml',
      feedEntry(join(artifacts, `Soma-${version}-win-x64-setup.exe`))
    )
    writeFeed(
      artifacts,
      version,
      'arm64-mac.yml',
      feedEntry(join(artifacts, `Soma-${version}-mac-arm64.zip`))
    )
    writeFeed(
      artifacts,
      version,
      'x64-mac.yml',
      feedEntry(join(artifacts, `Soma-${version}-mac-x64.zip`))
    )

    stageStableBundle({
      artifacts,
      output,
      version,
      platforms: ['win-x64'],
      cdnBase: 'https://soma.restin.top',
      prefix: 'app/stable',
      releaseDate: '2026-12-01T00:00:00.000Z'
    })

    const manifest = JSON.parse(readFileSync(join(output, 'version.json'), 'utf8'))
    expect(Object.keys(manifest.downloads)).toEqual(['win-x64'])
    expect(() => readFileSync(join(output, 'latest-mac.yml'))).toThrow()
  })
})
