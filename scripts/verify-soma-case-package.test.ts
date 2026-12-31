import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const repoRoot = process.cwd()
const verifier = join(repoRoot, 'scripts', 'verify-soma-case-package.mjs')

const writeFiles = async (root: string, files: Readonly<Record<string, string>>): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, ...path.split('/'))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content, 'utf8')
  }
}

type SourceFixtureOptions = {
  withSources?: boolean
  lockSize?: number
  manifestDerivedFrom?: string
  lockDerivedFrom?: string
}

const makeCase = async (
  root: string,
  {
    withSources = false,
    lockSize,
    manifestDerivedFrom,
    lockDerivedFrom
  }: SourceFixtureOptions = {}
): Promise<void> => {
  const source = 'fixed-source\n'
  const sourceBytes = Buffer.byteLength(source)
  const sourceSha256 = createHash('sha256').update(source).digest('hex')
  const effectiveLockSize = lockSize ?? sourceBytes
  await writeFiles(root, {
    'case.yaml': `schemaVersion: 1
id: audit-fixture-001
version: 1.0.0
${withSources ? 'dataManifest:\n  manifestPath: data/manifest.yaml\n' : ''}workflow:
  entry: workflow/steps.yaml
  validation: workflow/validation.yaml
  steps:
    - id: produce
      run: workflow/produce.mjs
      outputs:
        - results/summary.json
        - results/validation.json
        - results/manifest.json
`,
    'workflow/steps.yaml': 'steps:\n  - produce\n',
    'workflow/validation.yaml': 'checks: []\n',
    'workflow/produce.mjs': `
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = process.env.SOMA_CASE_PROJECT_ROOT
const results = join(root, 'results')
await mkdir(results, { recursive: true })
const summary = '{"ok":true}\\n'
const validation = '{"status":"passed","caseId":"audit-fixture-001","checks":{}}\\n'
await writeFile(join(results, 'summary.json'), summary, 'utf8')
await writeFile(join(results, 'validation.json'), validation, 'utf8')
const sha256 = createHash('sha256').update(summary).digest('hex')
await writeFile(
  join(results, 'manifest.json'),
  JSON.stringify({
    files: [{ path: 'results/summary.json', bytes: Buffer.byteLength(summary), sha256 }]
  }) + '\\n',
  'utf8'
)
`,
    ...(withSources
      ? {
          'data/cache/source.txt': source,
          'data/manifest.yaml': `schemaVersion: 1
caseId: audit-fixture-001
datasets:
  - id: fixture-source
    source:
      url: https://example.test/source.txt
    files:
      - path: data/cache/source.txt
        sizeBytes: ${sourceBytes}
        sha256: ${sourceSha256}
${manifestDerivedFrom ? `        derivedFrom: ${manifestDerivedFrom}\n` : ''}
`,
          'data/source-lock.json': `${JSON.stringify(
            {
              schemaVersion: 1,
              caseId: 'audit-fixture-001',
              datasets: [
                {
                  id: 'fixture-source',
                  url: 'https://example.test/source.txt',
                  path: 'data/cache/source.txt',
                  sizeBytes: effectiveLockSize,
                  sha256: sourceSha256,
                  ...(lockDerivedFrom ? { derivedFrom: lockDerivedFrom } : {})
                }
              ]
            },
            null,
            2
          )}\n`
        }
      : {})
  })
}

const run = (caseRoot: string, mode?: string, extraArgs: string[] = []) => {
  const args = [verifier, '--case', caseRoot]
  if (mode) args.push('--mode', mode)
  args.push(...extraArgs)
  return spawnSync(process.execPath, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 30_000,
    windowsHide: true
  })
}

