import { readFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { strToU8 } from 'fflate'
import { buildDeterministicSpecialistZip } from '@aipoch/specialists/node'
import { filterMarketplaceSpecialistZip } from './archive'
import {
  parseMarketplaceRelease,
  sha256,
  type MarketplaceRelease,
  type MarketplaceRoot
} from './protocol'

type SeedManifest = {
  version: 1
  source: string | { id: string; name: string }
  specialists: SeedManifestEntry[]
}

type SeedManifestEntry = {
  id: string
  preinstall?: boolean
  directory?: string
  archive?: string
  release?: string
  display_name?: string
  summary?: string
  repository?: string
  commit?: string
  license?: string
}

type SpecialistJson = {
  name: string
  display_name?: string
  description: string
  system_prompt: string
  skill_ids?: string[]
  connector_ids?: string[]
}

export type BundledSpecialistPackage = {
  listing: MarketplaceRoot['specialists'][number]
  release: MarketplaceRelease
  archiveBytes: Uint8Array
  preinstall: boolean
  buildArchive(
    selectedSkillIds: readonly string[],
    selectedConnectorIds: readonly string[]
  ): Uint8Array
}

export type BundledSpecialistCatalog = {
  sourceId: string
  sourceName: string
  packages: readonly BundledSpecialistPackage[]
}

const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,127}$/
const SAFE_RELATIVE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

const readJson = async (path: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch {
    throw new Error(`Bundled Specialist metadata is invalid: ${path}`)
  }
}

