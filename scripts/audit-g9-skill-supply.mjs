#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import unzipper from 'unzipper'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SKILLS_ROOT = path.join(ROOT, 'resources', 'skills')
const MANIFEST_PATH = path.join(SKILLS_ROOT, 'manifest.json')
const SELECTION_PATH = path.join(ROOT, 'scripts', 'g9-skill-selection.json')
const INITIAL_REPORT_PATH = path.join(ROOT, 'tmp', 'g9-skill-supply-report.json')
const REPLACEMENT_REPORT_PATH = path.join(ROOT, 'tmp', 'g9-skill-replacement-report.json')
const AUDIT_PATH = path.join(ROOT, 'tmp', 'g9-skill-supply-audit.json')
const APPLY_VERIFICATION = process.argv.includes('--apply-verification')
const ARCHIVE_PATHS = {
  'https://codeload.github.com/aipoch/skills/zip/686e09dfdb45d9fa1a08664f06bb93769b3c9d91':
    path.join(ROOT, 'tmp', 'g9-upstream', 'aipoch-skills.zip'),
  'https://codeload.github.com/K-Dense-AI/scientific-agent-skills/zip/593377bb048752abb0152deab9fbb1083a6087df':
    path.join(ROOT, 'tmp', 'g9-upstream', 'kdense-skills.zip')
}

const EXPECTED = {
  aipoch: {
    repo: 'aipoch/skills',
    commit: '686e09dfdb45d9fa1a08664f06bb93769b3c9d91'
  },
  kdense: {
    repo: 'K-Dense-AI/scientific-agent-skills',
    commit: '593377bb048752abb0152deab9fbb1083a6087df'
  }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const stableJson = (value) => `${JSON.stringify(value, null, 2)}\n`
const toPosix = (value) => value.replaceAll('\\', '/')
const normalizeName = (value) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const sha256File = async (file) => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))

const walkFiles = async (root, current = '') => {
  const files = []
  const directory = path.join(root, current)
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = current ? `${current}/${entry.name}` : entry.name
    if (entry.isDirectory() && entry.name === '__pycache__') continue
    if (entry.isDirectory()) files.push(...(await walkFiles(root, relative)))
    else if (entry.isFile() && relative !== 'PROVENANCE.json' && !relative.endsWith('.pyc'))
      files.push(relative)
  }
  return files.sort((left, right) => left.localeCompare(right))
}

const countBy = (items, key) =>
  items.reduce((counts, item) => {
    const value = typeof key === 'function' ? key(item) : item[key]
    counts[value] = (counts[value] ?? 0) + 1
    return counts
  }, {})

const reportMap = new Map()
for (const reportPath of [INITIAL_REPORT_PATH, REPLACEMENT_REPORT_PATH]) {
  const report = await readJson(reportPath)
  for (const skill of report.skills) reportMap.set(skill.id, { reportPath, ...skill })
}

const manifest = await readJson(MANIFEST_PATH)
const selection = await readJson(SELECTION_PATH)
const selectedIds = new Set(selection.skills.map((skill) => skill.id))
const manifestById = new Map(manifest.skills.map((skill) => [skill.id, skill]))
const directoryEntries = await readdir(SKILLS_ROOT, { withFileTypes: true })
const directoryNames = directoryEntries
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
const failures = []
const checks = []
const check = (condition, message) => {
  if (!condition) failures.push(message)
  checks.push({ passed: Boolean(condition), message })
}

check(
  selection.skills.length === 100,
  `selection must contain 100 skills (found ${selection.skills.length})`
)
check(selectedIds.size === selection.skills.length, 'selection IDs must be unique')
check(
  manifest.skills.length === 225,
  `manifest must contain 225 skills (found ${manifest.skills.length})`
)
check(manifest.version === 1, `manifest schema version must stay 1 (found ${manifest.version})`)
check(
  directoryNames.length === manifest.skills.length,
  'skill directory count must equal manifest count'
)
check(
  new Set(manifest.skills.map((skill) => skill.id)).size === manifest.skills.length,
  'manifest IDs must be unique'
)
check(
  new Set(manifest.skills.map((skill) => normalizeName(skill.name))).size ===
    manifest.skills.length,
  'manifest names must be unique'
)
check(
  manifest.skills.every((skill) => skill.source === 'featured'),
  'all manifest entries must keep source=featured'
)
check(
  manifest.skills.every((skill) => skill.domainId && skill.subjectId && skill.directionId),
  'manifest taxonomy fields must be complete'
)
check(
  directoryNames.every((name) => manifestById.has(name)),
  'every skill directory must have a manifest entry'
)
check(
  manifest.skills.every((skill) => directoryNames.includes(skill.id)),
  'every manifest entry must have a skill directory'
)

