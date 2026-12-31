// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import { SOMA_DATABASE_SOURCE_DOMAINS } from '@/pages/soma/soma-database-source-catalog'
import {
  resetSomaNavigationForTests,
  useSomaNavigationStore
} from '@/pages/soma/soma-navigation-store'
import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import type { ConnectorView } from '../../../../../shared/settings'

import { SomaResearchDataPicker } from './SomaResearchDataPicker'
import { announceComposerPickerOpen } from './composer-popover-layout'

const connector = (id: string, overrides: Partial<ConnectorView> = {}): ConnectorView => ({
  id,
  name: id,
  displayName: id,
  description: 'Research data source',
  sources: [id],
  requiresNcbi: false,
  enabled: true,
  autoAllow: false,
  group: 'featured',
  ...overrides
})

let container: HTMLDivElement
let root: Root

const renderPicker = async ({
  onOpenChange = vi.fn(),
  onUseResearchContext,
  initialQuery = ''
}: {
  onOpenChange?: (open: boolean) => void
  onUseResearchContext?: React.ComponentProps<typeof SomaResearchDataPicker>['onUseResearchContext']
  initialQuery?: string
} = {}): Promise<void> => {
  await act(async () =>
    root.render(
      <SomaResearchDataPicker
        open
        initialQuery={initialQuery}
        onOpenChange={onOpenChange}
        onUseResearchContext={onUseResearchContext}
      />
    )
  )
  await act(async () => undefined)
}

const setInputValue = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const pickerElement = (): HTMLElement | null =>
  container.querySelector<HTMLElement>('[data-testid="soma-connector-picker"]')

describe('SomaResearchDataPicker', () => {
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await i18next.changeLanguage('zh-Hans')
    resetSomaNavigationForTests()
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: undefined,
      pendingSomaResearchPrefill: undefined
    })
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: true,
      connectors: [
        connector('pubmed', {
          displayName: 'PubMed',
          description: 'Biomedical literature',
          sources: ['PubMed', 'PMC', 'Europe PMC']
        })
      ],
      connectorsLoaded: true
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    resetSomaNavigationForTests()
    vi.restoreAllMocks()
  })

  it('uses the research library groups and opens concrete items inside a group', async () => {
    await renderPicker()
    const picker = pickerElement()!
    const groupIds = Array.from(
      picker.querySelectorAll<HTMLElement>('[data-testid^="database-picker-group-"]')
    ).map((group) => group.dataset.testid?.replace('database-picker-group-', ''))

    expect(groupIds).toEqual([
      'connector:core',
      ...SOMA_DATABASE_SOURCE_DOMAINS.map((domain) => `database:${domain.id}`)
    ])
    expect(picker.textContent).toContain('科研连接器')
    expect(picker.textContent).toContain('临床与人群')
    expect(picker.textContent).not.toContain('NHANES')

    await act(async () =>
      picker
        .querySelector<HTMLElement>(
          '[data-testid="database-picker-group-database:clinical-population"]'
        )
        ?.click()
    )

    expect(picker.textContent).toContain('临床与人群')
    expect(
      picker.querySelector('[data-testid="database-source-picker-SOMA-DB-0001"]')
    ).not.toBeNull()
    expect(picker.querySelector('[data-testid="connector-picker-back"]')).not.toBeNull()
  })

  it('searches the shared catalog and inserts a Connector with one click', async () => {
    const setConnectorEnabled = vi.fn(async () => undefined)
    const onUseResearchContext = vi.fn()
    const onOpenChange = vi.fn()
    useSettingsStore.setState({ setConnectorEnabled })
    await renderPicker({ onOpenChange, onUseResearchContext })

    const search = pickerElement()!.querySelector<HTMLInputElement>('input[type="search"]')!
    setInputValue(search, 'PubMed')

    const connectorRow = pickerElement()!.querySelector<HTMLElement>(
      '[data-testid="connector-picker-pubmed"]'
    )
    expect(connectorRow).not.toBeNull()
    expect(pickerElement()!.textContent).toContain('科研连接器')
    await act(async () => connectorRow?.click())

    expect(onUseResearchContext).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'source',
        sourceKind: 'connector',
        sourceId: 'pubmed',
        name: expect.stringContaining('PubMed')
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('inserts a database source and keeps official web retrieval on the hidden browser Skill', async () => {
    const onUseResearchContext = vi.fn()
    const onOpenChange = vi.fn()
    useSettingsStore.setState((state) => ({
      connectors: [
        ...state.connectors,
        connector('research-browser', {
          displayName: 'Official web retrieval',
          description: 'Official public pages',
          sources: ['Official web pages']
        })
      ]
    }))
    await renderPicker({ onOpenChange, onUseResearchContext, initialQuery: 'NHANES' })

    const sourceRow = pickerElement()!.querySelector<HTMLElement>(
      '[data-testid="database-source-picker-SOMA-DB-0001"]'
    )
    expect(sourceRow).not.toBeNull()
    await act(async () => sourceRow?.click())

    expect(onUseResearchContext).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'source',
        sourceKind: 'database',
        sourceId: 'SOMA-DB-0001',
        name: 'NHANES',
        skillId: 'mcp-research-browser'
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('closes with the mouse, outside click, and Escape without keyboard-only affordances', async () => {
    const onOpenChange = vi.fn()
    await renderPicker({ onOpenChange })
    const picker = pickerElement()!

    expect(picker.textContent).not.toContain('↑↓')
    expect(picker.textContent).not.toContain('Enter / Tab')
    expect(picker.textContent).not.toContain('Esc')

    await act(async () =>
      picker.querySelector<HTMLButtonElement>('[data-testid="database-picker-close"]')?.click()
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)

    onOpenChange.mockClear()
    await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(onOpenChange).toHaveBeenCalledWith(false)

    onOpenChange.mockClear()
    await act(async () => {
      picker.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      )
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('closes when another composer picker opens', async () => {
    const onOpenChange = vi.fn()
    await renderPicker({ onOpenChange })

    act(() => announceComposerPickerOpen('specialist'))

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('shows a retry action instead of an endless loader when loading fails', async () => {
    const loadConnectors = vi.fn().mockRejectedValue(new Error('offline'))
    useSettingsStore.setState({
      connectors: [],
      connectorsLoaded: false,
      loadConnectors
    })
    await act(async () => root.render(<SomaResearchDataPicker open onOpenChange={vi.fn()} />))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(pickerElement()?.textContent).toContain('科研数据加载失败，请稍后重试。')
    const retry = Array.from(pickerElement()!.querySelectorAll('button')).find(
      (button) => button.textContent === '重试'
    )
    await act(async () => retry?.click())
    expect(loadConnectors).toHaveBeenCalledTimes(2)
  })

  it('opens the full directory and closes the picker', async () => {
    const onOpenChange = vi.fn()
    useSomaNavigationStore.setState({ page: 'skills' })
    await renderPicker({ onOpenChange })

    await act(async () =>
      pickerElement()
        ?.querySelector<HTMLButtonElement>('[data-testid="database-picker-manage"]')
        ?.click()
    )

    expect(useSomaNavigationStore.getState().page).toBe('connectors')
    expect(useNavigationStore.getState().view).toBe('home')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
