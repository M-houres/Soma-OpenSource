#!/usr/bin/env node
// Build the complete Soma cloud-skill marketplace from the canonical cloud-package set.
// This publisher intentionally replaces the legacy catalog instead of appending to it:
// the root catalog accepts up to 2048 listings; this v2 publisher replaces the legacy entries.
//
//   node scripts/publish-soma-cloud-skills-v2.mjs
//
// Inputs:
//   resources/cloud-skills/all-skills.json
//   resources/cloud-skills/groups.json
//   .artifacts/cloud-skills-provenance.json
//
// Output: .artifacts/cloud-skills-publish-v2/
//   marketplace.json (unsigned; sign on the server)
//   shards/<sha256>.zip
//   releases/<id>/<version>.json
//   indexes/<sha256>.json
//   build-report.json

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'

const root = path.resolve(import.meta.dirname, '..')
const outRoot = path.resolve(
  process.argv.includes('--out')
    ? process.argv[process.argv.indexOf('--out') + 1]
    : path.join(root, '.artifacts/cloud-skills-publish-v2')
)
const provenancePath = path.resolve(
  process.argv.includes('--provenance')
    ? process.argv[process.argv.indexOf('--provenance') + 1]
    : path.join(root, '.artifacts/cloud-skills-provenance.json')
)
const previousPath = path.resolve(
  process.argv.includes('--previous')
    ? process.argv[process.argv.indexOf('--previous') + 1]
    : path.join(root, '.artifacts/live-marketplace/marketplace.json')
)
const baselinePath = path.resolve(
  process.argv.includes('--baseline') ? process.argv[process.argv.indexOf('--baseline') + 1] : ''
)
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readJson = (absolute) => JSON.parse(readFileSync(absolute, 'utf8'))
const catalog = readJson(path.join(root, 'resources/cloud-skills/all-skills.json'))
const groups = readJson(path.join(root, 'resources/cloud-skills/groups.json'))
const groupList = Array.isArray(groups) ? groups : groups.groups
const groupById = new Map(groupList.map((group) => [group.id, group]))
const renames = readJson(path.join(root, 'resources/cloud-skills/skill-id-renames.json'))
const canonicalId = new Map(renames.map((entry) => [entry.oldId, entry.newId]))
const provenance = readJson(provenancePath)
const previous = existsSync(previousPath) ? readJson(previousPath) : null
const baseline = baselinePath && existsSync(baselinePath) ? readJson(baselinePath) : null
if (baselinePath && !baseline) throw new Error(`Baseline catalog not found: ${baselinePath}`)
if (baseline && !Array.isArray(baseline.skills)) {
  throw new Error('Baseline catalog does not contain a skills array')
}

const CATEGORY_BY_GROUP = {
  genomics: 'Data Analysis',
  'population-genetics': 'Data Analysis',
  epigenomics: 'Data Analysis',
  transcriptomics: 'Data Analysis',
  'single-cell-virtual-cell': 'Data Analysis',
  'spatial-omics': 'Data Analysis',
  proteomics: 'Data Analysis',
  metabolomics: 'Data Analysis',
  'metagenomics-microbiome': 'Data Analysis',
  'multi-omics-integration': 'Data Analysis',
  'network-systems-biology': 'Data Analysis',
  'sequencing-qc': 'Data Analysis',
  'comparative-genomics-evolution': 'Data Analysis',
  'clinical-genomics': 'Evidence Insight',
  'cancer-genomics': 'Data Analysis',
  'liquid-biopsy': 'Evidence Insight',
  immunomics: 'Data Analysis',
  pharmacogenomics: 'Protocol Design',
  'precision-medicine': 'Protocol Design',
  'ai-medical-imaging': 'Data Analysis',
  'computational-pathology': 'Data Analysis',
  'clinical-trials': 'Protocol Design',
  'real-world-evidence-clinical-statistics': 'Evidence Insight',
  'structural-biology': 'Data Analysis',
  'ai-drug-discovery': 'Data Analysis',
  'biological-foundation-models': 'Data Analysis',
  'synthetic-biology-gene-editing': 'Data Analysis',
  'literature-evidence-synthesis': 'Evidence Insight',
  'academic-writing-publishing': 'Academic Writing',
  'forensic-genomics': 'Evidence Insight',
  'aging-longevity': 'Evidence Insight',
  'statistical-experimental-design': 'Protocol Design',
  'machine-learning-data-science': 'Data Analysis',
  'visualization-reporting': 'Data Analysis',
  'compute-environment-reproducibility': 'Data Analysis',
  'flow-cytometry-mass-imaging': 'Data Analysis'
}
const categoryFor = (groupId) => {
  const category = CATEGORY_BY_GROUP[groupId]
  if (!category) throw new Error(`Unmapped marketplace category for group: ${groupId}`)
  return category
}
const VERSION = '1.0.0'
const REVIEWED_ON = '2026-11-15'
const LICENSE_EXPRESSION = 'LicenseRef-Soma-Owned-Or-Authorized'
const MAX_DEPTH = 8
const MAX_FILE_BYTES = 50 * 1024 * 1024
const MAX_TOTAL_BYTES = 128 * 1024 * 1024
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024

