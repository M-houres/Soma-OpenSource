#!/usr/bin/env node
// Inventory-level verification for every bundled Soma Skill.
//
// Usage:
//   node scripts/verify-soma-skill-inventory.mjs
//   node scripts/verify-soma-skill-inventory.mjs --only scanpy
//   node scripts/verify-soma-skill-inventory.mjs --check

import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { readSomaIoField, sanitizeSomaIoItems } from './lib/soma-skill-io.mjs'
import {
  classifyMissingReferences,
  extractReferencedAssets
} from './lib/soma-skill-reference-audit.mjs'

const root = path.resolve(import.meta.dirname, '..')
const skillsRoot = path.join(root, 'resources/skills')
const manifestPath = path.join(skillsRoot, 'manifest.json')
const checkOnly = process.argv.includes('--check')
const onlyIndex = process.argv.indexOf('--only')
const onlyId = onlyIndex >= 0 ? process.argv[onlyIndex + 1] : undefined
const evidenceRoot = path.join(root, 'resources/skill-audit-evidence/inventory/2026-11-14')
const evidenceSkillsRoot = path.join(evidenceRoot, 'skills')
const summaryPath = path.join(evidenceRoot, 'summary.json')

const skippedDirectoryNames = new Set([
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'node_modules',
  'venv'
])

const codeExtensions = new Map([
  ['.py', 'python'],
  ['.r', 'r'],
  ['.js', 'node'],
  ['.mjs', 'node'],
  ['.cjs', 'node'],
  ['.sh', 'bash'],
  ['.ipynb', 'notebook']
])

const maxBuffer = 16 * 1024 * 1024
const timeoutMs = 60_000
const normalize = (value) => value.split(path.sep).join('/')
const sha256 = (value) => createHash('sha256').update(value).digest('hex')

const run = (command, args, options = {}) =>
  spawnSync(command, args, {
    cwd: options.cwd ?? root,
    encoding: 'utf8',
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', ...(options.env ?? {}) },
    maxBuffer,
    timeout: options.timeout ?? timeoutMs,
    windowsHide: true
  })

const commandAvailable = (command, args = ['--version']) => {
  try {
    return run(command, args, { timeout: 10_000 }).status === 0
  } catch {
    return false
  }
}

const pythonCommand = commandAvailable('python', ['--version']) ? 'python' : undefined
const nodeCommand = commandAvailable('node', ['--version']) ? 'node' : undefined
const rCommand = commandAvailable('Rscript', ['--version']) ? 'Rscript' : undefined
const bashCommand = commandAvailable('bash', ['--version']) ? 'bash' : undefined

const walkFiles = (directory, relativeDirectory = '') => {
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (skippedDirectoryNames.has(entry.name)) continue
    const absolute = path.join(directory, entry.name)
    const relative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...walkFiles(absolute, relative))
    } else if (entry.isFile()) {
      files.push({ absolute, relative })
    }
  }
  return files.sort((left, right) => left.relative.localeCompare(right.relative))
}

const packageHash = (files) => {
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(file.relative)
    hash.update('\0')
    hash.update(readFileSync(file.absolute))
    hash.update('\0')
  }
  return hash.digest('hex')
}

const frontmatterOf = (text) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  return match ? match[1] : ''
}

