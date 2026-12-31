/* eslint-disable @typescript-eslint/explicit-function-return-type -- standalone packaging script. */
import { createHash } from 'node:crypto'
import { readFile, readdir, mkdir, rm, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { zipSync } from 'fflate'

const root = join(import.meta.dirname, '..')
const skillsRoot = join(root, 'resources', 'skills')
const outputRoot = join(root, 'resources', 'skill-packages')
const manifestPath = join(skillsRoot, 'manifest.json')
const coreIds = new Set(
  JSON.parse(await readFile(join(root, 'src/shared/soma-skill-core-ids.json'), 'utf8'))
)
const ignoredSegments = new Set([
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'tests',
  'node_modules',
  'venv'
])

const listFiles = async (directory, relativeDirectory = '') => {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignoredSegments.has(entry.name)) continue
    const child = join(directory, entry.name)
    const childRelative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...(await listFiles(child, childRelative)))
      continue
    }
    if (!entry.isFile()) continue
    if (entry.name.endsWith('.pyc') || entry.name.endsWith('.pyo')) continue
    if (childRelative === 'data/cache' || childRelative.includes('/data/cache/')) continue
    files.push({ absolute: child, relative: childRelative })
  }
  return files.sort((left, right) => left.relative.localeCompare(right.relative))
}

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
if (!Array.isArray(manifest.skills) || manifest.skills.length === 0) {
  throw new Error('resources/skills/manifest.json contains no Skills')
}
const manifestIds = new Set(manifest.skills.map((skill) => skill.id))
for (const id of coreIds) {
  if (!manifestIds.has(id)) throw new Error(`Core Skill is missing from the manifest: ${id}`)
}

await rm(outputRoot, { recursive: true, force: true })
await mkdir(outputRoot, { recursive: true })

const packages = {}
for (const skill of manifest.skills) {
  if (coreIds.has(skill.id)) continue
  const sourceDirectory = join(skillsRoot, skill.id)
  const files = await listFiles(sourceDirectory)
  if (!files.some((file) => file.relative.toLowerCase() === 'skill.md')) {
    throw new Error(`Skill package has no SKILL.md: ${skill.id}`)
  }

  const archiveEntries = {}
  for (const file of files) {
    archiveEntries[`${skill.id}/${file.relative.split(sep).join('/')}`] = new Uint8Array(
      await readFile(file.absolute)
    )
  }
  const archive = zipSync(archiveEntries, { level: 6, mtime: new Date('2026-01-01T00:00:00.000Z') })
  const filename = `${skill.id}.zip`
  await writeFile(join(outputRoot, filename), archive)
  packages[skill.id] = {
    file: filename,
    subPath: skill.id,
    sha256: createHash('sha256').update(archive).digest('hex'),
    bytes: archive.byteLength
  }
}

const sourceManifestSha256 = createHash('sha256')
  .update(await readFile(manifestPath))
  .digest('hex')
await writeFile(
  join(outputRoot, 'manifest.json'),
  JSON.stringify(
    {
      schemaVersion: 1,
      sourceManifestSha256,
      coreIds: [...coreIds],
      packages
    },
    null,
    2
  ) + '\n'
)
console.log(
  `Bundled ${Object.keys(packages).length} installable Skill packages in ${relative(root, outputRoot)}.`
)
