#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

import { unzipSync } from 'fflate'
import yaml from 'js-yaml'

import { CONNECTOR_CATALOG } from '../packages/connector-builtins/src/catalog.ts'

const root = path.resolve(import.meta.dirname, '..')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const seedPath = path.join(specialistsRoot, 'seed-catalog.json')
const manifestPath = path.join(specialistsRoot, 'manifest.json')
const allSkillsPath = path.join(root, 'resources', 'cloud-skills', 'all-skills.json')
const renamePath = path.join(root, 'resources', 'cloud-skills', 'skill-id-renames.json')
const outputPath = path.join(specialistsRoot, 'dependencies.json')
const check = process.argv.includes('--check')

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const readJson = (absolute) => JSON.parse(fs.readFileSync(absolute, 'utf8'))
const normalize = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
const uniqueSorted = (values) =>
  [...new Set(values)].sort((left, right) => left.localeCompare(right))

const seed = readJson(seedPath)
const manifest = readJson(manifestPath)
const allSkills = readJson(allSkillsPath)
const renameEntries = readJson(renamePath)

assert(seed.version === 1, 'seed-catalog.json version must be 1')
assert(Array.isArray(seed.specialists), 'seed-catalog.json must contain a specialists array')
assert(seed.specialists.length === 38, `Expected 38 Specialists, got ${seed.specialists.length}`)
assert(Array.isArray(manifest.specialists), 'manifest.json must contain a specialists array')
assert(Array.isArray(allSkills.skills), 'all-skills.json must contain a skills array')
assert(Array.isArray(renameEntries), 'skill-id-renames.json must contain an array')

const canonicalSkillIds = new Set(allSkills.skills.map((skill) => skill.id))
const manifestById = new Map(manifest.specialists.map((specialist) => [specialist.id, specialist]))
const validConnectorIds = new Set(CONNECTOR_CATALOG.map((connector) => connector.id))

const skillAliases = new Map()
const ambiguousSkillAliases = new Set()
const addSkillAlias = (alias, canonicalId) => {
  const key = normalize(alias)
  if (!key || !canonicalSkillIds.has(canonicalId)) return
  const existing = skillAliases.get(key)
  if (existing && existing !== canonicalId) ambiguousSkillAliases.add(key)
  else skillAliases.set(key, canonicalId)
}
for (const skill of allSkills.skills) {
  for (const alias of [skill.id, skill.sourceId, skill.legacyId, `imported-${skill.id}`]) {
    addSkillAlias(alias, skill.id)
  }
  if (skill.legacyId) addSkillAlias(`imported-${skill.legacyId}`, skill.id)
}
for (const rename of renameEntries) {
  addSkillAlias(rename.oldId, rename.newId)
  addSkillAlias(`imported-${rename.oldId}`, rename.newId)
}

const resolveSkillId = (rawId) => {
  const key = normalize(rawId)
  if (ambiguousSkillAliases.has(key)) {
    return { reason: `skill "${rawId}": alias is ambiguous in all-skills.json` }
  }
  const direct = skillAliases.get(key)
  if (direct) return { id: direct }
  if (key.startsWith('imported-')) {
    const stripped = key.slice('imported-'.length)
    const match = skillAliases.get(stripped)
    if (match) return { id: match }
  }
  return {
    reason:
      `skill "${rawId}": no canonical match in all-skills.json ` +
      '(checked id, sourceId, legacyId, imported- prefix and skill-id-renames)'
  }
}

const parseFrontmatter = (source) => {
  const normalized = source.replace(/^\uFEFF/u, '').replace(/\r\n/gu, '\n')
  if (!normalized.startsWith('---\n')) return {}
  const end = normalized.indexOf('\n---', 4)
  if (end < 0) throw new Error('unterminated YAML frontmatter')
  const parsed = yaml.load(normalized.slice(4, end))
  if (!parsed) return {}
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('YAML frontmatter must be an object')
  }
  return parsed
}

