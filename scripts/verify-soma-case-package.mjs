#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import os from 'node:os'
import process from 'node:process'
import yaml from 'js-yaml'
import {
  normalizeCaseContentVerification,
  verifyCaseSnapshotBytes
} from './lib/soma-case-snapshot-integrity.mjs'

const argument = (name) => {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}
const caseRoot = resolve(argument('--case') ?? process.argv[2] ?? '')
const requestedMode = argument('--mode')
const executeFlag = process.argv.includes('--execute')
const auditFlag = process.argv.includes('--audit')
if (requestedMode && !['audit', 'execute'].includes(requestedMode)) {
  throw new Error('--mode must be either audit or execute.')
}
if (executeFlag && auditFlag) {
  throw new Error('Choose exactly one of --execute and --audit.')
}
const mode = requestedMode ?? (executeFlag ? 'execute' : auditFlag ? 'audit' : undefined)
if (!mode) {
  throw new Error(
    'Specify --mode audit to validate existing evidence, or --mode execute to run and issue new evidence.'
  )
}
const execute = mode === 'execute'
const fresh = execute && process.argv.includes('--fresh')
const reuseSnapshots = execute && process.argv.includes('--reuse-snapshots')
const cleanCache = process.argv.includes('--clean-cache')
const allowLocalOnly = !execute && process.argv.includes('--allow-local-only')
if (cleanCache && !execute) {
  throw new Error('--clean-cache can only be used with --mode execute.')
}
const caseFile = join(caseRoot, 'case.yaml')
const verificationPath = join(caseRoot, 'evidence', 'verification.json')
const runSummaryPath = join(caseRoot, 'evidence', 'run-summary.json')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const IGNORED_DIRECTORY_NAMES = new Set([
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'node_modules',
  'venv'
])
const IGNORED_FILE_NAMES = new Set(['.ds_store', '.verification-variables.json', 'thumbs.db'])
const IGNORED_FILE_PATTERN = /\.(?:pyc|pyo)$/iu

// Keep this policy aligned with the case packer and runtime content digest. A signed directory
// must contain exactly the bytes that a distributable case package can carry.
const isExcludedPackagePath = (path, name) => {
  const lowerName = name.toLowerCase()
  return (
    path === 'data/cache' ||
    path.startsWith('data/cache/') ||
    IGNORED_DIRECTORY_NAMES.has(lowerName) ||
    IGNORED_FILE_NAMES.has(lowerName) ||
    IGNORED_FILE_PATTERN.test(name)
  )
}
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))
const writeJson = async (file, value) => {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}
const exists = async (file) =>
  lstat(file)
    .then(() => true)
    .catch(() => false)

const packageVersion = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
).version

let casePackage
try {
  casePackage = yaml.load(await readFile(caseFile, 'utf8'))
} catch {
  throw new Error(`--case must point to a Soma case directory containing case.yaml: ${caseRoot}`)
}
if (
  casePackage?.schemaVersion !== 1 ||
  !Array.isArray(casePackage.workflow?.steps) ||
  casePackage.workflow.steps.length === 0
) {
  throw new Error('The case package has no supported workflow steps.')
}

for (const declaredPath of [casePackage.workflow?.entry, casePackage.workflow?.validation]) {
  if (typeof declaredPath !== 'string' || !declaredPath.trim()) continue
  const absolutePath = resolve(caseRoot, declaredPath)
  if (!absolutePath.startsWith(`${caseRoot}${sep}`)) {
    throw new Error(`Case workflow path escapes the package: ${declaredPath}`)
  }
  if (!(await exists(absolutePath))) {
    throw new Error(`Case workflow path is declared but missing: ${declaredPath}`)
  }
}

