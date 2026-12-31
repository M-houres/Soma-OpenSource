import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { serializeSomaResourceLock, type SomaResourceLock } from '../../shared/soma-resource-lock'
import { parseSomaCaseDataManifest, parseSomaCasePackage } from '../../shared/soma-case-package'
import { PROJECT_RESOURCES_MISMATCH_MESSAGE } from '../../shared/public-error'

import { createSomaCaseScriptLock, writeSomaCaseScriptLock } from './case-script-lock'
import { SomaCaseRunner, SomaCaseRunError } from './case-runner'
import { getSomaProjectResourceRoot } from './project-resources'

const caseId = 'runner-case-001'
const version = '1.0.0'
const projectId = 'runner-project-1'

const caseYaml = `
schemaVersion: 1
id: ${caseId}
version: ${version}
title: Runner fixture
summary: A deterministic case used to verify the real case runner.
domain: 测试
domainTags: [自动化验证]
researchQuestion: Can the case runner execute and verify a deterministic workflow?
difficulty: beginner
estimatedMinutes: 1
pricingEligibility: not-for-sale
requiredResources:
  skills:
    - id: literature-review
      required: true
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
    - id: write-result
      run: workflow/write-result.mjs
      outputs: [results/summary.json]
      successCriteria: [结果文件已写入]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 1
validation:
  path: workflow/validation.yaml
  checks:
    - id: write-result
      kind: required-value
      target: results/summary.json|"status":"ok"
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
caseId: ${caseId}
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

const writeScript = `import { mkdir, writeFile } from 'node:fs/promises'\nawait mkdir('results', { recursive: true })\nawait writeFile('results/summary.json', JSON.stringify({ status: 'ok', value: 42 }) + '\\n')\n`
const fetchScript = `process.stdout.write('fixture fetch script\\n')\n`
const variableWriteScript = `import { mkdir, readFile, writeFile } from 'node:fs/promises'\nconst values = JSON.parse(await readFile(process.env.SOMA_CASE_VARIABLES_FILE, 'utf8'))\nawait mkdir('results', { recursive: true })\nawait writeFile('results/summary.json', JSON.stringify({ status: 'ok', value: 42, multiplier: values.multiplier, runId: process.env.SOMA_CASE_RUN_ID }) + '\\n')\n`
const independentScript = `import { mkdir, writeFile } from 'node:fs/promises'\nawait mkdir('results', { recursive: true })\nawait writeFile('results/independent.txt', process.env.SOMA_CASE_RUN_ID + '\\n')\n`
const cancellableTreeScript = `import { spawn } from 'node:child_process'\nimport { mkdir, writeFile } from 'node:fs/promises'\nconst grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })\nawait mkdir('results', { recursive: true })\nawait writeFile('results/grandchild.pid', String(grandchild.pid))\nprocess.stdout.write('cancellable runner started\\n')\nsetInterval(() => {}, 1000)\n`

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'EPERM')
  }
}

const waitFor = async (predicate: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 50))
  }
  throw new Error(`Condition was not met within ${timeoutMs}ms.`)
}

const variableCaseYaml = (requiresApproval = false): string =>
  caseYaml
    .replace(
      'pricingEligibility: not-for-sale',
      `pricingEligibility: not-for-sale
variables:
  - id: multiplier
    label: Multiplier
    description: Numeric multiplier used by the dependent workflow step.
    type: number
    defaultValue: 2
    minimum: 1
    maximum: 9`
    )
    .replace(
      /workflow:\n[\s\S]*?\nvalidation:/u,
      `workflow:
  entry: workflow/steps.yaml
  validation: workflow/validation.yaml
  steps:
    - id: write-result
      run: workflow/write-result.mjs
      needs: []
      outputs: [results/summary.json]
      successCriteria: [结果文件已写入]
      requiresApproval: ${requiresApproval ? 'true' : 'false'}
      skippable: false
      estimatedMinutes: 1
      usesVariables: [multiplier]
    - id: write-independent
      run: workflow/write-independent.mjs
      needs: []
      outputs: [results/independent.txt]
      successCriteria: [独立输出已写入]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 1