const MCP_SERVER_KEY = /^(?:mcp|mcp(?:_|-)?servers?|mcp_server_ids?|mcpServerIds?)$/iu
const extractMcpServerIds = (metadata) => {
  const ids = new Set()
  const add = (value) => {
    if (typeof value !== 'string') return
    const id = value.trim()
    if (id) ids.add(id)
  }
  const collect = (value) => {
    if (typeof value === 'string') {
      add(value)
      return
    }
    if (Array.isArray(value)) {
      for (const entry of value) collect(entry)
      return
    }
    if (!value || typeof value !== 'object') return
    const identityKeys = ['id', 'name', 'server', 'serverId', 'server_id']
    const identity = identityKeys
      .map((key) => value[key])
      .find((entry) => typeof entry === 'string')
    if (identity) {
      add(identity)
      return
    }
    for (const key of Object.keys(value)) add(key)
  }
  const walk = (value, depth) => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 2) return
    for (const [key, entry] of Object.entries(value)) {
      if (MCP_SERVER_KEY.test(key)) collect(entry)
      else if (key === 'soma' && entry && typeof entry === 'object') walk(entry, depth + 1)
    }
  }
  walk(metadata, 0)
  return [...ids]
}

const textFromArchive = (files, name) => {
  const bytes = files[name]
  return bytes ? Buffer.from(bytes).toString('utf8') : undefined
}

const readPackage = (entry) => {
  const manifestEntry = manifestById.get(entry.id)
  assert(manifestEntry, `Specialist ${entry.id} is missing from manifest.json`)

  if (typeof entry.directory === 'string' && entry.directory) {
    const directory = path.join(specialistsRoot, entry.directory)
    const specialist = readJson(path.join(directory, 'specialist.json'))
    const packageManifest = readJson(path.join(directory, 'manifest.json'))
    assert(packageManifest.id === entry.id, `Specialist ${entry.id} package id does not match`)
    return {
      id: entry.id,
      displayName:
        manifestEntry.display_name ?? specialist.display_name ?? specialist.name ?? entry.id,
      declaredSkillIds: Array.isArray(specialist.skill_ids) ? specialist.skill_ids : [],
      packagedSkillIds: [],
      connectorIds: Array.isArray(specialist.connector_ids) ? specialist.connector_ids : [],
      metadata: [packageManifest, specialist],
      skillMetadata: new Map()
    }
  }

  assert(
    typeof entry.archive === 'string' && entry.archive,
    `Specialist ${entry.id} archive is missing`
  )
  const archivePath = path.join(specialistsRoot, entry.archive)
  assert(fs.existsSync(archivePath), `Specialist ${entry.id} archive is missing: ${entry.archive}`)
  const files = unzipSync(new Uint8Array(fs.readFileSync(archivePath)))
  const manifestText = textFromArchive(files, 'manifest.json')
  assert(manifestText, `Specialist ${entry.id} archive is missing manifest.json`)
  const packageManifest = JSON.parse(manifestText)
  assert(packageManifest.id === entry.id, `Specialist ${entry.id} package id does not match`)

  const specialistText = textFromArchive(files, 'specialist.json')
  const specialist = specialistText ? JSON.parse(specialistText) : {}
  const declaredSkillIds = Array.isArray(specialist.skill_ids)
    ? specialist.skill_ids
    : Array.isArray(packageManifest.skills)
      ? packageManifest.skills.map((skill) => skill.id).filter(Boolean)
      : []
  const packagedSkillIds = uniqueSorted(
    Object.keys(files).flatMap((name) => {
      const match = /^skills\/([^/]+)\//u.exec(name)
      return match ? [match[1]] : []
    })
  )
  const skillMetadata = new Map()
  for (const skillId of packagedSkillIds) {
    const skillText = textFromArchive(files, `skills/${skillId}/SKILL.md`)
    if (!skillText) continue
    try {
      skillMetadata.set(skillId, parseFrontmatter(skillText))
    } catch (error) {
      skillMetadata.set(skillId, {
        __somaFrontmatterError: error instanceof Error ? error.message : String(error)
      })
    }
  }

  return {
    id: entry.id,
    displayName:
      manifestEntry.display_name ?? specialist.display_name ?? specialist.name ?? entry.id,
    declaredSkillIds,
    packagedSkillIds,
    connectorIds: Array.isArray(specialist.connector_ids) ? specialist.connector_ids : [],
    metadata: [packageManifest, specialist],
    skillMetadata
  }
}

