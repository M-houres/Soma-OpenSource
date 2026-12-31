import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../bounded-file-io', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../bounded-file-io')>()
  return {
    ...actual,
    digestFileWithinBudget: vi.fn(actual.digestFileWithinBudget)
  }
})

import { digestFileWithinBudget } from '../bounded-file-io'
import { sha256 } from '../artifacts/provenance-canonical'
import { validatePackageDirectory } from './archive'

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true })))
})

it('hashes a content-dedupe object once while validating every logical alias', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'science-package-digest-cache-'))
  directories.push(directory)
  const session = JSON.stringify({ version: 2, session: { id: 'session' } })
  const records = JSON.stringify({ schemaVersion: 1, tables: {} })
  const readme = 'Digest cache fixture'
  const content = Buffer.alloc(256 * 1024, 0x61)
  const checksum = sha256(content)
  const objectPath = `objects/${checksum}`
  await mkdir(join(directory, 'objects'))
  await writeFile(join(directory, 'session.json'), session)
  await writeFile(join(directory, 'records.json'), records)
  await writeFile(join(directory, 'README.md'), readme)
  await writeFile(join(directory, objectPath), content)
  await writeFile(
    join(directory, 'manifest.json'),
    JSON.stringify({
      format: 'open-science-session',
      requiredFeatures: ['content-dedupe'],
      schemaVersion: 1,
      createdAt: 1,
      source: {
        projectId: 'project',
        sessionId: 'session',
        projectName: 'Research',
        title: 'Digest cache'
      },
      inventory: [
        {
          path: 'session.json',
          kind: 'session',
          sizeBytes: Buffer.byteLength(session),
          checksum: sha256(session)
        },
        {
          path: 'records.json',
          kind: 'records',
          sizeBytes: Buffer.byteLength(records),
          checksum: sha256(records)
        },
        {
          path: 'README.md',
          kind: 'readme',
          sizeBytes: Buffer.byteLength(readme),
          checksum: sha256(readme)
        },
        ...Array.from({ length: 40 }, (_, index) => ({
          path: objectPath,
          kind: 'file',
          sizeBytes: content.byteLength,
          checksum,
          storageKey: `artifacts/project/session/artifact/managed-versions/v${index}_result.bin`
        }))
      ],
      excludedFiles: [],
      omissions: []
    })
  )

  vi.mocked(digestFileWithinBudget).mockClear()
  const manifest = await validatePackageDirectory(directory)

  expect(manifest.inventory).toHaveLength(43)
  expect(
    vi
      .mocked(digestFileWithinBudget)
      .mock.calls.filter(([path]) => path === join(directory, objectPath))
  ).toHaveLength(1)
})
