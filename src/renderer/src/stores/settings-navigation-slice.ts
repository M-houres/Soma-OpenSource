import type { ComputeAuthenticationErrorCode } from '@aipoch/compute'

import {
  settingsPanelRoute,
  type SettingsPanelId,
  type SettingsRoute
} from '@/lib/settings-navigation'
import { rememberSettingsReturnFocusTarget } from './settings-return-focus'

export type SettingsNavigationIntent = Readonly<{
  requestId: number
  route: SettingsRoute
}>

let settingsNavigationRequestId = 0

export type SettingsNavigationState = {
  isSettingsOpen: boolean
  pendingSettingsIntent?: SettingsNavigationIntent
}

export type SettingsNavigationActions = {
  openSettings: () => void
  openSettingsToPanel: (panel: SettingsPanelId) => void
  openSettingsToClassification: () => void
  openSettingsToOpenAlex: () => void
  closeSettings: () => void
  openSettingsToSkill: (skillId: string) => void
  openSettingsToSkillMarketplace: () => void
  openSettingsToSkillMarketplaceEntry: (
    skillId: string,
    displayName: string,
    snapshotId: string
  ) => void
  openSettingsToSpecialist: (specialistId: string) => void
  openSettingsToSpecialistMarketplace: () => void
  openSettingsToSpecialistMarketplaceRelease: (listing: {
    sourceId: string
    id: string
    version: string
    sourceName?: string
    sourceTrust?: 'official' | 'user-approved'
    installedVersion?: string
    updateAvailable?: boolean
    returnTo?: 'list' | 'marketplace'
  }) => void
  openSettingsToCompute: () => void
  openSettingsToAddComputeHost: () => void
  openSettingsToComputeHost: (providerId: string) => void
  openSettingsToComputeAuthentication: (
    providerId: string,
    errorCode: ComputeAuthenticationErrorCode
  ) => void
  consumePendingSettingsIntent: (requestId: number) => void
}

type SettingsNavigationSliceOptions = {
  getState: () => SettingsNavigationState
  setState: (patch: Partial<SettingsNavigationState>) => void
}

export const createInitialSettingsNavigationState = (): SettingsNavigationState => ({
  isSettingsOpen: false,
  pendingSettingsIntent: undefined
})

// Owns global dialog visibility and a one-shot landing intent. Caller-facing actions remain stable;
// route construction, mutual exclusion, and repeated-intent identity stay behind this module's seam.
export const createSettingsNavigationSlice = ({
  getState,
  setState
}: SettingsNavigationSliceOptions): SettingsNavigationActions => {
  const openTo = (route: SettingsRoute): void => {
    rememberSettingsReturnFocusTarget(getState().isSettingsOpen)
    setState({
      isSettingsOpen: true,
      pendingSettingsIntent: { requestId: ++settingsNavigationRequestId, route }
    })
  }

  return {
    openSettings: () => {
      rememberSettingsReturnFocusTarget(getState().isSettingsOpen)
      setState({ isSettingsOpen: true })
    },

    openSettingsToPanel: (panel) => openTo(settingsPanelRoute(panel)),
    openSettingsToClassification: () =>
      openTo({ panel: 'model', view: { kind: 'classification' } }),
    openSettingsToOpenAlex: () =>
      openTo({ panel: 'credentials', view: { kind: 'service', serviceId: 'openalex' } }),

    closeSettings: () =>
      setState({
        isSettingsOpen: false,
        pendingSettingsIntent: undefined
      }),

    openSettingsToSkill: (skillId) =>
      openTo({ panel: 'skills', view: { kind: 'detail', id: skillId } }),

    openSettingsToSkillMarketplace: () =>
      openTo({ panel: 'skills', view: { kind: 'marketplace' } }),

    openSettingsToSkillMarketplaceEntry: (skillId, displayName, snapshotId) =>
      openTo({
        panel: 'skills',
        view: { kind: 'marketplace-detail', id: skillId, displayName, snapshotId }
      }),

    openSettingsToSpecialist: (specialistId) =>
      openTo({ panel: 'specialists', view: { kind: 'edit', id: specialistId } }),

    openSettingsToSpecialistMarketplace: () =>
      openTo({ panel: 'specialists', view: { kind: 'marketplace' } }),

    openSettingsToSpecialistMarketplaceRelease: (listing) =>
      openTo({
        panel: 'specialists',
        view: {
          kind: 'marketplace-release',
          sourceId: listing.sourceId,
          id: listing.id,
          version: listing.version,
          sourceName: listing.sourceName,
          sourceTrust: listing.sourceTrust,
          installedVersion: listing.installedVersion,
          updateAvailable: listing.updateAvailable,
          ...(listing.returnTo ? { returnTo: listing.returnTo } : {})
        }
      }),

    openSettingsToCompute: () => openTo({ panel: 'compute', view: { kind: 'list' } }),

    openSettingsToAddComputeHost: () => openTo({ panel: 'compute', view: { kind: 'add' } }),

    openSettingsToComputeHost: (providerId) =>
      openTo({ panel: 'compute', view: { kind: 'detail', providerId } }),

    openSettingsToComputeAuthentication: (providerId, errorCode) => {
      rememberSettingsReturnFocusTarget(getState().isSettingsOpen)
      const requestId = ++settingsNavigationRequestId
      setState({
        isSettingsOpen: true,
        pendingSettingsIntent: {
          requestId,
          route: {
            panel: 'compute',
            view: {
              kind: 'detail',
              providerId,
              authenticationFocus: errorCode,
              authenticationRequestId: requestId
            }
          }
        }
      })
    },

    consumePendingSettingsIntent: (requestId) => {
      if (getState().pendingSettingsIntent?.requestId !== requestId) return
      setState({ pendingSettingsIntent: undefined })
    }
  }
}
