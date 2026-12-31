import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ExternalTextLink } from '@/components/ExternalTextLink'
import { AgentMarkdown } from '@/components/streamdown/AgentMarkdown'
import { cn } from '@/lib/utils'
import { APP } from '../../../shared/app-config'
import { isLocale } from '../../../shared/locale'
import type { UpdateStatus } from '../../../shared/update'

type UpdateReleaseNotesProps = {
  notes?: string
  localizedNotes?: UpdateStatus['localizedNotes']
  latest?: string
  customerFacing: boolean
  className?: string
}

// One release-notes card for every update screen. The version header identifies what will change,
// and a fixed-height scroller keeps long notes from pushing the action out of the dialog.
export const UpdateReleaseNotes = ({
  notes,
  localizedNotes,
  latest,
  customerFacing,
  className
}: UpdateReleaseNotesProps): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language
  const locale = isLocale(activeLanguage) ? activeLanguage : 'en'
  const localized = locale === 'en' ? undefined : localizedNotes?.[locale]
  const content = localized ?? notes
  const releaseUrl = `${APP.links.githubReleases}/tag/v${latest ?? ''}`

  if (!content) {
    return (
      <section
        className={cn(
          'rounded-lg border border-border bg-muted/40 px-3 py-3 text-xs text-muted-foreground',
          className
        )}
      >
        {t("Release notes aren't available in-app for this version.")}{' '}
        {customerFacing ? (
          <ExternalTextLink href={APP.links.docs} className="text-xs">
            {t('Help Center')}
          </ExternalTextLink>
        ) : (
          <ExternalTextLink href={releaseUrl} className="text-xs">
            {t('View release notes on GitHub')}
          </ExternalTextLink>
        )}
      </section>
    )
  }

  return (
    <section
      className={cn('overflow-hidden rounded-lg border border-border bg-muted/40', className)}
    >
      <header className="flex items-center justify-between gap-3 px-3 pt-2.5">
        <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
          <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{t("What's new")}</span>
        </p>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">v{latest}</span>
      </header>
      {locale !== 'en' && !localized ? (
        <p className="px-3 pt-1.5 text-xs text-muted-foreground">
          {t('Localized release notes are unavailable; showing English.')}
        </p>
      ) : null}
      <div data-testid="update-release-notes" className="max-h-56 overflow-y-auto px-3 pb-1 pt-1.5">
        <AgentMarkdown content={content} />
      </div>
      {!customerFacing ? (
        <div className="border-t border-border/60 px-3 py-2">
          <ExternalTextLink href={releaseUrl} className="text-xs">
            {t('View full release notes on GitHub')}
          </ExternalTextLink>
        </div>
      ) : null}
    </section>
  )
}
