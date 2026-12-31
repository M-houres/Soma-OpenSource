export type SomaCaseCover = Readonly<{
  src: string
  alt: string
}>

// Covers are added only after a new case has passed execution, figure and license review.
const SOMA_CASE_COVERS: Readonly<Record<string, SomaCaseCover>> = {}

export const somaCaseCover = (caseId: string, version: string): SomaCaseCover | undefined =>
  SOMA_CASE_COVERS[`${caseId}@${version}`]