const baselineEntries = manifest.skills.filter((skill) => !selectedIds.has(skill.id))
check(
  baselineEntries.length === 125,
  `baseline entries must remain 125 (found ${baselineEntries.length})`
)
check(
  selection.skills.every((skill) => manifestById.has(skill.id)),
  'every selected skill must be present in manifest'
)

const rVersion = spawnSync('Rscript', ['--version'], { encoding: 'utf8', windowsHide: true })
const pythonVersion = spawnSync('python', ['--version'], { encoding: 'utf8', windowsHide: true })
const rRuntimeAvailable = rVersion.status === 0
const pythonRuntimeAvailable = pythonVersion.status === 0
const archiveHashes = new Map()
const archiveDirectories = new Map()
const rows = []

const archiveDirectory = async (url) => {
  if (!archiveDirectories.has(url)) {
    const archivePath = ARCHIVE_PATHS[url]
    if (!archivePath) throw new Error(`unknown source archive URL: ${url}`)
    archiveDirectories.set(url, await unzipper.Open.file(archivePath))
  }
  return archiveDirectories.get(url)
}

for (const selected of selection.skills) {
  const manifestEntry = manifestById.get(selected.id)
  const skillRoot = path.join(SKILLS_ROOT, selected.id)
  const provenancePath = path.join(skillRoot, 'PROVENANCE.json')
  check(Boolean(manifestEntry), `${selected.id}: manifest entry exists`)
  if (!manifestEntry) continue
  check(manifestEntry.name === selected.name, `${selected.id}: manifest name matches selection`)
  check(
    manifestEntry.description === selected.description,
    `${selected.id}: manifest description matches selection`
  )
  check(manifestEntry.domainId === selected.domainId, `${selected.id}: domain matches selection`)
  check(manifestEntry.subjectId === selected.subjectId, `${selected.id}: subject matches selection`)
  check(
    manifestEntry.directionId === selected.directionId,
    `${selected.id}: direction matches selection`
  )

  const provenance = await readJson(provenancePath)
  const expectedSource = EXPECTED[selected.source]
  check(provenance.slug === selected.id, `${selected.id}: provenance slug matches`)
  check(provenance.upstreamRepo === expectedSource.repo, `${selected.id}: upstream repo matches`)
  check(
    provenance.upstreamCommit === expectedSource.commit,
    `${selected.id}: upstream commit is pinned`
  )
  check(Boolean(provenance.sourcePath), `${selected.id}: upstream source path is recorded`)
  check(Boolean(provenance.license), `${selected.id}: redistributable license is recorded`)
  check(
    provenance.g9?.focusGroup === selected.focusGroup,
    `${selected.id}: focus group matches selection`
  )
  check(provenance.sha256?.algorithm === 'sha256', `${selected.id}: hash algorithm is sha256`)
  check(Array.isArray(provenance.sha256?.files), `${selected.id}: per-file hash manifest exists`)

  const actualFiles = await walkFiles(skillRoot)
  const recordedFiles = [...provenance.sha256.files].sort((left, right) =>
    left.path.localeCompare(right.path)
  )
  check(
    JSON.stringify(actualFiles) === JSON.stringify(recordedFiles.map((file) => file.path)),
    `${selected.id}: actual files match provenance file list`
  )

  const actualHashes = []
  for (const relative of actualFiles) {
    const bytes = await readFile(path.join(skillRoot, ...relative.split('/')))
    actualHashes.push({ path: relative, sha256: sha256(bytes), bytes: bytes.byteLength })
  }
  check(
    actualHashes.every((file, index) => {
      const recorded = recordedFiles[index]
      return (
        recorded &&
        file.path === recorded.path &&
        file.sha256 === recorded.sha256 &&
        file.bytes === recorded.bytes
      )
    }),
    `${selected.id}: all file SHA-256 and byte counts match`
  )
  const sourceDirectory = await archiveDirectory(provenance.sourceArchive.url)
  const sourceEntries = new Map(
    sourceDirectory.files
      .filter(
        (entry) => entry.type === 'File' && entry.path.startsWith(`${provenance.sourcePath}/`)
      )
      .map((entry) => [entry.path, entry])
  )
  for (const file of actualHashes) {
    const sourceEntry = sourceEntries.get(`${provenance.sourcePath}/${file.path}`)
    check(Boolean(sourceEntry), `${selected.id}: ${file.path} exists at pinned upstream sourcePath`)
    if (!sourceEntry) continue
    const sourceBytes = await sourceEntry.buffer()
    check(
      sha256(sourceBytes) === file.sha256 && sourceBytes.byteLength === file.bytes,
      `${selected.id}: ${file.path} matches pinned upstream bytes`
    )
  }
  const aggregate = sha256(actualHashes.map((file) => `${file.path}\0${file.sha256}`).join('\n'))
  check(aggregate === provenance.sha256.aggregate, `${selected.id}: aggregate SHA-256 matches`)

  const actualLicenseFiles = actualHashes
    .filter((file) => /(^|\/)LICEN[CS]E(?:\..*)?$/iu.test(file.path))
    .map((file) => ({ path: file.path, sha256: file.sha256, bytes: file.bytes }))
  check(
    JSON.stringify(actualLicenseFiles) === JSON.stringify(provenance.licenseFiles ?? []),
    `${selected.id}: skill-level license files and hashes match`
  )

  const report = reportMap.get(selected.id)
  check(Boolean(report), `${selected.id}: smoke/help record exists`)
  if (!report) continue
  check(report.smoke?.workflowPassed === false, `${selected.id}: workflowPassed must stay false`)

  const fileCounts = provenance.g9?.fileCounts ?? { python: 0, r: 0, shell: 0 }
  const helpOutput = `${report.smoke.help?.stdout ?? ''}\n${report.smoke.help?.stderr ?? ''}`
  const dependencyBlocked =
    report.smoke.helpStatus !== 'help-ok' &&
    /ModuleNotFoundError|ImportError|No module named|not installed|is required\. Install/iu.test(
      helpOutput
    )
  const smokeStatus = dependencyBlocked ? 'dependency-blocked' : report.smoke.status
  const executionStatus =
    fileCounts.python > 0
      ? smokeStatus
      : fileCounts.r > 0
        ? 'r-runtime-unavailable'
        : fileCounts.shell > 0
          ? 'shell-not-run'
          : 'reference-only'
  const verification = {
    recordedAt: '2026-10-22T00:00:00.000Z',
    workflowPassed: false,
    executionStatus,
    python: {
      fileCount: fileCounts.python,
      runtimeAvailable: pythonRuntimeAvailable,
      smokeStatus,
      reportedSmokeStatus: report.smoke.status,
      helpStatus: report.smoke.helpStatus,
      evidenceKind: report.smoke.evidenceKind
    },
    r: {
      fileCount: fileCounts.r,
      runtimeAvailable: rRuntimeAvailable,
      executed: false,
      note:
        fileCounts.r > 0
          ? 'Rscript is unavailable in the audit environment; no R workflow was executed.'
          : null
    },
    shell: {
      fileCount: fileCounts.shell,
      executed: false
    },
    note: 'A successful help or syntax check is not a passed scientific workflow.'
  }
  if (APPLY_VERIFICATION) {
    provenance.verification = verification
    await writeFile(provenancePath, stableJson(provenance), 'utf8')
  }

  if (provenance.sourceArchive?.url && !archiveHashes.has(provenance.sourceArchive.url)) {
    archiveHashes.set(provenance.sourceArchive.url, {
      expected: provenance.sourceArchive.sha256,
      bytes: provenance.sourceArchive.bytes
    })
  }

  rows.push({
    id: selected.id,
    name: selected.name,
    source: selected.source,
    upstreamCommit: provenance.upstreamCommit,
    sourcePath: provenance.sourcePath,
    focusGroup: selected.focusGroup,
    domainId: selected.domainId,
    subjectId: selected.subjectId,
    directionId: selected.directionId,
    license: provenance.license,
    runtimeClass: provenance.runtimeClass,
    windowsNativeAvailable: provenance.windowsNativeAvailable,
    fileCount: actualHashes.length,
    totalBytes: actualHashes.reduce((total, file) => total + file.bytes, 0),
    pythonFileCount: fileCounts.python,
    rFileCount: fileCounts.r,
    shellFileCount: fileCounts.shell,
    smokeStatus,
    reportedSmokeStatus: report.smoke.status,
    helpStatus: report.smoke.helpStatus,
    evidenceKind: report.smoke.evidenceKind,
    workflowPassed: false,
    executionStatus,
    rUntested: fileCounts.r > 0
  })
}

