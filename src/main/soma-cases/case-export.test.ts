import { createHash } from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  utimes,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  SOMA_CASE_EXPORT_STAGING_STALE_MS,
  SomaCaseExporter,
  sweepStaleSomaCaseExportStaging,
  type SomaCaseExportManifest
} from './case-export'
import { getSomaProjectResourceRoot } from './project-resources'

const projectId = 'export-project-1'
const runId = '33333333-3333-4333-8333-333333333333'

const caseYaml = `
schemaVersion: 1
id: export-case-001
version: 1.0.0
title: Export fixture
summary: A complete case used to verify portable case exports without raw data.
domain: 测试
domainTags: [导出]
researchQuestion: Can a case Project be exported as a reproducible, data-manifest-backed asset without local cache or secrets?
difficulty: beginner
estimatedMinutes: 1
pricingEligibility: not-for-sale
requiredResources:
  skills: []
  connectors: []
  models:
    requiredCapabilities: [tool-use]
  permissions:
    default: ask
dataManifest:
  manifestPath: data/manifest.yaml
  downloadRequired: true
  totalDownloadBytes: 1024
  access: public
  rawDataBundled: false
workflow:
  entry: workflow/steps.yaml
  validation: workflow/validation.yaml
  steps:
    - id: fetch-data
      run: data/fetch.mjs
      needs: []
      outputs: [data/cache/source.json]
      successCriteria: [download succeeds]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 1
    - id: build-result
      run: workflow/build.mjs
      needs: [fetch-data]
      outputs: [results/summary.md]
      successCriteria: [summary exists]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 1
validation:
  path: workflow/validation.yaml
  checks:
    - id: build-result
      kind: required-value
      target: results/summary.md|ok
exports:
  soma: true
  codex: true
  generic: true
compatibility:
  somaMinVersion: 1.0.0
  operatingSystems: [windows]
  runtimes: [node]
`

const dataManifestYaml = `
schemaVersion: 1
caseId: export-case-001
datasets:
  - id: primary
    name: Export fixture data
    source:
      name: Example source
      url: https://example.com/export-fixture
      version: "2026-10-22"
    access: public
    requiredCredentials: none
    redistribution: not-bundled
    license:
      name: Example terms
      url: https://example.com/terms
      allowsCaseSale: pending-review
      userMustReview: true
    files:
      - path: data/cache/source.json
        required: true
        sizeBytes: 1
        sha256: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
    fetch:
      script: data/fetch.mjs
      datasetArg: primary
      expectedRoot: data/cache
      resume: false
      verify: sha256
    checks: [file-exists, sha256-matches]
`

type Fixture = Readonly<{
  dataRoot: string
  projectRoot: string
  root: string
  targetDirectory: string
}>

const writeFiles = async (
  root: string,
  files: Readonly<Record<string, string | Buffer>>
): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const destination = join(root, ...path.split('/'))
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, content)
  }
}

const createFixture = async (): Promise<Fixture> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-export-'))
  const dataRoot = join(root, 'data')
  const projectRoot = getSomaProjectResourceRoot(dataRoot, projectId)
  const targetDirectory = join(root, 'exports-target')
  await mkdir(projectRoot, { recursive: true })
  await mkdir(targetDirectory, { recursive: true })

  const run = {
    runId,
    projectId,
    caseId: 'export-case-001',
    version: '1.0.0',
    status: 'passed' as const,
    startedAt: '2026-10-22T10:00:00.000Z',
    completedAt: '2026-10-22T10:01:00.000Z',
    steps: [
      {
        id: 'fetch-data',
        status: 'passed' as const,
        outputs: ['data/cache/source.json'],
        validation: 'passed' as const
      },
      {
        id: 'build-result',
        status: 'passed' as const,
        outputs: ['results/summary.md'],
        validation: 'passed' as const
      }
    ]
  }

  await writeFiles(projectRoot, {
    'case.yaml': caseYaml,
    'README.md': '# Export fixture\n',
    'AGENTS.md': '# Agent instructions\n',
    LICENSE: 'Fixture license\n',
    'resources.lock.yaml': 'schemaVersion: 1\nresources: []\n',
    'data/manifest.yaml': dataManifestYaml,
    'data/DATA.md': '# Data notes\n',
    'data/fetch.mjs': 'console.log("fetch")\n',
    'data/cache/raw.json': '{"raw":true}\n',
    'workflow/steps.yaml': 'steps: []\n',
    'workflow/validation.yaml': 'checks: []\n',
    'workflow/build.mjs': 'console.log("build")\n',
    'research/question.md': '# Research question\n',
    'results/summary.md': '# Result\n\nok\n',
    'results/table.csv': 'id,value\n1,2\n',
    'results/figure.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    'results/private.pem': 'private key material\n',
    'evidence/key-results.json': '{"key":true}\n',
    'exports/CODEX.md': 'source guide should be replaced\n',
    'exports/notes.md': '# User notes\n',
    '.env': 'SECRET=do-not-export\n',
    [`${'.soma-case'}/import.json`]: JSON.stringify({
      schemaVersion: 1,
      caseId: 'export-case-001',
      version: '1.0.0',
      title: 'Export fixture',
      importedAt: '2026-10-22T09:00:00.000Z'
    }),
    [`${'.soma-case'}/runs/${runId}/run.json`]: JSON.stringify(run),
    [`${'.soma-case'}/runs/${runId}/logs/fetch-data.stdout.log`]: 'private run log\n'
  })
  return { dataRoot, projectRoot, root, targetDirectory }
}

const sha256 = (buffer: Buffer): string => createHash('sha256').update(buffer).digest('hex')

let fixture: Fixture
let exporter: SomaCaseExporter

