import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { crc32 } from 'node:zlib'

import { strToU8, zipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'

import {
  formatSomaCaseArchiveIssues,
  importSomaCaseArchive,
  type SomaCaseArchiveIssue,
  type SomaCaseArchiveResult
} from './case-archive'

const caseYaml = `
schemaVersion: 1
id: geo-case-001
version: 1.0.0
title: 公开转录组候选分子研究
summary: 从公开数据完成差异分析、证据评估和可复现交付。
domain: 生物信息学
domainTags: [肿瘤研究]
researchQuestion: 特定疾病中哪些基因表达变化具有可验证的候选价值？
difficulty: intermediate
estimatedMinutes: 180
pricingEligibility: paid-eligible
requiredResources:
  skills:
    - id: literature-review
      required: true
  connectors:
    - id: pubmed
      required: true
  models:
    requiredCapabilities: [tool-use]
  permissions:
    default: ask
dataManifest:
  manifestPath: data/manifest.yaml
  downloadRequired: true
  totalDownloadBytes: 1048576
  access: public
  rawDataBundled: false
workflow:
  entry: workflow/steps.yaml
  validation: workflow/validation.yaml
  steps:
    - id: fetch-data
      run: data/fetch.py
      outputs: [data/cache]
      successCriteria: [哈希校验通过]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 10
validation:
  path: workflow/validation.yaml
  checks:
    - id: fetch-data
      kind: file-exists
      target: results/table.csv
exports:
  soma: true
  codex: true
  generic: true
compatibility:
  somaMinVersion: 1.0.0
  operatingSystems: [windows]
  runtimes: [python]
`

const dataManifestYaml = `
schema_version: 1
case_id: geo-case-001
datasets:
  - id: primary
    name: 主数据集
    source:
      name: GEO
      accession: GSE000000
      url: https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE000000
      version: "2026-10-01"
    access: public
    required_credentials: none
    redistribution: not_bundled
    license:
      name: 来源站条款
      url: https://www.ncbi.nlm.nih.gov/geo/
      allows_case_sale: allowed
      user_must_review: true
    files:
      - path: raw/GSE000000_series_matrix.txt.gz
        required: true
        size_bytes: 1024
        sha256: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
        contentVerification:
          algorithm: sha256
          canonicalization: soma-json-sorted-keys-v1
          canonicalSha256: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
          volatileJsonPointers: [/versionHolder]
    fetch:
      script: data/fetch.py
      dataset_arg: primary
      expected_root: data/cache
      resume: true
      verify: sha256-with-content-verification
    checks: [file_exists, sha256_matches, canonical_content_matches, expected_columns]
`

const defaultFiles: Record<string, string | Uint8Array> = {
  'case.yaml': caseYaml,
  'README.md': '# Case\n',
  'research/protocol.md': '# Protocol\n',
  'workflow/steps.yaml': 'steps: []\n',
  'results/.keep': '',
  'evidence/.keep': '',
  'exports/.keep': '',
  'data/manifest.yaml': dataManifestYaml,
  'data/examples/demo.csv': 'gene,value\nTP53,1\n'
}

const bundledSnapshotContent = 'HEADER    FIXED STRUCTURE SNAPSHOT\nEND\n'
const bundledSnapshotPath = 'data/snapshots/1IVO.pdb'
const bundledSnapshotSha256 = createHash('sha256').update(bundledSnapshotContent).digest('hex')
const dataManifestWithBundledSnapshot = `
schema_version: 1
case_id: geo-case-001
datasets:
  - id: primary
    name: 主数据集
    source:
      name: GEO
      accession: GSE000000
      url: https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE000000
      version: "2026-10-01"
    access: public
    required_credentials: none
    redistribution: not_bundled
    license:
      name: 来源站条款
      url: https://www.ncbi.nlm.nih.gov/geo/
      allows_case_sale: allowed
      user_must_review: true
    files:
      - path: data/cache/1IVO.pdb
        required: true
        size_bytes: ${Buffer.byteLength(bundledSnapshotContent)}
        sha256: ${bundledSnapshotSha256}
        bundled_path: ${bundledSnapshotPath}
    fetch:
      script: data/fetch.py
      dataset_arg: primary
      expected_root: data/cache
      resume: false
      verify: sha256
    checks: [file_exists, sha256_matches]
`

const temporaryRoots: string[] = []

const makeRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-archive-test-'))
  temporaryRoots.push(root)
  return root
}

