import { MoreVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  ActionMenuItems,
  useActionMenuTarget,
  type ActionMenuLabelRenderer
} from '@/components/action-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

import type { SessionActionId } from './session-action-menu'

export const sessionActionDangerClassName =
  'text-danger-000 data-[highlighted]:bg-danger-900 data-[highlighted]:text-danger-000'

const sessionRowActionClassName =
  'absolute right-1.5 top-1/2 z-10 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded text-text-100 opacity-0 transition-opacity duration-200 ease-out hover:!opacity-100 hover:bg-bg-400 hover:text-text-000 focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100'

export const SessionActionDropdown = ({
  title,
  mobileMode = false,
  onOpenChange,
  renderLabel
}: {
  title: string
  mobileMode?: boolean
  onOpenChange?: (open: boolean) => void
  renderLabel?: ActionMenuLabelRenderer<SessionActionId>
}): React.JSX.Element => {
  const { t } = useTranslation()
  const { entries, execute } = useActionMenuTarget<SessionActionId>()

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="session-action-trigger"
          className={cn(sessionRowActionClassName, mobileMode && 'opacity-100')}
          aria-label={t('Open actions for {{title}}', { title })}
        >
          <span className="flex size-3.5 items-center justify-center" aria-hidden="true">
            <MoreVertical className="size-3.5" strokeWidth={2} />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        aria-label={t('Session actions')}
        className={cn('min-w-[9rem]', mobileMode && 'z-[80]')}
        side="right"
        align="start"
        sideOffset={6}
      >
        <ActionMenuItems
          entries={entries}
          onSelect={(actionId) => void execute(actionId)}
          compact={false}
          dangerClassName={sessionActionDangerClassName}
          renderLabel={renderLabel}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
