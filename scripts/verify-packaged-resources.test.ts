import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createPackage } from '@electron/asar'
import { afterEach, describe, expect, it } from 'vitest'

import {
  forbiddenPackagedResourceReason,
  isDesktopResourceIncluded
} from './packaged-resource-policy.mjs'
import {
  verifyBundledSpecialistCatalog,
  verifyPackagedResources,
  verifyPdfTranslationResources
} from './verify-packaged-resources.mjs'

const roots: string[] = []

const createRoot = async () => {
  const root = await mkdtemp(join(tmpdir(), 'soma-packaged-resources-'))
  roots.push(root)
  return root
}

const writeResource = async (root: string, path: string, content = 'fixture') => {
  const destination = join(root, ...path.split('/'))
  await mkdir(join(destination, '..'), { recursive: true })
  await writeFile(destination, content)
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('desktop resource policy', () => {
  it('excludes every case source from desktop backend staging', () => {
    const options = { desktopPackage: true, coreSkillIds: new Set(['self-awareness']) }
    expect(isDesktopResourceIncluded('cases', options)).toBe(false)
    expect(isDesktopResourceIncluded('cases/example/1.0.0/case.yaml', options)).toBe(false)
    expect(isDesktopResourceIncluded('skills/self-awareness/SKILL.md', options)).toBe(true)
    expect(isDesktopResourceIncluded('skills/remote/SKILL.md', options)).toBe(false)
    expect(isDesktopResourceIncluded('guides/setup.md', options)).toBe(true)
    expect(isDesktopResourceIncluded('skill-packages-normalized/example.zip', options)).toBe(false)
    expect(isDesktopResourceIncluded('specialists/manifest.json', options)).toBe(true)
    expect(isDesktopResourceIncluded('specialists/seed-catalog.json', options)).toBe(true)
    expect(isDesktopResourceIncluded('specialists/seed-packages', options)).toBe(true)
    expect(
      isDesktopResourceIncluded(
        'specialists/seed-packages/auto-research-specialist-1.0.2.zip',
        options
      )
    ).toBe(true)
    expect(
      isDesktopResourceIncluded(
        'specialists/seed-packages/auto-research-specialist-1.0.2.release.json',
        options
      )
    ).toBe(true)
    expect(isDesktopResourceIncluded('default-envs', options)).toBe(false)
    expect(isDesktopResourceIncluded('default-envs/manifest.json', options)).toBe(false)
    expect(isDesktopResourceIncluded('default-envs-bundled/python-3.12.tar.zst', options)).toBe(
      false
    )
  })

  it('leaves the ordinary server staging behavior unchanged', () => {
    const options = { desktopPackage: false, coreSkillIds: new Set(['self-awareness']) }
    expect(isDesktopResourceIncluded('cases/example/1.0.0/case.yaml', options)).toBe(true)
    expect(isDesktopResourceIncluded('skill-packages/example.zip', options)).toBe(true)
    expect(isDesktopResourceIncluded('skill-packages-normalized/example.zip', options)).toBe(false)
  })

  it('recognizes case sources at any packaged resources depth', () => {
    expect(forbiddenPackagedResourceReason('backend/resources/cases/example/1.0.0/case.yaml')).toBe(
      'case source'
    )
    expect(
      forbiddenPackagedResourceReason('app.asar.unpacked/resources/cases/example/1.0.0/case.yaml')
    ).toBe('case source')
  })
})

describe('packaged resources verification', () => {
  it('accepts runtime resources, core skills and dependency files', async () => {
    const root = await createRoot()
    await writeResource(root, 'backend/resources/skills/self-awareness/SKILL.md')
    await writeResource(root, 'backend/resources/skill-packages/example.zip')
    await writeResource(root, 'backend/node_modules/example/package.json', '{}')

    await expect(verifyPackagedResources(root)).resolves.toMatchObject({
      files: 3
    })
  })

  it('rejects case sources from backend resources', async () => {
    const root = await createRoot()
    await writeResource(root, 'backend/resources/cases/example/1.0.0/case.yaml')

    await expect(verifyPackagedResources(root)).rejects.toThrow(
      /backend\/resources\/cases\/example\/1\.0\.0\/case\.yaml \(case source\)/
    )
  })

  it('rejects unpacked application case sources', async () => {
    const root = await createRoot()
    await writeResource(root, 'app.asar.unpacked/resources/cases/example/1.0.0/run.py')

    await expect(verifyPackagedResources(root)).rejects.toThrow(/case source/)
  })

  it('rejects build-only Skill curation trees', async () => {
    const root = await createRoot()
    await writeResource(
      root,
      'app.asar.unpacked/resources/skill-audit-evidence/inventory/summary.json'
    )
    await writeResource(root, 'app.asar.unpacked/resources/skill-quarantine/candidate/SKILL.md')

    await expect(verifyPackagedResources(root)).rejects.toThrow(/build-only directory/)
  })

  it('rejects generated state, local evidence and credentials', async () => {
    const root = await createRoot()
    await writeResource(root, 'backend/resources/workflow/data/cache/result.bin')
    await writeResource(root, 'backend/resources/guide/__pycache__/guide.pyc')
    await writeResource(root, 'backend/resources/artifacts/private.png')
    await writeResource(root, 'backend/.env.production', 'TOKEN=secret')

    await expect(verifyPackagedResources(root)).rejects.toThrow(/forbidden files:/)
    await expect(verifyPackagedResources(root)).rejects.toThrow(/data\/cache/)
    await expect(verifyPackagedResources(root)).rejects.toThrow(/__pycache__/)
    await expect(verifyPackagedResources(root)).rejects.toThrow(/artifacts/)
    await expect(verifyPackagedResources(root)).rejects.toThrow(/\.env\.production/)
  })
})

describe('bundled Specialist catalog verification', () => {
  const writeCatalog = async (root: string, catalog: unknown) => {
    await writeResource(root, 'specialists/seed-catalog.json', JSON.stringify(catalog))
  }

  it('accepts a catalog whose directory and archive packages are all present', async () => {
    const root = await createRoot()
    await writeCatalog(root, {
      version: 1,
      source: { id: 'soma-bundled', name: 'Soma' },
      specialists: [
        { id: 'by-archive', preinstall: true, archive: 'seed-packages/by-archive.zip' },
        { id: 'by-directory', directory: 'by-directory' }
      ]
    })
    await writeResource(root, 'specialists/seed-packages/by-archive.zip')
    await writeResource(root, 'specialists/by-directory/manifest.json', '{}')

    await expect(verifyBundledSpecialistCatalog(root)).resolves.toMatchObject({
      specialists: 2,
      preinstalled: 1
    })
  })

  it('rejects a build that ships no catalog at all', async () => {
    const root = await createRoot()

    await expect(verifyBundledSpecialistCatalog(root)).rejects.toThrow(
      /missing the bundled Specialist catalog/
    )
  })

  it('rejects a catalog that lists no Specialists', async () => {
    const root = await createRoot()
    await writeCatalog(root, {
      version: 1,
      source: { id: 'soma-bundled', name: 'Soma' },
      specialists: []
    })

    await expect(verifyBundledSpecialistCatalog(root)).rejects.toThrow(/lists no Specialists/)
  })

  it('rejects a catalog entry whose package payload is missing', async () => {
    const root = await createRoot()
    await writeCatalog(root, {
      version: 1,
      source: { id: 'soma-bundled', name: 'Soma' },
      specialists: [
        { id: 'by-archive', preinstall: true, archive: 'seed-packages/missing.zip' },
        { id: 'by-directory', preinstall: true, directory: 'missing-directory' }
      ]
    })

    await expect(verifyBundledSpecialistCatalog(root)).rejects.toThrow(
      /missing archive seed-packages\/missing\.zip/
    )
    await expect(verifyBundledSpecialistCatalog(root)).rejects.toThrow(
      /missing missing-directory\/manifest\.json/
    )
  })

  it('accepts cloud-only Experts whose source packages are not in the installer', async () => {
    const root = await createRoot()
    await writeCatalog(root, {
      version: 1,
      source: { id: 'soma-bundled', name: 'Soma' },
      specialists: [
        { id: 'preinstalled', preinstall: true, archive: 'seed-packages/preinstalled.zip' },
        { id: 'cloud-only', directory: 'cloud-only' }
      ]
    })
    await writeResource(root, 'specialists/seed-packages/preinstalled.zip')

    await expect(verifyBundledSpecialistCatalog(root)).resolves.toMatchObject({
      specialists: 2,
      packaged: 1,
      preinstalled: 1
    })
  })
})

describe('PDF translation resource verification', () => {
  const required = [
    'resources/pdf-translation-local/worker.mjs',
    'node_modules/@aipoch/pdf-translation/resources/worker.mjs',
    'node_modules/@aipoch/pdf-translation/resources/form-labels.mjs',
    'node_modules/@aipoch/pdf-translation/resources/scientific-scripts.mjs',
    'node_modules/@aipoch/pdf-translation/resources/NotoSansSC-Regular.otf',
    'node_modules/@aipoch/pdf-translation/resources/OFL.txt',
    'node_modules/onnxruntime-web/package.json',
    'node_modules/@huggingface/transformers/package.json'
  ]

  const createBackendArchive = async (root: string, files: readonly string[]) => {
    const staged = join(root, 'backend-src')
    for (const path of files) await writeResource(staged, path)
    await createPackage(staged, join(root, 'backend.asar'))
  }

  it('verifies the local worker and its dependencies inside backend.asar', async () => {
    const root = await createRoot()
    await createBackendArchive(root, required)

    await expect(verifyPdfTranslationResources(root)).resolves.toEqual({
      mode: 'backend.asar',
      files: required.length
    })
  })

  it('rejects an archive that omits a worker dependency', async () => {
    const root = await createRoot()
    await createBackendArchive(
      root,
      required.filter((path) => path !== 'node_modules/@huggingface/transformers/package.json')
    )

    await expect(verifyPdfTranslationResources(root)).rejects.toThrow(
      /node_modules\/@huggingface\/transformers\/package\.json/
    )
  })
})
