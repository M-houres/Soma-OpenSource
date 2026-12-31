import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { resilientDownload } from '@aipoch/resilient-download'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DownloadNotebookFileRequest } from '../../shared/notebook'
import {
  createValidatedDownloadFetch,
  downloadNotebookFile,
  resolveDestination
} from './file-download'

const lookup = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup }))

const roots: string[] = []

const createRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-file-download-'))
  roots.push(root)
  return root
}

const request = (
  destination = 'raw/dataset.csv',
  overrides: Partial<DownloadNotebookFileRequest> = {}
): DownloadNotebookFileRequest => ({
  sessionId: 'session-1',
  workspaceCwd: '/workspace',
  url: 'https://files.example.org/dataset.csv',
  destination,
  ...overrides
})

const authorize = vi.fn(async (url: URL) => ({
  hostname: url.hostname,
  status: 'alreadyAllowed' as const
}))

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex')

afterEach(async () => {
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  lookup.mockReset()
  lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
  authorize.mockClear()
})

describe('Notebook file download', () => {
  it('downloads through the shared resilient core and returns verified file evidence', async () => {
    const root = await createRoot()
    const body = 'sample,value\nA,1\n'
    const download = vi.fn<typeof resilientDownload>(async (_url, destination, options) => {
      options?.onProgress?.({
        phase: 'downloading',
        transferred: 7,
        total: Buffer.byteLength(body),
        percent: 44,
        bytesPerSecond: 1,
        attempt: 0
      })
      await writeFile(destination, body)
      options?.onProgress?.({
        phase: 'downloading',
        transferred: Buffer.byteLength(body),
        total: Buffer.byteLength(body),
        percent: 100,
        bytesPerSecond: 1,
        attempt: 0
      })
      return destination
    })
    const signal = new AbortController().signal

    const result = await downloadNotebookFile({
      dataRoot: root,
      request: request('raw/dataset.csv', {
        expectedSha256: sha256(body).toUpperCase(),
        expectedSize: Buffer.byteLength(body),
        maxRetries: 3,
        stallTimeoutMs: 12_000
      }),
      authorize,
      signal,
      download
    })

    expect(download).toHaveBeenCalledOnce()
    expect(download).toHaveBeenCalledWith(
      'https://files.example.org/dataset.csv',
      join(root, 'raw', 'dataset.csv'),
      expect.objectContaining({
        replaceExisting: false,
        expectedSha256: sha256(body),
        expectedSize: Buffer.byteLength(body),
        maxRetries: 3,
        stallTimeoutMs: 12_000,
        signal
      })
    )
    expect(await readFile(result.absolutePath, 'utf8')).toBe(body)
    expect(result).toEqual({
      destination: 'raw/dataset.csv',
      absolutePath: join(root, 'raw', 'dataset.csv'),
      finalUrl: 'https://files.example.org/dataset.csv',
      bytes: Buffer.byteLength(body),
      sha256: sha256(body),
      attempts: 1,
      resumed: true,
      networkAccess: 'alreadyAllowed'
    })
  })

  it('does not contact the downloader when network approval is denied', async () => {
    const root = await createRoot()
    const download = vi.fn<typeof resilientDownload>()

    await expect(
      downloadNotebookFile({
        dataRoot: root,
        request: request(),
        authorize: async () => ({
          hostname: 'files.example.org',
          status: 'denied',
          message: 'User denied access.'
        }),
        download
      })
    ).rejects.toMatchObject({ code: 'NETWORK_ACCESS_DENIED' })
    expect(download).not.toHaveBeenCalled()
    expect(existsSync(join(root, 'raw'))).toBe(false)
  })

  it('rejects a hostname that resolves to a non-public address before asking for approval', async () => {
    const root = await createRoot()
    lookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.7', family: 4 }
    ])
    const download = vi.fn<typeof resilientDownload>()

    await expect(
      downloadNotebookFile({
        dataRoot: root,
        request: request(),
        authorize,
        download
      })
    ).rejects.toMatchObject({ code: 'BLOCKED_DESTINATION' })
    expect(authorize).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
    expect(existsSync(join(root, 'raw'))).toBe(false)
  })

  it.each([
    '../outside.csv',
    'raw/../../outside.csv',
    '/absolute.csv',
    'C:\\absolute.csv',
    'raw//file.csv',
    'raw/CON'
  ])('rejects an unsafe destination: %s', (destination) => {
    expect(() => resolveDestination('/data', destination)).toThrow('INVALID_DESTINATION')
  })

  it('rejects a symbolic-link parent that escapes the Notebook data directory', async () => {
    const root = await createRoot()
    const outside = await createRoot()
    const link = join(root, 'escape')
    try {
      await symlink(outside, link, process.platform === 'win32' ? 'junction' : 'dir')
    } catch {
      return
    }
    const download = vi.fn<typeof resilientDownload>()

    await expect(
      downloadNotebookFile({
        dataRoot: root,
        request: request('escape/dataset.csv'),
        authorize,
        download
      })
    ).rejects.toMatchObject({ code: 'INVALID_DESTINATION' })
    expect(download).not.toHaveBeenCalled()
    expect(existsSync(join(outside, 'dataset.csv'))).toBe(false)
  })

  it('refuses to overwrite an existing file', async () => {
    const root = await createRoot()
    await writeFile(join(root, 'existing.csv'), 'keep')
    const download = vi.fn<typeof resilientDownload>()

    await expect(
      downloadNotebookFile({
        dataRoot: root,
        request: request('existing.csv'),
        authorize,
        download
      })
    ).rejects.toMatchObject({ code: 'DESTINATION_EXISTS' })
    expect(await readFile(join(root, 'existing.csv'), 'utf8')).toBe('keep')
    expect(download).not.toHaveBeenCalled()
  })

  it('reports a concurrent finalization collision as DESTINATION_EXISTS', async () => {
    const root = await createRoot()
    const download = vi
      .fn<typeof resilientDownload>()
      .mockRejectedValue(Object.assign(new Error('EEXIST'), { code: 'EEXIST' }))

    await expect(
      downloadNotebookFile({
        dataRoot: root,
        request: request(),
        authorize,
        download
      })
    ).rejects.toMatchObject({ code: 'DESTINATION_EXISTS' })
  })

  it('serializes concurrent downloads that target the same path', async () => {
    const root = await createRoot()
    let release!: () => void
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    let started!: () => void
    const firstStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    const download = vi.fn<typeof resilientDownload>(async (_url, destination) => {
      started()
      await blocked
      await writeFile(destination, 'first writer')
      return destination
    })

    const first = downloadNotebookFile({
      dataRoot: root,
      request: request(),
      authorize,
      download
    })
    await firstStarted
    const second = downloadNotebookFile({
      dataRoot: root,
      request: request(),
      authorize,
      download
    })
    try {
      await new Promise((resolve) => setTimeout(resolve, 25))
      expect(download).toHaveBeenCalledOnce()
    } finally {
      release()
    }
    await expect(first).resolves.toMatchObject({ destination: 'raw/dataset.csv' })
    await expect(second).rejects.toMatchObject({ code: 'DESTINATION_EXISTS' })
    expect(download).toHaveBeenCalledOnce()
  })

  it('rejects a symlinked staging sidecar before opening it', async () => {
    const root = await createRoot()
    const target = join(root, 'raw', 'dataset.csv')
    await mkdir(join(root, 'raw'))
    const outside = await createRoot()
    const victim = join(outside, 'victim.txt')
    await writeFile(victim, 'keep')
    try {
      await symlink(victim, `${target}.part`, 'file')
    } catch {
      return
    }
    const download = vi.fn<typeof resilientDownload>()

    await expect(
      downloadNotebookFile({
        dataRoot: root,
        request: request(),
        authorize,
        download
      })
    ).rejects.toMatchObject({ code: 'INVALID_DESTINATION' })
    expect(download).not.toHaveBeenCalled()
    expect(await readFile(victim, 'utf8')).toBe('keep')
  })

  it.each([
    'http://127.0.0.1/private.csv',
    'http://localhost/private.csv',
    'http://169.254.169.254/latest/meta-data',
    'http://files.example.org:8080/dataset.csv',
    'file:///tmp/dataset.csv'
  ])('blocks a non-public or non-default-port URL: %s', async (url) => {
    const root = await createRoot()
    const download = vi.fn<typeof resilientDownload>()

    await expect(
      downloadNotebookFile({
        dataRoot: root,
        request: request('raw/dataset.csv', { url }),
        authorize,
        download
      })
    ).rejects.toMatchObject({
      code: expect.stringMatching(/^(INVALID_URL|BLOCKED_DESTINATION)$/)
    })
    expect(download).not.toHaveBeenCalled()
  })

  it('validates every redirect target before following it', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://127.0.0.1/private.csv' }
        })
    )
    const state = createValidatedDownloadFetch(
      fetchImpl,
      new URL('https://files.example.org/dataset.csv')
    )

    await expect(state.fetch('https://files.example.org/dataset.csv')).rejects.toMatchObject({
      code: 'BLOCKED_DESTINATION'
    })
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('records the final public URL after a validated redirect', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'https://cdn.example.org/dataset.csv' }
        })
      )
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const state = createValidatedDownloadFetch(
      fetchImpl,
      new URL('https://files.example.org/dataset.csv')
    )

    const response = await state.fetch('https://files.example.org/dataset.csv')

    expect(response.status).toBe(200)
    expect(fetchImpl).toHaveBeenLastCalledWith(
      new URL('https://cdn.example.org/dataset.csv'),
      expect.objectContaining({ redirect: 'manual' })
    )
    expect(state.finalUrl()).toBe('https://cdn.example.org/dataset.csv')
  })

  it('requires a fresh authorization for a redirect to another host', async () => {
    const approve = vi.fn(async (url: URL) => ({
      hostname: url.hostname,
      status: 'alreadyAllowed' as const
    }))
    const resolveHostname = vi.fn(async () => ['93.184.216.34'])
    const initial = ['https:', '', 'files.example.org', 'dataset.csv'].join('/')
    const redirected = ['https:', '', 'cdn.example.org', 'dataset.csv'].join('/')
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: redirected } }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const state = createValidatedDownloadFetch(fetchImpl, new URL(initial), {
      authorize: approve,
      resolveHostname
    })

    await expect(state.fetch(initial)).resolves.toMatchObject({ status: 200 })
    expect(approve.mock.calls.map(([url]) => url.hostname)).toEqual([
      'files.example.org',
      'cdn.example.org'
    ])
    expect(resolveHostname).toHaveBeenCalledTimes(2)
  })
})
