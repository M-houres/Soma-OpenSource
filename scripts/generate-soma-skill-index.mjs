import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const skillsRoot = join(root, 'resources', 'skills')
const manifestPath = join(skillsRoot, 'manifest.json')
const indexPath = join(skillsRoot, 'metadata-index.json')
const checkOnly = process.argv.includes('--check')

const { SkillRegistry } = await import(
  pathToFileURL(join(root, 'packages', 'skills', 'dist', 'index.js')).href
)

const manifestRaw = readFileSync(manifestPath, 'utf8')
const manifest = JSON.parse(manifestRaw)
if (!Array.isArray(manifest.skills) || manifest.skills.length === 0) {
  throw new Error('resources/skills/manifest.json contains no skills')
}

const skills = await new SkillRegistry(skillsRoot, { useMetadataIndex: false }).list()
if (skills.length !== manifest.skills.length) {
  throw new Error(
    `Skill index generation refused: manifest has ${manifest.skills.length} entries but ${skills.length} packages were readable`
  )
}

const index = {
  schemaVersion: 1,
  source: {
    manifestSha256: createHash('sha256').update(manifestRaw).digest('hex'),
    skillCount: skills.length
  },
  skills: skills
    .map(({ sourceDir: _sourceDir, ...skill }) => skill)
    .sort((left, right) => left.id.localeCompare(right.id))
}
const serialized = `${JSON.stringify(index, null, 2)}\n`

if (checkOnly) {
  if (!existsSync(indexPath) || readFileSync(indexPath, 'utf8') !== serialized) {
    console.error(
      'Skill metadata index is stale. Run npm run generate:soma-skill-index after rebuilding @aipoch/skills.'
    )
    process.exitCode = 1
  } else {
    console.log(`Skill metadata index is current: ${skills.length} skills.`)
  }
} else {
  writeFileSync(indexPath, serialized, 'utf8')
  console.log(`Wrote ${indexPath}: ${skills.length} skills.`)
}
