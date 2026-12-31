import { animate } from 'motion'
import { PanelLeft, PanelRight } from 'lucide-react'
import { FocusScope } from '@radix-ui/react-focus-scope'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { flushSync } from 'react-dom'
import type { PanelImperativeHandle, PanelSize } from 'react-resizable-panels'

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import {
  SOMA_SIDEBAR_COLLAPSED_WIDTH,
  SOMA_SIDEBAR_MAX_WIDTH,
  SOMA_SIDEBAR_MIN_WIDTH,
  clampSomaSidebarWidth,
  useSomaNavigationStore
} from '@/pages/soma/soma-navigation-store'

import { MobilePreviewSheet } from './MobilePreviewSheet'
import { PreviewPanel } from './PreviewPanel'
import type { RestoredPlanResponder } from './session-plan/SessionPlanSurfaces'
import type { PreviewInteractionPort } from './previews/preview-types'

const PANEL_COLLAPSED_SIZE = 0
const PANEL_COLLAPSED_SIZE_CSS = `${PANEL_COLLAPSED_SIZE}%`
const PANEL_COLLAPSED_THRESHOLD = 0.1

const SIDEBAR_TOGGLE_RIGHT_INSET = 38
// Keep the three-pane desktop shell on common 1366x768 hosts at 150% scaling (~911 CSS px).
// Below 900px the navigation moves to a focus-trapped drawer instead of squeezing unusable panes.
const WORKSPACE_COMPACT_LAYOUT_QUERY = '(max-width: 899px)'
// At compact desktop widths the full sidebar leaves too little room for the conversation. Keep
// the same desktop shell, but present the navigation as an icon rail that the user can expand.
const WORKSPACE_COMPACT_DESKTOP_QUERY = '(min-width: 900px) and (max-width: 1151px)'

const PREVIEW_PANEL_DEFAULT_SIZE = 28
const PREVIEW_PANEL_DEFAULT_SIZE_CSS = `${PREVIEW_PANEL_DEFAULT_SIZE}%`
const PREVIEW_PANEL_MIN_OPEN_SIZE = 24
// Match the visible divider and its hit area to the resize library's hover/drag region.
const WORKSPACE_RESIZE_HANDLE_CLASS_NAME =
  'z-20 after:w-5 before:top-0 before:h-full before:translate-y-0 before:bg-text-200 hover:before:opacity-100 focus-visible:before:opacity-100 data-[separator=hover]:before:opacity-100 data-[separator=active]:before:opacity-100 transition-opacity duration-200 ease-out'
const OPEN_DIALOG_SELECTOR =
  '[role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"])'
const MOBILE_SIDEBAR_FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const panelAnimation = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1] as [number, number, number, number]
}

const prefersReducedMotion = (): boolean =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

type ResizablePanelState = 'open' | 'collapsed'
type PanelAnimationDirection = 'opening' | 'closing'

type AnimatedResizablePanelOptions = {
  enabled?: boolean
  panelState: ResizablePanelState
  defaultOpenSize: number
  minOpenSize: number
  collapsedSize?: number
  collapsedThreshold?: number
  sizeUnit?: 'percent' | 'pixels'
  requestVersion?: number
  onPanelStateChange: (state: ResizablePanelState) => boolean | void
  onPixelWidthChange?: (width: number) => void
  collapseFocusTargetRef: React.RefObject<HTMLButtonElement | null>
}

type AnimatedResizablePanel = {
  panelRef: React.RefObject<PanelImperativeHandle | null>
  separatorRef: React.RefObject<HTMLDivElement | null>
  minSize: string
  onResize: (panelSize: PanelSize, previousPanelSize: PanelSize | undefined) => void
  stopAnimation: () => void
}

