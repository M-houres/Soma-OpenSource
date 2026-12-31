#!/usr/bin/env node
/* Build self-contained Soma cloud specialist packages and a signed marketplace root. */
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { zipSync } from 'fflate'

const root = path.resolve(import.meta.dirname, '..')
const arg = (name, fallback) => {
  const index = process.argv.indexOf(name)
  return index > 0 ? path.resolve(process.argv[index + 1]) : fallback
}
const outRoot = arg('--out', path.join(root, '.artifacts', 'specialist-marketplace'))
const specialistsRoot = arg('--specialists', path.join(root, 'resources', 'specialists'))
const packagesRoot = arg('--skills', path.join(root, 'resources', 'skills'))
const catalogPath = arg('--catalog', path.join(specialistsRoot, 'seed-catalog.json'))
const privateKeyPath =
  process.env.SOMA_SPECIALIST_MARKETPLACE_PRIVATE_KEY ??
  (process.argv.includes('--private-key')
    ? path.resolve(process.argv[process.argv.indexOf('--private-key') + 1])
    : null)
const signingKeys = JSON.parse(
  readFileSync(path.join(root, 'resources', 'specialists', 'marketplace-signing-keys.json'), 'utf8')
)
const keyId = process.env.SOMA_SPECIALIST_MARKETPLACE_KEY_ID ?? signingKeys.activeKeyId
const commit = execSync('git rev-parse HEAD', { cwd: root, encoding: 'utf8' }).trim()
const repository = 'https://github.com/M-houres/Soma'
const license = 'Proprietary'
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const filesUnder = (directory) => {
  const result = []
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      const absolute = path.join(current, entry.name)
      if (entry.isDirectory()) walk(absolute)
      else if (entry.isFile()) result.push(absolute)
    }
  }
  walk(directory)
  return result.sort((a, b) => a.localeCompare(b))
}
const contentDigest = (files) => {
  const digest = createHash('sha256').update('OpenScience Skill content digest v1\0')
  const frame = (value) => {
    const bytes = Buffer.alloc(8)
    bytes.writeBigUInt64BE(BigInt(value))
    return bytes
  }
  for (const file of files) {
    digest
      .update(frame(Buffer.byteLength(file.relativePath)))
      .update(Buffer.from(file.relativePath))
      .update(frame(file.content.length))
      .update(file.content)
  }
  return digest.digest('hex')
}

const allDirectoryNames = readdirSync(specialistsRoot, { withFileTypes: true })
  .filter(
    (entry) => entry.isDirectory() && entry.name !== 'seed-packages' && entry.name !== 'template'
  )
  .map((entry) => entry.name)
  .sort()