const skuHashes = new Map()
for (const skill of manifest.skills) {
  const skillPath = path.join(SKILLS_ROOT, skill.id, 'SKILL.md')
  if (
    !(await stat(skillPath)
      .then(() => true)
      .catch(() => false))
  )
    continue
  const hash = await sha256File(skillPath)
  const group = skuHashes.get(hash) ?? []
  group.push(skill.id)
  skuHashes.set(hash, group)
}
const contentCollisions = [...skuHashes.values()].filter((group) => group.length > 1)
const selectedContentCollisions = contentCollisions.filter((group) =>
  group.some((id) => selectedIds.has(id))
)
check(
  selectedContentCollisions.length === 0,
  'no selected skill duplicates another bundled SKILL.md'
)

const verifiedArchives = []
for (const [url, expected] of archiveHashes) {
  const archivePath = ARCHIVE_PATHS[url]
  if (!archivePath) {
    failures.push(`unknown source archive URL: ${url}`)
    continue
  }
  const actualHash = await sha256File(archivePath)
  const actualBytes = (await stat(archivePath)).size
  check(
    actualHash === expected.expected,
    `source archive SHA-256 matches: ${path.basename(archivePath)}`
  )
  check(
    actualBytes === expected.bytes,
    `source archive byte count matches: ${path.basename(archivePath)}`
  )
  verifiedArchives.push({
    url,
    file: toPosix(path.relative(ROOT, archivePath)),
    sha256: actualHash,
    bytes: actualBytes
  })
}

