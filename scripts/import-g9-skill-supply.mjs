#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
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
  optionValue('--selection', 'scripts/g9-skill-selection.json')
)
const REPORT_PATH = path.resolve(ROOT, optionValue('--report', 'tmp/g9-skill-supply-report.json'))
const IMPORTED_AT = '2026-10-22T00:00:00.000Z'
const MAX_FILE_BYTES = 32 * 1024 * 1024
const MAX_TOTAL_BYTES = 48 * 1024 * 1024

const SOURCES = {
  aipoch: {
    repo: 'aipoch/skills',
    repoUrl: 'https://github.com/aipoch/skills',
    commit: '686e09dfdb45d9fa1a08664f06bb93769b3c9d91',
    archive: path.join(ROOT, 'tmp', 'g9-upstream', 'aipoch-skills.zip'),
    downloadUrl:
      'https://codeload.github.com/aipoch/skills/zip/686e09dfdb45d9fa1a08664f06bb93769b3c9d91',
    rootLicense: 'MIT',
    sourceLabel: 'AIPOCH medical-research-skills'
  },
  kdense: {
    repo: 'K-Dense-AI/scientific-agent-skills',
    repoUrl: 'https://github.com/K-Dense-AI/scientific-agent-skills',
    commit: '593377bb048752abb0152deab9fbb1083a6087df',
    archive: path.join(ROOT, 'tmp', 'g9-upstream', 'kdense-skills.zip'),
    downloadUrl:
      'https://codeload.github.com/K-Dense-AI/scientific-agent-skills/zip/593377bb048752abb0152deab9fbb1083a6087df',
    rootLicense: 'MIT',
    sourceLabel: 'K-Dense scientific-agent-skills'
  },
  bioskills: {
    repo: 'GPTomics/bioSkills',
    repoUrl: 'https://github.com/GPTomics/bioSkills',
    commit: 'd91ed3d563019e649dc854c56ccd62551359488a',
    archive: path.join(
      ROOT,
      'tmp',
      'g9-upstream',
      'bioskills.zip'
    ),
    downloadUrl:
      'https://codeload.github.com/GPTomics/bioSkills/zip/d91ed3d563019e649dc854c56ccd62551359488a',
    rootLicense: 'MIT',
    sourceLabel: 'GPTomics bioSkills'
  }
}

const PYTHON_STDLIB = new Set(
  `abc argparse array ast asyncio base64 bisect collections concurrent contextlib copy csv dataclasses datetime decimal difflib enum fnmatch fractions functools gc getpass glob gzip hashlib heapq hmac html http inspect io itertools json logging math mimetypes multiprocessing numbers operator os pathlib pickle platform pprint queue random re shutil signal site statistics string struct subprocess sys tempfile threading time traceback types typing unicodedata urllib uuid warnings weakref xml zipfile zlib`.split(
    ' '
  )
)

const LOW_VALUE_PATTERN =
  /cover[-_ ]?letter|resume|curriculum|job|recruit|referral|recommendation[-_ ]?letter|poster|infographic|quiz|flashcard|anki|tweet|social[-_ ]?media|video[-_ ]?script|job[-_ ]?search|求职|简历|招聘|推荐信|海报|宣传|文案|短视频|证件照/i
const DATA_SOURCE_PATTERN =
  /\b(database|api|mcp|connector|pubmed|pubchem|chembl|uniprot|ensembl|kegg-api|reactome-database|cosmic-database|openalex|clinicaltrials-gov-parser)\b/i

const args = new Set(process.argv.slice(2))
const apply = args.has('--apply')
const runSmoke = !args.has('--no-smoke')

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const sha256File = async (file) => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

const stableJson = (value) => `${JSON.stringify(value, null, 2)}\n`

const normalizeText = (value) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const tokens = (value) =>
  new Set(
    normalizeText(value)
      .split(/\s+/u)
      .filter((term) => term.length > 2)
  )

const jaccard = (left, right) => {
  const a = tokens(left)
  const b = tokens(right)
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const term of a) if (b.has(term)) intersection += 1
  return intersection / (a.size + b.size - intersection)
}