validation:`
    )

type Fixture = Readonly<{
  dataRoot: string
  projectRoot: string
}>

let fixture: Fixture
let runner: SomaCaseRunner

const writeFiles = async (root: string, files: Readonly<Record<string, string>>): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, ...path.split('/'))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content, 'utf8')
  }
}

const lockWithSkill = (includeSkill = true, contentDigest = 'a'.repeat(64)): SomaResourceLock => ({
  schemaVersion: 1,
  resources: includeSkill
    ? [
        {
          kind: 'skill',
          id: 'literature-review',
          version: '1.0.0',
          contentDigest,
          source: 'featured',
          snapshotId: null
        }
      ]
    : []
})

const setupProject = async (
  options: {
    caseContent?: string
    files?: Readonly<Record<string, string>>
  } = {}
): Promise<Fixture> => {
  const dataRoot = await mkdtemp(join(tmpdir(), 'soma-case-runner-test-'))
  const projectRoot = getSomaProjectResourceRoot(dataRoot, projectId)
  await writeFiles(projectRoot, {
    'case.yaml': options.caseContent ?? caseYaml,
    'README.md': '# Runner fixture\n',
    'data/manifest.yaml': dataManifestYaml,
    'data/fetch.mjs': fetchScript,
    'workflow/write-result.mjs': writeScript,
    ...options.files,
    '.soma-case/import.json': `${JSON.stringify(
      {
        schemaVersion: 1,
        caseId,
        version,
        title: 'Runner fixture',
        importedAt: new Date().toISOString()
      },
      null,
      2
    )}\n`,
    'resources.lock.yaml': serializeSomaResourceLock(lockWithSkill())
  })
  const parsedPackage = parseSomaCasePackage(options.caseContent ?? caseYaml)
  const parsedManifest = parseSomaCaseDataManifest(dataManifestYaml)
  if (!parsedPackage.ok) throw new Error('Runner fixture case.yaml is invalid.')
  if (!parsedManifest.ok) throw new Error('Runner fixture data manifest is invalid.')
  await writeSomaCaseScriptLock(
    projectRoot,
    await createSomaCaseScriptLock({
      root: projectRoot,
      casePackage: parsedPackage.value,
      dataManifest: parsedManifest.value
    })
  )
  return { dataRoot, projectRoot }
}

beforeEach(async () => {
  fixture = await setupProject()
  runner = new SomaCaseRunner({
    dataRoot: fixture.dataRoot,
    getAvailableResources: async () => lockWithSkill()
  })
})

const resetProject = async (
  options: {
    caseContent?: string
    files?: Readonly<Record<string, string>>
  } = {}
): Promise<void> => {
  await rm(fixture.dataRoot, { recursive: true, force: true })
  fixture = await setupProject(options)
  runner = new SomaCaseRunner({
    dataRoot: fixture.dataRoot,
    getAvailableResources: async () => lockWithSkill()
  })
}

afterEach(async () => {
  await rm(fixture.dataRoot, { recursive: true, force: true })
})

describe('Soma case runner', () => {
  it('executes a real workflow, persists the run record and returns the latest snapshot', async () => {
    const snapshot = await runner.run(projectId)

    expect(snapshot.status).toBe('passed')
    expect(snapshot.steps).toHaveLength(1)
    expect(snapshot.steps[0]).toMatchObject({
      id: 'write-result',
      status: 'passed',
      validation: 'passed',
      exitCode: 0
    })
    await expect(
      readFile(join(fixture.projectRoot, 'results', 'summary.json'), 'utf8')
    ).resolves.toBe('{"status":"ok","value":42}\n')
    await expect(runner.latest(projectId)).resolves.toMatchObject({
      runId: snapshot.runId,
      status: 'passed'
    })
    const runDirectories = await readdir(join(fixture.projectRoot, '.soma-case', 'runs'))
    expect(runDirectories).toEqual([snapshot.runId])
  })

  it('blocks execution when a required skill is not pinned in the project lock', async () => {
    await writeFile(
      join(fixture.projectRoot, 'resources.lock.yaml'),
      serializeSomaResourceLock(lockWithSkill(false)),
      'utf8'
    )

    await expect(runner.run(projectId)).rejects.toMatchObject({
      code: 'case-run-blocked',
      message: expect.stringContaining('skill:literature-review')
    })
  })

  it('blocks execution when pinned Skill content no longer matches the current catalog', async () => {
    runner = new SomaCaseRunner({
      dataRoot: fixture.dataRoot,
      getAvailableResources: async () => lockWithSkill(true, 'b'.repeat(64))
    })

    await expect(runner.run(projectId)).rejects.toMatchObject({
      code: 'case-run-blocked',
      message: PROJECT_RESOURCES_MISMATCH_MESSAGE
    })
    await expect(runner.latest(projectId)).resolves.toBeNull()
  })

  it('blocks execution when the data fetch script is missing', async () => {
    await rm(join(fixture.projectRoot, 'data', 'fetch.mjs'))

    await expect(runner.run(projectId)).rejects.toMatchObject({
      code: 'case-project-invalid',
      message: expect.stringContaining('data/fetch.mjs')
    })
  })

  it('blocks execution when a locked workflow script changed after import', async () => {
    await writeFile(join(fixture.projectRoot, 'workflow', 'write-result.mjs'), 'process.exit(7)\n')

    await expect(runner.run(projectId)).rejects.toMatchObject({
      code: 'case-project-invalid',
      message: expect.stringContaining('changed after import')
    })
    await expect(runner.latest(projectId)).resolves.toBeNull()
  })

  it('records a failed step and exposes it as the latest run', async () => {
    await resetProject({
      files: {
        'workflow/write-result.mjs': 'process.exit(7)\n'
      }
    })

    await expect(runner.run(projectId)).rejects.toBeInstanceOf(SomaCaseRunError)
    await expect(runner.latest(projectId)).resolves.toMatchObject({
      status: 'failed',
      steps: [
        expect.objectContaining({
          id: 'write-result',
          status: 'failed',
          validation: 'not-run',
          exitCode: 7
        })
      ]
    })
  })

  it('refuses a concurrent run when the project run lock already exists', async () => {
    const lockPath = join(fixture.projectRoot, '.soma-case', 'run.lock')
    await mkdir(dirname(lockPath), { recursive: true })
    await writeFile(lockPath, 'busy\n', 'utf8')

    await expect(runner.run(projectId)).rejects.toMatchObject({
      code: 'case-run-conflict'
    })
  })

  it('cancels the active run, stops the process tree, keeps partial logs and releases the lock', async () => {
    await resetProject({
      files: {
        'workflow/write-result.mjs': cancellableTreeScript
      }
    })
    let grandchildPid: number | undefined
    const runPromise = runner.run(projectId)
    try {
      await waitFor(async () => {
        try {
          const value = Number(
            await readFile(join(fixture.projectRoot, 'results', 'grandchild.pid'), 'utf8')
          )
          grandchildPid = Number.isSafeInteger(value) ? value : undefined
          return grandchildPid !== undefined
        } catch {
          return false
        }
      })

      await expect(
        runner.cancel(projectId, '22222222-2222-4222-8222-222222222222')
      ).resolves.toEqual({ cancelled: false })
      await expect(runner.run(projectId)).rejects.toMatchObject({ code: 'case-run-conflict' })
      await expect(runner.cancel(projectId)).resolves.toMatchObject({ cancelled: true })

      const snapshot = await runPromise
      expect(snapshot).toMatchObject({
        status: 'cancelled',
        steps: [
          expect.objectContaining({
            id: 'write-result',
            status: 'cancelled',
            validation: 'not-run'
          })
        ]
      })
      await expect(
        readFile(
          join(
            fixture.projectRoot,
            '.soma-case',
            'runs',
            snapshot.runId,
            'logs',
            'write-result.stdout.log'
          ),
          'utf8'
        )
      ).resolves.toContain('cancellable runner started')
      await expect(
        readFile(join(fixture.projectRoot, '.soma-case', 'run.lock'), 'utf8')
      ).rejects.toMatchObject({ code: 'ENOENT' })
      await waitFor(async () => !isProcessAlive(grandchildPid!))
    } finally {
      if (grandchildPid !== undefined && isProcessAlive(grandchildPid)) {
        try {
          process.kill(grandchildPid)
        } catch {
          // The assertion path owns the failure; cleanup must not mask it.
        }
      }
    }
  })

  it('recovers a stale lock from a dead process and marks the interrupted run failed', async () => {
    const staleRunId = '33333333-3333-4333-8333-333333333333'
    const startedAt = new Date(Date.now() - 60_000).toISOString()
    const staleRun = {
      runId: staleRunId,
      projectId,
      caseId,
      version,
      status: 'running',
      startedAt,
      steps: [
        {
          id: 'write-result',
          status: 'running',
          outputs: ['results/summary.json'],
          validation: 'pending'
        }
      ]
    }
    const runDirectory = join(fixture.projectRoot, '.soma-case', 'runs', staleRunId)
    await mkdir(runDirectory, { recursive: true })
    await writeFile(
      join(runDirectory, 'run.json'),
      `${JSON.stringify(staleRun, null, 2)}\n`,
      'utf8'
    )
    await writeFile(
      join(fixture.projectRoot, '.soma-case', 'run.lock'),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          projectId,
          runId: staleRunId,
          pid: 2_147_483_646,
          host: hostname(),
          startedAt
        },
        null,
        2
      )}\n`,
      'utf8'
    )

    const recoveredRun = await runner.run(projectId)
    expect(recoveredRun.status).toBe('passed')

    const interrupted = JSON.parse(await readFile(join(runDirectory, 'run.json'), 'utf8')) as {
      status: string
      message?: string
      steps: Array<{ status: string }>
    }
    expect(interrupted.status).toBe('failed')
    expect(interrupted.message).toContain('stale run lock was recovered')
    expect(interrupted.steps[0]?.status).toBe('failed')
  })

  it('recovers a legacy empty lock and closes its orphaned running record', async () => {
    const legacyRunId = '44444444-4444-4444-8444-444444444444'
    const startedAt = new Date(Date.now() - 10 * 60_000).toISOString()
    const runDirectory = join(fixture.projectRoot, '.soma-case', 'runs', legacyRunId)
    await mkdir(runDirectory, { recursive: true })
    await writeFile(
      join(runDirectory, 'run.json'),
      `${JSON.stringify(
        {
          runId: legacyRunId,
          projectId,
          caseId,
          version,
          status: 'running',
          startedAt,
          steps: [
            {
              id: 'write-result',
              status: 'running',
              outputs: ['results/summary.json'],
              validation: 'pending'
            }
          ]
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    const lockPath = join(fixture.projectRoot, '.soma-case', 'run.lock')
    await writeFile(lockPath, '', 'utf8')
    const old = new Date(Date.now() - 10 * 60_000)
    await utimes(lockPath, old, old)

    await expect(runner.run(projectId)).resolves.toMatchObject({ status: 'passed' })

    const interrupted = JSON.parse(await readFile(join(runDirectory, 'run.json'), 'utf8')) as {
      status: string
      message?: string
    }
    expect(interrupted.status).toBe('failed')
    expect(interrupted.message).toContain('stale run lock was recovered')
  })

  it('reruns dependent steps and reuses only unchanged validated outputs', async () => {
    await resetProject({
      caseContent: variableCaseYaml(),
      files: {
        'workflow/write-result.mjs': variableWriteScript,
        'workflow/write-independent.mjs': independentScript
      }
    })

    const first = await runner.run(projectId, { variables: { multiplier: 3 } })
    const firstIndependent = await readFile(
      join(fixture.projectRoot, 'results', 'independent.txt'),
      'utf8'
    )
    const second = await runner.run(projectId, {
      mode: 'incremental',
      variables: { multiplier: 4 }
    })

    expect(second.baseRunId).toBe(first.runId)
    expect(second.changedVariables).toEqual(['multiplier'])
    expect(second.steps[0]).toMatchObject({ id: 'write-result', status: 'passed' })
    expect(second.steps[0]?.reusedFromRunId).toBeUndefined()
    expect(second.steps[1]).toMatchObject({
      id: 'write-independent',
      status: 'passed',
      reusedFromRunId: first.runId
    })
    await expect(
      readFile(join(fixture.projectRoot, 'results', 'summary.json'), 'utf8')
    ).resolves.toContain(`"multiplier":4`)
    await expect(
      readFile(join(fixture.projectRoot, 'results', 'summary.json'), 'utf8')
    ).resolves.toContain(`"runId":"${second.runId}"`)
    await expect(
      readFile(join(fixture.projectRoot, 'results', 'independent.txt'), 'utf8')
    ).resolves.toBe(firstIndependent)
  })

  it('reruns an unaffected step when its output digest changed outside Soma', async () => {
    await resetProject({
      caseContent: variableCaseYaml(),
      files: {
        'workflow/write-result.mjs': variableWriteScript,
        'workflow/write-independent.mjs': independentScript
      }
    })
    await runner.run(projectId, { variables: { multiplier: 3 } })
    await writeFile(
      join(fixture.projectRoot, 'results', 'independent.txt'),
      'tampered outside Soma\n',
      'utf8'
    )

    const incremental = await runner.run(projectId, {
      mode: 'incremental',
      variables: { multiplier: 5 }
    })

    expect(incremental.steps[1]).toMatchObject({ id: 'write-independent', status: 'passed' })
    expect(incremental.steps[1]?.reusedFromRunId).toBeUndefined()
    await expect(
      readFile(join(fixture.projectRoot, 'results', 'independent.txt'), 'utf8')
    ).resolves.toBe(`${incremental.runId}\n`)
  })

  it('rejects an incremental run when no variable changed', async () => {
    await resetProject({
      caseContent: variableCaseYaml(),
      files: {
        'workflow/write-result.mjs': variableWriteScript,
        'workflow/write-independent.mjs': independentScript
      }
    })
    await runner.run(projectId, { variables: { multiplier: 3 } })

    await expect(
      runner.run(projectId, { mode: 'incremental', variables: { multiplier: 3 } })
    ).rejects.toMatchObject({
      code: 'case-run-blocked',
      message: expect.stringContaining('No case variable changed')
    })
    await expect(
      readFile(join(fixture.projectRoot, '.soma-case', 'run.lock'), 'utf8')
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects undeclared variables before creating a run', async () => {
    await resetProject({
      caseContent: variableCaseYaml(),
      files: {
        'workflow/write-result.mjs': variableWriteScript,
        'workflow/write-independent.mjs': independentScript
      }
    })

    await expect(runner.run(projectId, { variables: { undeclared: 1 } })).rejects.toMatchObject({
      code: 'case-project-invalid',
      message: expect.stringContaining('undeclared')
    })
    await expect(runner.latest(projectId)).resolves.toBeNull()
  })

  it('blocks an approval-gated affected step until it is explicitly approved', async () => {
    await resetProject({
      caseContent: variableCaseYaml(true),
      files: {
        'workflow/write-result.mjs': variableWriteScript,
        'workflow/write-independent.mjs': independentScript
      }
    })

    await expect(runner.run(projectId)).rejects.toMatchObject({ code: 'case-run-blocked' })
    await expect(runner.latest(projectId)).resolves.toMatchObject({
      status: 'failed',
      steps: expect.arrayContaining([
        expect.objectContaining({ id: 'write-result', status: 'failed' })
      ])
    })

    await expect(
      runner.run(projectId, { approvedStepIds: ['write-result'] })
    ).resolves.toMatchObject({
      status: 'passed',
      steps: expect.arrayContaining([
        expect.objectContaining({
          id: 'write-result',
          status: 'passed',
          approvedAt: expect.any(String)
        })
      ])
    })
  })
})
