#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type -- standalone provenance publisher. */
// Upload the full Soma cloud-skill snapshot to a private GitHub repository and record the
// real commit SHA used by the signed marketplace. No commit is fabricated: every file in the
// snapshot is written through the GitHub Git Data API before the catalog is built.
//
//   GITHUB_TOKEN=... node scripts/upload-soma-skill-provenance.mjs
//
// Output: .artifacts/cloud-skills-provenance.json

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const owner = process.env.SOMA_PROVENANCE_OWNER || 'M-houres'
const repo = process.env.SOMA_PROVENANCE_REPO || 'soma-skill-provenance'
const apiBase = 'https://api.github.com'
const packagesRoot = path.join(root, 'resources/cloud-skills/packages')
const catalog = JSON.parse(
  readFileSync(path.join(root, 'resources/cloud-skills/all-skills.json'), 'utf8')
)
const groups = JSON.parse(
  readFileSync(path.join(root, 'resources/cloud-skills/groups.json'), 'utf8')
)
const groupList = Array.isArray(groups) ? groups : groups.groups
const groupById = new Map(groupList.map((group) => [group.id, group]))
const cloudSkills = catalog.skills.filter(
  (skill) =>
    skill.availability === 'installable' &&
    skill.packagePath.startsWith('resources/cloud-skills/packages/')
)

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN
  const output = execFileSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n',
    encoding: 'utf8'
  })
  const line = output.split(/\r?\n/).find((entry) => entry.startsWith('password='))
  if (!line) throw new Error('No GitHub credential is available for this host')
  return line.slice('password='.length)
}