// Owns the imperative animation lifecycle shared by the two workspace side panels.
const useAnimatedResizablePanel = ({
  enabled = true,
  panelState,
  defaultOpenSize,
  minOpenSize,
  collapsedSize = PANEL_COLLAPSED_SIZE,
  collapsedThreshold,
  sizeUnit = 'percent',
  requestVersion = 0,
  onPanelStateChange,
  onPixelWidthChange,
  collapseFocusTargetRef
}: AnimatedResizablePanelOptions): AnimatedResizablePanel => {
  const collapsedThresholdValue =
    collapsedThreshold ?? (sizeUnit === 'pixels' ? 1 : PANEL_COLLAPSED_THRESHOLD)
  const sizeComparisonThreshold = sizeUnit === 'pixels' ? 1 : PANEL_COLLAPSED_THRESHOLD
  const panelRef = useRef<PanelImperativeHandle | null>(null)
  const separatorRef = useRef<HTMLDivElement | null>(null)
  const animationRef = useRef<{ stop: () => void } | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const animationDirectionRef = useRef<PanelAnimationDirection | null>(null)
  const lastOpenSizeRef = useRef(defaultOpenSize)
  const hasSyncedInitialSizeRef = useRef(false)
  const [isMinSizeRelaxed, setIsMinSizeRelaxed] = useState(false)
  const formatSize = useCallback(
    (size: number): string =>
      sizeUnit === 'pixels' ? `${Number(size.toFixed(3))}px` : `${Number(size.toFixed(3))}%`,
    [sizeUnit]
  )
  const readSize = useCallback(
    (panel: PanelImperativeHandle): number => {
      const measured = panel.getSize()
      return sizeUnit === 'pixels' ? measured.inPixels : measured.asPercentage
    },
    [sizeUnit]
  )

  // Lets a pointer gesture take ownership from an in-flight open/close animation. Without this the
  // animation keeps writing sizes over the drag, and the drag's resize events are ignored because
  // they still look programmatic.
  const stopAnimation = useCallback((): void => {
    animationRef.current?.stop()
    animationRef.current = null
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }
    animationDirectionRef.current = null
    setIsMinSizeRelaxed(false)
  }, [])

  const animatePanelSize = useCallback(
    (
      targetSize: number,
      direction: PanelAnimationDirection,
      options?: { animate?: boolean }
    ): void => {
      const panel = panelRef.current
      if (!panel) return

      animationRef.current?.stop()
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }

      const resizePanel = (size: number): boolean => {
        const currentPanel = panelRef.current

        // Ignore motion callbacks that outlive the panel handle they were created for.
        if (currentPanel !== panel) return false

        currentPanel.resize(formatSize(size))
        return true
      }

      const startFromSize = (currentSize: number): void => {
        if (
          options?.animate === false ||
          Math.abs(currentSize - targetSize) <= sizeComparisonThreshold ||
          prefersReducedMotion()
        ) {
          resizePanel(targetSize)
          if (direction === 'opening') lastOpenSizeRef.current = targetSize
          animationDirectionRef.current = null
          animationRef.current = null
          setIsMinSizeRelaxed(false)
          return
        }

        animationDirectionRef.current = direction
        setIsMinSizeRelaxed(true)
        animationFrameRef.current = window.requestAnimationFrame(() => {
          animationFrameRef.current = null
          const nextPanel = panelRef.current
          if (!nextPanel) return

          const nextCurrentSize = readSize(nextPanel)
          animationRef.current = animate(nextCurrentSize, targetSize, {
            ...panelAnimation,
            onUpdate: resizePanel,
            onComplete: () => {
              const didResize = resizePanel(targetSize)
              if (didResize && direction === 'opening') lastOpenSizeRef.current = targetSize
              animationDirectionRef.current = null
              animationRef.current = null
              setIsMinSizeRelaxed(false)
            }
          })
        })
      }

      try {
        startFromSize(readSize(panel))
      } catch {
        // react-resizable-panels can expose the handle before its layout is registered.
        animationFrameRef.current = window.requestAnimationFrame(() => {
          animationFrameRef.current = null
          const nextPanel = panelRef.current
          if (nextPanel !== panel) return

          try {
            startFromSize(readSize(nextPanel))
          } catch {
            // A detached panel will be synchronized by the next state/layout pass.
          }
        })
      }
    },
    [formatSize, readSize, sizeComparisonThreshold]
  )

  const onResize = useCallback(
    (panelSize: PanelSize, previousPanelSize: PanelSize | undefined): void => {
      // While the mobile drawer owns navigation, the desktop panel is unmounted. Its zero-width
      // teardown must not be persisted as the user's collapsed preference.
      if (!enabled) return
      onPixelWidthChange?.(panelSize.inPixels)

      const measuredSize = sizeUnit === 'pixels' ? panelSize.inPixels : panelSize.asPercentage
      const previousMeasuredSize =
        previousPanelSize === undefined
          ? undefined
          : sizeUnit === 'pixels'
            ? previousPanelSize.inPixels
            : previousPanelSize.asPercentage
      const isNearCollapsedSize = measuredSize <= collapsedThresholdValue

      // A pointer gesture that began before the collapse owns the resize, even while a close
      // animation is still settling. Both the library-driven drag and our pointer fallback mark
      // the separator; stopping the animation here keeps it from fighting the drag.
      const separator = separatorRef.current
      const isPointerResizeActive =
        separator?.getAttribute('data-separator') === 'active' ||
        separator?.getAttribute('data-soma-pointer-resizing') === 'true'
      if (isPointerResizeActive) stopAnimation()

      const animationDirection = animationDirectionRef.current
      const isOpeningAnimationResize =
        animationDirection === 'opening' &&
        (previousMeasuredSize === undefined || measuredSize >= previousMeasuredSize)
      const isClosingAnimationResize =
        animationDirection === 'closing' &&
        (previousMeasuredSize === undefined || measuredSize <= previousMeasuredSize)

      // panel.resize() calls from our own animations reach this callback a frame or more late.
      // When the user collapses while the opening animation is still running, those queued opening
      // sizes used to be read as a user drag and pushed 'open' back into the store, resurrecting
      // the stale state. While closing, only shrinking frames are credible; anything else is a
      // stale animation echo and the store already owns the collapsed target.
      if (animationDirection === 'closing' && !isClosingAnimationResize) {
        return
      }
      if (isNearCollapsedSize && isOpeningAnimationResize) return
      if (!isNearCollapsedSize && isClosingAnimationResize) return

      // The library emits an initial layout before the synchronization effect runs. Treating
      // that provisional size as a user choice can overwrite the persisted width and make the
      // navigation jump when entering the workspace from another research surface.
      if (hasSyncedInitialSizeRef.current && !isNearCollapsedSize && animationDirection === null) {
        lastOpenSizeRef.current = measuredSize
      }

      if (isNearCollapsedSize && document.activeElement === separatorRef.current) {
        collapseFocusTargetRef.current?.focus()
      }

      const accepted = onPanelStateChange(isNearCollapsedSize ? 'collapsed' : 'open')
      if (isNearCollapsedSize && accepted === false) {
        animatePanelSize(Math.max(lastOpenSizeRef.current, minOpenSize), 'opening')
      }
    },
    [
      animatePanelSize,
      collapseFocusTargetRef,
      collapsedThresholdValue,
      enabled,
      minOpenSize,
      onPanelStateChange,
      onPixelWidthChange,
      sizeUnit,
      stopAnimation
    ]
  )

  // Synchronize restored state on first layout without introducing an entrance animation.
  useLayoutEffect(() => {
    if (!enabled) {
      animationRef.current?.stop()
      if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current)
      animationDirectionRef.current = null
      return
    }
    const shouldAnimate = hasSyncedInitialSizeRef.current
    const targetOpenSize = shouldAnimate
      ? Math.max(lastOpenSizeRef.current, minOpenSize)
      : Math.max(defaultOpenSize, minOpenSize)
    hasSyncedInitialSizeRef.current = true

    if (panelState === 'collapsed') {
      animatePanelSize(collapsedSize, 'closing', { animate: shouldAnimate })
      return
    }

    animatePanelSize(targetOpenSize, 'opening', {
      animate: shouldAnimate
    })
  }, [
    animatePanelSize,
    collapsedSize,
    defaultOpenSize,
    enabled,
    minOpenSize,
    panelState,
    requestVersion
  ])

  useEffect(
    () => () => {
      animationRef.current?.stop()
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current)
      }
    },
    []
  )

  return {
    panelRef,
    separatorRef,
    minSize: isMinSizeRelaxed
      ? PANEL_COLLAPSED_SIZE_CSS
      : sizeUnit === 'pixels'
        ? `${minOpenSize}px`
        : `${minOpenSize}%`,
    onResize,
    stopAnimation
  }
}

