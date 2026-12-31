import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'

import { strToU8, zipSync } from 'fflate'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { createProjectDbClient, migrateApplicationDatabase } from '../projects/prisma-client'
import { ProjectRepository } from '../projects/repository'

import { importSomaCaseArchive, type SomaCaseArchiveStage } from './case-archive'
import { createSomaCaseProjectCopy, type SomaCaseProjectRepository } from './case-project'
import { getSomaProjectResourceRoot } from './project-resources'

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
    fetch:
      script: data/fetch.py
      dataset_arg: primary
      expected_root: data/cache
      resume: true
      verify: sha256
    checks: [file_exists, sha256_matches, expected_columns]
`

const caseFiles: Readonly<Record<string, string>> = {
  'case.yaml': caseYaml,
  'resources.lock.yaml': 'schemaVersion: 1\nresources: []\n',
  'README.md': '# Case\n',
  'research/question.md': '# Research question\n\nWhich genes are reproducible candidates?\n',
  'data/manifest.yaml': dataManifestYaml,
  'data/examples/demo.csv': 'gene,value\nTP53,1\n',
  'data/fetch.py': 'print("fetch")\n',
  'workflow/steps.yaml': 'steps: []\n',
  'workflow/validation.yaml': 'checks: []\n',
  'results/summary.csv': 'gene,value\nTP53,1\n',
  'evidence/README.md': '# Evidence\n',
  'exports/README.md': '# Exports\n'
}

let storageRoot = ''
let client: ReturnType<typeof createProjectDbClient>
let repository: ProjectRepository
const fixtureRoots: string[] = []

const writeFiles = async (root: string, files: Readonly<Record<string, string>>): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const destination = join(root, ...path.split('/'))
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, content)
  }
}

const createFixtureRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-project-test-'))
  fixtureRoots.push(root)
  return root
}

const writeDirectoryCase = async (): Promise<Readonly<{ root: string; source: string }>> => {
  const root = await createFixtureRoot()
  const source = join(root, 'case')
  await mkdir(source)
  await writeFiles(source, caseFiles)
  return { root, source }
}

const writeZipCase = async (): Promise<Readonly<{ root: string; source: string }>> => {
  const root = await createFixtureRoot()
  const source = join(root, 'case.zip')
  const entries: Record<string, Uint8Array> = Object.fromEntries(
    Object.entries(caseFiles).map(([path, content]) => [path, strToU8(content)])
  )
  await writeFile(source, Buffer.from(zipSync(entries)))
  return { root, source }
}

const importStage = async (source: string, fixtureRoot: string): Promise<SomaCaseArchiveStage> => {
  const result = await importSomaCaseArchive(source, {
    stagingRoot: join(fixtureRoot, 'staging')
  })
  if (!result.ok) throw new Error(result.issues.map((issue) => issue.message).join('\n'))
  return result.value
}

const snapshotTree = async (root: string): Promise<Readonly<Record<string, string>>> => {
  const files: Record<string, string> = {}

  const visit = async (current: string): Promise<void> => {
    const entries = await readdir(current, { withFileTypes: true })
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const absolutePath = join(current, entry.name)
      if (entry.isDirectory()) {
        await visit(absolutePath)
        continue
      }
      const path = relative(root, absolutePath).replaceAll('\\', '/')
      files[path] = createHash('sha256')
        .update(await readFile(absolutePath))
        .digest('hex')
    }
  }

  await visit(root)
  return files
}

beforeAll(async () => {
  storageRoot = await mkdtemp(join(tmpdir(), 'soma-case-project-db-'))
  client = createProjectDbClient(storageRoot)
  await migrateApplicationDatabase(client)
  repository = new ProjectRepository(() => Promise.resolve(client))
}, 30_000)

afterEach(async () => {
  await client.project.deleteMany()
  await rm(join(storageRoot, 'projects'), { recursive: true, force: true })
  await Promise.all(
    fixtureRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})

afterAll(async () => {
  await client.$disconnect()
  await rm(storageRoot, { recursive: true, force: true })
})

describe('Soma case project copy', () => {
  it('creates a real Project and materializes a directory case without changing either source', async () => {
    const { root, source } = await writeDirectoryCase()
    const sourceBefore = await snapshotTree(source)
    const stage = await importStage(source, root)
    const stageBefore = await snapshotTree(stage.stagingDirectory)

    const result = await createSomaCaseProjectCopy(stage, {
      projectRepository: repository,
      dataRoot: storageRoot
    })

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.issues.map((issue) => issue.message).join('\n'))

    const projectPath = getSomaProjectResourceRoot(storageRoot, result.value.projectId)
    expect(result.value.projectPath).toBe(projectPath)
    expect(result.value.summary).toEqual(stage.summary)

    const row = await client.project.findUnique({ where: { id: result.value.projectId } })
    expect(row).not.toBeNull()
    expect(row).toMatchObject({
      id: result.value.projectId,
      name: stage.casePackage.title,
      description: stage.casePackage.summary,
      isExample: false,
      pinned: false,
      archivedAt: null,
      deletedAt: null
    })

    const projectTree = { ...(await snapshotTree(projectPath)) }
    expect(projectTree['.soma-case/import.json']).toBeTruthy()
    expect(projectTree['.soma-case/scripts.lock.json']).toBeTruthy()
    delete projectTree['.soma-case/import.json']
    delete projectTree['.soma-case/scripts.lock.json']
    expect(projectTree).toEqual(stageBefore)
    await expect(
      readFile(join(projectPath, '.soma-case', 'import.json'), 'utf8')
    ).resolves.toContain(`"caseId": "${stage.casePackage.id}"`)
    const scriptLock = JSON.parse(
      await readFile(join(projectPath, '.soma-case', 'scripts.lock.json'), 'utf8')
    ) as { schemaVersion: number; scripts: readonly Record<string, unknown>[] }
    expect(scriptLock.schemaVersion).toBe(1)
    expect(scriptLock.scripts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'data/fetch.py', runtime: 'python' })
      ])
    )
    expect(await readdir(join(storageRoot, 'projects'))).toEqual([result.value.projectId])
    expect(await snapshotTree(source)).toEqual(sourceBefore)
    expect(await snapshotTree(stage.stagingDirectory)).toEqual(stageBefore)
  })

  it('materializes a zip-sourced stage and applies explicit project metadata', async () => {
    const { root, source } = await writeZipCase()
    const stage = await importStage(source, root)
    expect(stage.sourceKind).toBe('zip')

    const result = await createSomaCaseProjectCopy(stage, {
      projectRepository: repository,
      dataRoot: storageRoot,
      projectName: 'ZIP 案例研究副本',
      projectDescription: '用户自己的项目说明'
    })

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.issues.map((issue) => issue.message).join('\n'))

    const row = await client.project.findUnique({ where: { id: result.value.projectId } })
    expect(row).toMatchObject({
      name: 'ZIP 案例研究副本',
      description: '用户自己的项目说明'
    })
    await expect(readFile(join(result.value.projectPath, 'case.yaml'), 'utf8')).resolves.toBe(
      caseYaml
    )
  })

  it('revalidates staging content and creates no Project when case.yaml was removed', async () => {
    const { root, source } = await writeDirectoryCase()
    const stage = await importStage(source, root)
    await rm(join(stage.stagingDirectory, 'case.yaml'))

    const result = await createSomaCaseProjectCopy(stage, {
      projectRepository: repository,
      dataRoot: storageRoot
    })

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected the tampered stage to fail.')
    expect(result.issues.some((issue) => issue.code === 'case-copy-failed')).toBe(true)
    expect(await client.project.count()).toBe(0)
    await expect(readdir(join(storageRoot, 'projects'))).resolves.toEqual([])
  })

  it('rejects a stage whose summary no longer matches its validated package', async () => {
    const { root, source } = await writeDirectoryCase()
    const stage = await importStage(source, root)
    const altered = {
      ...stage,
      summary: { ...stage.summary, version: '9.9.9' }
    }

    const result = await createSomaCaseProjectCopy(altered, {
      projectRepository: repository,
      dataRoot: storageRoot
    })

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected the altered stage to fail.')
    expect(result.issues[0]?.code).toBe('invalid-stage')
    expect(await client.project.count()).toBe(0)
  })

  it('rolls back the real Project record and temporary copy on a target path conflict', async () => {
    const { root, source } = await writeDirectoryCase()
    const stage = await importStage(source, root)

    const collidingRepository: SomaCaseProjectRepository = {
      async create(request) {
        const project = await repository.create(request)
        await mkdir(getSomaProjectResourceRoot(storageRoot, project.id), { recursive: true })
        return project
      },
      async delete(id) {
        return repository.delete(id)
      }
    }

    const result = await createSomaCaseProjectCopy(stage, {
      projectRepository: collidingRepository,
      dataRoot: storageRoot
    })

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected the target path conflict to fail.')
    expect(result.issues.some((issue) => issue.code === 'project-path-conflict')).toBe(true)

    const rows = await client.project.findMany()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.deletedAt).not.toBeNull()

    const projectEntries = await readdir(join(storageRoot, 'projects'))
    expect(projectEntries.filter((name) => name.startsWith('soma-case-import-'))).toEqual([])
    expect(projectEntries).toEqual([rows[0]!.id])
  })

  it('cleans the temporary case copy when Project creation fails', async () => {
    const { root, source } = await writeDirectoryCase()
    const stage = await importStage(source, root)
    let deleteCalls = 0

    const failingRepository: SomaCaseProjectRepository = {
      async create() {
        throw new Error('database unavailable')
      },
      async delete() {
        deleteCalls += 1
        return undefined
      }
    }

    const result = await createSomaCaseProjectCopy(stage, {
      projectRepository: failingRepository,
      dataRoot: storageRoot
    })

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected Project creation to fail.')
    expect(result.issues[0]?.code).toBe('project-create-failed')
    expect(deleteCalls).toBe(0)
    expect(await client.project.count()).toBe(0)
    await expect(readdir(join(storageRoot, 'projects'))).resolves.toEqual([])
  })

  it('surfaces a rollback failure instead of hiding it', async () => {
    const { root, source } = await writeDirectoryCase()
    const stage = await importStage(source, root)

    const failingRollbackRepository: SomaCaseProjectRepository = {
      async create(request) {
        const project = await repository.create(request)
        await mkdir(getSomaProjectResourceRoot(storageRoot, project.id), { recursive: true })
        return project
      },
      async delete() {
        throw new Error('rollback blocked')
      }
    }

    const result = await createSomaCaseProjectCopy(stage, {
      projectRepository: failingRollbackRepository,
      dataRoot: storageRoot
    })

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected the target path conflict to fail.')
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'project-path-conflict',
      'rollback-failed'
    ])
    expect(await client.project.count()).toBe(1)
    expect(
      (await readdir(join(storageRoot, 'projects'))).filter((name) =>
        name.startsWith('soma-case-import-')
      )
    ).toEqual([])
  })
})
