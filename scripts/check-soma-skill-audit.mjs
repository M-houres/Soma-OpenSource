#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const manifestPath = path.join(root, 'resources/skills/manifest.json')
const quarantinePath = path.join(root, 'resources/skill-quarantine')
const upstreamReportsPath = path.join(root, 'resources/skill-audit-evidence/upstream-eval-reports')
const inventoryRoot = path.join(root, 'resources/skill-audit-evidence/inventory')

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

if (!existsSync(inventoryRoot)) {
  throw new Error(`Missing skill inventory evidence directory: ${inventoryRoot}`)
}
const inventoryDates = readdirSync(inventoryRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(entry.name))
  .map((entry) => entry.name)
  .sort()
if (inventoryDates.length === 0) {
  throw new Error(`No dated skill inventory evidence under: ${inventoryRoot}`)
}
const inventoryDate = inventoryDates.at(-1)
const summaryRelativePath = `resources/skill-audit-evidence/inventory/${inventoryDate}/summary.json`
const summaryPath = path.join(root, summaryRelativePath)
if (!existsSync(summaryPath)) {
  throw new Error(`Missing skill inventory summary: ${summaryPath}`)
}
const summary = JSON.parse(readFileSync(summaryPath, 'utf8'))
if (![1, 2].includes(summary.schemaVersion) || summary.scope?.allSkills !== true) {
  throw new Error('The latest skill inventory summary is not an all-Skills audit.')
}
if (summary.totals?.skills !== manifest.skills.length) {
  throw new Error(
    `Inventory summary covers ${String(summary.totals?.skills)} Skills, manifest has ${manifest.skills.length}.`
  )
}

// "Declared" is what each PROVENANCE.json claims and can differ from what the current
// machine can actually execute. Both are recorded so the catalog cannot silently present
// historical syntax checks as current execution evidence.
const declaredCounts = {
  workflowVerifiedCount: 0,
  syntaxOkCount: 0,
  referenceOnlyCount: 0,
  dependencyBlockedCount: 0,
  rRuntimeUnavailableCount: 0,
  unverifiedCount: 0
}
const levelFields = new Map([
  ['workflow-verified', 'workflowVerifiedCount'],
  ['syntax-ok', 'syntaxOkCount'],
  ['reference-only', 'referenceOnlyCount'],
  ['dependency-blocked', 'dependencyBlockedCount'],
  ['r-runtime-unavailable', 'rRuntimeUnavailableCount']
])

for (const skill of manifest.skills) {
  const provenancePath = path.join(root, 'resources/skills', skill.id, 'PROVENANCE.json')
  if (!existsSync(provenancePath)) {
    throw new Error(`Missing PROVENANCE.json for ${skill.id}.`)
  }
  const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
  const verification = provenance.verification ?? {}
  const evidenceExists =
    typeof verification.evidencePath === 'string' &&
    existsSync(path.resolve(root, verification.evidencePath))
  const level =
    verification.workflowPassed === true && evidenceExists
      ? 'workflow-verified'
      : (verification.level ?? verification.executionStatus ?? 'unverified')
  const field = levelFields.get(level)
  if (field) {
    declaredCounts[field] += 1
  } else if (level === 'unverified') {
    declaredCounts.unverifiedCount += 1
  } else {
    throw new Error(`Unknown verification level "${level}" for ${skill.id}.`)
  }
}

/**
 * @param {string} directory
 * @param {string} label
 * @returns {number}
 */
const directoryCount = (directory, label) => {
  if (!existsSync(directory)) throw new Error(`Missing ${label} directory: ${directory}`)
  return readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    .length
}

const actual = {
  asOf: inventoryDate,
  inventoryEvidence: summaryRelativePath,
  workflowVerifiedCount: summary.totals.workflowVerified,
  syntaxOkCount: summary.totals.syntaxOk,
  referenceOnlyCount: summary.totals.referenceOnly,
  dependencyBlockedCount: summary.totals.dependencyBlocked,
  rRuntimeUnavailableCount: summary.totals.rRuntimeUnavailable,
  unverifiedCount: summary.totals.unverified,
  quarantinedCount: directoryCount(quarantinePath, 'skill quarantine'),
  upstreamEvalReportsMoved: directoryCount(upstreamReportsPath, 'upstream evaluation report')
}
const recorded = manifest.somaAudit ?? {}
const mismatches = Object.entries(actual).filter(([key, value]) => recorded[key] !== value)
const declaredMismatches = Object.entries(declaredCounts).filter(
  ([key, value]) => recorded.declaredVerificationCounts?.[key] !== value
)
const missingEvidence = summary.totals.declaredWorkflowEvidenceMissing ?? 0

if (mismatches.length > 0) {
  console.error('manifest.somaAudit is stale.')
  for (const [key, value] of mismatches) {
    console.error(`${key}: manifest=${String(recorded[key])} actual=${String(value)}`)
  }
  process.exitCode = 1
}
if (declaredMismatches.length > 0) {
  console.error('manifest.somaAudit.declaredVerificationCounts is stale.')
  for (const [key, value] of declaredMismatches) {
    console.error(
      `${key}: manifest=${String(recorded.declaredVerificationCounts?.[key])} actual=${String(value)}`
    )
  }
  process.exitCode = 1
}
if (missingEvidence > 0) {
  console.error(
    `${missingEvidence} Skill(s) declare workflowPassed=true but their evidencePath does not exist.`
  )
  process.exitCode = 1
}

if (process.exitCode !== 1) {
  console.log(
    `Soma skill audit is current (${inventoryDate}, ${summary.environment?.r === 'unavailable' ? 'R unavailable' : 'R available'}): ` +
      `executed workflow-verified=${actual.workflowVerifiedCount}, syntax-ok=${actual.syntaxOkCount}, ` +
      `reference-only=${actual.referenceOnlyCount}, dependency-blocked=${actual.dependencyBlockedCount}, ` +
      `r-runtime-unavailable=${actual.rRuntimeUnavailableCount}, unverified=${actual.unverifiedCount}; ` +
      `declared syntax-ok=${declaredCounts.syntaxOkCount}, unverified=${declaredCounts.unverifiedCount}`
  )
}
