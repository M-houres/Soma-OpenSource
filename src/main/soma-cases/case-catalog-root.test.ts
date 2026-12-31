import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { resolveSomaCaseCatalogRoot } from './case-catalog-root'

const temporaryRoots: string[] = []

const temporaryRoot = async (prefix: string): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), prefix))
  temporaryRoots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})

describe('resolveSomaCaseCatalogRoot', () => {
  it('uses the shipped catalog when no acceptance override is present', () => {
    expect(
      resolveSomaCaseCatalogRoot({
        resourcesRoot: resolve('resources'),
        packaged: false,
        environment: {}
      })
    ).toBe(resolve('resources', 'cases'))
  })

  it('accepts an isolated source-process override inside the OS temp root', async () => {
    const catalogRoot = await temporaryRoot('soma-case-catalog-')
    expect(
      resolveSomaCaseCatalogRoot({
        resourcesRoot: resolve('resources'),
        packaged: false,
        environment: {
          OPEN_SCIENCE_E2E_ISOLATE_HOME: '1',
          OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT: catalogRoot
        }
      })
    ).toBe(resolve(catalogRoot))
  })

  it('rejects the override in a packaged process', async () => {
    const catalogRoot = await temporaryRoot('soma-case-catalog-')
    expect(() =>
      resolveSomaCaseCatalogRoot({
        resourcesRoot: resolve('resources'),
        packaged: true,
        environment: {
          OPEN_SCIENCE_E2E_ISOLATE_HOME: '1',
          OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT: catalogRoot
        }
      })
    ).toThrow(/non-packaged acceptance processes/u)
  })

  it('rejects the override without isolated-home acceptance mode', async () => {
    const catalogRoot = await temporaryRoot('soma-case-catalog-')
    expect(() =>
      resolveSomaCaseCatalogRoot({
        resourcesRoot: resolve('resources'),
        packaged: false,
        environment: { OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT: catalogRoot }
      })
    ).toThrow(/isolated, non-packaged acceptance processes/u)
  })

  it('rejects relative and non-temp paths', async () => {
    expect(() =>
      resolveSomaCaseCatalogRoot({
        resourcesRoot: resolve('resources'),
        packaged: false,
        environment: {
          OPEN_SCIENCE_E2E_ISOLATE_HOME: '1',
          OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT: 'relative/cases'
        }
      })
    ).toThrow(/absolute path/u)
    expect(() =>
      resolveSomaCaseCatalogRoot({
        resourcesRoot: resolve('resources'),
        packaged: false,
        environment: {
          OPEN_SCIENCE_E2E_ISOLATE_HOME: '1',
          OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT: resolve('resources', 'cases')
        }
      })
    ).toThrow(/operating-system temp root/u)
  })
})
