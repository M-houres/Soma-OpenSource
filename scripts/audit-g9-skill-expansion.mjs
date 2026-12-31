#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import unzipper from 'unzipper'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SKILLS_ROOT = path.join(ROOT, 'resources', 'skills')
const MANIFEST_PATH = path.join(SKILLS_ROOT, 'manifest.json')
const optionValue = (name, fallback) => {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}
const SELECTION_PATH = path.resolve(
  ROOT,
  optionValue('--selection', 'scripts/g9-skill-selection-bioskills-expansion.json')
)
const REPORT_PATH = path.resolve(
  ROOT,
  optionValue('--report', 'tmp/g9-bioskills-expansion-import-report.json')
)
const OUTPUT_PATH = path.resolve(
  ROOT,
  optionValue('--output', 'tmp/g9-bioskills-expansion-audit.json')
)
const APPLY_VERIFICATION = process.argv.includes('--apply-verification')
const VERIFICATION_AS_OF = '2026-10-22'
const EXPECTED_REPO = 'GPTomics/bioSkills'
const EXPECTED_COMMIT = 'd91ed3d563019e649dc854c56ccd62551359488a'
const EXPECTED_ARCHIVE = path.join(ROOT, 'tmp', 'g9-upstream', 'bioskills.zip')
const LOW_VALUE_PATTERN =
  /cover[-_ ]?letter|resume|curriculum|job|recruit|referral|recommendation[-_ ]?letter|poster|infographic|quiz|flashcard|anki|tweet|social[-_ ]?media|video[-_ ]?script|job[-_ ]?search|求职|简历|招聘|推荐信|海报|宣传|文案|短视频|证件照/i
const DATA_SOURCE_PATTERN =
  /\b(database|api|mcp|connector|pubmed|pubchem|chembl|uniprot|ensembl|kegg-api|reactome-database|cosmic-database|openalex|clinicaltrials-gov-parser)\b/i

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const normalizeName = (value) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const toPosix = (value) => value.replaceAll('\\', '/')
const countBy = (items, key) =>
  items.reduce((counts, item) => {
    const value = typeof key === 'function' ? key(item) : item[key]
    counts[value] = (counts[value] ?? 0) + 1
    return counts
  }, {})
const sha256File = async (file) => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}
const walkFiles = async (root, current = '') => {
  const files = []
  for (const entry of await readdir(path.join(root, current), { withFileTypes: true })) {
    const relative = current ? `${current}/${entry.name}` : entry.name
    if (entry.isDirectory() && entry.name === '__pycache__') continue
    if (entry.isDirectory()) files.push(...(await walkFiles(root, relative)))
    else if (entry.isFile() && relative !== 'PROVENANCE.json' && !relative.endsWith('.pyc')) {
      files.push(relative)
    }
  }
  return files.sort((left, right) => left.localeCompare(right))
}

const selection = await readJson(SELECTION_PATH)
const report = await readJson(REPORT_PATH)
const manifest = await readJson(MANIFEST_PATH)
const failures = []
const checks = []
const check = (condition, message) => {
  if (!condition) failures.push(message)
  checks.push({ passed: Boolean(condition), message })
}

check(Array.isArray(selection.skills), 'selection skills must be an array')
check(Array.isArray(report.skills), 'import report skills must be an array')
check(
  selection.skills.length === 100,
  `selection must contain 100 skills (found ${selection.skills.length})`
)
check(report.selectionCount === selection.skills.length, 'report selection count matches selection')
check(report.preparedCount === selection.skills.length, 'report prepared count matches selection')
check(report.importedCount === selection.skills.length, 'report imported count matches selection')
check(report.rejectedCount === 0, 'report rejected count must be zero')
check(report.duplicateRejectedCount === 0, 'report duplicate rejection count must be zero')
check(report.lowValueRejectedCount === 0, 'report low-value rejection count must be zero')

const selectionIds = new Set(selection.skills.map((skill) => skill.id))
const selectionNames = new Set(selection.skills.map((skill) => normalizeName(skill.name)))
const selectionPaths = new Set(selection.skills.map((skill) => skill.sourcePath))
check(selectionIds.size === selection.skills.length, 'selection IDs are unique')
check(selectionNames.size === selection.skills.length, 'selection presentation names are unique')
check(selectionPaths.size === selection.skills.length, 'selection source paths are unique')
check(
  selection.skills.every(
    (skill) => !LOW_VALUE_PATTERN.test(`${skill.id} ${skill.name} ${skill.description}`)
  ),
  'selection contains no low-value writing or presentation skill'
)
check(
  selection.skills.every((skill) => !DATA_SOURCE_PATTERN.test(skill.id)),
  'selection contains no generic data-source connector ID'
)

