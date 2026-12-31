#!/usr/bin/env node
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import process from 'node:process'

import { signCasePackageArtifact } from './lib/soma-case-package-signing.mjs'

const argument = (name) => {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const required = (name) => {
  const value = argument(name)
  if (!value) throw new Error(`Missing required argument ${name}.`)
  return value
}

const zipPath = resolve(required('--zip'))
const caseId = required('--case-id')
const version = required('--version')
const publicBaseUrl = required('--public-base-url')
const signingKeyId = required('--key-id')
const privateKeyPath = resolve(required('--private-key'))
const outputPath = argument('--output') ? resolve(argument('--output')) : undefined

const details = await lstat(zipPath)
if (!details.isFile() || details.isSymbolicLink()) {
  throw new Error('--zip must point to a regular case package file.')
}

const [zipBytes, privateKeyPem] = await Promise.all([
  readFile(zipPath),
  readFile(privateKeyPath, 'utf8')
])
const signed = signCasePackageArtifact({
  caseId,
  version,
  zipBytes,
  publicBaseUrl,
  signingKeyId,
  privateKeyPem
})
const serialized = `${JSON.stringify(signed, null, 2)}\n`

if (outputPath) {
  await mkdir(dirname(outputPath), { recursive: true, mode: 0o700 })
  await writeFile(outputPath, serialized, { encoding: 'utf8', mode: 0o600 })
  process.stdout.write(`Signed case package descriptor: ${outputPath}\n`)
} else {
  process.stdout.write(serialized)
}