const buildSpecialist = (entry) => {
  const pkg = readPackage(entry)
  const unresolved = new Set()
  const declared = uniqueSorted(pkg.declaredSkillIds.map((id) => String(id).trim()).filter(Boolean))
  const packaged = uniqueSorted(pkg.packagedSkillIds.map((id) => String(id).trim()).filter(Boolean))
  const carried = uniqueSorted([...declared, ...packaged])
  const packagedSet = new Set(packaged)

  if (carried.length === 0) {
    unresolved.add(`specialist "${pkg.id}": no skill ids resolved from package metadata or archive`)
  }
  for (const skillId of packaged) {
    if (!pkg.skillMetadata.has(skillId)) {
      unresolved.add(`skill "${skillId}": package directory is missing SKILL.md`)
    }
  }

  const canonicalSkillIds = new Set()
  const localSkillIds = new Set()
  for (const skillId of carried) {
    const resolved = resolveSkillId(skillId)
    if (resolved.id) {
      canonicalSkillIds.add(resolved.id)
      continue
    }
    if (packagedSet.has(skillId)) localSkillIds.add(skillId)
    else unresolved.add(resolved.reason)
  }

  const connectorIds = new Set()
  for (const connectorId of uniqueSorted(
    pkg.connectorIds.map((id) => String(id).trim()).filter(Boolean)
  )) {
    if (validConnectorIds.has(connectorId)) connectorIds.add(connectorId)
    else unresolved.add(`connector "${connectorId}": no matching id in CONNECTOR_CATALOG`)
  }

  const mcpServerIds = new Set()
  for (const metadata of pkg.metadata) {
    for (const id of extractMcpServerIds(metadata)) mcpServerIds.add(id)
  }
  for (const [skillId, metadata] of pkg.skillMetadata) {
    if (metadata.__somaFrontmatterError) {
      unresolved.add(
        `skill "${skillId}": cannot parse SKILL.md frontmatter: ${metadata.__somaFrontmatterError}`
      )
      continue
    }
    for (const id of extractMcpServerIds(metadata)) mcpServerIds.add(id)
  }

  const skillIds = uniqueSorted([...canonicalSkillIds])
  const localSkills = uniqueSorted([...localSkillIds])
  const optionalConnectorIds = uniqueSorted([...connectorIds])
  return {
    id: pkg.id,
    displayName: String(pkg.displayName).trim(),
    skillIds,
    localSkillIds: localSkills,
    skillCount: skillIds.length + localSkills.length,
    connectorIds: optionalConnectorIds,
    requiredConnectorIds: [],
    optionalConnectorIds,
    mcpServerIds: uniqueSorted([...mcpServerIds]),
    unresolved: uniqueSorted([...unresolved])
  }
}

const buildDependencies = (generatedAt) => ({
  version: 1,
  generatedAt,
  specialists: seed.specialists.map(buildSpecialist)
})

