#!/usr/bin/env node
// Fail before a long desktop build when local, gitignored runtime inputs are missing.
import { existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repoRoot = resolve(process.cwd())
const platform = process.argv[2] ?? 'win'
const required =
  platform === 'win'
    ? [
        join(repoRoot, 'resources/bin/win/x64/micromamba.exe'),
        join(repoRoot, 'resources/bin/win/x64/micromamba-compat.exe')
      ]
    : []

const missing = required.filter((path) => !existsSync(path) || !statSync(path).isFile())
if (missing.length > 0) {
  for (const path of missing) {
    console.error(`[build-inputs] missing required runtime input: ${path}`)
  }
  console.error(
    '[build-inputs] run: node scripts/fetch-micromamba.mjs win-64 resources/bin/win/x64/micromamba.exe'
  )
  console.error(
    '[build-inputs] and: node scripts/fetch-micromamba.mjs win-64 resources/bin/win/x64/micromamba-compat.exe compatibility'
  )
  process.exit(1)
}
console.log('[build-inputs] local runtime inputs verified')
