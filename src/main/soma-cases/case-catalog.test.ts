import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Project } from '../../shared/projects'

import type { ProjectRepository } from '../projects/repository'

import { SomaCaseCatalog } from './case-catalog'
import { computeSomaCaseContentDigest } from './case-content-digest'
import { getSomaProjectResourceRoot } from './project-resources'

const makeCaseYaml = (id: string, title: string): string => `
schemaVersion: 1
id: ${id}
version: 1.0.0
title: ${title}
summary: A verified catalog fixture for the local case store.
domain: 测试
domainTags: [目录验证]
researchQuestion: Does the local case catalog expose only verified cases?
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
    - id: inspect
      run: workflow/inspect.mjs
      outputs: [results/summary.json]
      successCriteria: [结果已生成]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 1
validation:
  path: workflow/validation.yaml
  checks:
    - id: inspect
      kind: file-exists
      target: results/summary.json
exports:
  soma: true
  codex: true
  generic: true
compatibility:
  somaMinVersion: 1.0.0
  operatingSystems: [windows]
  runtimes: [node]
`

const makeManifest = (id: string): string => `
schemaVersion: 1
caseId: ${id}
datasets:
  - id: primary
    name: Fixture data
    source:
      name: Example
      url: https://example.com/data
      version: "2026-10-01"
    access: public
    requiredCredentials: none
    redistribution: not-bundled
    license:
      name: Example license
      url: https://example.com/license
      allowsCaseSale: allowed
      userMustReview: true
    files:
      - path: data/cache.json
        required: true
        sizeBytes: 1
        sha256: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
    fetch:
      script: data/fetch.mjs
      datasetArg: primary
      expectedRoot: data/cache
      resume: true
      verify: sha256
    checks: [file-exists, sha256-matches]
`

const writeFiles = async (root: string, files: Readonly<Record<string, string>>): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, ...path.split('/'))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content, 'utf8')
  }
}

const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex')

const digestFiles = (
  files: readonly { path: string; bytes: number; sha256: string }[],
  domain: string
): string => {
  const digest = createHash('sha256').update(`${domain}\0`)
  for (const file of files) {
    digest.update(file.path)
    digest.update('\0')
    digest.update(String(file.bytes))
    digest.update('\0')
    digest.update(file.sha256)
    digest.update('\n')
  }
  return digest.digest('hex')
}

class MemoryProjectRepository {
  private readonly projects = new Map<string, Project>()
  private sequence = 0

  async create(request: { name: string; description?: string }): Promise<Project> {
    const now = Date.now()
    const project: Project = {
      id: `project-${++this.sequence}`,
      name: request.name,
      description: request.description ?? '',
      isExample: false,
      pinned: false,
      createdAt: now,
      updatedAt: now
    }
    this.projects.set(project.id, project)
    return project
  }

  async get(id: string): Promise<Project | null> {
    return this.projects.get(id) ?? null
  }

  async delete(id: string): Promise<void> {
    this.projects.delete(id)
  }
}

let root: string
let catalogRoot: string
let dataRoot: string
let repository: MemoryProjectRepository

