/* eslint-disable @typescript-eslint/explicit-function-return-type */

import { access, lstat, readdir, readFile, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import asar from '@electron/asar'

import { forbiddenPackagedResourceReason, toPortablePath } from './packaged-resource-policy.mjs'

const verifyPackagedResources = async (resourcesPath) => {
  const resolvedRoot = await realpath(resolve(resourcesPath))
  const rootStat = await lstat(resolvedRoot)
  if (!rootStat.isDirectory()) {
    throw new Error(`Packaged resources root is not a directory: ${resolvedRoot}`)
  }

  let files = 0
  let bytes = 0
  const violations = []

  const visit = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const absolutePath = join(directory, entry.name)
      const relativePath = toPortablePath(absolutePath.slice(resolvedRoot.length + 1))
      if (entry.isSymbolicLink()) {
        violations.push({ path: relativePath, reason: 'symbolic link' })
        continue
      }
      if (entry.isDirectory()) {
        const reason = forbiddenPackagedResourceReason(relativePath)
        if (reason) violations.push({ path: relativePath, reason })
        await visit(absolutePath)
        continue
      }
      if (!entry.isFile()) {
        violations.push({ path: relativePath, reason: 'unsupported filesystem entry' })
        continue
      }
      const reason = forbiddenPackagedResourceReason(relativePath)
      if (reason) violations.push({ path: relativePath, reason })
      const fileStat = await lstat(absolutePath)
      files += 1
      bytes += fileStat.size
    }
  }

  await visit(resolvedRoot)
  violations.sort((left, right) => left.path.localeCompare(right.path))
  if (violations.length > 0) {
    const summary = violations
      .slice(0, 20)
      .map(({ path, reason }) => `${path} (${reason})`)
      .join('\n')
    const remainder =
      violations.length > 20 ? `\n...and ${violations.length - 20} more violations` : ''
    throw new Error(`Packaged resources contain forbidden files:\n${summary}${remainder}`)
  }

  return { root: resolvedRoot, files, bytes }
}

const exists = async (path) => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

// The bundled Specialist catalog is loaded from `app.asar.unpacked/resources/specialists`.
// A build that drops it silently falls back to "no catalog" and ships an app where a fresh
// install has zero Experts, so packaging must fail loudly instead.
const verifyBundledSpecialistCatalog = async (resourcesPath) => {
  // `resources/**` is unpacked from app.asar, so the catalog the runtime resolves lives in
  // app.asar.unpacked. Accept a plain resources tree as well, which is what source checks use.
  const candidates = [
    join(resolve(resourcesPath), 'app.asar.unpacked', 'resources', 'specialists'),
    join(resolve(resourcesPath), 'specialists')
  ]
  let root
  for (const candidate of candidates) {
    if (await exists(join(candidate, 'seed-catalog.json'))) {
      root = candidate
      break
    }
  }
  if (!root) {
    throw new Error(
      `Packaged app is missing the bundled Specialist catalog. Looked in:\n${candidates.join('\n')}\n` +
        'A build without it ships with no Experts on first launch.'
    )
  }
  const catalogPath = join(root, 'seed-catalog.json')
  const raw = await readFile(catalogPath, 'utf8')

  let catalog
  try {
    catalog = JSON.parse(raw)
  } catch {
    throw new Error(`Bundled Specialist catalog is not valid JSON: ${catalogPath}`)
  }

  const entries = Array.isArray(catalog?.specialists) ? catalog.specialists : []
  if (entries.length === 0) {
    throw new Error(`Bundled Specialist catalog lists no Specialists: ${catalogPath}`)
  }

  const problems = []
  let packaged = 0
  for (const entry of entries) {
    const id = typeof entry?.id === 'string' ? entry.id : ''
    if (!id) {
      problems.push('entry without an id')
      continue
    }
    // Only the preinstalled Experts must ship. Every other entry is published to the signed cloud
    // marketplace, so its source directory is intentionally absent from an installer.
    const required = entry?.preinstall === true
    let present = true
    if (!entry.directory && !entry.archive) {
      if (required) problems.push(`${id}: neither directory nor archive is declared`)
      continue
    }
    if (entry.directory && !(await exists(join(root, entry.directory, 'manifest.json')))) {
      present = false
      if (required) problems.push(`${id}: missing ${entry.directory}/manifest.json`)
    }
    if (entry.archive && !(await exists(join(root, entry.archive)))) {
      present = false
      if (required) problems.push(`${id}: missing archive ${entry.archive}`)
    }
    if (entry.release && !(await exists(join(root, entry.release)))) {
      present = false
      if (required) problems.push(`${id}: missing release ${entry.release}`)
    }
    if (present) packaged += 1
  }

  if (problems.length > 0) {
    const summary = problems.slice(0, 20).join('\n')
    const remainder = problems.length > 20 ? `\n...and ${problems.length - 20} more` : ''
    throw new Error(`Bundled Specialist catalog is incomplete:\n${summary}${remainder}`)
  }

  return {
    root,
    specialists: entries.length,
    packaged,
    preinstalled: entries.filter((entry) => entry?.preinstall === true).length
  }
}