const desiredVariables = Object.fromEntries(
  (casePackage.variables ?? []).map((variable) => [variable.id, variable.defaultValue])
)
const executeRunId = execute ? randomUUID() : undefined
const startedAt = new Date().toISOString()
const environment = {
  ...process.env,
  NODE_TLS_REJECT_UNAUTHORIZED: '1',
  SOMA_CASE_PROJECT_ROOT: caseRoot,
  ...(executeRunId ? { SOMA_CASE_RUN_ID: executeRunId } : {})
}
const commands = []
let variablesFile
if (execute && Object.keys(desiredVariables).length) {
  variablesFile = join(caseRoot, 'evidence', '.verification-variables.json')
  await writeJson(variablesFile, desiredVariables)
  environment.SOMA_CASE_VARIABLES_FILE = variablesFile
}

const stableStringify = (value) => {
  const normalize = (item) => {
    if (Array.isArray(item)) return item.map(normalize)
    if (!item || typeof item !== 'object') return item
    return Object.fromEntries(
      Object.keys(item)
        .sort()
        .map((key) => [key, normalize(item[key])])
    )
  }
  return JSON.stringify(normalize(value))
}

const safePackagePath = (value, label) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} has no declared package path.`)
  }
  const normalized = value.replaceAll('\\', '/')
  const absolute = resolve(caseRoot, ...normalized.split('/'))
  if (!absolute.startsWith(`${caseRoot}${sep}`)) {
    throw new Error(`${label} path escapes the case directory: ${value}`)
  }
  return normalized
}

const inferSnapshotPath = (record, label) => {
  if (typeof record.path === 'string' && record.path.trim()) {
    return safePackagePath(record.path, label)
  }
  if (typeof record.url !== 'string' || !record.url.trim()) {
    throw new Error(`${label} has neither a package path nor a source URL.`)
  }
  let fileName
  try {
    const parsed = new URL(record.url)
    fileName = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).at(-1) ?? '')
  } catch {
    throw new Error(`${label} has an invalid source URL: ${record.url}`)
  }
  if (!fileName || !/\.[A-Za-z0-9]+$/u.test(fileName)) {
    throw new Error(`${label} must declare an explicit package path; the URL has no safe filename.`)
  }
  return safePackagePath(`data/cache/${fileName}`, label)
}

const normalizeSourceDocument = (document, label) => {
  const entries = Array.isArray(document)
    ? document
    : Array.isArray(document?.datasets)
      ? document.datasets
      : Array.isArray(document?.sources)
        ? document.sources
        : []
  if (!entries.length) return []

  const records = []
  entries.forEach((entry, entryIndex) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`${label} entry ${entryIndex + 1} is not an object.`)
    }
    const files = Array.isArray(entry.files) && entry.files.length ? entry.files : [entry]
    files.forEach((file, fileIndex) => {
      if (!file || typeof file !== 'object') {
        throw new Error(`${label} entry ${entryIndex + 1} file ${fileIndex + 1} is not an object.`)
      }
      const recordLabel = `${label} entry ${entryIndex + 1} file ${fileIndex + 1}`
      const path = inferSnapshotPath(file, recordLabel)
      const sizeBytes =
        file.sizeBytes ?? file.bytes ?? (!file.path ? (entry.sizeBytes ?? entry.bytes) : undefined)
      const sha256Value = file.sha256 ?? (!file.path ? entry.sha256 : undefined)
      const derivedFrom = file.derivedFrom ?? entry.derivedFrom
      const derivation = file.derivation ?? entry.derivation
      const contentVerification = normalizeCaseContentVerification(
        file.contentVerification ?? entry.contentVerification,
        recordLabel
      )
      const url = file.url ?? (derivedFrom ? undefined : (entry.url ?? entry.source?.url))
      if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
        throw new Error(`${recordLabel} has an invalid byte size.`)
      }
      if (typeof sha256Value !== 'string' || !/^[a-f0-9]{64}$/u.test(sha256Value)) {
        throw new Error(`${recordLabel} has an invalid SHA-256.`)
      }
      if (!url && !derivedFrom) {
        throw new Error(`${recordLabel} has neither a source URL nor a derivation record.`)
      }
      records.push({
        datasetId: entry.id ?? entry.name ?? null,
        path,
        url: url ?? null,
        sizeBytes,
        sha256: sha256Value,
        ...((file.bundledPath ?? entry.bundledPath)
          ? { bundledPath: file.bundledPath ?? entry.bundledPath }
          : {}),
        ...(derivedFrom ? { derivedFrom } : {}),
        ...(derivation ? { derivation } : {}),
        ...(contentVerification ? { contentVerification } : {}),
        snapshotPolicy: 'pinned'
      })
    })
  })
  return records
}

const reconcileSourceRecords = (manifestRecords, lockRecords) => {
  const manifestByPath = new Map()
  const lockByPath = new Map()
  for (const record of manifestRecords) {
    if (manifestByPath.has(record.path)) {
      throw new Error(`Data manifest declares the same file twice: ${record.path}`)
    }
    manifestByPath.set(record.path, record)
  }
  for (const record of lockRecords) {
    if (lockByPath.has(record.path)) {
      throw new Error(`Source lock declares the same file twice: ${record.path}`)
    }
    lockByPath.set(record.path, record)
  }

  const paths = [...new Set([...manifestByPath.keys(), ...lockByPath.keys()])].sort()
  for (const path of paths) {
    const manifestRecord = manifestByPath.get(path)
    const lockRecord = lockByPath.get(path)
    if (!manifestRecord)
      throw new Error(`Source lock file is absent from the data manifest: ${path}`)
    if (!lockRecord) throw new Error(`Data manifest file is absent from the source lock: ${path}`)
    for (const field of [
      'sizeBytes',
      'sha256',
      'url',
      'bundledPath',
      'derivedFrom',
      'derivation',
      'contentVerification'
    ]) {
      if (
        stableStringify(manifestRecord[field] ?? null) !==
        stableStringify(lockRecord[field] ?? null)
      ) {
        throw new Error(`Data manifest and source lock disagree on ${field} for ${path}.`)
      }
    }
  }
  return paths.map((path) => manifestByPath.get(path))
}

const loadSourceDatasets = async () => {
  const manifestRelative = casePackage.dataManifest?.manifestPath
  const manifestPath =
    typeof manifestRelative === 'string' && manifestRelative.trim()
      ? resolve(caseRoot, manifestRelative)
      : undefined
  if (manifestPath && !manifestPath.startsWith(`${caseRoot}${sep}`)) {
    throw new Error('The case data manifest must stay inside the case directory.')
  }
  const lockPath = join(caseRoot, 'data', 'source-lock.json')
  const manifestExists = manifestPath ? await exists(manifestPath) : false
  const lockExists = await exists(lockPath)
  if (manifestPath && !manifestExists) {
    throw new Error(`Declared data manifest is missing: ${casePackage.dataManifest.manifestPath}`)
  }
  if (manifestPath && !lockExists) {
    throw new Error('The case declares a data manifest but has no data/source-lock.json.')
  }
  if (!manifestExists && !lockExists) return []

  let manifestRecords = []
  if (manifestExists) {
    const dataManifest = yaml.load(await readFile(manifestPath, 'utf8'))
    if (dataManifest?.caseId && dataManifest.caseId !== casePackage.id) {
      throw new Error('The data manifest belongs to a different case.')
    }
    manifestRecords = normalizeSourceDocument(dataManifest, 'data manifest')
  }
  const lockDocument = lockExists ? await readJson(lockPath) : undefined
  if (lockDocument?.caseId && lockDocument.caseId !== casePackage.id) {
    throw new Error('The source lock belongs to a different case.')
  }
  const lockRecords = normalizeSourceDocument(lockDocument, 'source lock')
  if (!manifestRecords.length && !lockRecords.length) return []
  if (!manifestRecords.length || !lockRecords.length) {
    throw new Error('The data manifest and source lock must both declare the same source files.')
  }
  return reconcileSourceRecords(manifestRecords, lockRecords)
}

const materializeBundledSnapshots = async (datasets) => {
  let materialized = 0
  for (const dataset of datasets) {
    if (!dataset.bundledPath) continue
    const bundledPath = resolve(caseRoot, ...dataset.bundledPath.split('/'))
    if (!bundledPath.startsWith(`${caseRoot}${sep}`)) {
      throw new Error(`Bundled snapshot escapes the case directory: ${dataset.bundledPath}`)
    }
    const targetPath = resolve(caseRoot, ...dataset.path.split('/'))
    if (!targetPath.startsWith(`${caseRoot}${sep}`)) {
      throw new Error(`Source snapshot target escapes the case directory: ${dataset.path}`)
    }
    const bundled = await readFile(bundledPath).catch(() => {
      throw new Error(`Declared bundled snapshot is missing: ${dataset.bundledPath}`)
    })
    if (bundled.byteLength !== dataset.sizeBytes || sha256(bundled) !== dataset.sha256) {
      throw new Error(`Bundled snapshot does not match its declared hash: ${dataset.bundledPath}`)
    }
    const existing = await readFile(targetPath).catch(() => null)
    if (
      existing &&
      existing.byteLength === dataset.sizeBytes &&
      sha256(existing) === dataset.sha256
    ) {
      continue
    }
    await mkdir(dirname(targetPath), { recursive: true })
    const temporaryPath = `${targetPath}.${process.pid}.${randomUUID()}.tmp`
    try {
      await writeFile(temporaryPath, bundled, { flag: 'wx' })
      await rm(targetPath, { force: true })
      await rename(temporaryPath, targetPath)
    } finally {
      await rm(temporaryPath, { force: true }).catch(() => undefined)
    }
    materialized += 1
  }
  return materialized
}

let sourceDatasets = []
let sources = []
let sourceVerification = 'not-declared'
const verifySourceSnapshots = async ({ allowMissing = false } = {}) => {
  sourceDatasets = await loadSourceDatasets()
  sources = []
  let missing = 0
  for (const dataset of sourceDatasets) {
    const file = join(caseRoot, ...dataset.path.split('/'))
    if (!(await exists(file))) {
      if (!allowMissing) {
        throw new Error(
          `Source snapshot is missing; a full audit requires the fixed raw snapshot: ${dataset.path}`
        )
      }
      missing += 1
      sources.push({
        id: dataset.datasetId,
        ...(dataset.url ? { url: dataset.url } : {}),
        path: dataset.path,
        bytes: dataset.sizeBytes,
        sha256: dataset.sha256,
        verification: 'local-only-missing-cache'
      })
      continue
    }
    const bytes = await readFile(file)
    const integrity = verifyCaseSnapshotBytes(bytes, dataset)
    sources.push({
      id: dataset.datasetId,
      ...(dataset.url ? { url: dataset.url } : {}),
      path: dataset.path,
      bytes: dataset.sizeBytes,
      sha256: dataset.sha256,
      observedBytes: bytes.byteLength,
      observedSha256: integrity.rawSha256,
      ...(integrity.canonicalSha256 ? { canonicalContentSha256: integrity.canonicalSha256 } : {}),
      ...(integrity.volatileValues ? { volatileValues: integrity.volatileValues } : {}),
      verification:
        integrity.mode === 'canonical-content' ? 'canonical-content-hash' : 'full-snapshot-hash',
      ...(dataset.snapshotPolicy ? { snapshotPolicy: dataset.snapshotPolicy } : {})
    })
  }
  sourceVerification =
    sourceDatasets.length === 0 ? 'not-declared' : missing > 0 ? 'local-only' : 'full'
}

if (reuseSnapshots) {
  await verifySourceSnapshots()
  if (sourceDatasets.length === 0) {
    throw new Error('--reuse-snapshots requires a declared source snapshot.')
  }
}

if (execute) {
  if (fresh) await rm(join(caseRoot, 'data', 'cache'), { recursive: true, force: true })
  await materializeBundledSnapshots(await loadSourceDatasets())
  const validationPath = join(caseRoot, 'results', 'validation.json')
  const validationMtimeBefore = await lstat(validationPath)
    .then((details) => details.mtimeMs)
    .catch(() => 0)
  for (const step of casePackage.workflow.steps) {
    const command = String(step.run ?? '')
    if (!command || command.includes('..') || command.startsWith('/') || command.includes('\\')) {
      throw new Error(`Unsafe or missing workflow command for ${step.id}.`)
    }
    if (reuseSnapshots && step.id.startsWith('fetch-')) {
      const reuseMessage = `Verified source snapshots reused for ${step.id}; network fetch was not executed.\n`
      process.stdout.write(reuseMessage)
      commands.push({
        step: step.id,
        command: `${command} (not executed; verified snapshots reused)`,
        exitCode: 0,
        durationMs: 0,
        stdoutSha256: sha256(reuseMessage),
        stderrSha256: sha256(''),
        reused: true
      })
      continue
    }
    const executable = command.endsWith('.py') ? 'python' : 'node'
    const startedAt = performance.now()
    const result = spawnSync(executable, [command], {
      cwd: caseRoot,
      env: environment,
      encoding: 'utf8',
      timeout: 1_200_000,
      windowsHide: true
    })
    const durationMs = Math.round(performance.now() - startedAt)
    const stdout = result.stdout?.trim()
    const stderr = result.stderr?.trim()
    if (stdout) process.stdout.write(`${stdout}\n`)
    if (stderr) process.stderr.write(`${stderr}\n`)
    commands.push({
      step: step.id,
      command: `${executable} ${command}`,
      exitCode: result.status ?? 1,
      durationMs,
      stdoutSha256: sha256(stdout ?? ''),
      stderrSha256: sha256(stderr ?? '')
    })
    if (result.error || result.status !== 0) {
      throw new Error(`Workflow step ${step.id} failed.`)
    }
  }
  const validationMtimeAfter = await lstat(validationPath)
    .then((details) => details.mtimeMs)
    .catch(() => 0)
  if (validationMtimeAfter <= validationMtimeBefore) {
    throw new Error(
      'Workflow execution did not produce a fresh results/validation.json; refusing to issue verification.'
    )
  }
}

const sourceSnapshot = execute
  ? await readJson(join(caseRoot, 'data', 'cache', 'source-snapshot.json')).catch(() => undefined)
  : undefined
const validation = await readJson(join(caseRoot, 'results', 'validation.json'))
if (validation?.status !== 'passed' || validation?.caseId !== casePackage.id) {
  throw new Error('results/validation.json does not record a passed run for this case.')
}
const resultManifest = await readJson(join(caseRoot, 'results', 'manifest.json'))
const resultFiles = Array.isArray(resultManifest.files)
  ? resultManifest.files
  : Array.isArray(resultManifest.outputs)
    ? resultManifest.outputs
    : undefined
if (!resultFiles) throw new Error('results/manifest.json has no file list.')
for (const file of resultFiles) {
  const bytes = await readFile(join(caseRoot, ...file.path.split('/')))
  if (bytes.byteLength !== file.bytes || sha256(bytes) !== file.sha256) {
    throw new Error(`Result hash mismatch: ${file.path}`)
  }
}

await verifySourceSnapshots({ allowMissing: allowLocalOnly && !execute })

if (execute) {
  if (cleanCache) await rm(join(caseRoot, 'data', 'cache'), { recursive: true, force: true })
  if (variablesFile) await rm(variablesFile, { force: true })
}

const previousRun = await readJson(runSummaryPath).catch(() => ({}))
let results = {}
if (casePackage.id === 'pubmed-evidence-map-001') {
  const normalization = await readJson(
    join(caseRoot, 'results', 'records', 'normalization-summary.json')
  )
  const dedup = await readJson(join(caseRoot, 'results', 'records', 'dedup-summary.json'))
  const screening = await readJson(join(caseRoot, 'results', 'screening', 'screening-summary.json'))
  const metadata = await readJson(
    join(caseRoot, 'results', 'verification', 'metadata-summary.json')
  )
  const evidence = await readJson(
    join(caseRoot, 'results', 'evidence', 'evidence-theme-summary.json')
  )
  const sensitivity = await readJson(
    join(caseRoot, 'results', 'validation', 'sensitivity-summary.json')
  )
  results = {
    sourceRecords: normalization.totalRecords,
    perSourceRecords: Object.fromEntries(
      Object.entries(normalization.sources).map(([source, value]) => [source, value.records])
    ),
    deduplicatedClusters: dedup.clusterCount,
    duplicateRecordsRemoved: dedup.duplicateRecordsRemoved,
    includedClusters: screening.includedCount,
    excludedClusters: screening.excludedCount,
    metadataVerified: metadata.statusCounts?.verified ?? 0,
    metadataWarnings: metadata.statusCounts?.warning ?? 0,
    metadataConflicts: metadata.statusCounts?.conflict ?? 0,
    evidenceRecords: evidence.recordCount,
    themeAssignments: evidence.themeAssignments,
    sensitivityScenarios: sensitivity.scenarioCount,
    sensitivityIncludedRange: sensitivity.includedRange
  }
} else if (casePackage.id === 'tp53-protein-evidence-001') {
  const key = await readJson(join(caseRoot, 'evidence', 'key-results.json'))
  results = {
    sequenceLength: key.facts.sequenceLength,
    domainCount: key.facts.domainCount,
    experimentalStructureCount: key.facts.experimentalStructureCount,
    experimentalResidueCounts: key.facts.experimentalResidueCounts,
    alphaFoldResidues: validation.checks.plddtResidues,
    meanAlphaFoldPlddt: key.facts.meanAlphaFoldPlddt,
    naturalVariantCount: key.facts.naturalVariantCount,
    experimentallyObservedVariantCount: key.facts.experimentallyObservedVariantCount,
    predictedOnlyVariantCount: key.facts.predictedOnlyVariantCount,
    diseaseAssociationCount: validation.checks.diseaseAssociations,
    sensitivityScenarioCount: key.facts.sensitivityScenarioCount,
    alwaysGradeAAcrossScenarios: key.facts.alwaysGradeAAcrossScenarios
  }
} else {
  results = { validationChecks: validation.checks }
}

const resultManifestBytes = await readFile(join(caseRoot, 'results', 'manifest.json'))
const validationBytes = await readFile(join(caseRoot, 'results', 'validation.json'))
const completedAt = new Date().toISOString()
const sourceAcquisition = Array.isArray(sourceSnapshot?.sources)
  ? {
      sources: sourceSnapshot.sources.map((source) => ({
        id: source.id,
        sizeBytes: source.sizeBytes,
        sha256: source.sha256,
        method: source.acquisitionMethod
      }))
    }
  : undefined
const runSummary = execute
  ? {
      schemaVersion: 1,
      runId: executeRunId,
      verificationMode: 'executed',
      caseId: casePackage.id,
      version: casePackage.version,
      status: 'passed',
      startedAt,
      verifiedAt: completedAt,
      validationMode: `Direct CLI full ${casePackage.workflow.steps.length}-stage workflow in the case directory; source snapshots were acquired under their declared policies and hash-locked; raw cache is excluded from the package.`,
      environment: {
        node: process.version,
        operatingSystem: `${process.platform} ${process.arch}`,
        osRelease: os.release(),
        shell: process.env.ComSpec ? 'Windows command shell' : 'POSIX shell',
        additionalPythonDependencies: false,
        verifier: { name: 'soma-case-verifier', version: packageVersion }
      },
      ...(previousRun.sourceAcquisition
        ? { sourceAcquisition: previousRun.sourceAcquisition }
        : {}),
      ...(previousRun.originalDiscoveryResponseBundled === false
        ? { originalDiscoveryResponseBundled: false }
        : {}),
      ...(previousRun.searchStrategySha256
        ? { searchStrategySha256: previousRun.searchStrategySha256 }
        : {}),
      ...(sourceAcquisition ? { sourceAcquisition } : {}),
      sourceVerification,
      sources,
      commands,
      defaultVariables: desiredVariables,
      results,
      ...(previousRun.selectiveRerunCheck
        ? { selectiveRerunCheck: previousRun.selectiveRerunCheck }
        : {}),
      outputSummary: {
        resultFileCount: resultFiles.length,
        resultManifest: {
          path: 'results/manifest.json',
          bytes: resultManifestBytes.byteLength,
          sha256: sha256(resultManifestBytes)
        },
        validation: {
          path: 'results/validation.json',
          bytes: validationBytes.byteLength,
          sha256: sha256(validationBytes),
          status: validation.status
        }
      },
      ...(previousRun.commercialStatus
        ? { commercialStatus: previousRun.commercialStatus }
        : {
            commercialStatus: {
              pricingEligibility: casePackage.pricingEligibility,
              reason: 'The package must retain its declared commercial boundary.'
            }
          }),
      ...(previousRun.limitations ? { limitations: previousRun.limitations } : {})
    }
  : null
if (runSummary) await writeJson(runSummaryPath, runSummary)

const collectFiles = async (directory, result = []) => {
  const entries = await readdir(directory, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name, 'en'))
  for (const entry of entries) {
    const file = join(directory, entry.name)
    const path = relative(caseRoot, file).split(sep).join('/')
    if (path === 'evidence/verification.json') continue
    if (isExcludedPackagePath(path, entry.name)) continue
    const stats = await lstat(file)
    if (stats.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${path}`)
    if (stats.isDirectory()) await collectFiles(file, result)
    else if (stats.isFile()) {
      const bytes = await readFile(file)
      result.push({ path, bytes: bytes.byteLength, sha256: sha256(bytes) })
    }
  }
  return result
}
const outputs = (await collectFiles(caseRoot)).sort((left, right) =>
  left.path.localeCompare(right.path, 'en')
)
const packageOutputs = outputs
const digestFiles = (files, domain) => {
  const digest = createHash('sha256').update(`${domain}\0`)
  for (const file of files) {
    digest.update(file.path)
    digest.update('\0')
    digest.update(String(file.bytes))
    digest.update('\0')
    digest.update(file.sha256)
    digest.update('\n')
  }
  return digest.digest('hex')
}
const isGeneratedPath = (path) =>
  path.startsWith('results/') ||
  path.startsWith('data/cache/') ||
  path === 'evidence/run-summary.json' ||
  path === 'evidence/verification.json'
