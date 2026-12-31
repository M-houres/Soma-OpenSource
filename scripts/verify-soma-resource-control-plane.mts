import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import process from 'node:process'

import {
  OFFICIAL_MARKETPLACE_TRUST,
  verifyMarketplaceDetail,
  verifyMarketplaceIndex,
  verifyMarketplaceRevocations,
  verifyMarketplaceRoot,
  type MarketplaceRoot
} from '../src/main/skill-marketplace/protocol.ts'
import { verifyMarketplacePackage } from '../src/main/skill-marketplace/package.ts'
import {
  verifyConnectorCatalog,
  verifyConnectorRevocations
} from '../src/main/connectors/catalog-protocol.ts'
import { getConnectorCatalogManifest } from '../src/main/connectors/manifest.ts'

type Options = {
  baseUrl: string
  concurrency: number
  metadataOnly: boolean
  downloadPackages: boolean
  samplePackages: number
  requestTimeoutMs: number
  jsonOutput?: string
}

const args = process.argv.slice(2)

const argumentValue = (name: string): string | undefined => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const baseUrl = new URL(
  argumentValue('--base-url') ?? process.env.SOMA_RESOURCE_BASE_URL ?? 'https://soma.restin.top'
)
if (baseUrl.protocol !== 'https:') throw new Error('The resource base URL must use HTTPS.')
if (!baseUrl.pathname.endsWith('/')) baseUrl.pathname += '/'

const concurrency = Number.parseInt(argumentValue('--concurrency') ?? '8', 10)
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32) {
  throw new Error('--concurrency must be an integer between 1 and 32.')
}

const samplePackages = Number.parseInt(argumentValue('--sample-packages') ?? '3', 10)
if (!Number.isInteger(samplePackages) || samplePackages < 0 || samplePackages > 25) {
  throw new Error('--sample-packages must be an integer between 0 and 25.')
}

const requestTimeoutMs = Number.parseInt(argumentValue('--timeout-ms') ?? '60000', 10)
if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 5000 || requestTimeoutMs > 600000) {
  throw new Error('--timeout-ms must be an integer between 5000 and 600000.')
}

const options: Options = {
  baseUrl: baseUrl.href,
  concurrency,
  metadataOnly: args.includes('--metadata-only'),
  downloadPackages: args.includes('--download-packages'),
  samplePackages,
  requestTimeoutMs,
  jsonOutput: argumentValue('--json-output')
}

const skillBase = new URL('skill-marketplace/v1/', options.baseUrl)
const connectorBase = new URL('connector-catalog/v1/stable/', options.baseUrl)
const startedAt = Date.now()

const fetchBytes = async (url: string, attempts = 3): Promise<Uint8Array> => {
  let lastError: unknown
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { accept: 'application/octet-stream' },
        redirect: 'error',
        signal: AbortSignal.timeout(options.requestTimeoutMs)
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error(`HTTP ${response.status}`)
      }
      return new Uint8Array(await response.arrayBuffer())
    } catch (error) {
      lastError = error
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, attempt * 500))
    }
  }
  throw new Error(
    `Unable to fetch ${url}: ${lastError instanceof Error ? lastError.message : String(lastError)}`
  )
}

const probeArtifact = async (listing: MarketplaceRoot['skills'][number]): Promise<void> => {
  const url = new URL(listing.artifact.path, skillBase).href
  let lastError: unknown
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        redirect: 'error',
        signal: AbortSignal.timeout(options.requestTimeoutMs)
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error(`HTTP ${response.status}`)
      }
      const contentLength = Number.parseInt(response.headers.get('content-length') ?? '', 10)
      if (contentLength !== listing.artifact.bytes) {
        throw new Error(
          `Artifact size mismatch for ${listing.id}: expected ${listing.artifact.bytes}, received ${contentLength}`
        )
      }
      return
    } catch (error) {
      lastError = error
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 500))
    }
  }
  throw new Error(
    `Unable to probe ${url}: ${lastError instanceof Error ? lastError.message : String(lastError)}`
  )
}

const readPair = async (base: URL, path: string): Promise<[Uint8Array, Uint8Array]> => {
  const contentUrl = new URL(path, base).href
  const signatureUrl = `${contentUrl}.sig`
  return Promise.all([fetchBytes(contentUrl), fetchBytes(signatureUrl)])
}

