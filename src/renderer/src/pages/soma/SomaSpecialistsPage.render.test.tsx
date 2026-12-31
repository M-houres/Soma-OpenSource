// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SomaSpecialistsPage } from './SomaSpecialistsPage'
import {
  resetSomaSpecialistLibraryForTests,
  useSomaSpecialistLibraryStore
} from './soma-specialist-library'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (text: string) => text })
}))

vi.mock('./SomaPageShell', () => ({
  SomaPageShell: ({ children }: { children: React.ReactNode }): React.JSX.Element => (
    <main>{children}</main>
  )
}))

vi.mock('@/pages/settings/SpecialistsPanel', () => ({
  SpecialistsPanel: ({
    appearance,
    view
  }: {
    appearance?: string
    view: { kind: string }
  }): React.JSX.Element => (
    <div data-testid="specialists-panel" data-appearance={appearance} data-view={view.kind} />
  )
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  resetSomaSpecialistLibraryForTests()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SomaSpecialistsPage', () => {
  it('presents the Specialist library as a primary research surface', () => {
    act(() => root.render(<SomaSpecialistsPage />))

    expect(container.querySelector('h1')?.textContent).toBe('Research specialists')
    const panel = container.querySelector('[data-testid="specialists-panel"]')
    expect(panel?.getAttribute('data-appearance')).toBe('library')
    expect(panel?.getAttribute('data-view')).toBe('list')
  })

  it('renders a deep-linked Marketplace release', () => {
    useSomaSpecialistLibraryStore.setState({
      view: {
        kind: 'marketplace-release',
        sourceId: 'official',
        id: 'auto-research-specialist',
        version: '1.0.0'
      }
    })
    act(() => root.render(<SomaSpecialistsPage />))

    expect(
      container.querySelector('[data-testid="specialists-panel"]')?.getAttribute('data-view')
    ).toBe('marketplace-release')
    expect(container.querySelector('h1')).toBeNull()
  })
})
