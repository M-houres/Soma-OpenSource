// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { i18next, prepareI18nLocale } from '@/i18n'
import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import type { ConnectorView, SkillView } from '../../../../shared/settings'

import { SomaResearchDataPicker } from '../workspace/composer/SomaResearchDataPicker'
import { SomaResourcePage } from './SomaResourcePage'
import { resetSomaNavigationForTests } from './soma-navigation-store'

const LOCALES = ['zh-Hans'] as const

const skill: SkillView = {
  id: 'literature-review',
  name: 'literature-review',
  displayName: 'Literature review',
  description: 'Find and synthesize scientific papers',
  source: 'featured',
  updatedAt: '2026-10-20T00:00:00.000Z',
  enabled: true
}

const connector: ConnectorView = {
  id: 'pubmed',
  name: 'pubmed',
  displayName: 'PubMed',
  description: 'Biomedical literature',
  sources: ['PubMed', 'PMC', 'Europe PMC'],
  requiresNcbi: true,
  enabled: true,
  autoAllow: false,
  group: 'directory'
}

let container: HTMLDivElement
let root: Root

const translated = (locale: (typeof LOCALES)[number], key: string): string => {
  const value = i18next.getResource(locale, 'renderer', key)
  expect(typeof value).toBe('string')
  expect(value).not.toBe('')
  expect(value).not.toBe(key)
  return value
}

const switchTo = async (locale: (typeof LOCALES)[number]): Promise<void> => {
  await prepareI18nLocale(locale)
  await act(async () => {
    await i18next.changeLanguage(locale)
  })
}

describe('Soma resource i18n', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    resetSomaNavigationForTests()
    window.localStorage.setItem('open-science:last-opened-project', 'project-metabolism')
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: 'project-metabolism',
      pendingSomaResearchPrefill: undefined
    })
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [
        {
          id: 'project-metabolism',
          name: 'Metabolism',
          description: '',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 2
        }
      ],
      isLoaded: true
    })
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [skill],
      skillsLoaded: true,
      connectors: [connector],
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
    window.localStorage.removeItem('open-science:last-opened-project')
    resetSomaNavigationForTests()
  })

  it.each(LOCALES)('localizes the research resource page in %s', async (locale) => {
    await switchTo(locale)
    const title = translated(locale, 'Research databases')
    const filter = translated(locale, 'Only enabled connectors')
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    expect(container.textContent).toContain(title)
    expect(container.textContent).toContain(filter)
  })

  it.each(LOCALES)('localizes the research data source picker in %s', async (locale) => {
    await switchTo(locale)
    const title = translated(locale, 'Research data')
    const search = translated(locale, 'Search research data sources')
    const manage = translated(locale, 'Manage research data')
    await act(async () =>
      root.render(<SomaResearchDataPicker open onOpenChange={() => undefined} />)
    )
    await act(async () => undefined)

    expect(document.body.textContent).toContain(title)
    expect(document.body.querySelector(`[aria-label="${search}"]`)).not.toBeNull()
    expect(document.body.textContent).toContain(manage)
  })
})