const authToken = token()
async function api(method, route, body) {
  const response = await fetch(apiBase + route, {
    method,
    headers: {
      authorization: `Bearer ${authToken}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
      'user-agent': 'soma-provenance-publisher'
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await response.text()
  if (!response.ok) {
    const error = new Error(`${method} ${route} -> HTTP ${response.status}: ${text.slice(0, 800)}`)
    error.status = response.status
    throw error
  }
  return text ? JSON.parse(text) : null
}

async function ensureRepository() {
  try {
    const existing = await api('GET', `/repos/${owner}/${repo}`)
    if (!existing.private) throw new Error(`${owner}/${repo} must stay private`)
    return existing
  } catch (error) {
    if (error.status !== 404) throw error
  }
  const created = await api('POST', '/user/repos', {
    name: repo,
    private: true,
    auto_init: false,
    description: 'Soma cloud skill packages: immutable provenance snapshots'
  })
  process.stdout.write(`created ${created.full_name}\n`)
  return created
}

function walk(directory, base = directory, depth = 0) {
  if (depth > 8) throw new Error(`Package nesting exceeds 8 levels: ${directory}`)
  const files = []
  for (const entry of readdirSync(directory).sort()) {
    if (entry.startsWith('.')) continue
    const absolute = path.join(directory, entry)
    const stat = statSync(absolute)
    if (stat.isDirectory()) files.push(...walk(absolute, base, depth + 1))
    else if (stat.isFile())
      files.push({ absolute, relative: path.relative(base, absolute).split(path.sep).join('/') })
  }
  return files
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

function licenseRecord(skill) {
  return [
    'Soma Skill Package License Record',
    '=================================',
    `Skill ID: ${skill.id}`,
    `Catalog number: ${skill.catalogNumber}`,
    `Display name: ${skill.name}`,
    'Rights basis: Soma-owned or authorized (see resources/cloud-skills/manifest.json policy)',
    `Upstream source record: ${skill.sourceUrl || 'not recorded'}`,
    `Upstream license metadata: ${skill.upstreamLicense || 'none'}`,
    `Catalog source hash: ${skill.sourceHash || 'not recorded'}`,
    `Primary group: ${skill.groupId} (${skill.group})`,
    'Recording note: This record is the immutable evidence referenced by the signed marketplace release.',
    ''
  ].join('\n')
}

const repoInfo = await ensureRepository()
const branch = repoInfo.default_branch || 'main'
let parentSha = null
try {
  const ref = await api('GET', `/repos/${owner}/${repo}/git/ref/heads/${branch}`)
  parentSha = ref.object.sha
} catch (error) {
  if (error.status !== 404 && error.status !== 409) throw error
}

if (!parentSha) {
  await api('PUT', `/repos/${owner}/${repo}/contents/README.md`, {
    message: 'Initialize Soma cloud skill provenance',
    content: Buffer.from('# Soma cloud skill provenance\n').toString('base64')
  })
  const initialized = await api('GET', `/repos/${owner}/${repo}/git/ref/heads/${branch}`)
  parentSha = initialized.object.sha
}
let baseTree = null
if (parentSha) {
  const parentCommit = await api('GET', `/repos/${owner}/${repo}/git/commits/${parentSha}`)
  baseTree = parentCommit.tree.sha
}

const byGroup = new Map()
for (const skill of cloudSkills) {
  const group = groupById.get(skill.groupId)
  if (!group) throw new Error(`${skill.id}: unknown group ${skill.groupId}`)
  const packageDirectory = path.join(root, skill.packagePath)
  const packagePrefix = path.join(packagesRoot, skill.groupId)
  if (!existsSync(packageDirectory)) throw new Error(`${skill.id}: missing package directory`)
  if (path.relative(packagePrefix, packageDirectory).split(path.sep)[0] !== skill.id) {
    throw new Error(`${skill.id}: package is not rooted at its own id`)
  }
  if (!byGroup.has(skill.groupId)) byGroup.set(skill.groupId, [])
  byGroup.get(skill.groupId).push(skill)
}

const licenseShas = {}
const licenseEntries = []
for (const skill of cloudSkills) {
  const content = licenseRecord(skill)
  licenseShas[skill.id] = sha256(Buffer.from(content))
  licenseEntries.push({
    path: `${skill.id}.txt`,
    mode: '100644',
    type: 'blob',
    content
  })
}

process.stdout.write(`packages=${cloudSkills.length} groups=${byGroup.size}\n`)
const licenseTree = await api('POST', `/repos/${owner}/${repo}/git/trees`, { tree: licenseEntries })
process.stdout.write(`licenses tree=${licenseTree.sha}\n`)

const rootEntries = []
for (const [groupId, skills] of [...byGroup.entries()].sort((left, right) =>
  left[0].localeCompare(right[0])
)) {
  const entries = []
  for (const skill of skills.sort((left, right) => left.id.localeCompare(right.id))) {
    const packageDirectory = path.join(root, skill.packagePath)
    for (const file of walk(packageDirectory)) {
      if (file.relative === '.source.json' || file.relative === '.specialist-package.json') continue
      entries.push({
        path: `${skill.id}/${file.relative}`,
        mode: '100644',
        type: 'blob',
        content: readFileSync(file.absolute, 'utf8')
      })
    }
  }
  if (entries.length === 0) throw new Error(`${groupId}: no files to publish`)
  const tree = await api('POST', `/repos/${owner}/${repo}/git/trees`, { tree: entries })
  rootEntries.push({ path: `skills/${groupId}`, mode: '040000', type: 'tree', sha: tree.sha })
  process.stdout.write(`group=${groupId} files=${entries.length} tree=${tree.sha}\n`)
}

const readme = [
  '# Soma cloud skill provenance',
  '',
  'This private repository is the immutable source snapshot referenced by the signed Soma',
  'skill marketplace. Each catalog entry points at `skills/<group>/<skill-id>` and at',
  '`licenses/<skill-id>.txt` for its license record.',
  '',
  `Snapshot entries: ${cloudSkills.length}`,
  `Generated at: ${new Date().toISOString()}`,
  ''
].join('\n')
rootEntries.push(
  { path: 'licenses', mode: '040000', type: 'tree', sha: licenseTree.sha },
  { path: 'SOMA-PROVENANCE.md', mode: '100644', type: 'blob', content: readme }
)
const rootTree = await api('POST', `/repos/${owner}/${repo}/git/trees`, {
  ...(baseTree ? { base_tree: baseTree } : {}),
  tree: rootEntries
})
const commit = await api('POST', `/repos/${owner}/${repo}/git/commits`, {
  message: `Publish Soma cloud skill snapshot (${cloudSkills.length} packages)`,
  tree: rootTree.sha,
  parents: parentSha ? [parentSha] : []
})
if (parentSha) {
  await api('PATCH', `/repos/${owner}/${repo}/git/refs/heads/${branch}`, {
    sha: commit.sha,
    force: false
  })
} else {
  await api('POST', `/repos/${owner}/${repo}/git/refs`, {
    ref: `refs/heads/${branch}`,
    sha: commit.sha
  })
}

const output = {
  repository: `https://github.com/${owner}/${repo}`,
  branch,
  commit: commit.sha,
  tree: rootTree.sha,
  packageCount: cloudSkills.length,
  groupCount: byGroup.size,
  generatedAt: new Date().toISOString(),
  licenseShaById: licenseShas,
  sourcePathById: Object.fromEntries(
    cloudSkills.map((skill) => [skill.id, `skills/${skill.groupId}/${skill.id}`])
  )
}
mkdirSync(path.join(root, '.artifacts'), { recursive: true })
writeFileSync(
  path.join(root, '.artifacts/cloud-skills-provenance.json'),
  `${JSON.stringify(output, null, 2)}\n`
)
process.stdout.write(
  `${JSON.stringify({ repository: output.repository, commit: output.commit, packageCount: output.packageCount }, null, 2)}\n`
)