const mapLimit = async <Input, Output>(
  values: readonly Input[],
  limit: number,
  task: (value: Input, index: number) => Promise<Output>
): Promise<Output[]> => {
  const results = new Array<Output>(values.length)
  let cursor = 0
  const worker = async (): Promise<void> => {
    while (true) {
      const index = cursor
      cursor += 1
      if (index >= values.length) return
      results[index] = await task(values[index]!, index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker))
  return results
}

const verifyConnectorManifest = (catalog: ReturnType<typeof verifyConnectorCatalog>): void => {
  if (catalog.channel !== 'stable') throw new Error('Connector channel mismatch.')
  const localCatalog = getConnectorCatalogManifest()
  if (catalog.connectors.length !== localCatalog.connectors.length) {
    throw new Error('Connector catalog count differs from the local build.')
  }
  for (const local of localCatalog.connectors) {
    const remote = catalog.connectors.find((entry) => entry.id === local.id)
    if (!remote) throw new Error(`Connector missing from production catalog: ${local.id}`)
    if (remote.version !== local.version) {
      throw new Error(`Connector version mismatch: ${local.id}`)
    }
    if (remote.tool_schema_hash !== local.toolSchemaHash) {
      throw new Error(`Connector schema mismatch: ${local.id}`)
    }
    if (remote.health !== local.health) {
      throw new Error(`Connector health mismatch: ${local.id}`)
    }
    if (remote.authentication.kind !== local.authentication.kind) {
      throw new Error(`Connector authentication mismatch: ${local.id}`)
    }
    if (remote.tool_ids.length !== local.toolIds.length) {
      throw new Error(`Connector tool count mismatch: ${local.id}`)
    }
    const localTools = new Set(local.toolIds)
    if (remote.tool_ids.some((toolId) => !localTools.has(toolId))) {
      throw new Error(`Connector tool identity mismatch: ${local.id}`)
    }
  }
}

const verifySkillCatalog = async (): Promise<{
  root: MarketplaceRoot
  detailBytes: Map<string, Uint8Array>
  detailCount: number
  revocations: number
}> => {
  const [rootBytes, rootSignature] = await readPair(skillBase, 'marketplace.json')
  const root = verifyMarketplaceRoot(rootBytes, rootSignature, OFFICIAL_MARKETPLACE_TRUST)

  const indexBytes = await fetchBytes(new URL(root.release_index.path, skillBase).href)
  verifyMarketplaceIndex(indexBytes, root)

  const detailEntries = await mapLimit(root.skills, options.concurrency, async (listing) => {
    const bytes = await fetchBytes(new URL(listing.release.path, skillBase).href)
    verifyMarketplaceDetail(bytes, listing)
    return [listing.id, bytes] as const
  })

  const [revocationBytes, revocationSignature] = await readPair(skillBase, 'revocations.json')
  const revocations = verifyMarketplaceRevocations(
    revocationBytes,
    revocationSignature,
    OFFICIAL_MARKETPLACE_TRUST
  )

  return {
    root,
    detailBytes: new Map(detailEntries),
    detailCount: detailEntries.length,
    revocations: revocations.revocations.length
  }
}

const verifySkillPackages = async (
  root: MarketplaceRoot,
  detailBytes: Map<string, Uint8Array>
): Promise<{ count: number; bytes: number }> => {
  const selected = options.downloadPackages
    ? root.skills
    : [...root.skills]
        .sort((left, right) => left.artifact.bytes - right.artifact.bytes)
        .slice(0, options.samplePackages)
  let completed = 0
  let totalBytes = 0
  await mapLimit(selected, Math.min(options.concurrency, 2), async (listing) => {
    const descriptorBytes = detailBytes.get(listing.id)
    if (!descriptorBytes) throw new Error(`Descriptor bytes missing: ${listing.id}`)
    const detail = verifyMarketplaceDetail(descriptorBytes, listing)
    const packageBytes = await fetchBytes(new URL(listing.artifact.path, skillBase).href)
    verifyMarketplacePackage(
      Buffer.from(packageBytes),
      listing.id,
      listing.artifact,
      detail.package
    )
    completed += 1
    totalBytes += packageBytes.byteLength
    if (completed % 25 === 0 || completed === selected.length) {
      process.stderr.write(`Verified ${completed}/${selected.length} skill packages\n`)
    }
  })
  return { count: completed, bytes: totalBytes }
}

const probeSkillArtifacts = async (root: MarketplaceRoot): Promise<number> => {
  await mapLimit(root.skills, options.concurrency, async (listing) => {
    await probeArtifact(listing)
  })
  return root.skills.length
}

const main = async (): Promise<void> => {
  const skill = await verifySkillCatalog()

  const [connectorBytes, connectorSignature] = await readPair(connectorBase, 'catalog.json')
  const connectorCatalog = verifyConnectorCatalog(
    connectorBytes,
    connectorSignature,
    OFFICIAL_MARKETPLACE_TRUST
  )
  verifyConnectorManifest(connectorCatalog)

  const [connectorRevocationBytes, connectorRevocationSignature] = await readPair(
    connectorBase,
    'revocations.json'
  )
  const connectorRevocations = verifyConnectorRevocations(
    connectorRevocationBytes,
    connectorRevocationSignature,
    OFFICIAL_MARKETPLACE_TRUST
  )

  const artifactsProbed = options.metadataOnly ? 0 : await probeSkillArtifacts(skill.root)
  const packages =
    options.metadataOnly || options.samplePackages === 0
      ? { count: 0, bytes: 0 }
      : await verifySkillPackages(skill.root, skill.detailBytes)

  const evidence = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: options.baseUrl,
    trustKeyId: OFFICIAL_MARKETPLACE_TRUST.keyId,
    metadataOnly: options.metadataOnly,
    skill: {
      revision: skill.root.revision,
      count: skill.root.skills.length,
      descriptorsVerified: skill.detailCount,
      artifactsProbed,
      packagesVerified: packages.count,
      packageBytes: packages.bytes,
      packageVerificationMode: options.downloadPackages ? 'full' : 'sample',
      revocations: skill.revocations
    },
    connector: {
      revision: connectorCatalog.revision,
      count: connectorCatalog.connectors.length,
      localManifestMatched: true,
      revocations: connectorRevocations.revocations.length
    },
    elapsedMs: Date.now() - startedAt,
    ok: true
  }

  if (options.jsonOutput) {
    const output = resolve(process.cwd(), options.jsonOutput)
    await mkdir(dirname(output), { recursive: true })
    await writeFile(output, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8')
  }
  process.stdout.write(`${JSON.stringify(evidence)}\n`)
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error)
  process.stderr.write(`Resource control-plane verification failed.\n${message}\n`)
  process.exitCode = 1
})
