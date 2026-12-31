#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

import yaml from 'js-yaml'

const root = path.resolve(import.meta.dirname, '..')
const allSkillsPath = path.join(root, 'resources', 'cloud-skills', 'all-skills.json')
const curatedPath = path.join(root, 'resources', 'soma-recommendations', 'curated.json')
const check = process.argv.includes('--check')

const EXPECTED_SKILLS = 1072
const LOCAL_PREFIX = 'resources/skills/'
const CLOUD_PREFIX = 'resources/cloud-skills/packages/'
const PRESENTATION_FIELDS = ['englishDescription', 'examples', 'allowedTools']
const ASCII_LETTER = /[A-Za-z]/u
const CJK = /[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/u
const EXAMPLE_MIN_LENGTH = 8
const EXAMPLE_MAX_LENGTH = 200

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const readJson = (absolute) => JSON.parse(fs.readFileSync(absolute, 'utf8'))

const parseFrontmatter = (source) => {
  const normalized = source.replace(/^\uFEFF/u, '').replace(/\r\n/gu, '\n')
  if (!normalized.startsWith('---\n')) return {}
  const end = normalized.indexOf('\n---', 4)
  if (end < 0) throw new Error('unterminated YAML frontmatter')
  const parsed = yaml.load(normalized.slice(4, end))
  if (!parsed) return {}
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('YAML frontmatter must be an object')
  }
  return parsed
}

const englishDescriptionOf = (value) => {
  if (typeof value !== 'string') return undefined
  const description = value.trim()
  if (!description) return undefined
  if (!ASCII_LETTER.test(description)) return undefined
  if (CJK.test(description)) return undefined
  return description
}

const allowedToolsOf = (value) => {
  const tokens = []
  const collect = (entry) => {
    assert(typeof entry === 'string', `allowed-tools entry must be a string: ${entry}`)
    for (const token of entry.split(/[\s,]+/u)) {
      const normalized = token.trim()
      if (normalized) tokens.push(normalized)
    }
  }
  if (Array.isArray(value)) {
    for (const entry of value) collect(entry)
  } else {
    assert(typeof value === 'string', `allowed-tools must be a string or array: ${value}`)
    collect(value)
  }
  return tokens
}

const curatedExamples = new Map()
const curated = readJson(curatedPath)
assert(Array.isArray(curated.candidates), 'curated.json must contain a candidates array')
for (const candidate of curated.candidates) {
  if (candidate.type !== 'skill') continue
  assert(typeof candidate.id === 'string' && candidate.id, 'curated Skill candidate is missing id')
  assert(
    !curatedExamples.has(candidate.id),
    `curated.json contains duplicate Skill candidate: ${candidate.id}`
  )
  assert(
    Array.isArray(candidate.scenarios) && candidate.scenarios.length > 0,
    `curated Skill ${candidate.id} must declare scenarios`
  )
  for (const scenario of candidate.scenarios) {
    assert(
      typeof scenario === 'string' && scenario.trim(),
      `curated Skill ${candidate.id} has an empty scenario`
    )
    assert(
      scenario.length >= EXAMPLE_MIN_LENGTH && scenario.length <= EXAMPLE_MAX_LENGTH,
      `curated Skill ${candidate.id} scenario length is out of range: ${scenario.length}`
    )
  }
  curatedExamples.set(candidate.id, [...candidate.scenarios])
}

const doc = readJson(allSkillsPath)
assert(Array.isArray(doc.skills), 'all-skills.json must contain a skills array')
assert(
  doc.skills.length === EXPECTED_SKILLS,
  `Expected ${EXPECTED_SKILLS} canonical Skills, got ${doc.skills.length}`
)
assert(
  typeof doc.generatedAt === 'string' && doc.generatedAt,
  'all-skills.json generatedAt is invalid'
)

const inputIds = doc.skills.map((skill) => skill.id)
assert(new Set(inputIds).size === inputIds.length, 'all-skills.json contains duplicate Skill ids')

for (const skillId of curatedExamples.keys()) {
  assert(inputIds.includes(skillId), `curated Skill ${skillId} is missing from all-skills.json`)
}

const counts = {
  skills: { total: 0, local: 0, cloud: 0 },
  englishDescription: { total: 0, local: 0, cloud: 0 },
  examples: { total: 0, local: 0, cloud: 0 },
  allowedTools: { total: 0, local: 0, cloud: 0 }
}
const bump = (name, scope) => {
  counts[name][scope] += 1
  counts[name].total += 1
}

const skills = doc.skills.map((skill) => {
  const packagePath = String(skill.packagePath ?? '')
  const scope = packagePath.startsWith(LOCAL_PREFIX)
    ? 'local'
    : packagePath.startsWith(CLOUD_PREFIX)
      ? 'cloud'
      : undefined
  assert(scope, `Skill ${skill.id} has an unsupported packagePath: ${packagePath}`)
  counts.skills[scope] += 1
  counts.skills.total += 1

  const skillMdPath = path.join(root, packagePath, 'SKILL.md')
  assert(fs.existsSync(skillMdPath), `Skill ${skill.id} is missing ${packagePath}/SKILL.md`)
  const metadata = parseFrontmatter(fs.readFileSync(skillMdPath, 'utf8'))

  const presentation = {}
  const englishDescription = englishDescriptionOf(metadata.description)
  if (englishDescription !== undefined) {
    presentation.englishDescription = englishDescription
    bump('englishDescription', scope)
  }

  const examples = curatedExamples.get(skill.id)
  if (examples) {
    presentation.examples = [...examples]
    bump('examples', scope)
  }

  if (Object.hasOwn(metadata, 'allowed-tools')) {
    const allowedTools = allowedToolsOf(metadata['allowed-tools'])
    if (allowedTools.length > 0) {
      presentation.allowedTools = allowedTools
      bump('allowedTools', scope)
    }
  }

  const next = {}
  for (const [key, value] of Object.entries(skill)) {
    if (!PRESENTATION_FIELDS.includes(key)) next[key] = value
  }
  for (const field of PRESENTATION_FIELDS) {
    if (Object.hasOwn(presentation, field)) next[field] = presentation[field]
  }
  return next
})

assert(
  skills.length === doc.skills.length,
  'Skill count changed while building presentation fields'
)
assert(
  JSON.stringify(skills.map((skill) => skill.id)) === JSON.stringify(inputIds),
  'Skill ids changed while building presentation fields'
)
for (const skill of skills) {
  for (const field of PRESENTATION_FIELDS) {
    assert(
      !Object.hasOwn(skill, field) || (skill[field] !== null && skill[field] !== ''),
      `Skill ${skill.id} has an empty ${field}`
    )
  }
}

const output = { ...doc, skills }
const serialized = `${JSON.stringify(output, null, 2)}\n`
const current = fs.readFileSync(allSkillsPath, 'utf8')
const changed = current !== serialized

let stale = false
if (check) {
  if (changed) {
    stale = true
    console.error(
      'Skill presentation fields are stale. Run node scripts/build-soma-skill-presentation-fields.mjs.'
    )
    process.exitCode = 1
  }
} else if (changed) {
  fs.writeFileSync(allSkillsPath, serialized, 'utf8')
}

console.log(
  JSON.stringify(
    {
      ok: !stale,
      generatedAt: doc.generatedAt,
      skills: counts.skills,
      englishDescription: counts.englishDescription,
      examples: counts.examples,
      allowedTools: counts.allowedTools,
      curatedSkillCandidates: curatedExamples.size,
      updated: !check && changed,
      stale
    },
    null,
    2
  )
)
