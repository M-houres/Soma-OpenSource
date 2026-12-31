import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  parseSomaCaseDataManifest,
  type SomaCaseDataManifest
} from '../../shared/soma-case-package'
import {
  materializeSomaCaseBundledSnapshots,
  SomaCaseBundledSnapshotError
} from './bundled-snapshots'

const roots: string[] = []
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

const temporaryRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-bundled-snapshot-'))
  roots.push(root)
  return root
}

const manifestFor = (bytes: Buffer): string => `
schemaVersion: 1
caseId: bundled-snapshot-case
datasets:
  - id: source
    name: Bundled source
    source:
      name: Example
      url: https://example.org/source.json
      version: frozen-v1
    access: public
    requiredCredentials: none
    redistribution: not-bundled
    license:
      name: Example terms
      url: https://example.org/terms
      allowsCaseSale: pending-review
      userMustReview: true
    files:
      - path: data/cache/source.json
        required: true
        sizeBytes: ${bytes.byteLength}
        sha256: ${sha256(bytes)}
        bundledPath: data/snapshots/source.json
    fetch:
      script: data/fetch.mjs
      datasetArg: source
      expectedRoot: data/cache
      resume: false
      verify: sha256
    checks: [file-exists, sha256-matches, file-openable]
`

const parsedManifest = (bytes: Buffer): SomaCaseDataManifest => {
  const parsed = parseSomaCaseDataManifest(manifestFor(bytes))
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues))
  return parsed.value
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('materializeSomaCaseBundledSnapshots', () => {
  it('materializes a verified snapshot, reuses it, and repairs a mismatched cache', async () => {
    const root = await temporaryRoot()
    const bytes = Buffer.from('{"records":30}\n')
    await mkdir(join(root, 'data', 'snapshots'), { recursive: true })
    await writeFile(join(root, 'data', 'snapshots', 'source.json'), bytes)

    await expect(materializeSomaCaseBundledSnapshots(root, parsedManifest(bytes))).resolves.toBe(1)
    await expect(readFile(join(root, 'data', 'cache', 'source.json'))).resolves.toEqual(bytes)
    await expect(materializeSomaCaseBundledSnapshots(root, parsedManifest(bytes))).resolves.toBe(0)

    await writeFile(join(root, 'data', 'cache', 'source.json'), 'tampered')
    await expect(materializeSomaCaseBundledSnapshots(root, parsedManifest(bytes))).resolves.toBe(1)
    await expect(readFile(join(root, 'data', 'cache', 'source.json'))).resolves.toEqual(bytes)
  })

  it('fails closed when the bundled snapshot no longer matches its declaration', async () => {
    const root = await temporaryRoot()
    const bytes = Buffer.from('{"records":30}\n')
    await mkdir(join(root, 'data', 'snapshots'), { recursive: true })
    await writeFile(join(root, 'data', 'snapshots', 'source.json'), 'tampered')

    await expect(
      materializeSomaCaseBundledSnapshots(root, parsedManifest(bytes))
    ).rejects.toBeInstanceOf(SomaCaseBundledSnapshotError)
  })
})
