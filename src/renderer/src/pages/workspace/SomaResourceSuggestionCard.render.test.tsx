// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useSettingsStore } from '@/stores/settings-store'
import { resetSomaSkillInstallStoreForTests } from '@/stores/soma-skill-install-store'

import { SomaResourceSuggestionCard } from './SomaResourceSuggestionCard'
import type { SuggestedSkillInstallResult } from './soma-resource-suggestion-actions'
import {
  isSomaSuggestionBatchDismissed,
  resetSomaSuggestionDismissals,
  somaSuggestionBatchKey,
  type SomaResourceSuggestion
} from './soma-resource-suggestion-presentation'

const installSuggestedSkill = vi.fn<(id: string) => Promise<SuggestedSkillInstallResult>>(
  async () => ({ ok: true })
)

vi.mock('./soma-resource-suggestion-actions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./soma-resource-suggestion-actions')>()
  return {
    ...actual,
    installSuggestedSkill: (...args: Parameters<typeof actual.installSuggestedSkill>) =>
      installSuggestedSkill(...args)
  }
})

const suggestion = (): SomaResourceSuggestion => {
  const items = [
    {
      id: 'compute-env-setup',
      type: 'skill' as const,
      name: 'Compute env setup',
      description: 'Pin a reproducible Python environment for analysis.',
      status: 'not_installed' as const
    },
    {
      id: 'SOMA-DB-0006',
      type: 'database' as const,
      name: 'UK Biobank',
      description: 'Large prospective cohort with subscription access.',
      status: 'paid' as const,
      accessPath: 'paid' as const
    },
    {
      id: 'auto-research-specialist',
      type: 'expert' as const,
      name: 'Auto research',
      description: 'Carry a research question from search to write-up.',
      status: 'not_installed' as const
    }
  ]
  return { contextLabel: '环境准备', items, batchKey: somaSuggestionBatchKey(items) }
}

afterEach(() => {
  cleanup()
  resetSomaSuggestionDismissals()
  installSuggestedSkill.mockReset()
  installSuggestedSkill.mockResolvedValue({ ok: true })
  resetSomaSkillInstallStoreForTests()
  useSettingsStore.setState({
    skills: [],
    skillsLoaded: true,
    connectors: [],
    connectorsLoaded: true
  })
})