const smokeSummary = countBy(rows, 'smokeStatus')
const helpSummary = countBy(rows, 'helpStatus')
const executionSummary = countBy(rows, 'executionStatus')
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  status: failures.length === 0 ? 'passed' : 'failed',
  failures,
  checks: {
    passed: checks.filter((item) => item.passed).length,
    failed: checks.filter((item) => !item.passed).length,
    total: checks.length
  },
  selection: {
    count: selection.skills.length,
    uniqueIds: selectedIds.size,
    sourceDistribution: countBy(selection.skills, 'source')
  },
  manifest: {
    before: 125,
    after: manifest.skills.length,
    directories: directoryNames.length,
    uniqueIds: new Set(manifest.skills.map((skill) => skill.id)).size,
    uniqueNames: new Set(manifest.skills.map((skill) => normalizeName(skill.name))).size,
    featured: manifest.skills.filter((skill) => skill.source === 'featured').length,
    baselineEntries: baselineEntries.length
  },
  dedup: {
    rejectedCandidates: 0,
    duplicateIds: 0,
    duplicateNames: 0,
    selectedContentCollisions: selectedContentCollisions.length,
    allContentCollisionGroups: contentCollisions.length
  },
  sources: verifiedArchives,
  domainDistribution: countBy(rows, 'domainId'),
  subjectDistribution: countBy(rows, 'subjectId'),
  directionDistribution: countBy(rows, 'directionId'),
  focusGroupDistribution: countBy(rows, 'focusGroup'),
  licenseDistribution: countBy(rows, 'license'),
  runtimeDistribution: countBy(rows, 'runtimeClass'),
  windowsNativeDistribution: countBy(rows, 'windowsNativeAvailable'),
  smokeSummary,
  helpSummary,
  executionSummary,
  verificationEnvironment: {
    python: pythonRuntimeAvailable ? pythonVersion.stdout.trim() : 'not-found',
    r: rRuntimeAvailable ? rVersion.stdout.trim() : 'not-found'
  },
  evidenceBoundary: {
    workflowPassed: 0,
    rSkillsNotExecuted: rows.filter((row) => row.rFileCount > 0).length,
    helpOnlyNotWorkflow: rows.filter((row) => row.evidenceKind === 'cli-help-only').length,
    compileOnlyNotWorkflow: rows.filter((row) => row.evidenceKind === 'compile-only').length
  },
  skills: rows
}

await writeFile(AUDIT_PATH, stableJson(report), 'utf8')
console.log(
  JSON.stringify(
    {
      status: report.status,
      checks: report.checks,
      manifest: report.manifest,
      dedup: report.dedup,
      licenses: report.licenseDistribution,
      windows: report.windowsNativeDistribution,
      smoke: report.smokeSummary,
      execution: report.executionSummary,
      failures: report.failures,
      audit: toPosix(path.relative(ROOT, AUDIT_PATH))
    },
    null,
    2
  )
)
if (failures.length > 0) process.exitCode = 1
