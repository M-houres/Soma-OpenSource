#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type -- standalone metadata audit. */
// Audits and repairs soma.inputs / soma.outputs metadata without changing Skill bodies.
// Declared values that are table headers, template placeholders, or validation rules are dropped;
// a field left with no usable item falls back to `not-declared`.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { readSomaIoField, replaceSomaIoField, sanitizeSomaIoItems } from './lib/soma-skill-io.mjs'

const root = path.resolve(import.meta.dirname, '..')
const skillsRoot = path.join(root, 'resources/skills')
const manifest = JSON.parse(readFileSync(path.join(skillsRoot, 'manifest.json'), 'utf8'))
const fix = process.argv.includes('--fix')
const check = process.argv.includes('--check')
const reportPath = path.join(skillsRoot, 'soma-skill-io-audit-report.json')

const report = {
  generatedAt: new Date().toISOString().slice(0, 10),
  checked: manifest.skills.length,
  fieldsInspected: 0,
  fieldsChanged: 0,
  fieldsReset: 0,
  skillsChanged: 0,
  droppedItems: 0,
  coverage: {
    inputsDeclared: 0,
    inputsNotDeclared: 0,
    outputsDeclared: 0,
    outputsNotDeclared: 0,
    bothNotDeclared: 0
  },
  issues: []
}

const isNotDeclared = (items) =>
  !items || items.length === 0 || (items.length === 1 && items[0] === 'not-declared')

for (const skill of manifest.skills) {
  const skillPath = path.join(skillsRoot, skill.id, 'SKILL.md')
  const provenancePath = path.join(skillsRoot, skill.id, 'PROVENANCE.json')
  if (!existsSync(skillPath) || !existsSync(provenancePath)) continue

  const text = readFileSync(skillPath, 'utf8')
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!match) continue
  const frontmatter = match[1]
  const currentInputs = readSomaIoField(frontmatter, 'inputs')
  const currentOutputs = readSomaIoField(frontmatter, 'outputs')
  if (isNotDeclared(currentInputs)) report.coverage.inputsNotDeclared += 1
  else report.coverage.inputsDeclared += 1
  if (isNotDeclared(currentOutputs)) report.coverage.outputsNotDeclared += 1
  else report.coverage.outputsDeclared += 1
  if (isNotDeclared(currentInputs) && isNotDeclared(currentOutputs)) {
    report.coverage.bothNotDeclared += 1
  }
  const skipped = []
  for (const [key, current] of [
    ['inputs', currentInputs],
    ['outputs', currentOutputs]
  ]) {
    if (!current) continue
    report.fieldsInspected += 1
    const sanitized = sanitizeSomaIoItems(current)
    const next = sanitized.items.length > 0 ? sanitized.items : ['not-declared']
    if (JSON.stringify(next) === JSON.stringify(current)) continue
    report.fieldsChanged += 1
    report.droppedItems += sanitized.dropped.length
    if (next[0] === 'not-declared') report.fieldsReset += 1
    skipped.push({ field: key, previous: current, next, dropped: sanitized.dropped })
  }
  if (skipped.length === 0) continue

  report.skillsChanged += 1
  report.issues.push({ id: skill.id, fields: skipped })
  if (!fix) continue

  let nextFrontmatter = frontmatter
  for (const field of skipped) {
    nextFrontmatter = replaceSomaIoField(nextFrontmatter, field.field, field.next)
  }
  const nextText = `---\n${nextFrontmatter}\n---${text.slice(match.index + match[0].length)}`
  writeFileSync(skillPath, nextText)
  const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
  const bytes = Buffer.from(nextText, 'utf8')
  const sha = createHash('sha256').update(bytes).digest('hex')
  provenance.sha256 = {
    algorithm: 'sha256',
    aggregate: sha,
    files: [{ path: 'SKILL.md', sha256: sha, bytes: bytes.length }]
  }
  writeFileSync(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`)
}

if (!check) writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify(report, null, 2))

if (check && report.fieldsChanged > 0) {
  console.error(
    `Soma Skill I/O metadata failed: ${report.fieldsChanged} field(s) in ${report.skillsChanged} Skill(s) contain unusable declarations.`
  )
  console.error('Run `node scripts/audit-soma-skill-io.mjs --fix` and review the report.')
  process.exitCode = 1
}