const record = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`)
  }
  return value as Record<string, unknown>
}

const stringField = (value: unknown, label: string, max = 10_000): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`${label} is invalid.`)
  }
  return value
}

const stringArray = (value: unknown, label: string): string[] => {
  if (value === undefined) return []
  if (
    !Array.isArray(value) ||
    value.length > 2_000 ||
    value.some((item) => typeof item !== 'string' || !SAFE_ID.test(item))
  ) {
    throw new Error(`${label} is invalid.`)
  }
  return [...new Set(value)]
}

const safeRelativePath = (value: unknown, label: string): string => {
  const path = stringField(value, label, 512)
  if (isAbsolute(path) || path.includes('\\') || !SAFE_RELATIVE_PATH.test(path)) {
    throw new Error(`${label} must be a safe relative path.`)
  }
  return path
}

const parseSpecialistJson = (bytes: Uint8Array): SpecialistJson => {
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('specialist.json is invalid.')
  }
  const specialist = record(value, 'specialist.json')
  const name = stringField(specialist.name, 'specialist.json name', 160)
  const displayName =
    specialist.display_name === undefined
      ? undefined
      : stringField(specialist.display_name, 'specialist.json display_name', 160)
  const description = stringField(specialist.description, 'specialist.json description', 500)
  const systemPrompt = stringField(
    specialist.system_prompt,
    'specialist.json system_prompt',
    500_000
  )
  return {
    name,
    ...(displayName ? { display_name: displayName } : {}),
    description,
    system_prompt: systemPrompt,
    skill_ids: stringArray(specialist.skill_ids, 'specialist.json skill_ids'),
    connector_ids: stringArray(specialist.connector_ids, 'specialist.json connector_ids')
  }
}

const releaseBytes = (release: MarketplaceRelease): Uint8Array =>
  strToU8(`${JSON.stringify(release, null, 2)}\n`)

const releaseView = (release: MarketplaceRelease): MarketplaceRelease => release

const skillEntries = (ids: readonly string[]): MarketplaceRelease['skills'] =>
  ids.map((id) => ({
    id,
    name: id,
    display_name: id,
    description: `Soma bundled Skill ${id}.`,
    path: `skills/${id}`,
    content_digest: sha256(strToU8(id)),
    file_count: 0,
    uncompressed_bytes: 0
  }))

const connectorEntries = (ids: readonly string[]): MarketplaceRelease['connectors'] =>
  ids.map((id) => ({ id, required: false, default_selected: true }))

const packageCommit = (id: string, version: string): string =>
  sha256(strToU8(`soma-bundled\0${id}\0${version}`)).slice(0, 40)

const buildListing = (
  id: string,
  displayName: string,
  summary: string,
  version: string,
  digest: string
): MarketplaceRoot['specialists'][number] => ({
  id,
  display_name: displayName,
  summary,
  publisher: { id: 'soma', name: 'Soma', url: 'https://soma.aipoch.com' },
  latest: {
    version,
    release: {
      path: `specialists/${id}/${version}.json`,
      sha256: digest
    }
  }
})

const readDirectoryPackage = async (
  root: string,
  entry: SeedManifestEntry,
  appVersion: string
): Promise<BundledSpecialistPackage> => {
  const directory = safeRelativePath(entry.directory, `${entry.id} directory`)
  const directoryPath = join(root, directory)
  const specialistBytes = new Uint8Array(await readFile(join(directoryPath, 'specialist.json')))
  const specialist = parseSpecialistJson(specialistBytes)
  const manifest = record(
    await readJson(join(directoryPath, 'manifest.json')),
    `${entry.id} manifest.json`
  )
  const version = stringField(manifest.version, `${entry.id} version`, 64)
  if (!SEMVER.test(version)) throw new Error(`${entry.id} version must be SemVer.`)
  const manifestId = stringField(manifest.id, `${entry.id} id`, 128)
  if (manifestId !== entry.id) throw new Error(`${entry.id} manifest id does not match.`)
  const packageManifest = strToU8(
    `${JSON.stringify(
      {
        schema_version: 1,
        id: entry.id,
        version,
        exported_with_app_version: appVersion
      },
      null,
      2
    )}\n`
  )
  const defaultSkills = specialist.skill_ids ?? []
  const defaultConnectors = specialist.connector_ids ?? []
  const buildArchive = (
    selectedSkillIds: readonly string[],
    selectedConnectorIds: readonly string[]
  ): Uint8Array => {
    const skills = [...new Set(selectedSkillIds)]
    const connectors = [...new Set(selectedConnectorIds)]
    if (skills.some((id) => !defaultSkills.includes(id))) {
      throw new Error(`Bundled Specialist ${entry.id} received an unknown Skill.`)
    }
    if (connectors.some((id) => !defaultConnectors.includes(id))) {
      throw new Error(`Bundled Specialist ${entry.id} received an unknown Connector.`)
    }
    return buildDeterministicSpecialistZip({
      'manifest.json': packageManifest,
      'specialist.json': strToU8(
        `${JSON.stringify(
          {
            ...specialist,
            skill_ids: skills,
            connector_ids: connectors
          },
          null,
          2
        )}\n`
      )
    })
  }
  const archiveBytes = buildArchive(defaultSkills, defaultConnectors)
  const repository = entry.repository ?? 'https://soma.aipoch.com/specialists'
  const commit = entry.commit ?? packageCommit(entry.id, version)
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error(`${entry.id} commit is invalid.`)
  const release: MarketplaceRelease = {
    schema_version: 1,
    specialist_id: entry.id,
    version,
    source: {
      repository,
      commit,
      license: entry.license ?? 'Soma'
    },
    artifact: {
      path: `bundled/${entry.id}/${version}/${entry.id}-${version}.zip`,
      github_release: {
        tag: `soma-bundled-${entry.id}-v${version}`,
        asset_name: `${entry.id}-${version}.zip`
      },
      sha256: sha256(archiveBytes),
      compressed_bytes: archiveBytes.byteLength,
      uncompressed_bytes: specialistBytes.byteLength + packageManifest.byteLength,
      file_count: 2
    },
    defaults: {
      skill_ids: defaultSkills,
      connector_ids: defaultConnectors
    },
    skills: skillEntries(defaultSkills),
    connectors: connectorEntries(defaultConnectors)
  }
  const digest = sha256(releaseBytes(release))
  return {
    listing: buildListing(
      entry.id,
      entry.display_name ?? specialist.display_name ?? specialist.name,
      entry.summary ?? specialist.description,
      version,
      digest
    ),
    release: releaseView(release),
    archiveBytes,
    preinstall: entry.preinstall === true,
    buildArchive
  }
}

const readArchivePackage = async (
  root: string,
  entry: SeedManifestEntry
): Promise<BundledSpecialistPackage> => {
  const archivePath = safeRelativePath(entry.archive, `${entry.id} archive`)
  const releasePath = safeRelativePath(entry.release, `${entry.id} release`)
  const archiveBytes = new Uint8Array(await readFile(join(root, archivePath)))
  const release = parseMarketplaceRelease(new Uint8Array(await readFile(join(root, releasePath))))
  if (release.specialist_id !== entry.id) {
    throw new Error(`${entry.id} release specialist id does not match.`)
  }
  if (release.artifact.sha256 !== sha256(archiveBytes)) {
    throw new Error(`${entry.id} artifact digest does not match its release.`)
  }
  const skillNames = new Map(release.skills.map((skill) => [skill.id, skill.name]))
  const buildArchive = (
    selectedSkillIds: readonly string[],
    selectedConnectorIds: readonly string[]
  ): Uint8Array =>
    filterMarketplaceSpecialistZip(
      archiveBytes,
      selectedSkillIds.map((id) => {
        const name = skillNames.get(id)
        if (!name) throw new Error(`${entry.id} received an unknown Skill.`)
        return name
      }),
      selectedConnectorIds
    )
  const digest = sha256(releaseBytes(release))
  return {
    listing: buildListing(
      entry.id,
      entry.display_name ?? release.specialist_id,
      entry.summary ?? 'Soma bundled Specialist.',
      release.version,
      digest
    ),
    release: releaseView(release),
    archiveBytes: buildArchive(release.defaults.skill_ids, release.defaults.connector_ids),
    preinstall: entry.preinstall === true,
    buildArchive
  }
}

const parseManifest = (value: unknown): SeedManifest => {
  const manifest = record(value, 'specialist manifest')
  if (manifest.version !== 1 || !Array.isArray(manifest.specialists)) {
    throw new Error('Specialist manifest version or specialists is invalid.')
  }
  const source =
    typeof manifest.source === 'string'
      ? { id: 'soma-bundled', name: manifest.source }
      : record(manifest.source, 'specialist manifest source')
  const sourceId = stringField(source.id, 'specialist manifest source id', 128)
  const sourceName = stringField(source.name, 'specialist manifest source name', 160)
  if (!SAFE_ID.test(sourceId)) throw new Error('Specialist manifest source id is invalid.')
  const specialists = manifest.specialists.map((candidate, index) => {
    const entry = record(candidate, `specialist manifest specialists[${index}]`)
    const id = stringField(entry.id, `specialist manifest specialists[${index}] id`, 128)
    if (!SAFE_ID.test(id)) throw new Error(`Specialist manifest ${id} id is invalid.`)
    const hasDirectory = entry.directory !== undefined
    const hasArchive = entry.archive !== undefined || entry.release !== undefined
    if (hasDirectory === hasArchive) {
      throw new Error(`Specialist manifest ${id} must have one package source.`)
    }
    return {
      id,
      ...(entry.preinstall === true ? { preinstall: true } : {}),
      ...(hasDirectory
        ? { directory: safeRelativePath(entry.directory, `${id} directory`) }
        : {
            archive: safeRelativePath(entry.archive, `${id} archive`),
            release: safeRelativePath(entry.release, `${id} release`)
          }),
      ...(typeof entry.display_name === 'string' && entry.display_name.trim()
        ? { display_name: entry.display_name }
        : {}),
      ...(typeof entry.summary === 'string' && entry.summary.trim()
        ? { summary: entry.summary }
        : {}),
      ...(typeof entry.repository === 'string' ? { repository: entry.repository } : {}),
      ...(typeof entry.commit === 'string' ? { commit: entry.commit } : {}),
      ...(typeof entry.license === 'string' ? { license: entry.license } : {})
    } satisfies SeedManifestEntry
  })
  if (new Set(specialists.map((entry) => entry.id)).size !== specialists.length) {
    throw new Error('Specialist manifest contains duplicate Specialist IDs.')
  }
  return { version: 1, source: { id: sourceId, name: sourceName }, specialists }
}

export const loadBundledSpecialistCatalog = async (
  root: string,
  appVersion: string
): Promise<BundledSpecialistCatalog | undefined> => {
  let manifestBytes: Uint8Array
  try {
    manifestBytes = new Uint8Array(await readFile(join(root, 'manifest.json')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  const manifest = parseManifest(JSON.parse(new TextDecoder().decode(manifestBytes)))
  const packages: BundledSpecialistPackage[] = []
  for (const entry of manifest.specialists) {
    try {
      packages.push(
        entry.directory
          ? await readDirectoryPackage(root, entry, appVersion)
          : await readArchivePackage(root, entry)
      )
    } catch (error) {
      // The installer carries only the small preinstalled set. Every other Expert is delivered by
      // the signed cloud marketplace, so a missing source directory is expected and must not stop
      // the catalog from loading. A missing preinstalled package is a broken build.
      if (entry.preinstall === true) throw error
    }
  }
  return {
    sourceId: typeof manifest.source === 'string' ? 'soma-bundled' : manifest.source.id,
    sourceName: typeof manifest.source === 'string' ? manifest.source : manifest.source.name,
    packages
  }
}
