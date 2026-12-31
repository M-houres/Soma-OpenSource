import { FocusScope } from '@radix-ui/react-focus-scope'
import { AlertTriangle, Menu, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { OverlayLayerProvider } from '@/components/ui/overlay-layer'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useProjectFormDialog } from '@/hooks/useProjectFormDialog'
import { cn } from '@/lib/utils'
import { useNavigationStore } from '@/stores/navigation-store'
import { ProjectFormDialog } from '@/pages/home/ProjectFormDialog'

import { SomaPrimaryNavigation } from './SomaPrimaryNavigation'
import { SomaSidebarFooter } from './SomaSidebarFooter'
import { useSomaPublicConfig } from './soma-public-config-context'
import {
  clampSomaSidebarWidth,
  SOMA_SIDEBAR_COLLAPSED_WIDTH,
  SOMA_SIDEBAR_DEFAULT_WIDTH,
  useSomaNavigationStore
} from './soma-navigation-store'

type SomaPageShellProps = Readonly<{
  children: React.ReactNode
  className?: string
  contentClassName?: string
  hideNavigation?: boolean
  showProjects?: boolean
  scrollResetKey?: string | number
}>

const SomaPageShellContent = ({
  children,
  className,
  contentClassName,
  hideNavigation = false,
  showProjects = true,
  scrollResetKey
}: SomaPageShellProps): React.JSX.Element => {
  const { t } = useTranslation()
  const { config } = useSomaPublicConfig()
  const isCompactDesktop = useMediaQuery('(max-width: 1023px)')
  const collapsed = useSomaNavigationStore((state) => state.sidebarCollapsed)
  const setCollapsed = useSomaNavigationStore((state) => state.setSidebarCollapsed)
  const [compactExpanded, setCompactExpanded] = useState(false)
  const sidebarWidth = useSomaNavigationStore((state) => state.sidebarWidth)
  const setSidebarWidth = useSomaNavigationStore((state) => state.setSidebarWidth)
  const [mobileOpen, setMobileOpen] = useState(false)
  const openProjectDraft = useNavigationStore((state) => state.openProjectDraft)
  const projectForm = useProjectFormDialog({
    onCreated: (project) => {
      void openProjectDraft(project.id, 'user')
    }
  })
  const mainRef = useRef<HTMLElement | null>(null)
  const mobileTriggerRef = useRef<HTMLButtonElement | null>(null)
  const mobileDialogRef = useRef<HTMLElement | null>(null)
  const mobileWasOpenRef = useRef(false)
  const [resizeWidth, setResizeWidth] = useState<number>()
  const [isResizing, setIsResizing] = useState(false)
  const resizeStateRef = useRef<
    | {
        pointerId: number
        startX: number
        startWidth: number
        width: number
      }
    | undefined
  >(undefined)
  // At 1366x768 with Windows display scaling at 150%, the content viewport is roughly 911 CSS
  // pixels. Keep the desktop shell there, but collapse the full navigation to its icon rail so
  // the workspace remains usable. Do not overwrite the user's persisted expanded/collapsed choice.
  const navigationCollapsed = isCompactDesktop ? !compactExpanded : collapsed
  const renderedSidebarWidth = navigationCollapsed
    ? SOMA_SIDEBAR_COLLAPSED_WIDTH
    : (resizeWidth ?? sidebarWidth)
  const openNewProject = (): void => {
    setMobileOpen(false)
    projectForm.openCreateDialog()
  }

  const startResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    const state = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: sidebarWidth,
      width: sidebarWidth
    }
    resizeStateRef.current = state
    setResizeWidth(sidebarWidth)
    setIsResizing(true)
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const moveResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const state = resizeStateRef.current
    if (!state) return
    const width = clampSomaSidebarWidth(state.startWidth + event.clientX - state.startX)
    state.width = width
    setResizeWidth(width)
  }

  const finishResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const state = resizeStateRef.current
    if (!state) return
    resizeStateRef.current = undefined
    setResizeWidth(undefined)
    setIsResizing(false)
    setSidebarWidth(state.width)
    if (event.currentTarget.hasPointerCapture?.(state.pointerId)) {
      event.currentTarget.releasePointerCapture(state.pointerId)
    }
  }

  const resizeWithKeyboard = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Home') {
      event.preventDefault()
      setSidebarWidth(SOMA_SIDEBAR_DEFAULT_WIDTH)
      return
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    setSidebarWidth(sidebarWidth + (event.key === 'ArrowRight' ? 8 : -8))
  }

  useEffect(() => {
    const reset = window.setTimeout(() => setCompactExpanded(false), 0)
    return () => window.clearTimeout(reset)
  }, [isCompactDesktop])

  useEffect(() => {
    const toggleFromShortcut = (event: KeyboardEvent): void => {
      const isMac = window.api?.platform === 'darwin'
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.key.toLowerCase() !== 'b' ||
        !(isMac ? event.metaKey : event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        document.querySelector(
          '[role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"])'
        ) !== null
      ) {
        return
      }
      event.preventDefault()
      if (isCompactDesktop) setCompactExpanded((expanded) => !expanded)
      else setCollapsed(!collapsed)
    }
    window.addEventListener('keydown', toggleFromShortcut)
    return () => window.removeEventListener('keydown', toggleFromShortcut)
  }, [collapsed, isCompactDesktop, setCollapsed])

  useEffect(() => {
    if (mobileOpen) {
      mobileWasOpenRef.current = true
      mobileDialogRef.current?.focus()
      return
    }

    if (!mobileWasOpenRef.current) return
    mobileWasOpenRef.current = false
    const trigger = mobileTriggerRef.current
    if (trigger?.isConnected) trigger.focus()
  }, [mobileOpen])

  useEffect(() => {
    const main = mainRef.current
    if (main && typeof main.scrollTo === 'function') main.scrollTo({ top: 0 })
  }, [scrollResetKey])

  return (
    <div className={cn('flex h-[100dvh] w-full min-w-0 overflow-hidden bg-bg-10', className)}>
      {!hideNavigation ? (
        <aside
          className={cn(
            'relative hidden shrink-0 border-r border-border-300/70 bg-bg-10 min-[900px]:flex min-[900px]:flex-col',
            isResizing ? 'select-none' : 'transition-[width] duration-200 ease-out'
          )}
          style={{ width: `${renderedSidebarWidth}px` }}
        >
          <div className="flex min-h-0 flex-1 flex-col bg-bg-10">
            <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-2 pt-2.5">
              <SomaPrimaryNavigation
                collapsed={navigationCollapsed}
                showProjects={showProjects}
                showBrand={false}
                onNewProject={openNewProject}
                collapseKeyShortcut={window.api?.platform === 'darwin' ? 'Meta+B' : 'Control+B'}
                showCollapseToggle
                onToggleCollapsed={() => {
                  if (isCompactDesktop) setCompactExpanded((expanded) => !expanded)
                  else setCollapsed(!collapsed)
                }}
              />
            </div>
            <SomaSidebarFooter collapsed={navigationCollapsed} />
          </div>
          {!navigationCollapsed ? (
            <div
              data-testid="soma-sidebar-resize-handle"
              role="separator"
              aria-orientation="vertical"
              aria-label={t('Resize sidebar')}
              aria-valuemin={200}
              aria-valuemax={360}
              aria-valuenow={renderedSidebarWidth}
              tabIndex={0}
              title={t('Resize sidebar')}
              onPointerDown={startResize}
              onPointerMove={moveResize}
              onPointerUp={finishResize}
              onPointerCancel={finishResize}
              onDoubleClick={() => setSidebarWidth(SOMA_SIDEBAR_DEFAULT_WIDTH)}
              onKeyDown={resizeWithKeyboard}
              className="absolute inset-y-0 -right-1 z-30 hidden w-2 cursor-col-resize touch-none outline-none after:pointer-events-none after:absolute after:inset-y-0 after:left-1/2 after:w-px after:bg-transparent hover:after:bg-primary/40 focus-visible:after:bg-primary/70 min-[900px]:block"
            />
          ) : null}
        </aside>
      ) : null}

      {!hideNavigation && mobileOpen ? (
        <div className="fixed inset-x-0 bottom-0 top-[var(--windows-titlebar-height,0px)] z-[80] min-[900px]:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label={t('Close navigation')}
            tabIndex={-1}
            onClick={() => setMobileOpen(false)}
          />
          <FocusScope
            asChild
            loop
            trapped
            onMountAutoFocus={(event) => event.preventDefault()}
            onUnmountAutoFocus={(event) => event.preventDefault()}
          >
            <aside
              ref={mobileDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={t('Soma navigation')}
              tabIndex={-1}
              className="relative flex h-full w-[min(84vw,280px)] flex-col bg-bg-10 shadow-xl outline-none"
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || event.defaultPrevented) return
                event.preventDefault()
                event.stopPropagation()
                setMobileOpen(false)
              }}
            >
              <button
                type="button"
                className="absolute right-14 top-3 z-30 grid size-8 place-items-center rounded-md text-text-300 hover:bg-bg-300 hover:text-text-000"
                aria-label={t('Close navigation')}
                onClick={() => setMobileOpen(false)}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
              <div className="flex min-h-0 flex-1 flex-col bg-bg-10">
                <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-2 pt-2.5">
                  <OverlayLayerProvider value={80}>
                    <SomaPrimaryNavigation
                      showBrand={false}
                      showProjects={showProjects}
                      onNewProject={openNewProject}
                      onNavigate={() => setMobileOpen(false)}
                    />
                  </OverlayLayerProvider>
                </div>
                <SomaSidebarFooter onNavigate={() => setMobileOpen(false)} />
              </div>
            </aside>
          </FocusScope>
        </div>
      ) : null}

      <div
        className="flex min-w-0 flex-1 flex-col bg-bg-000"
        inert={mobileOpen ? true : undefined}
        aria-hidden={mobileOpen ? true : undefined}
      >
        {!hideNavigation ? (
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border-300/80 bg-bg-000 px-3 min-[900px]:hidden">
            <button
              ref={mobileTriggerRef}
              type="button"
              className="grid size-8 place-items-center rounded-md text-text-200 hover:bg-bg-300 hover:text-text-000"
              aria-label={t('Open navigation')}
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="size-4" aria-hidden="true" />
            </button>
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-text-000">Soma</span>
          </div>
        ) : null}
        <main
          ref={mainRef}
          className={cn(
            'scrollbar-auto-hide min-h-0 flex-1 overflow-x-hidden overflow-y-auto',
            contentClassName
          )}
        >
          {config?.site.maintenanceMode ? (
            <div
              role="status"
              className="flex items-start gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs leading-5 text-amber-900 dark:text-amber-100"
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                <span className="font-semibold">{t('Maintenance mode')}: </span>
                {config.site.maintenanceMessage ||
                  t('Soma is in maintenance mode. Some operations may be unavailable.')}
              </span>
            </div>
          ) : null}
          {children}
        </main>
      </div>
      {!hideNavigation ? <ProjectFormDialog {...projectForm.dialogProps} /> : null}
    </div>
  )
}

export const SomaPageShell = (props: SomaPageShellProps): React.JSX.Element => (
  <SomaPageShellContent {...props} />
)
