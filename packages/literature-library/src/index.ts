export {
  conflictFreeLiteratureMerge,
  planLiteratureMerge,
  supplementLiteratureMetadata
} from './duplicate-metadata.js'
export { findLiteratureDuplicateGroups } from './duplicates.js'
export {
  candidateDedupeKey,
  canonicalJson,
  importIdentity,
  importIdentityMap,
  normalizeIdentifier,
  normalizeSpace,
  normalizedIdentifiers,
  rememberImportIdentity
} from './identity.js'
export { LibraryTransaction } from './library.js'
export type {
  CandidateRecord,
  LibraryPdf,
  LibraryStore,
  MetadataReceipt,
  NormalizedIdentifier
} from './ports.js'
export type { ImportIdentityIndex, ImportIdentityRecord } from './identity.js'

export { LITERATURE_OVERSIZED_REFERENCE, oversizedLiteratureReference } from './export.js'
export { mergeLiteratureDuplicates } from './merge-batch.js'
export type { MergeGroupResult, RunMergeGroup } from './merge-batch.js'
