import { ArrowRight, ExternalLink, LoaderCircle, Plug } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useSomaNavigationStore } from './soma-navigation-store'

import type { SomaDatabaseSource } from './soma-database-sources.generated'
import {
  presentDatabaseSourcePrimaryAction,
  type SomaDatabaseAccessActionStatus
} from './soma-database-source-catalog'

export type SomaDatabaseAccessActionProps = {
  source: SomaDatabaseSource
  status: SomaDatabaseAccessActionStatus | undefined
  language: string
  pending?: boolean
  className?: string
  onUseResearch?: () => void
}

const actionHintClassName = 'mt-2 max-w-[560px] text-[12px] leading-[19px] text-text-000/48'

const connectorPage = (): void => useSomaNavigationStore.getState().setPage('connectors')
const researchPage = (): void => useSomaNavigationStore.getState().setPage('projects')

/**
 * The single primary action for one database source. Connector sources either navigate to the
 * real Connectors page or copy a prefilled question; application, paid and directory sources never
 * become an "open" affordance.
 */
export const SomaDatabaseAccessAction = ({
  source,
  status,
  language,
  pending = false,
  className,
  onUseResearch
}: SomaDatabaseAccessActionProps): React.JSX.Element => {
  const { t } = useTranslation()
  const action = presentDatabaseSourcePrimaryAction(source, status, language)
  const testId = `database-primary-action-${source.id}`

  if (action.kind === 'connector') {
    const connected = status === 'connected'
    return (
      <div className={cn('min-w-0', className)}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            type="button"
            size="sm"
            variant={connected ? 'default' : 'outline'}
            data-testid={testId}
            data-database-action-kind={action.kind}
            disabled={pending}
            onClick={() =>
              connected ? (onUseResearch ? onUseResearch() : researchPage()) : connectorPage()
            }
          >
            {pending ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : connected ? (
              <ArrowRight className="size-3.5" aria-hidden="true" />
            ) : (
              <Plug className="size-3.5" aria-hidden="true" />
            )}
            {action.label}
          </Button>
        </div>
        <p data-testid={`database-primary-hint-${source.id}`} className={actionHintClassName}>
          {action.hint}
        </p>
      </div>
    )
  }

  if (!action.href) {
    return (
      <div data-testid={testId} className={cn('min-w-0', className)}>
        <p className={cn(actionHintClassName, 'mt-0')}>{action.hint}</p>
      </div>
    )
  }

  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <Button asChild size="sm" variant={action.kind === 'browser' ? 'default' : 'outline'}>
          <a
            href={action.href}
            target="_blank"
            rel="noreferrer"
            data-testid={testId}
            data-database-action-kind={action.kind}
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            {action.label}
          </a>
        </Button>
        {onUseResearch ? (
          <button
            type="button"
            data-testid={`database-use-in-research-${source.id}`}
            disabled={pending}
            onClick={onUseResearch}
            className="inline-flex h-7 items-center gap-1.5 rounded-[5px] px-1 text-[12px] font-medium text-text-000/55 transition-colors hover:bg-bg-200/60 hover:text-text-000 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {pending ? t('Opening…') : t('Use in research')}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <p data-testid={`database-primary-hint-${source.id}`} className={actionHintClassName}>
        {action.hint}
      </p>
    </div>
  )
}
