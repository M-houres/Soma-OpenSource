#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type -- standalone publishing script. */
// Build a Soma Marketplace catalog that moves the bundled skill packages into the
// cloud marketplace, alongside the entries that are already published.
//
// Output layout mirrors the live marketplace root:
//   <out>/marketplace.json          (unsigned; sign on the server)
//   <out>/shards/<sha256>.zip
//   <out>/releases/<id>/<version>.json
//   <out>/indexes/<sha256>.json

import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'

const root = path.resolve(import.meta.dirname, '..')
const argOut = process.argv.indexOf('--out')
const outRoot = path.resolve(
  argOut > 0 ? process.argv[argOut + 1] : path.join(root, '.artifacts/cloud-skills-publish')
)
const argPackages = process.argv.indexOf('--packages')
const packagesRoot = path.resolve(
  argPackages > 0 ? process.argv[argPackages + 1] : path.join(root, 'resources/skill-packages')
)
const argPrevious = process.argv.indexOf('--previous')
const previousRevisionOverride = argPrevious > 0 ? process.argv[argPrevious + 1] : null

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
const readJson = (relative) => JSON.parse(readFileSync(path.join(root, relative), 'utf8'))

const CATEGORY_BY_SUBJECT = {
  genomics: 'Data Analysis',
  'proteomics-microbiome': 'Data Analysis',
  transcriptomics: 'Data Analysis',
  epigenomics: 'Data Analysis',
  'chem-tools': 'Data Analysis',
  'single-cell': 'Data Analysis',
  biostatistics: 'Data Analysis',
  'experimental-methods': 'Data Analysis',
  'structural-biology': 'Data Analysis',
  'clinical-statistics': 'Data Analysis',
  'bioinfo-workflow': 'Data Analysis',
  'medical-imaging': 'Data Analysis',
  'data-software': 'Data Analysis',
  'machine-learning': 'Data Analysis',
  'protein-design': 'Data Analysis',
  'scientific-visualization': 'Data Analysis',
  compute: 'Data Analysis',
  workspace: 'Data Analysis',
  medchem: 'Data Analysis',
  'molecular-recognition': 'Data Analysis',
  'data-visualization': 'Data Analysis',
  'study-design': 'Protocol Design',
  'clinical-practice': 'Protocol Design',
  'clinical-documentation': 'Protocol Design',
  'clinical-pharmacology': 'Protocol Design',
  'ethics-compliance': 'Protocol Design',
  'evidence-medicine': 'Evidence Insight',
  'public-health': 'Evidence Insight',
  evidence: 'Evidence Insight',
  'research-frontier': 'Evidence Insight',
  'literature-research': 'Academic Writing',
  'literature-search': 'Academic Writing',
  'scholarly-writing': 'Academic Writing',
  'manuscript-writing': 'Academic Writing',
  'citation-management': 'Academic Writing',
  'neuro-psych': 'Academic Writing'
}

const STABLE_VERSION =
  /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

function normalizeVersion(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (STABLE_VERSION.test(value)) return value
  if (/^\d+\.\d+$/.test(value)) return value + '.0'
  if (/^\d+$/.test(value)) return value + '.0.0'
  return '1.0.0'
}