const readFrontmatter = (text) => {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!match) return {}
  const fields = {}
  for (const line of match[1].split(/\r?\n/u)) {
    const field = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/u)
    if (!field) continue
    fields[field[1].toLocaleLowerCase()] = field[2].trim().replace(/^['"]|['"]$/gu, '')
  }
  return fields
}

const normalizeLicense = (raw) => {
  const value = (raw ?? '').trim()
  const lower = value.toLocaleLowerCase()
  if (!value) return undefined
  if (/\bmit\b/u.test(lower)) return 'MIT'
  if (/apache-?2/u.test(lower)) return 'Apache-2.0'
  if (/bsd-?3|3[- ]clause bsd/u.test(lower)) return 'BSD-3-Clause'
  if (/bsd-?2/u.test(lower)) return 'BSD-2-Clause'
  if (/cc[- ]?by[- ]?4/u.test(lower)) return 'CC-BY-4.0'
  if (/matplotlib|psf/u.test(lower)) return 'Matplotlib License (PSF-based)'
  if (
    /unknown|proprietary|commercial|gpl|agpl|noncommercial|non-commercial|cc[- ]by[- ]nc/u.test(
      lower
    )
  ) {
    return null
  }
  return null
}

const isIgnoredPath = (relativePath) => {
  const parts = relativePath.split('/')
  return (
    parts.some((part) => ['__pycache__', '.git', '.DS_Store', 'node_modules'].includes(part)) ||
    /\.(pyc|pyo)$/iu.test(relativePath) ||
    /audit_result.*\.json$/iu.test(relativePath) ||
    /POLISH_CHANGELOG\.md$/iu.test(relativePath)
  )
}

const isTextFile = (relativePath) =>
  /\.(md|txt|py|r|rmd|sh|ps1|js|mjs|ts|json|ya?ml|toml|ini|csv|tsv|r|rmd|tex|bib|cfg|conf)$/iu.test(
    relativePath
  )

const collectImports = (text) => {
  const imports = new Set()
  for (const match of text.matchAll(/^\s*(?:from|import)\s+([A-Za-z_][A-Za-z0-9_]*)/gmu)) {
    const module = match[1]
    if (!PYTHON_STDLIB.has(module)) imports.add(module)
  }
  return [...imports].sort()
}

