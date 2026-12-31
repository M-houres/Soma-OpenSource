import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SpecialistPackageCatalogSnapshot } from '@aipoch/specialists'
import { BuiltinSpecialistRegistry } from '@aipoch/specialists/node'
import { unzipSync } from 'fflate'
import { ALL_CONNECTOR_IDS } from '../connectors/connector-ids'
import { toUnpackedSpecialistResourcePath } from './builtin-resource-path'

const shippedRoot = join(import.meta.dirname, '..', '..', '..', 'resources', 'specialists')
const catalog: SpecialistPackageCatalogSnapshot = {
  appVersion: '0.9.2',
  builtinSkills: [],
  skills: [],
  connectorIds: [],
  protectedSpecialistIds: ['reviewer']
}

describe('BuiltinSpecialistRegistry', () => {
  it('gates every shipped contribution without migrating legacy Specialists or Reviewer', async () => {
    const result = await new BuiltinSpecialistRegistry(catalog, shippedRoot).load()

    expect(result.diagnostics.filter((item) => item.severity === 'error')).toEqual([])
    expect(result.entries.some((entry) => entry.id === 'reviewer')).toBe(false)
  })

  it('keeps the bundled seed catalog complete and its Skill and Connector references resolvable', () => {
    const manifest = JSON.parse(readFileSync(join(shippedRoot, 'seed-catalog.json'), 'utf8')) as {
      version: number
      source: { id: string; name: string }
      specialists: Array<{
        id: string
        preinstall?: boolean
        directory?: string
        archive?: string
        release?: string
      }>
    }
    const shippedDirectories = readdirSync(shippedRoot, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() && existsSync(join(shippedRoot, entry.name, 'specialist.json'))
      )
      .map((entry) => entry.name)

    expect(manifest.version).toBe(1)
    expect(manifest.source.name).toBe('Soma')
    const seedDirectories = manifest.specialists.flatMap((entry) => entry.directory ?? [])
    expect(new Set(seedDirectories).size).toBe(seedDirectories.length)
    const seedIds = new Set(manifest.specialists.map((entry) => entry.id))
    expect(shippedDirectories.filter((directory) => !seedIds.has(directory))).toEqual([])

    for (const entry of manifest.specialists) {
      const directory = entry.directory ?? entry.id
      if (entry.archive) {
        const release = entry.release
        expect(release, entry.id).toBeTruthy()
        if (!release) throw new Error(`${entry.id}: release path is missing`)
        expect(existsSync(join(shippedRoot, entry.archive)), entry.id).toBe(true)
        expect(existsSync(join(shippedRoot, release)), entry.id).toBe(true)
        const files = unzipSync(readFileSync(join(shippedRoot, entry.archive)))
        for (const skillId of JSON.parse(
          Buffer.from(files['specialist.json'] ?? new Uint8Array()).toString('utf8')
        ).skill_ids ?? []) {
          expect(
            Buffer.from(files[`skills/${skillId}/SKILL.md`] ?? new Uint8Array()).length > 0,
            `${entry.id}: ${skillId}`
          ).toBe(true)
        }
        continue
      }
      const specialist = JSON.parse(
        readFileSync(join(shippedRoot, directory, 'specialist.json'), 'utf8')
      ) as {
        display_name?: string
        skill_ids?: string[]
        connector_ids?: string[]
      }
      expect(specialist.display_name, directory).toMatch(/[\u4e00-\u9fff]/u)
      for (const skillId of specialist.skill_ids ?? []) {
        expect(
          existsSync(join(shippedRoot, '..', 'skills', skillId)),
          `${directory}: ${skillId}`
        ).toBe(true)
      }
      for (const connectorId of specialist.connector_ids ?? []) {
        expect(ALL_CONNECTOR_IDS, `${directory}: ${connectorId}`).toContain(connectorId)
      }
    }
  })
})

describe('builtin Specialist resource paths', () => {
  it('rewrites packaged app.asar paths and leaves development paths unchanged', () => {
    expect(
      toUnpackedSpecialistResourcePath(
        '/Applications/Open-Science.app/Contents/Resources/app.asar/resources/specialists'
      )
    ).toBe(
      '/Applications/Open-Science.app/Contents/Resources/app.asar.unpacked/resources/specialists'
    )
    expect(toUnpackedSpecialistResourcePath('/repo/resources/specialists')).toBe(
      '/repo/resources/specialists'
    )
  })
})
