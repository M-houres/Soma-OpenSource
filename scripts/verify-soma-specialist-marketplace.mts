#!/usr/bin/env node
// Verify the signed Soma Specialist marketplace locally or against production.
//
//   node --import tsx scripts/verify-soma-specialist-marketplace.mts --dir website/specialist-marketplace/v2
//   node --import tsx scripts/verify-soma-specialist-marketplace.mts --live

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'
import {
  marketplaceKeyFingerprint,
  parseMarketplaceRelease,
  parseMarketplaceRoot,
  parseMarketplaceSignature,
  sha256,
  verifyMarketplaceRoot
} from '../src/main/specialist/marketplace/protocol.ts'
import { SOMA_CLOUD_MARKETPLACE_SOURCE } from '../src/main/specialist/marketplace/soma-cloud-source.ts'
import { SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER } from './soma-specialist-prompt-contract.mjs'

const args = process.argv.slice(2)
const option = (name: string): string | undefined => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const live = args.includes('--live')
const base = (option('--base') ?? SOMA_CLOUD_MARKETPLACE_SOURCE.metadataBaseUrls[0]).replace(
  /\/?$/,
  '/'
)
const directory = path.resolve(option('--dir') ?? 'website/specialist-marketplace/v2')
const trust = SOMA_CLOUD_MARKETPLACE_SOURCE.trustedKeys
const repositoryManifest = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, '..', 'resources', 'specialists', 'manifest.json'),
    'utf8'
  )
) as {
  specialists: Array<{ id: string; preinstall?: boolean; version: string }>
}

const fetchBytes = async (relativePath: string): Promise<Uint8Array> => {
  const response = await fetch(new URL(relativePath, base), {
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000)
  })
  if (!response.ok) {
    throw new Error(`${relativePath} -> HTTP ${response.status}`)
  }
  return new Uint8Array(await response.arrayBuffer())
}

const readBytes = async (relativePath: string): Promise<Uint8Array> =>
  live ? fetchBytes(relativePath) : new Uint8Array(readFileSync(path.join(directory, relativePath)))

const rootBytes = await readBytes('marketplace.json')
const signatureBytes = await readBytes('marketplace.json.sig')
const root = parseMarketplaceRoot(rootBytes)
const signature = parseMarketplaceSignature(signatureBytes)

if (!Object.hasOwn(trust, signature.key_id) || trust[signature.key_id] !== signature.public_key) {
  throw new Error('Marketplace signature key is not trusted by this Soma build.')
}
if (!verifyMarketplaceRoot(rootBytes, signature)) {
  throw new Error('Marketplace root signature is invalid.')
}

const failures: { id: string; error: string }[] = []
let descriptorsVerified = 0
let artifactsVerified = 0
let packagesVerified = 0

const liveVersions = new Map(
  root.specialists.map((specialist) => [specialist.id, specialist.latest.version])
)
const repositoryCloud = new Map(
  repositoryManifest.specialists
    .filter((specialist) => specialist.preinstall !== true)
    .map((specialist) => [specialist.id, specialist.version])
)
if (live) {
  for (const [id, version] of repositoryCloud) {
    const liveVersion = liveVersions.get(id)
    if (!liveVersion) {
      failures.push({ id, error: 'repository Specialist is missing from the live marketplace' })
    } else if (liveVersion !== version) {
      failures.push({
        id,
        error: `live marketplace has ${liveVersion}; repository expects ${version}`
      })
    }
  }
  for (const id of liveVersions.keys()) {
    if (!repositoryCloud.has(id)) {
      failures.push({ id, error: 'live marketplace Specialist is missing from the repository' })
    }
  }
}

for (const specialist of root.specialists) {
  try {
    const releaseBytes = await readBytes(specialist.latest.release.path)
    if (sha256(releaseBytes) !== specialist.latest.release.sha256) {
      throw new Error('release digest does not match the signed root')
    }
    descriptorsVerified += 1

    const release = parseMarketplaceRelease(releaseBytes)
    if (release.specialist_id !== specialist.id || release.version !== specialist.latest.version) {
      throw new Error('release identity does not match the signed root')
    }

    const artifactBytes = await readBytes(release.artifact.path)
    if (artifactBytes.byteLength !== release.artifact.compressed_bytes) {
      throw new Error('artifact size does not match the release descriptor')
    }
    if (sha256(artifactBytes) !== release.artifact.sha256) {
      throw new Error('artifact digest does not match the release descriptor')
    }
    artifactsVerified += 1

    const archive = unzipSync(artifactBytes)
    const manifestBytes = archive['manifest.json']
    const specialistBytes = archive['specialist.json']
    if (!manifestBytes || !specialistBytes) {
      throw new Error('artifact is missing manifest.json or specialist.json')
    }
    const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as {
      id?: unknown
      version?: unknown
    }
    const packageSpecialist = JSON.parse(new TextDecoder().decode(specialistBytes)) as {
      display_name?: unknown
      description?: unknown
      system_prompt?: unknown
    }
    if (
      manifest.id !== specialist.id ||
      manifest.version !== specialist.latest.version ||
      typeof packageSpecialist.display_name !== 'string' ||
      typeof packageSpecialist.description !== 'string' ||
      typeof packageSpecialist.system_prompt !== 'string'
    ) {
      throw new Error('artifact identity does not match the release')
    }
    if (!packageSpecialist.system_prompt.includes(SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER)) {
      throw new Error('artifact Specialist prompt is missing the shared operating contract')
    }
    for (const skill of release.skills) {
      if (!archive[`skills/${skill.name}/SKILL.md`]) {
        throw new Error(`artifact is missing Skill document ${skill.name}`)
      }
    }
    packagesVerified += 1
  } catch (error) {
    failures.push({
      id: specialist.id,
      error: error instanceof Error ? error.message : String(error)
    })
  }
}

const summary = {
  mode: live ? 'live' : 'local',
  base,
  revision: root.revision,
  specialists: root.specialists.length,
  descriptorsVerified,
  artifactsVerified,
  packagesVerified,
  keyId: signature.key_id,
  keyFingerprint: marketplaceKeyFingerprint(signature.public_key),
  repositoryAlignment: live
    ? {
        specialists: repositoryCloud.size,
        failures: failures.filter(
          (failure) =>
            failure.error.includes('repository expects') ||
            failure.error.includes('repository Specialist') ||
            failure.error.includes('repository')
        ).length
      }
    : undefined,
  failureCount: failures.length,
  failures
}

process.stdout.write(JSON.stringify(summary, null, 2) + '\n')
process.exitCode =
  failures.length > 0 ||
  descriptorsVerified !== root.specialists.length ||
  artifactsVerified !== root.specialists.length ||
  packagesVerified !== root.specialists.length
    ? 1
    : 0