const scalarField = (frontmatter, key) => {
  const match = new RegExp(`^\\s+${key}:\\s*(.*)$`, 'm').exec(frontmatter)
  return match ? match[1].replace(/^["']|["']$/g, '').trim() : undefined
}

const declaredIo = (frontmatter, key) => {
  const raw = readSomaIoField(frontmatter, key)
  if (!raw) return { declared: false, items: [], sanitized: [] }
  const sanitized = sanitizeSomaIoItems(raw)
  return {
    declared: sanitized.items.some((item) => !/^not-declared$/i.test(item)),
    items: raw,
    sanitized: sanitized.items
  }
}

const pythonCompileCheck = (files, cacheDirectory) => {
  if (files.length === 0) return { status: 'not-applicable', files: [] }
  if (!pythonCommand) return { status: 'runtime-unavailable', files: [] }
  const script = [
    'import json, sys',
    'files = json.loads(sys.argv[1])',
    'results = []',
    'for file in files:',
    '    try:',
    '        with open(file, "rb") as handle:',
    '            compile(handle.read(), file, "exec")',
    '        results.append({"file": file, "ok": True})',
    '    except Exception as error:',
    '        results.append({"file": file, "ok": False, "error": str(error)})',
    'print(json.dumps(results))'
  ].join('\n')
  const result = run(pythonCommand, ['-c', script, JSON.stringify(files)], {
    env: { PYTHONPYCACHEPREFIX: cacheDirectory }
  })
  if (result.status !== 0 || !result.stdout.trim()) {
    return {
      status: 'probe-error',
      files: [],
      error: (result.stderr || result.stdout || 'python compile probe failed').trim()
    }
  }
  try {
    const checked = JSON.parse(result.stdout)
    return {
      status: checked.every((item) => item.ok) ? 'passed' : 'failed',
      files: checked
    }
  } catch (error) {
    return { status: 'probe-error', files: [], error: String(error) }
  }
}

const fileCheck = (command, argsFor) => (files) => {
  if (files.length === 0) return { status: 'not-applicable', files: [] }
  if (!command) return { status: 'runtime-unavailable', files: [] }
  const checked = files.map((file) => {
    const result = run(command, argsFor(file))
    return {
      file,
      ok: result.status === 0,
      error: result.status === 0 ? undefined : (result.stderr || result.stdout).trim()
    }
  })
  return {
    status: checked.every((item) => item.ok) ? 'passed' : 'failed',
    files: checked
  }
}

const nodeCheck = fileCheck(nodeCommand, (file) => ['--check', file])
const bashCheck = fileCheck(bashCommand, (file) => ['-n', file])
const rParseCheck = (files) => {
  if (files.length === 0) return { status: 'not-applicable', files: [] }
  if (!rCommand) return { status: 'runtime-unavailable', files: [] }
  const checked = files.map((file) => {
    const escaped = file.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    const result = run(rCommand, ['-e', `parse(file='${escaped}')`])
    return {
      file,
      ok: result.status === 0,
      error: result.status === 0 ? undefined : (result.stderr || result.stdout).trim()
    }
  })
  return {
    status: checked.every((item) => item.ok) ? 'passed' : 'failed',
    files: checked
  }
}

const notebookCheck = (files) => {
  if (files.length === 0) return { status: 'not-applicable', files: [] }
  const checked = files.map((file) => {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      return {
        file,
        ok: Array.isArray(parsed.cells),
        error: Array.isArray(parsed.cells) ? undefined : 'notebook has no cells array'
      }
    } catch (error) {
      return { file, ok: false, error: String(error) }
    }
  })
  return {
    status: checked.every((item) => item.ok) ? 'passed' : 'failed',
    files: checked
  }
}

const dependencyProbe = (pythonImports) => {
  const imports = [...new Set(pythonImports ?? [])].filter(Boolean)
  if (imports.length === 0) return { status: 'not-declared', imports: [], missing: [] }
  if (!pythonCommand) return { status: 'runtime-unavailable', imports, missing: imports }
  const script = [
    'import importlib.util, json, sys',
    'names = json.loads(sys.argv[1])',
    'result = {}',
    'for name in names:',
    '    try:',
    '        result[name] = importlib.util.find_spec(name) is not None',
    '    except Exception:',
    '        result[name] = False',
    'print(json.dumps(result))'
  ].join('\n')
  const result = run(pythonCommand, ['-c', script, JSON.stringify(imports)])
  if (result.status !== 0 || !result.stdout.trim()) {
    return {
      status: 'probe-error',
      imports,
      missing: [],
      error: (result.stderr || result.stdout || 'dependency probe failed').trim()
    }
  }
  try {
    const availability = JSON.parse(result.stdout)
    const missing = imports.filter((name) => availability[name] !== true)
    return { status: missing.length === 0 ? 'available' : 'missing', imports, missing }
  } catch (error) {
    return { status: 'probe-error', imports, missing: [], error: String(error) }
  }
}

const classify = ({ codeFiles, syntax, dependencies, declaredWorkflow, evidence }) => {
  if (codeFiles.length === 0) {
    if (declaredWorkflow.workflowPassed) return evidence.exists ? 'workflow-verified' : 'unverified'
    return 'reference-only'
  }
  if (
    codeFiles.some((file) => path.extname(file.relative).toLowerCase() === '.r') &&
    syntax.r.status === 'runtime-unavailable'
  ) {
    return 'r-runtime-unavailable'
  }
  if (
    [syntax.python, syntax.node, syntax.bash, syntax.notebook].some(
      (item) => item.status === 'failed' || item.status === 'probe-error'
    )
  ) {
    return 'unverified'
  }
  if (declaredWorkflow.workflowPassed && evidence.exists) return 'workflow-verified'
  if (dependencies.status === 'missing') return 'dependency-blocked'
  return 'syntax-ok'
}

const summarize = (records) => {
  const byLevel = {}
  for (const record of records) {
    byLevel[record.classification] = (byLevel[record.classification] ?? 0) + 1
  }
  const count = (predicate) => records.filter(predicate).length
  return {
    skills: records.length,
    byLevel,
    withCode: count((record) => record.assets.codeFiles.length > 0),
    withoutCode: count((record) => record.assets.codeFiles.length === 0),
    withDeclaredInputs: count((record) => record.contract.inputs.declared),
    withDeclaredOutputs: count((record) => record.contract.outputs.declared),
    withBothIoDeclared: count(
      (record) => record.contract.inputs.declared && record.contract.outputs.declared
    ),
    withNeitherIoDeclared: count(
      (record) => !record.contract.inputs.declared && !record.contract.outputs.declared
    ),
    withReferencedAssets: count((record) => record.assets.referencedAssets.length > 0),
    withMissingReferencedAssets: count(
      (record) => record.assets.missingReferencedAssets.length > 0
    ),
    missingReferencedAssets: records.reduce(
      (total, record) => total + record.assets.missingReferencedAssets.length,
      0
    ),
    withPlaceholderScriptPaths: count((record) => record.assets.placeholderScriptPaths.length > 0),
    placeholderScriptPaths: records.reduce(
      (total, record) => total + record.assets.placeholderScriptPaths.length,
      0
    ),
    withUnbundledDataPaths: count((record) => record.assets.unbundledDataPaths.length > 0),
    unbundledDataPaths: records.reduce(
      (total, record) => total + record.assets.unbundledDataPaths.length,
      0
    ),
    workflowVerified: count((record) => record.classification === 'workflow-verified'),
    declaredWorkflowVerified: count(
      (record) => record.declaredVerification.workflowPassed === true
    ),
    declaredWorkflowEvidenceMissing: count(
      (record) => record.declaredVerification.workflowPassed === true && !record.evidence.exists
    ),
    syntaxOk: count((record) => record.classification === 'syntax-ok'),
    referenceOnly: count((record) => record.classification === 'reference-only'),
    dependencyBlocked: count((record) => record.classification === 'dependency-blocked'),
    rRuntimeUnavailable: count((record) => record.classification === 'r-runtime-unavailable'),
    unverified: count((record) => record.classification === 'unverified'),
    executionReady: count(
      (record) =>
        record.classification === 'workflow-verified' || record.classification === 'syntax-ok'
    )
  }
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
if (!Array.isArray(manifest.skills) || manifest.skills.length === 0) {
  throw new Error('resources/skills/manifest.json contains no Skills.')
}

const selectedSkills = onlyId
  ? manifest.skills.filter((skill) => skill.id === onlyId)
  : manifest.skills
if (onlyId && selectedSkills.length === 0) throw new Error(`Unknown Skill id: ${onlyId}`)
if (checkOnly && onlyId) throw new Error('--check cannot be combined with --only.')

if (!checkOnly) mkdirSync(evidenceSkillsRoot, { recursive: true })
const temporaryRoot = path.join(os.tmpdir(), `soma-skill-verify-${process.pid}`)
if (!checkOnly) mkdirSync(temporaryRoot, { recursive: true })

const environment = {
  platform: process.platform,
  release: os.release(),
  node: process.version,
  python: pythonCommand ? run(pythonCommand, ['--version']).stdout.trim() : 'unavailable',
  r: rCommand ? run(rCommand, ['--version']).stdout.trim() : 'unavailable',
  bash: bashCommand ? 'available' : 'unavailable'
}

const records = []
const staleEvidence = []

for (const skill of selectedSkills) {
  const skillDirectory = path.join(skillsRoot, skill.id)
  const skillPath = path.join(skillDirectory, 'SKILL.md')
  const provenancePath = path.join(skillDirectory, 'PROVENANCE.json')
  const files = existsSync(skillDirectory) ? walkFiles(skillDirectory) : []
  const currentHash = packageHash(files)
  const recordPath = path.join(evidenceSkillsRoot, `${skill.id}.json`)

  if (checkOnly) {
    if (!existsSync(recordPath)) {
      staleEvidence.push(`${skill.id}: missing evidence`)
    } else if (JSON.parse(readFileSync(recordPath, 'utf8')).packageSha256 !== currentHash) {
      staleEvidence.push(`${skill.id}: package changed since evidence was written`)
    }
    continue
  }

  const text = existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : ''
  const frontmatter = frontmatterOf(text)
  let provenance
  try {
    provenance = existsSync(provenancePath)
      ? JSON.parse(readFileSync(provenancePath, 'utf8'))
      : undefined
  } catch {
    provenance = undefined
  }
  const verification = provenance?.verification ?? {}
  const evidenceRelativePath = verification.evidencePath
  const evidenceAbsolutePath = evidenceRelativePath
    ? path.resolve(root, evidenceRelativePath)
    : undefined

  const codeFiles = files.filter((file) =>
    codeExtensions.has(path.extname(file.relative).toLowerCase())
  )
  const byRuntime = (runtime) =>
    codeFiles
      .filter((file) => codeExtensions.get(path.extname(file.relative).toLowerCase()) === runtime)
      .map((file) => file.absolute)

  const pythonFiles = byRuntime('python')
  const rFiles = byRuntime('r')
  const nodeFiles = byRuntime('node')
  const bashFiles = byRuntime('bash')
  const notebookFiles = byRuntime('notebook')
  const syntax = {
    python: pythonCompileCheck(pythonFiles, path.join(temporaryRoot, skill.id, 'pycache')),
    r: rParseCheck(rFiles),
    node: nodeCheck(nodeFiles),
    bash: bashCheck(bashFiles),
    notebook: notebookCheck(notebookFiles)
  }
  const dependencies = dependencyProbe(provenance?.dependencies?.pythonImports)
  const inputs = declaredIo(frontmatter, 'inputs')
  const outputs = declaredIo(frontmatter, 'outputs')
  const referencedAssets = extractReferencedAssets(text)
  const missingReferencedPaths = referencedAssets.filter(
    (asset) => !existsSync(path.join(skillDirectory, asset)) && !existsSync(path.join(root, asset))
  )
  // Keep command-example scripts and runtime data paths auditable without presenting them as
  // broken package assets. Only paths that the Skill is expected to ship remain failures.
  const { missingReferencedAssets, placeholderScriptPaths, unbundledDataPaths } =
    classifyMissingReferences({ missingReferencedPaths, sourceText: text })
  const declaredWorkflow = {
    smokeTest: scalarField(frontmatter, 'smoke_test'),
    workflowSmoke: scalarField(frontmatter, 'workflow_smoke'),
    workflowPassed: verification.workflowPassed === true,
    level: verification.level ?? verification.executionStatus,
    evidencePath: evidenceRelativePath
  }
  const evidence = {
    exists: evidenceAbsolutePath ? existsSync(evidenceAbsolutePath) : false
  }
  const classification = classify({
    codeFiles,
    syntax,
    dependencies,
    declaredWorkflow,
    evidence
  })

  const reasons = []
  if (!existsSync(skillPath)) reasons.push('missing SKILL.md')
  if (!provenance) reasons.push('missing PROVENANCE.json')
  if (!inputs.declared && !outputs.declared) reasons.push('inputs and outputs not declared')
  if (missingReferencedAssets.length > 0) {
    reasons.push(`${missingReferencedAssets.length} referenced bundled asset(s) do not exist`)
  }
  if (dependencies.status === 'missing') {
    reasons.push(`missing Python dependencies: ${dependencies.missing.join(', ')}`)
  }
  if (syntax.r.status === 'runtime-unavailable') reasons.push('R runtime unavailable')
  if (declaredWorkflow.workflowPassed && !evidence.exists) {
    reasons.push('declared workflow-verified but evidencePath does not exist')
  }

  const record = {
    schemaVersion: 2,
    skillId: skill.id,
    checkedAt: new Date().toISOString(),
    packageSha256: currentHash,
    source: {
      skillMdSha256: existsSync(skillPath) ? sha256(readFileSync(skillPath)) : undefined,
      provenanceSha256: existsSync(provenancePath)
        ? sha256(readFileSync(provenancePath))
        : undefined,
      fileCount: files.length
    },
    assets: {
      hasSkillMd: existsSync(skillPath),
      hasProvenance: Boolean(provenance),
      scriptsDirectory: existsSync(path.join(skillDirectory, 'scripts')),
      codeFiles: codeFiles.map((file) => ({
        path: normalize(file.relative),
        runtime: codeExtensions.get(path.extname(file.relative).toLowerCase()),
        bytes: statSync(file.absolute).size
      })),
      referencedAssets,
      missingReferencedAssets,
      placeholderScriptPaths,
      unbundledDataPaths
    },
    contract: {
      phase: scalarField(frontmatter, 'phase'),
      runtime: scalarField(frontmatter, 'runtime'),
      inputs,
      outputs,
      declaredPythonImports: provenance?.dependencies?.pythonImports ?? []
    },
    declaredVerification: {
      level: declaredWorkflow.level,
      workflowPassed: declaredWorkflow.workflowPassed,
      workflowSmoke: declaredWorkflow.workflowSmoke,
      evidencePath: declaredWorkflow.evidencePath
    },
    evidence,
    checks: { syntax, dependencies },
    classification,
    reasons
  }

  records.push(record)
  mkdirSync(path.dirname(recordPath), { recursive: true })
  writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
}

if (!checkOnly) rmSync(temporaryRoot, { recursive: true, force: true })

if (checkOnly) {
  if (staleEvidence.length > 0) {
    console.error(`Skill inventory evidence is stale (${staleEvidence.length} issue(s)):`)
    for (const issue of staleEvidence.slice(0, 40)) console.error(`- ${issue}`)
    process.exitCode = 1
  } else {
    console.log(`Skill inventory evidence is current: ${selectedSkills.length} Skills.`)
  }
} else {
  records.sort((left, right) => left.skillId.localeCompare(right.skillId))
  const summary = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    scope: onlyId ? { onlyId } : { allSkills: true },
    environment,
    totals: summarize(records),
    limitations: [
      'Syntax and dependency checks do not execute scientific workflows.',
      'workflow-verified requires a declared end-to-end run and an existing evidencePath.',
      'A missing Python dependency is recorded as dependency-blocked, not as a failed method.',
      'Script paths explicitly documented as placeholders are recorded separately from missing assets.',
      'data/ and similar paths are runtime inputs or outputs and are not expected to ship with the Skill package.'
    ]
  }
  mkdirSync(evidenceRoot, { recursive: true })
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify(summary, null, 2))
}
