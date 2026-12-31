import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readPublicReleaseData } from './soma-data.mjs'

const roots: string[] = []
const publishedSha256 = 'e368b32b62339596c7ccbe79e364e35f0be748ba9914d4403f8716d01b8f1080'

const makeSnapshot = (overrides: Record<string, unknown> = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'soma-public-release-'))
  roots.push(root)
  const snapshotPath = join(root, 'public-release.json')
  const snapshot = {
    schema: 'soma-public-release/v1',
    channel: 'stable',
    capturedAt: '2026-10-27T00:00:00.000Z',
    source: {
      baseUrl: 'https://soma.restin.top/app/stable',
      installerUrl: 'https://soma.restin.top/app/stable/releases/1.0.0/Soma-1.0.0-win-x64-setup.exe'
    },
    version: '1.0.0',
    releaseDate: '2026-10-27T00:00:00.000Z',
    installer: {
      file: 'Soma-1.0.0-win-x64-setup.exe',
      bytes: 300655950,
      sha256: publishedSha256
    },
    signature: { authenticode: 'NotSigned', timestamped: false },
    releaseEligible: false,
    blockers: ['PUBLIC_RELEASE_NOT_ELIGIBLE', 'WINDOWS_INSTALLER_UNSIGNED'],
    ...overrides
  }
  writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`)
  return { root, snapshotPath }
}

describe('website public release snapshot', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  })

  it('uses the published installer even when dist contains a newer candidate', () => {
    const { root, snapshotPath } = makeSnapshot()
    mkdirSync(join(root, 'dist'), { recursive: true })
    writeFileSync(join(root, 'dist', 'Soma-1.0.0-win-x64-setup.exe'), 'unpublished candidate')

    const release = readPublicReleaseData(snapshotPath)

    expect(release.installer).toEqual({
      file: 'Soma-1.0.0-win-x64-setup.exe',
      bytes: 300655950,
      sha256: publishedSha256
    })
    expect(release.installer.sha256).not.toBe('unpublished candidate')
    expect(release.releaseEligible).toBe(false)
  })

  it('rejects an installer name that could escape the download directory', () => {
    const { snapshotPath } = makeSnapshot({
      installer: {
        file: '../Soma-1.0.0-win-x64-setup.exe',
        bytes: 300655950,
        sha256: publishedSha256
      }
    })

    expect(() => readPublicReleaseData(snapshotPath)).toThrow(/file name/)
  })

  it('rejects a non-SHA-256 installer digest', () => {
    const { snapshotPath } = makeSnapshot({
      installer: {
        file: 'Soma-1.0.0-win-x64-setup.exe',
        bytes: 300655950,
        sha256: 'not-a-digest'
      }
    })

    expect(() => readPublicReleaseData(snapshotPath)).toThrow(/SHA-256/)
  })

  it('keeps the unsigned signature visible after the risk is accepted', () => {
    const { snapshotPath } = makeSnapshot({
      signature: { authenticode: 'NotSigned', timestamped: false, signatureRiskAccepted: true },
      blockers: ['PUBLIC_RELEASE_NOT_ELIGIBLE']
    })

    const release = readPublicReleaseData(snapshotPath)

    expect(release.blockers).not.toContain('WINDOWS_INSTALLER_UNSIGNED')
    expect(release.signature).toEqual({
      authenticode: 'NotSigned',
      timestamped: false,
      signatureRiskAccepted: true,
      platforms: null
    })
  })

  it('reads the multi-platform v2 snapshot without collapsing macOS and Windows', () => {
    const { snapshotPath } = makeSnapshot({
      schema: 'soma-public-release/v2',
      downloads: {
        'win-x64': {
          label: 'Windows 10 19041+ / 11 x64 · Win11 ARM64 模拟运行',
          file: 'Soma-1.0.0-win-x64-setup.exe',
          bytes: 300655950,
          sha256: publishedSha256,
          url: 'https://soma.restin.top/app/stable/releases/1.0.0/0123456789abcdef/Soma-1.0.0-win-x64-setup.exe'
        },
        'mac-arm64': {
          label: 'macOS 12+ · Apple 芯片',
          file: 'Soma-1.0.0-mac-arm64.dmg',
          bytes: 200000000,
          sha256: 'a'.repeat(64),
          url: 'https://soma.restin.top/app/stable/releases/1.0.0/Soma-1.0.0-mac-arm64.dmg'
        },
        'mac-x64': {
          label: 'macOS 12+ · Intel',
          file: 'Soma-1.0.0-mac-x64.dmg',
          bytes: 210000000,
          sha256: 'b'.repeat(64),
          url: 'https://soma.restin.top/app/stable/releases/1.0.0/Soma-1.0.0-mac-x64.dmg'
        }
      }
    })

    const release = readPublicReleaseData(snapshotPath)

    expect(Object.keys(release.downloads)).toEqual(['win-x64', 'mac-arm64', 'mac-x64'])
    expect(release.installer?.file).toBe('Soma-1.0.0-win-x64-setup.exe')
    expect(release.downloads['mac-arm64'].bytes).toBe(200000000)
  })
})