describe('SomaResourceSuggestionCard', () => {
  it('renders one actionable row per suggested resource', () => {
    const rendered = render(<SomaResourceSuggestionCard suggestion={suggestion()} />)

    expect(rendered.getByText('Suggested resources')).toBeTruthy()
    expect(rendered.getByText('环境准备')).toBeTruthy()
    expect(rendered.container.querySelectorAll('[data-soma-resource-id]')).toHaveLength(3)
    expect(rendered.getByRole('button', { name: /Install/ })).toBeTruthy()
    expect(rendered.getByRole('button', { name: /View access details/ })).toBeTruthy()
    expect(rendered.queryByText(/Pay|Subscribe|Purchase/i)).toBeNull()
  })

  it('marks a suggested Skill as installed after a successful install', async () => {
    const rendered = render(<SomaResourceSuggestionCard suggestion={suggestion()} />)

    fireEvent.click(rendered.getByRole('button', { name: /Install/ }))

    expect(await rendered.findByText('Installed')).toBeTruthy()
    expect(rendered.queryByRole('button', { name: /Install/ })).toBeNull()
  })

  it('does not offer an install that already happened before this mount', () => {
    useSettingsStore.setState({
      skills: [
        {
          id: 'compute-env-setup',
          name: 'compute-env-setup',
          displayName: 'Compute env setup',
          description: '',
          source: 'imported',
          updatedAt: '',
          enabled: true
        }
      ],
      skillsLoaded: true
    })
    const rendered = render(<SomaResourceSuggestionCard suggestion={suggestion()} />)

    expect(rendered.queryByText('Compute env setup')).toBeNull()
    expect(rendered.queryByRole('button', { name: /Install/ })).toBeNull()
    expect(rendered.getByText('UK Biobank')).toBeTruthy()
  })

  it('keeps the tool row meaningful when every suggested resource is already available', () => {
    useSettingsStore.setState({
      skills: [
        {
          id: 'compute-env-setup',
          name: 'compute-env-setup',
          displayName: 'Compute env setup',
          description: '',
          source: 'imported',
          updatedAt: '',
          enabled: true
        }
      ],
      skillsLoaded: true
    })
    const items = [
      {
        id: 'compute-env-setup',
        type: 'skill' as const,
        name: 'Compute env setup',
        description: 'Pin a reproducible Python environment for analysis.',
        status: 'not_installed' as const
      }
    ]
    const rendered = render(
      <SomaResourceSuggestionCard suggestion={{ items, batchKey: somaSuggestionBatchKey(items) }} />
    )

    expect(rendered.getByTestId('soma-resource-suggestion-card').textContent).toContain(
      'already installed or connected'
    )
    expect(rendered.queryByRole('button', { name: /Install/ })).toBeNull()
  })
  it('explains why an install could not be offered', async () => {
    installSuggestedSkill.mockResolvedValue({ ok: false, reason: 'not-listed' })
    const rendered = render(<SomaResourceSuggestionCard suggestion={suggestion()} />)

    fireEvent.click(rendered.getByRole('button', { name: /Install/ }))

    expect(
      await rendered.findByText('This Skill is not currently available in the cloud catalog.')
    ).toBeTruthy()
  })

  it('clears a stale install error when another entry installs the Skill', async () => {
    installSuggestedSkill.mockResolvedValueOnce({ ok: false, reason: 'not-listed' })
    const items = [
      {
        id: 'compute-env-setup',
        type: 'skill' as const,
        name: 'Compute env setup',
        description: 'First Skill',
        status: 'not_installed' as const
      },
      {
        id: 'analysis-audit',
        type: 'skill' as const,
        name: 'Analysis audit',
        description: 'Second Skill',
        status: 'not_installed' as const
      }
    ]
    const rendered = render(
      <SomaResourceSuggestionCard suggestion={{ items, batchKey: somaSuggestionBatchKey(items) }} />
    )

    fireEvent.click(rendered.getByRole('button', { name: /Install Compute env setup/ }))
    expect(await rendered.findByRole('alert')).toBeTruthy()

    useSettingsStore.setState({
      skills: [
        {
          id: 'compute-env-setup',
          name: 'compute-env-setup',
          displayName: 'Compute env setup',
          description: '',
          source: 'imported',
          updatedAt: '',
          enabled: true
        }
      ],
      skillsLoaded: true
    })

    expect(await rendered.findByText('Analysis audit')).toBeTruthy()
    await waitFor(() => expect(rendered.queryByRole('alert')).toBeNull())
  })

  it('hides the card and dismisses the batch for the session', () => {
    const value = suggestion()
    const rendered = render(<SomaResourceSuggestionCard suggestion={value} />)

    fireEvent.click(rendered.getByRole('button', { name: 'Close suggested resources' }))

    expect(rendered.queryByTestId('soma-resource-suggestion-card')).toBeNull()
    expect(isSomaSuggestionBatchDismissed(value.batchKey)).toBe(true)
  })

  it('renders nothing when a replayed batch is already dismissed', () => {
    const value = suggestion()
    resetSomaSuggestionDismissals()

    const rendered = render(<SomaResourceSuggestionCard suggestion={value} />)
    fireEvent.click(rendered.getByRole('button', { name: 'Close suggested resources' }))
    cleanup()

    const replayed = render(<SomaResourceSuggestionCard suggestion={value} />)
    expect(replayed.queryByTestId('soma-resource-suggestion-card')).toBeNull()
  })
})