const collectRequirementFiles = async (skillDirectory) => {
  const requirements = new Set()
  const files = []
  for (const name of [
    'requirements.txt',
    'pyproject.toml',
    'environment.yml',
    'environment.yaml'
  ]) {
    const candidate = path.join(skillDirectory, name)
    if (!existsSync(candidate)) continue
    files.push(name)
    const text = await readFile(candidate, 'utf8')
    if (name === 'requirements.txt') {
      for (const line of text.split(/\r?\n/u)) {
        const dependency = line.trim().replace(/#.*$/u, '').trim()
        if (dependency && !dependency.startsWith('-')) requirements.add(dependency)
      }
    }
  }
  return { files, requirements: [...requirements] }
}

const ensureArchive = async (source) => {
  if (existsSync(source.archive)) return
  await mkdir(path.dirname(source.archive), { recursive: true })
  const response = await fetch(source.downloadUrl)
  if (!response.ok) throw new Error(`Unable to download ${source.downloadUrl}: ${response.status}`)
  await writeFile(source.archive, Buffer.from(await response.arrayBuffer()))
}

const loadArchive = async (source) => {
  await ensureArchive(source)
  const archiveHash = await sha256File(source.archive)
  const archiveSize = (await stat(source.archive)).size
  const directory = await unzipper.Open.file(source.archive)
  const files = directory.files.filter((entry) => entry.type === 'File')
  const skillEntries = files.filter((entry) => entry.path.endsWith('/SKILL.md'))
  const byId = new Map()
  for (const entry of skillEntries) {
    const parts = entry.path.split('/')
    const id = parts.at(-2)
    const entries = byId.get(id) ?? []
    entries.push(entry)
    byId.set(id, entries)
  }
  const rootLicenseEntry = files.find(
    (entry) =>
      entry.path.split('/').length === 2 &&
      /^LICEN[CS]E(?:\..*)?$/iu.test(entry.path.split('/').at(-1))
  )
  return { source, directory, files, byId, archiveHash, archiveSize, rootLicenseEntry }
}

const selectEntry = (selection, archive) => {
  if (selection.sourcePath) {
    return archive.files.find((entry) => entry.path === `${selection.sourcePath}/SKILL.md`)
  }
  const entries = archive.byId.get(selection.id) ?? []
  if (entries.length <= 1) return entries[0]
  return (
    entries.find((entry) => entry.path.includes('/Evidence Insight/')) ??
    entries.toSorted((left, right) => left.path.localeCompare(right.path))[0]
  )
}

const runtimeFromText = (text, fileCounts) => {
  if (/OpenSlide|Windows Subsystem for Linux|WSL|requires Linux|Linux or macOS/iu.test(text)) {
    return { runtimeClass: 'wsl-or-linux', windowsNativeAvailable: 'conditional' }
  }
  if (/\bCUDA\b|\bGPU\b|graphics processor/iu.test(text)) {
    return { runtimeClass: 'native-windows-gpu', windowsNativeAvailable: 'conditional' }
  }
  if (/\bAPI[_ -]?KEY\b|requires network|network access|remote service/iu.test(text)) {
    return { runtimeClass: 'native-windows-service', windowsNativeAvailable: 'yes' }
  }
  if (fileCounts.python === 0 && fileCounts.r === 0 && fileCounts.shell === 0) {
    return { runtimeClass: 'reference-workflow', windowsNativeAvailable: 'not-applicable' }
  }
  return { runtimeClass: 'native-windows', windowsNativeAvailable: 'yes' }
}

const existingSnapshot = async (manifest) => {
  const ids = new Set(manifest.skills.map((skill) => skill.id))
  const names = new Set(manifest.skills.map((skill) => normalizeText(skill.name)))
  const descriptions = manifest.skills.map((skill) => skill.description ?? '')
  const skillHashes = new Set()
  for (const skill of manifest.skills) {
    const source = path.join(SKILLS_ROOT, skill.id, 'SKILL.md')
    if (existsSync(source)) skillHashes.add(sha256(await readFile(source)))
  }
  return { ids, names, descriptions, skillHashes }
}

const validateDomainPath = (knownPaths, skill) => {
  const key = `${skill.domainId}/${skill.subjectId}/${skill.directionId}`
  if (!knownPaths.has(key)) throw new Error(`unknown Soma taxonomy path ${key}`)
  return key
}

const prepareSkill = async (selection, archive, knownPaths, existing, selected) => {
  if (!/^[a-z0-9-]+$/u.test(selection.id)) throw new Error('invalid skill id')
  if (existing.ids.has(selection.id) || selected.ids.has(selection.id))
    throw new Error('duplicate id')
  if (!/[\u3400-\u9fff]/u.test(selection.name) || !/[\u3400-\u9fff]/u.test(selection.description)) {
    throw new Error('Chinese presentation metadata is required')
  }
  if (LOW_VALUE_PATTERN.test(`${selection.id} ${selection.name} ${selection.description}`)) {
    throw new Error('low-value writing/presentation skill is excluded')
  }
  if (DATA_SOURCE_PATTERN.test(selection.id))
    throw new Error('data-source/API content must live in connectors')
  if (normalizeText(selection.name) && existing.names.has(normalizeText(selection.name))) {
    throw new Error('duplicate presentation name')
  }
  if (selected.names.has(normalizeText(selection.name)))
    throw new Error('duplicate selected presentation name')
  if (
    existing.descriptions.some((description) => jaccard(description, selection.description) >= 0.92)
  ) {
    throw new Error('description is too similar to an existing skill')
  }
  if (
    [...selected.descriptions].some(
      (description) => jaccard(description, selection.description) >= 0.92
    )
  ) {
    throw new Error('description is too similar to another selected skill')
  }
  validateDomainPath(knownPaths, selection)

  const entry = selectEntry(selection, archive)
  if (!entry) throw new Error('skill directory not found in pinned archive')
  const sourcePath = entry.path.slice(0, -'/SKILL.md'.length)
  const prefix = `${sourcePath}/`
  const files = archive.files.filter((file) => file.path.startsWith(prefix))
  if (files.length === 0) throw new Error('pinned skill has no files')
  if (files.length > 256) throw new Error(`too many files: ${files.length}`)

  const selectedFiles = []
  let totalBytes = 0
  for (const file of files) {
    const relativePath = file.path.slice(prefix.length)
    if (!relativePath || isIgnoredPath(relativePath)) continue
    if (relativePath === 'PROVENANCE.json') continue
    if (!Number.isFinite(file.uncompressedSize) || file.uncompressedSize > MAX_FILE_BYTES) {
      throw new Error(`file exceeds ${MAX_FILE_BYTES} bytes: ${relativePath}`)
    }
    totalBytes += file.uncompressedSize
    selectedFiles.push({ entry: file, relativePath, bytes: file.uncompressedSize })
  }
  if (totalBytes > MAX_TOTAL_BYTES) throw new Error(`skill exceeds ${MAX_TOTAL_BYTES} bytes`)
  if (!selectedFiles.some((file) => file.relativePath === 'SKILL.md'))
    throw new Error('SKILL.md is missing')

  const skillText = (await entry.buffer()).toString('utf8')
  const fields = readFrontmatter(skillText)
  if (skillText.length < 800) throw new Error('SKILL.md is too small to be a substantive workflow')
  if (existing.skillHashes.has(sha256(Buffer.from(skillText)))) {
    throw new Error('SKILL.md content already exists in the bundled portfolio')
  }
  if (selected.skillHashes.has(sha256(Buffer.from(skillText)))) {
    throw new Error('SKILL.md content duplicates another selected skill')
  }

  let license = normalizeLicense(fields.license)
  const sourceLicenseDeclared = fields.license ?? ''
  const licenseFallback = license === undefined
  if (licenseFallback) license = archive.source.rootLicense
  if (!license)
    throw new Error(`license is not redistributable: ${sourceLicenseDeclared || 'missing'}`)

  const texts = []
  for (const file of selectedFiles) {
    if (!isTextFile(file.relativePath) || file.bytes > 128 * 1024) continue
    texts.push((await file.entry.buffer()).toString('utf8'))
  }
  const fileCounts = {
    python: selectedFiles.filter((file) => /\.py$/iu.test(file.relativePath)).length,
    r: selectedFiles.filter((file) => /\.(r|rmd)$/iu.test(file.relativePath)).length,
    shell: selectedFiles.filter((file) => /\.(sh|ps1)$/iu.test(file.relativePath)).length
  }
  const runtime = runtimeFromText(texts.join('\n'), fileCounts)
  const pythonImports = collectImports(texts.join('\n'))

  return {
    selection,
    archive,
    sourcePath,
    files: selectedFiles,
    skillText,
    fields,
    license,
    sourceLicenseDeclared,
    licenseFallback,
    runtime,
    pythonImports,
    fileCounts,
    totalBytes
  }
}

const writePreparedSkill = async (prepared) => {
  const target = path.join(SKILLS_ROOT, prepared.selection.id)
  if (existsSync(target)) throw new Error(`target already exists: ${target}`)
  await mkdir(target, { recursive: true })
  const hashes = []
  for (const file of prepared.files) {
    const destination = path.join(target, ...file.relativePath.split('/'))
    await mkdir(path.dirname(destination), { recursive: true })
    const bytes = await file.entry.buffer()
    await writeFile(destination, bytes)
    hashes.push({
      path: file.relativePath,
      sha256: sha256(bytes),
      bytes: bytes.byteLength
    })
  }
  hashes.sort((left, right) => left.path.localeCompare(right.path))
  const licenseFiles = hashes
    .filter((file) => /(^|\/)LICEN[CS]E(?:\..*)?$/iu.test(file.path))
    .map((file) => ({ path: file.path, sha256: file.sha256, bytes: file.bytes }))
  const rootLicenseEntry = prepared.archive.rootLicenseEntry
  const rootLicenseBytes = rootLicenseEntry ? await rootLicenseEntry.buffer() : null
  const aggregate = sha256(hashes.map((file) => `${file.path}\0${file.sha256}`).join('\n'))
  const requirements = await collectRequirementFiles(target)
  const provenance = {
    schemaVersion: 1,
    slug: prepared.selection.id,
    upstreamRepo: prepared.archive.source.repo,
    upstreamRepoUrl: prepared.archive.source.repoUrl,
    upstreamCommit: prepared.archive.source.commit,
    sourcePath: prepared.sourcePath,
    license: prepared.license,
    sourceLicenseDeclared: prepared.sourceLicenseDeclared,
    rootRepositoryLicense: prepared.archive.source.rootLicense,
    licenseFallback: prepared.licenseFallback,
    licenseFiles,
    importedAt: IMPORTED_AT,
    runtimeClass: prepared.runtime.runtimeClass,
    windowsNativeAvailable: prepared.runtime.windowsNativeAvailable,
    sourceMetadata: {
      name: prepared.fields.name ?? '',
      descriptionSha256: sha256(Buffer.from(prepared.fields.description ?? '')),
      descriptionLength: (prepared.fields.description ?? '').length
    },
    dependencies: {
      files: requirements.files,
      requirements: requirements.requirements,
      pythonImports: prepared.pythonImports
    },
    sourceArchive: {
      url: prepared.archive.source.downloadUrl,
      sha256: prepared.archive.archiveHash,
      bytes: prepared.archive.archiveSize,
      repositoryLicenseFile: rootLicenseBytes
        ? {
            path: rootLicenseEntry.path.split('/').slice(1).join('/'),
            sha256: sha256(rootLicenseBytes),
            bytes: rootLicenseBytes.byteLength
          }
        : null
    },
    g9: {
      focusGroup: prepared.selection.focusGroup,
      curation:
        'high-value medical/life-science workflow; writing, presentation, job-search, fake-data and generic-assistant skills excluded',
      fileCounts: prepared.fileCounts,
      totalBytes: prepared.totalBytes
    },
    sha256: {
      algorithm: 'sha256',
      aggregate,
      files: hashes
    }
  }
  await writeFile(path.join(target, 'PROVENANCE.json'), stableJson(provenance), 'utf8')
  return provenance
}

const runProcess = (command, arguments_, cwd, timeoutMs = 15_000) =>
  new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(command, arguments_, { cwd, windowsHide: true })
    let stdout = ''
    let stderr = ''
    const limit = (value) =>
      value.length > 2_000 ? `${value.slice(0, 2_000)}\n[truncated]` : value
    const timer = setTimeout(() => {
      child.kill()
      resolve({
        exitCode: null,
        timedOut: true,
        stdout: limit(stdout),
        stderr: limit(stderr),
        durationMs: Date.now() - started
      })
    }, timeoutMs)
    child.stdout.on('data', (chunk) => (stdout += chunk.toString('utf8')))
    child.stderr.on('data', (chunk) => (stderr += chunk.toString('utf8')))
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({
        exitCode: null,
        timedOut: false,
        stdout: limit(stdout),
        stderr: limit(`${stderr}\n${error.message}`),
        durationMs: Date.now() - started
      })
    })
    child.on('close', (exitCode) => {
      clearTimeout(timer)
      resolve({
        exitCode,
        timedOut: false,
        stdout: limit(stdout),
        stderr: limit(stderr),
        durationMs: Date.now() - started
      })
    })
  })

