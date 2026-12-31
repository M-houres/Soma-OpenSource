import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { resolveRuntimeCdnBase } from '../../../src/main/notebook/environment-resources'

const tmpRoots: string[] = []

afterEach(() => {
  for (const dir of tmpRoots.splice(0)) {
    // best-effort cleanup; ignore failures
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      /* noop */
    }
  }
})

describe('runtime CDN platform mapping', () => {
  it('trims CDN base overrides without changing the path namespace', () => {
    expect(resolveRuntimeCdnBase('https://cdn.example/open-science///')).toBe(
      'https://cdn.example/open-science'
    )
  })
})

it('maps product overrides and an explicit runtime root to the package inputs', async () => {
  const { notebookMicromambaOptions } = await import('./environment-resources')
  expect(
    notebookMicromambaOptions({
      env: { HOME: '/unrelated-home', OPEN_SCIENCE_MICROMAMBA_BIN: '/configured/micromamba' },
      runtimeRoot: '/research/runtime',
      resourcesPath: '/application/resources'
    })
  ).toMatchObject({
    override: '/configured/micromamba',
    runtimeRoot: '/research/runtime',
    resourcesPath: '/application/resources'
  })
})

it('uses the checked-in micromamba binary when the development host has no override', async () => {
  const applicationPath = mkdtempSync(join(tmpdir(), 'os-dev-micromamba-'))
  tmpRoots.push(applicationPath)
  const platformDirectory = (
    { darwin: 'mac', linux: 'linux', win32: 'win' } as Partial<Record<NodeJS.Platform, string>>
  )[process.platform]
  expect(platformDirectory).toBeDefined()
  if (!platformDirectory) return

  const binary = process.platform === 'win32' ? 'micromamba.exe' : 'micromamba'
  const micromambaPath = join(
    applicationPath,
    'resources',
    'bin',
    platformDirectory,
    process.arch,
    binary
  )
  mkdirSync(dirname(micromambaPath), { recursive: true })
  writeFileSync(micromambaPath, 'test binary')

  const { notebookMicromambaOptions } = await import('./environment-resources')
  expect(
    notebookMicromambaOptions({
      applicationPath,
      arch: process.arch,
      env: {},
      packaged: false,
      platform: process.platform
    })
  ).toMatchObject({ override: micromambaPath })
})

it('does not use the source-tree micromamba binary in a packaged host', async () => {
  const applicationPath = mkdtempSync(join(tmpdir(), 'os-packaged-micromamba-'))
  tmpRoots.push(applicationPath)
  const platformDirectory = (
    { darwin: 'mac', linux: 'linux', win32: 'win' } as Partial<Record<NodeJS.Platform, string>>
  )[process.platform]
  expect(platformDirectory).toBeDefined()
  if (!platformDirectory) return

  const binary = process.platform === 'win32' ? 'micromamba.exe' : 'micromamba'
  const micromambaPath = join(
    applicationPath,
    'resources',
    'bin',
    platformDirectory,
    process.arch,
    binary
  )
  mkdirSync(dirname(micromambaPath), { recursive: true })
  writeFileSync(micromambaPath, 'test binary')

  const { notebookMicromambaOptions } = await import('./environment-resources')
  expect(
    notebookMicromambaOptions({
      applicationPath,
      arch: process.arch,
      env: {},
      packaged: true,
      platform: process.platform
    }).override
  ).toBeUndefined()
})
