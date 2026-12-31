// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { EmptyConversationBanner, NewConversationStart } from './EmptyConversationBanner'
import { ProjectPackageDropZone } from '@/components/ProjectPackageDropZone'
import { resetMarketplaceStoreForTests, useMarketplaceStore } from '@/stores/marketplace-store'
import { usePackageOperationStore } from '@/stores/package-operation-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import {
  resetSomaSpecialistLibraryForTests,
  useSomaSpecialistLibraryStore
} from '@/pages/soma/soma-specialist-library'
import {
  findSomaSpecialistDependency,
  SOMA_SPECIALIST_DEPENDENCIES
} from '@/pages/soma/SomaSpecialistDependencyPanel'
import { RESEARCH_START_RECOMMENDATIONS } from './research-start-recommendations'
import {
  resetSomaNavigationForTests,
  useSomaNavigationStore
} from '@/pages/soma/soma-navigation-store'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (text: string) => text, i18n: { language: 'en' } })
}))

const importPackage = vi.fn(async () => null)

const installedExpert = (id: string, enabled = true): Record<string, unknown> => {
  const dependency = findSomaSpecialistDependency(SOMA_SPECIALIST_DEPENDENCIES, id)
  return {
    kind: 'custom',
    id,
    name: id,
    displayName: id,
    description: '',
    systemPrompt: 'Help the user.',
    enabled,
    capabilityMode: 'full',
    fullAccess: { excludedSkillIds: [], excludedConnectorIds: [], connectorTools: [] },
    selectedCapabilities: { skillIds: [], connectorIds: [], connectorTools: [] },
    ownedSkillIds: [...(dependency?.skillIds ?? []), ...(dependency?.localSkillIds ?? [])],
    revision: 1
  }
}

const DEFAULT_INSTALLED_EXPERTS = [
  installedExpert('auto-research-specialist'),
  installedExpert('public-clinical-survey-specialist'),
  installedExpert('evidence-synthesis-meta-analysis-specialist')
]

