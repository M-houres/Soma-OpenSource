import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { validateOffsiteEvidence } from './lib/soma-offsite-evidence.mjs'

const evidenceIndex = process.argv.indexOf('--evidence')
const evidencePath = evidenceIndex === -1 ? undefined : process.argv[evidenceIndex + 1]
if (!evidencePath) {
  console.error(
    'Usage: node scripts/verify-soma-offsite-evidence.mjs --evidence <drill-evidence.json>'
  )
  process.exit(2)
}

let evidence
try {
  evidence = JSON.parse(readFileSync(resolve(evidencePath), 'utf8'))
} catch (error) {
  console.error('[offsite-drill] cannot read evidence: ' + error.message)
  process.exit(2)
}

const result = validateOffsiteEvidence(evidence)
if (!result.ok) {
  console.error('[offsite-drill] evidence is incomplete:')
  for (const error of result.errors) console.error('  - ' + error)
  process.exit(1)
}

console.log('[offsite-drill] evidence accepted: ' + result.summary.drillId)
console.log(
  '[offsite-drill] archive ' +
    result.summary.archiveBytes +
    ' bytes, sha256 ' +
    result.summary.archiveSha256
)
console.log(
  '[offsite-drill] restored ' + result.summary.tables + ' tables into ' + result.summary.database
)
