/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Capture the exact source identity before electron-builder starts. The file is copied into the
// packaged app by electron-builder.yml, so the installed application carries the commit/tree it was
// built from instead of relying on whatever checkout happens to exist when the ledger is generated.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const BUILD_PROVENANCE_KIND = 'soma-build-provenance'
export const BUILD_PROVENANCE_ATTESTATION_KIND = 'soma-build-provenance-attestation'
export const BUILD_PROVENANCE_SCHEMA_VERSION = 1

const sha256File = (file) => {
  const hash = createHash('sha256')
  hash.update(readFileSync(file))
  return hash.digest('hex')
}

const git = (repoRoot, args) =>
  execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8' }).trim()

export function readSourceIdentity(repoRoot) {
  const commit = git(repoRoot, ['rev-parse', 'HEAD'])
  const tree = git(repoRoot, ['rev-parse', 'HEAD^{tree}'])
  const branch = git(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const status = git(repoRoot, ['status', '--porcelain=v1', '--untracked-files=all'])
  const dirtyEntries = status ? status.split(/\r?\n/).filter(Boolean).length : 0
  return { commit, tree, branch, dirty: dirtyEntries > 0, dirtyEntries }
}

export function createBuildProvenance({
  repoRoot,
  platform = process.platform,
  arch = process.arch,
  startedAt = new Date().toISOString()
}) {
  const packageJson = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))
  const dependencyLockPath = join(repoRoot, 'package-lock.json')
  return {
    schemaVersion: BUILD_PROVENANCE_SCHEMA_VERSION,
    kind: BUILD_PROVENANCE_KIND,
    product: {
      name: packageJson.productName ?? packageJson.name,
      version: packageJson.version
    },
    source: readSourceIdentity(repoRoot),
    dependencyLock: {
      path: 'package-lock.json',
      sha256: sha256File(dependencyLockPath)
    },
    build: {
      startedAt,
      platform,
      arch,
      node: process.version,
      electron: packageJson.devDependencies?.electron ?? null,
      electronBuilder: packageJson.devDependencies?.['electron-builder'] ?? null
    }
  }
}

export function writeBuildProvenance({
  repoRoot,
  outDirectory = join(repoRoot, 'out'),
  platform = process.platform,
  arch = process.arch,
  startedAt = new Date().toISOString()
}) {
  const provenance = createBuildProvenance({ repoRoot, platform, arch, startedAt })
  mkdirSync(outDirectory, { recursive: true })
  const target = join(outDirectory, 'soma-build-provenance.json')
  writeFileSync(target, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8')
  return { target, provenance }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repoRoot = resolve(process.cwd())
  const { target, provenance } = writeBuildProvenance({ repoRoot })
  console.log(
    `[build-provenance] wrote ${target} commit=${provenance.source.commit.slice(0, 12)} tree=${provenance.source.tree.slice(0, 12)} dirty=${provenance.source.dirty}`
  )
}
