// Produce the ledger and manifest for an approved internal unsigned Windows release.
//
// The normal ledger CLI intentionally refuses to write a manifest when any blocker is present.
// This script exists for the documented internal-unsigned exception: it still records every
// blocker, still marks releaseEligible=false, and refuses to run unless the Authenticode report
// says the exact installer bytes are unsigned. It never turns a release eligible.
import { createHash } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import {
  buildReleaseLedger,
  buildReleaseManifest,
  finalizeReleaseLedger
} from './soma-release-ledger.mjs'

const sha256 = (value) => createHash('sha256').update(value).digest('hex')

const value = (argv, name, fallback) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}

export function finalizeInternalUnsignedRelease({
  repoRoot = resolve(process.cwd()),
  distDirectory,
  websiteRoot = join(repoRoot, 'website'),
  previousVersion,
  initialRelease = false,
  allowNonRuntimeSourceCommits = false,
  allowDirty = false
}) {
  const dist = resolve(distDirectory)
  const reportPath = join(dist, 'windows-authenticode.json')
  if (!existsSync(reportPath))
    throw new Error(`Missing unsigned Authenticode report: ${reportPath}`)

  const ledger = buildReleaseLedger({
    repoRoot,
    distDirectory: dist,
    websiteRoot,
    previousVersion,
    initialRelease,
    allowNonRuntimeSourceCommits,
    windowsSignatureReportPath: reportPath,
    excludedAssetPaths: [
      join(dist, 'release-ledger.json'),
      join(dist, 'release-manifest.json'),
      join(dist, 'release-manifest.json.sha256')
    ]
  })
  finalizeReleaseLedger(ledger)

  const codes = new Set(ledger.blockers.map((entry) => entry.code))
  if (!codes.has('WINDOWS_INSTALLER_UNSIGNED'))
    throw new Error('Internal unsigned finalization requires an unsigned Authenticode report')
  for (const code of [
    'WINDOWS_SIGNATURE_REPORT_MISSING',
    'WINDOWS_SIGNATURE_REPORT_MISMATCH',
    'WINDOWS_SIGNATURE_UNKNOWN'
  ]) {
    if (codes.has(code))
      throw new Error(`Internal unsigned finalization cannot proceed with ${code}`)
  }

  const ledgerPath = join(dist, 'release-ledger.json')
  const ledgerText = `${JSON.stringify(ledger, null, 2)}\n`
  writeFileSync(ledgerPath, ledgerText)

  const manifest = buildReleaseManifest(ledger, {
    ledgerPath: 'dist/release-ledger.json',
    ledgerSha256: sha256(Buffer.from(ledgerText)),
    allowDirtyProvenance: allowDirty,
    allowDirtyWebsite: allowDirty
  })
  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`
  writeFileSync(join(dist, 'release-manifest.json'), manifestText)
  writeFileSync(
    join(dist, 'release-manifest.json.sha256'),
    `${sha256(Buffer.from(manifestText))}  release-manifest.json\n`
  )

  console.log(
    `[internal-release] releaseEligible=${ledger.releaseEligible} blockers=${ledger.blockers.length}`
  )
  for (const blocker of ledger.blockers)
    console.log(`[internal-release] ${blocker.code}: ${blocker.detail}`)
  return { ledger, manifest }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/'))) {
  const argv = process.argv.slice(2)
  const dist = value(argv, '--dist', join(process.cwd(), 'dist'))
  const previousVersion = value(argv, '--previous-version')
  finalizeInternalUnsignedRelease({
    repoRoot: resolve(process.cwd()),
    distDirectory: dist,
    previousVersion,
    initialRelease: argv.includes('--initial-release'),
    allowNonRuntimeSourceCommits: argv.includes('--allow-non-runtime-source-commits'),
    allowDirty: argv.includes('--allow-dirty')
  })
}