const cloudSkills = catalog.skills.filter(
  (skill) =>
    skill.availability === 'installable' &&
    skill.packagePath.startsWith('resources/cloud-skills/packages/')
)
if (cloudSkills.length !== provenance.packageCount) {
  throw new Error(
    `Provenance snapshot covers ${provenance.packageCount}, catalog has ${cloudSkills.length}`
  )
}
for (const skill of cloudSkills) {
  if (!provenance.sourcePathById[skill.id]) throw new Error(`${skill.id}: missing provenance path`)
  if (!provenance.licenseShaById[skill.id]) throw new Error(`${skill.id}: missing license evidence`)
  if (!groupById.has(skill.groupId)) throw new Error(`${skill.id}: unknown group ${skill.groupId}`)
}

function walk(directory, base = directory, depth = 0) {
  if (depth > MAX_DEPTH)
    throw new Error(`Package nesting exceeds ${MAX_DEPTH} levels: ${directory}`)
  const files = []
  for (const entry of readdirSync(directory).sort()) {
    if (entry.startsWith('.')) continue
    const absolute = path.join(directory, entry)
    const stat = statSync(absolute)
    if (stat.isDirectory()) files.push(...walk(absolute, base, depth + 1))
    else if (stat.isFile())
      files.push({
        absolute,
        relativePath: path.relative(base, absolute).split(path.sep).join('/')
      })
  }
  return files
}

// The cloud package directories keep the human-facing title in SKILL.md frontmatter. The
// installer requires frontmatter `name` to equal the catalog id, so every published archive must
// rewrite that one line. The old local-package pipeline did this for resources/skill-packages;
// v2 packages directly from the canonical directories and previously skipped the rewrite.
function normalizeSkillDocument(bytes, id) {
  const text = bytes.toString('utf8')
  const frontmatterEnd = text.startsWith('---') ? text.indexOf('\n---', 3) : -1
  if (frontmatterEnd < 0) throw new Error(`${id}: SKILL.md has no frontmatter`)
  const frontmatter = text.slice(0, frontmatterEnd)
  const nameLine = /^name:\s*.*$/m
  if (!nameLine.test(frontmatter)) throw new Error(`${id}: SKILL.md frontmatter has no name`)
  return Buffer.from(
    frontmatter.replace(nameLine, `name: ${id}`) + text.slice(frontmatterEnd),
    'utf8'
  )
}

