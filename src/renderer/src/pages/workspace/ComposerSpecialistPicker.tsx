import { Check, LoaderCircle, Plus, Search, Store, UserRound, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SomaGeneMark } from '@/components/soma-gene-mark'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { specialistSkillConflicts } from '@/pages/settings/specialist-skill-conflicts'
import {
  compareSomaSpecialists,
  somaSpecialistName,
  somaSpecialistSummary
} from '@/pages/soma/soma-specialist-presentation'
import { openSomaSpecialistLibrary } from '@/pages/soma/soma-specialist-library'
import { useMarketplaceStore } from '@/stores/marketplace-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import type { SpecialistListItem } from '../../../../shared/specialist'
import type { MarketplaceSpecialistListing } from '../../../../shared/specialist-marketplace'
import { SpecialistAvatar } from '../settings/specialist-avatar'
import {
  announceComposerPickerOpen,
  COMPOSER_PICKER_OPEN_EVENT,
  COMPOSER_PICKER_PANEL_MAX_HEIGHT_PX,
  composerPickerCloseButtonClass,
  composerPickerHeaderClass,
  composerPickerListClass,
  composerPickerPanelShellClass,
  composerPickerPanelSizeClass,
  composerPickerSearchInputClass,
  type ComposerPickerKind
} from './composer/composer-popover-layout'
import { useComposerPopoverMaxHeight } from './composer/use-composer-popover-max-height'

type RunnableSpecialistItem = Exclude<SpecialistListItem, { kind: 'reviewer' }>

type ComposerSpecialistPickerProps = {
  selectedId: string | undefined
  readOnly?: boolean
  onChange: (specialistId: string | undefined) => void
}

type PickerOption = {
  key: string
  id: string | undefined
  name: string
  description: string
  searchText: string
  specialist?: RunnableSpecialistItem
}

