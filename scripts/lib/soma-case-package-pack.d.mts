export type SomaCasePackageArchiveLimits = Readonly<{
  maxArchiveBytes: number
  maxFileBytes: number
  maxEntries: number
}>

export type SomaCasePackResult = Readonly<{
  caseId: string
  version: string
  zipBytes: Buffer
  sha256: string
  bytes: number
  uncompressedBytes: number
  entries: readonly string[]
}>

export type SomaCasePackageWriteResult = SomaCasePackResult &
  Readonly<{ outputPath: string }>

export declare const SOMA_CASE_PACKAGE_ARCHIVE_LIMITS: SomaCasePackageArchiveLimits

export declare const packSomaCaseDirectory: (options: {
  caseRoot: string
  limits?: Partial<SomaCasePackageArchiveLimits>
}) => Promise<SomaCasePackResult>

export declare const writeSomaCasePackage: (options: {
  caseRoot: string
  outputPath: string
  limits?: Partial<SomaCasePackageArchiveLimits>
}) => Promise<SomaCasePackageWriteResult>
