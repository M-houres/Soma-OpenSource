// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { i18next } from '@/i18n'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import { useSpecialistStore } from '@/stores/specialist-store'

import { SomaSpecialistReadinessBadge } from './SomaSpecialistReadinessBadge'

let container: HTMLDivElement
let root: Root

describe('SomaSpecialistReadinessBadge', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('zh-Hans')
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })
    useSpecialistStore.setState({
      items: [
        {
          kind: 'custom',
          id: 'auto-research-specialist',
          name: 'Auto Research Specialist',
          displayName: 'Auto Research Specialist',
          description: '',
          systemPrompt: '',
          enabled: true,
          capabilityMode: 'full',
          fullAccess: {
            excludedSkillIds: [],
            excludedConnectorIds: [],
            connectorTools: []
          },
          selectedCapabilities: { skillIds: [], connectorIds: [], connectorTools: [] },
          ownedSkillIds: [],
          revision: 1
        }
      ],
      isLoaded: true
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    await i18next.changeLanguage('en')
  })

  it('treats a full-access installed expert as ready without every package Skill installed globally', async () => {
    await act(async () =>
      root.render(<SomaSpecialistReadinessBadge specialistId="auto-research-specialist" />)
    )
    expect(container.textContent).toContain('就绪')
    expect(container.querySelector('[data-testid^="specialist-readiness-"]')).not.toBeNull()
  })

  it('shows a setup warning when a selected-mode expert is missing a selected Skill', async () => {
    const current = useSpecialistStore.getState().items[0]
    useSpecialistStore.setState({
      items: [
        {
          ...current,
          kind: 'custom',
          capabilityMode: 'selected',
          selectedCapabilities: {
            skillIds: ['missing-selected-skill'],
            connectorIds: [],
            connectorTools: []
          }
        } as never
      ]
    })
    await act(async () =>
      root.render(<SomaSpecialistReadinessBadge specialistId="auto-research-specialist" />)
    )
    expect(container.textContent).toContain('需要准备')
    expect(container.querySelector('[data-testid^="specialist-readiness-"]')).not.toBeNull()
  })

  it('shows that an uninstalled Marketplace release bundles its Skills', async () => {
    await act(async () =>
      root.render(
        <SomaSpecialistReadinessBadge
          specialistId="cancer-registry-rwe-specialist"
          state="available"
        />
      )
    )
    expect(container.textContent).toContain('已包含技能包')
  })
})
