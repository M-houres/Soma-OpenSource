import { CircleAlert, CheckCircle2 } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { useSettingsStore } from '@/stores/settings-store'
import { useSpecialistStore } from '@/stores/specialist-store'

import { canonicalSomaSkillId } from './resource-catalog'
import {
  buildInstalledSomaSpecialistDependencyView,
  findSomaSpecialistDependency,
  SOMA_SPECIALIST_DEPENDENCIES
} from './SomaSpecialistDependencyPanel'

export const SomaSpecialistReadinessBadge = ({
  specialistId,
  state = 'installed'
}: {
  specialistId: string
  state?: 'installed' | 'available'
}): React.JSX.Element | null => {
  const { t } = useTranslation()
  const skills = useSettingsStore((state) => state.skills)
  const connectors = useSettingsStore((state) => state.connectors)
  const specialists = useSpecialistStore((state) => state.items)
  const record = findSomaSpecialistDependency(SOMA_SPECIALIST_DEPENDENCIES, specialistId)
  const installedSpecialist = specialists.find(
    (item): item is Exclude<typeof item, { kind: 'reviewer' }> =>
      item.id === specialistId && item.kind !== 'reviewer'
  )
  const installedSkillIds = useMemo(
    () =>
      new Set(
        skills
          .filter((skill) => skill.available !== false)
          .map((skill) => canonicalSomaSkillId(skill.id))
      ),
    [skills]
  )
  const connectedConnectorIds = useMemo(
    () =>
      new Set(connectors.filter((connector) => connector.enabled).map((connector) => connector.id)),
    [connectors]
  )
  const view = useMemo(() => {
    if (!installedSpecialist) return undefined
    return buildInstalledSomaSpecialistDependencyView({
      specialist: installedSpecialist,
      installedSkillIds,
      connectedConnectorIds
    })
  }, [connectedConnectorIds, installedSkillIds, installedSpecialist])
  if (state === 'available') {
    if (!record) return null
    const unresolved = (record.unresolved?.length ?? 0) > 0
    return (
      <Badge
        variant="outline"
        data-testid={`specialist-readiness-${specialistId}`}
        className={
          unresolved
            ? 'h-5 gap-1 border-status-warning-foreground/25 bg-status-warning-surface/10 px-1.5 text-xs font-normal text-status-warning-foreground'
            : 'h-5 gap-1 border-primary/20 bg-primary/5 px-1.5 text-xs font-normal text-primary'
        }
        title={
          unresolved
            ? t('Some dependencies are unresolved.')
            : t('Skills are bundled with this Specialist.')
        }
      >
        {unresolved ? (
          <CircleAlert className="size-3" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="size-3" aria-hidden="true" />
        )}
        {unresolved ? t('Needs setup') : t('Bundle included')}
      </Badge>
    )
  }
  if (!view) return null
  const missingCount = view.missingSkillIds.length + view.missingConnectorIds.length
  if (installedSpecialist?.setupPending || missingCount > 0) {
    return (
      <Badge
        variant="outline"
        data-testid={`specialist-readiness-${specialistId}`}
        className="h-5 gap-1 border-status-warning-foreground/25 bg-status-warning-surface/10 px-1.5 text-xs font-normal text-status-warning-foreground"
        title={t('Needs setup')}
      >
        <CircleAlert className="size-3" aria-hidden="true" />
        {t('Needs setup')}
      </Badge>
    )
  }
  return (
    <Badge
      variant="outline"
      data-testid={`specialist-readiness-${specialistId}`}
      className="h-5 gap-1 border-primary/20 bg-primary/5 px-1.5 text-xs font-normal text-primary"
      title={t(
        'Required capabilities are available. Optional Connectors can be connected when needed.'
      )}
    >
      <CheckCircle2 className="size-3" aria-hidden="true" />
      {t('Ready')}
    </Badge>
  )
}