const summarize = (dependencies) => {
  const unresolvedEntries = dependencies.specialists.flatMap((specialist) =>
    specialist.unresolved.map((reason) => ({ specialistId: specialist.id, reason }))
  )
  return {
    ok: true,
    specialists: dependencies.specialists.length,
    skillIds: dependencies.specialists.reduce(
      (sum, specialist) => sum + specialist.skillIds.length,
      0
    ),
    localSkillIds: dependencies.specialists.reduce(
      (sum, specialist) => sum + specialist.localSkillIds.length,
      0
    ),
    skillCount: dependencies.specialists.reduce(
      (sum, specialist) => sum + specialist.skillCount,
      0
    ),
    localSkillSpecialists: dependencies.specialists.filter(
      (specialist) => specialist.localSkillIds.length > 0
    ).length,
    connectors: dependencies.specialists.reduce(
      (sum, specialist) => sum + specialist.connectorIds.length,
      0
    ),
    optionalConnectors: dependencies.specialists.reduce(
      (sum, specialist) => sum + specialist.optionalConnectorIds.length,
      0
    ),
    mcpServers: dependencies.specialists.reduce(
      (sum, specialist) => sum + specialist.mcpServerIds.length,
      0
    ),
    unresolved: unresolvedEntries.length,
    unresolvedEntries
  }
}

const existing = check && fs.existsSync(outputPath) ? readJson(outputPath) : undefined
if (check && !existing)
  throw new Error(`Missing ${outputPath}. Run npm run generate:soma-specialist-dependencies.`)
assert(
  !existing || typeof existing.generatedAt === 'string',
  'dependencies.json generatedAt is invalid'
)

const dependencies = buildDependencies(existing?.generatedAt ?? new Date().toISOString())
for (const specialist of dependencies.specialists) {
  assert(
    specialist.skillCount === specialist.skillIds.length + specialist.localSkillIds.length,
    `Specialist ${specialist.id} skillCount does not match skillIds + localSkillIds`
  )
  assert(
    new Set(specialist.skillIds).size === specialist.skillIds.length,
    `Specialist ${specialist.id} has duplicate resolved skill ids`
  )
  assert(
    new Set(specialist.localSkillIds).size === specialist.localSkillIds.length,
    `Specialist ${specialist.id} has duplicate local skill ids`
  )
  assert(
    specialist.localSkillIds.every((skillId) => !specialist.skillIds.includes(skillId)),
    `Specialist ${specialist.id} has a skill in both skillIds and localSkillIds`
  )
  assert(
    new Set(specialist.connectorIds).size === specialist.connectorIds.length,
    `Specialist ${specialist.id} has duplicate Connector ids`
  )
  assert(
    specialist.requiredConnectorIds.every(
      (connectorId) =>
        specialist.connectorIds.includes(connectorId) &&
        !specialist.optionalConnectorIds.includes(connectorId)
    ),
    `Specialist ${specialist.id} has inconsistent required and optional Connector ids`
  )
  assert(
    specialist.optionalConnectorIds.every((connectorId) =>
      specialist.connectorIds.includes(connectorId)
    ),
    `Specialist ${specialist.id} has an optional Connector outside connectorIds`
  )
}
assert(dependencies.specialists.length === 38, 'dependencies.json must contain 38 Specialists')
const unresolvedEntries = dependencies.specialists.flatMap((specialist) =>
  specialist.unresolved.map((reason) => ({ specialistId: specialist.id, reason }))
)
if (unresolvedEntries.length > 0) {
  console.error(
    JSON.stringify({ ok: false, unresolved: unresolvedEntries.length, unresolvedEntries }, null, 2)
  )
  process.exit(1)
}

const serialized = `${JSON.stringify(dependencies, null, 2)}\n`
let stale = false
if (check) {
  if (JSON.stringify(existing) !== JSON.stringify(dependencies)) {
    stale = true
    console.error(
      'Specialist dependencies are stale. Run npm run generate:soma-specialist-dependencies.'
    )
    process.exitCode = 1
  }
} else {
  fs.writeFileSync(outputPath, serialized, 'utf8')
}

const summary = summarize(dependencies)
if (stale) summary.ok = false
console.log(JSON.stringify(summary, null, 2))
