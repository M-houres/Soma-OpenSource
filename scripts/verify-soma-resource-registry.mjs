#!/usr/bin/env node
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'

import { CONNECTOR_CATALOG } from '../packages/connector-builtins/src/catalog.ts'
import { SOMA_DATABASE_CONNECTOR_IDS } from '../src/shared/soma-database-connector-map.ts'
import { SOMA_DATABASE_SOURCES } from '../src/shared/soma-database-sources.generated.ts'
import {
  SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER,
  SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION
} from './soma-specialist-prompt-contract.mjs'

const root = path.resolve(import.meta.dirname, '..')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const resourceCatalogPath = path.join(
  root,
  'src',
  'renderer',
  'src',
  'pages',
  'soma',
  'resource-catalog.ts'
)

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const readJson = (absolute) => JSON.parse(fs.readFileSync(absolute, 'utf8'))
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const hasHan = (value) => /[\u3400-\u9fff]/u.test(String(value ?? ''))
const hasCjk = (value) =>
  /[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/u.test(String(value ?? ''))
const nonEmpty = (value) => typeof value === 'string' && value.trim().length > 0
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

// ── Skills ────────────────────────────────────────────────────────────────────────────────────
const allSkills = readJson(path.join(root, 'resources', 'cloud-skills', 'all-skills.json'))
const cloudManifest = readJson(path.join(root, 'resources', 'cloud-skills', 'manifest.json'))
const renameEntries = readJson(
  path.join(root, 'resources', 'cloud-skills', 'skill-id-renames.json')
)

assert(Array.isArray(allSkills.skills), 'all-skills.json must contain a skills array')
assert(
  allSkills.skills.length === 1072,
  `Expected 1072 canonical Skills, got ${allSkills.skills.length}`
)
assert(allSkills.totals?.canonical === 1072, 'all-skills.json canonical total is stale')

const skillIds = new Set()
const skillCatalogNumbers = new Set()
const presentationCounts = {
  englishDescription: { local: 0, cloud: 0, total: 0 },
  examples: { local: 0, cloud: 0, total: 0 },
  allowedTools: { local: 0, cloud: 0, total: 0 }
}
const requiredSkillFields = [
  'id',
  'catalogNumber',
  'name',
  'description',
  'groupId',
  'category',
  'preinstalled',
  'availability',
  'evidenceLevel',
  'riskLevel',
  'packagePath',
  'source'
]
for (const skill of allSkills.skills) {
  assert(nonEmpty(skill.id), `Skill id is missing: ${JSON.stringify(skill)}`)
  assert(!skillIds.has(skill.id), `Duplicate Skill id: ${skill.id}`)
  skillIds.add(skill.id)
  for (const field of requiredSkillFields) {
    assert(
      Object.hasOwn(skill, field) && skill[field] !== null && skill[field] !== '',
      `Skill ${skill.id} is missing ${field}`
    )
  }
  assert(
    typeof skill.preinstalled === 'boolean',
    `Skill ${skill.id} preinstalled must be a boolean`
  )
  assert(nonEmpty(skill.sourceId), `Skill ${skill.id} is missing sourceId`)
  assert(typeof skill.sourceUrl === 'string', `Skill ${skill.id} sourceUrl must be a string`)
  if (Object.hasOwn(skill, 'legacyId')) {
    assert(nonEmpty(skill.legacyId), `Skill ${skill.id} legacyId must be non-empty when present`)
  }
  const packageScope = skill.packagePath.startsWith('resources/skills/')
    ? 'local'
    : skill.packagePath.startsWith('resources/cloud-skills/packages/')
      ? 'cloud'
      : undefined
  assert(packageScope, `Skill ${skill.id} has an unsupported packagePath: ${skill.packagePath}`)
  if (Object.hasOwn(skill, 'englishDescription')) {
    assert(
      nonEmpty(skill.englishDescription),
      `Skill ${skill.id} englishDescription must be a non-empty string`
    )
    assert(
      /[A-Za-z]/u.test(skill.englishDescription),
      `Skill ${skill.id} englishDescription must contain Latin letters`
    )
    assert(
      !hasCjk(skill.englishDescription),
      `Skill ${skill.id} englishDescription must not contain CJK characters`
    )
    presentationCounts.englishDescription[packageScope] += 1
    presentationCounts.englishDescription.total += 1
  }
  if (Object.hasOwn(skill, 'examples')) {
    assert(
      Array.isArray(skill.examples) && skill.examples.length > 0,
      `Skill ${skill.id} examples must be a non-empty array`
    )
    for (const example of skill.examples) {
      assert(nonEmpty(example), `Skill ${skill.id} has an empty example`)
      assert(
        example.length >= 8 && example.length <= 200,
        `Skill ${skill.id} example length is out of range: ${example.length}`
      )
    }
    presentationCounts.examples[packageScope] += 1
    presentationCounts.examples.total += 1
  }
  if (Object.hasOwn(skill, 'allowedTools')) {
    assert(
      Array.isArray(skill.allowedTools) && skill.allowedTools.length > 0,
      `Skill ${skill.id} allowedTools must be a non-empty array`
    )
    for (const tool of skill.allowedTools) {
      assert(nonEmpty(tool), `Skill ${skill.id} has an empty allowedTools entry`)
    }
    presentationCounts.allowedTools[packageScope] += 1
    presentationCounts.allowedTools.total += 1
  }
  assert(
    skill.source === 'soma-local' || skill.source === 'soma-import',
    `Skill ${skill.id} has an unknown source: ${skill.source}`
  )
  assert(
    skill.availability === 'installable' || skill.availability === 'preinstalled',
    `Skill ${skill.id} has an unknown availability: ${skill.availability}`
  )
  assert(
    (skill.preinstalled === true) === (skill.availability === 'preinstalled'),
    `Skill ${skill.id} preinstalled flag disagrees with availability`
  )
  assert(
    /^SOMA-SK-\d{4}$/u.test(skill.catalogNumber),
    `Skill ${skill.id} has an invalid catalogNumber: ${skill.catalogNumber}`
  )
  assert(
    !skillCatalogNumbers.has(skill.catalogNumber),
    `Duplicate Skill catalogNumber: ${skill.catalogNumber}`
  )
  skillCatalogNumbers.add(skill.catalogNumber)
  for (const field of [
    'id',
    'name',
    'description',
    'groupId',
    'group',
    'category',
    'catalogNumber',
    'packagePath'
  ]) {
    assert(
      !/codar/iu.test(String(skill[field] ?? '')),
      `Skill ${skill.id} leaks the retired brand in ${field}`
    )
  }
}

const brandedLegacyIds = allSkills.skills.filter((skill) => Object.hasOwn(skill, 'legacyId'))
assert(
  brandedLegacyIds.length === 122,
  `Expected 122 legacy Skill ids, got ${brandedLegacyIds.length}`
)
assert(
  renameEntries.length === 122,
  `Expected 122 frozen Skill rename mappings, got ${renameEntries.length}`
)
const renameByOldId = new Map(renameEntries.map((entry) => [entry.oldId, entry]))
const skillById = new Map(allSkills.skills.map((skill) => [skill.id, skill]))
assert(renameByOldId.size === renameEntries.length, 'Skill rename map contains duplicate oldIds')
assert(
  new Set(renameEntries.map((entry) => entry.newId)).size === renameEntries.length,
  'Skill rename map contains duplicate newIds'
)
assert(
  new Set(brandedLegacyIds.map((skill) => skill.legacyId)).size === brandedLegacyIds.length,
  'Canonical Skills reuse a legacy id'
)
for (const entry of renameEntries) {
  assert(skillById.has(entry.newId), `Skill rename map references a missing Skill: ${entry.newId}`)
}
for (const skill of brandedLegacyIds) {
  const rename = renameByOldId.get(skill.legacyId)
  assert(rename, `Skill ${skill.id} has an unknown legacyId: ${skill.legacyId}`)
  assert(rename.newId === skill.id, `Skill rename map disagrees with ${skill.id}`)
  assert(
    rename.catalogNumber === skill.catalogNumber,
    `Skill rename map catalogNumber disagrees with ${skill.id}`
  )
  assert(!skillById.has(rename.oldId), `Retired Skill id is still canonical: ${rename.oldId}`)
}

const cloudSkills = allSkills.skills.filter(
  (skill) =>
    skill.source === 'soma-import' &&
    skill.availability === 'installable' &&
    nonEmpty(skill.packagePath) &&
    skill.packagePath.startsWith('resources/cloud-skills/packages/')
)
const preinstalledSkills = allSkills.skills.filter((skill) => skill.preinstalled === true)
assert(cloudSkills.length === 482, `Expected 482 cloud Skill packages, got ${cloudSkills.length}`)
assert(
  preinstalledSkills.length === 25,
  `Expected 25 preinstalled Skills, got ${preinstalledSkills.length}`
)
assert(allSkills.groups.length === 37, `Expected 37 Skill groups, got ${allSkills.groups.length}`)
assert(
  allSkills.navigation.length === 38,
  `Expected 38 Skill navigation entries, got ${allSkills.navigation.length}`
)
assert(cloudManifest.totals?.canonical === 1072, 'manifest.json canonical total is stale')
assert(cloudManifest.totals?.cloudPackages === 482, 'manifest.json cloud package total is stale')
assert(cloudManifest.totals?.preinstalled === 25, 'manifest.json preinstalled total is stale')
assert(cloudManifest.totals?.groups === 37, 'manifest.json group total is stale')
assert(
  !Object.hasOwn(cloudManifest, 'skills'),
  'manifest.json must not duplicate the Skill inventory'
)
assert(
  JSON.stringify(cloudManifest.groups) === JSON.stringify(allSkills.groups),
  'manifest.json groups disagree with all-skills.json'
)
assert(
  JSON.stringify(cloudManifest.navigation) === JSON.stringify(allSkills.navigation),
  'manifest.json navigation disagrees with all-skills.json'
)

const groupedSkillIds = []
for (const group of allSkills.groups) {
  assert(nonEmpty(group.id), 'Skill group id is missing')
  assert(Array.isArray(group.skillIds), `Skill group ${group.id} has no skillIds`)
  assert(group.count === group.skillIds.length, `Skill group ${group.id} count is stale`)
  assert(
    group.local + group.cloud === group.count,
    `Skill group ${group.id} local/cloud counts do not add up`
  )
  for (const skillId of group.skillIds) {
    assert(skillById.has(skillId), `Skill group ${group.id} references missing Skill ${skillId}`)
    groupedSkillIds.push(skillId)
  }
}
assert(groupedSkillIds.length === 1072, 'Skill groups must cover every canonical Skill once')
assert(new Set(groupedSkillIds).size === 1072, 'Skill groups must not duplicate a Skill')

const preinstalledFilter = allSkills.navigation.find((entry) => entry.type === 'filter')
assert(preinstalledFilter, 'Skill navigation is missing the preinstalled filter')
assert(
  preinstalledFilter.preinstalled === 25 && preinstalledFilter.skillIds.length === 25,
  'Preinstalled Skill filter is stale'
)

// ── Connectors ────────────────────────────────────────────────────────────────────────────────
assert(Array.isArray(CONNECTOR_CATALOG), 'CONNECTOR_CATALOG must be an array')
assert(CONNECTOR_CATALOG.length === 37, `Expected 37 Connectors, got ${CONNECTOR_CATALOG.length}`)
const connectorIds = new Set()
for (const connector of CONNECTOR_CATALOG) {
  assert(nonEmpty(connector.id), 'Connector id is missing')
  assert(!connectorIds.has(connector.id), `Duplicate Connector id: ${connector.id}`)
  connectorIds.add(connector.id)
  for (const field of ['displayNameZh', 'descriptionZh', 'useWhenZh']) {
    assert(hasHan(connector[field]), `Connector ${connector.id} ${field} must be Chinese copy`)
  }
  assert(
    Array.isArray(connector.capabilityTags) && connector.capabilityTags.length > 0,
    `Connector ${connector.id} must declare capability tags`
  )
  for (const tag of connector.capabilityTags) {
    assert(nonEmpty(tag), `Connector ${connector.id} has an empty capability tag`)
  }
  assert(connector.navigation, `Connector ${connector.id} is missing navigation`)
}

const resourceCatalogSource = fs.readFileSync(resourceCatalogPath, 'utf8')
assert(
  !resourceCatalogSource.includes('CONNECTOR_PRESENTATION'),
  'resource-catalog.ts must not keep a renderer-only CONNECTOR_PRESENTATION map'
)
assert(
  /const CONNECTOR_METADATA\s*=\s*new Map\(\s*CONNECTOR_CATALOG\.map\(/u.test(
    resourceCatalogSource
  ),
  'renderer Connector metadata must derive from CONNECTOR_CATALOG'
)

const extractArrayLiteral = (source, marker) => {
  const markerIndex = source.indexOf(marker)
  assert(markerIndex >= 0, `Missing ${marker}`)
  const equalsIndex = source.indexOf('=', markerIndex)
  assert(equalsIndex >= 0, `Missing assignment for ${marker}`)
  const start = source.indexOf('[', equalsIndex)
  assert(start >= 0, `Missing array literal for ${marker}`)
  let depth = 0
  let quote = ''
  let escaped = false
  for (let index = start; index < source.length; index += 1) {
    const character = source[index]
    if (quote) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === quote) quote = ''
      continue
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character
      continue
    }
    if (character === '[') {
      depth += 1
      continue
    }
    if (character !== ']') continue
    depth -= 1
    if (depth === 0) {
      const literal = source.slice(start, index + 1)
      return Function(`"use strict"; return (${literal})`)()
    }
  }
  throw new Error(`Unterminated array literal for ${marker}`)
}

const connectorDomains = extractArrayLiteral(resourceCatalogSource, 'const CONNECTOR_DOMAINS')
assert(Array.isArray(connectorDomains) && connectorDomains.length > 0, 'CONNECTOR_DOMAINS is empty')
const connectorPaths = new Set()
for (const domain of connectorDomains) {
  for (const subject of domain.subjects) {
    for (const direction of subject.directions) {
      connectorPaths.add(`${domain.id}/${subject.id}/${direction.id}`)
    }
  }
}
for (const connector of CONNECTOR_CATALOG) {
  const navigationPath = `${connector.navigation.domainId}/${connector.navigation.subjectId}/${connector.navigation.directionId}`
  assert(
    connectorPaths.has(navigationPath),
    `Connector ${connector.id} navigation path does not resolve: ${navigationPath}`
  )
}

// ── Databases ─────────────────────────────────────────────────────────────────────────────────
assert(
  SOMA_DATABASE_SOURCES.length === 248,
  `Expected 248 database sources, got ${SOMA_DATABASE_SOURCES.length}`
)
const accessPaths = ['connector', 'browser', 'application', 'paid', 'directory']
const accessPathCounts = Object.fromEntries(accessPaths.map((accessPath) => [accessPath, 0]))
const databaseIds = new Set()
const databaseSlugs = new Set()
const resolveAccessPath = ({ connectorId, accessState, readiness }) => {
  if (readiness === 'READY_API' && connectorId) return 'connector'
  if (accessState === 'paid') return 'paid'
  if (readiness === 'BROWSER_FLOW' || readiness === 'READY_FILE') return 'browser'
  if (
    readiness === 'APPLICATION_FLOW' ||
    readiness === 'NEEDS_AUTH' ||
    accessState === 'application'
  ) {
    return 'application'
  }
  return 'directory'
}

for (const source of SOMA_DATABASE_SOURCES) {
  assert(nonEmpty(source.id), 'Database source id is missing')
  assert(!databaseIds.has(source.id), `Duplicate database source id: ${source.id}`)
  databaseIds.add(source.id)
  assert(nonEmpty(source.slug), `Database source ${source.id} is missing slug`)
  assert(!databaseSlugs.has(source.slug), `Duplicate database source slug: ${source.slug}`)
  databaseSlugs.add(source.slug)
  assert(accessPaths.includes(source.accessPath), `Database ${source.id} has an invalid accessPath`)
  accessPathCounts[source.accessPath] += 1
  let entryUrl
  try {
    entryUrl = new URL(source.entryUrl)
  } catch {
    throw new Error(`Database ${source.id} has an invalid entryUrl: ${source.entryUrl}`)
  }
  assert(
    entryUrl.protocol === 'https:' || entryUrl.protocol === 'http:',
    `Database ${source.id} entryUrl must use HTTP(S)`
  )
  const connectorId = SOMA_DATABASE_CONNECTOR_IDS[source.slug]
  const resolvedAccessPath = resolveAccessPath({
    connectorId,
    accessState: source.accessState,
    readiness: source.readiness
  })
  assert(
    resolvedAccessPath === source.accessPath,
    `Database ${source.id} accessPath ${source.accessPath} disagrees with the resolution policy (${resolvedAccessPath})`
  )
}

const connectorMappings = Object.entries(SOMA_DATABASE_CONNECTOR_IDS)
assert(
  connectorMappings.length === 68,
  `Expected 68 database Connector mappings, got ${connectorMappings.length}`
)
for (const [slug, connectorId] of connectorMappings) {
  assert(databaseSlugs.has(slug), `Database Connector map references an unknown slug: ${slug}`)
  assert(
    connectorIds.has(connectorId),
    `Database ${slug} maps to an unknown Connector: ${connectorId}`
  )
}
const databasesWithoutConnector = SOMA_DATABASE_SOURCES.filter(
  (source) => !SOMA_DATABASE_CONNECTOR_IDS[source.slug]
)
const connectorAccessCount = SOMA_DATABASE_SOURCES.filter(
  (source) => source.accessPath === 'connector'
).length
assert(
  connectorAccessCount === 47,
  `Expected 47 connector-backed database sources, got ${connectorAccessCount}`
)
assert(
  accessPathCounts.paid === 6,
  `Expected 6 paid database sources, got ${accessPathCounts.paid}`
)

// ── Specialists ──────────────────────────────────────────────────────────────────────────────
const seedPath = path.join(specialistsRoot, 'seed-catalog.json')
const specialistManifestPath = path.join(specialistsRoot, 'manifest.json')
const specialistDependenciesPath = path.join(specialistsRoot, 'dependencies.json')
const specialistPromptContractPath = path.join(specialistsRoot, 'prompt-contract.json')
const seedBytes = fs.readFileSync(seedPath)
const seed = JSON.parse(seedBytes.toString('utf8'))
const specialistManifest = readJson(specialistManifestPath)

assert(seed.version === 1, 'seed-catalog.json version must be 1')
assert(Array.isArray(seed.specialists), 'seed-catalog.json must contain a specialists array')
assert(
  seed.specialists.length === 38,
  `Expected 38 Specialists in the seed catalog, got ${seed.specialists.length}`
)
assert(specialistManifest.version === 1, 'Specialist manifest version must be 1')
assert(
  specialistManifest.generatedFrom?.path === 'seed-catalog.json',
  'Specialist manifest must reference the seed catalog'
)
assert(
  specialistManifest.generatedFrom?.sha256 === sha256(seedBytes),
  'Specialist manifest was generated from a different seed catalog'
)
assert(
  specialistManifest.specialists?.length === 38,
  `Expected 38 Specialists in the manifest, got ${specialistManifest.specialists?.length}`
)
assert(specialistManifest.totals?.specialists === 38, 'Specialist manifest total is stale')
assert(specialistManifest.totals?.preinstalled === 3, 'Specialist preinstalled total is stale')
assert(specialistManifest.totals?.cloud === 35, 'Specialist cloud total is stale')

const manifestSpecialistsById = new Map(
  specialistManifest.specialists.map((specialist) => [specialist.id, specialist])
)
assert(manifestSpecialistsById.size === 38, 'Specialist manifest contains duplicate ids')
let preinstalledSpecialists = 0
let cloudSpecialists = 0
for (const entry of seed.specialists) {
  assert(nonEmpty(entry.id), 'Specialist id is missing in the seed catalog')
  const specialist = manifestSpecialistsById.get(entry.id)
  assert(specialist, `Specialist ${entry.id} is missing from the manifest`)
  assert(
    entry.preinstall === true ? specialist.preinstall === true : !specialist.preinstall,
    `Specialist ${entry.id} preinstall flag is stale`
  )
  if (entry.preinstall === true) preinstalledSpecialists += 1
  else cloudSpecialists += 1

  if (nonEmpty(entry.directory)) {
    const directory = path.join(specialistsRoot, entry.directory)
    const specialistJsonPath = path.join(directory, 'specialist.json')
    const packageManifestPath = path.join(directory, 'manifest.json')
    assert(fs.existsSync(specialistJsonPath), `Specialist ${entry.id} specialist.json is missing`)
    assert(fs.existsSync(packageManifestPath), `Specialist ${entry.id} package manifest is missing`)
    const specialistJson = readJson(specialistJsonPath)
    const packageManifest = readJson(packageManifestPath)
    assert(packageManifest.id === entry.id, `Specialist ${entry.id} package id does not match`)
    assert(semver.test(packageManifest.version), `Specialist ${entry.id} version must be SemVer`)
    const displayName = entry.display_name ?? specialistJson.display_name ?? specialistJson.name
    const summary = entry.summary ?? specialistJson.description
    assert(nonEmpty(displayName), `Specialist ${entry.id} display name is missing`)
    assert(nonEmpty(summary), `Specialist ${entry.id} summary is missing`)
    assert(specialist.directory === entry.directory, `Specialist ${entry.id} directory is stale`)
    assert(
      specialist.version === packageManifest.version,
      `Specialist ${entry.id} version is stale`
    )
    assert(specialist.display_name === displayName, `Specialist ${entry.id} display name is stale`)
    assert(specialist.summary === summary, `Specialist ${entry.id} summary is stale`)
    assert(
      specialist.skill_count ===
        (Array.isArray(specialistJson.skill_ids) ? specialistJson.skill_ids.length : 0),
      `Specialist ${entry.id} skill count is stale`
    )
    assert(
      specialist.connector_count ===
        (Array.isArray(specialistJson.connector_ids) ? specialistJson.connector_ids.length : 0),
      `Specialist ${entry.id} Connector count is stale`
    )
    continue
  }

  assert(nonEmpty(entry.archive), `Specialist ${entry.id} archive is missing`)
  assert(nonEmpty(entry.release), `Specialist ${entry.id} release is missing`)
  const archivePath = path.join(specialistsRoot, entry.archive)
  const releasePath = path.join(specialistsRoot, entry.release)
  assert(fs.existsSync(archivePath), `Specialist ${entry.id} archive is missing`)
  assert(fs.existsSync(releasePath), `Specialist ${entry.id} release is missing`)
  const release = readJson(releasePath)
  assert(semver.test(release.version), `Specialist ${entry.id} release version must be SemVer`)
  assert(release.specialist_id === entry.id, `Specialist ${entry.id} release id does not match`)
  assert(
    release.artifact?.sha256 === sha256(fs.readFileSync(archivePath)),
    `Specialist ${entry.id} release digest does not match its archive`
  )
  const preinstalledArchive = unzipSync(new Uint8Array(fs.readFileSync(archivePath)))
  const preinstalledSpecialist = JSON.parse(
    Buffer.from(preinstalledArchive['specialist.json']).toString('utf8')
  )
  assert(
    String(preinstalledSpecialist.system_prompt ?? '').includes(
      SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER
    ),
    `Specialist ${entry.id} preinstalled archive is missing the shared prompt contract`
  )
  assert(nonEmpty(entry.display_name), `Specialist ${entry.id} display name is missing`)
  assert(nonEmpty(entry.summary), `Specialist ${entry.id} summary is missing`)
  assert(specialist.archive === entry.archive, `Specialist ${entry.id} archive is stale`)
  assert(specialist.release === entry.release, `Specialist ${entry.id} release path is stale`)
  assert(specialist.version === release.version, `Specialist ${entry.id} version is stale`)
  assert(
    specialist.display_name === entry.display_name,
    `Specialist ${entry.id} display name is stale`
  )
  assert(specialist.summary === entry.summary, `Specialist ${entry.id} summary is stale`)
  assert(
    specialist.skill_count === (release.defaults?.skill_ids?.length ?? 0),
    `Specialist ${entry.id} skill count is stale`
  )
  assert(
    specialist.connector_count === (release.defaults?.connector_ids?.length ?? 0),
    `Specialist ${entry.id} Connector count is stale`
  )
}
assert(
  preinstalledSpecialists === 3,
  `Expected 3 preinstalled Specialists, got ${preinstalledSpecialists}`
)
assert(cloudSpecialists === 35, `Expected 35 cloud Specialists, got ${cloudSpecialists}`)

const specialistPromptContract = readJson(specialistPromptContractPath)
assert(specialistPromptContract.version === 1, 'Specialist prompt-contract.json version must be 1')
assert(
  specialistPromptContract.promptContractVersion === SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION,
  'Specialist prompt-contract.json version is stale'
)
assert(
  specialistPromptContract.marker === SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER,
  'Specialist prompt-contract.json marker is stale'
)
assert(
  specialistPromptContract.specialists === cloudSpecialists,
  'Specialist prompt-contract.json count is stale'
)
for (const entry of seed.specialists.filter((specialist) => specialist.preinstall !== true)) {
  const directory = path.join(specialistsRoot, entry.directory ?? entry.id)
  const specialistJson = readJson(path.join(directory, 'specialist.json'))
  const packageManifest = readJson(path.join(directory, 'manifest.json'))
  assert(
    String(specialistJson.system_prompt ?? '').includes(SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER),
    `Specialist ${entry.id} is missing the shared prompt contract`
  )
}

// ── Specialist dependencies ──────────────────────────────────────────────────────────────────
assert(
  fs.existsSync(specialistDependenciesPath),
  'Specialist dependencies.json is missing. Run npm run generate:soma-specialist-dependencies.'
)
const specialistDependencies = readJson(specialistDependenciesPath)
assert(specialistDependencies.version === 1, 'Specialist dependencies version must be 1')
assert(
  nonEmpty(specialistDependencies.generatedAt) &&
    !Number.isNaN(Date.parse(specialistDependencies.generatedAt)),
  'Specialist dependencies generatedAt must be a valid ISO date'
)
assert(
  Array.isArray(specialistDependencies.specialists),
  'Specialist dependencies must contain a specialists array'
)
assert(
  specialistDependencies.specialists.length === 38,
  `Expected 38 Specialist dependency records, got ${specialistDependencies.specialists.length}`
)
const dependencyById = new Map()
let dependencySkillCount = 0
let dependencyLocalSkillCount = 0
let dependencyConnectorCount = 0
let dependencyMcpServerCount = 0
let dependencyUnresolvedCount = 0
for (const dependency of specialistDependencies.specialists) {
  assert(nonEmpty(dependency.id), 'Specialist dependency id is missing')
  assert(!dependencyById.has(dependency.id), `Duplicate Specialist dependency id: ${dependency.id}`)
  dependencyById.set(dependency.id, dependency)
  const specialist = manifestSpecialistsById.get(dependency.id)
  assert(specialist, `Specialist dependency references an unknown Specialist: ${dependency.id}`)
  assert(
    dependency.displayName === specialist.display_name,
    `Specialist ${dependency.id} dependency displayName is stale`
  )
  assert(
    Array.isArray(dependency.skillIds),
    `Specialist ${dependency.id} skillIds must be an array`
  )
  assert(
    new Set(dependency.skillIds).size === dependency.skillIds.length,
    `Specialist ${dependency.id} dependency skillIds contain duplicates`
  )
  assert(
    Array.isArray(dependency.localSkillIds) &&
      dependency.localSkillIds.every((skillId) => nonEmpty(skillId)),
    `Specialist ${dependency.id} localSkillIds must be non-empty strings`
  )
  assert(
    new Set(dependency.localSkillIds).size === dependency.localSkillIds.length,
    `Specialist ${dependency.id} dependency localSkillIds contain duplicates`
  )
  assert(
    dependency.localSkillIds.every((skillId) => !dependency.skillIds.includes(skillId)),
    `Specialist ${dependency.id} has a skill in both skillIds and localSkillIds`
  )
  assert(
    dependency.skillCount === dependency.skillIds.length + dependency.localSkillIds.length,
    `Specialist ${dependency.id} skillCount does not match skillIds + localSkillIds`
  )
  for (const skillId of dependency.skillIds) {
    assert(
      skillIds.has(skillId),
      `Specialist ${dependency.id} references unknown Skill: ${skillId}`
    )
  }
  assert(
    Array.isArray(dependency.connectorIds),
    `Specialist ${dependency.id} connectorIds must be an array`
  )
  assert(
    Array.isArray(dependency.requiredConnectorIds),
    `Specialist ${dependency.id} requiredConnectorIds must be an array`
  )
  assert(
    Array.isArray(dependency.optionalConnectorIds),
    `Specialist ${dependency.id} optionalConnectorIds must be an array`
  )
  assert(
    new Set(dependency.connectorIds).size === dependency.connectorIds.length,
    `Specialist ${dependency.id} dependency connectorIds contain duplicates`
  )
  assert(
    dependency.requiredConnectorIds.every(
      (connectorId) =>
        dependency.connectorIds.includes(connectorId) &&
        !dependency.optionalConnectorIds.includes(connectorId)
    ),
    `Specialist ${dependency.id} required Connectors are inconsistent`
  )
  assert(
    dependency.optionalConnectorIds.every((connectorId) =>
      dependency.connectorIds.includes(connectorId)
    ),
    `Specialist ${dependency.id} optional Connectors are inconsistent`
  )
  assert(
    dependency.connectorIds.every((connectorId) =>
      [...dependency.requiredConnectorIds, ...dependency.optionalConnectorIds].includes(connectorId)
    ),
    `Specialist ${dependency.id} Connector requirement projection is incomplete`
  )
  for (const connectorId of dependency.connectorIds) {
    assert(
      connectorIds.has(connectorId),
      `Specialist ${dependency.id} references unknown Connector: ${connectorId}`
    )
  }
  assert(
    Array.isArray(dependency.mcpServerIds) &&
      dependency.mcpServerIds.every((serverId) => nonEmpty(serverId)),
    `Specialist ${dependency.id} mcpServerIds must be non-empty strings`
  )
  assert(
    new Set(dependency.mcpServerIds).size === dependency.mcpServerIds.length,
    `Specialist ${dependency.id} dependency mcpServerIds contain duplicates`
  )
  assert(
    Array.isArray(dependency.unresolved) &&
      dependency.unresolved.every((reason) => nonEmpty(reason)),
    `Specialist ${dependency.id} unresolved entries must be non-empty strings`
  )
  assert(
    dependency.unresolved.length === 0,
    `Specialist ${dependency.id} has unresolved dependencies: ${dependency.unresolved.join('; ')}`
  )
  dependencySkillCount += dependency.skillCount
  dependencyLocalSkillCount += dependency.localSkillIds.length
  dependencyConnectorCount += dependency.connectorIds.length
  dependencyMcpServerCount += dependency.mcpServerIds.length
  dependencyUnresolvedCount += dependency.unresolved.length
}
assert(dependencyById.size === 38, 'Specialist dependencies contain duplicate ids')
for (const specialistId of manifestSpecialistsById.keys()) {
  assert(dependencyById.has(specialistId), `Specialist ${specialistId} is missing dependencies`)
}

console.log(
  JSON.stringify(
    {
      ok: true,
      skills: {
        canonical: allSkills.skills.length,
        cloudPackages: cloudSkills.length,
        preinstalled: preinstalledSkills.length,
        groups: allSkills.groups.length,
        navigation: allSkills.navigation.length,
        legacyIds: brandedLegacyIds.length
      },
      presentationFields: presentationCounts,
      connectors: {
        total: CONNECTOR_CATALOG.length,
        navigationPaths: connectorPaths.size
      },
      databases: {
        sources: SOMA_DATABASE_SOURCES.length,
        accessPaths: accessPathCounts,
        connectorMappings: connectorMappings.length,
        connectorBacked: connectorAccessCount,
        withoutConnector: databasesWithoutConnector.length
      },
      specialists: {
        total: specialistManifest.specialists.length,
        preinstalled: preinstalledSpecialists,
        cloud: cloudSpecialists,
        promptContract: specialistPromptContract.promptContractVersion
      },
      specialistDependencies: {
        total: dependencyById.size,
        skillCount: dependencySkillCount,
        canonicalSkills: dependencySkillCount - dependencyLocalSkillCount,
        localSkills: dependencyLocalSkillCount,
        localSkillSpecialists: specialistDependencies.specialists.filter(
          (dependency) => dependency.localSkillIds.length > 0
        ).length,
        connectors: dependencyConnectorCount,
        requiredConnectors: specialistDependencies.specialists.reduce(
          (sum, dependency) => sum + dependency.requiredConnectorIds.length,
          0
        ),
        optionalConnectors: specialistDependencies.specialists.reduce(
          (sum, dependency) => sum + dependency.optionalConnectorIds.length,
          0
        ),
        mcpServers: dependencyMcpServerCount,
        unresolved: dependencyUnresolvedCount
      }
    },
    null,
    2
  )
)