const smokeSkill = async (skillId) => {
  const root = path.join(SKILLS_ROOT, skillId)
  const pythonFiles = []
  const walk = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name === 'PROVENANCE.json' || entry.name === '__pycache__') continue
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && /\.py$/iu.test(entry.name)) pythonFiles.push(full)
    }
  }
  await walk(root)
  pythonFiles.sort()

  const compileFailures = []
  if (pythonFiles.length > 0) {
    const code = [
      'import pathlib, sys',
      'failures=[]',
      'for raw in sys.argv[1:]:',
      '    path=pathlib.Path(raw)',
      '    try:',
      '        compile(path.read_text(encoding="utf-8"), str(path), "exec")',
      '    except Exception as error:',
      '        failures.append(f"{path.name}: {type(error).__name__}: {error}")',
      'print("\\n".join(failures))',
      'raise SystemExit(1 if failures else 0)'
    ].join('\n')
    const compile = await runProcess('python', ['-c', code, ...pythonFiles], root, 30_000)
    if (compile.exitCode !== 0) compileFailures.push(compile)
  }

  let cliScript
  const preferred = path.join(root, 'scripts', 'main.py')
  if (existsSync(preferred)) cliScript = preferred
  if (!cliScript) {
    for (const candidate of pythonFiles) {
      const text = await readFile(candidate, 'utf8')
      if (/if\s+__name__\s*==\s*['"]__main__['"]/u.test(text)) {
        cliScript = candidate
        break
      }
    }
  }
  let help = null
  if (cliScript) help = await runProcess('python', [cliScript, '--help'], root, 20_000)
  const helpfulOutput = help ? `${help.stdout}\n${help.stderr}` : ''
  let helpStatus = 'not-applicable'
  if (help) {
    if (help.timedOut) helpStatus = 'timed-out'
    else if (help.exitCode === 0) helpStatus = 'help-ok'
    else if (
      /ModuleNotFoundError|ImportError|No module named|not installed|is required\. Install/iu.test(
        helpfulOutput
      )
    ) {
      helpStatus = 'dependency-blocked'
    } else helpStatus = 'help-failed'
  }
  return {
    status:
      compileFailures.length > 0
        ? 'compile-failed'
        : helpStatus === 'dependency-blocked'
          ? 'dependency-blocked'
          : pythonFiles.length > 0
            ? 'syntax-ok'
            : 'reference-only',
    pythonFileCount: pythonFiles.length,
    compileFailures: compileFailures.map((failure) => ({
      exitCode: failure.exitCode,
      timedOut: failure.timedOut,
      stdout: failure.stdout,
      stderr: failure.stderr
    })),
    cli: cliScript ? path.relative(root, cliScript).replaceAll('\\', '/') : null,
    helpStatus,
    help: help
      ? {
          exitCode: help.exitCode,
          timedOut: help.timedOut,
          durationMs: help.durationMs,
          stdout: help.stdout,
          stderr: help.stderr
        }
      : null,
    evidenceKind: help ? 'cli-help-only' : pythonFiles.length ? 'compile-only' : 'reference-only',
    workflowPassed: false
  }
}

