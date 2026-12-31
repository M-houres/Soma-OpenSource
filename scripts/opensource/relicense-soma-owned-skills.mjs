#!/usr/bin/env node
// Relicense the Soma-owned Skill inventory for the open-source distribution.
//
// The historical provenance ledger (docs/audit/soma-codar-master-ledger-20261115.csv) records
// these Skills as owned by Soma with commercial use allowed. This script turns that ownership
// declaration into the SPDX license that the open-source release ships with. It never touches
// third-party Skills whose ledger row is conditional, unknown, or only licensed for a restricted
// use. The generated decision CSV is the durable audit trail for every changed Skill.
//
// Usage:
//   node scripts/opensource/relicense-soma-owned-skills.mjs
//   node scripts/opensource/relicense-soma-owned-skills.mjs --check

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const check = process.argv.includes('--check')
const decisionTag = '20261231'
const ledgerPath = path.join(root, 'docs', 'audit', 'soma-codar-master-ledger-20261115.csv')
const decisionPath = path.join(
  root,
  'docs',
  'open-source',
  `skill-license-decisions-${decisionTag}.csv`
)
const catalogPath = path.join(root, 'resources', 'cloud-skills', 'all-skills.json')
const openSourceLicense = 'Apache-2.0'
const allowedLedgerSources = new Set([
  'owner-declaration-2026-11-17',
  'inherited-license-metadata-2026-11-29'
])
// These two preinstalled Skills are first-party Soma/Open-Science content: they are bundled
// inherited, have no third-party author, and their upstream repositories use the project's
// Apache-2.0 license. Their old frontmatter carried NOASSERTION only because the bundled source
// directory had no license file of its own.
const firstPartyBundledSkillIds = new Set(['skill-creator', 'self-awareness'])

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const readText = (file) => fs.readFileSync(file, 'utf8')
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const toJson = (value) => `${JSON.stringify(value, null, 2)}\n`
const relativePath = (file) => path.relative(root, file).split(path.sep).join('/')

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const input = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (char === '"') quoted = false
      else field += char
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''))
      if (row.some((value) => value !== '')) rows.push(row)
      row = []
      field = ''
    } else field += char
  }
  if (field !== '' || row.length > 0) {
    row.push(field.replace(/\r$/, ''))
    if (row.some((value) => value !== '')) rows.push(row)
  }
  const [header, ...data] = rows
  return data.map((values) =>
    Object.fromEntries(header.map((key, index) => [key, values[index] ?? '']))
  )
}

const csvEscape = (value) => {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const catalog = readJson(catalogPath)
assert(Array.isArray(catalog.skills), 'all-skills.json must contain a skills array')
const skillsById = new Map(catalog.skills.map((skill) => [skill.id, skill]))
assert(skillsById.size === catalog.skills.length, 'all-skills.json contains duplicate Skill ids')

const ledgerRows = fs.existsSync(ledgerPath) ? parseCsv(readText(ledgerPath)) : []
const ledgerBySourceId = new Map()
const ledgerByHash = new Map()
for (const row of ledgerRows) {
  if (row.source_id) {
    const existing = ledgerBySourceId.get(row.source_id) ?? []
    existing.push(row)
    ledgerBySourceId.set(row.source_id, existing)
  }
  if (row.source_hash) {
    const existing = ledgerByHash.get(row.source_hash) ?? []
    existing.push(row)
    ledgerByHash.set(row.source_hash, existing)
  }
}

const ledgerCandidates = (skill) => {
  const candidates = []
  if (skill.sourceHash) candidates.push(...(ledgerByHash.get(skill.sourceHash) ?? []))
  for (const key of [skill.id, skill.sourceId, skill.legacyId]) {
    if (key) candidates.push(...(ledgerBySourceId.get(key) ?? []))
  }
  return [...new Set(candidates)]
}

const ownedLedgerRow = (skill) =>
  ledgerCandidates(skill).find(
    (row) =>
      row.license_kind === 'Soma-Proprietary' &&
      row.license_clearance === 'owned' &&
      row.commercial_status === 'allowed' &&
      allowedLedgerSources.has(row.license_source)
  )

const frontmatterOf = (text, file) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  assert(match, `${file}: missing YAML frontmatter`)
  return match
}

const assertCloudSkillAuthor = (skill) => {
  const skillPath = path.join(root, skill.packagePath, 'SKILL.md')
  const match = frontmatterOf(readText(skillPath), relativePath(skillPath))
  assert(
    /^\s*skill-author:\s*"?Soma"?\s*$/m.test(match[1]),
    `${skill.id}: proprietary ledger row but SKILL.md skill-author is not Soma`
  )
}

