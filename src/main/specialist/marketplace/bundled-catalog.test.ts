import { readFileSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it, vi } from 'vitest'
import { unzipSync } from 'fflate'

import { loadBundledSpecialistCatalog } from './bundled-catalog'
import { sha256 } from './protocol'
import { MarketplaceRepository } from './repository'
import { MarketplaceService } from './service'

const shippedRoot = join(import.meta.dirname, '..', '..', '..', '..', 'resources', 'specialists')
const specialistManifest = JSON.parse(readFileSync(join(shippedRoot, 'manifest.json'), 'utf8')) as {
  specialists: { id: string; preinstall?: boolean }[]
}
const expectedSpecialistCount = specialistManifest.specialists.length
const preinstalledIds = specialistManifest.specialists
  .filter((specialist) => specialist.preinstall === true)
  .map((specialist) => specialist.id)

const loadCatalog = (): ReturnType<typeof loadBundledSpecialistCatalog> =>
  loadBundledSpecialistCatalog(shippedRoot, '1.4.0')

describe('bundled Specialist catalog', () => {
  it('publishes one unique Soma package per Expert and preinstalls exactly three', async () => {
    const catalog = await loadCatalog()

    expect(catalog?.sourceId).toBe('soma-bundled')
    expect(catalog?.sourceName).toBe('Soma')
    expect(catalog?.packages).toHaveLength(expectedSpecialistCount)
    const ids = catalog!.packages.map((item) => item.listing.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(
      catalog!.packages
        .filter((item) => item.preinstall)
        .map((item) => item.listing.id)
        .sort()
    ).toEqual([...preinstalledIds].sort())
  })

  it('keeps every listing installation-ready in Chinese', async () => {
    const catalog = await loadCatalog()

    for (const item of catalog!.packages) {
      expect(item.listing.display_name, item.listing.id).toMatch(/[\u4e00-\u9fff]/u)
      expect(item.listing.summary.trim(), item.listing.id).not.toBe('')
      expect(item.release.specialist_id).toBe(item.listing.id)
      expect(item.release.version).toBe(item.listing.latest.version)
      const archive = item.buildArchive(
        item.release.defaults.skill_ids,
        item.release.defaults.connector_ids
      )
      expect(archive.byteLength, item.listing.id).toBeGreaterThan(0)
      expect(Buffer.from(archive.subarray(0, 2)).toString(), item.listing.id).toBe('PK')
    }
  })

  it('matches the auto-research seed archive to its signed release digest', async () => {
    const catalog = await loadCatalog()
    const item = catalog!.packages.find(
      (candidate) => candidate.listing.id === 'auto-research-specialist'
    )!
    const archive = new Uint8Array(
      await readFile(join(shippedRoot, 'seed-packages', 'auto-research-specialist-1.0.2.zip'))
    )

    expect(archive.byteLength).toBe(item.release.artifact.compressed_bytes)
    expect(sha256(archive)).toBe(item.release.artifact.sha256)
  })

  it('ships every preinstalled Expert with all of its declared Skills', async () => {
    const catalog = await loadCatalog()
    const preinstalled = catalog!.packages.filter((item) => item.preinstall)

    expect(preinstalled).toHaveLength(3)
    for (const item of preinstalled) {
      const archive = item.buildArchive(
        item.release.defaults.skill_ids,
        item.release.defaults.connector_ids
      )
      const files = unzipSync(archive)
      for (const skillId of item.release.defaults.skill_ids) {
        const document = files[`skills/${skillId}/SKILL.md`]
        expect(
          document ? Buffer.from(document).toString('utf8').trim() : '',
          `${item.listing.id}: ${skillId}`
        ).not.toBe('')
      }
    }
  })

  it('loads a packaged catalog that only carries the preinstalled Experts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bundled-catalog-'))
    await cp(join(shippedRoot, 'manifest.json'), join(root, 'manifest.json'))
    await cp(join(shippedRoot, 'seed-packages'), join(root, 'seed-packages'), {
      recursive: true
    })

    const catalog = await loadBundledSpecialistCatalog(root, '1.6.1')

    expect(catalog!.packages.map((item) => item.listing.id).sort()).toEqual(
      [...preinstalledIds].sort()
    )
    expect(catalog!.packages.every((item) => item.preinstall)).toBe(true)
  })

  it('fails the build when a preinstalled Expert package is missing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bundled-catalog-missing-'))
    await cp(join(shippedRoot, 'manifest.json'), join(root, 'manifest.json'))
    await cp(join(shippedRoot, 'seed-packages'), join(root, 'seed-packages'), {
      recursive: true
    })
    await rm(join(root, 'seed-packages', 'public-clinical-survey-specialist-1.0.1.zip'))

    await expect(loadBundledSpecialistCatalog(root, '1.6.1')).rejects.toThrow()
  })

  it('lists every bundled Expert once under the Soma publisher', async () => {
    const catalog = await loadCatalog()
    const service = new MarketplaceService({
      repository: new MarketplaceRepository(await mkdtemp(join(tmpdir(), 'marketplace-seed-'))),
      packages: { preview: vi.fn(), install: vi.fn() } as never,
      fetch: vi.fn() as never,
      bundledCatalog: catalog,
      getInstalledSpecialists: async () => [],
      setSkillsMainEnabled: async () => undefined
    })

    const snapshot = await service.list()

    expect(snapshot.failures).toEqual([])
    expect(snapshot.specialists).toHaveLength(expectedSpecialistCount)
    expect(snapshot.specialists.every((item) => item.publisher.name === 'Soma')).toBe(true)
    for (const item of catalog!.packages) {
      const release = await service.getRelease({
        sourceId: catalog!.sourceId,
        specialistId: item.listing.id,
        version: item.listing.latest.version
      })
      expect(release.publisher.name, item.listing.id).toBe('Soma')
    }
  })
})
