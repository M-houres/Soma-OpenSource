import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import type {
  SomaCaseDataManifest,
  SomaCasePackage
} from '../../shared/soma-case-package'

import {
  assertSomaCaseScriptLock,
  createSomaCaseScriptLock,
  writeSomaCaseScriptLock
} from './case-script-lock'

const casePackage = {
  workflow: {
    steps: [
      { id: 'fetch-data', run: 'data/fetch.mjs' },
      { id: 'analyze-data', run: 'workflow/analyze.mjs' }
    ]
  }
} as unknown as Pick<SomaCasePackage, 'workflow'>

const dataManifest = {
  datasets: [{ id: 'primary-queue', fetch: { script: 'data/fetch.mjs' } }]
} as unknown as SomaCaseDataManifest

const roots: string[] = []

const fixture = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-case-script-lock-'))
  roots.push(root)
  for (const [path, content] of Object.entries({
    'data/fetch.mjs': 'process.stdout.write("fetch")\n',
    'workflow/analyze.mjs': 'process.stdout.write("analyze")\n'
  })) {
    const absolutePath = join(root, ...path.split('/'))
    await mkdir(dirname(absolutePath), { recursive: true })
    await writeFile(absolutePath, content, 'utf8')
  }
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Soma case script lock', () => {
  it('records each real entrypoint with its runtime, size and content digest', async () => {
    const root = await fixture()
    const lock = await createSomaCaseScriptLock({ root, casePackage, dataManifest })

    expect(lock.schemaVersion).toBe(1)
    expect(lock.scripts.map(({ path }) => path)).toEqual([
      'data/fetch.mjs',
      'workflow/analyze.mjs'
    ])
    expect(lock.scripts[0]).toMatchObject({
      runtime: 'node',
      entrypoints: ['data-fetch:primary-queue', 'workflow-step:fetch-data']
    })
    expect(lock.scripts[0]?.sha256).toMatch(/^[a-f0-9]{64}$/u)
  })

  it('accepts an unchanged package and rejects a script changed after import', async () => {
    const root = await fixture()
    await writeSomaCaseScriptLock(
      root,
      await createSomaCaseScriptLock({ root, casePackage, dataManifest })
    )

    await expect(
      assertSomaCaseScriptLock({ root, casePackage, dataManifest })
    ).resolves.toMatchObject({ schemaVersion: 1 })

    await writeFile(join(root, 'workflow', 'analyze.mjs'), 'process.exit(9)\n', 'utf8')
    await expect(
      assertSomaCaseScriptLock({ root, casePackage, dataManifest })
    ).rejects.toMatchObject({
      code: 'lock-mismatch',
      message: expect.stringContaining('changed after import')
    })
  })

  it('fails explicitly when a locked project has no script attestation', async () => {
    const root = await fixture()

    await expect(
      assertSomaCaseScriptLock({ root, casePackage, dataManifest })
    ).rejects.toMatchObject({
      code: 'missing-lock',
      message: expect.stringContaining('Re-import')
    })
  })

  it('refuses an entrypoint whose runtime Soma cannot execute', async () => {
    const root = await fixture()
    await writeFile(join(root, 'workflow', 'analyze.sh'), 'printf analyze\n', 'utf8')
    await expect(
      createSomaCaseScriptLock({
        root,
        casePackage: {
          workflow: { steps: [{ id: 'analyze-data', run: 'workflow/analyze.sh' }] }
        } as unknown as Pick<SomaCasePackage, 'workflow'>,
        dataManifest: null
      })
    ).rejects.toMatchObject({ code: 'unsupported-script' })
  })
})
