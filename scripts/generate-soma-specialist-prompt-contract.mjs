#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

import {
  applySomaSpecialistPromptContract,
  somaSpecialistPromptContractChecks,
  SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER,
  SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION,
  stripSomaSpecialistPromptContract,
  validateSomaSpecialistBasePrompt
} from './soma-specialist-prompt-contract.mjs'

const root = path.resolve(import.meta.dirname, '..')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const catalogPath = path.join(specialistsRoot, 'seed-catalog.json')
const reportPath = path.join(specialistsRoot, 'prompt-contract.json')
const check = process.argv.includes('--check')
const bump = process.argv.includes('--bump')
const read = (file) => fs.readFileSync(file, 'utf8')
const readJson = (file) => JSON.parse(read(file))
const appVersion = String(readJson(path.join(root, 'package.json')).version)
const write = (file, value) => {
  if (!fs.existsSync(file) || read(file) !== value) fs.writeFileSync(file, value)
}
const replacePrompt = (raw, prompt) => {
  const pattern = /("system_prompt"\s*:\s*)("(?:\\.|[^"\\])*")/u
  if (!pattern.test(raw)) throw new Error('specialist.json has no replaceable system_prompt')
  const next = raw.replace(pattern, (_match, prefix) => `${prefix}${JSON.stringify(prompt)}`)
  return next
}
const incrementPatch = (version) => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/u.exec(version)
  if (!match) throw new Error(`Specialist version must be SemVer: ${version}`)
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`
}

const catalog = readJson(catalogPath)
if (!Array.isArray(catalog.specialists)) {
  throw new Error('seed-catalog.json must contain a specialists array')
}
const cloudEntries = catalog.specialists.filter((entry) => entry.preinstall !== true)
if (cloudEntries.length !== 35) {
  throw new Error(`Expected 35 cloud Specialists, got ${cloudEntries.length}`)
}

const baseLengths = []
const contractedLengths = []
const checks = {
  workflow: 0,
  boundary: 0,
  taskConfirmation: 0,
  evidenceGrading: 0,
  toolFailure: 0,
  outputStructure: 0,
  stoppingConditions: 0,
  neighboringSpecialistHandoff: 0,
  selfReview: 0
}
const pending = []

for (const entry of cloudEntries) {
  const directory = entry.directory ?? entry.id
  const specialistPath = path.join(specialistsRoot, directory, 'specialist.json')
  const manifestPath = path.join(specialistsRoot, directory, 'manifest.json')
  const specialistRaw = read(specialistPath)
  const specialist = JSON.parse(specialistRaw)
  const sourcePrompt = String(specialist.system_prompt ?? '')
  const basePrompt = stripSomaSpecialistPromptContract(sourcePrompt).trim()
  const baseErrors = validateSomaSpecialistBasePrompt(basePrompt)
  if (baseErrors.length > 0) {
    throw new Error(`${entry.id}: ${baseErrors.join('; ')}`)
  }
  const contractedPrompt = applySomaSpecialistPromptContract(basePrompt)
  const promptChecks = somaSpecialistPromptContractChecks(contractedPrompt)
  baseLengths.push(basePrompt.length)
  contractedLengths.push(contractedPrompt.length)
  checks.workflow += 1
  checks.boundary += 1
  for (const [name, passed] of Object.entries(promptChecks)) {
    if (!passed) throw new Error(`${entry.id}: prompt contract is missing ${name}`)
    checks[name] += 1
  }

  const nextSpecialistRaw = replacePrompt(specialistRaw, contractedPrompt)
  const promptChanged = nextSpecialistRaw !== specialistRaw
  if (promptChanged && !check && !bump) {
    throw new Error(
      `${entry.id}: prompt changes must use --bump so the package version changes with its bytes`
    )
  }
  let nextManifestRaw
  if (promptChanged) {
    const manifestRaw = read(manifestPath)
    const manifest = JSON.parse(manifestRaw)
    const nextVersion =
      promptChanged && bump ? incrementPatch(String(manifest.version)) : String(manifest.version)
    nextManifestRaw = manifestRaw
      .replace(/"version"\s*:\s*"[^"]+"/u, `"version": "${nextVersion}"`)
      .replace(
        /"exported_with_app_version"\s*:\s*"[^"]+"/u,
        `"exported_with_app_version": "${appVersion}"`
      )
    if (nextManifestRaw === manifestRaw) {
      throw new Error(`${entry.id}: manifest.json has no replaceable version metadata`)
    }
  }
  if (nextSpecialistRaw !== specialistRaw || nextManifestRaw !== undefined) {
    pending.push({
      id: entry.id,
      specialistPath,
      specialistRaw: nextSpecialistRaw,
      manifestPath,
      manifestRaw: nextManifestRaw
    })
  }
}

const sorted = (values) => [...values].sort((left, right) => left - right)
const statistics = (values) => {
  const ordered = sorted(values)
  return {
    min: ordered[0],
    median: ordered[Math.floor(ordered.length / 2)],
    max: ordered.at(-1)
  }
}
const report = {
  version: 1,
  promptContractVersion: SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION,
  marker: SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER,
  specialists: cloudEntries.length,
  basePromptChars: statistics(baseLengths),
  contractedPromptChars: statistics(contractedLengths),
  checks
}
const reportText = `${JSON.stringify(report, null, 2)}\n`
const reportChanged = !fs.existsSync(reportPath) || read(reportPath) !== reportText

if (check) {
  if (pending.length > 0 || reportChanged) {
    const names = pending.map((item) => item.id)
    throw new Error(
      `Cloud Specialist prompt contract is stale${names.length ? `: ${names.join(', ')}` : ''}. ` +
        'Run node scripts/generate-soma-specialist-prompt-contract.mjs --bump.'
    )
  }
} else {
  for (const item of pending) {
    write(item.specialistPath, item.specialistRaw)
    if (item.manifestRaw !== undefined) write(item.manifestPath, item.manifestRaw)
  }
  write(reportPath, reportText)
}

process.stdout.write(
  `${JSON.stringify(
    {
      ok: true,
      mode: check ? 'check' : 'write',
      changed: pending.length,
      reportChanged,
      appVersion,
      ...report
    },
    null,
    2
  )}\n`
)
