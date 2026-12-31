import { somaReleaseFeatures } from '../../../../shared/soma-release-features'

// Scheduled tasks execute locally in Soma and are a core desktop destination. The build-time
// switch is authoritative. Remote commerce configuration must not hide a capability whose
// scheduler, commands, and navigation are already available in this desktop release.
export const resolveScheduledTasksEnabled = (buildEnabled: boolean): boolean => buildEnabled

export const isSomaScheduledTasksEnabled = (): boolean =>
  resolveScheduledTasksEnabled(somaReleaseFeatures.scheduledTasks)
