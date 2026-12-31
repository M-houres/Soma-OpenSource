import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { zipSync } from 'fflate'
import { marketplaceContentDigest } from '../../src/main/skill-marketplace/package'

const FIXTURE_ROOT = resolve(__dirname, 'skill-marketplace')
const OFFICIAL_MARKETPLACE_PATH = '/skill-marketplace/v1/'

export const SKILL_MARKETPLACE_FIXTURE_SKILL_ID = 'prognostic-biomarker-protocol-designer'

const contentType = (path: string): string => {
  if (extname(path) === '.zip') return 'application/zip'
  if (extname(path) === '.json') return 'application/json; charset=utf-8'
  return 'application/octet-stream'
}

export type SignedSkillMarketplaceFixture = Readonly<{
  origin: string
  requests: () => number
  close: () => Promise<void>
}>

export type SkillMarketplaceTestSigner = Readonly<{
  source: Readonly<{
    baseUrl: string
    keyId: string
    publicKey: string
  }>
  sign: (bytes: Uint8Array) => Buffer
}>

export type RevocableSkillMarketplaceFixture = SignedSkillMarketplaceFixture &
  Readonly<{
    setVersion: (version: '1.0.0' | '1.1.0', revokedVersion?: '1.0.0' | '1.1.0') => Promise<void>
    root: string
  }>

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')
const prettyJson = (value: unknown): Buffer =>
  Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')

export const createSkillMarketplaceTestSigner = (): SkillMarketplaceTestSigner => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const keyId = `soma-skills-e2e-${sha256(Buffer.from(Date.now().toString())).slice(0, 12)}`
  const encodedPublicKey = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
  return {
    source: {
      baseUrl: 'https://soma.restin.top/skill-marketplace/v1/',
      keyId,
      publicKey: encodedPublicKey
    },
    sign: (bytes) =>
      Buffer.from(
        JSON.stringify({
          schema_version: 1,
          algorithm: 'ed25519',
          key_id: keyId,
          public_key: encodedPublicKey,
          signature: sign(null, bytes, privateKey as KeyObject).toString('base64')
        })
      )
  }
}

type FixtureRelease = Readonly<{
  id: string
  version: '1.0.0' | '1.1.0'
  files: readonly { relativePath: string; content: Buffer }[]
  artifact: Buffer
  packageDescriptor: { content_sha256: string; file_count: number; uncompressed_bytes: number }
  listing: { artifact: { path: string } } & Record<string, unknown>
  releaseBytes: Buffer
  releasePath: string
}>

const buildRelease = (
  id: string,
  version: '1.0.0' | '1.1.0'
): FixtureRelease => {
  const files = [
    {
      relativePath: 'SKILL.md',
      content: Buffer.from(
        `---\nname: ${id}\ndescription: Signed revocation boundary fixture ${version}\n---\n\nUse the signed revocation boundary fixture at ${version}.\n`
      )
    }
  ]
  const artifact = Buffer.from(
    zipSync(Object.fromEntries(files.map((file) => [`${id}/${file.relativePath}`, file.content])))
  )
  const artifactSha256 = sha256(artifact)
  const contentSha256 = marketplaceContentDigest(files)
  const packageDescriptor = {
    content_sha256: contentSha256,
    file_count: files.length,
    uncompressed_bytes: files.reduce((sum, file) => sum + file.content.byteLength, 0)
  }
  const commit = 'a'.repeat(40)
  const releasePath = `releases/${id}/${version}.json`
  const releaseBytes = prettyJson({
    schema_version: 1,
    protocol: 'openscience-skill-marketplace',
    skill: {
      id,
      version,
      display_name: 'Revocation boundary fixture',
      summary: `Signed fixture for version ${version} revocation and rollback coverage.`,
      category: 'Data Analysis',
      source: {
        repository: 'https://github.com/aipoch/medical-research-skills',
        commit,
        path: `e2e-fixtures/${id}`
      },
      publisher: { id: 'soma-e2e', name: 'Soma E2E', url: 'https://soma.restin.top' },
      license: {
        expression: 'MIT',
        evidence: [
          {
            url: `https://github.com/aipoch/medical-research-skills/blob/${commit}/LICENSE`,
            sha256: sha256(Buffer.from('fixture license evidence'))
          }
        ],
        review: { reviewed_by: 'Soma E2E', reviewed_on: '2026-10-23' }
      }
    },
    package: packageDescriptor,
    artifact: {
      path: `shards/${artifactSha256}.zip`,
      sha256: artifactSha256,
      bytes: artifact.byteLength,
      skill_path: id
    }
  })
  const listing = {
    id,
    version,
    display_name: 'Revocation boundary fixture',
    summary: `Signed fixture for version ${version} revocation and rollback coverage.`,
    category: 'Data Analysis',
    source: {
      repository: 'https://github.com/aipoch/medical-research-skills',
      commit,
      path: `e2e-fixtures/${id}`
    },
    publisher: { id: 'soma-e2e', name: 'Soma E2E', url: 'https://soma.restin.top' },
    license: 'MIT',
    release: { path: releasePath, sha256: sha256(releaseBytes) },
    artifact: {
      path: `shards/${artifactSha256}.zip`,
      sha256: artifactSha256,
      bytes: artifact.byteLength,
      skill_path: id
    },
    content_sha256: contentSha256
  }
  return {
    id,
    version,
    files,
    artifact,
    packageDescriptor,
    listing,
    releaseBytes,
    releasePath
  }
}