beforeEach(() => {
  importPackage.mockClear()
  vi.stubGlobal('api', { sessions: { importPackage } })
  usePackageOperationStore.setState({ operation: null, open: false })
  useSpecialistStore.setState({
    items: DEFAULT_INSTALLED_EXPERTS as never,
    isLoaded: true,
    loadError: undefined
  })
  resetMarketplaceStoreForTests()
  resetSomaNavigationForTests()
  resetSomaSpecialistLibraryForTests()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const mount = (): HTMLElement => {
  render(<EmptyConversationBanner sessionImport={{ projectId: 'target', canImport: true }} />)
  return screen.getByTestId('session-package-entry')
}

it('opens a file picker on click and imports the picked package into the current Project', async () => {
  const pickerClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
  mount()
  const browse = screen.getByRole('button', { name: 'Choose a .science file' })

  fireEvent.click(browse)
  expect(pickerClick).toHaveBeenCalledOnce()

  const picker = document.querySelector('input[type="file"]') as HTMLInputElement
  expect(picker.accept).toBe('.science')
  const file = new File(['fixture'], 'research.science')
  fireEvent.change(picker, { target: { files: [file] } })
  await vi.waitFor(() => expect(importPackage).toHaveBeenCalledWith({ projectId: 'target' }, file))
  pickerClick.mockRestore()
})

it('exposes the file picker as a keyboard-accessible button', () => {
  const pickerClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
  mount()
  const browse = screen.getByRole('button', { name: 'Choose a .science file' })

  expect(browse.tagName).toBe('BUTTON')
  fireEvent.click(browse)
  expect(pickerClick).toHaveBeenCalledOnce()
  pickerClick.mockRestore()
})

it('keeps the package guide neutral while ordinary files are dragged', () => {
  const row = mount()
  expect(row.className).not.toContain('border-primary')

  fireEvent.dragEnter(row, { dataTransfer: { types: ['Files'] } })
  expect(row.className).not.toContain('border-primary')
  expect(row.className).not.toContain('bg-primary/5')

  fireEvent.dragLeave(row, { dataTransfer: { types: ['Files'] } })
  expect(row.className).not.toContain('border-primary')
})

it('does not highlight for non-file drags', () => {
  const row = mount()
  fireEvent.dragEnter(row, { dataTransfer: { types: ['text/plain'] } })
  expect(row.className).not.toContain('border-primary')
})

it('does not intercept drops itself — the conversation drop zone owns package drops', () => {
  const row = mount()
  fireEvent.drop(row, {
    dataTransfer: { types: ['Files'], files: [new File(['fixture'], 'research.science')] }
  })
  expect(importPackage).not.toHaveBeenCalled()
  expect(row.className).not.toContain('border-primary')
})

it('clears the entry highlight when the conversation capture handler consumes a package drop', async () => {
  render(
    <ProjectPackageDropZone projectId="target" projectName="Research" canImport>
      <EmptyConversationBanner sessionImport={{ projectId: 'target', canImport: true }} />
    </ProjectPackageDropZone>
  )
  const row = screen.getByTestId('session-package-entry')
  fireEvent.dragEnter(row, { dataTransfer: { types: ['Files'] } })
  expect(row.className).not.toContain('border-primary')

  fireEvent.drop(row, {
    dataTransfer: { types: ['Files'], files: [new File(['fixture'], 'research.science')] }
  })
  expect(row.className).not.toContain('border-primary')
  await vi.waitFor(() =>
    expect(importPackage).toHaveBeenCalledWith({ projectId: 'target' }, expect.any(File))
  )
})

it('shows the guide on info-button focus without triggering the row browse', () => {
  const pickerClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
  mount()
  const info = screen.getByRole('button', { name: 'What is a .science research package?' })

  fireEvent.focus(info)
  expect(
    screen.getByText(/A \.science research package contains the exported research history/)
  ).toBeTruthy()
  expect(screen.getByText('read-only history')).toBeTruthy()
  expect(screen.getByText('continue research')).toBeTruthy()

  fireEvent.click(info)
  expect(pickerClick).not.toHaveBeenCalled()
  pickerClick.mockRestore()
})

it('keeps the guide open while the pointer crosses to content, then closes after leaving', () => {
  vi.useFakeTimers()
  try {
    mount()
    const info = screen.getByRole('button', { name: 'What is a .science research package?' })
    fireEvent.mouseEnter(info)
    const content = screen.getByText(
      /A \.science research package contains the exported research history/
    )
    fireEvent.mouseLeave(info)
    fireEvent.mouseEnter(content)
    act(() => vi.advanceTimersByTime(200))
    expect(content).toBeTruthy()

    fireEvent.blur(content)
    fireEvent.mouseLeave(content)
    act(() => vi.advanceTimersByTime(200))
    expect(
      screen.queryByText(/A \.science research package contains the exported research history/)
    ).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('sends a fully English expert-led prompt and selects the Expert', () => {
  const onStartResearch = vi.fn()
  const onSelectSpecialist = vi.fn()
  render(
    <NewConversationStart
      onStartResearch={onStartResearch}
      onSelectSpecialist={onSelectSpecialist}
    />
  )

  fireEvent.click(
    screen.getByTestId('research-recommendation-evidence-synthesis-meta-analysis-specialist')
  )

  expect(onSelectSpecialist).toHaveBeenCalledWith('evidence-synthesis-meta-analysis-specialist')
  expect(onStartResearch).toHaveBeenCalledOnce()
  const prompt = onStartResearch.mock.calls[0][0] as string
  expect(prompt).toContain('Research project: current new study.')
  expect(prompt).toContain(
    'Does the association between statin treatment and incident diabetes vary by dose or population?'
  )
  expect(prompt).not.toMatch(/[㐀-鿿]/u)
})

it('routes an installed but incomplete expert to setup instead of starting a failing run', async () => {
  const specialistId = 'evidence-synthesis-meta-analysis-specialist'
  useSpecialistStore.setState({
    items: [
      {
        ...installedExpert(specialistId),
        capabilityMode: 'selected',
        selectedCapabilities: {
          skillIds: ['missing-selected-skill'],
          connectorIds: [],
          connectorTools: []
        },
        ownedSkillIds: []
      }
    ] as never,
    isLoaded: true,
    loadError: undefined
  })
  const onStartRecommendation = vi.fn()

  render(<NewConversationStart onStartRecommendation={onStartRecommendation} />)
  fireEvent.click(screen.getByTestId(`research-recommendation-${specialistId}`))

  expect(useSomaSpecialistLibraryStore.getState().view).toMatchObject({
    kind: 'edit',
    id: specialistId
  })
  expect(onStartRecommendation).not.toHaveBeenCalled()
})

it('pages through all 38 experts without requiring them to be installed', () => {
  render(<NewConversationStart onStartResearch={vi.fn()} />)

  expect(screen.getByTestId('research-start-page').textContent).toContain('1 / 10')
  expect(
    screen.getAllByTestId(/^research-recommendation-/).map((node) => node.dataset.testid)
  ).toEqual([
    'research-recommendation-auto-research-specialist',
    'research-recommendation-public-clinical-survey-specialist',
    'research-recommendation-evidence-synthesis-meta-analysis-specialist',
    'research-recommendation-cancer-registry-rwe-specialist'
  ])
  expect(
    screen.getByTestId('research-recommendation-auto-research-specialist').textContent
  ).toContain('Does sleep duration affect glycemic control in people with type 2 diabetes?')
  expect((screen.getByTestId('research-start-previous') as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByTestId('research-start-next') as HTMLButtonElement).disabled).toBe(false)

  fireEvent.click(screen.getByTestId('research-start-next'))
  expect(screen.getByTestId('research-start-page').textContent).toContain('2 / 10')
  expect(screen.getByTestId('research-recommendation-icu-ehr-public-data-specialist')).toBeTruthy()

  for (let index = 2; index < 10; index += 1) {
    fireEvent.click(screen.getByTestId('research-start-next'))
  }
  expect(screen.getByTestId('research-start-page').textContent).toContain('10 / 10')
  expect((screen.getByTestId('research-start-next') as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getAllByTestId(/^research-recommendation-/)).toHaveLength(2)
  const finalPage = screen.getByTestId('research-recommendation-synthesis-route-optimizer')
  expect(finalPage.textContent).toContain(
    'A target molecule has two candidate retrosynthetic routes'
  )
  expect(finalPage.textContent).toContain('Install')
  expect(finalPage.textContent).not.toContain('Unavailable')
})

it('installs an uninstalled expert from its card, then stages its question', async () => {
  const specialistId = 'cancer-registry-rwe-specialist'
  const listing = {
    sourceId: 'official',
    sourceName: 'Official',
    sourceTrust: 'official',
    id: specialistId,
    displayName: 'Cancer Registry & RWE Specialist',
    summary: 'Registry analysis',
    publisher: { id: 'aipoch', name: 'AIPOCH' },
    version: '1.0.1'
  } as const
  const installMarketplace = vi.fn().mockResolvedValue({ status: 'installed' })
  const list = vi.fn().mockResolvedValue({
    items: [...DEFAULT_INSTALLED_EXPERTS, installedExpert(specialistId)],
    integrity: { status: 'ok' }
  })
  vi.stubGlobal('api', {
    sessions: { importPackage },
    specialist: {
      list,
      listMarketplace: vi.fn().mockResolvedValue({
        sources: [],
        failures: [],
        specialists: [listing]
      }),
      getMarketplaceRelease: vi.fn().mockResolvedValue({
        ...listing,
        specialistId,
        defaultSkillIds: ['research'],
        defaultConnectorIds: [],
        connectors: []
      }),
      prepareMarketplaceInstall: vi.fn().mockResolvedValue({
        package: { candidateToken: 'candidate-1', installable: true }
      }),
      installMarketplace,
      cancelMarketplaceCandidate: vi.fn().mockResolvedValue(undefined)
    }
  })
  useMarketplaceStore.setState({
    snapshot: { sources: [], failures: [], specialists: [listing] },
    isRefreshing: false,
    lastRefreshFailed: false,
    integrityFailed: false
  })
  const onStartRecommendation = vi.fn()

  render(<NewConversationStart onStartRecommendation={onStartRecommendation} />)
  fireEvent.click(screen.getByTestId(`research-recommendation-${specialistId}`))

  await vi.waitFor(() => expect(onStartRecommendation).toHaveBeenCalledOnce())
  expect(installMarketplace).toHaveBeenCalledWith(
    expect.objectContaining({ candidateToken: 'candidate-1' })
  )
  expect(onStartRecommendation.mock.calls[0]?.[0]).toMatchObject({ specialistId })
})

it('routes a task description to the matching installed expert and keeps the text as the task', async () => {
  const specialistId = 'icu-ehr-public-data-specialist'
  useSpecialistStore.setState({
    items: RESEARCH_START_RECOMMENDATIONS.map((recommendation) =>
      installedExpert(recommendation.specialistId)
    ) as never,
    isLoaded: true,
    loadError: undefined
  })
  const onStartRecommendation = vi.fn()
  const onSelectSpecialist = vi.fn()

  render(
    <NewConversationStart
      onStartRecommendation={onStartRecommendation}
      onSelectSpecialist={onSelectSpecialist}
    />
  )
  const search = screen.getByPlaceholderText('Describe your research task to find a Specialist')
  fireEvent.change(search, { target: { value: 'MIMIC sepsis lactate clearance mortality' } })
  fireEvent.keyDown(search, { key: 'Enter' })

  await vi.waitFor(() => expect(onStartRecommendation).toHaveBeenCalledOnce())
  expect(onStartRecommendation.mock.calls[0]?.[0]).toMatchObject({ specialistId })
  expect(onStartRecommendation.mock.calls[0]?.[1]).toContain(
    'MIMIC sepsis lactate clearance mortality'
  )
})

it('shows a recoverable no-match state for an unknown research task', () => {
  render(<NewConversationStart onStartResearch={vi.fn()} />)
  const search = screen.getByPlaceholderText('Describe your research task to find a Specialist')

  fireEvent.change(search, { target: { value: 'zzzzzz qqqqqq' } })

  expect(screen.getByTestId('research-start-no-match').textContent).toContain(
    'No Specialist matches'
  )
  expect(screen.queryByTestId('research-start-page')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect((search as HTMLInputElement).value).toBe('')
  expect(screen.getByTestId('research-start-page')).toBeTruthy()
})

it('adds a bounded adjacent-review scope to a cross-disciplinary research task', async () => {
  useSpecialistStore.setState({
    items: RESEARCH_START_RECOMMENDATIONS.map((recommendation) =>
      installedExpert(recommendation.specialistId)
    ) as never,
    isLoaded: true,
    loadError: undefined
  })
  const onStartRecommendation = vi.fn()

  render(<NewConversationStart onStartRecommendation={onStartRecommendation} />)
  const search = screen.getByPlaceholderText('Describe your research task to find a Specialist')
  await act(async () => {
    fireEvent.change(search, { target: { value: 'MIMIC sepsis genetic MR immune evidence' } })
  })

  expect(screen.getByTestId('research-start-related-specialists').textContent).toContain(
    'Related review scope'
  )
  await act(async () => {
    fireEvent.keyDown(search, { key: 'Enter' })
  })

  await vi.waitFor(() => expect(onStartRecommendation).toHaveBeenCalledOnce())
  const prompt = onStartRecommendation.mock.calls[0]?.[1] as string
  expect(prompt).toContain('Related Specialist review scope:')
  expect(prompt).toContain('Do not claim that they have already reviewed or executed work.')
})

it('keeps a missing catalogue entry installable and refreshes before installing', async () => {
  const specialistId = 'cancer-registry-rwe-specialist'
  const listing = {
    sourceId: 'soma-bundled',
    sourceName: 'Soma',
    sourceTrust: 'official',
    id: specialistId,
    displayName: 'Cancer Registry & RWE Specialist',
    summary: 'Registry analysis',
    publisher: { id: 'soma', name: 'Soma' },
    version: '1.0.0'
  } as const
  const installMarketplace = vi.fn().mockResolvedValue({ status: 'installed' })
  const listMarketplace = vi
    .fn()
    // The first background refresh never settles, so the card must not wait for it before showing
    // an install action. The click then performs the forced refresh that resolves the catalogue.
    .mockImplementationOnce(() => new Promise(() => undefined))
    .mockResolvedValue({
      sources: [],
      failures: [],
      specialists: [listing]
    })
  vi.stubGlobal('api', {
    sessions: { importPackage },
    specialist: {
      list: vi.fn().mockResolvedValue({
        items: [...DEFAULT_INSTALLED_EXPERTS, installedExpert(specialistId)],
        integrity: { status: 'ok' }
      }),
      listMarketplace,
      getMarketplaceRelease: vi.fn().mockResolvedValue({
        ...listing,
        specialistId,
        defaultSkillIds: ['research'],
        defaultConnectorIds: [],
        connectors: []
      }),
      prepareMarketplaceInstall: vi.fn().mockResolvedValue({
        package: { candidateToken: 'candidate-1', installable: true }
      }),
      installMarketplace,
      cancelMarketplaceCandidate: vi.fn().mockResolvedValue(undefined)
    }
  })
  useMarketplaceStore.setState({
    snapshot: undefined,
    isRefreshing: false,
    lastRefreshFailed: false,
    integrityFailed: false
  })
  const onStartRecommendation = vi.fn()

  render(<NewConversationStart onStartRecommendation={onStartRecommendation} />)
  const card = screen.getByTestId(`research-recommendation-${specialistId}`)
  expect(card.textContent).toContain('Install')
  expect(card.textContent).not.toContain('Unavailable')

  fireEvent.click(card)

  await vi.waitFor(() => expect(onStartRecommendation).toHaveBeenCalledOnce())
  expect(listMarketplace).toHaveBeenCalledWith({ forceRefresh: true })
  expect(installMarketplace).toHaveBeenCalledWith(
    expect.objectContaining({ candidateToken: 'candidate-1' })
  )
})

it('hands a conflicting expert back to the signed Marketplace release instead of selecting it', async () => {
  const specialistId = 'cancer-registry-rwe-specialist'
  const listing = {
    sourceId: 'official',
    sourceName: 'Official',
    sourceTrust: 'official',
    id: specialistId,
    displayName: 'Cancer Registry & RWE Specialist',
    summary: 'Registry analysis',
    publisher: { id: 'aipoch', name: 'AIPOCH' },
    version: '1.0.1'
  } as const
  vi.stubGlobal('api', {
    sessions: { importPackage },
    specialist: {
      listMarketplace: vi.fn().mockResolvedValue({
        sources: [],
        failures: [],
        specialists: [listing]
      }),
      getMarketplaceRelease: vi.fn().mockResolvedValue({
        ...listing,
        specialistId,
        defaultSkillIds: ['research'],
        defaultConnectorIds: [],
        connectors: []
      }),
      prepareMarketplaceInstall: vi.fn().mockResolvedValue({
        package: { candidateToken: 'candidate-1', installable: false }
      }),
      installMarketplace: vi.fn(),
      cancelMarketplaceCandidate: vi.fn().mockResolvedValue(undefined)
    }
  })
  useMarketplaceStore.setState({
    snapshot: { sources: [], failures: [], specialists: [listing] },
    isRefreshing: false,
    lastRefreshFailed: false,
    integrityFailed: false
  })
  const onStartRecommendation = vi.fn()

  render(<NewConversationStart onStartRecommendation={onStartRecommendation} />)
  fireEvent.click(screen.getByTestId(`research-recommendation-${specialistId}`))

  await vi.waitFor(() =>
    expect(useSomaSpecialistLibraryStore.getState().view).toMatchObject({
      kind: 'marketplace-release',
      id: specialistId
    })
  )
  expect(useSomaNavigationStore.getState().page).toBe('specialists')
  expect(onStartRecommendation).not.toHaveBeenCalled()
})
