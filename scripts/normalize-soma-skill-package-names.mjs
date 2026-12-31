#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type -- standalone packaging script. */
// The cloud Marketplace installer rejects a package whose SKILL.md frontmatter
// `name` differs from its catalog id. Soma's curated ids are the short folder
// names, so rewrite only that one frontmatter line and rebuild the archive.

import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { unzipSync, zipSync } from 'fflate'

const root = path.resolve(import.meta.dirname, '..')
const source = path.join(root, 'resources/skill-packages')
const output = path.join(root, 'resources/skill-packages-normalized')
mkdirSync(output, { recursive: true })

const MTIME = new Date('2026-01-01T00:00:00.000Z')
const NAME_LINE = /^name:\s*.*$/m

let rewritten = 0
let copied = 0
const problems = []

for (const file of readdirSync(source).filter((name) => name.endsWith('.zip'))) {
  const id = file.slice(0, -4)
  const bytes = readFileSync(path.join(source, file))
  const entries = unzipSync(new Uint8Array(bytes))
  const skillMd = entries[id + '/SKILL.md']
  if (!skillMd) {
    problems.push(id + ': missing SKILL.md')
    continue
  }
  const text = Buffer.from(skillMd).toString('utf8')
  const declared = /^name:\s*(.+)$/m.exec(text.split(/\r?\n---/)[0] ?? '')?.[1]?.trim()
  if (declared === id) {
    copyFileSync(path.join(source, file), path.join(output, file))
    copied += 1
    continue
  }
  if (!NAME_LINE.test(text)) {
    problems.push(id + ': frontmatter has no name line')
    continue
  }
  const patched = text.replace(NAME_LINE, 'name: ' + id)
  const rebuilt = {}
  for (const [entry, content] of Object.entries(entries)) {
    rebuilt[entry] = entry === id + '/SKILL.md' ? new Uint8Array(Buffer.from(patched)) : content
  }
  writeFileSync(path.join(output, file), zipSync(rebuilt, { level: 6, mtime: MTIME }))
  rewritten += 1
}

console.log(
  JSON.stringify({ rewritten, copied, problems, output: path.relative(root, output) }, null, 2)
)