export const startRevocableSkillMarketplaceFixture = async (
  signer: SkillMarketplaceTestSigner,
  id = 'revocation-boundary-fixture'
): Promise<RevocableSkillMarketplaceFixture> => {
  const root = resolve(__dirname, '.skill-marketplace-runtime', id)
  await rm(root, { recursive: true, force: true })
  await mkdir(root, { recursive: true })
  const releases = new Map([
    ['1.0.0', buildRelease(id, '1.0.0')],
    ['1.1.0', buildRelease(id, '1.1.0')]
  ])

  const setVersion = async (
    version: '1.0.0' | '1.1.0',
    revokedVersion?: '1.0.0' | '1.1.0'
  ): Promise<void> => {
    await rm(root, { recursive: true, force: true })
    await mkdir(join(root, 'indexes'), { recursive: true })
    await mkdir(join(root, 'releases', id), { recursive: true })
    await mkdir(join(root, 'shards'), { recursive: true })
    const release = releases.get(version)!
    for (const candidate of releases.values()) {
      await writeFile(
        join(root, candidate.releasePath),
        candidate.releaseBytes
      )
      await writeFile(
        join(root, candidate.listing.artifact.path),
        candidate.artifact
      )
    }
    const indexBytes = prettyJson({
      schema_version: 1,
      releases: [release].map((candidate) => ({
        path: candidate.releasePath,
        sha256: sha256(candidate.releaseBytes)
      }))
    })
    const indexPath = `indexes/${sha256(indexBytes)}.json`
    await writeFile(join(root, indexPath), indexBytes)
    const body = {
      schema_version: 1,
      protocol: 'openscience-skill-marketplace',
      marketplace: { id: 'openscience-skills', name: 'Soma E2E Skills' },
      skills: [release.listing],
      release_index: { path: indexPath, sha256: sha256(indexBytes) },
      previous_revision: null
    }
    const revision = sha256(prettyJson(body))
    const marketplaceBytes = prettyJson({ ...body, revision })
    await writeFile(join(root, 'marketplace.json'), marketplaceBytes)
    await writeFile(join(root, 'marketplace.json.sig'), signer.sign(marketplaceBytes))

    if (!revokedVersion) {
      await rm(join(root, 'revocations.json'), { force: true })
      await rm(join(root, 'revocations.json.sig'), { force: true })
      return
    }
    const revocationBody = {
      schema_version: 1,
      protocol: 'soma-skill-revocations',
      generated_at: '2026-10-23T12:00:00.000Z',
      previous_revision: null,
      revocations: [
        {
          id,
          version: revokedVersion,
          reason: 'security',
          revoked_at: '2026-10-23T12:00:00.000Z'
        }
      ]
    }
    const revocationBytes = prettyJson({
      ...revocationBody,
      revision: sha256(prettyJson(revocationBody))
    })
    await writeFile(join(root, 'revocations.json'), revocationBytes)
    await writeFile(join(root, 'revocations.json.sig'), signer.sign(revocationBytes))
  }

  await setVersion('1.0.0')
  const server = await startSignedSkillMarketplaceFixture(root)
  return {
    ...server,
    root,
    setVersion,
    close: async () => {
      await server.close()
      await rm(root, { recursive: true, force: true })
    }
  }
}

