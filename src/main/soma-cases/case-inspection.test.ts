import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SOMA_CASE_DOCUMENT_MAX_BYTES } from './case-file-access'
import { SomaCaseInspection } from './case-inspection'
import { getSomaProjectResourceRoot } from './project-resources'

const projectId = 'inspection-project-1'
const runId = '11111111-1111-4111-8111-111111111111'
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlKzL8AAAAASUVORK5CYII=',
  'base64'
)
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n')

type Fixture = Readonly<{
  dataRoot: string
  projectRoot: string
  root: string
}>

const writeFiles = async (root: string, files: Readonly<Record<string, string | Buffer>>): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const destination = join(root, ...path.split('/'))
    await mkdir(join(destination, '..'), { recursive: true })
    await writeFile(destination, content)
  }
}

const createFixture = async (): Promise<Fixture> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-inspection-'))
  const dataRoot = join(root, 'data')
  const projectRoot = getSomaProjectResourceRoot(dataRoot, projectId)
  await mkdir(projectRoot, { recursive: true })

  const run = {
    runId,
    projectId,
    caseId: 'inspection-case-001',
    version: '1.0.0',
    status: 'passed' as const,
    startedAt: '2026-10-22T10:00:00.000Z',
    completedAt: '2026-10-22T10:01:00.000Z',
    steps: [
      {
        id: 'fetch-data',
        status: 'passed' as const,
        outputs: ['results/summary.md'],
        startedAt: '2026-10-22T10:00:00.000Z',
        completedAt: '2026-10-22T10:00:30.000Z',
        exitCode: 0,
        validation: 'passed' as const
      }
    ]
  }
  await writeFiles(projectRoot, {
    [`${'.soma-case'}/runs/${runId}/run.json`]: JSON.stringify(run),
    [`${'.soma-case'}/runs/${runId}/logs/fetch-data.stdout.log`]: 'downloaded 12 records\n',
    [`${'.soma-case'}/runs/${runId}/logs/fetch-data.stderr.log`]: 'warning only\n',
    'results/summary.md': '# Summary\n\nA real result.\n',
    'results/table.csv': 'id,value\n1,2\n',
    'results/plot.png': png,
    'results/report.pdf': pdf,
    'evidence/key-results.json': '{"status":"passed"}\n',
    'research/question.md': '# Question\n',
    'data/cache/raw.csv': 'must-not-be-listed\n'
  })
  return { dataRoot, projectRoot, root }
}

let fixture: Fixture
let inspection: SomaCaseInspection

beforeEach(async () => {
  fixture = await createFixture()
  inspection = new SomaCaseInspection({ dataRoot: fixture.dataRoot })
})

afterEach(async () => {
  await rm(fixture.root, { recursive: true, force: true })
})