beforeEach(async () => {
  fixture = await createFixture()
  exporter = new SomaCaseExporter({
    dataRoot: fixture.dataRoot,
    now: () => new Date('2026-10-22T12:00:00.000Z'),
    createExportId: () => 'fixed01'
  })
})

afterEach(async () => {
  await rm(fixture.root, { recursive: true, force: true })
})

describe('Soma case export', () => {
  it('exports only portable assets, writes a hash manifest and a Codex migration guide', async () => {
    const interrupted = join(
      fixture.targetDirectory,
      '.soma-case-export-33333333-3333-4333-8333-333333333333.tmp'
    )
    await mkdir(interrupted)
    const staleTime = new Date(Date.now() - SOMA_CASE_EXPORT_STAGING_STALE_MS - 60_000)
    await utimes(interrupted, staleTime, staleTime)

    const result = await exporter.exportProject(projectId, fixture.targetDirectory, { runId })
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.issues.map(({ message }) => message).join('\n'))

    expect(result.value.exportDirectoryName).toBe(
      'soma-case-export-export-case-001-1.0.0-20261022T120000000Z-fixed01'
    )
    expect(await readdir(fixture.targetDirectory)).toEqual([result.value.exportDirectoryName])

    const manifest = JSON.parse(
      await readFile(result.value.manifestPath, 'utf8')
    ) as SomaCaseExportManifest
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.case).toMatchObject({ id: 'export-case-001', version: '1.0.0' })
    expect(manifest.sourceRunId).toBe(runId)
    expect(manifest.data).toMatchObject({
      manifestPath: 'data/manifest.yaml',
      rawDataBundled: false
    })

    const paths = manifest.files.map(({ path }) => path)
    expect(paths).toEqual(
      expect.arrayContaining([
        'case.yaml',
        'README.md',
        'AGENTS.md',
        'LICENSE',
        'resources.lock.yaml',
        'CODEX.md',
        'data/manifest.yaml',
        'data/DATA.md',
        'data/fetch.mjs',
        'workflow/build.mjs',
        'workflow/steps.yaml',
        'workflow/validation.yaml',
        'research/question.md',
        'results/summary.md',
        'results/table.csv',
        'results/figure.png',
        'evidence/key-results.json',
        'exports/notes.md'
      ])
    )
    expect(paths.some((path) => path.includes('data/cache'))).toBe(false)
    expect(paths.some((path) => path.includes('.soma-case'))).toBe(false)
    expect(paths.some((path) => path.endsWith('.log') || path.endsWith('.pem'))).toBe(false)
    expect(paths).not.toContain('exports/CODEX.md')

    for (const file of manifest.files) {
      const exported = await readFile(join(result.value.exportDirectory, ...file.path.split('/')))
      expect(exported.length).toBe(file.bytes)
      expect(sha256(exported)).toBe(file.sha256)
    }

    const serialized = JSON.stringify(manifest)
    expect(serialized).not.toContain(fixture.dataRoot)
    expect(serialized).not.toContain(fixture.projectRoot)
    expect(serialized).not.toContain('private run log')
    expect(serialized).not.toContain('SECRET=')
    expect(manifest.excluded.some(({ path }) => path === 'data/cache/**')).toBe(true)

    const codexGuide = await readFile(join(result.value.exportDirectory, 'CODEX.md'), 'utf8')
    expect(codexGuide).toContain('data/manifest.yaml')
    expect(codexGuide).toContain('原始下载数据')
    expect(codexGuide).toContain('workflow/build.mjs')
  })

  it('cleans the temporary export when a source symlink is encountered', async () => {
    const outside = join(fixture.root, 'outside-export')
    await mkdir(outside, { recursive: true })
    await writeFile(join(outside, 'secret.txt'), 'outside\n')
    const linkedDirectory = join(fixture.projectRoot, 'results', 'linked')
    try {
      await symlink(outside, linkedDirectory, 'junction')
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
      if (code === 'EPERM' || code === 'EACCES' || code === 'UNKNOWN') return
      throw error
    }

    const target = join(fixture.root, 'rollback-target')
    await mkdir(target)
    const result = await exporter.exportProject(projectId, target)
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected the symlinked export to fail.')
    expect(result.issues[0]?.code).toBe('symlink-rejected')
    expect(await readdir(target)).toEqual([])
  })

  it('sweeps only stale app-owned export staging in the selected target', async () => {
    const stale = join(
      fixture.targetDirectory,
      '.soma-case-export-11111111-1111-4111-8111-111111111111.tmp'
    )
    const fresh = join(
      fixture.targetDirectory,
      '.soma-case-export-22222222-2222-4222-8222-222222222222.tmp'
    )
    const lookalike = join(fixture.targetDirectory, '.soma-case-export-not-a-uuid.tmp')
    await mkdir(stale)
    await writeFile(join(stale, 'partial.json'), '{}\n')
    const staleTime = new Date(Date.now() - SOMA_CASE_EXPORT_STAGING_STALE_MS - 60_000)
    await utimes(stale, staleTime, staleTime)
    await mkdir(fresh)
    await writeFile(lookalike, 'user file\n')

    await expect(sweepStaleSomaCaseExportStaging(fixture.targetDirectory)).resolves.toBe(1)
    await expect(readFile(join(stale, 'partial.json'), 'utf8')).rejects.toMatchObject({
      code: 'ENOENT'
    })
    await expect(stat(fresh)).resolves.toMatchObject({})
    await expect(readFile(lookalike, 'utf8')).resolves.toBe('user file\n')
  })

  it('rejects a target inside the Soma data root', async () => {
    const result = await exporter.exportProject(projectId, fixture.dataRoot)
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected target containment to fail.')
    expect(result.issues[0]?.code).toBe('target-inside-project')
  })
})
