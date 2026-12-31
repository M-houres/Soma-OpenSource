import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { resolvePdfTranslationWorkerDirectory } from './worker-path'

describe('resolvePdfTranslationWorkerDirectory', () => {
  it('uses the backend resource tree when a desktop package contains the worker there', () => {
    const applicationPath = join('C:\\', 'Soma', 'resources', 'app.asar')
    const resourcesPath = join('C:\\', 'Soma', 'resources')
    const backendWorker = join(resourcesPath, 'backend', 'resources', 'pdf-translation-local')

    expect(
      resolvePdfTranslationWorkerDirectory({
        applicationPath,
        resourcesPath,
        packaged: true,
        exists: (path) => path === join(backendWorker, 'worker.mjs')
      })
    ).toBe(backendWorker)
  })

  it('uses the worker inside backend.asar when Windows packages the backend as an archive', () => {
    const applicationPath = join('C:\\', 'Soma', 'resources', 'app.asar')
    const resourcesPath = join('C:\\', 'Soma', 'resources')
    const archiveWorker = join(
      resourcesPath,
      'backend.asar',
      'resources',
      'pdf-translation-local'
    )

    expect(
      resolvePdfTranslationWorkerDirectory({
        applicationPath,
        resourcesPath,
        packaged: true,
        exists: (path) => path === join(resourcesPath, 'backend.asar')
      })
    ).toBe(archiveWorker)
  })

  it('prefers an unpacked backend directory over the backend archive', () => {
    const applicationPath = join('C:\\', 'Soma', 'resources', 'app.asar')
    const resourcesPath = join('C:\\', 'Soma', 'resources')
    const directoryWorker = join(
      resourcesPath,
      'backend',
      'resources',
      'pdf-translation-local'
    )

    expect(
      resolvePdfTranslationWorkerDirectory({
        applicationPath,
        resourcesPath,
        packaged: true,
        exists: (path) =>
          path === join(directoryWorker, 'worker.mjs') ||
          path === join(resourcesPath, 'backend.asar')
      })
    ).toBe(directoryWorker)
  })

  it('keeps source and standalone backends on their adjacent resource tree', () => {
    const applicationPath = join('D:\\', 'Soma')
    const resourcesPath = join('D:\\', 'Soma', 'resources')
    const sourceWorker = join(resourcesPath, 'pdf-translation-local')

    expect(
      resolvePdfTranslationWorkerDirectory({
        applicationPath,
        resourcesPath,
        packaged: false,
        exists: (path) => path === join(sourceWorker, 'worker.mjs')
      })
    ).toBe(sourceWorker)
  })

  it('unpacks an asar application path before looking for the worker', () => {
    const applicationPath = join(
      '/',
      'Applications',
      'Soma.app',
      'Contents',
      'Resources',
      'app.asar'
    )
    const resourcesPath = join('/', 'Applications', 'Soma.app', 'Contents', 'Resources')
    const unpackedWorker = join(
      resourcesPath,
      'app.asar.unpacked',
      'resources',
      'pdf-translation-local'
    )

    expect(
      resolvePdfTranslationWorkerDirectory({
        applicationPath,
        resourcesPath,
        packaged: true,
        exists: (path) => path === join(unpackedWorker, 'worker.mjs')
      })
    ).toBe(unpackedWorker)
  })
})