const writeCase = async (id: string, title: string, verified: boolean): Promise<string> => {
  const source = join(catalogRoot, id, '1.0.0')
  const summary = `${JSON.stringify({ caseId: id, status: 'passed' }, null, 2)}\n`
  await writeFiles(source, {
    'case.yaml': makeCaseYaml(id, title),
    'resources.lock.yaml': 'schemaVersion: 1\nresources: []\n',
    'README.md': `# ${title}\n\n## 边界\n- 不能用于临床决策。\n`,
    'research/question.md': '# 研究问题\n\n验证目录投影是否来自真实案例资产。\n',
    'research/protocol.md': '# 研究方案\n\n读取锁定数据，执行检查并记录结果。\n',
    'data/manifest.yaml': makeManifest(id),
    'data/fetch.mjs': `process.stdout.write('fixture fetch\\n')\n`,
    'workflow/inspect.mjs': `process.stdout.write('fixture run\\n')\n`,
    'workflow/steps.yaml': 'steps: []\n',
    'workflow/validation.yaml': 'checks: []\n',
    'results/summary.json': summary,
    'results/summary.md': '# 结果\n\n## 限制与证据边界\n- 结果仅用于目录契约测试。\n',
    'evidence/README.md': '# Evidence\n\nVerification evidence is generated by the package verifier.\n',
    'exports/README.md': '# Exports\n\nExported research packages are written here.\n'
  })
  await writeFiles(source, {
    'results/manifest.json': `${JSON.stringify(
      {
        files: [
          {
            path: 'results/summary.json',
            bytes: Buffer.byteLength(summary),
            sha256: sha256(summary)
          }
        ]
      },
      null,
      2
    )}\n`
  })
  if (verified) {
    const content = await computeSomaCaseContentDigest(source)
    const generatedPath = (path: string): boolean =>
      path.startsWith('results/') ||
      path.startsWith('data/cache/') ||
      path === 'evidence/run-summary.json' ||
      path === 'evidence/verification.json'
    const inputFiles = content.files.filter((file) => !generatedPath(file.path))
    const resultFiles = [content.files.find((file) => file.path === 'results/summary.json')!]
    const runId = '11111111-1111-4111-8111-111111111111'
    const startedAt = '2026-10-22T00:00:00.000Z'
    const commands = [
      {
        step: 'inspect',
        command: 'node workflow/inspect.mjs',
        exitCode: 0,
        durationMs: 1,
        stdoutSha256: sha256('fixture run\n'),
        stderrSha256: sha256('')
      }
    ]
    await writeFiles(source, {
      'evidence/verification.json': `${JSON.stringify(
        {
          schemaVersion: 2,
          verificationMode: 'executed',
          runId,
          caseId: id,
          version: '1.0.0',
          caseDigest: content.digest,
          status: 'passed',
          startedAt,
          verifiedAt: '2026-10-22T00:00:00.000Z',
          summary: 'Real fixture execution passed.',
          sourceVerification: 'full',
          outputs: content.files,
          attestation: {
            kind: 'soma-case-execution-attestation-v1',
            runId,
            verifier: { name: 'soma-case-verifier', version: '1.0.0' },
            environment: {
              node: process.version,
              platform: process.platform,
              arch: process.arch,
              osRelease: 'fixture'
            },
            startedAt,
            completedAt: '2026-10-22T00:00:00.000Z',
            inputDigest: digestFiles(inputFiles, 'soma-case-input-v1'),
            outputDigest: digestFiles(resultFiles, 'soma-case-output-v1'),
            commandsDigest: sha256(JSON.stringify(commands)),
            commands
          }
        },
        null,
        2
      )}\n`
    })
  }
  return source
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'soma-case-catalog-test-'))
  catalogRoot = join(root, 'catalog')
  dataRoot = join(root, 'data')
  await mkdir(dataRoot, { recursive: true })
  repository = new MemoryProjectRepository()
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('Soma local case catalog', () => {
  it('lists only cases with a passed verification record', async () => {
    await writeCase('verified-case-001', '已验证案例', true)
    await writeCase('draft-case-001', '未验证案例', false)

    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(catalog.list()).resolves.toEqual([
      expect.objectContaining({
        id: 'verified-case-001',
        title: '已验证案例',
        detailStatus: 'complete',
        research: expect.objectContaining({
          question: 'Does the local case catalog expose only verified cases?',
          dataSources: [
            expect.objectContaining({
              id: 'primary',
              provider: 'Example',
              fileCount: 1,
              totalBytes: 1
            })
          ],
          protocol: expect.stringContaining('读取锁定数据'),
          resultSummary: expect.stringContaining('结果'),
          limitations: expect.stringContaining('结果仅用于目录契约测试'),
          workflow: [expect.objectContaining({ id: 'inspect', run: 'workflow/inspect.mjs' })],
          deliverables: expect.arrayContaining([
            expect.objectContaining({ path: 'research/question.md', kind: 'research' })
          ]),
          exports: ['soma', 'codex', 'generic']
        }),
        workflowSteps: [expect.objectContaining({ id: 'inspect', requiresApproval: false })],
        verification: {
          status: 'passed',
          verifiedAt: '2026-10-22T00:00:00.000Z',
          evidencePath: 'evidence/verification.json'
        }
      })
    ])
  })

  it('invalidates verification when any non-verification package content changes', async () => {
    const source = await writeCase('tampered-case-001', '内容被修改的案例', true)
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(catalog.list()).resolves.toHaveLength(1)
    await writeFile(join(source, 'README.md'), '# changed after verification\n', 'utf8')
    await expect(catalog.list()).resolves.toEqual([])
    await expect(
      catalog.importCase({ caseId: 'tampered-case-001', version: '1.0.0' })
    ).rejects.toMatchObject({ code: 'case-not-verified' })
  })

  it('does not invalidate verification when a local raw-data cache is present', async () => {
    const source = await writeCase('cached-case-001', '带本地缓存的案例', true)
    await mkdir(join(source, 'data', 'cache'), { recursive: true })
    await writeFile(join(source, 'data', 'cache', 'raw-source.pdb'), 'local cache\n', 'utf8')

    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(catalog.list()).resolves.toEqual([
      expect.objectContaining({
        id: 'cached-case-001',
        verification: expect.objectContaining({ status: 'passed' })
      })
    ])
  })

  it('rejects a legacy self-asserted verification record', async () => {
    const source = await writeCase('legacy-case-001', '旧验证案例', true)
    await writeFile(
      join(source, 'evidence', 'verification.json'),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          caseId: 'legacy-case-001',
          version: '1.0.0',
          caseDigest: 'a'.repeat(64),
          status: 'passed',
          verifiedAt: '2026-10-22T00:00:00.000Z',
          summary: 'This record only asserts a result.'
        },
        null,
        2
      )}\n`,
      'utf8'
    )

    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(catalog.list()).resolves.toEqual([])
    await expect(
      catalog.importCase({ caseId: 'legacy-case-001', version: '1.0.0' })
    ).rejects.toMatchObject({ code: 'case-not-verified' })
  })

  it('rejects a verified case when the installed Soma version is below its minimum', async () => {
    await writeCase('future-case-001', '未来版本案例', true)
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      somaVersion: '0.9.0',
      platform: 'win32',
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(
      catalog.importCase({ caseId: 'future-case-001', version: '1.0.0' })
    ).rejects.toMatchObject({
      code: 'case-incompatible',
      message: expect.stringContaining('requires Soma 1.0.0')
    })
  })

  it('rejects a verified case on an unsupported operating system', async () => {
    await writeCase('windows-case-001', '仅 Windows 案例', true)
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      somaVersion: '1.0.0',
      platform: 'linux',
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(
      catalog.importCase({ caseId: 'windows-case-001', version: '1.0.0' })
    ).rejects.toMatchObject({
      code: 'case-incompatible',
      message: expect.stringContaining('windows')
    })
  })

  it('imports a verified case into a real project once and reuses the receipt on repeat import', async () => {
    const source = await writeCase('verified-case-002', '可导入案例', true)
    const prepareProjectResources = vi.fn(async () => undefined)
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources
    })

    const first = await catalog.importCase({ caseId: 'verified-case-002', version: '1.0.0' })
    expect(first.output).toMatchObject({
      caseId: 'verified-case-002',
      version: '1.0.0',
      created: true
    })
    expect(first.project.name).toBe('可导入案例')
    const projectRoot = getSomaProjectResourceRoot(dataRoot, first.project.id)
    await expect(readFile(join(projectRoot, 'case.yaml'), 'utf8')).resolves.toBe(
      makeCaseYaml('verified-case-002', '可导入案例')
    )
    await expect(
      readFile(join(projectRoot, '.soma-case', 'import.json'), 'utf8')
    ).resolves.toContain('"caseId": "verified-case-002"')

    const second = await catalog.importCase({ caseId: 'verified-case-002', version: '1.0.0' })
    expect(second.output).toMatchObject({
      projectId: first.project.id,
      created: false
    })
    expect(prepareProjectResources).toHaveBeenCalledTimes(1)
    expect(prepareProjectResources).toHaveBeenCalledWith(first.project.id)
    expect((await repository.get(first.project.id))?.id).toBe(first.project.id)
    expect(source).toContain('verified-case-002')
  })

  it('rolls the case Project back when its real resources cannot be pinned', async () => {
    await writeCase('verified-case-003', '资源缺失案例', true)
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => {
        throw new Error('Required case resources are unavailable: skill:missing-skill.')
      }
    })

    await expect(
      catalog.importCase({ caseId: 'verified-case-003', version: '1.0.0' })
    ).rejects.toMatchObject({
      code: 'case-import-failed',
      message: expect.stringContaining('skill:missing-skill')
    })
    await expect(repository.get('project-1')).resolves.toBeNull()
  })

  it('rejects an unverified version without creating a project', async () => {
    await writeCase('draft-case-002', '不可导入案例', false)
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(
      catalog.importCase({ caseId: 'draft-case-002', version: '1.0.0' })
    ).rejects.toMatchObject({ code: 'case-not-verified' })
    await expect(repository.get('project-1')).resolves.toBeNull()
  })

  it('omits a verified case that does not carry its author resource lock', async () => {
    const source = await writeCase('unlocked-case-001', '缺少资源锁的案例', true)
    await rm(join(source, 'resources.lock.yaml'))
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(catalog.list()).resolves.toEqual([])
    await expect(
      catalog.importCase({ caseId: 'unlocked-case-001', version: '1.0.0' })
    ).rejects.toMatchObject({ code: 'case-not-found' })
    await expect(repository.get('project-1')).resolves.toBeNull()
  })

  it('distinguishes a missing Project receipt from a corrupted one', async () => {
    const project = await repository.create({ name: 'Receipt inspection' })
    const projectRoot = getSomaProjectResourceRoot(dataRoot, project.id)
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(catalog.inspectImportedProjectReceipt(project.id)).resolves.toEqual({
      status: 'missing'
    })

    const metadataDirectory = join(projectRoot, '.soma-case')
    await mkdir(metadataDirectory, { recursive: true })
    await writeFile(
      join(metadataDirectory, 'import.json'),
      JSON.stringify({
        schemaVersion: 1,
        caseId: 'receipt-case-001',
        version: '1.0.0',
        title: 'Receipt case',
        importedAt: '2026-10-22T00:00:00.000Z',
        entitlementAccountId: '11111111-1111-4111-8111-111111111111'
      }),
      'utf8'
    )
    await expect(catalog.inspectImportedProjectReceipt(project.id)).resolves.toMatchObject({
      status: 'valid',
      receipt: { caseId: 'receipt-case-001' }
    })

    await writeFile(join(metadataDirectory, 'import.json'), '{not-json', 'utf8')
    await expect(catalog.inspectImportedProjectReceipt(project.id)).resolves.toEqual({
      status: 'invalid'
    })
    await expect(catalog.getImportedProjectReceipt(project.id)).resolves.toBeUndefined()

    await writeFile(
      join(metadataDirectory, 'import.json'),
      JSON.stringify({ schemaVersion: 1, caseId: 'receipt-case-001' }),
      'utf8'
    )
    await expect(catalog.inspectImportedProjectReceipt(project.id)).resolves.toEqual({
      status: 'invalid'
    })
  })

  it('fails closed when the receipt metadata directory is a symbolic link', async () => {
    const project = await repository.create({ name: 'Symlinked receipt' })
    const projectRoot = getSomaProjectResourceRoot(dataRoot, project.id)
    const externalMetadata = join(root, 'external-case-metadata')
    await mkdir(projectRoot, { recursive: true })
    await mkdir(externalMetadata, { recursive: true })
    await writeFile(
      join(externalMetadata, 'import.json'),
      JSON.stringify({
        schemaVersion: 1,
        caseId: 'receipt-case-002',
        version: '1.0.0',
        title: 'External receipt',
        importedAt: '2026-10-22T00:00:00.000Z'
      }),
      'utf8'
    )
    await symlink(
      externalMetadata,
      join(projectRoot, '.soma-case'),
      process.platform === 'win32' ? 'junction' : 'dir'
    )
    const catalog = new SomaCaseCatalog({
      catalogRoot,
      dataRoot,
      projectRepository: repository as unknown as Pick<
        ProjectRepository,
        'create' | 'delete' | 'get'
      >,
      prepareProjectResources: async () => undefined
    })

    await expect(catalog.inspectImportedProjectReceipt(project.id)).resolves.toEqual({
      status: 'invalid'
    })
  })
})
