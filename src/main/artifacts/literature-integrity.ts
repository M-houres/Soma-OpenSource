import {
  getPublicationCheckDoi,
  literaturePublicationCheckSnapshotSchema
} from '@aipoch/literature-discovery/contracts'
import type {
  ArtifactLiteratureIntegrity,
  ArtifactLiteratureIntegrityReference,
  ArtifactLiteratureManifest
} from '../../shared/artifact-literature'

export type ArtifactLiteratureIntegritySource = Readonly<{
  itemId: string | null
  provider: string
  externalId: string | null
  rawMetadataJson: string
}>

const normalizedNoticeType = (type: string): string =>
  type
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/gu, '_')

const isRetractionNotice = (type: string): boolean =>
  /(?:^|_)(?:retraction|withdrawal)(?:$|_)/u.test(normalizedNoticeType(type)) ||
  normalizedNoticeType(type).includes('retract')

// This projection is advisory evidence metadata, never a claim that Crossref coverage is complete.
// A missing or unreadable saved check stays visible as unchecked/invalid instead of becoming clear.
export const projectArtifactLiteratureIntegrity = (
  manifest: ArtifactLiteratureManifest,
  sources: readonly ArtifactLiteratureIntegritySource[]
): ArtifactLiteratureIntegrity => {
  const references = new Map(manifest.references.map((reference) => [reference.itemId, reference]))
  const citedItemIds = [...new Set(manifest.citations.map(({ itemId }) => itemId))]
  const projected: ArtifactLiteratureIntegrityReference[] = citedItemIds.map((itemId) => {
    const reference = references.get(itemId)
    const title = reference?.item.title ?? itemId
    if (!reference) {
      return { itemId, title, status: 'invalid', notices: [] }
    }
    const doi = getPublicationCheckDoi(reference.item.identifiers)
    if (!doi) return { itemId, title, status: 'unchecked', notices: [] }
    const candidates = sources.filter(
      (source) =>
        source.itemId === itemId &&
        source.provider === 'crossref-publication-check' &&
        (!source.externalId || source.externalId === doi)
    )
    let invalid = false
    for (const source of candidates) {
      let raw: unknown
      try {
        raw = JSON.parse(source.rawMetadataJson) as unknown
      } catch {
        invalid = true
        continue
      }
      const parsed = literaturePublicationCheckSnapshotSchema.safeParse(raw)
      if (!parsed.success || parsed.data.doi !== doi) {
        invalid = true
        continue
      }
      const status = parsed.data.notices.some((notice) => isRetractionNotice(notice.type))
        ? 'retracted'
        : parsed.data.notices.length
          ? 'review'
          : 'clear'
      return {
        itemId,
        title,
        doi,
        status,
        checkedAt: parsed.data.checkedAt,
        notices: parsed.data.notices
      }
    }
    return { itemId, title, doi, status: invalid ? 'invalid' : 'unchecked', notices: [] }
  })
  const gate = projected.some(({ status }) => status === 'retracted')
    ? 'blocked'
    : projected.some(({ status }) => status !== 'clear')
      ? 'review'
      : 'pass'
  return { schemaVersion: 1, gate, references: projected }
}
