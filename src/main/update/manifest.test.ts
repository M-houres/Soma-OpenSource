import { describe, expect, it, vi } from 'vitest'

import { fetchManifest, manifestRequestUrl, parseManifest } from './manifest'

const valid = {
  version: '0.3.0',
  releaseDate: '2026-07-13',
  notes: 'n',
  localizedNotes: {
    'zh-Hans': '更新说明'
  },
  downloads: { 'mac-arm64': { url: 'https://cdn/a.dmg', size: 1, sha256: 'a'.repeat(64) } }
}

describe('parseManifest', () => {
  it('retains both Linux ARM64 installer entries from the published manifest', () => {
    const downloads = {
      'linux-arm64-appimage': {
        url: 'https://cdn/app-linux-arm64.AppImage',
        size: 20,
        sha256: 'a'.repeat(64)
      },
      'linux-arm64-deb': { url: 'https://cdn/app_arm64.deb', size: 10, sha256: 'b'.repeat(64) }
    }
    expect(parseManifest({ ...valid, downloads }).downloads).toEqual(downloads)
  })
  it('accepts a well-formed manifest', () => {
    expect(parseManifest(valid)).toMatchObject({
      version: '0.3.0',
      localizedNotes: {
        'zh-Hans': '更新说明'
      }
    })
  })

  it('accepts release metadata alongside the updater projection', () => {
    expect(
      parseManifest({
        ...valid,
        kind: 'soma-release-manifest',
        releaseId: 'soma-0.3.0-123456789abc',
        release: { commit: 'a'.repeat(40), releaseEligible: false },
        artifacts: { installer: { sha256: 'a'.repeat(64) } },
        content: { catalogRevision: 'b'.repeat(64) }
      })
    ).toMatchObject({ version: '0.3.0', downloads: valid.downloads })
  })
  it('ignores future platforms without weakening known-platform validation', () => {
    const downloads = { ...valid.downloads, 'linux-arm64': null, solaris: { format: 2 } }
    expect(parseManifest({ ...valid, downloads }).downloads).toEqual(valid.downloads)
    expect(parseManifest({ ...valid, downloads: { solaris: null } }).downloads).toEqual({})
    for (const key of [
      'mac-arm64',
      'mac-x64',
      'win-x64',
      'linux-x64-appimage',
      'linux-x64-deb',
      'linux-arm64-appimage',
      'linux-arm64-deb'
    ]) {
      for (const invalid of [{ url: 'http://cdn/a' }, { size: 0 }, { sha256: 'bad' }]) {
        expect(() =>
          parseManifest({
            ...valid,
            downloads: { ...downloads, [key]: { ...valid.downloads['mac-arm64'], ...invalid } }
          })
        ).toThrow(`Invalid download entry: ${key}`)
      }
    }
  })

  it('defaults missing releaseDate/notes to empty strings', () => {
    const m = parseManifest({ version: '1.0.0', downloads: {} })
    expect(m.releaseDate).toBe('')
    expect(m.notes).toBe('')
  })
  it('throws on missing version', () => {
    expect(() => parseManifest({ downloads: {} })).toThrow()
  })
  it('throws on a malformed download entry', () => {
    expect(() =>
      parseManifest({ version: '1.0.0', downloads: { 'mac-arm64': { url: 1 } } })
    ).toThrow()
  })
  it('ignores unsupported localized notes without dropping supported locales', () => {
    const manifest = parseManifest({
      version: '1.0.0',
      downloads: {},
      localizedNotes: { 'zh-Hans': '更新说明', it: 'Novità' }
    })

    expect(manifest.localizedNotes).toEqual({ 'zh-Hans': '更新说明' })
  })

  it('throws on malformed supported localized release notes', () => {
    expect(() =>
      parseManifest({ version: '1.0.0', downloads: {}, localizedNotes: { 'zh-Hans': '' } })
    ).toThrow(/zh-Hans/)
  })

  it.each([
    ['an empty version', { ...valid, version: '' }],
    ['a partial numeric version', { ...valid, version: '1.2.3broken' }],
    ['an array downloads value', { ...valid, downloads: [] }],
    [
      'a relative download URL',
      {
        ...valid,
        downloads: { 'mac-arm64': { ...valid.downloads['mac-arm64'], url: '/installer.dmg' } }
      }
    ],
    [
      'an HTTP download URL',
      {
        ...valid,
        downloads: {
          'mac-arm64': { ...valid.downloads['mac-arm64'], url: 'http://cdn/installer.dmg' }
        }
      }
    ],
    [
      'a non-positive download size',
      {
        ...valid,
        downloads: { 'mac-arm64': { ...valid.downloads['mac-arm64'], size: 0 } }
      }
    ],
    [
      'a negative download size',
      {
        ...valid,
        downloads: { 'mac-arm64': { ...valid.downloads['mac-arm64'], size: -1 } }
      }
    ],
    [
      'a NaN download size',
      {
        ...valid,
        downloads: { 'mac-arm64': { ...valid.downloads['mac-arm64'], size: Number.NaN } }
      }
    ],
    [
      'a non-finite download size',
      {
        ...valid,
        downloads: {
          'mac-arm64': { ...valid.downloads['mac-arm64'], size: Number.POSITIVE_INFINITY }
        }
      }
    ],
    [
      'a non-integer download size',
      {
        ...valid,
        downloads: { 'mac-arm64': { ...valid.downloads['mac-arm64'], size: 1.5 } }
      }
    ],
    [
      'an unsafe download size',
      {
        ...valid,
        downloads: {
          'mac-arm64': { ...valid.downloads['mac-arm64'], size: Number.MAX_SAFE_INTEGER + 1 }
        }
      }
    ],
    [
      'a malformed SHA-256',
      {
        ...valid,
        downloads: { 'mac-arm64': { ...valid.downloads['mac-arm64'], sha256: 'not-a-sha256' } }
      }
    ]
  ])('rejects %s', (_label, manifest) => {
    expect(() => parseManifest(manifest)).toThrow()
  })
})