type WorkspacePanelLayout = {
  isMobile: boolean
  isCompactDesktop: boolean
  mobileSidebar: {
    isOpen: boolean
    open: () => void
    close: () => void
    trapTab: (event: React.KeyboardEvent<HTMLDivElement>) => void
  }
  sidebar: AnimatedResizablePanel & {
    state: ResizablePanelState
    defaultSize: string
    defaultSizeNumber: number
    maxSize: string
    toggle: () => void
    // Shared between the sidebar header toggle (expanded) and the floating fallback (collapsed);
    // exactly one of them is mounted at a time, so React hands the ref over automatically.
    toggleRef: React.RefObject<HTMLButtonElement | null>
    toggleButton: React.ReactNode
  }
  preview: AnimatedResizablePanel & {
    state: ResizablePanelState
    defaultSize: string
    toggle: () => void
    collapse: () => void
    toggleButton: React.ReactNode
  }
}

type PreviewPanelLayoutPort = {
  state: ResizablePanelState
  openRequestVersion: number
  toggle: () => void
  syncState: (state: ResizablePanelState) => boolean
}

// Presents one layout contract to WorkspacePage across desktop and mobile surfaces.
const useWorkspacePanelLayout = (
  previewPort: PreviewPanelLayoutPort,
  mobileSidebarDialogRef: React.RefObject<HTMLDivElement | null>
): WorkspacePanelLayout => {
  const { t } = useTranslation()
  const sidebarCollapsed = useSomaNavigationStore((state) => state.sidebarCollapsed)
  const setSidebarCollapsed = useSomaNavigationStore((state) => state.setSidebarCollapsed)
  const sidebarWidth = useSomaNavigationStore((state) => state.sidebarWidth)
  const setSidebarWidth = useSomaNavigationStore((state) => state.setSidebarWidth)
  const sidebarToggleRef = useRef<HTMLButtonElement | null>(null)
  const previewToggleRef = useRef<HTMLButtonElement | null>(null)
  const isMobile = useMediaQuery(WORKSPACE_COMPACT_LAYOUT_QUERY)
  const isCompactDesktop = useMediaQuery(WORKSPACE_COMPACT_DESKTOP_QUERY)
  const [compactDesktopMode, setCompactDesktopMode] = useState(isCompactDesktop)
  const [isCompactSidebarOpen, setIsCompactSidebarOpen] = useState(false)
  if (compactDesktopMode !== isCompactDesktop) {
    setCompactDesktopMode(isCompactDesktop)
    setIsCompactSidebarOpen(false)
  }
  const [allowSidebarGrowth, setAllowSidebarGrowth] = useState(false)
  const sidebarState: ResizablePanelState = isCompactDesktop
    ? isCompactSidebarOpen
      ? 'open'
      : 'collapsed'
    : sidebarCollapsed
      ? 'collapsed'
      : 'open'
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const mobileSidebarReturnFocusRef = useRef<HTMLElement | null>(null)
  const mobileSidebarWasOpenRef = useRef(false)
  // Latest sidebar width in pixels and a render-phase-independent mirror of the collapse state,
  // so the floating fallback can be positioned no matter which toggle instance holds the ref.
  const sidebarPixelWidthRef = useRef<number | null>(null)
  // A panel group can report its first layout before it has a measurable width. Snapshot user
  // widths only while an explicit pointer or keyboard resize is active, then commit at gesture end.
  const sidebarUserResizeActiveRef = useRef(false)
  const sidebarStateRef = useRef(sidebarState)
  const setSidebarPanelState = useCallback(
    (state: ResizablePanelState): boolean => {
      if (isCompactDesktop) {
        setIsCompactSidebarOpen(state === 'open')
        return true
      }
      setSidebarCollapsed(state === 'collapsed')
      return true
    },
    [isCompactDesktop, setSidebarCollapsed]
  )

  const rememberMobileSidebarReturnFocus = useCallback((): void => {
    const activeElement = document.activeElement
    mobileSidebarReturnFocusRef.current =
      activeElement instanceof HTMLElement && activeElement !== document.body ? activeElement : null
  }, [])
  const openMobileSidebar = useCallback((): void => {
    rememberMobileSidebarReturnFocus()
    setIsMobileSidebarOpen(true)
  }, [rememberMobileSidebarReturnFocus])
  const closeMobileSidebar = useCallback((): void => setIsMobileSidebarOpen(false), [])
  const toggleMobileSidebar = useCallback((): void => {
    if (!isMobileSidebarOpen) rememberMobileSidebarReturnFocus()
    setIsMobileSidebarOpen(!isMobileSidebarOpen)
  }, [isMobileSidebarOpen, rememberMobileSidebarReturnFocus])
  const commitSidebarWidth = useCallback((): void => {
    if (!sidebarUserResizeActiveRef.current) return
    sidebarUserResizeActiveRef.current = false
    const width = sidebarPixelWidthRef.current
    sidebarPixelWidthRef.current = null
    if (width !== null) setSidebarWidth(width)
  }, [setSidebarWidth])
  const toggleSidebar = useCallback((): void => {
    commitSidebarWidth()
    if (isCompactDesktop) {
      setIsCompactSidebarOpen((open) => !open)
      return
    }
    setSidebarCollapsed(!sidebarCollapsed)
  }, [commitSidebarWidth, isCompactDesktop, setSidebarCollapsed, sidebarCollapsed])
  const syncSidebarTogglePosition = useCallback(
    (panelWidth: number): void => {
      if (
        sidebarUserResizeActiveRef.current &&
        panelWidth >= SOMA_SIDEBAR_MIN_WIDTH &&
        !(isCompactDesktop && panelWidth <= SOMA_SIDEBAR_COLLAPSED_WIDTH + 1)
      ) {
        sidebarPixelWidthRef.current = panelWidth
      }
      // While expanded the toggle sits inline in the sidebar header; only the collapsed floating
      // fallback needs explicit positioning.
      if (sidebarStateRef.current !== 'collapsed' || isCompactDesktop) return
      const toggle = sidebarToggleRef.current
      const width = panelWidth > 1 ? panelWidth : 0
      if (toggle) toggle.style.left = `${Math.max(0, width - SIDEBAR_TOGGLE_RIGHT_INSET)}px`
    },
    [isCompactDesktop]
  )

  const sidebar = useAnimatedResizablePanel({
    enabled: !isMobile,
    panelState: sidebarState,
    defaultOpenSize: sidebarWidth,
    minOpenSize: isCompactDesktop ? SOMA_SIDEBAR_COLLAPSED_WIDTH : SOMA_SIDEBAR_MIN_WIDTH,
    collapsedSize: isCompactDesktop ? SOMA_SIDEBAR_COLLAPSED_WIDTH : PANEL_COLLAPSED_SIZE,
    // The compact rail is an icon-only collapsed state. Anything between the rail and the real
    // open minimum is an animation/relayout artifact, not a usable expanded width. Treating it as
    // open lets it overwrite the remembered width, so a later expand stops at a clipped ~100px.
    collapsedThreshold: isCompactDesktop ? SOMA_SIDEBAR_MIN_WIDTH - 1 : 1,
    sizeUnit: 'pixels',
    onPanelStateChange: setSidebarPanelState,
    onPixelWidthChange: syncSidebarTogglePosition,
    collapseFocusTargetRef: sidebarToggleRef
  })

  useEffect(() => {
    const isSidebarResizeHandle = (target: EventTarget | null): target is Element => {
      if (!(target instanceof Element)) return false
      const separator = target.closest('[data-slot="resizable-handle"]')
      return Boolean(separator && /left|左/u.test(separator.getAttribute('aria-label') ?? ''))
    }
    const readCurrentSidebarWidth = (): number | null => {
      try {
        return sidebar.panelRef.current?.getSize().inPixels ?? null
      } catch {
        return null
      }
    }
    const beginPointerResize = (event: Event): void => {
      if (event.type !== 'pointerdown' || !isSidebarResizeHandle(event.target)) return
      sidebarUserResizeActiveRef.current = true
      sidebarPixelWidthRef.current = null
      // Unlock the full range in the same pointerdown, before the first pointermove is measured.
      flushSync(() => setAllowSidebarGrowth(true))
    }
    const handleKeyboardResize = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || !isSidebarResizeHandle(event.target)) return
      // Any interaction with the separator takes ownership of the width ceiling.
      flushSync(() => setAllowSidebarGrowth(true))
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      if (event.type === 'keydown') {
        sidebarUserResizeActiveRef.current = true
        sidebarPixelWidthRef.current = null
      } else if (event.type === 'keyup') {
        const measured = readCurrentSidebarWidth()
        if (measured !== null && measured >= SOMA_SIDEBAR_MIN_WIDTH) {
          sidebarPixelWidthRef.current = measured
        }
        commitSidebarWidth()
      }
    }
    const finishPointerResize = (): void => {
      const measured = readCurrentSidebarWidth()
      if (measured !== null && measured >= SOMA_SIDEBAR_MIN_WIDTH) {
        sidebarPixelWidthRef.current = measured
      }
      commitSidebarWidth()
    }
    document.addEventListener('pointerdown', beginPointerResize, true)
    document.addEventListener('pointerup', finishPointerResize, true)
    document.addEventListener('pointercancel', finishPointerResize, true)
    document.addEventListener('keydown', handleKeyboardResize, true)
    document.addEventListener('keyup', handleKeyboardResize, true)
    window.addEventListener('blur', finishPointerResize)
    return () => {
      document.removeEventListener('pointerdown', beginPointerResize, true)
      document.removeEventListener('pointerup', finishPointerResize, true)
      document.removeEventListener('pointercancel', finishPointerResize, true)
      document.removeEventListener('keydown', handleKeyboardResize, true)
      document.removeEventListener('keyup', handleKeyboardResize, true)
      window.removeEventListener('blur', finishPointerResize)
    }
  }, [commitSidebarWidth, sidebar.panelRef])

  const [initialPreviewDefaultSize] = useState(() =>
    previewPort.state === 'collapsed' ? PANEL_COLLAPSED_SIZE_CSS : PREVIEW_PANEL_DEFAULT_SIZE_CSS
  )
  const preview = useAnimatedResizablePanel({
    enabled: !isMobile,
    panelState: previewPort.state,
    defaultOpenSize: PREVIEW_PANEL_DEFAULT_SIZE,
    minOpenSize: PREVIEW_PANEL_MIN_OPEN_SIZE,
    requestVersion: previewPort.openRequestVersion,
    onPanelStateChange: previewPort.syncState,
    collapseFocusTargetRef: previewToggleRef
  })

  useEffect(() => {
    sidebarStateRef.current = sidebarState
  }, [sidebarState])

  useEffect(() => {
    const dialog = mobileSidebarDialogRef.current
    if (isMobile && isMobileSidebarOpen) {
      mobileSidebarWasOpenRef.current = true
      dialog?.querySelector<HTMLElement>(MOBILE_SIDEBAR_FOCUSABLE_SELECTOR)?.focus()
      return
    }

    if (!mobileSidebarWasOpenRef.current) return
    mobileSidebarWasOpenRef.current = false

    const activeElement = document.activeElement
    if (
      activeElement instanceof HTMLElement &&
      activeElement !== document.body &&
      document.contains(activeElement) &&
      !dialog?.contains(activeElement)
    ) {
      return
    }

    const returnFocus = mobileSidebarReturnFocusRef.current
    mobileSidebarReturnFocusRef.current = null
    if (returnFocus?.isConnected && !returnFocus.closest('[inert]')) returnFocus.focus()
  }, [isMobile, isMobileSidebarOpen, mobileSidebarDialogRef])

  const trapMobileSidebarTab = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (
        !isMobileSidebarOpen ||
        event.key !== 'Tab' ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return
      }
      const dialog = mobileSidebarDialogRef.current
      if (!dialog) return
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(MOBILE_SIDEBAR_FOCUSABLE_SELECTOR)
      ).filter(
        (element) =>
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility !== 'hidden' &&
          element.getAttribute('aria-hidden') !== 'true'
      )
      if (focusable.length === 0) return
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      const active = document.activeElement
      const activeInside = active instanceof HTMLElement && dialog.contains(active)
      if (event.shiftKey && (!activeInside || active === first)) {
        event.preventDefault()
        last.focus()
        return
      }
      if (!event.shiftKey && (!activeInside || active === last)) {
        event.preventDefault()
        first.focus()
      }
    },
    [isMobileSidebarOpen, mobileSidebarDialogRef]
  )

  // Drag-to-collapse emits its final zero-width resize while the header toggle still holds the
  // ref, so the freshly mounted floating fallback reapplies the tracked width on collapse.
  useLayoutEffect(() => {
    if (sidebarState !== 'collapsed') return
    const panelWidth = sidebarPixelWidthRef.current
    if (panelWidth === null) return
    const toggle = sidebarToggleRef.current
    if (toggle) toggle.style.left = `${Math.max(0, panelWidth - SIDEBAR_TOGGLE_RIGHT_INSET)}px`
  }, [sidebarState])

  // Each toggle handoff (header instance ↔ floating fallback) unmounts the previously focused
  // button, dropping focus to <body>. Restore it on the surviving instance unless focus
  // legitimately lives elsewhere (e.g. the composer when the shortcut collapses the panel).
  const previousSidebarStateRef = useRef(sidebarState)
  useEffect(() => {
    const previousSidebarState = previousSidebarStateRef.current
    previousSidebarStateRef.current = sidebarState
    if (previousSidebarState === sidebarState) return

    const activeElement = document.activeElement
    if (
      activeElement instanceof HTMLElement &&
      activeElement !== document.body &&
      document.contains(activeElement)
    ) {
      return
    }
    sidebarToggleRef.current?.focus()
  }, [sidebarState])

  useEffect(() => {
    if (!isMobile || !isMobileSidebarOpen) return

    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeMobileSidebar()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [closeMobileSidebar, isMobile, isMobileSidebarOpen])

  useEffect(() => {
    const toggleSidebarFromShortcut = (event: KeyboardEvent): void => {
      const isMac = window.api?.platform === 'darwin'
      const hasBlockingDialog = Array.from(
        document.querySelectorAll<HTMLElement>(OPEN_DIALOG_SELECTOR)
      ).some((dialog) => dialog !== mobileSidebarDialogRef.current)
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.key.toLowerCase() !== 'b' ||
        !(isMac ? event.metaKey : event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        hasBlockingDialog
      ) {
        return
      }

      event.preventDefault()
      if (isMobile) toggleMobileSidebar()
      else toggleSidebar()
    }

    window.addEventListener('keydown', toggleSidebarFromShortcut)
    return () => window.removeEventListener('keydown', toggleSidebarFromShortcut)
  }, [isMobile, mobileSidebarDialogRef, toggleMobileSidebar, toggleSidebar])

  return {
    isMobile,
    isCompactDesktop,
    mobileSidebar: {
      isOpen: isMobileSidebarOpen,
      open: openMobileSidebar,
      close: closeMobileSidebar,
      trapTab: trapMobileSidebarTab
    },
    sidebar: {
      ...sidebar,
      state: sidebarState,
      defaultSizeNumber: sidebarWidth,
      maxSize: allowSidebarGrowth
        ? `${SOMA_SIDEBAR_MAX_WIDTH}px`
        : `${Math.max(sidebarWidth, SOMA_SIDEBAR_MIN_WIDTH)}px`,
      defaultSize:
        sidebarState === 'collapsed'
          ? isCompactDesktop
            ? `${SOMA_SIDEBAR_COLLAPSED_WIDTH}px`
            : PANEL_COLLAPSED_SIZE_CSS
          : `${sidebarWidth}px`,
      toggle: toggleSidebar,
      toggleRef: sidebarToggleRef,
      toggleButton: (
        <button
          ref={sidebarToggleRef}
          type="button"
          data-testid="workspace-sidebar-toggle"
          className="absolute top-0 z-40 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-transparent text-action-panel-toggle shadow-none hover:bg-surface-control-hover"
          style={{
            left: `${Math.max(0, sidebarWidth - SIDEBAR_TOGGLE_RIGHT_INSET)}px`
          }}
          aria-label={
            sidebarState === 'collapsed' ? t('Expand sidebar panel') : t('Collapse sidebar panel')
          }
          aria-expanded={sidebarState !== 'collapsed'}
          aria-controls="left-panel"
          aria-keyshortcuts={window.api?.platform === 'darwin' ? 'Meta+B' : 'Control+B'}
          title={
            sidebarState === 'collapsed' ? t('Expand sidebar panel') : t('Collapse sidebar panel')
          }
          onClick={toggleSidebar}
        >
          <PanelLeft className="size-4" strokeWidth={2} fill="none" aria-hidden="true" />
        </button>
      )
    },
    preview: {
      ...preview,
      state: previewPort.state,
      defaultSize: initialPreviewDefaultSize,
      toggle: previewPort.toggle,
      collapse: () => previewPort.syncState('collapsed'),
      toggleButton: (
        <button
          ref={previewToggleRef}
          type="button"
          data-testid="workspace-preview-toggle"
          className={`absolute right-2 top-0 z-40 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg ${
            previewPort.state === 'collapsed'
              ? 'bg-transparent shadow-none text-action-panel-toggle hover:bg-surface-control-hover'
              : 'bg-primary/20 shadow-card backdrop-blur text-action-panel-toggle'
          }`}
          aria-label={
            previewPort.state === 'collapsed'
              ? t('Expand preview panel')
              : t('Collapse preview panel')
          }
          aria-expanded={previewPort.state !== 'collapsed'}
          aria-controls="right-panel"
          title={
            previewPort.state === 'collapsed'
              ? t('Expand preview panel')
              : t('Collapse preview panel')
          }
          onClick={previewPort.toggle}
        >
          <PanelRight className="size-4" strokeWidth={2} fill="none" aria-hidden="true" />
        </button>
      )
    }
  }
}

