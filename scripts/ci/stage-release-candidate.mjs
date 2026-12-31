/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Assemble the exact release-candidate layout the runtime ledger expects from the merged
// multi-platform GitHub Actions artifacts. This is deliberately stricter than copying files: it
// refuses to continue unless the Windows provenance attestation, packaged provenance, migration
// certification and the complete stable installer/feed set are present, then writes version.json and
// lets the ledger produce the eligible release manifest.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { buildManifest, readReleaseNotes } from '../generate-version-manifest.mjs'
import { writeReleaseChecksumManifest } from '../release-checksums.mjs'

const INSTALLER = /\.(?:exe|blockmap|dmg|zip|AppImage|deb|rpm)$/i
const FEED = /^(?:latest(?:-linux(?:-arm64)?)?|.*-mac)\.yml$/i
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function selectReleaseArtifacts(names) {
  return [
    ...new Set(
      names.filter((name) => INSTALLER.test(name) || FEED.test(name) || name === 'SHA256SUMS.txt')
    )
  ].sort()
}

export function locateSupportingFile(directory, candidates) {
  for (const candidate of candidates) {
    const path = join(directory, candidate)
    if (existsSync(path) && statSync(path).isFile()) return path
  }
  return null
}

function walk(directory, depth = 0) {
  if (depth > 4) return []
  const entries = readdirSync(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isFile()) files.push(path)
    else if (entry.isDirectory()) files.push(...walk(path, depth + 1))
  }
  return files
}

export function findPackagedProvenance(directory) {
  const direct = locateSupportingFile(directory, [
    'soma-build-provenance.packaged.json',
    'win-unpacked/resources/soma-build-provenance.json'
  ])
  if (direct) return direct
  return (
    walk(directory).find((path) =>
      path.replaceAll('\\', '/').endsWith('/win-unpacked/resources/soma-build-provenance.json')
    ) ?? null
  )
}

export function findMigrationCertification(directory) {
  const direct = locateSupportingFile(directory, [
    'database-migration-certification-windows-x64.json',
    'database-migration-certification-windows.json',
    'database-migration-certification-win.json',
    'database-migration-certification.json'
  ])
  if (direct) return direct
  return (
    walk(directory).find((path) =>
      /database-migration-certification-(?:windows-x64|windows|win)\.json$/i.test(path)
    ) ?? null
  )
}

export function findWindowsAuthenticodeReport(directory) {
  const direct = locateSupportingFile(directory, ['windows-authenticode.json'])
  if (direct) return direct
  // Downloaded workflow artifacts may keep their own folder (dist/windows-authenticode.json).
  return walk(directory).find((path) => path.endsWith('windows-authenticode.json')) ?? null
}

// The report is written by the Windows build runner after Get-AuthenticodeSignature verified the
// installer. Publication must consume that record rather than a caller's "signed" string, and it
// must describe the exact installer bytes staged for the manifest.
export function assertWindowsAuthenticodeReport(path, installerPath) {
  let report
  try {
    report = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error('Windows Authenticode report is not valid JSON')
  }
  if (report?.schemaVersion !== 1 || report?.kind !== 'windows-authenticode-verification') {
    throw new Error('Windows Authenticode report has an unsupported shape')
  }
  if (report.status !== 'valid') {
    throw new Error(`Windows Authenticode report is not a passed verification: ${report.status}`)
  }
  const sha256 = createHash('sha256').update(readFileSync(installerPath)).digest('hex')
  if (report.installer?.name !== installerPath.split(/[\\/]/).pop()) {
    throw new Error('Windows Authenticode report names a different installer')
  }
  if (report.installer?.sha256 !== sha256) {
    throw new Error('Windows Authenticode report does not match the staged installer bytes')
  }
  return report
}

