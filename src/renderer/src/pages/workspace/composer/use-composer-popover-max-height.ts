import { useLayoutEffect } from 'react'

const TITLEBAR_HEIGHT_PROPERTY = '--windows-titlebar-height'
const CONVERSATION_HEADER_SELECTOR = '[data-testid="conversation-header"]'
const VIEWPORT_MARGIN_PX = 8
const MIN_POPOVER_HEIGHT_PX = 160

export const useComposerPopoverMaxHeight = ({
  open = true,
  panelRef,
  preferredMaxHeightPx
}: {
  open?: boolean
  panelRef: { readonly current: HTMLElement | null }
  preferredMaxHeightPx: number
}): void => {
  useLayoutEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return

    const update = (): void => {
      const titlebarHeight =
        Number.parseFloat(
          window
            .getComputedStyle(document.documentElement)
            .getPropertyValue(TITLEBAR_HEIGHT_PROPERTY)
        ) || 0
      const conversationHeaderBottom =
        document.querySelector<HTMLElement>(CONVERSATION_HEADER_SELECTOR)?.getBoundingClientRect()
          .bottom ?? 0
      const availableHeight =
        panel.getBoundingClientRect().bottom -
        Math.max(titlebarHeight, conversationHeaderBottom) -
        VIEWPORT_MARGIN_PX
      const preferredHeight = Math.min(preferredMaxHeightPx, window.innerHeight * 0.5)
      panel.style.maxHeight = `${Math.max(
        MIN_POPOVER_HEIGHT_PX,
        Math.floor(Math.min(preferredHeight, availableHeight))
      )}px`
    }

    update()
    window.addEventListener('resize', update)
    const parent = panel.parentElement
    const resizeObserver =
      parent && typeof ResizeObserver === 'function' ? new ResizeObserver(update) : undefined
    if (parent) resizeObserver?.observe(parent)

    return () => {
      window.removeEventListener('resize', update)
      resizeObserver?.disconnect()
      panel.style.removeProperty('max-height')
    }
  }, [open, panelRef, preferredMaxHeightPx])
}