const assertFirstPartyBundledSkill = (skill) => {
  const provenancePath = path.join(root, skill.packagePath, 'PROVENANCE.json')
  assert(fs.existsSync(provenancePath), `${skill.id}: first-party bundled Skill is missing PROVENANCE.json`)
  const provenance = readJson(provenancePath)
  assert(
    provenance.provenanceKind === 'bundled-inherited',
    `${skill.id}: expected bundled-inherited provenance`
  )
  assert(
    /^https:\/\/github\.com\/(?:M-houres\/Soma|aipoch\/open-science)$/i.test(
      String(provenance.upstreamRepoUrl ?? '')
    ),
    `${skill.id}: unexpected upstream repository for first-party bundled Skill`
  )
  assert(
    Array.isArray(provenance.licenseFiles) && provenance.licenseFiles.length === 0,
    `${skill.id}: unexpected third-party license file in first-party bundled Skill`
  )
}

const buildDecision = (skill) => {
  if (skill.upstreamLicense === 'Soma-Proprietary') {
    const row = ownedLedgerRow(skill)
    assert(row, `${skill.id}: no owned/allowed owner declaration in the provenance ledger`)
    assertCloudSkillAuthor(skill)
    return {
      skillId: skill.id,
      catalogNumber: skill.catalogNumber,
      source: skill.source,
      packagePath: skill.packagePath,
      licenseBefore: skill.upstreamLicense,
      licenseAfter: openSourceLicense,
      rightsBasis: skill.rightsBasis ?? 'soma-owned-or-authorized',
      licenseEvidence: [
        `ledger=${row.source_id}`,
        `license_source=${row.license_source}`,
        `clearance=${row.license_clearance}`,
        `commercial=${row.commercial_status}`,
        'skill-author=Soma'
      ].join('; '),
      decisionDate: decisionTag
    }
  }

  if (firstPartyBundledSkillIds.has(skill.id) && skill.upstreamLicense === 'unknown') {
    const provenance = readJson(path.join(root, skill.packagePath, 'PROVENANCE.json'))
    assertFirstPartyBundledSkill(skill)
    return {
      skillId: skill.id,
      catalogNumber: skill.catalogNumber,
      source: skill.source,
      packagePath: skill.packagePath,
      licenseBefore: skill.upstreamLicense,
      licenseAfter: openSourceLicense,
      rightsBasis: skill.rightsBasis ?? 'soma-owned-or-authorized',
      licenseEvidence: [
        'bundled-inherited',
        `upstreamRepo=${provenance.upstreamRepo}`,
        'rootRepositoryLicense=Apache-2.0',
        'no third-party author or license file'
      ].join('; '),
      decisionDate: decisionTag
    }
  }

  throw new Error(`${skill.id}: unexpected Skill without an owner evidence path`)
}

const decisionColumns = [
  'skillId',
  'catalogNumber',
  'source',
  'packagePath',
  'licenseBefore',
  'licenseAfter',
  'rightsBasis',
  'licenseEvidence',
  'decisionDate'
]
const decisionCsv = (rows) =>
  `\uFEFF${decisionColumns.join(',')}\n${rows
    .map((row) => decisionColumns.map((column) => csvEscape(row[column])).join(','))
    .join('\n')}\n`

let decisions
if (fs.existsSync(decisionPath)) {
  decisions = parseCsv(readText(decisionPath))
} else {
  assert(!check, `Missing license decision manifest: ${relativePath(decisionPath)}`)
  const derived = catalog.skills.filter(
    (skill) =>
      skill.upstreamLicense === 'Soma-Proprietary' ||
      (firstPartyBundledSkillIds.has(skill.id) && skill.upstreamLicense === 'unknown')
  )
  assert(
    derived.length === 346,
    `Expected 346 owned Skills for the open-source relicense, found ${derived.length}`
  )
  decisions = derived.map(buildDecision).sort((left, right) => left.skillId.localeCompare(right.skillId))
  const proprietaryCount = decisions.filter(
    (row) => row.licenseBefore === 'Soma-Proprietary'
  ).length
  assert(
    proprietaryCount === 344,
    `Expected 344 Soma-Proprietary Skills, found ${proprietaryCount}`
  )
  assert(
    decisions.every((row) => row.licenseAfter === openSourceLicense),
    'Every open-source relicense decision must resolve to Apache-2.0'
  )
}

assert(decisions.length === 346, `Expected 346 license decisions, found ${decisions.length}`)
assert(
  new Set(decisions.map((row) => row.skillId)).size === decisions.length,
  'Duplicate Skill ids in the license decision manifest'
)
assert(
  decisions.every((row) => row.licenseAfter === openSourceLicense),
  'A license decision does not resolve to Apache-2.0'
)
if (!check && !fs.existsSync(decisionPath)) {
  fs.writeFileSync(decisionPath, decisionCsv(decisions), 'utf8')
}

const updatedFiles = new Map()
const setFile = (file, content) => {
  updatedFiles.set(file, content)
}

