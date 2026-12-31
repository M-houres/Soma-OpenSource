import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  assertSufficientDiskSpace,
  defaultAvailableBytes,
  InsufficientDiskSpaceError,
  NOTEBOOK_MIN_FREE_BYTES,
  NOTEBOOK_R_MIN_FREE_BYTES,
  minimumFreeBytesFor
} from './disk-space-preflight'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const tempRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'soma-disk-preflight-'))
  roots.push(root)
  return root
}

describe('analysis environment disk preflight', () => {
  it('uses a larger floor for the R runtime than for Python', () => {
    expect(minimumFreeBytesFor('python')).toBe(NOTEBOOK_MIN_FREE_BYTES)
    expect(minimumFreeBytesFor('r')).toBe(NOTEBOOK_R_MIN_FREE_BYTES)
    expect(NOTEBOOK_R_MIN_FREE_BYTES).toBeGreaterThan(NOTEBOOK_MIN_FREE_BYTES)
  })

  it('passes when the volume has the required free space', async () => {
    await expect(
      assertSufficientDiskSpace({
        root: tempRoot(),
        probe: async () => NOTEBOOK_MIN_FREE_BYTES + 1
      })
    ).resolves.toBeUndefined()
  })

  it('reports the available and required bytes when the volume is too full', async () => {
    const root = tempRoot()
    const error = await assertSufficientDiskSpace({
      root,
      probe: async () => 512 * 1024 * 1024
    }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(InsufficientDiskSpaceError)
    expect(error).toMatchObject({
      code: 'INSUFFICIENT_DISK_SPACE',
      availableBytes: 512 * 1024 * 1024,
      requiredBytes: NOTEBOOK_MIN_FREE_BYTES
    })
    expect((error as Error).message).toContain('INSUFFICIENT_DISK_SPACE')
  })

  it('probes the nearest existing parent before the environment root exists', async () => {
    const root = tempRoot()
    const existing = join(root, 'runtime')
    mkdirSync(existing, { recursive: true })
    const missing = join(existing, 'default-python')
    const seen: string[] = []

    await assertSufficientDiskSpace({
      root: missing,
      probe: async (path) => {
        seen.push(path)
        return NOTEBOOK_MIN_FREE_BYTES
      }
    })

    expect(seen).toEqual([existing])
  })

  it('never blocks an install when the volume cannot be measured', async () => {
    await expect(
      assertSufficientDiskSpace({ root: tempRoot(), probe: async () => undefined })
    ).resolves.toBeUndefined()
  })

  it('measures a real directory through statfs', async () => {
    const available = await defaultAvailableBytes(tempRoot())
    expect(available === undefined || available >= 0).toBe(true)
  })
})