const main = async () => {
  const selection = JSON.parse(await readFile(SELECTION_PATH, 'utf8'))
  if (
    !Array.isArray(selection.skills) ||
    selection.skills.length < 1 ||
    selection.skills.length > 100
  ) {
    throw new Error(`Selection must contain 1-100 skills; found ${selection.skills?.length ?? 0}`)
  }
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'))
  if (!Array.isArray(manifest.skills)) throw new Error('manifest.skills is missing')
  const manifestBefore = manifest.skills.length
  const knownPaths = new Set(
    manifest.skills.map((skill) => `${skill.domainId}/${skill.subjectId}/${skill.directionId}`)
  )
  const existing = await existingSnapshot(manifest)
  const archives = {
    aipoch: await loadArchive(SOURCES.aipoch),
    kdense: await loadArchive(SOURCES.kdense),
    bioskills: await loadArchive(SOURCES.bioskills)
  }
  const selected = {
    ids: new Set(),
    names: new Set(),
    descriptions: new Set(),
    skillHashes: new Set()
  }
  const prepared = []
  const rejected = []
  for (const skill of selection.skills) {
    const archive = archives[skill.source]
    if (!archive) {
      rejected.push({ id: skill.id, source: skill.source, reason: 'unknown source' })
      continue
    }
    try {
      const candidate = await prepareSkill(skill, archive, knownPaths, existing, selected)
      prepared.push(candidate)
      selected.ids.add(skill.id)
      selected.names.add(normalizeText(skill.name))
      selected.descriptions.add(skill.description)
      selected.skillHashes.add(sha256(Buffer.from(candidate.skillText)))
    } catch (error) {
      rejected.push({ id: skill.id, source: skill.source, reason: error.message })
    }
  }

  if (apply) {
    for (const skill of prepared) await writePreparedSkill(skill)
    for (const skill of prepared) {
      manifest.skills.push({
        id: skill.selection.id,
        name: skill.selection.name,
        source: 'featured',
        updatedAt: IMPORTED_AT,
        description: skill.selection.description,
        domainId: skill.selection.domainId,
        subjectId: skill.selection.subjectId,
        directionId: skill.selection.directionId
      })
    }
    await writeFile(MANIFEST_PATH, stableJson(manifest), 'utf8')
  }

  const smoke = {}
  if (apply && runSmoke) {
    for (const skill of prepared) smoke[skill.selection.id] = await smokeSkill(skill.selection.id)
  }
  const provenance = apply
    ? Object.fromEntries(
        await Promise.all(
          prepared.map(async (skill) => [
            skill.selection.id,
            JSON.parse(
              await readFile(path.join(SKILLS_ROOT, skill.selection.id, 'PROVENANCE.json'), 'utf8')
            )
          ])
        )
      )
    : {}

  const countBy = (items, key) =>
    items.reduce((counts, item) => {
      const value = typeof key === 'function' ? key(item) : item[key]
      counts[value] = (counts[value] ?? 0) + 1
      return counts
    }, {})

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mode: apply ? 'apply' : 'dry-run',
    selectionCount: selection.skills.length,
    importedCount: apply ? prepared.length : 0,
    preparedCount: prepared.length,
    rejectedCount: rejected.length,
    duplicateRejectedCount: rejected.filter((item) => /duplicate|already exists/u.test(item.reason))
      .length,
    lowValueRejectedCount: rejected.filter((item) => /low-value|data-source/u.test(item.reason))
      .length,
    sources: Object.fromEntries(
      Object.entries(archives).map(([key, archive]) => [
        key,
        {
          repo: archive.source.repo,
          commit: archive.source.commit,
          archive: path.relative(ROOT, archive.source.archive).replaceAll('\\', '/'),
          archiveSha256: archive.archiveHash,
          archiveBytes: archive.archiveSize
        }
      ])
    ),
    manifestBefore,
    manifestAfter: apply ? manifest.skills.length : manifestBefore,
    domainDistribution: countBy(
      prepared.map((skill) => skill.selection),
      'domainId'
    ),
    focusGroupDistribution: countBy(
      prepared.map((skill) => skill.selection),
      'focusGroup'
    ),
    licenseDistribution: countBy(Object.values(provenance), 'license'),
    runtimeDistribution: countBy(Object.values(provenance), 'runtimeClass'),
    windowsNativeDistribution: countBy(Object.values(provenance), 'windowsNativeAvailable'),
    sourceDistribution: countBy(
      selection.skills.filter((skill) => !rejected.some((item) => item.id === skill.id)),
      'source'
    ),
    smokeSummary: countBy(Object.values(smoke), 'status'),
    helpSummary: countBy(Object.values(smoke), 'helpStatus'),
    rejected,
    skills: prepared.map((skill) => ({
      id: skill.selection.id,
      name: skill.selection.name,
      source: skill.selection.source,
      sourcePath: skill.sourcePath,
      license: skill.license,
      licenseFallback: skill.licenseFallback,
      runtimeClass: skill.runtime.runtimeClass,
      windowsNativeAvailable: skill.runtime.windowsNativeAvailable,
      fileCount: skill.files.length,
      totalBytes: skill.totalBytes,
      smoke: smoke[skill.selection.id] ?? null
    }))
  }
  await mkdir(path.dirname(REPORT_PATH), { recursive: true })
  await writeFile(REPORT_PATH, stableJson(report), 'utf8')
  console.log(
    JSON.stringify(
      {
        mode: report.mode,
        prepared: prepared.length,
        rejected: rejected.length,
        manifestBefore: report.manifestBefore,
        manifestAfter: report.manifestAfter,
        report: path.relative(ROOT, REPORT_PATH).replaceAll('\\', '/')
      },
      null,
      2
    )
  )
  if (rejected.length > 0) console.log(JSON.stringify(rejected, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
