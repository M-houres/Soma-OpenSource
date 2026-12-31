/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Scaffolds the three GA evidence artifacts with deliberate TODO placeholders.
//
// The templates are intentionally invalid: every validator rejects TODO values, so an operator
// cannot turn a scaffold into a passing gate by doing nothing. The files exist to make the
// required schema visible at the canonical evidence path.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const GA_EVIDENCE_FILES = Object.freeze([
  'security.txt',
  'offsite-restore-drill.json',
  'alert-route-delivery.json'
])

const SECURITY_TXT_TEMPLATE = `# TODO: replace every TODO value, then publish at https://<domain>/.well-known/security.txt
# RFC 9116 requires Contact and Expires. Expires must be in the future and within one year.
Contact: mailto:TODO-security-contact@example.invalid
Expires: TODO-ISO-8601-TIMESTAMP
Canonical: https://TODO-domain.invalid/.well-known/security.txt
`

const OFFSITE_TEMPLATE = {
  schema: 'soma-offsite-restore-drill/v1',
  drillId: 'TODO-unique-drill-id',
  performedAt: 'TODO-ISO-8601-TIMESTAMP',
  operator: 'TODO-operator-name',
  source: {
    backupHost: 'TODO-backup-host',
    archiveFile: 'TODO-archive-file',
    archiveBytes: 0,
    archiveSha256: 'TODO-SHA256',
    backupCreatedAt: 'TODO-ISO-8601-TIMESTAMP'
  },
  readback: {
    downloadedFromOffsite: false,
    sha256: 'TODO-SHA256',
    bytes: 0,
    matched: false
  },
  restore: {
    isolatedHost: 'TODO-isolated-host',
    database: 'TODO-restore-database',
    restoredAt: 'TODO-ISO-8601-TIMESTAMP',
    tables: 0,
    markerVerified: false,
    productionUntouched: false
  },
  result: 'TODO-passed'
}

const ALERT_TEMPLATE = {
  schema: 'soma-alert-route-check/v1',
  checkedAt: 'TODO-ISO-8601-TIMESTAMP',
  incidentId: 'TODO-incident-id',
  liveDeliveryProven: false,
  routes: [
    {
      id: 'TODO-primary',
      host: 'TODO-primary.example.invalid',
      provider: 'generic',
      delivered: false,
      status: 0
    },
    {
      id: 'TODO-secondary',
      host: 'TODO-secondary.example.invalid',
      provider: 'generic',
      delivered: false,
      status: 0
    }
  ]
}

export const EVIDENCE_TEMPLATES = Object.freeze({
  'security.txt': SECURITY_TXT_TEMPLATE,
  'offsite-restore-drill.json': `${JSON.stringify(OFFSITE_TEMPLATE, null, 2)}\n`,
  'alert-route-delivery.json': `${JSON.stringify(ALERT_TEMPLATE, null, 2)}\n`
})

export function writeEvidenceTemplates(directory) {
  const target = resolve(directory)
  mkdirSync(target, { recursive: true })
  for (const name of GA_EVIDENCE_FILES) {
    writeFileSync(join(target, name), EVIDENCE_TEMPLATES[name], { flag: 'wx' })
  }
  return { directory: target, files: [...GA_EVIDENCE_FILES] }
}