function packageFiles(skill) {
  const directory = path.join(root, skill.packagePath)
  if (!existsSync(directory)) throw new Error(`${skill.id}: package directory is missing`)
  const files = walk(directory)
    .filter(
      (file) =>
        file.relativePath !== '.source.json' && file.relativePath !== '.specialist-package.json'
    )
    .map((file) => {
      const content =
        file.relativePath === 'SKILL.md'
          ? normalizeSkillDocument(readFileSync(file.absolute), skill.id)
          : readFileSync(file.absolute)
      if (content.length > MAX_FILE_BYTES)
        throw new Error(`${skill.id}/${file.relativePath}: file too large`)
      return { relativePath: file.relativePath, content }
    })
    .sort((left, right) =>
      Buffer.compare(Buffer.from(left.relativePath), Buffer.from(right.relativePath))
    )
  const total = files.reduce((sum, file) => sum + file.content.length, 0)
  if (total > MAX_TOTAL_BYTES) throw new Error(`${skill.id}: package exceeds total size limit`)
  if (!files.some((file) => file.relativePath === 'SKILL.md'))
    throw new Error(`${skill.id}: SKILL.md missing`)
  return files
}

// Protocol v1 content digest: sorted UTF-8 paths and bytes with uint64 framing.
function contentDigest(files) {
  const digest = createHash('sha256').update('OpenScience Skill content digest v1\0')
  const frame = (value) => {
    const bytes = Buffer.alloc(8)
    bytes.writeBigUInt64BE(BigInt(value))
    return bytes
  }
  for (const file of files) {
    digest
      .update(frame(Buffer.byteLength(file.relativePath)))
      .update(Buffer.from(file.relativePath))
      .update(frame(file.content.length))
      .update(file.content)
  }
  return digest.digest('hex')
}

// Deterministic ZIP writer. The marketplace verifier rejects data descriptors, duplicate
// names, directory entries and hidden trailing records, so every header is written here
// with exact sizes and all records stay contiguous.
function buildZip(id, files) {
  const localParts = []
  const centralParts = []
  const records = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(`${id}/${file.relativePath}`)
    const compressed = deflateRawSync(file.content, { level: 9 })
    const checksum = crc32(file.content) >>> 0
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0x21, 12)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(file.content.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, name, compressed)
    records.push({
      name,
      checksum,
      compressedLength: compressed.length,
      size: file.content.length,
      offset
    })
    offset += local.length + name.length + compressed.length
  }
  for (const record of records) {
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0x21, 14)
    central.writeUInt32LE(record.checksum, 16)
    central.writeUInt32LE(record.compressedLength, 20)
    central.writeUInt32LE(record.size, 24)
    central.writeUInt16LE(record.name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(record.offset, 42)
    centralParts.push(central, record.name)
  }
  const centralDirectory = Buffer.concat(centralParts)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(centralDirectory.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)
  const bytes = Buffer.concat([...localParts, centralDirectory, end])
  if (bytes.length > MAX_ARCHIVE_BYTES) throw new Error(`${id}: archive exceeds size limit`)
  return bytes
}

for (const directory of ['shards', 'releases', 'indexes'])
  mkdirSync(path.join(outRoot, directory), { recursive: true })

const listings = []
const releasePointers = []
const report = { skills: 0, shards: 0, bytes: 0, groups: new Set(), problems: [] }

// The live catalog still carries many pre-rename ids. A baseline entry whose id was renamed is
// replaced, not kept: the canonical package is republished under its current id so the catalog no
// longer exposes retired brands. All other baseline entries are reused verbatim.
const baselineSkills = (baseline?.skills ?? []).filter((skill) => !canonicalId.has(skill.id))
const baselineIds = new Set(baselineSkills.map((skill) => canonicalId.get(skill.id) ?? skill.id))
const publishSkills = baseline
  ? cloudSkills.filter((skill) => !baselineIds.has(skill.id))
  : cloudSkills
if (baseline && publishSkills.length === 0) {
  throw new Error('The baseline already contains every installable cloud Skill')
}

