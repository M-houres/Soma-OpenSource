#!/usr/bin/env node
// Structural quality gate for Soma research Skills. This verifies metadata only; it does not
// claim that a scientific workflow succeeded.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const skillsRoot = path.join(root, 'resources/skills')
const manifest = JSON.parse(readFileSync(path.join(skillsRoot, 'manifest.json'), 'utf8'))
const idArg = process.argv.indexOf('--id')
const onlyId = idArg >= 0 ? process.argv[idArg + 1] : undefined
const phases = new Set(['acquire', 'qc', 'analyze', 'interpret', 'validate', 'report'])
const requiredSomaKeys = [
  'phase',
  'runtime',
  'os',
  'gpu',
  'dependencies',
  'inputs',
  'outputs',
  'smoke_test',
  'last_verified',
  'upstream'
]

const field = (frontmatter, key) => {
  const match = new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(frontmatter)
  return match ? match[1].replace(/^["']|["']$/g, '').trim() : ''
}

const errors = []
let checked = 0
for (const skill of manifest.skills) {
  if (onlyId && skill.id !== onlyId) continue
  checked += 1
  const skillPath = path.join(skillsRoot, skill.id, 'SKILL.md')
  const provenancePath = path.join(skillsRoot, skill.id, 'PROVENANCE.json')
  if (!existsSync(skillPath)) {
    errors.push(`${skill.id}: missing SKILL.md`)
    continue
  }
  if (!existsSync(provenancePath)) {
    errors.push(`${skill.id}: missing PROVENANCE.json`)
    continue
  }
  const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
  if (!provenance.upstreamRepo) errors.push(`${skill.id}: provenance has no upstreamRepo`)
  if (!provenance.upstreamCommit) errors.push(`${skill.id}: provenance has no upstreamCommit`)
  if (!provenance.license) errors.push(`${skill.id}: provenance has no license`)
  const text = readFileSync(skillPath, 'utf8')
  const frontmatter = (text.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || ''
  if (!frontmatter) {
    errors.push(`${skill.id}: missing frontmatter`)
    continue
  }
  for (const key of ['name', 'description', 'license', 'tool_type']) {
    if (!field(frontmatter, key)) errors.push(`${skill.id}: missing ${key}`)
  }
  for (const key of requiredSomaKeys) {
    if (!frontmatter.includes(`${key}:`)) errors.push(`${skill.id}: missing metadata.soma.${key}`)
  }
  const phase = /^\s+phase:\s*(\S+)/m.exec(frontmatter)?.[1]
  if (phase && !phases.has(phase)) errors.push(`${skill.id}: invalid phase ${phase}`)
  const commit = /^\s+commit:\s*(\S+)/m.exec(frontmatter)?.[1]
  if (commit && commit !== provenance.upstreamCommit) {
    errors.push(`${skill.id}: frontmatter commit does not match PROVENANCE.json`)
  }
}

if (onlyId && checked === 0) errors.push(`Unknown Skill id: ${onlyId}`)
if (errors.length > 0) {
  console.error(`Skill quality gate failed (${errors.length} issue(s)):`)
  for (const error of errors.slice(0, 40)) console.error(`- ${error}`)
  process.exitCode = 1
} else {
  console.log(`Skill quality gate passed: ${checked} Skill(s) checked.`)
}