// Mirrors the signed production catalog through the Node transport only. The application still
// verifies the pinned key, revision, descriptor, package digest and content digest.
export const startSignedSkillMarketplaceFixture =
  async (fixtureRoot = FIXTURE_ROOT): Promise<SignedSkillMarketplaceFixture> => {
    let requests = 0
    const server = createServer(async (request, response) => {
      requests += 1
      if (request.method !== 'GET') {
        response.writeHead(405, { allow: 'GET' })
        response.end()
        return
      }
      let requested: URL
      try {
        const encoded = new URL(request.url ?? '/', 'http://fixture.invalid').pathname.slice(1)
        requested = new URL(decodeURIComponent(encoded))
      } catch {
        response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
        response.end('Invalid marketplace request')
        return
      }
      if (
        requested.protocol !== 'https:' ||
        requested.hostname !== 'soma.restin.top' ||
        !requested.pathname.startsWith(OFFICIAL_MARKETPLACE_PATH)
      ) {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        response.end('Marketplace fixture path not found')
        return
      }
      const relativePath = decodeURIComponent(
        requested.pathname.slice(OFFICIAL_MARKETPLACE_PATH.length)
      )
      const target = resolve(fixtureRoot, relativePath)
      if (!target.startsWith(`${fixtureRoot}${sep}`)) {
        response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
        response.end('Marketplace fixture path rejected')
        return
      }
      try {
        const bytes = await readFile(target)
        const range = request.headers.range
        if (range !== undefined) {
          const match = /^bytes=(\d+)-(\d*)$/u.exec(range)
          if (!match) {
            response.writeHead(416, {
              'content-range': `bytes */${bytes.byteLength}`,
              'accept-ranges': 'bytes'
            })
            response.end()
            return
          }
          const start = Number(match[1])
          const requestedEnd = match[2] ? Number(match[2]) : bytes.byteLength - 1
          const end = Math.min(requestedEnd, bytes.byteLength - 1)
          if (
            !Number.isSafeInteger(start) ||
            !Number.isSafeInteger(requestedEnd) ||
            start < 0 ||
            start >= bytes.byteLength ||
            end < start
          ) {
            response.writeHead(416, {
              'content-range': `bytes */${bytes.byteLength}`,
              'accept-ranges': 'bytes'
            })
            response.end()
            return
          }
          const selected = bytes.subarray(start, end + 1)
          response.writeHead(206, {
            'content-type': contentType(target),
            'content-length': String(selected.byteLength),
            'content-range': `bytes ${start}-${end}/${bytes.byteLength}`,
            'accept-ranges': 'bytes',
            'cache-control': 'no-store'
          })
          response.end(selected)
          return
        }
        response.writeHead(200, {
          'content-type': contentType(target),
          'content-length': String(bytes.byteLength),
          'accept-ranges': 'bytes',
          'cache-control': 'no-store'
        })
        response.end(bytes)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        response.writeHead(code === 'ENOENT' ? 404 : 500, {
          'content-type': 'text/plain; charset=utf-8'
        })
        response.end(code === 'ENOENT' ? 'Marketplace fixture file not found' : 'Fixture read failed')
      }
    })
    await new Promise<void>((resolveListen, rejectListen) => {
      server.once('error', rejectListen)
      server.listen(0, '127.0.0.1', resolveListen)
    })
    const address = server.address()
    if (!address || typeof address === 'string') {
      server.close()
      throw new Error('Signed Skill Marketplace fixture has no TCP port.')
    }
    return {
      origin: `http://127.0.0.1:${address.port}`,
      requests: () => requests,
      close: async () => {
        server.closeAllConnections()
        await new Promise<void>((resolveClose, rejectClose) =>
          server.close((error) => (error ? rejectClose(error) : resolveClose()))
        )
      }
    }
  }
