export declare const SOMA_CASE_PACKAGE_MAX_BYTES: number

export declare const normalizeCasePackagePublicBaseUrl: (value: string) => string

export declare const somaCasePackageFileName: (
  caseId: string,
  version: string,
  sha256: string
) => string

export type SomaCasePackageArtifactLike = Readonly<{
  url: string
  sha256: string
  bytes: number
  signatureBase64: string
  signingKeyId: string
}>

export declare const somaCasePackageSignaturePayload: (input: {
  caseId: string
  version: string
  url: string
  sha256: string
  bytes: number
  signingKeyId: string
}) => Buffer

export declare const signCasePackageArtifact: (input: {
  caseId: string
  version: string
  zipBytes: Uint8Array
  publicBaseUrl: string
  signingKeyId: string
  privateKeyPem: string
}) => {
  caseId: string
  version: string
  metadata: { casePackageArtifact: SomaCasePackageArtifactLike }
}

export declare const verifyCasePackageArtifact: (input: {
  caseId: string
  version: string
  artifact: SomaCasePackageArtifactLike
  publicKeyPem: string
}) => boolean