const REQUIRED_PDF_TRANSLATION_FILES = [
  'resources/pdf-translation-local/worker.mjs',
  'node_modules/@aipoch/pdf-translation/resources/worker.mjs',
  'node_modules/@aipoch/pdf-translation/resources/form-labels.mjs',
  'node_modules/@aipoch/pdf-translation/resources/scientific-scripts.mjs',
  'node_modules/@aipoch/pdf-translation/resources/NotoSansSC-Regular.otf',
  'node_modules/@aipoch/pdf-translation/resources/OFL.txt',
  'node_modules/onnxruntime-web/package.json',
  'node_modules/@huggingface/transformers/package.json'
]

const normalizeArchiveEntry = (entry) => entry.replaceAll('\\', '/').replace(/^\/+/u, '')

// Local translation and PDF generation start workers beside the backend dependencies. A Windows
// installer keeps those dependencies inside backend.asar, so checking only the app.asar.unpacked
// copy would pass while the worker itself fails to resolve its imports after installation.
const verifyPdfTranslationResources = async (resourcesPath) => {
  const root = resolve(resourcesPath)
  const backendArchive = join(root, 'backend.asar')
  if (await exists(backendArchive)) {
    let entries
    try {
      entries = asar.listPackage(backendArchive)
    } catch (error) {
      throw new Error(
        `Packaged backend.asar cannot be read: ${error instanceof Error ? error.message : error}`
      )
    }
    const byNormalizedPath = new Map(
      entries.map((entry) => [normalizeArchiveEntry(entry), entry])
    )
    const missing = REQUIRED_PDF_TRANSLATION_FILES.filter(
      (path) => !byNormalizedPath.has(path)
    )
    if (missing.length > 0) {
      throw new Error(
        `Packaged backend.asar is missing PDF translation resources:\n${missing.join('\n')}`
      )
    }
    for (const path of REQUIRED_PDF_TRANSLATION_FILES.filter((value) => value.endsWith('.mjs'))) {
      const archivePath = byNormalizedPath.get(path)
      const bytes = asar.extractFile(backendArchive, archivePath.replace(/^[\\/]+/u, '')).length
      if (bytes === 0) throw new Error(`Packaged PDF translation resource is empty: ${path}`)
    }
    return { mode: 'backend.asar', files: REQUIRED_PDF_TRANSLATION_FILES.length }
  }

  const backendRoot = join(root, 'backend')
  const missing = []
  for (const path of REQUIRED_PDF_TRANSLATION_FILES) {
    if (!(await exists(join(backendRoot, ...path.split('/'))))) missing.push(path)
  }
  if (missing.length > 0) {
    throw new Error(
      `Packaged backend is missing PDF translation resources:\n${missing.join('\n')}`
    )
  }
  return { mode: 'backend', files: REQUIRED_PDF_TRANSLATION_FILES.length }
}

const parseArguments = (argv) => ({
  resourcesPath: argv[0] ?? 'dist/win-unpacked/resources'
})

const invokedAsScript =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (invokedAsScript) {
  try {
    const { resourcesPath } = parseArguments(process.argv.slice(2))
    const result = await verifyPackagedResources(resourcesPath)
    const specialists = await verifyBundledSpecialistCatalog(resourcesPath)
    const pdfTranslation = await verifyPdfTranslationResources(resourcesPath)
    console.log(JSON.stringify({ ...result, specialists, pdfTranslation }, null, 2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}

export {
  parseArguments,
  verifyBundledSpecialistCatalog,
  verifyPackagedResources,
  verifyPdfTranslationResources
}
