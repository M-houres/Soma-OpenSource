import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import {
  getPublicationCheckDoi,
  literaturePublicationCheckSnapshotSchema
} from '@aipoch/literature-discovery/contracts'
import {
  artifactLiteratureManifestSchema,
  type ArtifactLiteratureManifest,
  type ArtifactLiteraturePublicationCheck
} from '../../shared/artifact-literature'
import { canonicalJson, sha256, type CanonicalJson } from '../artifacts/provenance-canonical'
import {
  packageArtifactLiteratureSchema,
  type PackageArtifactLiterature,
  type PackageArtifactLiteratureManifest
} from './artifact-literature-contract'
import type { NativeRow, PackageRecords } from './records-contract'

type StoredArtifactLiteratureRow = {
  artifactVersionId: string
  schemaVersion: number
  styleId: string
  locale: string
  manifestJson: string
  checksum: string
  createdAt: Date | string
}

const parseStoredManifest = (row: StoredArtifactLiteratureRow): ArtifactLiteratureManifest => {
  if (sha256(row.manifestJson) !== row.checksum) {
    throw new Error('Artifact Literature manifest checksum mismatch.')
  }
  const manifest = artifactLiteratureManifestSchema.parse(JSON.parse(row.manifestJson))
  if (
    manifest.schemaVersion !== row.schemaVersion ||
    manifest.styleId !== row.styleId ||
    manifest.locale !== row.locale
  ) {
    throw new Error('Artifact Literature manifest metadata mismatch.')
  }
  return manifest
}

const manifestItemIds = (manifest: ArtifactLiteratureManifest): string[] => [
  ...new Set([
    ...manifest.references.map(({ itemId }) => itemId),
    ...manifest.citations.map(({ itemId }) => itemId),
    ...(manifest.corpus?.items.map(({ itemId }) => itemId) ?? []),
    ...(manifest.corpus?.retrievals.flatMap(({ itemIds }) => itemIds ?? []) ?? []),
    ...(manifest.publicationChecks?.map(({ itemId }) => itemId) ?? [])
  ])
]

const validatedPublicationChecks = (
  manifest: ArtifactLiteratureManifest,
  checks: readonly ArtifactLiteraturePublicationCheck[]
): ArtifactLiteraturePublicationCheck[] => {
  const references = new Map(manifest.references.map((reference) => [reference.itemId, reference]))
  const cited = new Set(manifest.citations.map(({ itemId }) => itemId))
  if (new Set(checks.map(({ itemId }) => itemId)).size !== checks.length) {
    throw new Error('Duplicate Artifact Literature publication check identity.')
  }
  for (const check of checks) {
    if (!cited.has(check.itemId)) {
      throw new Error('Artifact Literature publication check is not cited by the manifest.')
    }
    const reference = references.get(check.itemId)
    const doi = reference ? getPublicationCheckDoi(reference.item.identifiers) : undefined
    if (!doi || doi !== check.snapshot.doi) {
      throw new Error('Artifact Literature publication check DOI mismatch.')
    }
  }
  return [...checks].sort((left, right) => left.itemId.localeCompare(right.itemId))
}

const canonicalManifestJson = (manifest: ArtifactLiteratureManifest): string =>
  canonicalJson(JSON.parse(JSON.stringify(manifest)) as CanonicalJson)

export const capturePackageArtifactLiterature = async (
  client: PrismaClient,
  records: PackageRecords
): Promise<void> => {
  const artifactVersionIds = records.tables.ArtifactVersion.map(({ id }) => id).filter(
    (id): id is string => typeof id === 'string'
  )
  if (!artifactVersionIds.length) return
  const rows = await client.artifactLiteratureManifest.findMany({
    where: { artifactVersionId: { in: artifactVersionIds } },
    orderBy: { artifactVersionId: 'asc' }
  })
  if (!rows.length) return
  const parsedRows = rows.map((row) => ({
    row,
    manifest: parseStoredManifest(row as StoredArtifactLiteratureRow)
  }))
  const citedItemIds = new Set(
    parsedRows.flatMap(({ manifest }) => manifest.citations.map(({ itemId }) => itemId))
  )
  const liveSources = citedItemIds.size
    ? await client.literatureSourceRecord.findMany({
        where: {
          itemId: { in: [...citedItemIds] },
          provider: 'crossref-publication-check'
        },
        orderBy: [{ fetchedAt: 'desc' }, { id: 'asc' }],
        select: {
          itemId: true,
          externalId: true,
          rawMetadataJson: true
        }
      })
    : []
  const liveChecks = new Map<string, ArtifactLiteraturePublicationCheck>()
  for (const source of liveSources) {
    if (!source.itemId || liveChecks.has(source.itemId)) continue
    try {
      const snapshot = literaturePublicationCheckSnapshotSchema.parse(
        JSON.parse(source.rawMetadataJson)
      )
      if (source.externalId && source.externalId !== snapshot.doi) continue
      liveChecks.set(source.itemId, { itemId: source.itemId, snapshot })
    } catch {
      // A corrupt saved source must not become package authority.
    }
  }
  const manifests: PackageArtifactLiteratureManifest[] = parsedRows.map(({ row, manifest }) => {
    const existing = new Map(
      (manifest.publicationChecks ?? []).map((check) => [check.itemId, check])
    )
    for (const [itemId, check] of liveChecks) {
      if (citedItemIds.has(itemId)) existing.set(itemId, check)
    }
    const checks = validatedPublicationChecks(manifest, [...existing.values()])
    const enriched = artifactLiteratureManifestSchema.parse({
      ...manifest,
      ...(checks.length ? { publicationChecks: checks } : {})
    })
    const originalJson = canonicalManifestJson(manifest)
    const enrichedJson = canonicalManifestJson(enriched)
    const manifestJson = enrichedJson === originalJson ? row.manifestJson : enrichedJson
    const checksum = enrichedJson === originalJson ? row.checksum : sha256(enrichedJson)
    return {
      artifactVersionId: row.artifactVersionId,
      schemaVersion: 1,
      styleId: row.styleId,
      locale: row.locale,
      manifestJson,
      checksum,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : new Date(row.createdAt).toISOString()
    }
  })
  records.artifactLiterature = packageArtifactLiteratureSchema.parse({
    schemaVersion: 1,
    manifests
  })
}