const writeFiles = async (
  root: string,
  files: Readonly<Record<string, string | Uint8Array>>
): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const destination = join(root, ...path.split('/'))
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, content)
  }
}

const directoryFixture = async (
  files: Readonly<Record<string, string | Uint8Array>> = defaultFiles
): Promise<string> => {
  const directory = join(await makeRoot(), 'case')
  await mkdir(directory)
  await writeFiles(directory, files)
  return directory
}

type StoredZipEntry = Readonly<{
  name: string
  content?: string | Uint8Array
  unixMode?: number
  directory?: boolean
}>

const storedZip = (entries: readonly StoredZipEntry[]): Buffer => {
  const locals: Buffer[] = []
  const centralEntries: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const content = Buffer.from(entry.content ?? '')
    const directory = entry.directory ?? entry.name.endsWith('/')
    const mode = entry.unixMode ?? (directory ? 0o040755 : 0o100644)
    const expectedCrc = crc32(content)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt32LE(expectedCrc, 14)
    local.writeUInt32LE(content.length, 18)
    local.writeUInt32LE(content.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    const localRecord = Buffer.concat([local, name, content])
    locals.push(localRecord)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE((3 << 8) | 20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt32LE(expectedCrc, 16)
    central.writeUInt32LE(content.length, 20)
    central.writeUInt32LE(content.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE((mode * 0x10000 + (directory ? 0x10 : 0)) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    centralEntries.push(Buffer.concat([central, name]))
    offset += localRecord.length
  }

  const central = Buffer.concat(centralEntries)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, central, end])
}

const zipFixture = async (archive: Buffer): Promise<string> => {
  const path = join(await makeRoot(), 'case.zip')
  await writeFile(path, archive)
  return path
}

const failure = (result: SomaCaseArchiveResult, code?: string): readonly SomaCaseArchiveIssue[] => {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('Expected case archive import to fail.')
  if (code) expect(result.issues[0]?.code).toBe(code)
  return result.issues
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})