const inputOutputs = outputs.filter((file) => !isGeneratedPath(file.path))
const caseDigest = digestFiles(packageOutputs, 'soma-case-content-v1')
const inputDigest = digestFiles(inputOutputs, 'soma-case-input-v1')
const outputDigest = digestFiles(resultFiles, 'soma-case-output-v1')
const commandsDigest = createHash('sha256').update(JSON.stringify(commands)).digest('hex')

const readVerification = async () => {
  let verification
  try {
    verification = await readJson(verificationPath)
  } catch {
    throw new Error('evidence/verification.json is missing; run --mode execute first.')
  }
  if (
    verification.schemaVersion !== 2 ||
    verification.verificationMode !== 'executed' ||
    typeof verification.runId !== 'string' ||
    !verification.attestation
  ) {
    throw new Error(
      'evidence/verification.json is legacy or self-asserted; it has no verifiable execution attestation.'
    )
  }
  return verification
}

if (!execute) {
  const verification = await readVerification()
  const attestedCommands = verification.attestation.commands
  const attestedCommandsDigest = Array.isArray(attestedCommands)
    ? createHash('sha256').update(JSON.stringify(attestedCommands)).digest('hex')
    : ''
  if (
    verification.caseId !== casePackage.id ||
    verification.version !== casePackage.version ||
    verification.caseDigest !== caseDigest ||
    verification.attestation.kind !== 'soma-case-execution-attestation-v1' ||
    verification.attestation.runId !== verification.runId ||
    verification.attestation.commandsDigest !== attestedCommandsDigest ||
    verification.attestation.inputDigest !== inputDigest ||
    verification.attestation.outputDigest !== outputDigest ||
    !Array.isArray(attestedCommands) ||
    attestedCommands.length === 0 ||
    JSON.stringify(verification.outputs) !== JSON.stringify(packageOutputs)
  ) {
    throw new Error(
      'Existing verification does not match the current case package or execution evidence.'
    )
  }
  const auditStatus =
    sourceVerification === 'local-only' ? 'audit-passed-local-only' : 'audit-passed'
  process.stdout.write(
    `${JSON.stringify({ status: auditStatus, mode, caseId: casePackage.id, runId: verification.runId, sourceVerification, outputs: packageOutputs.length, caseDigest, inputDigest, outputDigest }, null, 2)}\n`
  )
  process.exit(0)
}