const manifestIds = manifest.skills.map((skill) => skill.id)
const manifestById = new Map(manifest.skills.map((skill) => [skill.id, skill]))
check(
  manifestIds.length === report.manifestBefore + report.importedCount,
  'manifest count equals report baseline plus imported count'
)
check(manifestIds.length === report.manifestAfter, 'manifest count equals report manifestAfter')
check(new Set(manifestIds).size === manifestIds.length, 'manifest IDs are unique')
check(
  new Set(manifest.skills.map((skill) => normalizeName(skill.name))).size ===
    manifest.skills.length,
  'manifest presentation names are unique'
)
check(
  selection.skills.every((skill) => manifestById.has(skill.id)),
  'every selected skill exists in manifest'
)
check(
  selection.skills.every((skill) => {
    const entry = manifestById.get(skill.id)
    return (
      entry &&
      entry.name === skill.name &&
      entry.description === skill.description &&
      entry.domainId === skill.domainId &&
      entry.subjectId === skill.subjectId &&
      entry.directionId === skill.directionId &&
      entry.source === 'featured'
    )
  }),
  'selected manifest metadata matches selection and remains featured'
)

const directoryNames = (await readdir(SKILLS_ROOT, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
check(
  directoryNames.length === manifest.skills.length,
  'skill directory count equals manifest count'
)
check(
  directoryNames.every((name) => manifestById.has(name)),
  'every skill directory has a manifest entry'
)
check(
  manifest.skills.every((skill) => directoryNames.includes(skill.id)),
  'every manifest entry has a skill directory'
)

const archiveBytes = (await stat(EXPECTED_ARCHIVE)).size
const archiveHash = await sha256File(EXPECTED_ARCHIVE)
const archive = await unzipper.Open.file(EXPECTED_ARCHIVE)
const archiveFiles = new Map(
  archive.files.filter((entry) => entry.type === 'File').map((entry) => [entry.path, entry])
)
const reportById = new Map(report.skills.map((skill) => [skill.id, skill]))
const rows = []
let actualFileCount = 0
let actualByteCount = 0
let fileCountMismatches = 0
let byteCountMismatches = 0
let fileHashMismatches = 0
let aggregateMismatches = 0
let upstreamMismatches = 0
let verificationWrites = 0

const expectedVerification = (importRow) => ({
  asOf: VERIFICATION_AS_OF,
  level: importRow.smoke?.status ?? 'missing',
  evidenceKind: importRow.smoke?.evidenceKind ?? 'missing',
  workflowPassed: false,
  pythonFileCount: importRow.smoke?.pythonFileCount ?? 0,
  compileFailureCount: importRow.smoke?.compileFailures?.length ?? 0,
  helpStatus: importRow.smoke?.helpStatus ?? 'missing',
  note: 'Static import, Python syntax and CLI help smoke only; end-to-end scientific workflow execution was not verified.'
})
let sourcePathDuplicates = 0

const bundledSourcePaths = new Map()
for (const skill of manifest.skills) {
  const provenancePath = path.join(SKILLS_ROOT, skill.id, 'PROVENANCE.json')
  let provenance
  try {
    provenance = await readJson(provenancePath)
  } catch {
    continue
  }
  if (provenance.upstreamRepo !== EXPECTED_REPO || provenance.upstreamCommit !== EXPECTED_COMMIT) {
    continue
  }
  const key = `${provenance.upstreamRepo}@${provenance.upstreamCommit}:${provenance.sourcePath}`
  const owners = bundledSourcePaths.get(key) ?? []
  owners.push(skill.id)
  bundledSourcePaths.set(key, owners)
}
sourcePathDuplicates = [...bundledSourcePaths.values()].filter((owners) => owners.length > 1).length
check(sourcePathDuplicates === 0, 'no pinned upstream source path is bundled more than once')

for (const selected of selection.skills) {
  const root = path.join(SKILLS_ROOT, selected.id)
  const manifestEntry = manifestById.get(selected.id)
  const importRow = reportById.get(selected.id)
  check(Boolean(manifestEntry), `${selected.id}: manifest entry exists`)
  check(Boolean(importRow), `${selected.id}: import report row exists`)
  if (!manifestEntry || !importRow) continue

  let provenance
  try {
    provenance = await readJson(path.join(root, 'PROVENANCE.json'))
  } catch {
    failures.push(`${selected.id}: PROVENANCE.json is unreadable`)
    continue
  }
  const verification = expectedVerification(importRow)
  const verificationMatches =
    JSON.stringify(provenance.verification) === JSON.stringify(verification)
  if (APPLY_VERIFICATION && !verificationMatches) {
    provenance.verification = verification
    await writeFile(
      path.join(root, 'PROVENANCE.json'),
      `${JSON.stringify(provenance, null, 2)}\n`,
      'utf8'
    )
    verificationWrites += 1
  }
  check(provenance.slug === selected.id, `${selected.id}: provenance slug matches`)
  check(provenance.upstreamRepo === EXPECTED_REPO, `${selected.id}: upstream repository matches`)
  check(provenance.upstreamCommit === EXPECTED_COMMIT, `${selected.id}: upstream commit is pinned`)
  check(
    provenance.sourcePath === selected.sourcePath,
    `${selected.id}: upstream source path matches selection`
  )
  check(provenance.license === 'MIT', `${selected.id}: license is MIT`)
  check(provenance.licenseFallback === true, `${selected.id}: root MIT fallback is recorded`)
  check(
    provenance.g9?.focusGroup === selected.focusGroup,
    `${selected.id}: focus group matches selection`
  )
  check(
    provenance.sourceArchive?.sha256 === archiveHash &&
      provenance.sourceArchive?.bytes === archiveBytes,
    `${selected.id}: source archive hash and bytes match`
  )

  const actualFiles = await walkFiles(root)
  const recordedFiles = [...(provenance.sha256?.files ?? [])].sort((left, right) =>
    left.path.localeCompare(right.path)
  )
  check(
    JSON.stringify(actualFiles) === JSON.stringify(recordedFiles.map((file) => file.path)),
    `${selected.id}: actual file list matches provenance`
  )

  const actualHashes = []
  for (const relative of actualFiles) {
    const bytes = await readFile(path.join(root, ...relative.split('/')))
    actualHashes.push({ path: relative, sha256: sha256(bytes), bytes: bytes.byteLength })
  }
  const sameFileHashes = actualHashes.every((file, index) => {
    const recorded = recordedFiles[index]
    return (
      recorded &&
      recorded.path === file.path &&
      recorded.sha256 === file.sha256 &&
      recorded.bytes === file.bytes
    )
  })
  if (!sameFileHashes) fileHashMismatches += 1
  check(sameFileHashes, `${selected.id}: every file hash and byte count matches provenance`)

  const aggregate = sha256(actualHashes.map((file) => `${file.path}\0${file.sha256}`).join('\n'))
  if (aggregate !== provenance.sha256?.aggregate) aggregateMismatches += 1
  check(aggregate === provenance.sha256?.aggregate, `${selected.id}: aggregate hash matches`)
  actualFileCount += actualHashes.length
  actualByteCount += actualHashes.reduce((total, file) => total + file.bytes, 0)
  if (actualHashes.length !== importRow.fileCount) fileCountMismatches += 1
  if (actualHashes.reduce((total, file) => total + file.bytes, 0) !== importRow.totalBytes) {
    byteCountMismatches += 1
  }
  check(actualHashes.length === importRow.fileCount, `${selected.id}: report file count matches`)
  check(
    actualHashes.reduce((total, file) => total + file.bytes, 0) === importRow.totalBytes,
    `${selected.id}: report byte count matches`
  )

  let upstreamMatches = true
  for (const file of actualHashes) {
    const entry = archiveFiles.get(`${provenance.sourcePath}/${file.path}`)
    if (!entry) {
      upstreamMatches = false
      break
    }
    const bytes = await entry.buffer()
    if (bytes.byteLength !== file.bytes || sha256(bytes) !== file.sha256) {
      upstreamMatches = false
      break
    }
  }
  if (!upstreamMatches) upstreamMismatches += 1
  check(upstreamMatches, `${selected.id}: bytes match pinned upstream archive`)

  const metadataMatches =
    importRow.sourcePath === provenance.sourcePath &&
    importRow.license === provenance.license &&
    importRow.runtimeClass === provenance.runtimeClass &&
    importRow.windowsNativeAvailable === provenance.windowsNativeAvailable &&
    importRow.name === selected.name &&
    importRow.source === 'bioskills'
  check(metadataMatches, `${selected.id}: report metadata matches provenance and selection`)
  check(importRow.smoke?.workflowPassed === false, `${selected.id}: workflowPassed remains false`)
  check(verificationMatches || APPLY_VERIFICATION, `${selected.id}: verification metadata matches`)
  check(
    provenance.verification?.workflowPassed === false || APPLY_VERIFICATION,
    `${selected.id}: provenance does not claim a passed workflow`
  )

  rows.push({
    id: selected.id,
    name: selected.name,
    sourcePath: provenance.sourcePath,
    focusGroup: selected.focusGroup,
    domainId: manifestEntry.domainId,
    subjectId: manifestEntry.subjectId,
    directionId: manifestEntry.directionId,
    license: provenance.license,
    runtimeClass: provenance.runtimeClass,
    windowsNativeAvailable: provenance.windowsNativeAvailable,
    fileCount: actualHashes.length,
    totalBytes: actualHashes.reduce((total, file) => total + file.bytes, 0),
    pythonFileCount: provenance.g9?.fileCounts?.python ?? 0,
    rFileCount: provenance.g9?.fileCounts?.r ?? 0,
    shellFileCount: provenance.g9?.fileCounts?.shell ?? 0,
    smokeStatus: importRow.smoke?.status ?? 'missing',
    helpStatus: importRow.smoke?.helpStatus ?? 'missing',
    evidenceKind: importRow.smoke?.evidenceKind ?? 'missing',
    workflowPassed: false
  })
}

const skillHashes = new Map()
for (const skill of manifest.skills) {
  const skillPath = path.join(SKILLS_ROOT, skill.id, 'SKILL.md')
  try {
    const hash = sha256(await readFile(skillPath))
    const ids = skillHashes.get(hash) ?? []
    ids.push(skill.id)
    skillHashes.set(hash, ids)
  } catch {
    failures.push(`${skill.id}: SKILL.md is unreadable`)
  }
}
const contentCollisions = [...skillHashes.values()].filter((ids) => ids.length > 1)
check(contentCollisions.length === 0, 'no bundled SKILL.md content is duplicated')

const workflowPassedTrue = rows.filter((row) => row.workflowPassed).length
check(workflowPassedTrue === 0, 'no selected skill claims a passed workflow')
const result = {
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
    uniqueIds: selectionIds.size,
    uniqueNames: selectionNames.size,
    uniqueSourcePaths: selectionPaths.size
  },
  manifest: {
    before: report.manifestBefore,
    after: manifest.skills.length,
    uniqueIds: new Set(manifestIds).size,
    uniqueNames: new Set(manifest.skills.map((skill) => normalizeName(skill.name))).size,
    directories: directoryNames.length
  },
  sources: {
    repository: EXPECTED_REPO,
    commit: EXPECTED_COMMIT,
    archive: toPosix(path.relative(ROOT, EXPECTED_ARCHIVE)),
    archiveBytes,
    archiveSha256: archiveHash
  },
  assets: {
    files: actualFileCount,
    bytes: actualByteCount,
    fileCountMismatches,
    byteCountMismatches,
    fileHashMismatches,
    aggregateMismatches,
    upstreamMismatches
  },
  dedup: {
    duplicateSourcePaths: sourcePathDuplicates,
    contentCollisions: contentCollisions.length,
    contentCollisionGroups: contentCollisions
  },
  licenseDistribution: countBy(rows, 'license'),
  sourceDistribution: countBy(selection.skills, 'source'),
  domainDistribution: countBy(rows, 'domainId'),
  subjectDistribution: countBy(rows, (row) => `${row.domainId}/${row.subjectId}`),
  directionDistribution: countBy(
    rows,
    (row) => `${row.domainId}/${row.subjectId}/${row.directionId}`
  ),
  focusGroupDistribution: countBy(rows, 'focusGroup'),
  runtimeDistribution: countBy(rows, 'runtimeClass'),
  windowsNativeDistribution: countBy(rows, 'windowsNativeAvailable'),
  smokeSummary: countBy(rows, 'smokeStatus'),
  helpSummary: countBy(rows, 'helpStatus'),
  evidenceKindSummary: countBy(rows, 'evidenceKind'),
  workflowPassed: { true: workflowPassedTrue, false: rows.length - workflowPassedTrue },
  verification: { asOf: VERIFICATION_AS_OF, written: verificationWrites },
  rows
}

await writeFile(OUTPUT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
console.log(
  JSON.stringify(
    {
      status: result.status,
      checks: result.checks,
      manifest: result.manifest,
      assets: result.assets,
      dedup: result.dedup,
      workflowPassed: result.workflowPassed,
      output: toPosix(path.relative(ROOT, OUTPUT_PATH))
    },
    null,
    2
  )
)
if (failures.length > 0) process.exitCode = 1
