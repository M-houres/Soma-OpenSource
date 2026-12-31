// Build-time gates for the public desktop build. These are deliberately constants rather than
// server settings: an approved release must not expose a feature even if operations switches are
// misconfigured. Flip a value only when that feature is approved for a later public release.
export const somaReleaseFeatures = {
  scheduledTasks: true,
  goalMode: false
} as const

export type SomaReleaseFeatures = typeof somaReleaseFeatures
