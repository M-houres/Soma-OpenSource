// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SomaPageShell } from './SomaPageShell'
import { resetSomaNavigationForTests, useSomaNavigationStore } from './soma-navigation-store'

vi.mock('./SomaPrimaryNavigation', () => ({
  SomaPrimaryNavigation: ({
    collapsed,
    onNewProject,
    onToggleCollapsed,
    showBrand
  }: {
    collapsed?: boolean
    onNewProject?: () => void
    onToggleCollapsed?: () => void
    showBrand?: boolean
  }) => (
    <div data-testid="soma-primary-navigation-mock" data-show-brand={String(showBrand !== false)}>
      <span data-testid="navigation-state">{collapsed ? 'collapsed' : 'expanded'}</span>
      <button type="button" aria-label="New project" onClick={onNewProject}>
        New project
      </button>
      <button type="button" aria-label="Toggle navigation" onClick={onToggleCollapsed}>
        Toggle
      </button>
    </div>
  )
}))

vi.mock('./SomaSidebarFooter', () => ({
  SomaSidebarFooter: ({ collapsed }: { collapsed?: boolean }) => (
    <div data-testid="sidebar-footer" data-collapsed={collapsed ? 'true' : 'false'} />
  )
}))

let container: HTMLDivElement
let root: Root

describe('SomaPageShell sidebar', () => {
  beforeEach(() => {
    resetSomaNavigationForTests()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('resizes with pointer input and persists the chosen width', () => {
    act(() => root.render(<SomaPageShell>content</SomaPageShell>))
    const handle = document.body.querySelector<HTMLElement>(
      '[data-testid="soma-sidebar-resize-handle"]'
    )
    expect(handle?.getAttribute('aria-valuenow')).toBe('280')

    act(() => {
      fireEvent.pointerDown(handle!, { button: 0, pointerId: 1, clientX: 280 })
      fireEvent.pointerMove(handle!, { pointerId: 1, clientX: 340 })
      fireEvent.pointerUp(handle!, { pointerId: 1, clientX: 340 })
    })

    expect(useSomaNavigationStore.getState().sidebarWidth).toBe(340)
    expect(
      JSON.parse(window.localStorage.getItem('soma.product.navigation.v1') ?? '{}').sidebarWidth
    ).toBe(340)
    expect(handle?.getAttribute('aria-valuenow')).toBe('340')
  })

  it('keeps a visible reopen control when collapsed and restores the saved width', () => {
    useSomaNavigationStore.getState().setSidebarWidth(320)
    act(() => root.render(<SomaPageShell>content</SomaPageShell>))

    act(() => {
      fireEvent.click(document.body.querySelector('[aria-label="Toggle navigation"]')!)
    })
    expect(document.querySelector('[data-testid="navigation-state"]')?.textContent).toBe(
      'collapsed'
    )
    expect(
      document.querySelector('[data-testid="sidebar-footer"]')?.getAttribute('data-collapsed')
    ).toBe('true')
    expect(document.querySelector('[data-testid="soma-sidebar-resize-handle"]')).toBeNull()

    act(() => {
      fireEvent.click(document.body.querySelector('[aria-label="Toggle navigation"]')!)
    })
    expect(document.querySelector('[data-testid="navigation-state"]')?.textContent).toBe('expanded')
    expect(
      document.querySelector('[data-testid="sidebar-footer"]')?.getAttribute('data-collapsed')
    ).toBe('false')
    expect(
      document
        .querySelector<HTMLElement>('[data-testid="soma-sidebar-resize-handle"]')
        ?.getAttribute('aria-valuenow')
    ).toBe('320')
  })

  it('owns the new project dialog above the navigation surfaces', () => {
    act(() => root.render(<SomaPageShell>content</SomaPageShell>))

    act(() => {
      fireEvent.click(document.body.querySelector('[aria-label="New project"]')!)
    })

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.getElementById('project-form-name')).not.toBeNull()
  })

  it('omits the brand row in the desktop and mobile Soma navigation', () => {
    act(() => root.render(<SomaPageShell>content</SomaPageShell>))

    const desktopBrand = document.body
      .querySelector('[data-testid="soma-primary-navigation-mock"]')
      ?.getAttribute('data-show-brand')
    expect(desktopBrand).toBe('false')

    fireEvent.click(document.body.querySelector('[aria-label="Open navigation"]')!)
    const dialog = document.body.querySelector('[role="dialog"][aria-label="Soma navigation"]')
    const mobileBrand = dialog
      ?.querySelector('[data-testid="soma-primary-navigation-mock"]')
      ?.getAttribute('data-show-brand')
    expect(mobileBrand).toBe('false')
  })

  it('makes narrow navigation modal and restores the opener after Escape', () => {
    act(() => root.render(<SomaPageShell>content</SomaPageShell>))
    const opener = document.body.querySelector<HTMLButtonElement>('[aria-label="Open navigation"]')!
    opener.focus()
    fireEvent.click(opener)

    const dialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Soma navigation"]'
    )
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(dialog?.contains(document.activeElement)).toBe(true)
    expect(document.querySelector('main')?.closest('[inert]')).not.toBeNull()

    fireEvent.keyDown(dialog!, { key: 'Escape' })
    expect(document.body.querySelector('[role="dialog"][aria-label="Soma navigation"]')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('reserves the fixed sidebar from the desktop breakpoint instead of collapsing into a mobile shell', () => {
    act(() => root.render(<SomaPageShell>content</SomaPageShell>))

    const sidebar = document.body.querySelector('aside')
    expect(sidebar?.className).toContain('min-[900px]:flex')
    expect(sidebar?.className).not.toContain('md:flex')
    expect(document.body.querySelector('[aria-label="Open navigation"]')).not.toBeNull()
  })

  it('uses the icon rail on compact desktop widths without overwriting the saved state', () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn((query: string) => ({
      matches: query === '(max-width: 1023px)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    })) as unknown as typeof window.matchMedia

    try {
      act(() => root.render(<SomaPageShell>content</SomaPageShell>))

      expect(document.querySelector('[data-testid="navigation-state"]')?.textContent).toBe(
        'collapsed'
      )
      expect(
        document.querySelector('[data-testid="sidebar-footer"]')?.getAttribute('data-collapsed')
      ).toBe('true')
      expect(document.querySelector('[data-testid="soma-sidebar-resize-handle"]')).toBeNull()
      expect(useSomaNavigationStore.getState().sidebarCollapsed).toBe(false)
      expect(document.body.querySelector('[aria-label="Open navigation"]')).not.toBeNull()

      act(() => {
        fireEvent.click(document.body.querySelector('[aria-label="Toggle navigation"]')!)
      })

      expect(document.querySelector('[data-testid="navigation-state"]')?.textContent).toBe(
        'expanded'
      )
      expect(document.querySelector('[data-testid="soma-sidebar-resize-handle"]')).not.toBeNull()
      expect(useSomaNavigationStore.getState().sidebarCollapsed).toBe(false)
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })

  it('can hide every navigation surface for full-width destination pages', () => {
    act(() =>
      root.render(
        <SomaPageShell hideNavigation>
          <div data-testid="full-width-content">content</div>
        </SomaPageShell>
      )
    )

    expect(document.querySelector('aside')).toBeNull()
    expect(document.querySelector('[aria-label="Open navigation"]')).toBeNull()
    expect(document.querySelector('[data-testid="navigation-state"]')).toBeNull()
    expect(document.querySelector('[data-testid="full-width-content"]')).not.toBeNull()
  })
})
