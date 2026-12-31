import { canonicalSomaSkillId } from '@/pages/soma/resource-catalog'
import { useSomaNavigationStore } from '@/pages/soma/soma-navigation-store'
import {
  installSomaSkill,
  type SomaSkillInstallFailureCode
} from '@/stores/soma-skill-install-store'
import { useNavigationStore } from '@/stores/navigation-store'
import { useSettingsStore } from '@/stores/settings-store'

import type { ConnectorView, SkillView } from '../../../../shared/settings'
import { SOMA_DATABASE_SOURCES } from '../../../../shared/soma-database-sources.generated'

const skillMatches = (skill: { id: string; name: string }, id: string): boolean =>
  canonicalSomaSkillId(skill.id) === canonicalSomaSkillId(id) ||
  canonicalSomaSkillId(skill.name) === canonicalSomaSkillId(id)

// The suggestion payload is a snapshot taken when the model produced the card. Installation and
// connection state live in the Settings store, so the card derives its final state there instead of
// trusting the snapshot or a component-local flag that disappears on remount or replay.
export const isSuggestedSkillInstalled = (skills: readonly SkillView[], id: string): boolean =>
  skills.some((skill) => skill.available !== false && skillMatches(skill, id))

export const isSuggestedConnectorConnected = (
  connectors: readonly ConnectorView[],
  id: string
): boolean => {
  const normalizedId = id.trim().toLocaleLowerCase()
  return connectors.some(
    (connector) =>
      connector.enabled &&
      (connector.id.toLocaleLowerCase() === normalizedId ||
        connector.name.toLocaleLowerCase() === normalizedId)
  )
}

export type SuggestedSkillInstallFailure =
  | 'settings-unavailable'
  | 'catalog-unavailable'
  | 'not-listed'
  | 'network'
  | 'revoked'
  | 'integrity'
  | 'storage'
  | 'conflict'
  | 'failed'
  | 'pending'

export type SuggestedSkillInstallResult =
  { ok: true } | { ok: false; reason: SuggestedSkillInstallFailure }

const mapInstallFailure = (code: SomaSkillInstallFailureCode): SuggestedSkillInstallFailure => {
  if (code === 'settings-unavailable') return 'settings-unavailable'
  if (code === 'catalog-unavailable') return 'catalog-unavailable'
  if (code === 'not-listed') return 'not-listed'
  if (code === 'network') return 'network'
  if (code === 'revoked') return 'revoked'
  if (code === 'revocation-unavailable') return 'failed'
  if (code === 'integrity') return 'integrity'
  if (code === 'storage') return 'storage'
  if (code === 'conflict') return 'conflict'
  if (code === 'rollback-unavailable') return 'failed'
  if (code === 'pending') return 'pending'
  return 'failed'
}

// All suggestion installs use the shared coordinator so catalog deadlines, commit receipts,
// runtime refresh, enablement and cross-entry state follow the same semantics.
export const installSuggestedSkill = async (id: string): Promise<SuggestedSkillInstallResult> => {
  const result = await installSomaSkill(id, { ensureEnabled: true })
  return result.ok ? { ok: true } : { ok: false, reason: mapInstallFailure(result.failure.code) }
}

export type SuggestedConnectorConnectFailure = 'settings-unavailable' | 'not-found' | 'failed'

export type SuggestedConnectorConnectResult =
  { ok: true; needsCredentials: boolean } | { ok: false; reason: SuggestedConnectorConnectFailure }

const findSuggestedConnector = (
  connectors: readonly ConnectorView[],
  id: string
): ConnectorView | undefined => {
  const normalizedId = id.trim().toLocaleLowerCase()
  return connectors.find(
    (connector) =>
      connector.id.toLocaleLowerCase() === normalizedId ||
      connector.name.toLocaleLowerCase() === normalizedId
  )
}

export const connectSuggestedConnector = async (
  id: string
): Promise<SuggestedConnectorConnectResult> => {
  const settings = window.api?.settings
  if (!settings) return { ok: false, reason: 'settings-unavailable' }
  const store = useSettingsStore.getState()
  try {
    if (!store.connectorsLoaded) await store.loadConnectors()
  } catch {
    return { ok: false, reason: 'failed' }
  }
  let connector = findSuggestedConnector(useSettingsStore.getState().connectors, id)
  if (!connector) {
    try {
      await useSettingsStore.getState().loadConnectors(true)
    } catch {
      return { ok: false, reason: 'failed' }
    }
    connector = findSuggestedConnector(useSettingsStore.getState().connectors, id)
  }
  if (!connector) return { ok: false, reason: 'not-found' }

  if (!connector.enabled) {
    try {
      await useSettingsStore.getState().setConnectorEnabled(connector.id, true)
    } catch {
      return { ok: false, reason: 'failed' }
    }
  }

  const credentials = useSettingsStore.getState().ncbi
  return {
    ok: true,
    needsCredentials: connector.requiresNcbi && !credentials.contactEmail
  }
}

export const openSuggestedDatabase = (id: string, detailsOnly = false): boolean => {
  const source = SOMA_DATABASE_SOURCES.find(
    (candidate) => candidate.id === id || candidate.slug === id
  )
  const url = detailsOnly
    ? (source?.officialDocs ?? source?.officialHome ?? source?.entryUrl)
    : (source?.entryUrl ?? source?.officialHome)
  if (!url) return false
  window.open(url, '_blank', 'noopener,noreferrer')
  return true
}

export const openSuggestedSpecialist = (): void => {
  useSomaNavigationStore.getState().setPage('specialists')
  useNavigationStore.getState().goHome('user')
}
