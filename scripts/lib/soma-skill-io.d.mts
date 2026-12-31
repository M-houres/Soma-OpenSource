export interface SomaIoClassification {
  ok: boolean
  value: string
  reason?: string
}

export interface SomaIoDrop {
  value: string
  reason: string
}

export interface SomaIoSanitization {
  items: string[]
  dropped: SomaIoDrop[]
  tableContext: boolean
}

export declare const classifySomaIoItem: (value: unknown) => SomaIoClassification
export declare const sanitizeSomaIoItems: (values: unknown[] | null | undefined) => SomaIoSanitization
export declare const isCleanSomaIoField: (values: unknown[] | null | undefined) => boolean
export declare const readSomaIoField: (frontmatter: string, key: string) => string[] | null
export declare const formatSomaIoList: (items: string[]) => string
export declare const replaceSomaIoField: (
  frontmatter: string,
  key: string,
  items: string[]
) => string