export const registerPackageArtifactLiteratureIdentities = (
  section: PackageArtifactLiterature | undefined,
  identities: Record<string, string>
): void => {
  for (const row of section?.manifests ?? []) {
    const manifest = artifactLiteratureManifestSchema.parse(JSON.parse(row.manifestJson))
    for (const itemId of manifestItemIds(manifest)) {
      identities[itemId] ??= randomUUID()
    }
  }
}

const mapItemId = (itemId: string, identities: Record<string, string>): string =>
  identities[itemId] ?? itemId

export const mapPackageArtifactLiterature = (
  section: PackageArtifactLiterature,
  identities: Record<string, string>
): PackageArtifactLiterature => ({
  schemaVersion: 1,
  manifests: section.manifests.map((row) => {
    const manifest = artifactLiteratureManifestSchema.parse(JSON.parse(row.manifestJson))
    const mapped = artifactLiteratureManifestSchema.parse({
      ...manifest,
      references: manifest.references.map((reference) => ({
        ...reference,
        itemId: mapItemId(reference.itemId, identities)
      })),
      citations: manifest.citations.map((citation) => ({
        ...citation,
        itemId: mapItemId(citation.itemId, identities)
      })),
      ...(manifest.corpus
        ? {
            corpus: {
              ...manifest.corpus,
              items: manifest.corpus.items.map((item) => ({
                ...item,
                itemId: mapItemId(item.itemId, identities)
              })),
              retrievals: manifest.corpus.retrievals.map((retrieval) => ({
                ...retrieval,
                ...(retrieval.itemIds
                  ? {
                      itemIds: retrieval.itemIds.map((itemId) => mapItemId(itemId, identities))
                    }
                  : {})
              }))
            }
          }
        : {}),
      ...(manifest.publicationChecks
        ? {
            publicationChecks: manifest.publicationChecks.map((check) => ({
              ...check,
              itemId: mapItemId(check.itemId, identities)
            }))
          }
        : {})
    })
    const manifestJson = canonicalManifestJson(mapped)
    return {
      ...row,
      artifactVersionId: identities[row.artifactVersionId] ?? row.artifactVersionId,
      manifestJson,
      checksum: sha256(manifestJson)
    }
  })
})

export const validatePackageArtifactLiterature = (records: PackageRecords): void => {
  const section = records.artifactLiterature
  if (!section) return
  const parsed = packageArtifactLiteratureSchema.parse(section)
  const versions = new Set(records.tables.ArtifactVersion.map(({ id }) => id))
  const seen = new Set<string>()
  for (const row of parsed.manifests) {
    if (!versions.has(row.artifactVersionId)) {
      throw new Error('Packaged Artifact Literature manifest references a missing Version.')
    }
    if (seen.has(row.artifactVersionId)) {
      throw new Error('Duplicate packaged Artifact Literature manifest identity.')
    }
    seen.add(row.artifactVersionId)
    const manifest = parseStoredManifest(row)
    if (manifest.publicationChecks) {
      validatedPublicationChecks(manifest, manifest.publicationChecks)
    }
  }
}

export const packageArtifactLiteratureRows = (records: PackageRecords): NativeRow[] =>
  (records.artifactLiterature?.manifests ?? []).map((row) => ({
    artifactVersionId: row.artifactVersionId,
    schemaVersion: row.schemaVersion,
    styleId: row.styleId,
    locale: row.locale,
    manifestJson: row.manifestJson,
    checksum: row.checksum,
    createdAt: row.createdAt
  }))
