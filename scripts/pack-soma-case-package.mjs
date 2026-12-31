#!/usr/bin/env node
import { resolve } from 'node:path'
import process from 'node:process'

import { writeSomaCasePackage } from './lib/soma-case-package-pack.mjs'

const argument = (name) => {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const required = (name) => {
  const value = argument(name)
  if (!value) throw new Error(`Missing required argument ${name}.`)
  return value
}

const caseRoot = resolve(required('--case'))
const outputPath = resolve(required('--out'))
const result = await writeSomaCasePackage({ caseRoot, outputPath })
process.stdout.write(
  `${JSON.stringify(
    {
      caseId: result.caseId,
      version: result.version,
      outputPath: result.outputPath,
      bytes: result.bytes,
      uncompressedBytes: result.uncompressedBytes,
      sha256: result.sha256,
      entries: result.entries.length
    },
    null,
    2
  )}\n`
)
