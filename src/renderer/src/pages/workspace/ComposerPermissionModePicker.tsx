import { Check, Shield } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  PermissionProfileId,
  SessionPermissionProfileState
} from '../../../../shared/permission-profiles'
import { AgentControlMenuContent, AgentControlMenuItemTooltip } from './AgentControlMenuItemTooltip'
import { FullAccessConfirmationDialog } from './FullAccessConfirmationDialog'
import { permissionProfiles, profileCapsuleClassName } from './permission-profile-options'

import { DropdownMenu, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

type ComposerPermissionModePickerProps = {
  profile: PermissionProfileId
  profileState?: SessionPermissionProfileState
  readOnly?: boolean
  onChange: (profile: PermissionProfileId) => void
}

const triggerButtonClassName =
  'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-text-300 transition-colors duration-200 ease-out hover:bg-bg-200 hover:text-text-100 disabled:cursor-not-allowed disabled:opacity-50'

const ComposerPermissionModePicker = ({
  profile,
  profileState,
  readOnly = false,
  onChange
}: ComposerPermissionModePickerProps): React.JSX.Element => {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmFullAccess, setConfirmFullAccess] = useState(false)
  const [tooltipCollisionBoundary, setTooltipCollisionBoundary] = useState<HTMLElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const fullAccessUnavailable = profileState?.fullAccessAvailable === false
  const currentProfile = permissionProfiles.find((candidate) => candidate.id === profile)
  const currentLabel = t(currentProfile?.labelKey ?? 'Ask for approval')
  const CurrentProfileIcon = currentProfile?.icon ?? Shield

  useEffect(() => {
    if (!menuOpen) return
    setTooltipCollisionBoundary(
      triggerRef.current?.closest<HTMLElement>('[data-slot="resizable-panel"]') ?? null
    )
  }, [menuOpen])

  const selectProfile = (next: PermissionProfileId): void => {
    if (next === profile) return

    if (next === 'full') {
      setConfirmFullAccess(true)
      return
    }

    onChange(next)
  }

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-label={`${t('Permission')}: ${currentLabel}`}
            title={`${t('Permission')}: ${currentLabel}`}
            className={cn(triggerButtonClassName, profileCapsuleClassName[profile])}
            data-testid="composer-permission-trigger"
          >
            <CurrentProfileIcon className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="whitespace-nowrap text-xs font-medium">{t('Permission')}</span>
          </button>
        </DropdownMenuTrigger>
        <AgentControlMenuContent
          boundary={tooltipCollisionBoundary}
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          className="max-h-[calc(100dvh-1rem)] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto p-1"
        >
          {permissionProfiles.map((candidate) => {
            const ProfileIcon = candidate.icon
            const isSelected = candidate.id === profile
            const isFull = candidate.id === 'full'
            const isDisabled = isFull && fullAccessUnavailable
            const itemDisabled = readOnly || isDisabled
            const description = isDisabled
              ? t('The current agent does not support native bypass mode.')
              : t(candidate.descriptionKey)

            return (
              <AgentControlMenuItemTooltip key={candidate.id} description={description}>
                <DropdownMenuItem
                  aria-disabled={itemDisabled}
                  className="items-center gap-2 px-2 py-1.5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                  onSelect={(event) => {
                    if (itemDisabled) {
                      event.preventDefault()
                      return
                    }
                    selectProfile(candidate.id)
                  }}
                >
                  <ProfileIcon
                    className={cn(
                      'size-4 shrink-0',
                      isFull
                        ? 'text-status-warning-foreground dark:text-status-warning-dark-foreground'
                        : 'text-text-200'
                    )}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-[13px] font-medium leading-5',
                      isFull &&
                        'text-status-warning-foreground dark:text-status-warning-dark-foreground'
                    )}
                  >
                    {t(candidate.labelKey)}
                  </span>
                  {isSelected ? (
                    <Check className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              </AgentControlMenuItemTooltip>
            )
          })}
          {profile === 'auto' && profileState?.autoReviewStrategy === 'conservative' ? (
            <div className="mx-1 mt-1 rounded-md bg-bg-200 px-2 py-1.5 text-xs leading-4 text-text-200">
              {t(
                'This agent has no native auto mode. Soma auto-approves only edits to files inside the workspace — commands, network, and MCP tools still ask.'
              )}
            </div>
          ) : null}
        </AgentControlMenuContent>
      </DropdownMenu>

      <FullAccessConfirmationDialog
        open={confirmFullAccess}
        onOpenChange={setConfirmFullAccess}
        disabled={readOnly || fullAccessUnavailable}
        onConfirm={() => onChange('full')}
      />
    </>
  )
}

export { ComposerPermissionModePicker }
