import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { computeSomaCaseContentDigest } from './case-content-digest'

describe('computeSomaCaseContentDigest', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'soma-case-content-digest-'))
    await mkdir(join(root, 'workflow'), { recursive: true })
    await writeFile(join(root, 'case.yaml'), 'schemaVersion: 1\n')
    await writeFile(join(root, 'workflow', 'run.py'), 'print("ok")\n')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('excludes local tool state and raw acquisition caches from the distributable digest', async () => {
    const before = await computeSomaCaseContentDigest(root)

    const ignoredDirectories = [
      'workflow/__pycache__',
      'workflow/.pytest_cache',
      'workflow/.venv',
      'workflow/venv',
      '.git',
      'node_modules',
      'data/cache',
      'notebooks/.ipynb_checkpoints'
    ]
    for (const directory of ignoredDirectories) {
      const absolute = join(root, ...directory.split('/'))
      await mkdir(absolute, { recursive: true })
      await writeFile(join(absolute, 'state.json'), '{}\n')
    }
    await writeFile(join(root, 'workflow', 'common.pyc'), 'bytecode')
    await writeFile(join(root, 'workflow', 'common.pyo'), 'bytecode')
    await writeFile(join(root, 'Thumbs.db'), 'cache')
    await mkdir(join(root, 'evidence'), { recursive: true })
    await writeFile(join(root, 'evidence', '.verification-variables.json'), '{}\n')

    const after = await computeSomaCaseContentDigest(root)

    expect(after).toEqual(before)
    expect(after.files.map(({ path }) => path)).toEqual(['case.yaml', 'workflow/run.py'])
  })
})
