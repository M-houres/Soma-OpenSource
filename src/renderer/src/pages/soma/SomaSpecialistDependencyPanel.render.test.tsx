// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'

import { SomaSpecialistDependencyPanel } from './SomaSpecialistDependencyPanel'

let container: HTMLDivElement
let root: Root

describe('SomaSpecialistDependencyPanel', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('en')
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: true,
      connectors: [
        {
          id: 'pubmed',
          name: 'pubmed',
          displayName: 'PubMed',
          description: 'Biomedical literature',
          sources: [],
          requiresNcbi: false,
          enabled: false,
          autoAllow: false,
          group: 'featured'
        }
      ],
      connectorsLoaded: true,
      setConnectorEnabled: vi.fn()
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  it('offers optional Connectors without labeling them as required setup', async () => {
    await act(async () =>
      root.render(
        <SomaSpecialistDependencyPanel
          specialistId="optional-connectors"
          dependencies={{
            specialists: [
              {
                id: 'optional-connectors',
                skillIds: [],
                localSkillIds: [],
                connectorIds: ['pubmed'],
                requiredConnectorIds: [],
                optionalConnectorIds: ['pubmed']
              }
            ]
          }}
        />
      )
    )

    expect(container.textContent).toContain('Optional Connectors')
    expect(container.textContent).toContain('Required dependencies are available.')
    expect(container.textContent).not.toContain('Required setup')
    expect(
      container.querySelector('[data-testid="specialist-connect-connector-pubmed"]')
    ).not.toBeNull()
  })
})