const nextCatalog = structuredClone(catalog)
for (const decision of decisions) {
  const skill = skillsById.get(decision.skillId)
  assert(skill, `License decision references a missing Skill: ${decision.skillId}`)
  assert(
    skill.upstreamLicense === 'Soma-Proprietary' ||
      skill.upstreamLicense === openSourceLicense ||
      (firstPartyBundledSkillIds.has(skill.id) && skill.upstreamLicense === 'unknown'),
    `${skill.id}: unexpected current license ${String(skill.upstreamLicense)}`
  )
  if (skill.upstreamLicense === 'Soma-Proprietary') {
    assert(ownedLedgerRow(skill), `${skill.id}: owner declaration disappeared from the ledger`)
    assertCloudSkillAuthor(skill)
  } else if (firstPartyBundledSkillIds.has(skill.id)) {
    assertFirstPartyBundledSkill(skill)
  }

  const catalogEntry = nextCatalog.skills.find((entry) => entry.id === skill.id)
  assert(catalogEntry, `${skill.id}: missing from next catalog`)
  catalogEntry.upstreamLicense = openSourceLicense

  const skillPath = path.join(root, skill.packagePath, 'SKILL.md')
  const originalText = readText(skillPath)
  const match = frontmatterOf(originalText, relativePath(skillPath))
  let frontmatter = match[1]
  if (/^license:\s*.*$/m.test(frontmatter)) {
    frontmatter = frontmatter.replace(/^license:\s*.*$/m, `license: ${JSON.stringify(openSourceLicense)}`)
  } else {
    frontmatter += `\nlicense: ${JSON.stringify(openSourceLicense)}`
  }
  frontmatter = frontmatter.replace(
    /^(\s*)upstream-license:\s*.*$/m,
    `$1upstream-license: ${JSON.stringify(openSourceLicense)}`
  )
  const nextText = originalText.replace(match[0], `---\n${frontmatter}\n---`)
  assert(
    /^license:\s*"Apache-2\.0"$/m.test(frontmatter),
    `${skill.id}: SKILL.md license was not resolved to Apache-2.0`
  )
  setFile(skillPath, nextText)

  const importPath = path.join(root, skill.packagePath, 'SOMA_IMPORT.json')
  if (fs.existsSync(importPath)) {
    const importDoc = readJson(importPath)
    importDoc.upstreamLicense = openSourceLicense
    setFile(importPath, toJson(importDoc))
  }

  const provenancePath = path.join(root, skill.packagePath, 'PROVENANCE.json')
  if (fs.existsSync(provenancePath)) {
    const provenance = readJson(provenancePath)
    provenance.license = openSourceLicense
    provenance.sourceLicenseDeclared = openSourceLicense
    provenance.rootRepositoryLicense = openSourceLicense
    provenance.licenseFallback = false
    if (provenance.sha256 && Array.isArray(provenance.sha256.files)) {
      const skillBytes = Buffer.from(nextText, 'utf8')
      const nextHash = sha256(skillBytes)
      const files = provenance.sha256.files.map((file) =>
        file.path === 'SKILL.md' ? { ...file, sha256: nextHash, bytes: skillBytes.length } : file
      )
      assert(
        files.length === 1 && files[0].path === 'SKILL.md',
        `${skill.id}: unexpected multi-file provenance hash manifest`
      )
      provenance.sha256 = {
        algorithm: 'sha256',
        aggregate: nextHash,
        files
      }
    }
    setFile(provenancePath, toJson(provenance))
  }
}

setFile(catalogPath, toJson(nextCatalog))

const changedFiles = []
for (const [file, content] of updatedFiles) {
  const previous = fs.existsSync(file) ? readText(file) : undefined
  if (previous !== content) changedFiles.push(file)
  if (!check) fs.writeFileSync(file, content, 'utf8')
}

const remainingProprietary = nextCatalog.skills.filter(
  (skill) => skill.upstreamLicense === 'Soma-Proprietary'
)
assert(
  remainingProprietary.length === 0,
  `Soma-Proprietary Skills remain in the open-source catalog: ${remainingProprietary
    .slice(0, 10)
    .map((skill) => skill.id)
    .join(', ')}`
)

if (check) {
  assert(
    changedFiles.length === 0,
    `Open-source license metadata is stale for ${changedFiles.length} file(s): ${changedFiles
      .slice(0, 10)
      .map(relativePath)
      .join(', ')}`
  )
  console.log(`Open-source license metadata is current (${decisions.length} Skills, ${openSourceLicense}).`)
} else {
  console.log(
    `Relicensed ${decisions.length} Soma-owned Skills to ${openSourceLicense}; updated ${changedFiles.length} files.`
  )
  console.log(`License decision manifest: ${relativePath(decisionPath)}`)
}