describe('fetchManifest', () => {
  it('fetches and parses', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(valid), { status: 200 }))
    const m = await fetchManifest('https://cdn/version.json', fetchImpl as unknown as typeof fetch)
    expect(m.version).toBe('0.3.0')
    expect(fetchImpl).toHaveBeenCalledWith('https://cdn/version.json', expect.any(Object))
  })

  it('opts into a per-request cache key for the mutable stable channel', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(valid), { status: 200 }))
    await fetchManifest('https://cdn/version.json', fetchImpl as unknown as typeof fetch, {
      cacheBust: true
    })
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/cdn\/version\.json\?_soma_cache=/u),
      expect.any(Object)
    )
  })

  it('adds a unique cache key so an immutable edge response cannot pin release metadata', () => {
    expect(manifestRequestUrl('https://cdn/release-manifest.json', 1_700_000_000_000)).toBe(
      'https://cdn/release-manifest.json?_soma_cache=loyw3v28'
    )
    expect(manifestRequestUrl('https://cdn/release.json?channel=stable', 1_700_000_000_000)).toBe(
      'https://cdn/release.json?channel=stable&_soma_cache=loyw3v28'
    )
    expect(manifestRequestUrl('not-a-url', 1)).toBe('not-a-url')
  })
  it('throws on a non-ok response', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 500 })
    await expect(
      fetchManifest('https://cdn/version.json', fetchImpl as unknown as typeof fetch)
    ).rejects.toThrow()
  })

  it('aborts a manifest request at its independent deadline', async () => {
    const controller = new AbortController()
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
    const fetchImpl = vi.fn((_url: unknown, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
      })
    }) as unknown as typeof fetch

    try {
      const pending = fetchManifest('https://cdn/version.json', fetchImpl)
      controller.abort(new DOMException('manifest deadline', 'TimeoutError'))
      const outcome = await Promise.race([
        pending.then(
          () => 'resolved',
          () => 'rejected'
        ),
        new Promise<string>((resolve) => setTimeout(() => resolve('pending'), 0))
      ])

      expect(timeout).toHaveBeenCalledWith(15_000)
      expect(outcome).toBe('rejected')
    } finally {
      timeout.mockRestore()
    }
  })

  it('rejects a manifest response whose streamed body exceeds the byte ceiling', async () => {
    const oversized = JSON.stringify({ ...valid, notes: 'x'.repeat(300_000) })
    const fetchImpl = vi.fn().mockResolvedValue(new Response(oversized, { status: 200 }))

    await expect(
      fetchManifest('https://cdn/version.json', fetchImpl as unknown as typeof fetch)
    ).rejects.toThrow(/manifest.*bytes/i)
  })
})