type WorkspacePanelLayoutProps = {
  isPreviewPresentationActive?: boolean
  hasPreviewItems: boolean
  restoredPlanResponder?: RestoredPlanResponder
  previewAnnotations?: PreviewInteractionPort
  onPdfContextError?: (message: string | null) => void
  preview: PreviewPanelLayoutPort
  renderDesktopSidebar: (options: {
    sidebarToggle: {
      state: ResizablePanelState
      onToggle: () => void
    }
    sidebarToggleRef: React.RefObject<HTMLButtonElement | null>
    showSidebarToggle: boolean
  }) => React.ReactNode
  renderMobileSidebar: (options: { isOpen: boolean; close: () => void }) => React.ReactNode
  renderConversation: (options: {
    isPreviewPanelCollapsed: boolean
    togglePreviewPanel: () => void
    openMobileSidebar: () => void
  }) => React.ReactNode
}

type SidebarPointerResize = {
  pointerId: number
  startX: number
  startWidth: number
  lastWidth: number
}

type PreviewPointerResize = {
  pointerId: number
  startX: number
  startPercent: number
  groupWidth: number
}

// Adapts the controller to the desktop split view and mobile drawer/sheet without owning page data.
const WorkspacePanelLayout = ({
  isPreviewPresentationActive = true,
  hasPreviewItems,
  restoredPlanResponder,
  previewAnnotations,
  onPdfContextError,
  preview: previewPort,
  renderDesktopSidebar,
  renderMobileSidebar,
  renderConversation
}: WorkspacePanelLayoutProps): React.JSX.Element => {
  const { t } = useTranslation()
  const mobileSidebarDialogRef = useRef<HTMLDivElement | null>(null)
  const { isMobile, isCompactDesktop, mobileSidebar, sidebar, preview } = useWorkspacePanelLayout(
    // An empty workbench has no surface to present, even if a caller still passes `open`.
    hasPreviewItems ? previewPort : { ...previewPort, state: 'collapsed' },
    mobileSidebarDialogRef
  )
  const panelGroupRef = useRef<HTMLDivElement | null>(null)
  const appliedInitialSidebarWidthRef = useRef(false)
  const isMobileRef = useRef(isMobile)
  const sidebarPointerResizeRef = useRef<SidebarPointerResize | null>(null)
  const previewPointerResizeRef = useRef<PreviewPointerResize | null>(null)
  const [isSidebarPointerResizing, setIsSidebarPointerResizing] = useState(false)
  const [isPreviewPointerResizing, setIsPreviewPointerResizing] = useState(false)

  useEffect(() => {
    isMobileRef.current = isMobile
  }, [isMobile])

  // React-resizable-panels converts a pixel default against the group width. On a first hidden
  // mount that width is zero, so the panel can clamp to its maximum before becoming visible.
  // Reapply the persisted width once the group has a real measurement.
  useEffect(() => {
    if (isMobile) {
      // The desktop panel unmounts when the workspace switches to its mobile layout. Allow the
      // persisted width to be reapplied when the desktop panel mounts again.
      appliedInitialSidebarWidthRef.current = false
      return
    }
    if (sidebar.state !== 'open' || appliedInitialSidebarWidthRef.current) return
    const group = panelGroupRef.current
    if (!group) return
    let retryFrame: number | null = null
    const applyPersistedWidth = (): void => {
      if (isMobileRef.current || appliedInitialSidebarWidthRef.current) return
      if (!group.isConnected) return
      if (group.getBoundingClientRect().width <= 1) return
      const panel = sidebar.panelRef.current
      if (!panel) return
      let currentWidth: number
      try {
        currentWidth = panel.getSize().inPixels
      } catch {
        // A ResizeObserver callback can race the responsive layout swap before the old panel's
        // ref has been cleared. Retry once against the new layout instead of crashing the page.
        if (retryFrame === null) {
          retryFrame = window.requestAnimationFrame(() => {
            retryFrame = null
            applyPersistedWidth()
          })
        }
        return
      }
      if (Math.abs(currentWidth - sidebar.defaultSizeNumber) > 1) {
        try {
          panel.resize(`${sidebar.defaultSizeNumber}px`)
        } catch {
          return
        }
      }
      appliedInitialSidebarWidthRef.current = true
    }
    const observer = new ResizeObserver(applyPersistedWidth)
    observer.observe(group)
    applyPersistedWidth()
    return () => {
      observer.disconnect()
      if (retryFrame !== null) window.cancelAnimationFrame(retryFrame)
    }
  }, [isMobile, sidebar.defaultSizeNumber, sidebar.panelRef, sidebar.state])

  // react-resizable-panels 4.12 installs its document-level pointer listeners conditionally when
  // the first Group mounts. In the packaged app under StrictMode those listeners can be absent by
  // the time the workspace Group is interactive, leaving keyboard resizing working while mouse
  // dragging silently does nothing. Keep the library as the primary path and provide a guarded
  // pointer fallback only when its capture handler did not claim the gesture.
  const startSidebarPointerResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented || event.button !== 0 || isMobile || sidebar.state === 'collapsed') {
      return
    }
    const panel = sidebar.panelRef.current
    if (!panel) return
    const startWidth = panel.getSize().inPixels
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    sidebarPointerResizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth,
      lastWidth: startWidth
    }
    setIsSidebarPointerResizing(true)
  }

  const moveSidebarPointerResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const resize = sidebarPointerResizeRef.current
    if (!resize || resize.pointerId !== event.pointerId) return
    sidebar.stopAnimation()
    event.preventDefault()
    const width = clampSomaSidebarWidth(resize.startWidth + event.clientX - resize.startX)
    resize.lastWidth = width
    sidebar.panelRef.current?.resize(`${width}px`)
  }

  const finishSidebarPointerResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const resize = sidebarPointerResizeRef.current
    if (!resize || resize.pointerId !== event.pointerId) return
    sidebarPointerResizeRef.current = null
    setIsSidebarPointerResizing(false)
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    }
    useSomaNavigationStore.getState().setSidebarWidth(resize.lastWidth)
  }

  const startPreviewPointerResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented || event.button !== 0 || isMobile || preview.state === 'collapsed') {
      return
    }
    const panel = preview.panelRef.current
    const group = panelGroupRef.current
    if (!panel || !group) return
    const groupWidth = group.getBoundingClientRect().width
    if (groupWidth <= 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    previewPointerResizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startPercent: panel.getSize().asPercentage,
      groupWidth
    }
    setIsPreviewPointerResizing(true)
  }

  const movePreviewPointerResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const resize = previewPointerResizeRef.current
    if (!resize || resize.pointerId !== event.pointerId) return
    preview.stopAnimation()
    event.preventDefault()
    const deltaPercent = ((event.clientX - resize.startX) / resize.groupWidth) * 100
    const percent = Math.min(
      75,
      Math.max(PREVIEW_PANEL_MIN_OPEN_SIZE, resize.startPercent - deltaPercent)
    )
    preview.panelRef.current?.resize(`${Number(percent.toFixed(3))}%`)
  }

  const finishPreviewPointerResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const resize = previewPointerResizeRef.current
    if (!resize || resize.pointerId !== event.pointerId) return
    previewPointerResizeRef.current = null
    setIsPreviewPointerResizing(false)
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    }
  }

  useEffect(() => {
    if (!isSidebarPointerResizing && !isPreviewPointerResizing) return
    const previousCursor = document.body.style.cursor
    const previousUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousUserSelect
    }
  }, [isPreviewPointerResizing, isSidebarPointerResizing])

  return (
    <>
      <div className="relative flex h-full">
        {mobileSidebar.isOpen ? (
          <button
            type="button"
            className="fixed inset-0 z-[65] bg-black/45 min-[900px]:hidden"
            aria-label={t('Close navigation')}
            tabIndex={-1}
            onClick={mobileSidebar.close}
          />
        ) : null}
        {isMobile ? (
          <FocusScope
            asChild
            loop={mobileSidebar.isOpen}
            trapped={mobileSidebar.isOpen}
            onMountAutoFocus={(event) => event.preventDefault()}
            onUnmountAutoFocus={(event) => event.preventDefault()}
          >
            <div
              ref={mobileSidebarDialogRef}
              role={mobileSidebar.isOpen ? 'dialog' : undefined}
              aria-modal={mobileSidebar.isOpen ? true : undefined}
              aria-label={mobileSidebar.isOpen ? t('Workspace navigation') : undefined}
              onKeyDown={mobileSidebar.trapTab}
              className="contents"
            >
              {renderMobileSidebar({
                isOpen: mobileSidebar.isOpen,
                close: mobileSidebar.close
              })}
            </div>
          </FocusScope>
        ) : null}
        <ResizablePanelGroup
          elementRef={panelGroupRef}
          orientation="horizontal"
          resizeTargetMinimumSize={{ coarse: 20, fine: 20 }}
          aria-hidden={isMobile && mobileSidebar.isOpen ? true : undefined}
          inert={isMobile && mobileSidebar.isOpen ? true : undefined}
          className={isMobile ? 'min-w-0 flex-1' : '-mr-[10px] min-w-0 flex-1'}
        >
          {!isMobile ? (
            <>
              <ResizablePanel
                id="left-panel"
                panelRef={sidebar.panelRef}
                defaultSize={sidebar.defaultSize}
                minSize={sidebar.minSize}
                maxSize={sidebar.maxSize}
                groupResizeBehavior="preserve-pixel-size"
                collapsible
                collapsedSize={
                  isCompactDesktop ? `${SOMA_SIDEBAR_COLLAPSED_WIDTH}px` : PANEL_COLLAPSED_SIZE_CSS
                }
                onResize={(panelSize, _panelId, previousPanelSize) =>
                  sidebar.onResize(panelSize, previousPanelSize)
                }
              >
                {renderDesktopSidebar({
                  sidebarToggle: { state: sidebar.state, onToggle: sidebar.toggle },
                  sidebarToggleRef: sidebar.toggleRef,
                  showSidebarToggle: sidebar.state !== 'collapsed' || isCompactDesktop
                })}
              </ResizablePanel>

              <ResizableHandle
                elementRef={sidebar.separatorRef}
                aria-label={t('Resize left panel')}
                disabled={sidebar.state === 'collapsed'}
                aria-hidden={sidebar.state === 'collapsed'}
                data-soma-pointer-resizing={isSidebarPointerResizing ? 'true' : undefined}
                onPointerDown={startSidebarPointerResize}
                onPointerMove={moveSidebarPointerResize}
                onPointerUp={finishSidebarPointerResize}
                onPointerCancel={finishSidebarPointerResize}
                onLostPointerCapture={finishSidebarPointerResize}
                className={`${WORKSPACE_RESIZE_HANDLE_CLASS_NAME} ${
                  sidebar.state === 'collapsed' ? 'pointer-events-none opacity-0' : 'opacity-100'
                } data-[soma-pointer-resizing=true]:before:opacity-100`}
              />
            </>
          ) : null}

          {renderConversation({
            isPreviewPanelCollapsed: preview.state === 'collapsed',
            togglePreviewPanel: preview.toggle,
            openMobileSidebar: mobileSidebar.open
          })}

          {!isMobile ? (
            <>
              <ResizableHandle
                elementRef={preview.separatorRef}
                aria-label={t('Resize right panel')}
                disabled={preview.state === 'collapsed'}
                aria-hidden={preview.state === 'collapsed'}
                data-soma-pointer-resizing={isPreviewPointerResizing ? 'true' : undefined}
                onPointerDown={startPreviewPointerResize}
                onPointerMove={movePreviewPointerResize}
                onPointerUp={finishPreviewPointerResize}
                onPointerCancel={finishPreviewPointerResize}
                onLostPointerCapture={finishPreviewPointerResize}
                className={`${WORKSPACE_RESIZE_HANDLE_CLASS_NAME} bg-border shadow-[1px_0_3px_rgba(30,28,24,0.08)] data-[soma-pointer-resizing=true]:before:opacity-100 ${
                  preview.state === 'collapsed' ? 'pointer-events-none opacity-0' : 'opacity-100'
                }`}
              />
            </>
          ) : null}
          <PreviewPanel
            isMobile={isMobile}
            panelRef={preview.panelRef}
            defaultSize={preview.defaultSize}
            minSize={preview.minSize}
            onResize={preview.onResize}
            restoredPlanResponder={restoredPlanResponder}
            {...previewAnnotations}
            onPdfContextError={onPdfContextError}
          >
            <MobilePreviewSheet
              isMobile={isMobile}
              isCollapsed={preview.state === 'collapsed'}
              open={isPreviewPresentationActive && preview.state === 'open'}
              onClose={preview.collapse}
              restoredPlanResponder={restoredPlanResponder}
              {...previewAnnotations}
              onPdfContextError={onPdfContextError}
            />
          </PreviewPanel>
        </ResizablePanelGroup>
        {!isMobile && hasPreviewItems ? preview.toggleButton : null}
        {!isMobile && sidebar.state === 'collapsed' && !isCompactDesktop
          ? sidebar.toggleButton
          : null}
      </div>
    </>
  )
}

export { WorkspacePanelLayout }
