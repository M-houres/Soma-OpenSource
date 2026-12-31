// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import { useNavigationStore } from '@/stores/navigation-store'

import { SomaWorkflowsPage } from './SomaWorkflowsPage'
import { resetWorkflowStoreForTests, useWorkflowStore } from './workflows/workflow-store'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (text: string, values?: Record<string, unknown>) =>
      values ? text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key] ?? '')) : text,
    i18n: { language: 'en' }
  })
}))

vi.mock('./SomaPageShell', () => ({
  SomaPageShell: ({ children }: { children: React.ReactNode }): React.JSX.Element => (
    <main>{children}</main>
  )
}))

vi.mock('./useSomaNewResearch', () => ({
  useSomaNewResearch: () => ({
    openNewResearch: vi.fn().mockResolvedValue(true),
    isOpeningNewResearch: false,
    error: undefined,
    clearError: vi.fn()
  })
}))

let container: HTMLDivElement
let root: Root

const buttonByText = (text: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent?.trim() === text
  )

beforeEach(() => {
  resetWorkflowStoreForTests()
  useNavigationStore.setState({
    view: 'home',
    activeProjectId: undefined,
    isSomaGlobalResearchDraft: false,
    pendingSomaResearchPrefill: undefined
  })
  useSettingsStore.setState({
    ...createInitialSettingsState(),
    skills: [
      {
        id: 'literature-review',
        name: 'literature-review',
        displayName: 'Literature review',
        description: 'Search and synthesize evidence.',
        source: 'featured',
        updatedAt: '2026-12-05T00:00:00.000Z',
        enabled: true
      }
    ],
    skillsLoaded: true,
    connectors: [
      {
        id: 'pubmed',
        name: 'pubmed',
        displayName: 'PubMed',
        description: 'Search biomedical literature.',
        sources: ['PubMed'],
        requiresNcbi: false,
        enabled: true,
        autoAllow: false,
        group: 'featured'
      }
    ],
    connectorsLoaded: true
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SomaWorkflowsPage', () => {
  it('shows templates and opens a blank editor', () => {
    act(() => root.render(<SomaWorkflowsPage />))

    expect(container.querySelector('h1')?.textContent).toBe('Research workflows')
    expect(container.textContent).toContain('154 research templates')
    expect(container.textContent).toContain('WGS germline variant analysis')
    expect(container.querySelectorAll('article')).toHaveLength(16)
    expect(container.textContent).toContain('No saved workflows yet')
    expect(buttonByText('Show more templates')).not.toBeUndefined()

    act(() => buttonByText('New workflow')?.click())

    expect(container.querySelector('[role="application"]')).not.toBeNull()
    expect(container.textContent).toContain('Workflow construction')
    expect(container.textContent).toContain('Research steps')
    expect(container.textContent).toContain('Capability resources')
    expect(container.textContent).not.toContain('literature-review')
    expect(container.textContent).not.toContain('pubmed')

    act(() => buttonByText('Blank step')?.click())
    act(() =>
      [...container.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.includes('Capability resources'))
        ?.click()
    )

    const moduleSearch = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search workflow capabilities"]'
    )
    expect(moduleSearch).not.toBeNull()
    act(() => {
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      valueSetter?.call(moduleSearch, 'literature-review')
      moduleSearch?.dispatchEvent(new Event('input', { bubbles: true }))
    })

    expect(container.textContent).toContain('文献综述')
    expect(container.textContent).not.toContain('PubMed')

    act(() =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Bind 文献综述 to the selected step"]')
        ?.click()
    )
    expect(container.textContent).toContain('Bound capability')
    expect(container.textContent).toContain('文献综述')
  })

  it('saves a workflow after adding a step', () => {
    act(() => root.render(<SomaWorkflowsPage />))
    act(() => buttonByText('New workflow')?.click())
    act(() =>
      [...container.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.includes('Plan first'))
        ?.click()
    )
    act(() => buttonByText('Blank step')?.click())
    act(() => buttonByText('Save workflow')?.click())

    expect(useWorkflowStore.getState().workflows).toHaveLength(1)
    expect(useWorkflowStore.getState().workflows[0]?.nodes).toHaveLength(1)
    expect(useWorkflowStore.getState().workflows[0]?.mode).toBe('plan')
    expect(container.textContent).toContain('Workflow saved.')
  })

  it('requires a selected step and can bind a data source as a capability', () => {
    act(() => root.render(<SomaWorkflowsPage />))
    act(() => buttonByText('New workflow')?.click())
    act(() =>
      [...container.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.includes('Capability resources'))
        ?.click()
    )

    const moduleSearch = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search workflow capabilities"]'
    )
    act(() => {
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      valueSetter?.call(moduleSearch, 'pubmed')
      moduleSearch?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() =>
      container
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Bind PubMed 生物医学文献 to the selected step"]'
        )
        ?.click()
    )
    expect(container.textContent).toContain('Select a step before binding a capability.')

    act(() =>
      [...container.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.includes('Research steps'))
        ?.click()
    )
    act(() => buttonByText('Blank step')?.click())
    act(() =>
      [...container.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.includes('Capability resources'))
        ?.click()
    )
    act(() =>
      container
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Bind PubMed 生物医学文献 to the selected step"]'
        )
        ?.click()
    )

    expect(container.textContent).toContain('Capability bound to this step.')
    expect(container.textContent).toContain('PubMed 生物医学文献')
  })

  it('undoes and redoes graph edits from the editor toolbar', () => {
    act(() => root.render(<SomaWorkflowsPage />))
    act(() => buttonByText('New workflow')?.click())
    act(() => buttonByText('Blank step')?.click())
    expect(container.querySelectorAll('[data-workflow-node-id]')).toHaveLength(1)

    const undo = container.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')
    const redo = container.querySelector<HTMLButtonElement>('button[aria-label="Redo"]')
    act(() => undo?.click())
    expect(container.querySelectorAll('[data-workflow-node-id]')).toHaveLength(0)

    act(() => redo?.click())
    expect(container.querySelectorAll('[data-workflow-node-id]')).toHaveLength(1)
  })

  it('opens a built-in template without linking unavailable modules', () => {
    act(() => root.render(<SomaWorkflowsPage />))

    act(() =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Open WGS germline variant analysis"]')
        ?.click()
    )

    expect(container.textContent).toContain('Ready to use')
    expect(container.textContent).toContain('No readiness issues found.')
    expect(container.textContent).not.toContain('The linked module is unavailable or disabled.')
  })

  it('stages a compact workflow chip instead of a long reference block', () => {
    act(() => root.render(<SomaWorkflowsPage />))
    act(() =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Open WGS germline variant analysis"]')
        ?.click()
    )

    act(() => buttonByText('Use in research')?.click())

    const intent = useNavigationStore.getState().pendingSomaResearchPrefill
    expect(intent?.doc.nodes).toHaveLength(1)
    expect(intent?.doc.nodes[0]).toMatchObject({
      type: 'source',
      sourceKind: 'workflow',
      name: 'WGS germline variant analysis'
    })
    expect((intent?.doc.nodes[0] as { context?: string }).context).toContain(
      '<soma-workflow-reference'
    )
  })
})