function frontmatter(source) {
  if (!source.startsWith('---')) return {}
  const end = source.indexOf('\n---', 3)
  if (end < 0) return {}
  const block = source.slice(3, end)
  const result = {}
  let inMetadata = false
  for (const line of block.split(/\r?\n/)) {
    if (/^metadata:\s*$/.test(line)) {
      inMetadata = true
      continue
    }
    if (inMetadata) {
      const nested = /^\s{2}([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
      if (nested) {
        result[nested[1]] = nested[2].replace(/^["']|["']$/g, '')
        continue
      }
      if (!/^\s/.test(line)) inMetadata = false
    }
    const top = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (top && top[1] !== 'metadata') result[top[1]] = top[2].replace(/^["']|["']$/g, '')
  }
  return result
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

const manifest = readJson('resources/skills/manifest.json')
const manifestById = new Map(manifest.skills.map((skill) => [skill.id, skill]))
// The baseline is the signed live catalog this revision extends. It must always be supplied
// explicitly: publishing may never fall back to a stale snapshot that happens to sit in the repo.
const argBaseline = process.argv.indexOf('--baseline')
if (argBaseline < 0 || !process.argv[argBaseline + 1]) {
  throw new Error('Pass --baseline <live marketplace.json>; there is no implicit local snapshot.')
}
const baselinePath = path.resolve(process.argv[argBaseline + 1])
const previous = JSON.parse(readFileSync(baselinePath, 'utf8'))
const publishedIds = new Set(previous.skills.map((skill) => skill.id))

const shardsDir = path.join(outRoot, 'shards')
const releasesDir = path.join(outRoot, 'releases')
const indexesDir = path.join(outRoot, 'indexes')
mkdirSync(shardsDir, { recursive: true })
mkdirSync(releasesDir, { recursive: true })
mkdirSync(indexesDir, { recursive: true })

const packagesDir = packagesRoot
const zipIds = readdirSync(packagesDir)
  .filter((name) => name.endsWith('.zip'))
  .map((name) => name.slice(0, -4))
  .sort()

const newEntries = []
const newReleasePointers = []
const report = { added: 0, skippedPublished: 0, skippedMissingProvenance: 0, problems: [] }

for (const id of zipIds) {
  if (publishedIds.has(id)) {
    report.skippedPublished += 1
    continue
  }
  const provenancePath = path.join(root, 'resources/skills', id, 'PROVENANCE.json')
  if (!existsSync(provenancePath)) {
    report.skippedMissingProvenance += 1
    continue
  }
  const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
  const skillMdPath = path.join(root, 'resources/skills', id, 'SKILL.md')
  const skillMd = existsSync(skillMdPath) ? readFileSync(skillMdPath, 'utf8') : ''
  const meta = frontmatter(skillMd)
  const manifestEntry = manifestById.get(id) ?? {}

  const repository = provenance.upstreamRepoUrl
  const commit = provenance.upstreamCommit
  const sourcePath = provenance.sourcePath || id
  if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? '')) {
    report.problems.push(`${id}: invalid upstream repository`)
    continue
  }
  if (!/^[a-f0-9]{40}$/.test(commit ?? '')) {
    report.problems.push(`${id}: invalid upstream commit`)
    continue
  }

  const zipPath = path.join(packagesDir, id + '.zip')
  const zipBytes = readFileSync(zipPath)
  const artifactSha = sha256(zipBytes)
  const entries = unzipSync(new Uint8Array(zipBytes))
  const files = []
  let uncompressed = 0
  for (const [entry, content] of Object.entries(entries)) {
    if (entry.endsWith('/')) continue
    const prefix = id + '/'
    if (!entry.startsWith(prefix)) throw new Error(`${id}: unexpected zip entry ${entry}`)
    files.push({ relativePath: entry.slice(prefix.length), content: Buffer.from(content) })
    uncompressed += content.length
  }
  files.sort((left, right) =>
    Buffer.compare(Buffer.from(left.relativePath), Buffer.from(right.relativePath))
  )

  const digest = contentDigest(files)
  const version = normalizeVersion(meta.version)
  const licenseFiles = Array.isArray(provenance.licenseFiles) ? provenance.licenseFiles : []
  const evidenceFile = licenseFiles[0] || 'SKILL.md'
  const evidencePath = path.join(root, 'resources/skills', id, evidenceFile)
  const evidenceBytes = existsSync(evidencePath) ? readFileSync(evidencePath) : Buffer.from(skillMd)

  const skillBase = {
    id,
    version,
    display_name: manifestEntry.name || id,
    summary: manifestEntry.description || meta.description || id,
    category: CATEGORY_BY_SUBJECT[manifestEntry.subjectId] || 'Other',
    source: { repository, commit, path: sourcePath },
    publisher: { id: 'soma', name: 'Soma', url: 'https://soma.restin.top' },
    authors: [{ name: meta['skill-author'] || repository.split('/')[3] || 'Soma' }]
  }

  const artifact = {
    path: 'shards/' + artifactSha + '.zip',
    sha256: artifactSha,
    bytes: zipBytes.length,
    skill_path: id
  }
  const release = {
    schema_version: 1,
    protocol: 'openscience-skill-marketplace',
    skill: {
      ...skillBase,
      license: {
        expression: provenance.license || meta.license || 'Unknown',
        evidence: [
          {
            url:
              'https://github.com/' +
              repository.replace('https://github.com/', '') +
              '/blob/' +
              commit +
              '/' +
              encodeURI(sourcePath.replace(/^\/+/, '') + '/' + evidenceFile),
            sha256: sha256(evidenceBytes)
          }
        ],
        review: { reviewed_by: 'Soma Ops', reviewed_on: '2026-11-04' }
      }
    },
    package: {
      content_sha256: digest,
      file_count: files.length,
      uncompressed_bytes: uncompressed
    },
    artifact
  }

  const releaseText = JSON.stringify(release, null, 2) + '\n'
  const releaseRelative = 'releases/' + id + '/' + version + '.json'
  mkdirSync(path.join(releasesDir, id), { recursive: true })
  writeFileSync(path.join(outRoot, releaseRelative), releaseText)
  copyFileSync(zipPath, path.join(shardsDir, artifactSha + '.zip'))

  newEntries.push({
    ...skillBase,
    license: provenance.license || meta.license || 'Unknown',
    release: { path: releaseRelative, sha256: sha256(Buffer.from(releaseText)) },
    artifact,
    content_sha256: digest
  })
  newReleasePointers.push({ path: releaseRelative, sha256: sha256(Buffer.from(releaseText)) })
  report.added += 1
}

newEntries.sort((left, right) => left.id.localeCompare(right.id))

const indexBody = {
  schema_version: 1,
  releases: [...previous.skills.map((s) => s.release), ...newReleasePointers]
}
const indexText = JSON.stringify(indexBody, null, 2) + '\n'
const indexSha = sha256(Buffer.from(indexText))
const indexRelative = 'indexes/' + indexSha + '.json'
writeFileSync(path.join(outRoot, indexRelative), indexText)

const catalogBody = {
  schema_version: 1,
  protocol: 'openscience-skill-marketplace',
  marketplace: previous.marketplace,
  skills: [...previous.skills, ...newEntries],
  release_index: { path: indexRelative, sha256: indexSha },
  previous_revision: previousRevisionOverride || previous.revision
}
const revision = sha256(Buffer.from(JSON.stringify(catalogBody, null, 2) + '\n'))
const catalog = { ...catalogBody, revision }
writeFileSync(path.join(outRoot, 'marketplace.json'), JSON.stringify(catalog, null, 2) + '\n')

report.totalSkills = catalog.skills.length
report.revision = revision
report.previousRevision = previous.revision
report.releaseIndex = indexRelative
writeFileSync(path.join(outRoot, 'build-report.json'), JSON.stringify(report, null, 2) + '\n')
process.stdout.write(JSON.stringify(report, null, 2) + '\n')
