import { createHash } from 'node:crypto'
import type { ArtifactLiteratureIntegrity } from '../../shared/artifact-literature'
import type { SaveArtifactLiteratureIntegrityBlock } from '../../shared/file-save'

export type LiteratureExportIntegrityEntry = Readonly<{
  fileId: string
  versionId: string
  suggestedName: string
  integrity?: ArtifactLiteratureIntegrity
}>

const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex')

/**
 * Builds one stable acknowledgement for every confirmed retraction/withdrawal across the files
 * selected in a single export. Corrections, expressions of concern, unchecked, and invalid
 * references remain visible warnings and do not block the export.
 */
export const buildArtifactLiteratureIntegrityBlock = (
  entries: readonly LiteratureExportIntegrityEntry[]
): SaveArtifactLiteratureIntegrityBlock | undefined => {
  const references = new Map<string, SaveArtifactLiteratureIntegrityBlock['references'][number]>()
  for (const entry of entries) {
    if (entry.integrity?.gate !== 'blocked') continue
    for (const reference of entry.integrity.references) {
      if (reference.status !== 'retracted') continue
      const identity = `${entry.fileId}\u0000${entry.versionId}\u0000${reference.itemId}`
      references.set(identity, {
        fileId: entry.fileId,
        versionId: entry.versionId,
        suggestedName: entry.suggestedName,
        itemId: reference.itemId,
        title: reference.title,
        ...(reference.doi ? { doi: reference.doi } : {}),
        ...(reference.checkedAt === undefined ? {} : { checkedAt: reference.checkedAt }),
        notices: reference.notices
          .map((notice) => ({
            type: notice.type,
            ...(notice.date ? { date: notice.date } : {}),
            source: notice.source
          }))
          .sort((left, right) =>
            JSON.stringify([left.type, left.date ?? '', left.source]).localeCompare(
              JSON.stringify([right.type, right.date ?? '', right.source])
            )
          )
      })
    }
  }
  if (references.size === 0) return undefined
  const canonicalReferences = [...references.values()].sort((left, right) =>
    JSON.stringify([
      left.fileId,
      left.versionId,
      left.itemId,
      left.title,
      left.doi ?? '',
      left.checkedAt ?? -1
    ]).localeCompare(
      JSON.stringify([
        right.fileId,
        right.versionId,
        right.itemId,
        right.title,
        right.doi ?? '',
        right.checkedAt ?? -1
      ])
    )
  )
  return {
    key: sha256Hex(JSON.stringify(canonicalReferences)),
    references: canonicalReferences
  }
}