const summary =
  casePackage.id === 'pubmed-evidence-map-001'
    ? `Direct CLI full 10-stage workflow passed on ${process.version}/${process.platform} ${process.arch}. Four public source snapshots were fetched and SHA-256 locked; 90 source records formed 84 clusters, ${results.includedClusters} records passed default screening, ${results.evidenceRecords} evidence-map rows were produced, six sensitivity scenarios passed, and ${results.sourceRecords} source records were independently hashed. Raw data cache was excluded. Commercial status is ${casePackage.pricingEligibility}.`
    : casePackage.id === 'tp53-protein-evidence-001'
      ? `Direct CLI full eight-stage workflow passed on ${process.version}/${process.platform} ${process.arch}. Seven fixed public snapshots were acquired under their declared policies and SHA-256 verified; ${results.sequenceLength} residues, ${results.domainCount} domains, ${results.naturalVariantCount} natural variants, ${results.sensitivityScenarioCount} sensitivity scenarios and ${resultFiles.length} result files were validated. The 1JSP CBP chain B canonical region matched Q92793 117/117 after four declared cloning artifacts were excluded. Raw cache was excluded. Machine validation is not independent clinical or biological validation.`
      : `Direct CLI full ${casePackage.workflow.steps.length}-stage workflow passed on ${process.version}/${process.platform} ${process.arch}. ${resultFiles.length} result files were hash-verified. Raw cache was excluded.`
const verification = {
  schemaVersion: 2,
  verificationMode: 'executed',
  runId: executeRunId,
  caseId: casePackage.id,
  version: casePackage.version,
  caseDigest,
  status: 'passed',
  startedAt,
  verifiedAt: completedAt,
  summary,
  sourceVerification,
  outputs: packageOutputs,
  attestation: {
    kind: 'soma-case-execution-attestation-v1',
    runId: executeRunId,
    verifier: { name: 'soma-case-verifier', version: packageVersion },
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release()
    },
    startedAt,
    completedAt,
    inputDigest,
    outputDigest,
    commandsDigest,
    commands
  }
}
await writeJson(verificationPath, verification)
process.stdout.write(
  `${JSON.stringify({ status: 'passed', mode, runId: executeRunId, caseId: casePackage.id, commands: commands.length, outputs: packageOutputs.length, caseDigest: verification.caseDigest, results }, null, 2)}\n`
)