if (allDirectoryNames.length === 0) throw new Error('No specialist directories found.')
const seedCatalog = readJson(catalogPath)
if (!Array.isArray(seedCatalog.specialists)) {
  throw new Error('seed-catalog.json must contain a specialists array.')
}
const cloudEntries = seedCatalog.specialists.filter((entry) => entry.preinstall !== true)
const idsFlag = process.argv.indexOf('--ids')
const onlyIds =
  idsFlag > 0
    ? new Set(
        String(process.argv[idsFlag + 1] ?? '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
      )
    : null
const selectedEntries = onlyIds
  ? seedCatalog.specialists.filter((entry) => onlyIds.has(entry.id))
  : cloudEntries
if (onlyIds && selectedEntries.length !== onlyIds.size) {
  const found = new Set(selectedEntries.map((entry) => entry.id))
  throw new Error(
    `Unknown Specialist ids: ${[...onlyIds].filter((id) => !found.has(id)).join(', ')}`
  )
}
const cloudDirectoryNames = selectedEntries.map((entry) => entry.directory ?? entry.id)
const registeredDirectoryNames = seedCatalog.specialists.map((entry) => entry.directory ?? entry.id)
if (cloudDirectoryNames.length === 0) throw new Error('No cloud Specialist entries found.')
if (new Set(cloudDirectoryNames).size !== cloudDirectoryNames.length) {
  throw new Error('seed-catalog.json contains duplicate cloud Specialist directories.')
}
const registeredDirectorySet = new Set(registeredDirectoryNames)
const unregisteredDirectories = allDirectoryNames.filter(
  (name) => !registeredDirectorySet.has(name)
)
if (unregisteredDirectories.length > 0) {
  throw new Error(
    `Specialist directories must be registered in seed-catalog.json: ${unregisteredDirectories.join(', ')}`
  )
}
const missingDirectories = cloudDirectoryNames.filter((name) => !allDirectoryNames.includes(name))
if (missingDirectories.length > 0) {
  throw new Error(
    `seed-catalog.json references missing Specialist directories: ${missingDirectories.join(', ')}`
  )
}
const skillManifest = readJson(path.join(root, 'resources', 'skills', 'manifest.json'))
const skillManifestById = new Map(skillManifest.skills.map((item) => [item.id, item]))

const packages = []
for (const name of cloudDirectoryNames.sort()) {
  const directory = path.join(specialistsRoot, name)
  const manifestPath = path.join(directory, 'manifest.json')
  const specialistPath = path.join(directory, 'specialist.json')
  if (!existsSync(manifestPath) || !existsSync(specialistPath)) {
    throw new Error(`${name}: manifest.json and specialist.json are required.`)
  }
  const manifest = readJson(manifestPath)
  const specialist = readJson(specialistPath)
  if (manifest.id !== name) throw new Error(`${name}: manifest id does not match directory.`)
  const displayName = String(specialist.display_name ?? '').trim()
  const summary = String(specialist.description ?? '').trim()
  if (!displayName) throw new Error(`${name}: specialist.json has no display_name.`)
  if (!summary) throw new Error(`${name}: specialist.json has no description.`)
  const version = String(manifest.version)
  const skillIds = [...new Set(specialist.skill_ids ?? [])]
  if (skillIds.length === 0) throw new Error(`${name}: specialist.json has no skill_ids.`)

  const archive = {}
  archive['manifest.json'] = new Uint8Array(readFileSync(manifestPath))
  archive['specialist.json'] = new Uint8Array(readFileSync(specialistPath))
  const skillMetadata = []
  for (const skillId of skillIds) {
    const skillRoot = path.join(packagesRoot, skillId)
    const documentPath = path.join(skillRoot, 'SKILL.md')
    if (!existsSync(documentPath)) throw new Error(`${name}: missing Skill ${skillId}`)
    const document = readFileSync(documentPath, 'utf8')
    const frontmatterName = /^name:\s*(.+)$/m.exec(document.slice(0, 4000))?.[1]?.trim()
    if (frontmatterName !== skillId) {
      throw new Error(`${name}: ${skillId}/SKILL.md declares name "${frontmatterName ?? ''}"`)
    }
    const files = filesUnder(skillRoot)
    let uncompressedBytes = 0
    const digestFiles = []
    for (const absolute of files) {
      const relativePath = path.relative(skillRoot, absolute).split(path.sep).join('/')
      const content = new Uint8Array(readFileSync(absolute))
      archive[`skills/${skillId}/${relativePath}`] = content
      digestFiles.push({ relativePath, content: Buffer.from(content) })
      uncompressedBytes += content.length
    }
    const manifestEntry = skillManifestById.get(skillId)
    skillMetadata.push({
      id: skillId,
      name: skillId,
      display_name: (manifestEntry?.name ?? skillId).slice(0, 160),
      description: (manifestEntry?.description ?? skillId).slice(0, 500),
      path: `skills/${skillId}`,
      content_digest: contentDigest(
        digestFiles.sort((a, b) => a.relativePath.localeCompare(b.relativePath))
      ),
      file_count: files.length,
      uncompressed_bytes: uncompressedBytes
    })
  }

  const archiveBytes = zipSync(archive, { level: 9 })
  const archiveSha = sha256(archiveBytes)
  const artifactPath = `specialists/${name}/${version}/${name}-${version}.zip`
  const artifactAbsolute = path.join(outRoot, artifactPath)
  mkdirSync(path.dirname(artifactAbsolute), { recursive: true })
  writeFileSync(artifactAbsolute, archiveBytes)

  const release = {
    schema_version: 1,
    specialist_id: name,
    version,
    source: { repository, commit, license },
    artifact: {
      path: artifactPath,
      github_release: { tag: `${name}-v${version}`, asset_name: `${name}-${version}.zip` },
      sha256: archiveSha,
      compressed_bytes: archiveBytes.length,
      uncompressed_bytes: Object.values(archive).reduce((sum, value) => sum + value.length, 0),
      file_count: Object.keys(archive).length
    },
    defaults: {
      skill_ids: skillIds,
      connector_ids: [...new Set(specialist.connector_ids ?? [])]
    },
    skills: skillMetadata,
    connectors: [...new Set(specialist.connector_ids ?? [])].map((id) => ({
      id,
      required: false,
      default_selected: true
    }))
  }
  const releaseRelative = `releases/${name}/${version}.json`
  const releaseText = JSON.stringify(release, null, 2) + '\n'
  mkdirSync(path.join(outRoot, 'releases', name), { recursive: true })
  writeFileSync(path.join(outRoot, releaseRelative), releaseText)
  packages.push({
    id: name,
    display_name: displayName.slice(0, 160),
    summary: summary.slice(0, 500),
    version,
    releaseRelative,
    releaseSha: sha256(Buffer.from(releaseText))
  })
}

const revision = process.env.SOMA_SPECIALIST_MARKETPLACE_REVISION ?? '1'
const catalog = {
  schema_version: 1,
  revision,
  marketplace: { id: 'soma', name: 'Soma 云端专家市场' },
  specialists: packages.map((item) => ({
    id: item.id,
    display_name: item.display_name,
    summary: item.summary,
    publisher: { id: 'soma', name: 'Soma', url: 'https://soma.restin.top' },
    latest: {
      version: item.version,
      release: { path: item.releaseRelative, sha256: item.releaseSha }
    }
  }))
}
const catalogBytes = Buffer.from(JSON.stringify(catalog, null, 2) + '\n')
writeFileSync(path.join(outRoot, 'marketplace.json'), catalogBytes)

if (privateKeyPath) {
  const key = createPrivateKey(readFileSync(privateKeyPath))
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error('The Specialist Marketplace signing key must be Ed25519.')
  }
  const derivedPublicKey = createPublicKey(key)
    .export({ type: 'spki', format: 'der' })
    .toString('base64')
  if (signingKeys.keys[keyId] !== derivedPublicKey) {
    throw new Error(
      `Signing key ${keyId} does not match the trusted public key in marketplace-signing-keys.json.`
    )
  }
  const signature = {
    schema_version: 1,
    algorithm: 'ed25519',
    key_id: keyId,
    public_key: derivedPublicKey,
    signature: sign(null, catalogBytes, key).toString('base64')
  }
  writeFileSync(
    path.join(outRoot, 'marketplace.json.sig'),
    JSON.stringify(signature, null, 2) + '\n'
  )
} else {
  process.stderr.write('warning: no --private-key; marketplace.json.sig was not written.\n')
}

const report = {
  specialistCount: packages.length,
  revision,
  marketplaceSha256: sha256(catalogBytes),
  specialists: packages.map(({ id, version, releaseRelative, releaseSha }) => ({
    id,
    version,
    release: releaseRelative,
    releaseSha256: releaseSha
  }))
}
writeFileSync(path.join(outRoot, 'build-report.json'), JSON.stringify(report, null, 2) + '\n')
process.stdout.write(JSON.stringify(report, null, 2) + '\n')
