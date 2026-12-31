// Main-process-only stored shapes for the specialists.json store.
// No secret fields; systemPrompt is considered non-secret user content.

import type {
  SpecialistCapabilityMode,
  SpecialistFullAccessConfig,
  SpecialistSelectedConfig
} from './contracts'

export type SpecialistOrigin = 'local' | 'imported' | 'marketplace'

export type SpecialistImportBaseline = {
  importedAt: string
  archiveDigest: string
  contentDigest: string
  packageContentDigest?: string
  packageVersion?: string
}

// The persisted document stored in specialists.json.
export type StoredSpecialist = {
  id: string // immutable local/package identity
  name: string // public UPPER_SNAKE identifier
  displayName?: string
  description: string
  systemPrompt: string
  iconKey?: string
  colorKey?: string
  enabled: boolean
  setupPending?: boolean
  capabilityMode: SpecialistCapabilityMode
  fullAccess: SpecialistFullAccessConfig
  selectedCapabilities: SpecialistSelectedConfig
  revision: number
  packageVersion: string
  origin: SpecialistOrigin
  ownedSkillIds: string[]
  importBaseline?: SpecialistImportBaseline
}

// The whole specialists.json document.
export type StoredSpecialists = {
  version: 2
  specialists: StoredSpecialist[]
}

export const SPECIALISTS_FILE_VERSION = 2 as const

// Data-source grants live in a sidecar so older Soma clients can keep reading and writing
// specialists.json without treating the new field as unrecognised data loss.
export const SPECIALIST_RESOURCE_ACCESS_FILE = 'specialist-resource-access.json'
export const SPECIALIST_RESOURCE_ACCESS_VERSION = 1 as const

export type SpecialistResourceAccessRecord = {
  databaseIds: string[]
}

export type SpecialistResourceAccessDocument = {
  version: typeof SPECIALIST_RESOURCE_ACCESS_VERSION
  specialists: Record<string, SpecialistResourceAccessRecord>
}

export const createEmptySpecialistResourceAccess = (): SpecialistResourceAccessDocument => ({
  version: SPECIALIST_RESOURCE_ACCESS_VERSION,
  specialists: {}
})

export const createEmptySpecialists = (): StoredSpecialists => ({
  version: SPECIALISTS_FILE_VERSION,
  specialists: []
})
