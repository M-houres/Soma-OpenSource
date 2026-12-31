import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { unzipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'

import {
  formatSomaCaseArchiveIssues,
  importSomaCaseArchive
} from '../src/main/soma-cases/case-archive'
import { packSomaCaseDirectory, writeSomaCasePackage } from './lib/soma-case-package-pack.mjs'

const temporaryRoots: string[] = []

const temporaryRoot = async (prefix: string): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), prefix))
  temporaryRoots.push(root)
  return root
}

const writeRequiredLayout = async (caseRoot: string): Promise<void> => {
  await mkdir(join(caseRoot, 'research'), { recursive: true })
  await mkdir(join(caseRoot, 'workflow'), { recursive: true })
  await mkdir(join(caseRoot, 'data'), { recursive: true })
  await mkdir(join(caseRoot, 'results'), { recursive: true })
  await mkdir(join(caseRoot, 'evidence'), { recursive: true })
  await mkdir(join(caseRoot, 'exports'), { recursive: true })
  await writeFile(join(caseRoot, 'README.md'), '# Case\n')
  await writeFile(join(caseRoot, 'research', 'protocol.md'), '# Protocol\n')
  await writeFile(join(caseRoot, 'workflow', 'steps.yaml'), 'steps: []\n')
  await writeFile(join(caseRoot, 'results', '.keep'), '')
  await writeFile(join(caseRoot, 'evidence', '.keep'), '')
  await writeFile(join(caseRoot, 'exports', '.keep'), '')
  await writeFile(join(caseRoot, 'data', 'DATA.md'), '# Data contract\n')
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})
describe('Soma case package packing', () => {
  it('packs the real EGFR case deterministically and imports it as a desktop case archive', async () => {
    const caseRoot = resolve(process.cwd(), 'test', 'fixtures', 'cases', 'egfr-protein-evidence-001', '1.0.0')
    const first = await packSomaCaseDirectory({ caseRoot })
    const second = await packSomaCaseDirectory({ caseRoot })
    expect(second.sha256).toBe(first.sha256)
    expect(second.zipBytes).toEqual(first.zipBytes)
    expect(first).toMatchObject({
      caseId: 'egfr-protein-evidence-001',
      version: '1.0.0'
    })
    expect(first.entries).toContain('case.yaml')
    expect(first.entries).toContain('evidence/verification.json')
    expect(first.entries.some((path) => path.startsWith('data/cache/'))).toBe(false)
    expect(Object.keys(unzipSync(first.zipBytes))).not.toContain('data/cache/P00533.json')

    const root = await temporaryRoot('soma-case-pack-import-')
    const archivePath = join(root, 'egfr-case.zip')
    await writeFile(archivePath, first.zipBytes)
    const imported = await importSomaCaseArchive(archivePath)
    expect(imported.ok, imported.ok ? '' : formatSomaCaseArchiveIssues(imported.issues)).toBe(true)
    if (!imported.ok) throw new Error(formatSomaCaseArchiveIssues(imported.issues))
    expect(imported.value.casePackage.id).toBe('egfr-protein-evidence-001')
    expect(imported.value.casePackage.version).toBe('1.0.0')
    expect(imported.value.dataDownloadContracts).toHaveLength(6)
    await imported.value.discard()
  })

  it('writes a package and refuses to bundle raw datasets or undocumented data files', async () => {
    const caseRoot = await temporaryRoot('soma-case-pack-policy-')
    await writeFile(
      join(caseRoot, 'case.yaml'),
      'schemaVersion: 1\nid: package-policy-case\nversion: 1.0.0\ntitle: Policy case\n'
    )
    await writeRequiredLayout(caseRoot)
    await mkdir(join(caseRoot, 'raw'), { recursive: true })
    await writeFile(join(caseRoot, 'raw', 'large.csv'), 'value\n1\n')
    await expect(packSomaCaseDirectory({ caseRoot })).rejects.toThrow('Raw datasets')

    await rm(join(caseRoot, 'raw'), { recursive: true, force: true })
    await mkdir(join(caseRoot, 'data'), { recursive: true })
    await writeFile(join(caseRoot, 'data', 'unexpected.csv'), 'value\n1\n')
    await expect(packSomaCaseDirectory({ caseRoot })).rejects.toThrow('data contract')

    await rm(join(caseRoot, 'data'), { recursive: true, force: true })
    await mkdir(join(caseRoot, 'data'), { recursive: true })
    await writeFile(join(caseRoot, 'data', 'DATA.md'), '# Data contract\n')
    const outputRoot = await temporaryRoot('soma-case-pack-output-')
    const written = await writeSomaCasePackage({
      caseRoot,
      outputPath: join(outputRoot, 'package-policy-case.zip')
    })
    expect((await readFile(written.outputPath)).length).toBe(written.bytes)
  })

  it('packs declared normalized snapshots while excluding raw cache entries', async () => {
    const caseRoot = await temporaryRoot('soma-case-pack-snapshot-')
    const snapshot = Buffer.from('{"records":30}\n')
    const snapshotSha256 = createHash('sha256').update(snapshot).digest('hex')
    await writeFile(
      join(caseRoot, 'case.yaml'),
      'schemaVersion: 1\nid: snapshot-policy-case\nversion: 1.0.0\ntitle: Snapshot case\n'
    )
    await writeRequiredLayout(caseRoot)
    await mkdir(join(caseRoot, 'data', 'snapshots'), { recursive: true })
    await mkdir(join(caseRoot, 'data', 'cache'), { recursive: true })
    await writeFile(join(caseRoot, 'data', 'snapshots', 'source.json'), snapshot)
    await writeFile(join(caseRoot, 'data', 'cache', 'source.json'), snapshot)
    await writeFile(
      join(caseRoot, 'data', 'manifest.yaml'),
      `schemaVersion: 1\ncaseId: snapshot-policy-case\ndatasets:\n  - id: source\n    name: Source\n    source:\n      name: Example\n      url: https://example.org/source.json\n      version: frozen-v1\n    access: public\n    requiredCredentials: none\n    redistribution: not-bundled\n    license:\n      name: Example terms\n      url: https://example.org/terms\n      allowsCaseSale: pending-review\n      userMustReview: true\n    files:\n      - path: data/cache/source.json\n        required: true\n        sizeBytes: ${snapshot.byteLength}\n        sha256: ${snapshotSha256}\n        bundledPath: data/snapshots/source.json\n    fetch:\n      script: data/fetch.mjs\n      datasetArg: source\n      expectedRoot: data/cache\n      resume: false\n      verify: sha256\n    checks: [file-exists, sha256-matches, file-openable]\n`
    )

    const packed = await packSomaCaseDirectory({ caseRoot })
    expect(packed.entries).toContain('data/snapshots/source.json')
    expect(packed.entries).not.toContain('data/cache/source.json')
    expect(Object.keys(unzipSync(packed.zipBytes))).toContain('data/snapshots/source.json')

    await writeFile(join(caseRoot, 'data', 'snapshots', 'undeclared.json'), '{}\n')
    await expect(packSomaCaseDirectory({ caseRoot })).rejects.toThrow(
      'not declared in data/manifest.yaml'
    )
  })

  it('packs declared PDB coordinate snapshots with their fixed digest', async () => {
    const caseRoot = await temporaryRoot('soma-case-pack-pdb-snapshot-')
    const snapshot = Buffer.from('HEADER    FIXED STRUCTURE SNAPSHOT\nEND\n')
    await writeFile(
      join(caseRoot, 'case.yaml'),
      'schemaVersion: 1\nid: pdb-snapshot-case\nversion: 1.0.0\ntitle: PDB snapshot case\n'
    )
    await writeRequiredLayout(caseRoot)
    await mkdir(join(caseRoot, 'data', 'snapshots'), { recursive: true })
    await writeFile(join(caseRoot, 'data', 'snapshots', '1IVO.pdb'), snapshot)
    const manifest = [
      'schemaVersion: 1',
      'caseId: pdb-snapshot-case',
      'datasets:',
      '  - id: pdb-source',
      '    name: Fixed PDB source',
      '    files:',
      '      - path: data/cache/1IVO.pdb',
      '        required: true',
      '        sizeBytes: 39',
      '        sha256: c802502961431095452b60281ecb6c0217d243a872ae063a0a12ade7d10bc8ba',
      '        bundledPath: data/snapshots/1IVO.pdb',
      ''
    ].join('\n')
    await writeFile(join(caseRoot, 'data', 'manifest.yaml'), manifest)

    const packed = await packSomaCaseDirectory({ caseRoot })
    expect(packed.entries).toContain('data/snapshots/1IVO.pdb')
    expect(Object.keys(unzipSync(packed.zipBytes))).toContain('data/snapshots/1IVO.pdb')
  })

  it('excludes generated Python and editor cache files from production archives', async () => {
    const caseRoot = await temporaryRoot('soma-case-pack-generated-')
    await writeFile(
      join(caseRoot, 'case.yaml'),
      'schemaVersion: 1\nid: generated-cache-case\nversion: 1.0.0\ntitle: Cache case\n'
    )
    await writeRequiredLayout(caseRoot)
    await mkdir(join(caseRoot, 'workflow', '__pycache__'), { recursive: true })
    await mkdir(join(caseRoot, 'workflow', '.pytest_cache'), { recursive: true })
    await writeFile(join(caseRoot, 'workflow', '__pycache__', 'common.cpython-310.pyc'), 'x')
    await writeFile(join(caseRoot, 'workflow', 'cache.pyo'), 'x')
    await writeFile(join(caseRoot, 'workflow', '.pytest_cache', 'state.json'), '{}\n')

    const packed = await packSomaCaseDirectory({ caseRoot })
    expect(packed.entries).toContain('case.yaml')
    expect(packed.entries.some((path) => path.includes('__pycache__'))).toBe(false)
    expect(packed.entries.some((path) => path.endsWith('.pyc') || path.endsWith('.pyo'))).toBe(false)
    expect(packed.entries.some((path) => path.includes('.pytest_cache'))).toBe(false)
  })

  it('rejects private paths and credential material before packaging', async () => {
    const caseRoot = await temporaryRoot('soma-case-pack-private-')
    await writeFile(
      join(caseRoot, 'case.yaml'),
      'schemaVersion: 1\nid: private-policy-case\nversion: 1.0.0\ntitle: Private case\n'
    )
    await writeRequiredLayout(caseRoot)
    await writeFile(join(caseRoot, 'README.md'), '# Case\n\nC:\\Users\\alice\\runs\n')
    await expect(packSomaCaseDirectory({ caseRoot })).rejects.toThrow('private local paths')

    await writeFile(join(caseRoot, 'README.md'), '# Case\n')
    await writeFile(join(caseRoot, 'config.pem'), 'not a real key')
    await expect(packSomaCaseDirectory({ caseRoot })).rejects.toThrow('credentials')
  })
})