describe('case package verification modes', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'soma-case-verifier-test-'))
    await makeCase(root)
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('refuses to write verification without an explicit mode', async () => {
    const result = run(root)
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('Specify --mode')
    await expect(
      readFile(join(root, 'evidence', 'verification.json'), 'utf8')
    ).rejects.toMatchObject({
      code: 'ENOENT'
    })
  })

  it('issues execution-bound verification and audits it without rewriting evidence', async () => {
    const executed = run(root, 'execute')
    expect(executed.status, executed.stderr).toBe(0)
    const verificationPath = join(root, 'evidence', 'verification.json')
    const before = await readFile(verificationPath, 'utf8')
    const beforeStat = await stat(verificationPath)
    const verification = JSON.parse(before) as {
      schemaVersion: number
      verificationMode: string
      runId: string
      attestation: { inputDigest: string; outputDigest: string; commandsDigest: string }
    }

    expect(verification).toMatchObject({
      schemaVersion: 2,
      verificationMode: 'executed',
      runId: expect.stringMatching(/^[0-9a-f-]{36}$/u)
    })
    expect(verification.attestation.inputDigest).toMatch(/^[0-9a-f]{64}$/u)
    expect(verification.attestation.outputDigest).toMatch(/^[0-9a-f]{64}$/u)
    expect(verification.attestation.commandsDigest).toMatch(/^[0-9a-f]{64}$/u)

    const audited = run(root, 'audit')
    expect(audited.status, audited.stderr).toBe(0)
    expect(JSON.parse(audited.stdout.trim())).toMatchObject({
      status: 'audit-passed',
      runId: verification.runId
    })
    expect(await readFile(verificationPath, 'utf8')).toBe(before)
    expect((await stat(verificationPath)).mtimeMs).toBe(beforeStat.mtimeMs)
  })

  it('rejects audit after a result file changes', async () => {
    expect(run(root, 'execute').status).toBe(0)
    await writeFile(join(root, 'results', 'summary.json'), '{"ok":false}\n', 'utf8')

    const audited = run(root, 'audit')
    expect(audited.status).not.toBe(0)
    expect(audited.stderr).toMatch(/Result hash mismatch|does not match/)
  })

  it('rejects a data manifest that disagrees with the source lock', async () => {
    await makeCase(root, { withSources: true, lockSize: 999 })
    const executed = run(root, 'execute')
    expect(executed.status, executed.stderr).not.toBe(0)
    expect(executed.stderr).toContain('disagree on sizeBytes')
  })

  it('rejects a derived-file provenance mismatch between both ledgers', async () => {
    await makeCase(root, { withSources: true, lockDerivedFrom: 'platform' })
    const executed = run(root, 'execute')
    expect(executed.status, executed.stderr).not.toBe(0)
    expect(executed.stderr).toContain('disagree on derivedFrom')
  })

  it('retains source snapshots after execution so strict audit can pass', async () => {
    await makeCase(root, { withSources: true })
    const executed = run(root, 'execute')
    expect(executed.status, executed.stderr).toBe(0)

    const strictAudit = run(root, 'audit')
    expect(strictAudit.status, strictAudit.stderr).toBe(0)
    expect(JSON.parse(strictAudit.stdout.trim())).toMatchObject({
      status: 'audit-passed',
      sourceVerification: 'full'
    })

    await rm(join(root, 'data', 'cache'), { recursive: true, force: true })
    const missingStrictAudit = run(root, 'audit')
    expect(missingStrictAudit.status).not.toBe(0)
    expect(missingStrictAudit.stderr).toContain('Source snapshot is missing')

    const localOnlyAudit = run(root, 'audit', ['--allow-local-only'])
    expect(localOnlyAudit.status, localOnlyAudit.stderr).toBe(0)
    expect(JSON.parse(localOnlyAudit.stdout.trim())).toMatchObject({
      status: 'audit-passed-local-only',
      sourceVerification: 'local-only'
    })
  })

  it('removes source snapshots only when --clean-cache is explicit', async () => {
    await makeCase(root, { withSources: true })
    const executed = run(root, 'execute', ['--clean-cache'])
    expect(executed.status, executed.stderr).toBe(0)
    await expect(stat(join(root, 'data', 'cache'))).rejects.toMatchObject({ code: 'ENOENT' })

    const strictAudit = run(root, 'audit')
    expect(strictAudit.status).not.toBe(0)
    expect(strictAudit.stderr).toContain('Source snapshot is missing')
  })

  it('rejects --clean-cache outside execute mode', () => {
    const audited = run(root, 'audit', ['--clean-cache'])
    expect(audited.status).not.toBe(0)
    expect(audited.stderr).toContain('--clean-cache can only be used with --mode execute')
  })
})