for (const skill of [...publishSkills].sort((left, right) => left.id.localeCompare(right.id))) {
  const files = packageFiles(skill)
  const zip = buildZip(skill.id, files)
  const artifactSha = sha256(zip)
  const digest = contentDigest(files)
  const releaseRelative = `releases/${skill.id}/${VERSION}.json`
  const evidenceUrl = `${provenance.repository}/blob/${provenance.commit}/licenses/${skill.id}.txt`
  const skillBase = {
    id: skill.id,
    version: VERSION,
    display_name: skill.name,
    summary: skill.description,
    category: categoryFor(skill.groupId),
    source: {
      repository: provenance.repository,
      commit: provenance.commit,
      path: provenance.sourcePathById[skill.id]
    },
    publisher: { id: 'soma', name: 'Soma', url: 'https://soma.restin.top' },
    authors: [{ name: 'Soma' }]
  }
  const artifact = {
    path: `shards/${artifactSha}.zip`,
    sha256: artifactSha,
    bytes: zip.length,
    skill_path: skill.id
  }
  const release = {
    schema_version: 1,
    protocol: 'openscience-skill-marketplace',
    skill: {
      ...skillBase,
      license: {
        expression: LICENSE_EXPRESSION,
        evidence: [{ url: evidenceUrl, sha256: provenance.licenseShaById[skill.id] }],
        review: { reviewed_by: 'Soma Ops', reviewed_on: REVIEWED_ON }
      }
    },
    package: {
      content_sha256: digest,
      file_count: files.length,
      uncompressed_bytes: files.reduce((sum, file) => sum + file.content.length, 0)
    },
    artifact
  }
  const releaseText = `${JSON.stringify(release, null, 2)}\n`
  const releaseBytes = Buffer.from(releaseText)
  mkdirSync(path.join(outRoot, 'releases', skill.id), { recursive: true })
  writeFileSync(path.join(outRoot, releaseRelative), releaseBytes)
  writeFileSync(path.join(outRoot, artifact.path), zip)
  listings.push({
    ...skillBase,
    license: LICENSE_EXPRESSION,
    release: { path: releaseRelative, sha256: sha256(releaseBytes) },
    artifact,
    content_sha256: digest
  })
  releasePointers.push({ path: releaseRelative, sha256: sha256(releaseBytes) })
  report.skills += 1
  report.shards += 1
  report.bytes += zip.length
  report.groups.add(skill.groupId)
  if (report.skills % 100 === 0)
    process.stdout.write(`[publish] ${report.skills}/${publishSkills.length}\n`)
}

const indexBody = {
  schema_version: 1,
  releases: [...baselineSkills.map((skill) => skill.release), ...releasePointers]
}
const indexText = `${JSON.stringify(indexBody, null, 2)}\n`
const indexSha = sha256(Buffer.from(indexText))
const indexRelative = `indexes/${indexSha}.json`
writeFileSync(path.join(outRoot, indexRelative), indexText)

const catalogBody = {
  schema_version: 1,
  protocol: 'openscience-skill-marketplace',
  marketplace: baseline?.marketplace ?? {
    id: 'openscience-skills',
    name: 'Soma Research Skills'
  },
  skills: [...baselineSkills, ...listings],
  release_index: { path: indexRelative, sha256: indexSha },
  previous_revision: baseline?.revision ?? previous?.revision ?? null
}
const seenCanonicalIds = new Set()
for (const entry of catalogBody.skills) {
  const id = canonicalId.get(entry.id) ?? entry.id
  if (id !== entry.id) {
    throw new Error(`Catalog still contains a retired Skill id: ${entry.id}`)
  }
  if (seenCanonicalIds.has(id)) {
    throw new Error(`Catalog contains duplicate canonical Skill id: ${id}`)
  }
  seenCanonicalIds.add(id)
}
const revision = sha256(Buffer.from(`${JSON.stringify(catalogBody, null, 2)}\n`))
const catalogText = `${JSON.stringify({ ...catalogBody, revision }, null, 2)}\n`
writeFileSync(path.join(outRoot, 'marketplace.json'), catalogText)

const summary = {
  ok: true,
  added: report.skills,
  skipped: baseline ? cloudSkills.length - report.skills : 0,
  skills: catalogBody.skills.length,
  uniqueShards: report.shards,
  totalShardBytes: report.bytes,
  groups: report.groups.size,
  revision,
  previousRevision: catalogBody.previous_revision,
  provenance: {
    repository: provenance.repository,
    commit: provenance.commit
  },
  output: outRoot
}
writeFileSync(path.join(outRoot, 'build-report.json'), `${JSON.stringify(summary, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
