import { win32 } from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const fsMocks = vi.hoisted(() => {
  const native = vi.fn((path: string) => path)
  const realpathSync = Object.assign(
    vi.fn((path: string) => path),
    { native }
  )
  return {
    existsSync: vi.fn(() => false),
    lstatSync: vi.fn(() => {
      throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    }),
    mkdirSync: vi.fn(),
    readFileSync: vi.fn(),
    readdirSync: vi.fn(() => []),
    realpathSync,
    rmdirSync: vi.fn(),
    rmSync: vi.fn(),
    writeFileSync: vi.fn()
  }
})

vi.mock('node:fs', () => fsMocks)

import { DEFAULT_MAX_CACHE_RELATIVE_PATH } from './bundle-manifest'
import { selectMicromambaCache, type MicromambaCacheDeps } from './micromamba-cache'

describe('Windows micromamba cache preparation', () => {
  beforeEach(() => {
    fsMocks.existsSync.mockReset().mockReturnValue(false)
    fsMocks.lstatSync.mockReset().mockImplementation(() => {
      throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    })
    fsMocks.mkdirSync.mockReset()
    fsMocks.readFileSync.mockReset()
    fsMocks.readdirSync.mockReset().mockReturnValue([])
    fsMocks.realpathSync.mockReset().mockImplementation((path: string) => path)
    fsMocks.realpathSync.native.mockReset().mockImplementation((path: string) => path)
    fsMocks.rmdirSync.mockReset()
    fsMocks.rmSync.mockReset()
    fsMocks.writeFileSync.mockReset()
  })

  it('hardens a newly created candidate before verifying its ownership and permissions', () => {
    const hardenOwnership = vi.fn()
    const verifyOwnership = vi.fn(() => hardenOwnership.mock.calls.length > 0)
    const deps = {
      platform: 'win32',
      env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
      canonicalize: (path: string) => win32.normalize(path),
      hardenOwnership,
      verifyOwnership
    } as MicromambaCacheDeps

    const cache = selectMicromambaCache(
      'D:\\OpenScience\\runtime',
      DEFAULT_MAX_CACHE_RELATIVE_PATH,
      deps
    )

    expect(cache.path).toMatch(/^D:\\Open-ScienceTmp\\m-[0-9a-hjkmnp-tv-z]{8}$/)
    expect(hardenOwnership).toHaveBeenCalledTimes(2)
    expect(hardenOwnership).toHaveBeenNthCalledWith(1, 'D:\\Open-ScienceTmp')
    expect(hardenOwnership).toHaveBeenNthCalledWith(2, cache.path)
    expect(hardenOwnership.mock.invocationCallOrder[0]).toBeLessThan(
      fsMocks.writeFileSync.mock.invocationCallOrder[0]
    )
    expect(hardenOwnership.mock.invocationCallOrder[0]).toBeLessThan(
      verifyOwnership.mock.invocationCallOrder[0]
    )
  })

  it('verifies the shared parent but skips a second ACL read for a securely hardened cache child', () => {
    const hardenOwnership = vi.fn(() => true)
    const verifyOwnership = vi.fn((path: string) => path === 'D:\\Open-ScienceTmp')

    const cache = selectMicromambaCache(
      'D:\\OpenScience\\runtime',
      DEFAULT_MAX_CACHE_RELATIVE_PATH,
      {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership,
        verifyOwnership
      }
    )

    expect(cache.path).toMatch(/^D:\\Open-ScienceTmp\\m-[0-9a-hjkmnp-tv-z]{8}$/)
    expect(hardenOwnership).toHaveBeenCalledTimes(2)
    expect(verifyOwnership).toHaveBeenCalledOnce()
    expect(verifyOwnership).toHaveBeenCalledWith('D:\\Open-ScienceTmp', 'alice')
  })

  it('removes newly created candidates when ACL hardening fails', () => {
    const hardenOwnership = vi.fn(() => {
      throw new Error('Set-Acl denied')
    })

    expect(() =>
      selectMicromambaCache('D:\\OpenScience\\runtime', DEFAULT_MAX_CACHE_RELATIVE_PATH, {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership,
        verifyOwnership: () => true
      })
    ).toThrow(/temporary parent ACL could not be hardened \(Set-Acl denied\)/)

    expect(hardenOwnership).toHaveBeenCalledTimes(2)
    expect(fsMocks.rmdirSync).toHaveBeenCalledWith('D:\\Open-ScienceTmp')
    expect(fsMocks.rmdirSync).toHaveBeenCalledWith('C:\\Users\\alice\\os-tmp')
    expect(fsMocks.rmSync).not.toHaveBeenCalledWith(
      expect.stringMatching(/(?:Open-ScienceTmp|os-tmp)$/),
      expect.objectContaining({ recursive: true })
    )
  })

  it('never recursively removes a newly created shared parent after a sibling appears', () => {
    const hardenOwnership = vi
      .fn<() => boolean>()
      .mockReturnValueOnce(true)
      .mockImplementationOnce(() => {
        throw new Error('child ACL denied')
      })
      .mockReturnValue(true)
    fsMocks.readFileSync.mockReturnValue(
      JSON.stringify({
        schema: 1,
        kind: 'micromamba-working-cache-parent',
        userIdentity: 'alice'
      })
    )
    fsMocks.readdirSync.mockReturnValue([
      '.open-science-temp.json' as never,
      'm-concurrent' as never
    ])

    expect(() =>
      selectMicromambaCache('D:\\OpenScience\\runtime', DEFAULT_MAX_CACHE_RELATIVE_PATH, {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership,
        verifyOwnership: () => true
      })
    ).not.toThrow()

    expect(fsMocks.rmSync).toHaveBeenCalledWith(expect.stringMatching(/^D:\\Open-ScienceTmp\\m-/), {
      recursive: true,
      force: true
    })
    expect(fsMocks.rmSync).not.toHaveBeenCalledWith(
      'D:\\Open-ScienceTmp',
      expect.objectContaining({ recursive: true })
    )
    expect(fsMocks.rmdirSync).not.toHaveBeenCalledWith('D:\\Open-ScienceTmp')
  })

  it('does not harden or take over an existing marked candidate', () => {
    const directory = {
      isDirectory: () => true,
      isSymbolicLink: () => false
    } as never
    fsMocks.lstatSync.mockImplementationOnce(() => directory)
    fsMocks.lstatSync.mockImplementationOnce(() => directory)
    fsMocks.readFileSync.mockImplementationOnce(() =>
      JSON.stringify({
        schema: 1,
        kind: 'micromamba-working-cache-parent',
        userIdentity: 'alice'
      })
    )
    fsMocks.readFileSync.mockImplementationOnce(() =>
      JSON.stringify({
        schema: 1,
        canonicalRoot: 'd:\\openscience\\runtime',
        userIdentity: 'alice'
      })
    )
    const hardenOwnership = vi.fn()

    const cache = selectMicromambaCache(
      'D:\\OpenScience\\runtime',
      DEFAULT_MAX_CACHE_RELATIVE_PATH,
      {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership,
        verifyOwnership: () => true
      }
    )

    expect(cache.path).toMatch(/^D:\\Open-ScienceTmp\\m-/)
    expect(hardenOwnership).not.toHaveBeenCalled()
  })

  it('adopts a trusted unmarked legacy parent before preparing its cache child', () => {
    const directory = {
      isDirectory: () => true,
      isSymbolicLink: () => false
    } as never
    fsMocks.lstatSync.mockImplementationOnce(() => directory)
    fsMocks.lstatSync.mockImplementationOnce(() => directory)
    fsMocks.readFileSync.mockImplementationOnce(() => {
      throw Object.assign(new Error('missing marker'), { code: 'ENOENT' })
    })
    fsMocks.readFileSync.mockImplementationOnce(() =>
      JSON.stringify({
        schema: 1,
        canonicalRoot: 'd:\\openscience\\runtime',
        userIdentity: 'alice'
      })
    )
    const hardenOwnership = vi.fn()
    const verifyOwnership = vi.fn(() => true)

    const cache = selectMicromambaCache(
      'D:\\OpenScience\\runtime',
      DEFAULT_MAX_CACHE_RELATIVE_PATH,
      {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership,
        verifyOwnership
      }
    )

    expect(cache.path).toMatch(/^D:\\Open-ScienceTmp\\m-/)
    expect(hardenOwnership).toHaveBeenNthCalledWith(1, 'D:\\Open-ScienceTmp')
    expect(fsMocks.writeFileSync).toHaveBeenCalledWith(
      'D:\\Open-ScienceTmp\\.open-science-temp.json',
      expect.stringContaining('micromamba-working-cache-parent'),
      expect.objectContaining({ flag: 'wx' })
    )
  })

  it('does not adopt an unmarked legacy parent whose ACL is not trusted', () => {
    const directory = {
      isDirectory: () => true,
      isSymbolicLink: () => false
    } as never
    fsMocks.lstatSync.mockImplementation(() => directory)
    fsMocks.readFileSync.mockImplementation(() => {
      throw Object.assign(new Error('missing marker'), { code: 'ENOENT' })
    })
    fsMocks.readdirSync.mockReturnValue(['foreign-entry'] as never)
    const verifyOwnership = vi.fn(() => false)

    expect(() =>
      selectMicromambaCache('D:\\OpenScience\\runtime', DEFAULT_MAX_CACHE_RELATIVE_PATH, {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership: vi.fn(),
        verifyOwnership
      })
    ).toThrow(/marker is missing and its permissions are not trusted/i)

    expect(fsMocks.writeFileSync).not.toHaveBeenCalledWith(
      'D:\\Open-ScienceTmp\\.open-science-temp.json',
      expect.anything(),
      expect.anything()
    )
  })

  it('hardens and claims an empty untrusted legacy parent left behind by security software', () => {
    const directory = {
      isDirectory: () => true,
      isSymbolicLink: () => false
    } as never
    fsMocks.lstatSync.mockImplementationOnce(() => directory)
    fsMocks.readFileSync.mockImplementationOnce(() => {
      throw Object.assign(new Error('missing marker'), { code: 'ENOENT' })
    })
    const hardenOwnership = vi.fn()
    const verifyOwnership = vi.fn(() => hardenOwnership.mock.calls.length > 0)

    const cache = selectMicromambaCache(
      'D:\\OpenScience\\runtime',
      DEFAULT_MAX_CACHE_RELATIVE_PATH,
      {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership,
        verifyOwnership
      }
    )

    expect(cache.path).toMatch(/^D:\\Open-ScienceTmp\\m-/)
    expect(hardenOwnership).toHaveBeenNthCalledWith(1, 'D:\\Open-ScienceTmp')
    expect(fsMocks.writeFileSync).toHaveBeenCalledWith(
      'D:\\Open-ScienceTmp\\.open-science-temp.json',
      expect.stringContaining('micromamba-working-cache-parent'),
      expect.objectContaining({ flag: 'wx' })
    )
  })

  it('rejects both an untrusted primary parent and an untrusted per-user fallback', () => {
    fsMocks.lstatSync.mockImplementationOnce(
      () =>
        ({
          isDirectory: () => true,
          isSymbolicLink: () => false
        }) as never
    )
    fsMocks.readFileSync.mockImplementationOnce(() =>
      JSON.stringify({
        schema: 1,
        kind: 'micromamba-working-cache-parent',
        userIdentity: 'alice'
      })
    )
    const hardenOwnership = vi.fn(() => true)
    const verifyOwnership = vi.fn(() => false)

    expect(() =>
      selectMicromambaCache('D:\\OpenScience\\runtime', DEFAULT_MAX_CACHE_RELATIVE_PATH, {
        platform: 'win32',
        exists: () => false,
        env: { USERNAME: 'alice', USERPROFILE: 'C:\\Users\\alice' },
        canonicalize: (path) => win32.normalize(path),
        hardenOwnership,
        verifyOwnership
      })
    ).toThrow(/temporary parent ownership or permissions are not trusted/i)

    // Both candidates already existed, so neither parent is removed during fail-closed rejection.
    expect(verifyOwnership).toHaveBeenCalledTimes(2)
    expect(hardenOwnership).toHaveBeenCalledOnce()
    expect(hardenOwnership).toHaveBeenCalledWith('C:\\Users\\alice\\os-tmp')
  })
})