describe('Soma case archive importer', () => {
  it('imports a directory into an isolated staging directory and returns its data contracts', async () => {
    const result = await importSomaCaseArchive(await directoryFixture())

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatSomaCaseArchiveIssues(result.issues))
    expect(result.value.sourceKind).toBe('directory')
    expect(result.value.summary).toMatchObject({
      id: 'geo-case-001',
      requiredSkillIds: ['literature-review'],
      requiredConnectorIds: ['pubmed']
    })
    expect(result.value.dataManifest?.caseId).toBe('geo-case-001')
    expect(result.value.dataDownloadContracts[0]).toMatchObject({
      datasetId: 'primary',
      fetch: { script: 'data/fetch.py', datasetArg: 'primary' }
    })
    await expect(
      readFile(join(result.value.stagingDirectory, 'data', 'examples', 'demo.csv'), 'utf8')
    ).resolves.toContain('TP53')

    const stagingDirectory = result.value.stagingDirectory
    await result.value.discard()
    await expect(access(stagingDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('requires the research package layout at the package root', async () => {
    const missingResearch = { ...defaultFiles }
    delete missingResearch['research/protocol.md']
    failure(await importSomaCaseArchive(await directoryFixture(missingResearch)), 'missing-required-entry')

    const missingReadme = { ...defaultFiles }
    delete missingReadme['README.md']
    failure(await importSomaCaseArchive(await directoryFixture(missingReadme)), 'missing-required-entry')
  })

  it('rejects credentials, private keys, author sessions and runtime state', async () => {
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, '.soma-case/import.json': '{}' })
      ),
      'unsafe-path'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, 'config/.env': 'SOMA_TOKEN=secret\n' })
      ),
      'forbidden-package-content'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({
          ...defaultFiles,
          'README.md': '# Case\n\nLocal run: C:\\Users\\alice\\data\n'
        })
      ),
      'forbidden-package-content'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({
          ...defaultFiles,
          'workflow/leaked-key.txt': '-----BEGIN PRIVATE KEY-----\nnot-real\n'
        })
      ),
      'forbidden-package-content'
    )
  })

  it('does not import generated caches from a directory package', async () => {
    const result = await importSomaCaseArchive(
      await directoryFixture({
        ...defaultFiles,
        'data/cache/source.bin': 'raw acquisition cache',
        'data/cache/work/intermediate.csv': 'gene,value\nTP53,1\n',
        'workflow/__pycache__/run.cpython-312.pyc': 'compiled',
        '.pytest_cache/v/cache/nodeids': '[]',
        'node_modules/example/index.js': 'module.exports = 1\n',
        '.verification-variables.json': '{"secret":"local"}',
        'thumbs.db': 'local metadata'
      })
    )

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatSomaCaseArchiveIssues(result.issues))
    const stagingDirectory = result.value.stagingDirectory
    await expect(access(join(stagingDirectory, 'data', 'cache'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
    await expect(access(join(stagingDirectory, 'workflow', '__pycache__'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
    await expect(access(join(stagingDirectory, 'node_modules'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
    await expect(
      access(join(stagingDirectory, '.verification-variables.json'))
    ).rejects.toMatchObject({ code: 'ENOENT' })
    await result.value.discard()
  })

  it('imports an ordinary fflate ZIP package', async () => {
    const archive = Buffer.from(
      zipSync({
        'case.yaml': strToU8(caseYaml),
        'README.md': strToU8('# ZIP case\n'),
        'data/manifest.yaml': strToU8(dataManifestYaml),
        'research/protocol.md': strToU8('# Protocol\n'),
        'workflow/steps.yaml': strToU8('steps: []\n'),
        'results/.keep': strToU8(''),
        'evidence/.keep': strToU8(''),
        'exports/.keep': strToU8('')
      })
    )
    const result = await importSomaCaseArchive(await zipFixture(archive))

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatSomaCaseArchiveIssues(result.issues))
    expect(result.value.sourceKind).toBe('zip')
    expect(result.value.casePackage.title).toBe('公开转录组候选分子研究')
    expect(result.value.dataDownloadContracts).toHaveLength(1)
    await result.value.discard()
  })

  it('allows a package without a data manifest', async () => {
    const result = await importSomaCaseArchive(
      await directoryFixture({
        'case.yaml': caseYaml,
        'README.md': '# No data\n',
        'data/DATA.md': '# Data contract\n',
        'research/protocol.md': '# Protocol\n',
        'workflow/steps.yaml': 'steps: []\n',
        'results/.keep': '',
        'evidence/.keep': '',
        'exports/.keep': ''
      })
    )

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatSomaCaseArchiveIssues(result.issues))
    expect(result.value.dataManifest).toBeNull()
    expect(result.value.dataDownloadContracts).toEqual([])
    await result.value.discard()
  })

  it('requires case.yaml at the package root', async () => {
    failure(
      await importSomaCaseArchive(await directoryFixture({ 'README.md': '# Missing\n' })),
      'missing-case-yaml'
    )
  })

  it('maps invalid case.yaml content to a readable archive issue', async () => {
    const issues = failure(
      await importSomaCaseArchive(
        await directoryFixture({ 'case.yaml': 'schemaVersion: 1\nid: invalid\n' })
      ),
      'invalid-case-package'
    )
    expect(issues[0]?.message).toContain('version')
  })

  it('rejects bundled raw datasets and arbitrary files under data/', async () => {
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, 'raw/series.csv': 'gene,value\nTP53,1\n' })
      ),
      'raw-data-bundled'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, 'data/series.csv': 'gene,value\nTP53,1\n' })
      ),
      'raw-data-bundled'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, 'RAW/series.csv': 'gene,value\nTP53,1\n' })
      ),
      'raw-data-bundled'
    )
  })

  it('imports a declared bundled analysis snapshot only when its contract matches', async () => {
    const result = await importSomaCaseArchive(
      await directoryFixture({
        ...defaultFiles,
        'data/manifest.yaml': dataManifestWithBundledSnapshot,
        [bundledSnapshotPath]: bundledSnapshotContent
      })
    )

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatSomaCaseArchiveIssues(result.issues))
    await expect(
      readFile(join(result.value.stagingDirectory, ...bundledSnapshotPath.split('/')), 'utf8')
    ).resolves.toBe(bundledSnapshotContent)
    await result.value.discard()
  })

  it('rejects undeclared bundled snapshots and unsupported snapshot file types', async () => {
    failure(
      await importSomaCaseArchive(
        await directoryFixture({
          ...defaultFiles,
          [bundledSnapshotPath]: bundledSnapshotContent
        })
      ),
      'invalid-data-manifest'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({
          ...defaultFiles,
          'data/snapshots/raw.txt': 'not an analysis snapshot'
        })
      ),
      'raw-data-bundled'
    )
  })

  it('allows the documented data contract files regardless of case', async () => {
    const imported = await importSomaCaseArchive(
      await directoryFixture({
        ...defaultFiles,
        'data/DATA.md': '# Data contract\n',
        'data/README.md': '# Data notes\n',
        'data/snapshot-integrity.mjs': 'export const snapshotIntegrity = true\n'
      })
    )
    expect(imported.ok).toBe(true)
  })

  it('rejects ZIP traversal, absolute and Windows absolute paths', async () => {
    failure(
      await importSomaCaseArchive(
        await zipFixture(
          storedZip([{ name: 'case.yaml', content: caseYaml }, { name: '../escape.txt' }])
        )
      ),
      'unsafe-path'
    )
    failure(
      await importSomaCaseArchive(await zipFixture(storedZip([{ name: '/absolute.txt' }]))),
      'unsafe-path'
    )
    failure(
      await importSomaCaseArchive(await zipFixture(storedZip([{ name: 'C:\\escape.txt' }]))),
      'unsafe-path'
    )
  })

  it('rejects ZIP symbolic links, duplicate entries and file-directory conflicts', async () => {
    failure(
      await importSomaCaseArchive(
        await zipFixture(storedZip([{ name: 'link', unixMode: 0o120777 }]))
      ),
      'symlink-entry'
    )
    failure(
      await importSomaCaseArchive(
        await zipFixture(
          storedZip([
            { name: 'case.yaml', content: caseYaml },
            { name: 'case.yaml', content: caseYaml }
          ])
        )
      ),
      'duplicate-entry'
    )
    failure(
      await importSomaCaseArchive(
        await zipFixture(
          storedZip([
            { name: 'a', content: 'file' },
            { name: 'a/b', content: 'nested' }
          ])
        )
      ),
      'unsafe-path'
    )
  })

  it('enforces file, archive and entry limits with the requested error codes', async () => {
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, 'notes.txt': new Uint8Array(5_000) }),
        { limits: { maxArchiveBytes: 4_096, maxFileBytes: 4_096, maxEntries: 100 } }
      ),
      'file-too-large'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, 'extra.txt': 'extra' }),
        { limits: { maxArchiveBytes: 16_384, maxFileBytes: 16_384, maxEntries: 3 } }
      ),
      'too-many-entries'
    )
    const archive = Buffer.from(zipSync({ 'case.yaml': strToU8(caseYaml) }))
    failure(
      await importSomaCaseArchive(await zipFixture(archive), {
        limits: { maxArchiveBytes: 100, maxFileBytes: 100, maxEntries: 100 }
      }),
      'archive-too-large'
    )
  })

  it('validates an existing data manifest and its case id', async () => {
    failure(
      await importSomaCaseArchive(
        await directoryFixture({ ...defaultFiles, 'data/manifest.yaml': 'schema_version: 1\n' })
      ),
      'invalid-data-manifest'
    )
    failure(
      await importSomaCaseArchive(
        await directoryFixture({
          ...defaultFiles,
          'data/manifest.yaml': dataManifestYaml.replace(
            'case_id: geo-case-001',
            'case_id: other-case-001'
          )
        })
      ),
      'invalid-data-manifest'
    )
  })

  it('rejects corrupted ZIP payloads and unsupported source types', async () => {
    const archive = storedZip([{ name: 'case.yaml', content: caseYaml }])
    const executableOffset = 30 + Buffer.byteLength('case.yaml')
    archive[executableOffset] = archive[executableOffset]! ^ 0xff
    failure(await importSomaCaseArchive(await zipFixture(archive)), 'invalid-source')

    const textPath = join(await makeRoot(), 'case.txt')
    await writeFile(textPath, 'not a case')
    failure(await importSomaCaseArchive(textPath), 'unsupported-source')
  })

  it('removes the staging directory when import fails', async () => {
    const stagingRoot = await makeRoot()
    failure(
      await importSomaCaseArchive(await directoryFixture({ 'README.md': '# Missing\n' }), {
        stagingRoot
      }),
      'missing-case-yaml'
    )
    await expect(readdir(stagingRoot)).resolves.toEqual([])
  })

  it('refuses to stage a directory package inside itself', async () => {
    const packageDirectory = await directoryFixture()
    failure(
      await importSomaCaseArchive(packageDirectory, {
        stagingRoot: join(packageDirectory, 'staging')
      }),
      'invalid-source'
    )
  })
})