const ComposerSpecialistPicker = ({
  selectedId,
  readOnly = false,
  onChange
}: ComposerSpecialistPickerProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const items = useSpecialistStore((state) => state.items)
  const isLoaded = useSpecialistStore((state) => state.isLoaded)
  const load = useSpecialistStore((state) => state.load)
  const marketplaceSnapshot = useMarketplaceStore((state) => state.snapshot)
  const refreshMarketplace = useMarketplaceStore((state) => state.refresh)
  const marketplaceRefreshing = useMarketplaceStore((state) => state.isRefreshing)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onOtherPickerOpen = (event: Event): void => {
      if ((event as CustomEvent<ComposerPickerKind>).detail !== 'specialist') setOpen(false)
    }
    window.addEventListener(COMPOSER_PICKER_OPEN_EVENT, onOtherPickerOpen)
    return () => window.removeEventListener(COMPOSER_PICKER_OPEN_EVENT, onOtherPickerOpen)
  }, [])
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [installingId, setInstallingId] = useState<string>()
  const [installError, setInstallError] = useState<string>()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const composingRef = useRef(false)
  const listboxId = useId()
  useComposerPopoverMaxHeight({
    open,
    panelRef,
    preferredMaxHeightPx: COMPOSER_PICKER_PANEL_MAX_HEIGHT_PX
  })
  useEffect(() => {
    if (open && !isLoaded && typeof window.api?.specialist?.list === 'function') {
      void load()
    }
  }, [isLoaded, load, open])

  useEffect(() => {
    if (typeof window.api?.specialist?.onCatalogChanged !== 'function') return
    return window.api.specialist.onCatalogChanged(() => {
      void load()
    })
  }, [load])

  useEffect(() => {
    if (!open || typeof window.api?.specialist?.listMarketplace !== 'function') return
    void refreshMarketplace()
  }, [open, refreshMarketplace])

  const selected = items.find(
    (item): item is RunnableSpecialistItem => item.kind !== 'reviewer' && item.id === selectedId
  )
  const selectedName = selected
    ? somaSpecialistName(selected.id, selected.displayName ?? selected.name)
    : selectedId
      ? isLoaded
        ? t('Unavailable')
        : t('Loading…')
      : t('Main Agent')
  const specialistDisplayName = (specialist: RunnableSpecialistItem): string =>
    somaSpecialistName(specialist.id, specialist.displayName ?? specialist.name)
  const enabledSpecialists = items
    .filter((item): item is RunnableSpecialistItem => item.kind !== 'reviewer' && item.enabled)
    .sort((left, right) =>
      compareSomaSpecialists(
        { id: left.id, name: specialistDisplayName(left) },
        { id: right.id, name: specialistDisplayName(right) }
      )
    )
  const options: PickerOption[] = [
    {
      key: '__main-agent-option',
      id: undefined,
      name: t('Main Agent'),
      description: '',
      searchText: t('Main Agent')
    },
    ...enabledSpecialists.map((specialist) => {
      const name = specialistDisplayName(specialist)
      return {
        key: specialist.id,
        id: specialist.id,
        name,
        description: somaSpecialistSummary(specialist.id, specialist.description),
        searchText: `${name} ${specialist.displayName ?? ''} ${specialist.name} ${specialist.description}`,
        specialist
      }
    })
  ]
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const filteredOptions = normalizedQuery
    ? options.filter((option) => option.searchText.toLocaleLowerCase().includes(normalizedQuery))
    : options
  const safeActiveIndex = Math.min(activeIndex, Math.max(filteredOptions.length - 1, 0))
  const activeOption = filteredOptions[safeActiveIndex]
  const selectedProfile = selectedId
    ? items.find(
        (item): item is RunnableSpecialistItem => item.kind !== 'reviewer' && item.id === selectedId
      )
    : undefined
  const restrictsCapabilities =
    selectedProfile?.kind === 'custom' && selectedProfile.capabilityMode === 'selected'

  // Builtin Specialists are installed by the application, not through the Marketplace. Treat
  // every catalog ID as installed so the same Specialist is never offered twice in one picker.
  const installedIds = new Set(items.map((item) => item.id))
  const marketplaceCandidates = (marketplaceSnapshot?.specialists ?? [])
    .filter((listing) => !listing.installedVersion && !installedIds.has(listing.id))
    .sort((left, right) =>
      compareSomaSpecialists(
        { id: left.id, name: somaSpecialistName(left.id, left.displayName) },
        { id: right.id, name: somaSpecialistName(right.id, right.displayName) }
      )
    )
  // Auto Research is the flagship launch Specialist. Keep it visible at the top of the picker
  // instead of burying it among the other installed Specialists. It ships with Soma; the
  // marketplace candidate is only a fallback when the bundled package is not installed yet.
  const featuredMarketplaceCandidate = normalizedQuery
    ? undefined
    : marketplaceCandidates.find((listing) => listing.id === 'auto-research-specialist')
  const remainingMarketplaceCandidates = featuredMarketplaceCandidate
    ? marketplaceCandidates.filter((listing) => listing.id !== featuredMarketplaceCandidate.id)
    : marketplaceCandidates
  const filteredMarketplaceCandidates = normalizedQuery
    ? marketplaceCandidates.filter((listing) => {
        const name = somaSpecialistName(listing.id, listing.displayName)
        return `${name} ${listing.displayName} ${listing.summary} ${listing.id}`
          .toLocaleLowerCase()
          .includes(normalizedQuery)
      })
    : remainingMarketplaceCandidates

  const chooseOption = (option: PickerOption): void => {
    onChange(option.id)
    setOpen(false)
  }

  const openMarketplaceRelease = (listing: MarketplaceSpecialistListing): void => {
    setOpen(false)
    openSomaSpecialistLibrary({
      kind: 'marketplace-release',
      sourceId: listing.sourceId,
      id: listing.id,
      version: listing.version,
      sourceName: listing.sourceName,
      sourceTrust: listing.sourceTrust,
      installedVersion: listing.installedVersion,
      updateAvailable: listing.updateAvailable
    })
  }

  const installMarketplaceSpecialist = async (
    listing: MarketplaceSpecialistListing
  ): Promise<void> => {
    const specialistApi = window.api?.specialist
    if (
      typeof specialistApi?.getMarketplaceRelease !== 'function' ||
      typeof specialistApi.prepareMarketplaceInstall !== 'function' ||
      typeof specialistApi.installMarketplace !== 'function'
    ) {
      openMarketplaceRelease(listing)
      return
    }

    setInstallingId(listing.id)
    setInstallError(undefined)
    let candidateToken: string | undefined
    try {
      const release = await specialistApi.getMarketplaceRelease({
        sourceId: listing.sourceId,
        specialistId: listing.id,
        version: listing.version
      })
      const preview = await specialistApi.prepareMarketplaceInstall({
        sourceId: listing.sourceId,
        specialistId: listing.id,
        version: listing.version,
        selectedSkillIds: release.defaultSkillIds,
        selectedConnectorIds: [
          ...release.defaultConnectorIds,
          ...release.connectors
            .filter((connector) => connector.required)
            .map((connector) => connector.id)
        ]
      })
      candidateToken = preview.package.candidateToken
      const conflicts = specialistSkillConflicts(preview.package.summary?.skills)
      if (
        !preview.package.installable ||
        conflicts.length > 0 ||
        preview.package.overwrite?.modifiedSinceImport === true
      ) {
        void specialistApi.cancelMarketplaceCandidate({ candidateToken }).catch(() => undefined)
        candidateToken = undefined
        openMarketplaceRelease(listing)
        return
      }

      const result = await specialistApi.installMarketplace({
        candidateToken,
        skillConflictResolutions: []
      })
      candidateToken = undefined
      if (result.status !== 'installed') {
        openMarketplaceRelease(listing)
        return
      }

      await useSpecialistStore.getState().load({ force: true })
      onChange(listing.id)
      setOpen(false)
    } catch {
      setInstallError(t('Could not install this Specialist.'))
    } finally {
      if (candidateToken) {
        void specialistApi.cancelMarketplaceCandidate({ candidateToken }).catch(() => undefined)
      }
      setInstallingId(undefined)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        composingRef.current = false
        if (nextOpen) announceComposerPickerOpen('specialist')
        setOpen(nextOpen)
        setInstallError(undefined)
        if (nextOpen) {
          setQuery('')
          const selectedIndex = options.findIndex((option) => option.id === selectedId)
          setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={readOnly}
          className="relative flex h-8 max-w-[11rem] shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-text-300 transition-colors before:absolute before:content-[''] hover:bg-bg-200 hover:text-text-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:before:-inset-y-1.5 [@media(pointer:coarse)]:before:inset-x-0"
          aria-label={t('Choose Specialist: {{name}}', { name: selectedName })}
          title={selected ? selectedName : t('Specialist')}
          data-testid="composer-specialist-picker-trigger"
        >
          {selected ? (
            <SpecialistAvatar
              id={selected.id}
              iconKey={selected.iconKey}
              colorKey={selected.colorKey}
              size="sm"
            />
          ) : (
            <UserRound className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          )}
          <span className="hidden min-w-0 truncate sm:inline">
            {selected ? selectedName : t('Specialist')}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={panelRef}
        side="top"
        align="start"
        sideOffset={8}
        collisionPadding={8}
        className={cn(composerPickerPanelSizeClass, composerPickerPanelShellClass)}
        onEscapeKeyDown={(event) => {
          if (event.isComposing || composingRef.current || event.keyCode === 229)
            event.preventDefault()
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus()
        }}
      >
        <div className={composerPickerHeaderClass}>
          <Search className="size-3.5 shrink-0 text-text-300" strokeWidth={2} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value)
              setActiveIndex(0)
            }}
            onCompositionStart={() => {
              composingRef.current = true
            }}
            onCompositionEnd={() => {
              composingRef.current = false
            }}
            onKeyDown={(event) => {
              if (
                event.nativeEvent.isComposing ||
                composingRef.current ||
                event.nativeEvent.keyCode === 229
              )
                return
              if (filteredOptions.length === 0) return
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActiveIndex((safeActiveIndex + 1) % filteredOptions.length)
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActiveIndex(
                  (safeActiveIndex - 1 + filteredOptions.length) % filteredOptions.length
                )
              } else if (event.key === 'Home') {
                event.preventDefault()
                setActiveIndex(0)
              } else if (event.key === 'End') {
                event.preventDefault()
                setActiveIndex(filteredOptions.length - 1)
              } else if (event.key === 'Enter' && activeOption) {
                event.preventDefault()
                chooseOption(activeOption)
              }
            }}
            placeholder={t('Search specialists…')}
            aria-label={t('Search specialists')}
            aria-expanded={open}
            aria-controls={listboxId}
            aria-activedescendant={activeOption ? `${listboxId}-${activeOption.key}` : undefined}
            autoComplete="off"
            className={composerPickerSearchInputClass}
          />
          <button
            type="button"
            aria-label={t('Close')}
            title={t('Close')}
            onClick={() => setOpen(false)}
            className={composerPickerCloseButtonClass}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        {restrictsCapabilities ? (
          <p className="px-2 pb-1.5 text-xs leading-4 text-text-300">
            {t('This Specialist limits which skills and research data are available.')}
          </p>
        ) : null}
        <div className={composerPickerListClass}>
          {isLoaded && featuredMarketplaceCandidate ? (
            <div className="mb-1 border-b border-border-200/70 pb-1">
              <p className="px-2 py-1 text-xs font-medium tracking-wide text-text-300 uppercase">
                {t('Recommended')}
              </p>
              <button
                type="button"
                disabled={installingId !== undefined}
                onClick={() => void installMarketplaceSpecialist(featuredMarketplaceCandidate)}
                className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] text-text-100 outline-none hover:bg-bg-200 hover:text-text-000 disabled:cursor-wait disabled:opacity-70"
                data-testid={`composer-specialist-marketplace-option-${featuredMarketplaceCandidate.id}`}
              >
                <SpecialistAvatar id={featuredMarketplaceCandidate.id} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    {somaSpecialistName(
                      featuredMarketplaceCandidate.id,
                      featuredMarketplaceCandidate.displayName
                    )}
                  </span>
                  <span className="block line-clamp-2 text-xs leading-4 text-text-300">
                    {somaSpecialistSummary(
                      featuredMarketplaceCandidate.id,
                      featuredMarketplaceCandidate.summary
                    )}
                  </span>
                </span>
                {installingId === featuredMarketplaceCandidate.id ? (
                  <LoaderCircle
                    className="size-3.5 shrink-0 animate-spin text-primary"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="shrink-0 text-xs font-medium text-primary">{t('Install')}</span>
                )}
              </button>
            </div>
          ) : null}
          {isLoaded && enabledSpecialists.length === 0 && marketplaceCandidates.length === 0 ? (
            <div className="px-2 pt-2 pb-1 text-center">
              <p className="text-[12px] text-text-200">{t('No specialists installed yet.')}</p>
              <p className="mt-1 text-xs leading-4 text-text-300">
                {t('Install one in Research specialists, then bind it to this conversation.')}
              </p>
            </div>
          ) : null}
          {!isLoaded ? (
            <div className="flex items-center gap-2 px-2 py-5 text-[12px] text-text-300">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              {t('Loading…')}
            </div>
          ) : (
            <div id={listboxId} role="listbox" aria-label={t('Choose Specialist')} className="mt-1">
              {filteredOptions.length > 0 ? (
                filteredOptions.map((option, index) => {
                  const isActive = index === safeActiveIndex
                  const isSelected = option.id === selectedId
                  return (
                    <button
                      key={option.key}
                      id={`${listboxId}-${option.key}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={cn(
                        'flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] text-text-100 outline-none [@media(pointer:coarse)]:min-h-11',
                        isActive && 'bg-bg-200 text-text-000'
                      )}
                      onPointerMove={() => setActiveIndex(index)}
                      onClick={() => chooseOption(option)}
                      data-testid={`composer-specialist-option-${option.key}`}
                    >
                      {option.specialist ? (
                        <SpecialistAvatar
                          id={option.specialist.id}
                          iconKey={option.specialist.iconKey}
                          colorKey={option.specialist.colorKey}
                        />
                      ) : (
                        <span
                          className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-bg-300"
                          aria-hidden="true"
                        >
                          <SomaGeneMark className="size-4" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{option.name}</span>
                        {option.description ? (
                          <span className="mt-0.5 block line-clamp-2 text-xs leading-4 text-text-300">
                            {option.description}
                          </span>
                        ) : null}
                      </span>
                      {isSelected ? (
                        <Check
                          className="size-4 shrink-0 text-primary"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  )
                })
              ) : (
                <div role="status" className="px-2 py-4 text-center text-[12px] text-text-300">
                  {t('No Specialists match “{{query}}”.', { query: query.trim() })}
                </div>
              )}
              {isLoaded && selectedId && !selected ? (
                <div
                  className="flex min-h-9 items-center gap-2 rounded-lg px-2 py-1 text-[13px] text-text-300 opacity-60"
                  data-testid="composer-specialist-option-unavailable"
                  aria-disabled="true"
                >
                  <UserRound className="size-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate line-through">
                    {selectedProfile
                      ? somaSpecialistName(
                          selectedProfile.id,
                          selectedProfile.displayName ?? selectedProfile.name
                        )
                      : t('Unavailable')}
                  </span>
                  <span className="text-xs">{t('Unavailable')}</span>
                </div>
              ) : null}
            </div>
          )}
          {filteredMarketplaceCandidates.length > 0 || marketplaceRefreshing || normalizedQuery ? (
            <div className="mt-1 border-t border-border-200/70 pt-1">
              <p className="px-2 py-1 text-xs font-medium tracking-wide text-text-300 uppercase">
                {t('Available to install')}
              </p>
              {filteredMarketplaceCandidates.map((listing) => {
                const isInstalling = installingId === listing.id
                return (
                  <button
                    key={`${listing.sourceId}:${listing.id}`}
                    type="button"
                    disabled={installingId !== undefined}
                    onClick={() => void installMarketplaceSpecialist(listing)}
                    className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] text-text-100 outline-none hover:bg-bg-200 hover:text-text-000 disabled:cursor-wait disabled:opacity-70"
                    data-testid={`composer-specialist-marketplace-option-${listing.id}`}
                  >
                    <span
                      className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                      aria-hidden="true"
                    >
                      <Store className="size-3.5" strokeWidth={2} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        {somaSpecialistName(listing.id, listing.displayName)}
                      </span>
                      <span className="block line-clamp-2 text-xs leading-4 text-text-300">
                        {somaSpecialistSummary(listing.id, listing.summary)}
                      </span>
                    </span>
                    {isInstalling ? (
                      <LoaderCircle
                        className="size-3.5 shrink-0 animate-spin text-primary"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="shrink-0 text-xs font-medium text-primary">
                        {t('Install')}
                      </span>
                    )}
                  </button>
                )
              })}
              {marketplaceRefreshing && filteredMarketplaceCandidates.length === 0 ? (
                <div className="flex items-center gap-2 px-2 py-2 text-xs text-text-300">
                  <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                  {t('Loading…')}
                </div>
              ) : null}
              {filteredMarketplaceCandidates.length === 0 && normalizedQuery ? (
                <p className="px-2 pb-2 text-xs text-text-300">{t('No matches')}</p>
              ) : null}
            </div>
          ) : null}
          {installError ? (
            <p role="alert" className="px-2 pt-1 text-xs leading-4 text-status-danger-foreground">
              {installError}
            </p>
          ) : null}
        </div>
        <div className="mt-1 shrink-0 border-t border-border-200/70 pt-1">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              openSomaSpecialistLibrary()
            }}
            className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] text-text-200 outline-none hover:bg-bg-200 hover:text-text-000"
            data-testid="composer-specialist-marketplace"
          >
            <Store className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {t('Research specialists')}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              openSomaSpecialistLibrary({ kind: 'create' })
            }}
            className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] text-text-200 outline-none hover:bg-bg-200 hover:text-text-000"
            data-testid="composer-specialist-create"
          >
            <Plus className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {t('Create new…')}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export { ComposerSpecialistPicker }