describe('Soma case inspection', () => {
  it('lists and reads a real run, its logs, results, evidence and key artifacts', async () => {
    const listedRuns = await inspection.listRuns(projectId)
    expect(listedRuns.ok).toBe(true)
    if (!listedRuns.ok) throw new Error('Expected run listing to succeed.')
    expect(listedRuns.value.invalidRuns).toEqual([])
    expect(listedRuns.value.runs).toHaveLength(1)
    expect(listedRuns.value.runs[0]).toMatchObject({ runId, status: 'passed' })

    const run = await inspection.getRun(projectId, runId)
    expect(run).toMatchObject({
      ok: true,
      value: { runId, status: 'passed' }
    })

    const stdout = await inspection.readLog(projectId, runId, 'fetch-data', 'stdout')
    expect(stdout).toMatchObject({
      ok: true,
      value: { content: 'downloaded 12 records\n', stream: 'stdout' }
    })
    const stderr = await inspection.readLog(projectId, runId, 'fetch-data', 'stderr')
    expect(stderr).toMatchObject({ ok: true, value: { content: 'warning only\n' } })

    const results = await inspection.listResults(projectId)
    expect(results.ok).toBe(true)
    if (!results.ok) throw new Error('Expected results listing to succeed.')
    expect(results.value.files.map(({ path }) => path)).toEqual([
      'plot.png',
      'report.pdf',
      'summary.md',
      'table.csv'
    ])
    const result = await inspection.readResult(projectId, 'summary.md')
    expect(result).toMatchObject({ ok: true, value: { content: '# Summary\n\nA real result.\n' } })

    const evidence = await inspection.listEvidence(projectId)
    expect(evidence.ok).toBe(true)
    if (!evidence.ok) throw new Error('Expected evidence listing to succeed.')
    expect(evidence.value.files.map(({ path }) => path)).toEqual(['key-results.json'])
    const evidenceFile = await inspection.readEvidence(projectId, 'key-results.json')
    expect(evidenceFile).toMatchObject({ ok: true, value: { content: '{"status":"passed"}\n' } })

    const artifacts = await inspection.listArtifacts(projectId)
    expect(artifacts.ok).toBe(true)
    if (!artifacts.ok) throw new Error('Expected artifact listing to succeed.')
    expect(artifacts.value.files.map(({ projectPath }) => projectPath)).toEqual([
      'evidence/key-results.json',
      'research/question.md',
      'results/plot.png',
      'results/report.pdf',
      'results/summary.md',
      'results/table.csv'
    ])
    expect(artifacts.value.files.some(({ projectPath }) => projectPath.startsWith('data/'))).toBe(
      false
    )
  })

  it('does not silently fall back when the requested run does not exist', async () => {
    const missing = await inspection.getRun(projectId, '22222222-2222-4222-8222-222222222222')
    expect(missing.ok).toBe(false)
    if (missing.ok) throw new Error('Expected a missing run to fail.')
    expect(missing.issues[0]).toMatchObject({ code: 'run-not-found' })

    const invalidId = await inspection.getRun(projectId, 'not-a-run')
    expect(invalidId.ok).toBe(false)
    if (invalidId.ok) throw new Error('Expected an invalid run id to fail.')
    expect(invalidId.issues[0]?.code).toBe('invalid-relative-path')
  })

  it('rejects traversal, absolute paths, encoded traversal and backslashes', async () => {
    const paths = [
      '../data/cache/raw.csv',
      '%2e%2e/data/cache/raw.csv',
      'C:/Windows/win.ini',
      '/etc/passwd',
      '..\\data\\cache\\raw.csv',
      'table.csv/../../data/cache/raw.csv'
    ]
    for (const path of paths) {
      const result = await inspection.readResult(projectId, path)
      expect(result.ok).toBe(false)
      if (result.ok) throw new Error(`Expected traversal to fail: ${path}`)
      expect(result.issues[0]?.code).toBe('invalid-relative-path')
    }
  })

  it('does not follow symlinked directories or files', async () => {
    const outside = join(fixture.root, 'outside')
    await mkdir(outside, { recursive: true })
    await writeFile(join(outside, 'secret.txt'), 'outside secret\n')
    const linkedDirectory = join(fixture.projectRoot, 'results', 'linked')
    try {
      await symlink(outside, linkedDirectory, 'junction')
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
      if (code === 'EPERM' || code === 'EACCES' || code === 'UNKNOWN') return
      throw error
    }

    const listing = await inspection.listResults(projectId)
    expect(listing.ok).toBe(true)
    if (!listing.ok) throw new Error('Expected results listing to succeed.')
    expect(listing.value.files.some(({ path }) => path.startsWith('linked/'))).toBe(false)
    expect(listing.value.skipped.some(({ path, reason }) => path === 'results/linked' && reason === 'symlink')).toBe(true)

    const escaped = await inspection.readResult(projectId, 'linked/secret.txt')
    expect(escaped.ok).toBe(false)
    if (escaped.ok) throw new Error('Expected symlink read to fail.')
    expect(escaped.issues[0]?.code).toBe('symlink-rejected')
  })

  it('rejects oversized, binary and unsupported result files', async () => {
    await writeFile(
      join(fixture.projectRoot, 'results', 'large.md'),
      Buffer.alloc(SOMA_CASE_DOCUMENT_MAX_BYTES + 1, 97)
    )
    await writeFile(
      join(fixture.projectRoot, 'results', 'binary.json'),
      Buffer.from([0x7b, 0x00, 0x7d])
    )
    await writeFile(join(fixture.projectRoot, 'results', 'tool.exe'), 'not executable\n')

    const large = await inspection.readResult(projectId, 'large.md')
    expect(large.ok).toBe(false)
    if (large.ok) throw new Error('Expected oversized file to fail.')
    expect(large.issues[0]?.code).toBe('file-too-large')

    const binary = await inspection.readResult(projectId, 'binary.json')
    expect(binary.ok).toBe(false)
    if (binary.ok) throw new Error('Expected binary file to fail.')
    expect(binary.issues[0]?.code).toBe('binary-file')

    const unsupported = await inspection.readResult(projectId, 'tool.exe')
    expect(unsupported.ok).toBe(false)
    if (unsupported.ok) throw new Error('Expected unsupported file to fail.')
    expect(unsupported.issues[0]?.code).toBe('unsupported-file-type')
  })

  it('returns an inline raster preview without treating it as text', async () => {
    const image = await inspection.readArtifact(projectId, 'results/plot.png')
    expect(image.ok).toBe(true)
    if (!image.ok) throw new Error('Expected the PNG preview to succeed.')
    expect(image.value).toMatchObject({
      area: 'results',
      bytes: png.length,
      kind: 'image',
      mediaType: 'image/png',
      path: 'plot.png',
      projectPath: 'results/plot.png'
    })
    if (image.value.kind !== 'image') throw new Error('Expected an image preview.')
    expect(image.value.dataUrl).toBe(`data:image/png;base64,${png.toString('base64')}`)
    expect(image.value.sha256).toMatch(/^[0-9a-f]{64}$/u)
  })

  it('previews SVG figures as inert source text and never hands them to a system app', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="1" height="1"/></svg>\n'
    await writeFile(join(fixture.projectRoot, 'results', 'figure.svg'), svg)

    const source = await inspection.readArtifact(projectId, 'results/figure.svg')
    expect(source).toMatchObject({
      ok: true,
      value: {
        area: 'results',
        bytes: Buffer.byteLength(svg),
        content: svg,
        kind: 'text',
        mediaType: 'image/svg+xml',
        path: 'figure.svg',
        projectPath: 'results/figure.svg'
      }
    })
    await expect(
      inspection.resolveArtifactForSystemOpen(projectId, 'results/figure.svg')
    ).rejects.toMatchObject({ code: 'unsupported-file-type' })
  })

  it('opens only signature-validated PDFs and approved artifact types in system apps', async () => {
    await expect(
      inspection.resolveArtifactForSystemOpen(projectId, 'results/report.pdf')
    ).resolves.toMatchObject({
      bytes: pdf.length,
      mediaType: 'application/pdf',
      projectPath: 'results/report.pdf'
    })

    await writeFile(join(fixture.projectRoot, 'results', 'fake.pdf'), 'not a pdf\n')
    await expect(
      inspection.resolveArtifactForSystemOpen(projectId, 'results/fake.pdf')
    ).rejects.toMatchObject({ code: 'unsupported-file-type' })
    await expect(
      inspection.resolveArtifactForSystemOpen(projectId, 'results/tool.exe')
    ).rejects.toMatchObject({ code: 'unsupported-file-type' })
    await expect(
      inspection.resolveArtifactForSystemOpen(projectId, '../data/cache/raw.csv')
    ).rejects.toMatchObject({ code: 'invalid-relative-path' })
  })
})
