import { CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'

import { somaSpecialistSupportLabel, somaSpecialistSupportProfile } from './soma-specialist-support'

export const SomaSpecialistSupportBadge = ({
  specialistId
}: {
  specialistId: string
}): React.JSX.Element | null => {
  const { t } = useTranslation()
  const profile = somaSpecialistSupportProfile(specialistId)
  if (!profile) return null
  const kind = somaSpecialistSupportLabel(profile)
  const label =
    kind === 'executed'
      ? t('Executed capabilities: {{executed}}/{{total}}', profile)
      : kind === 'static'
        ? t('Static checks: {{staticChecked}}/{{total}}', profile)
        : kind === 'reference-led'
          ? t('Reference-led')
          : t('Not yet verified')
  const unverified = kind === 'unverified'
  const supportDetails = t(
    'Executed {{executed}}, static {{staticChecked}}, reference {{referenceOnly}}, dependency blocked {{dependencyBlocked}}, unverified {{unverified}}',
    profile
  )
  return (
    <Badge
      variant="outline"
      aria-label={`${label}. ${supportDetails}`}
      className={
        unverified
          ? 'h-5 gap-1 border-status-warning-foreground/25 bg-status-warning-surface/10 px-1.5 text-xs font-normal text-status-warning-foreground'
          : 'h-5 px-1.5 text-xs font-normal text-muted-foreground'
      }
      title={supportDetails}
    >
      {unverified ? <CircleAlert className="size-3" aria-hidden="true" /> : null}
      {label}
    </Badge>
  )
}
