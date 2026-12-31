export declare const CASE_SNAPSHOT_CANONICALIZATION: 'soma-json-sorted-keys-v1'

export type CaseContentVerification = Readonly<{
  algorithm: 'sha256'
  canonicalization: typeof CASE_SNAPSHOT_CANONICALIZATION
  canonicalSha256: string
  volatileJsonPointers: readonly string[]
}>

export type CaseSnapshotVerification =
  | Readonly<{ mode: 'pinned'; rawSha256: string; sizeBytes: number }>
  | Readonly<{
      mode: 'canonical-content'
      rawSha256: string
      sizeBytes: number
      canonicalSha256: string
      contentVerification: CaseContentVerification
      volatileValues: ReadonlyArray<Readonly<{ pointer: string; value: unknown }>>
    }>

export declare const normalizeCaseContentVerification: (
  value: unknown,
  label?: string
) => CaseContentVerification | null

export declare const verifyCaseSnapshotBytes: (
  buffer: Buffer,
  dataset: Readonly<{
    id?: string
    path?: string
    sizeBytes?: number
    sha256: string
    contentVerification?: CaseContentVerification | null
  }>
) => CaseSnapshotVerification