export function stageReleaseCandidate({
  artifactsDirectory,
  outputDirectory,
  repoRoot,
  version,
  previousVersion,
  initialRelease = false,
  cdnBase,
  prefix,
  releaseDate = new Date().toISOString(),
  notesDirectory
}) {
  if (!STABLE_VERSION.test(version)) throw new Error(`Invalid stable version: ${version}`)
  if (!initialRelease && !STABLE_VERSION.test(previousVersion ?? '')) {
    throw new Error('A previous stable version is required unless --initial-release is set')
  }
  if (!cdnBase || !prefix) throw new Error('CDN_BASE_URL and S3_PREFIX are required')

  const artifacts = resolve(artifactsDirectory)
  const output = resolve(outputDirectory)
  if (!existsSync(artifacts)) throw new Error(`Artifact directory is missing: ${artifacts}`)
  if (existsSync(output) && readdirSync(output).length > 0) {
    throw new Error(`Output directory must be empty: ${output}`)
  }
  mkdirSync(output, { recursive: true })

  const selected = selectReleaseArtifacts(readdirSync(artifacts))
  const required = [
    `Soma-${version}-win-x64-setup.exe`,
    `Soma-${version}-win-x64-setup.exe.blockmap`,
    'latest.yml',
    'SHA256SUMS.txt'
  ]
  for (const name of required) {
    if (!selected.includes(name)) throw new Error(`Missing release artifact: ${name}`)
  }
  for (const name of selected) copyFileSync(join(artifacts, name), join(output, name))

  const provenance = locateSupportingFile(artifacts, ['soma-build-provenance.json'])
  if (!provenance) throw new Error('Missing Windows build provenance attestation')
  const packagedProvenance = findPackagedProvenance(artifacts)
  if (!packagedProvenance) throw new Error('Missing packaged Windows build provenance')
  const migration = findMigrationCertification(artifacts)
  if (!migration) throw new Error('Missing database migration certification')
  const authenticode = findWindowsAuthenticodeReport(artifacts)
  if (!authenticode) {
    throw new Error(
      'Missing windows-authenticode.json; a stable release cannot claim a signature that was not verified'
    )
  }
  assertWindowsAuthenticodeReport(
    authenticode,
    join(artifacts, `Soma-${version}-win-x64-setup.exe`)
  )

  copyFileSync(provenance, join(output, 'soma-build-provenance.json'))
  mkdirSync(join(output, 'win-unpacked', 'resources'), { recursive: true })
  copyFileSync(
    packagedProvenance,
    join(output, 'win-unpacked', 'resources', 'soma-build-provenance.json')
  )
  copyFileSync(migration, join(output, 'database-migration-certification.json'))
  copyFileSync(authenticode, join(output, 'windows-authenticode.json'))

  const notes = notesDirectory ?? join(repoRoot, 'release-notes', version)
  if (!existsSync(notes)) throw new Error(`Release notes are missing: ${notes}`)
  const releaseNotes = readReleaseNotes(notes)
  const manifest = buildManifest({
    dir: output,
    version,
    ...releaseNotes,
    releaseDate,
    cdnBase,
    prefix,
    requireComplete: true
  })
  writeFileSync(join(output, 'version.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  // The build artifact checksum list predates version.json and the verification reports. Rewrite
  // it from the complete candidate before the ledger hashes it; generated manifest files are
  // intentionally excluded because they depend on SHA256SUMS.txt itself.
  writeReleaseChecksumManifest({
    directory: output,
    requiredFiles: [
      `Soma-${version}-win-x64-setup.exe`,
      `Soma-${version}-win-x64-setup.exe.blockmap`,
      'latest.yml',
      'version.json',
      'soma-build-provenance.json',
      'database-migration-certification.json',
      'windows-authenticode.json'
    ],
    optionalFiles: selected.filter((name) => name !== 'SHA256SUMS.txt')
  })

  const ledgerArgs = [
    'scripts/soma-release-ledger.mjs',
    '--repo-root',
    repoRoot,
    '--dist',
    output,
    '--website-root',
    join(repoRoot, 'website'),
    '--windows-signature-report',
    join(output, 'windows-authenticode.json'),
    '--require-eligible',
    '--output',
    join(output, 'release-ledger.json'),
    '--manifest-output',
    join(output, 'release-manifest.json')
  ]
  if (initialRelease) ledgerArgs.push('--initial-release')
  else ledgerArgs.push('--previous-version', previousVersion)
  execFileSync(process.execPath, ledgerArgs, { cwd: repoRoot, stdio: 'inherit' })

  execFileSync(
    process.execPath,
    [
      'scripts/verify-soma-release-manifest.mjs',
      '--repo-root',
      repoRoot,
      '--dist',
      output,
      '--manifest',
      join(output, 'release-manifest.json'),
      '--require-current-source',
      '--require-eligible'
    ],
    { cwd: repoRoot, stdio: 'inherit' }
  )

  for (const name of [
    'release-manifest.json',
    'release-manifest.json.sha256',
    'release-ledger.json',
    'version.json',
    'SHA256SUMS.txt',
    'soma-build-provenance.json',
    'database-migration-certification.json',
    'windows-authenticode.json'
  ]) {
    copyFileSync(join(output, name), join(artifacts, name))
  }

  return {
    manifest,
    manifestPath: join(output, 'release-manifest.json'),
    ledgerPath: join(output, 'release-ledger.json')
  }
}

const argumentValue = (argv, name, fallback) => {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`Usage: node scripts/ci/stage-release-candidate.mjs [options]

Options:
  --artifacts <path>              Merged build artifact directory (default: artifacts)
  --output <path>                 Candidate staging directory (default: dist)
  --repo-root <path>              Repository root (default: current directory)
  --version <semver>              Release version (default: package.json version)
  --previous-version <semver>     Previous stable version
  --initial-release               Mark this as the first stable release
  (signature state is derived from windows-authenticode.json in the merged artifacts)
  --release-date <iso>            version.json release timestamp
  -h, --help                      Show this help`)
    process.exitCode = 0
  } else {
    const repoRoot = resolve(argumentValue(argv, '--repo-root', process.cwd()))
    const version = argumentValue(
      argv,
      '--version',
      JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version
    )
    const result = stageReleaseCandidate({
      artifactsDirectory: argumentValue(argv, '--artifacts', join(repoRoot, 'artifacts')),
      outputDirectory: argumentValue(argv, '--output', join(repoRoot, 'dist')),
      repoRoot,
      version,
      previousVersion: argumentValue(argv, '--previous-version', undefined),
      initialRelease: argv.includes('--initial-release'),
      cdnBase: process.env.CDN_BASE_URL,
      prefix: process.env.S3_PREFIX,
      releaseDate: argumentValue(argv, '--release-date', new Date().toISOString())
    })
    console.log(
      `[release-candidate] staged ${result.manifest.version} manifest ${result.manifestPath}`
    )
  }
}
