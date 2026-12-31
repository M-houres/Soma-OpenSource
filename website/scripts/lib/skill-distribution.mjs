import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import * as tar from 'tar'

const DISTRIBUTION_SCHEMA = 'soma-skill-distribution/v1'
const SAFE_SKILL_ID = /^[a-z0-9][a-z0-9-]*$/u

const toPosix = (value) => value.split(sep).join('/')

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')

const walkPackage = (root) => {
  const files = []
  let bytes = 0
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolute = join(directory, entry.name)
      if (entry.isSymbolicLink()) {
        throw new Error(
          `Skill package contains a symbolic link: ${toPosix(relative(root, absolute))}`
        )
      }
      if (entry.isDirectory()) {
        visit(absolute)
        continue
      }
      if (!entry.isFile()) continue
      const size = statSync(absolute).size
      files.push({
        path: toPosix(relative(root, absolute)),
        bytes: size,
        sha256: sha256(absolute)
      })
      bytes += size
    }
  }
  visit(root)
  files.sort((left, right) => left.path.localeCompare(right.path))
  return { files, bytes }
}

const validPackageDirectory = (repoRoot, packagePath, skillId) => {
  if (typeof packagePath !== 'string' || !packagePath.startsWith('resources/')) {
    throw new Error(`${skillId}: package path must stay inside resources/`)
  }
  const absolute = resolve(repoRoot, packagePath)
  const resourcesRoot = resolve(repoRoot, 'resources')
  if (absolute !== resourcesRoot && !absolute.startsWith(`${resourcesRoot}${sep}`)) {
    throw new Error(`${skillId}: package path escapes resources/`)
  }
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) {
    throw new Error(`${skillId}: package directory does not exist`)
  }
  if (!existsSync(join(absolute, 'SKILL.md'))) {
    throw new Error(`${skillId}: package is missing SKILL.md`)
  }
  return absolute
}

const readPreviousManifest = (path) => {
  if (!existsSync(path)) return { entries: new Map(), generatedAt: null }
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    if (parsed.schema !== DISTRIBUTION_SCHEMA || !parsed.skills) {
      return { entries: new Map(), generatedAt: null }
    }
    return {
      entries: new Map(Object.entries(parsed.skills)),
      generatedAt: typeof parsed.generatedAt === 'string' ? parsed.generatedAt : null
    }
  } catch {
    return { entries: new Map(), generatedAt: null }
  }
}

export async function prepareSkillDistribution({
  skills,
  repoRoot,
  websiteRoot,
  concurrency = 10
}) {
  const outputDirectory = join(websiteRoot, 'assets', 'skill-downloads')
  const manifestPath = join(outputDirectory, 'manifest.json')
  mkdirSync(outputDirectory, { recursive: true })
  const previousManifest = readPreviousManifest(manifestPath)
  const previous = previousManifest.entries
  const entries = new Map()
  const queue = []

  for (const skill of skills) {
    if (!SAFE_SKILL_ID.test(skill.id)) {
      throw new Error(`Unsafe public skill id: ${skill.id}`)
    }
    const packageDirectory = validPackageDirectory(repoRoot, skill.packagePath, skill.id)
    const packageContents = walkPackage(packageDirectory)
    const packageHash = createHash('sha256')
      .update(
        packageContents.files
          .map((file) => `${file.sha256}  ${file.path}`)
          .join('\n')
      )
      .digest('hex')
    const archiveName = `${skill.id}.tar.gz`
    const archivePath = join(outputDirectory, archiveName)
    const href = `assets/skill-downloads/${archiveName}`
    const oldEntry = previous.get(skill.id)
    const reusable =
      oldEntry?.sourceHash === skill.sourceHash &&
      oldEntry?.archiveName === archiveName &&
      oldEntry?.packageHash === packageHash &&
      existsSync(archivePath) &&
      statSync(archivePath).size === oldEntry.bytes

    const entry = {
      id: skill.id,
      archiveName,
      href,
      bytes: reusable ? oldEntry.bytes : 0,
      sha256: reusable ? oldEntry.sha256 : null,
      sourceHash: skill.sourceHash,
      packageHash,
      files: packageContents.files,
      packageBytes: packageContents.bytes
    }
    entries.set(skill.id, entry)

    if (!reusable) {
      queue.push({
        archivePath,
        packageDirectory,
        entry
      })
    }
  }

  let generated = 0
  const work = async (item) => {
    const temporaryPath = `${item.archivePath}.tmp`
    if (existsSync(temporaryPath)) unlinkSync(temporaryPath)
    await tar.c(
      {
        cwd: dirname(item.packageDirectory),
        file: temporaryPath,
        gzip: true,
        noMtime: true,
        portable: true
      },
      [basename(item.packageDirectory)]
    )
    if (existsSync(item.archivePath)) unlinkSync(item.archivePath)
    renameSync(temporaryPath, item.archivePath)
    item.entry.bytes = statSync(item.archivePath).size
    item.entry.sha256 = sha256(item.archivePath)
    generated += 1
    if (generated % 100 === 0 || generated === queue.length) {
      console.log(`[website:skills] packaged ${generated}/${queue.length}`)
    }
  }

  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (cursor < queue.length) {
      const item = queue[cursor]
      cursor += 1
      await work(item)
    }
  })
  await Promise.all(workers)

  const publishedArchiveNames = new Set([...entries.values()].map((entry) => entry.archiveName))
  for (const file of readdirSync(outputDirectory)) {
    if (file.endsWith('.tar.gz') && !publishedArchiveNames.has(file)) {
      unlinkSync(join(outputDirectory, file))
    }
    if (file.endsWith('.tar.gz.tmp')) {
      unlinkSync(join(outputDirectory, file))
    }
  }

  const manifest = {
    schema: DISTRIBUTION_SCHEMA,
    generatedAt:
      generated === 0 && previous.size === entries.size && previousManifest.generatedAt
        ? previousManifest.generatedAt
        : new Date().toISOString(),
    skillCount: entries.size,
    generatedThisRun: generated,
    skills: Object.fromEntries(entries)
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return {
    manifestPath,
    byId: entries,
    generated,
    totalArchives: entries.size
  }
}
