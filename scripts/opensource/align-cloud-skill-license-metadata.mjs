#!/usr/bin/env node
// Make each cloud Skill package's top-level `license` frontmatter agree with the license already
// recorded for that Skill in all-skills.json. Third-party Skills keep their own license; they are
// not relabeled as Soma content. Soma-owned Skills already point at Apache-2.0.
//
// Usage:
//   node scripts/opensource/align-cloud-skill-license-metadata.mjs
//   node scripts/opensource/align-cloud-skill-license-metadata.mjs --check

import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const check = process.argv.includes('--check')
const catalog = JSON.parse(
  fs.readFileSync(path.join(root, 'resources', 'cloud-skills', 'all-skills.json'), 'utf8')
)
const cloudSkills = catalog.skills.filter(
  (skill) =>
    skill.source === 'soma-import' &&
    typeof skill.packagePath === 'string' &&
    skill.packagePath.startsWith('resources/cloud-skills/packages/')
)
if (cloudSkills.length !== 482) {
  throw new Error(`Expected 482 cloud packages, found ${cloudSkills.length}`)
}

const changed = []
for (const skill of cloudSkills) {
  const license = String(skill.upstreamLicense ?? '').trim()
  if (!license) throw new Error(`${skill.id}: missing upstreamLicense`)
  const file = path.join(root, skill.packagePath, 'SKILL.md')
  const original = fs.readFileSync(file, 'utf8')
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(original)
  if (!match) throw new Error(`${skill.id}: missing YAML frontmatter`)
  const frontmatter = match[1].replace(/^license:\s*.*$/m, `license: ${JSON.stringify(license)}`)
  if (!/^license:\s*.+$/m.test(frontmatter)) {
    throw new Error(`${skill.id}: SKILL.md has no license field to align`)
  }
  const next = original.replace(match[0], `---\n${frontmatter}\n---`)
  if (next !== original) {
    changed.push({ id: skill.id, license })
    if (!check) fs.writeFileSync(file, next, 'utf8')
  }
}

if (check && changed.length > 0) {
  console.error(`Cloud Skill license frontmatter is stale for ${changed.length} package(s):`)
  for (const item of changed.slice(0, 40)) console.error(`  ${item.id}: ${item.license}`)
  process.exitCode = 1
} else {
  console.log(
    check
      ? `Cloud Skill license frontmatter is current (${cloudSkills.length} packages).`
      : `Aligned ${cloudSkills.length} cloud Skill packages; ${changed.length} package(s) updated.`
  )
}
