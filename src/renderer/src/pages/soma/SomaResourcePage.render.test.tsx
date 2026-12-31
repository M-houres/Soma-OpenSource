// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialProjectState, useProjectStore } from '@/stores/project-store'
import { createInitialSessionState, useSessionStore } from '@/stores/session-store'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import {
  resetSomaMarketplaceForTests,
  useSomaMarketplaceStore
} from '@/stores/soma-marketplace-store'
import { resetSomaSkillInstallStoreForTests } from '@/stores/soma-skill-install-store'
import type { SkillView } from '../../../../shared/settings'
import { SOMA_SKILL_PACKAGE_CATALOG } from '../../../../shared/soma-skill-packages.generated'

import { SOMA_MARKETPLACE_SKILL_INSTALL_TIMEOUT_MS, SomaResourcePage } from './SomaResourcePage'
import { resetSomaDefaultResearchProjectForTests } from './soma-default-research-project'
import {
  peekSomaGlobalSkillDraft,
  resetSomaGlobalSkillDraftForTests
} from './soma-global-skill-draft'
import {
  presentMarketplaceSkillPath,
  SOMA_BUNDLED_SKILLS,
  SOMA_INSTALLED_SKILL_METADATA
} from './resource-catalog'
import { SOMA_SKILL_GROUPS } from './soma-cloud-skills.generated'
import { SOMA_CLOUD_MARKETPLACE_SKILLS } from './soma-skill-group-catalog'
import { resetSomaNavigationForTests } from './soma-navigation-store'
import { SOMA_OFFICIAL_SKILL_PRESENTATION } from './soma-official-skills.generated'

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = (): void => undefined
}

let container: HTMLDivElement
let root: Root

const setInputValue = (input: HTMLInputElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const setSelectValue = (select: HTMLSelectElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
  act(() => {
    setter?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const isSkillMarketplace = (): boolean =>
  container.querySelector('[data-testid="skill-view-packages"]') !== null

const groupForSkill = (skillId: string): (typeof SOMA_SKILL_GROUPS)[number] | undefined =>
  SOMA_SKILL_GROUPS.find((group) => (group.skillIds as readonly string[]).includes(skillId))

const openPackageForSkill = async (skillId: string): Promise<void> => {
  const group = groupForSkill(skillId)
  if (!group) return
  const card = container.querySelector<HTMLButtonElement>(
    `[data-testid="skill-domain-open-${group.id}"]`
  )
  if (card) {
    await act(async () => card.click())
    await act(async () => undefined)
    return
  }
  const toggle = container.querySelector<HTMLButtonElement>(
    `[data-testid="skill-components-toggle-${group.id}"]`
  )
  if (toggle?.getAttribute('aria-expanded') !== 'true') {
    await act(async () => toggle?.click())
    await act(async () => undefined)
  }
}

const searchSkillCatalog = async (value: string): Promise<void> => {
  const search = container.querySelector<HTMLInputElement>(
    '[aria-label="搜索科研技能"], [aria-label="Search research Skills"]'
  )
  const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find((skill) => skill.id === value)
  const query = marketplaceSkill?.name ?? value
  if (!search || search.value === query) return
  setInputValue(search, query)
  await act(async () => undefined)
}

const skillSearchQuery = (id: string): string => id.replace(/^imported-/u, '')

const expandAllResourceGroups = async (): Promise<void> => {
  const toggleIds = [
    ...container.querySelectorAll<HTMLElement>('[data-testid^="resource-group-toggle-"]')
  ].map((toggle) => toggle.dataset.testid)
  for (const testId of toggleIds) {
    if (!testId) continue
    const toggle = container.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)
    if (!toggle || toggle.getAttribute('aria-expanded') === 'true') continue
    await act(async () => toggle.click())
    await act(async () => undefined)
  }
}

const selectResourceDomain = async (domain: string): Promise<void> => {
  void domain
  if (isSkillMarketplace()) return
  await expandAllResourceGroups()
}

const openSkillDomain = selectResourceDomain

const confirmSkillInstall = async (): Promise<void> => {
  const confirm = document.body.querySelector<HTMLButtonElement>(
    '[data-testid="skill-install-confirm"]'
  )
  expect(confirm).not.toBeNull()
  await act(async () => confirm?.click())
  await act(async () => undefined)
}

const openResourceDomainOverview = selectResourceDomain

const openSkillDetails = async (id: string): Promise<void> => {
  let details = container.querySelector<HTMLButtonElement>(`[data-testid="details-skill-${id}"]`)
  if (!details) {
    await searchSkillCatalog(skillSearchQuery(id))
    details = container.querySelector<HTMLButtonElement>(`[data-testid="details-skill-${id}"]`)
  }
  if (!details) {
    await openPackageForSkill(id)
    details = container.querySelector<HTMLButtonElement>(`[data-testid="details-skill-${id}"]`)
  }
  expect(details).toBeTruthy()
  await act(async () => details?.click())
}

const openMarketplaceSkillDetails = async (id: string): Promise<void> => {
  let details = container.querySelector<HTMLButtonElement>(
    `[data-testid="details-marketplace-skill-${id}"]`
  )
  if (!details) {
    await searchSkillCatalog(skillSearchQuery(id))
    details = container.querySelector<HTMLButtonElement>(
      `[data-testid="details-marketplace-skill-${id}"]`
    )
  }
  if (!details) {
    await openPackageForSkill(id)
    details = container.querySelector<HTMLButtonElement>(
      `[data-testid="details-marketplace-skill-${id}"]`
    )
  }
  expect(details).toBeTruthy()
  await act(async () => details?.click())
}

describe('Soma resource catalog page', () => {
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await i18next.changeLanguage('zh-Hans')
    resetSomaNavigationForTests()
    resetSomaDefaultResearchProjectForTests()
    resetSomaGlobalSkillDraftForTests()
    resetSomaMarketplaceForTests()
    useSpecialistStore.setState({
      items: [],
      isLoaded: true,
      loadError: undefined,
      integrity: { status: 'ok' }
    })
    delete (window as { api?: Window['api'] }).api
    window.localStorage.setItem('open-science:last-opened-project', 'project-metabolism')
    useProjectStore.setState({
      ...createInitialProjectState(),
      projects: [
        {
          id: 'project-metabolism',
          name: 'Metabolism',
          description: 'Obesity and diabetes',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 2
        }
      ],
      isLoaded: true
    })
    useSessionStore.setState(createInitialSessionState())
    resetSomaSkillInstallStoreForTests()
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        {
          id: 'literature-review',
          name: 'literature-review',
          displayName: 'Literature review',
          description: 'Find and synthesize scientific papers',
          source: 'featured',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })
    useNavigationStore.setState({
      view: 'home',
      activeProjectId: 'project-metabolism',
      pendingSomaResearchPrefill: undefined
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="关闭"]')
        ?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await act(async () => root.unmount())
    container.remove()
    resetSomaSkillInstallStoreForTests()
    window.localStorage.removeItem('open-science:last-opened-project')
    resetSomaNavigationForTests()
    resetSomaDefaultResearchProjectForTests()
    resetSomaGlobalSkillDraftForTests()
    resetSomaMarketplaceForTests()
    delete (window as { api?: Window['api'] }).api
  })

  it('opens a research field and stages its selected Skill in the global draft', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="skill-domain-overview"]')).not.toBeNull()
    expect(
      container.querySelector('[data-soma-resource-card][data-resource-kind="skill"]')
    ).toBeNull()

    const group = groupForSkill('literature-review')!
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(`[data-testid="skill-domain-open-${group.id}"]`)
        ?.click()
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="skill-components-view"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="skill-components-back"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="resource-domain-select"]')).toBeNull()
    expect(container.querySelector('[data-testid="resource-domain-overview"]')).toBeNull()
    expect(container.textContent).toContain(group.name)
    expect(container.querySelector('[data-testid="use-skill-literature-review"]')).toBeNull()
    const skillCard = container.querySelector('[data-testid="resource-skill-literature-review"]')
    expect(skillCard?.getAttribute('data-resource-domain')).toBe('academic')
    expect(skillCard?.querySelector('[data-soma-resource-icon="academic"]')).not.toBeNull()
    expect(skillCard?.querySelector('[data-soma-resource-logo]')).not.toBeNull()
    expect(skillCard?.textContent).toContain('已安装')

    await openSkillDetails('literature-review')
    const useSkill = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="sheet-use-skill-literature-review"]'
    )
    expect(useSkill?.disabled).toBe(false)
    await act(async () => useSkill?.click())

    expect(useNavigationStore.getState().view).toBe('workspace')
    expect(useNavigationStore.getState().pendingSomaResearchPrefill).toBeUndefined()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(useNavigationStore.getState().activeProjectId).toBeUndefined()
    expect(peekSomaGlobalSkillDraft()).toMatchObject({
      skillId: 'literature-review',
      skillName: '文献综述'
    })
    expect(useSessionStore.getState().sessions).toHaveLength(0)
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  }, 45_000)

  it('opens on the 37 research fields and drills into a field before showing its Skills', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    expect(
      container
        .querySelector<HTMLButtonElement>('[data-testid="skill-view-packages"]')
        ?.getAttribute('aria-selected')
    ).toBe('true')
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="skill-view-packages"]')?.textContent
    ).toContain(String(SOMA_SKILL_GROUPS.length))
    expect(container.querySelector('[data-testid="skill-domain-overview"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="resource-domain-overview"]')).toBeNull()
    expect(container.querySelectorAll('[data-testid^="skill-domain-card-"]')).toHaveLength(
      SOMA_SKILL_GROUPS.length + 1
    )

    const firstGroup = SOMA_SKILL_GROUPS[0]
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(`[data-testid="skill-domain-open-${firstGroup.id}"]`)
        ?.click()
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="skill-components-view"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="skill-domain-overview"]')).toBeNull()
    expect(container.textContent).toContain(firstGroup.name)
    expect(container.querySelectorAll('[data-testid^="skill-components-package-"]')).toHaveLength(1)

    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="skill-components-back"]')?.click()
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="skill-components-back"]')).toBeNull()
    expect(container.querySelector('[data-testid="skill-domain-overview"]')).not.toBeNull()
    expect(container.querySelectorAll('[data-testid^="skill-domain-card-"]')).toHaveLength(
      SOMA_SKILL_GROUPS.length + 1
    )
  })

  it('shows 37 research fields plus the preinstalled filter, with no all-Skills view', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="skill-view-all"]')).toBeNull()
    expect(container.querySelectorAll('[data-testid^="skill-domain-card-"]')).toHaveLength(
      SOMA_SKILL_GROUPS.length + 1
    )
    expect(container.querySelector('[data-testid="skill-domain-card-preinstalled"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="resource-domain-select"]')).toBeNull()
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid^="skill-group-install-"]')
        ?.textContent
    ).toContain('安装')
  })

  it('labels a fully installed Skill group as installed instead of offering another install', async () => {
    const group = [...SOMA_SKILL_GROUPS].sort((left, right) => left.count - right.count)[0]!
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: group.skillIds.map((id) => ({
        id,
        name: id,
        displayName: id,
        description: id,
        source: 'featured',
        updatedAt: '2026-10-19T00:00:00.000Z',
        enabled: true
      })),
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const card = container.querySelector<HTMLElement>(
      `[data-testid="skill-domain-card-${group.id}"]`
    )
    expect(card?.querySelector(`[data-testid="skill-group-install-${group.id}"]`)).toBeNull()
    expect(
      card?.querySelector<HTMLElement>(`[data-testid="skill-group-installed-${group.id}"]`)
        ?.textContent
    ).toContain('已安装')
  })

  it('does not label a group installed when a member Skill is installed but unavailable', async () => {
    const group = [...SOMA_SKILL_GROUPS].sort((left, right) => left.count - right.count)[0]!
    const [unavailableId] = group.skillIds
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: group.skillIds.map((id) => ({
        id,
        name: id,
        displayName: id,
        description: id,
        source: 'featured',
        updatedAt: '2026-10-19T00:00:00.000Z',
        enabled: id !== unavailableId,
        ...(id === unavailableId ? { available: false } : {})
      })),
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const card = container.querySelector<HTMLElement>(
      `[data-testid="skill-domain-card-${group.id}"]`
    )
    expect(card?.querySelector(`[data-testid="skill-group-installed-${group.id}"]`)).toBeNull()
    expect(
      card?.querySelector<HTMLElement>(`[data-testid="skill-group-unavailable-${group.id}"]`)
        ?.textContent
    ).toContain('1')
  })

  it('marks a packaged Skill missing from the complete signed catalog as unavailable', async () => {
    const target = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (skill) => skill.id === 'scientific-validation'
    )!
    useSomaMarketplaceStore.setState({
      entries: SOMA_CLOUD_MARKETPLACE_SKILLS.filter((skill) => skill.id !== target.id).map(
        (skill) => ({
          id: skill.id,
          displayName: skill.name,
          summary: skill.description,
          category: 'Other' as const,
          version: skill.version,
          publisher: { name: 'Soma', url: 'https://soma.restin.top' },
          source: {
            repository: 'https://github.com/a-houres/Soma',
            commit: 'a'.repeat(40),
            path: `skills/${skill.id}`
          },
          license: 'MIT'
        })
      ),
      loaded: true,
      error: false,
      refreshing: false,
      revalidate: false
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(target.id)

    const card = container.querySelector<HTMLElement>(
      `[data-testid="resource-marketplace-skill-${target.id}"]`
    )
    expect(card).not.toBeNull()
    expect(card?.textContent).toContain('不可用')
    expect(card?.querySelector(`[data-testid="add-marketplace-skill-${target.id}"]`)).toBeNull()

    await act(async () =>
      card
        ?.querySelector<HTMLButtonElement>(`[data-testid="details-marketplace-skill-${target.id}"]`)
        ?.click()
    )
    await act(async () => undefined)
    const sheetInstall = document.body.querySelector<HTMLButtonElement>(
      `[data-testid="sheet-add-marketplace-skill-${target.id}"]`
    )
    expect(sheetInstall?.disabled).toBe(true)
    expect(sheetInstall?.textContent).toContain('不可用')
  })

  it('counts a legacy bundle id as its canonical Skill in field progress', async () => {
    const group = SOMA_SKILL_GROUPS.find((candidate) =>
      (candidate.skillIds as readonly string[]).includes('bio-chemo-admet')
    )!
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        {
          id: 'bio-admet-prediction',
          name: 'bio-admet-prediction',
          displayName: 'ADMET prediction',
          description: 'Predict ADMET properties',
          source: 'featured',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const card = container.querySelector<HTMLElement>(
      `[data-testid="skill-domain-card-${group.id}"]`
    )
    expect(card?.textContent).toContain(`已安装 1/${group.count}`)
  })

  it('shows at most four installed Skills per package until the reader expands it', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="skill-view-installed"]')?.click()
    )
    await act(async () => undefined)

    const groups = Array.from(
      container.querySelectorAll<HTMLElement>('[data-testid^="skill-components-package-"]')
    )
    expect(groups.length).toBeGreaterThan(0)
    for (const group of groups) {
      expect(group.querySelectorAll('[data-soma-resource-card="true"]').length).toBeLessThanOrEqual(
        4
      )
    }
  })

  it('keeps field navigation intact while a search narrows the Skill catalog', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    await searchSkillCatalog('文献综述')

    expect(container.querySelector('[data-testid="skill-domain-overview"]')).toBeNull()
    expect(container.querySelector('[data-testid="resource-match-count"]')).not.toBeNull()
    expect(
      container.querySelector('[data-testid="resource-skill-literature-review"]')
    ).not.toBeNull()
    expect(container.querySelector('[data-testid^="skill-package-install-"]')).toBeNull()
  })

  it('keeps the shared navigation shell with field-first entries and restrained add controls', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    expect(container.querySelector('aside')).not.toBeNull()
    expect(container.querySelector('[aria-label="Soma 导航"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="resource-page-navigation"]')).toBeNull()
    expect(container.textContent).toContain('新建研究')
    expect(container.textContent).toContain('科研技能库')
    expect(container.textContent).toContain('科研数据')

    expect(container.querySelector('[data-testid="skill-domain-overview"]')).not.toBeNull()
    expect(container.querySelectorAll('[data-testid^="skill-domain-card-"]')).toHaveLength(
      SOMA_SKILL_GROUPS.length + 1
    )
    expect(container.querySelector('[data-testid="resource-domain-select"]')).toBeNull()
    expect(container.querySelector('[data-testid^="skill-domain-add-"]')).toBeNull()
    expect(container.querySelector('[data-testid^="skill-package-install-"]')).toBeNull()
    expect(container.querySelector('[data-testid="resource-match-count"]')).toBeNull()

    setInputValue(container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')!, '文献')
    expect(container.querySelector('[data-testid="resource-match-count"]')).not.toBeNull()
  }, 45_000)

  it('uses connectors as the base group and shows each database domain six cards at a time', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skillsLoaded: true,
      connectors: Array.from({ length: 6 }, (_, index) => ({
        id: `base-connector-${index}`,
        name: `base-connector-${index}`,
        displayName: `Base connector ${index}`,
        description: 'Research connector',
        sources: ['PubMed'],
        requiresNcbi: false,
        enabled: true,
        autoAllow: false,
        group: 'directory' as const
      })),
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    const connectorGroup = container.querySelector<HTMLElement>(
      '[data-testid="resource-library-group-connector:core"]'
    )
    expect(connectorGroup).not.toBeNull()
    expect(connectorGroup?.querySelectorAll('[data-soma-resource-card="true"]')).toHaveLength(6)
    expect(
      container.querySelector<HTMLElement>('[data-testid^="resource-library-group-"]')?.dataset
        .testid
    ).toBe('resource-library-group-connector:core')

    const databaseGroups = [
      ...container.querySelectorAll<HTMLElement>(
        '[data-testid^="resource-library-group-database:"]'
      )
    ]
    expect(databaseGroups).toHaveLength(7)

    const literature = container.querySelector<HTMLElement>(
      '[data-testid="resource-library-group-database:literature-repositories"]'
    )
    expect(literature?.querySelector('h3')?.textContent).toContain('文献索引与数据仓储')
    expect(literature?.querySelectorAll('[data-soma-resource-card="true"]')).toHaveLength(6)
    const toggle = literature?.querySelector<HTMLButtonElement>(
      '[data-testid="resource-group-toggle-database:literature-repositories"]'
    )
    expect(toggle?.textContent).toContain('显示其余')
    await act(async () => toggle?.click())
    expect(literature?.querySelectorAll('[data-soma-resource-card="true"]').length).toBeGreaterThan(
      6
    )
  })

  it('shows each research field as one group of individually installable cards in two columns', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const group = SOMA_SKILL_GROUPS[0]
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(`[data-testid="skill-domain-open-${group.id}"]`)
        ?.click()
    )
    await act(async () => undefined)

    const section = container.querySelector<HTMLElement>(
      `[data-testid="skill-components-package-${group.id}"]`
    )
    expect(section).not.toBeNull()
    expect(section?.querySelector('[data-testid^="skill-package-install-"]')).toBeNull()
    const cards = [...section!.querySelectorAll('[data-soma-resource-card="true"]')]
    expect(cards.length).toBeGreaterThan(0)
    expect(cards.length).toBeLessThanOrEqual(group.count)
    const cardGrid = cards[0]?.parentElement as HTMLElement
    expect(cardGrid.className).toContain('sm:grid-cols-2')
    expect(cardGrid.className).not.toContain('lg:grid-cols-3')
  })

  it('assigns every Skill to exactly one research field', () => {
    const allSkillIds = SOMA_SKILL_GROUPS.flatMap((group) => group.skillIds)
    expect(allSkillIds).toHaveLength(1068)
    expect(new Set(allSkillIds).size).toBe(allSkillIds.length)
  })

  it('marks a fully installed package without another install action', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    setInputValue(
      container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')!,
      'literature-review'
    )

    const basePackage = SOMA_SKILL_PACKAGE_CATALOG.basePackage
    expect(
      container.querySelector(`[data-testid="skill-package-install-${basePackage.id}"]`)
    ).toBeNull()
    const card = container.querySelector('[data-testid="resource-skill-literature-review"]')
    expect(card?.textContent).toContain('已安装')
  })

  it('stages the live signed Chinese name for a remote-installed Skill', async () => {
    const remoteId = 'remote-single-cell-analysis'
    const installedId = `imported-${remoteId}`
    useSomaMarketplaceStore.setState({
      entries: [
        {
          id: remoteId,
          displayName: '单细胞批次效应校正',
          summary: '用于单细胞转录组批次效应校正与降维分析。',
          category: 'Data Analysis',
          version: '1.0.0',
          publisher: { name: 'Soma', url: 'https://soma.restin.top' },
          source: {
            repository: 'https://github.com/M-houres/Soma',
            commit: 'a'.repeat(40),
            path: `skills/${remoteId}`
          },
          license: 'MIT'
        }
      ],
      loaded: true,
      error: false
    })
    useSettingsStore.setState((state) => ({
      ...state,
      skills: [
        {
          id: installedId,
          name: remoteId,
          displayName: 'Remote single-cell analysis',
          description: 'Raw package description',
          source: 'featured',
          updatedAt: '2026-10-24T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true
    }))

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="use-skill-' + installedId + '"]')).toBeNull()
    await openSkillDetails(installedId)
    const useSkill = document.body.querySelector<HTMLButtonElement>(
      `[data-testid="sheet-use-skill-${installedId}"]`
    )
    expect(useSkill).not.toBeNull()
    expect(document.body.textContent).toContain('单细胞批次效应校正')
    await act(async () => useSkill?.click())

    expect(peekSomaGlobalSkillDraft()).toMatchObject({
      skillId: installedId,
      skillName: '单细胞批次效应校正'
    })
  })

  it('installs an on-demand Skill from the cloud catalog and refreshes the runtime catalog', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const snapshotId = 'a'.repeat(64)
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId,
        revision: 'b'.repeat(64),
        entries: [{ id: marketplaceSkill.id, version: marketplaceSkill.version }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: `imported-${marketplaceSkill.id}`, status: 'imported' }
    })
    const installedId = `imported-${marketplaceSkill.id}`
    const installedSkill: SkillView = {
      id: installedId,
      name: marketplaceSkill.id,
      displayName: marketplaceSkill.name,
      description: marketplaceSkill.description,
      source: 'featured',
      updatedAt: '2026-10-28T00:00:00.000Z',
      enabled: true
    }
    const loadSkills = vi.fn(async () => {
      useSettingsStore.setState((state) => ({
        skills: [...state.skills, installedSkill],
        skillsLoaded: true
      }))
    })
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    const card = container.querySelector<HTMLElement>(
      `[data-testid="resource-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(card).not.toBeNull()
    const cardInstall = card?.querySelector<HTMLButtonElement>(
      `[data-testid="add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(cardInstall).not.toBeNull()
    expect(cardInstall?.textContent).toContain('安装')

    await openMarketplaceSkillDetails(marketplaceSkill.id)
    const install = document.body.querySelector<HTMLButtonElement>(
      `[data-testid="sheet-add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(install).not.toBeNull()
    await act(async () => {
      install?.click()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    await confirmSkillInstall()

    expect(listSkillMarketplace).toHaveBeenCalledWith()
    expect(installSkillMarketplace).toHaveBeenCalledWith({
      id: marketplaceSkill.id,
      snapshotId,
      expectedVersion: null
    })
    expect(loadSkills).toHaveBeenCalledWith(true)
    expect(container.querySelector('[data-testid="resource-detail-page"]')).not.toBeNull()
    expect(container.querySelector(`[data-testid="sheet-use-skill-${installedId}"]`)).not.toBeNull()
  })

  it('opens an uninstalled cloud Skill from a search deep link regardless of the live filter', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!

    await act(async () =>
      root.render(
        <SomaResourcePage
          kind="skills"
          searchIntent={{
            requestId: 1,
            kind: 'skills',
            query: 'zzzz-not-a-match',
            detailsKey: `marketplace:${marketplaceSkill.id}`
          }}
        />
      )
    )
    await act(async () => undefined)

    expect(
      document.body.querySelector(
        `[data-testid="marketplace-skill-details-${marketplaceSkill.id}"]`
      )
    ).not.toBeNull()
    expect(document.body.textContent).toContain(marketplaceSkill.name)
  })

  it('opens a renamed Skill from a deep link that still uses its retired ID', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find((item) => item.legacyId)!
    await act(async () =>
      root.render(
        <SomaResourcePage
          kind="skills"
          searchIntent={{
            requestId: 1,
            kind: 'skills',
            query: 'zzzz-not-a-match',
            detailsKey: `marketplace:${marketplaceSkill.legacyId}`
          }}
        />
      )
    )
    await act(async () => undefined)

    expect(
      document.body.querySelector(
        `[data-testid="marketplace-skill-details-${marketplaceSkill.id}"]`
      )
    ).not.toBeNull()
  })

  it('opens an on-demand library Skill from the bundled deep link used by global search', async () => {
    const bundledSkill = SOMA_BUNDLED_SKILLS[0]!
    await act(async () =>
      root.render(
        <SomaResourcePage
          kind="skills"
          searchIntent={{
            requestId: 1,
            kind: 'skills',
            query: 'zzzz-not-a-match',
            detailsKey: `bundled:${bundledSkill.id}`
          }}
        />
      )
    )
    await act(async () => undefined)

    expect(
      document.body.querySelector(`[data-testid="marketplace-skill-details-${bundledSkill.id}"]`)
    ).not.toBeNull()
    expect(
      document.body.querySelector(`[data-testid="sheet-add-marketplace-skill-${bundledSkill.id}"]`)
    ).not.toBeNull()
  })

  it('waits for an explicit confirmation before installing an on-demand Skill', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: [{ id: marketplaceSkill.id, version: marketplaceSkill.version }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: `imported-${marketplaceSkill.id}`, status: 'imported' }
    })
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    await openMarketplaceSkillDetails(marketplaceSkill.id)
    const install = document.body.querySelector<HTMLButtonElement>(
      `[data-testid="sheet-add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(install).not.toBeNull()

    await act(async () => {
      install?.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(installSkillMarketplace).not.toHaveBeenCalled()
    expect(document.body.querySelector('[data-testid="soma-skill-install-confirm"]')).not.toBeNull()

    await act(async () =>
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="skill-install-cancel"]')
        ?.click()
    )
    expect(installSkillMarketplace).not.toHaveBeenCalled()

    await act(async () => {
      install?.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    await confirmSkillInstall()
    expect(installSkillMarketplace).toHaveBeenCalledTimes(1)
  })

  it('adds one on-demand Skill from its card without opening the detail view', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: [{ id: marketplaceSkill.id, version: marketplaceSkill.version }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: `imported-${marketplaceSkill.id}`, status: 'imported' }
    })
    const loadSkills = vi.fn().mockResolvedValue(undefined)
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    const add = container.querySelector<HTMLButtonElement>(
      `[data-testid="add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(add).not.toBeNull()
    await act(async () => {
      add?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await confirmSkillInstall()

    expect(installSkillMarketplace).toHaveBeenCalledTimes(1)
    expect(loadSkills).toHaveBeenCalledWith(true)
    expect(container.querySelector('[data-testid="resource-detail-page"]')).toBeNull()
  })

  it('keeps a Skill card in its research field position after installation', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: [{ id: marketplaceSkill.id, version: marketplaceSkill.version }]
      }
    })
    const installSkillMarketplace = vi.fn(async () => ({
      ok: true as const,
      value: { id: `imported-${marketplaceSkill.id}`, status: 'imported' }
    }))
    let installedSkill: SkillView | undefined = undefined
    const loadSkills = vi.fn(async () => {
      if (!installedSkill) return
      useSettingsStore.setState((state) => ({
        skills: [...state.skills, installedSkill!],
        skillsLoaded: true
      }))
    })
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    const group = groupForSkill(marketplaceSkill.id)!
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(`[data-testid="skill-domain-open-${group.id}"]`)
        ?.click()
    )
    await act(async () => undefined)

    const section = container.querySelector<HTMLElement>(
      `[data-testid="skill-components-package-${group.id}"]`
    )!
    const targetCard = [
      ...section.querySelectorAll<HTMLElement>('[data-testid^="add-marketplace-skill-"]')
    ]
      .map((button) => button.closest<HTMLElement>('[data-soma-resource-card="true"]'))
      .find(
        (card) =>
          card?.getAttribute('data-testid') === `resource-marketplace-skill-${marketplaceSkill.id}`
      )!
    const cardGrid = targetCard.parentElement as HTMLElement
    const originalCards = [...cardGrid.children]
    const targetIndex = originalCards.indexOf(targetCard)
    expect(targetIndex).toBeGreaterThanOrEqual(0)
    const targetName = targetCard.querySelector('h4')?.textContent
    expect(targetName).toBeTruthy()
    const add = targetCard.querySelector<HTMLButtonElement>(
      `[data-testid="add-marketplace-skill-${marketplaceSkill.id}"]`
    )!
    const installedId = `imported-${marketplaceSkill.id}`
    installedSkill = {
      id: installedId,
      name: marketplaceSkill.id,
      displayName: marketplaceSkill.name,
      description: 'Installed in place',
      source: 'featured',
      updatedAt: '2026-10-30T00:00:00.000Z',
      enabled: true
    }

    await act(async () => {
      add.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await confirmSkillInstall()

    const nextSection = container.querySelector<HTMLElement>(
      `[data-testid="skill-components-package-${group.id}"]`
    )!
    const nextCards = [
      ...nextSection.querySelectorAll<HTMLElement>('[data-soma-resource-card="true"]')
    ]
    expect(nextCards[targetIndex]?.getAttribute('data-testid')).toBe(
      `resource-skill-${installedId}`
    )
    expect(nextCards[targetIndex]?.querySelector('h4')?.textContent).toBe(targetName)
    expect(nextCards[targetIndex]?.textContent).not.toContain('Soma 预装')
    expect(nextCards[targetIndex]?.textContent).toContain('已安装')
    expect(container.querySelector('[data-testid="resource-detail-page"]')).toBeNull()
  })

  it('installs every missing Skill in a group after one confirmation', async () => {
    const group = SOMA_SKILL_GROUPS.find((candidate) => candidate.id === 'aging-longevity')!
    const installBundledSkill = vi.fn(async (id: string) => ({
      id,
      status: 'imported',
      version: '1.0.0'
    }))
    const installSkillMarketplace = vi.fn(async (request: { id: string }) => ({
      ok: true as const,
      value: { status: 'imported' as const, id: request.id }
    }))
    const listSkillMarketplace = vi.fn(async () => ({
      ok: true as const,
      value: {
        snapshotId: 'test-snapshot',
        entries: group.skillIds.map((id) => ({
          id,
          displayName: id,
          summary: `${id} summary`,
          category: 'Other',
          version: '1.0.0',
          license: 'MIT'
        }))
      }
    }))
    const loadSkills = vi.fn(async () => undefined)
    window.api = {
      settings: { installBundledSkill, installSkillMarketplace, listSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const install = container.querySelector<HTMLButtonElement>(
      `[data-testid="skill-group-install-${group.id}"]`
    )
    expect(install).not.toBeNull()
    await act(async () => {
      install?.click()
      await Promise.resolve()
    })
    expect(installBundledSkill).not.toHaveBeenCalled()
    expect(installSkillMarketplace).not.toHaveBeenCalled()

    await confirmSkillInstall()
    await vi.waitFor(() =>
      expect(
        installBundledSkill.mock.calls.length + installSkillMarketplace.mock.calls.length
      ).toBe(group.skillIds.length)
    )
    expect(
      [
        ...installBundledSkill.mock.calls.map(([id]) => id),
        ...installSkillMarketplace.mock.calls.map(([request]) => request.id)
      ].sort()
    ).toEqual([...group.skillIds].sort())
    expect(loadSkills).toHaveBeenCalledWith(true)
  })

  it('reports a failed single-Skill install and retries in place', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: [{ id: marketplaceSkill.id, version: marketplaceSkill.version }]
      }
    })
    const installSkillMarketplace = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'network' })
      .mockResolvedValueOnce({
        ok: true,
        value: { id: `imported-${marketplaceSkill.id}`, status: 'imported' }
      })
    const loadSkills = vi.fn().mockResolvedValue(undefined)
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    const add = container.querySelector<HTMLButtonElement>(
      `[data-testid="add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(add).not.toBeNull()
    await act(async () => {
      add?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await confirmSkillInstall()

    expect(installSkillMarketplace).toHaveBeenCalledTimes(1)
    expect(
      container.querySelector(`[data-testid="marketplace-error-${marketplaceSkill.id}"]`)
        ?.textContent
    ).toContain('资源服务暂时不可用')
    const retry = container.querySelector<HTMLButtonElement>(
      `[data-testid="retry-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(retry).not.toBeNull()
    await act(async () => {
      retry?.click()
      await Promise.resolve()
    })
    expect(installSkillMarketplace).toHaveBeenCalledTimes(2)
  })

  it('releases the installing state when a single Skill install never settles', async () => {
    vi.useFakeTimers()
    try {
      const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
        (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
      )!
      const listSkillMarketplace = vi.fn().mockResolvedValue({
        ok: true,
        value: {
          snapshotId: 'a'.repeat(64),
          revision: 'b'.repeat(64),
          entries: [{ id: marketplaceSkill.id, version: marketplaceSkill.version }]
        }
      })
      const installSkillMarketplace = vi.fn(() => new Promise<never>(() => undefined))
      const loadSkills = vi.fn().mockResolvedValue(undefined)
      window.api = {
        settings: { listSkillMarketplace, installSkillMarketplace }
      } as unknown as Window['api']
      useSettingsStore.setState({ loadSkills })

      await act(async () => root.render(<SomaResourcePage kind="skills" />))
      await act(async () => undefined)
      await searchSkillCatalog(marketplaceSkill.id)

      const add = container.querySelector<HTMLButtonElement>(
        `[data-testid="add-marketplace-skill-${marketplaceSkill.id}"]`
      )
      expect(add).not.toBeNull()
      await act(async () => {
        add?.click()
        await Promise.resolve()
      })
      await confirmSkillInstall()
      expect(installSkillMarketplace).toHaveBeenCalledTimes(1)
      expect(add?.disabled).toBe(true)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(SOMA_MARKETPLACE_SKILL_INSTALL_TIMEOUT_MS + 1)
      })

      expect(add?.disabled).toBe(false)
      expect(
        container.querySelector(`[data-testid="marketplace-error-${marketplaceSkill.id}"]`)
      ).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('enables Connector groups without a discipline-wide action', async () => {
    const setConnectorEnabled = vi.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: true,
      connectors: [
        {
          id: 'cellxgene-discover',
          name: 'cellxgene-discover',
          displayName: '单细胞公共图谱',
          description: 'Public single-cell atlases',
          sources: ['CELLxGENE Discover', 'Broad Single Cell Portal'],
          requiresNcbi: false,
          enabled: false,
          autoAllow: false,
          group: 'directory'
        },
        {
          id: 'cellguide',
          name: 'cellguide',
          displayName: 'CELLxGENE 细胞类型指南',
          description: 'Cell type reference',
          sources: ['CellGuide'],
          requiresNcbi: false,
          enabled: false,
          autoAllow: false,
          group: 'directory'
        }
      ],
      connectorsLoaded: true,
      setConnectorEnabled
    })

    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    expect(container.querySelector('[data-testid^="connector-domain-enable-"]')).toBeNull()
    await openResourceDomainOverview('genomics')

    const enableGroups = [
      ...container.querySelectorAll<HTMLButtonElement>('[data-testid^="connector-group-enable-"]')
    ]
    expect(enableGroups).toHaveLength(1)
    await act(async () => {
      enableGroups[0]?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(setConnectorEnabled).toHaveBeenCalledTimes(2)
    expect(setConnectorEnabled).toHaveBeenCalledWith('cellxgene-discover', true)
    expect(setConnectorEnabled).toHaveBeenCalledWith('cellguide', true)
  })

  it('shows remote-only Skills as available to add, never as enabled', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    const card = container.querySelector<HTMLElement>(
      `[data-testid="resource-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(card).not.toBeNull()
    expect(card?.textContent).not.toContain('云端')
    expect(card?.textContent).not.toContain('官方')
    expect(card?.textContent).not.toContain(`v${marketplaceSkill.version}`)
    expect(
      card?.querySelector<HTMLButtonElement>(
        `[data-testid="add-marketplace-skill-${marketplaceSkill.id}"]`
      )
    ).not.toBeNull()
    expect(container.querySelector(`[data-testid="use-skill-${marketplaceSkill.id}"]`)).toBeNull()

    await openMarketplaceSkillDetails(marketplaceSkill.id)
    expect(document.body.textContent).toContain(`v${marketplaceSkill.version}`)
    expect(document.body.textContent).not.toContain('先添加此技能，再在新建研究中调用。')
    expect(document.body.textContent).toContain(marketplaceSkill.description)

    expect(
      container.querySelector(`[data-testid="open-marketplace-skill-${marketplaceSkill.id}"]`)
    ).toBeNull()
  })

  it('adds a remote-only Skill from the catalog and refreshes installed Skills', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const snapshotId = 'a'.repeat(64)
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId,
        revision: 'b'.repeat(64),
        entries: [{ id: marketplaceSkill.id, version: marketplaceSkill.version }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: `imported-${marketplaceSkill.id}`,
        status: 'imported',
        version: marketplaceSkill.version
      }
    })
    const loadSkills = vi.fn().mockResolvedValue(undefined)
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    await openMarketplaceSkillDetails(marketplaceSkill.id)
    const install = document.body.querySelector<HTMLButtonElement>(
      `[data-testid="sheet-add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(install).not.toBeNull()
    await act(async () => {
      install?.click()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    await confirmSkillInstall()

    expect(listSkillMarketplace).toHaveBeenCalledWith()
    expect(installSkillMarketplace).toHaveBeenCalledWith({
      id: marketplaceSkill.id,
      snapshotId,
      expectedVersion: null
    })
    expect(loadSkills).toHaveBeenCalledTimes(1)
  })

  it('keeps the Skill description and prerequisites after a Skill is installed', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) =>
        presentMarketplaceSkillPath(item).domainId === 'academic' &&
        !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    useSettingsStore.setState((state) => ({
      skills: [
        ...state.skills,
        {
          id: `imported-${marketplaceSkill.id}`,
          name: marketplaceSkill.id,
          displayName: marketplaceSkill.englishName,
          description: marketplaceSkill.description,
          source: 'featured' as const,
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true
    }))

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openSkillDetails(`imported-${marketplaceSkill.id}`)
    await act(async () => undefined)

    expect(document.body.textContent).toContain(marketplaceSkill.description)
    expect(document.body.textContent).not.toContain('能力元数据待审核')
  })

  it('renders installed Skill requirements as separate conditions', async () => {
    await act(async () => {
      await i18next.changeLanguage('en')
    })
    useSettingsStore.setState((state) => ({
      skills: [
        ...state.skills,
        {
          id: 'alphafold2',
          name: 'alphafold2',
          displayName: 'AlphaFold2',
          description: 'Protein structure prediction',
          source: 'featured' as const,
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true
    }))

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openSkillDetails('alphafold2')

    for (const requirement of SOMA_INSTALLED_SKILL_METADATA.alphafold2!.requirements) {
      expect(document.body.textContent).toContain(requirement)
    }
  })

  it('renders a newly published signed Marketplace Skill without a desktop release', async () => {
    const id = 'newly-published-remote-skill'
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: [
          {
            id,
            displayName: '新发布科研技能',
            summary: '无需更新桌面版本即可发现的已验证技能。',
            category: 'Data Analysis',
            version: '2.3.4',
            publisher: { name: 'Soma', url: 'https://soma.restin.top' },
            source: {
              repository: 'https://github.com/a-houres/Soma',
              commit: 'a'.repeat(40),
              path: `skills/${id}`
            },
            license: 'MIT'
          }
        ]
      }
    })
    window.api = {
      settings: { listSkillMarketplace }
    } as unknown as Window['api']

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(listSkillMarketplace).toHaveBeenCalledWith()
    const search = container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')
    expect(search).not.toBeNull()
    setInputValue(search!, id)
    const card = container.querySelector(`[data-testid="resource-marketplace-skill-${id}"]`)
    expect(card?.textContent).toContain('新发布科研技能')
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(`[data-testid="details-marketplace-skill-${id}"]`)
        ?.click()
    )
    const details = document.body.querySelector(`[data-testid="marketplace-skill-details-${id}"]`)
    expect(details?.textContent).not.toContain('MIT')
    expect(details?.textContent).not.toContain('github.com')
    expect(details?.textContent).not.toContain('Soma')
  })

  it('does not turn missing runtime capability metadata into an empty output row', async () => {
    const id = 'newly-installed-runtime-skill'
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: [
          {
            id,
            displayName: '运行时安装技能',
            summary: '远程目录只提供了经过签名的基础说明。',
            category: 'Data Analysis',
            version: '1.0.0',
            publisher: { name: 'Soma', url: 'https://soma.restin.top' },
            source: {
              repository: 'https://github.com/M-houres/Soma',
              commit: 'a'.repeat(40),
              path: `skills/${id}`
            },
            license: 'MIT'
          }
        ]
      }
    })
    window.api = {
      settings: { listSkillMarketplace }
    } as unknown as Window['api']
    useSettingsStore.setState((state) => ({
      skills: [
        ...state.skills,
        {
          id: `imported-${id}`,
          name: id,
          displayName: id,
          description: 'Installed from the signed runtime catalog.',
          source: 'imported' as const,
          updatedAt: '2026-10-24T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true
    }))

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    const search = container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')
    setInputValue(search!, id)
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(`[data-testid="details-skill-imported-${id}"]`)
        ?.click()
    )

    expect(document.body.textContent).toContain('运行时安装技能')
    expect(document.body.textContent).toContain('远程目录只提供了经过签名的基础说明。')
    expect(document.body.textContent).not.toContain('能力元数据待审核')
    expect(document.body.textContent).not.toContain('输出:')
  })

  it('keeps built-in Skills visible and offers an in-page retry when the remote catalog fails', async () => {
    const id = 'retry-published-remote-skill'
    const listSkillMarketplace = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'network' })
      .mockResolvedValueOnce({
        ok: true,
        value: {
          snapshotId: 'a'.repeat(64),
          revision: 'b'.repeat(64),
          entries: [
            {
              id,
              displayName: '重试后出现的科研技能',
              summary: '远程目录恢复后可见。',
              category: 'Data Analysis',
              version: '1.0.0',
              publisher: { name: 'Soma', url: 'https://soma.restin.top' },
              source: {
                repository: 'https://github.com/M-houres/Soma',
                commit: 'a'.repeat(40),
                path: `skills/${id}`
              },
              license: 'MIT'
            }
          ]
        }
      })
    window.api = {
      settings: { listSkillMarketplace }
    } as unknown as Window['api']

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(container.querySelector('[data-testid="skill-domain-overview"]')).not.toBeNull()
    const warning = container.querySelector<HTMLElement>(
      '[data-testid="marketplace-catalog-warning"]'
    )
    expect(warning?.textContent).toContain('资源服务暂时不可用')

    await act(async () => {
      warning?.querySelector<HTMLButtonElement>('button')?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(listSkillMarketplace).toHaveBeenCalledTimes(2)
    expect(container.querySelector('[data-testid="marketplace-catalog-warning"]')).toBeNull()
    const search = container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')
    setInputValue(search!, id)
    expect(
      container.querySelector(`[data-testid="resource-marketplace-skill-${id}"]`)?.textContent
    ).toContain('重试后出现的科研技能')
  })

  it('silently retries the remote catalog once before showing a cold-start warning', async () => {
    vi.useFakeTimers()
    try {
      const id = 'auto-retry-published-remote-skill'
      const listSkillMarketplace = vi
        .fn()
        .mockResolvedValueOnce({ ok: false, error: 'network' })
        .mockResolvedValueOnce({
          ok: true,
          value: {
            snapshotId: 'a'.repeat(64),
            revision: 'b'.repeat(64),
            entries: [
              {
                id,
                displayName: '自动重试后出现的科研技能',
                summary: '远程目录恢复后可见。',
                category: 'Data Analysis',
                version: '1.0.0',
                publisher: { name: 'Soma', url: 'https://soma.restin.top' },
                source: {
                  repository: 'https://github.com/M-houres/Soma',
                  commit: 'a'.repeat(40),
                  path: `skills/${id}`
                },
                license: 'MIT'
              }
            ]
          }
        })
      window.api = {
        settings: { listSkillMarketplace }
      } as unknown as Window['api']

      await act(async () => root.render(<SomaResourcePage kind="skills" />))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_600)
      })

      expect(listSkillMarketplace).toHaveBeenCalledTimes(2)
      expect(container.querySelector('[data-testid="marketplace-catalog-warning"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('waits for the catalog refresh to finish before reporting stale data', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const cachedEntry = {
      id: marketplaceSkill.id,
      displayName: marketplaceSkill.name,
      summary: marketplaceSkill.description,
      category: 'Data Analysis',
      version: marketplaceSkill.version,
      publisher: { name: 'Soma', url: 'https://soma.restin.top' },
      source: {
        repository: 'https://github.com/M-houres/Soma',
        commit: 'a'.repeat(40),
        path: `skills/${marketplaceSkill.id}`
      },
      license: 'MIT'
    }
    let resolveRefresh!: (value: unknown) => void
    const refresh = new Promise((resolve) => {
      resolveRefresh = resolve
    })
    const listSkillMarketplace = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: {
          snapshotId: 'a'.repeat(64),
          revision: 'b'.repeat(64),
          entries: [cachedEntry],
          revalidate: true
        }
      })
      .mockImplementationOnce(() => refresh)
    window.api = {
      settings: { listSkillMarketplace }
    } as unknown as Window['api']

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(listSkillMarketplace).toHaveBeenCalledTimes(2)
    expect(container.querySelector('[data-testid="marketplace-cache-warning"]')).toBeNull()

    await act(async () => {
      resolveRefresh({
        ok: true,
        value: {
          snapshotId: 'a'.repeat(64),
          revision: 'b'.repeat(64),
          entries: [cachedEntry],
          revalidate: true
        }
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(container.querySelector('[data-testid="marketplace-cache-warning"]')).not.toBeNull()
  })

  it('disables cloud installation when the signed catalogue is unavailable', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: false,
      error: 'network'
    })
    const installSkillMarketplace = vi.fn()
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    await openMarketplaceSkillDetails(marketplaceSkill.id)
    const install = document.body.querySelector<HTMLButtonElement>(
      `[data-testid="sheet-add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(install?.disabled).toBe(true)
    expect(install?.title).toContain('资源服务暂时不可用')
    expect(installSkillMarketplace).not.toHaveBeenCalled()
  })

  it('reports a missing online Skill as no longer listed, not as a failed user action', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !(item.id in SOMA_OFFICIAL_SKILL_PRESENTATION)
    )!
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'a'.repeat(64),
        revision: 'b'.repeat(64),
        entries: []
      }
    })
    const installSkillMarketplace = vi.fn()
    window.api = {
      settings: { listSkillMarketplace, installSkillMarketplace }
    } as unknown as Window['api']

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)
    await openMarketplaceSkillDetails(marketplaceSkill.id)

    const install = document.body.querySelector<HTMLButtonElement>(
      `[data-testid="sheet-add-marketplace-skill-${marketplaceSkill.id}"]`
    )
    expect(install).not.toBeNull()
    await act(async () => {
      install?.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    await confirmSkillInstall()

    expect(document.body.textContent).toContain('当前云端目录中未找到此技能，请刷新后重试。')
    expect(document.body.textContent).not.toContain('无法修改此技能。')
    expect(installSkillMarketplace).not.toHaveBeenCalled()
  })

  it('shows the Skill purpose and runtime conditions without claiming it ran', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openSkillDetails('literature-review')

    const details = document.body.querySelector('[data-testid="skill-details-literature-review"]')
    expect(details?.textContent).toContain('并保留可核查引用')
    expect(details?.textContent).toContain('运行条件')
    expect(details?.textContent).not.toContain('风险')
    expect(details?.textContent).not.toContain('未经验证')
    expect(details?.textContent).not.toContain('依赖外部来源')
    expect(details?.textContent).not.toContain('已运行')
    const detailPage = document.body.querySelector<HTMLElement>(
      '[data-testid="resource-detail-page"]'
    )
    expect(detailPage?.textContent).toContain('已安装 · 已启用')
    expect(detailPage?.className).toContain('max-w-[1180px]')
    expect(detailPage?.firstElementChild?.className).toContain('max-w-[680px]')
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('returns focus to the resource card after closing its details', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openPackageForSkill('literature-review')

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="details-skill-literature-review"]'
    )
    expect(trigger).toBeTruthy()
    trigger?.focus()
    await act(async () => trigger?.click())

    const close = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="resource-detail-close"]'
    )
    expect(close).toBeTruthy()
    await act(async () => {
      close?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      trigger?.getAttribute('data-testid')
    )
  })

  it('shows one balanced Skill description and requirements without exposing internal files', async () => {
    const getSkillDetail = vi.fn().mockResolvedValue({
      id: 'literature-review',
      name: 'literature-review',
      displayName: 'Literature review',
      description: 'Find and synthesize scientific papers',
      source: 'featured',
      updatedAt: '2026-10-19T00:00:00.000Z',
      enabled: true,
      body: [
        '# Literature review',
        '',
        'Search bibliographic sources and retain provenance for every claim.',
        '',
        '## 限制与适用边界',
        '',
        'Not suitable when the source corpus is unavailable or paywalled.',
        '',
        '## Workflow',
        '',
        '1. Define the review question.',
        '2. Search and screen primary sources.'
      ].join('\n'),
      references: [],
      packageFiles: [
        { path: 'SKILL.md', sizeBytes: 1024 },
        { path: 'references/search-strategy.md', sizeBytes: 2048 },
        { path: 'open-science.json', sizeBytes: 301 }
      ]
    })
    window.api = {
      settings: { getSkillDetail }
    } as unknown as Window['api']

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openPackageForSkill('literature-review')

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-skill-literature-review"]')
        ?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(getSkillDetail).toHaveBeenCalledWith('literature-review')
    const details = document.body.querySelector('[data-testid="skill-details-literature-review"]')
    expect(details?.textContent).toContain('技能说明')
    expect(details?.textContent).toContain('运行条件')
    const description = details?.querySelector<HTMLElement>(
      '[data-testid="skill-description-literature-review"]'
    )
    expect(description?.textContent?.length).toBeGreaterThan(20)
    expect(description?.textContent?.length).toBeLessThanOrEqual(251)
    expect(description?.textContent).not.toContain('Search bibliographic sources')
    expect(
      document.body.querySelector('[data-testid="skill-document-literature-review"]')
    ).toBeNull()
    expect(details?.querySelector('[role="region"]')).toBeNull()
    expect(details?.textContent).not.toContain('references/search-strategy.md')
    expect(details?.textContent).not.toContain('完整说明')
  })

  it('merges an installed remote Skill into its Chinese catalog card', async () => {
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS[0]
    const installedId = `imported-${marketplaceSkill.id}`
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        {
          id: installedId,
          name: marketplaceSkill.id,
          displayName: marketplaceSkill.englishName,
          description: 'English package description',
          source: 'imported',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await searchSkillCatalog(marketplaceSkill.id)

    const card = container.querySelector<HTMLElement>(
      `[data-testid="resource-skill-${installedId}"]`
    )
    expect(card).not.toBeNull()
    expect(container.textContent).toContain(marketplaceSkill.name)
    expect(container.textContent).not.toContain('English package description')
    expect(
      container.querySelector(`[data-testid="manage-marketplace-skill-${installedId}"]`)
    ).toBeNull()
  })

  it('searches across the research field catalog and opens the Skill description', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const search = container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')
    expect(search).not.toBeNull()
    setInputValue(search!, 'Literature review')

    expect(container.textContent).toContain(groupForSkill('literature-review')!.name)
    expect(container.textContent).toContain('文献综述')

    const details = container.querySelector<HTMLButtonElement>(
      '[data-testid="details-skill-literature-review"]'
    )
    await act(async () => details?.click())
    expect(document.body.textContent).toContain('技能说明')
    expect(document.body.textContent).toContain('运行条件')
    expect(document.body.textContent).not.toContain(
      '文献、证据、写作与可视化 / 文献研究 / 检索与综述'
    )
    expect(document.body.textContent).not.toContain('featured')
  })

  it('does not bind an older last-opened Project when opening the global draft', async () => {
    useProjectStore.setState({
      projects: [
        {
          id: 'project-metabolism',
          name: 'Metabolism',
          description: '',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 2
        },
        {
          id: 'project-newer',
          name: 'Newer project',
          description: '',
          agentContext: '',
          isExample: false,
          createdAt: 1,
          updatedAt: 99
        }
      ]
    })
    window.localStorage.setItem('open-science:last-opened-project', 'project-newer')
    useNavigationStore.setState({ activeProjectId: 'project-metabolism' })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openSkillDomain('academic')
    await openSkillDetails('literature-review')
    const useSkill = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="sheet-use-skill-literature-review"]'
    )
    await act(async () => useSkill?.click())

    expect(useNavigationStore.getState().pendingSomaResearchPrefill).toBeUndefined()
    expect(useNavigationStore.getState().activeProjectId).toBeUndefined()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(peekSomaGlobalSkillDraft()).toMatchObject({
      skillId: 'literature-review',
      skillName: '文献综述'
    })
  })

  it('does not create the default Project before the first send', async () => {
    const create = vi.fn()
    window.api = { projects: { create } } as unknown as Window['api']
    window.localStorage.setItem('open-science:last-opened-project', 'project-metabolism')
    useNavigationStore.setState({ view: 'home', activeProjectId: undefined })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openPackageForSkill('literature-review')
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>('[data-testid="details-skill-literature-review"]')
        ?.click()
    })
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>('[data-testid="sheet-use-skill-literature-review"]')
        ?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(create).not.toHaveBeenCalled()
    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(peekSomaGlobalSkillDraft()).toMatchObject({
      skillId: 'literature-review',
      skillName: '文献综述'
    })
  })

  it('does not stage a disabled Skill that became unavailable after rendering', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openSkillDomain('academic')
    await act(async () => {
      useSettingsStore.setState((state) => ({
        skills: state.skills.map((skill) => ({ ...skill, enabled: false }))
      }))
    })
    await openSkillDetails('literature-review')
    const useSkill = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="sheet-use-skill-literature-review"]'
    )
    expect(useSkill?.disabled).toBe(true)
    await act(async () => useSkill?.click())

    expect(useNavigationStore.getState().view).toBe('home')
    expect(useNavigationStore.getState().pendingSomaResearchPrefill).toBeUndefined()
  })

  it('presents a Skill installed by a Specialist as specialist-only, not as a broken configuration', async () => {
    useSpecialistStore.setState({
      items: [
        {
          kind: 'custom',
          id: 'literature-specialist',
          name: 'literature-specialist',
          displayName: '文献专家',
          description: '',
          systemPrompt: '',
          enabled: true,
          capabilityMode: 'selected',
          fullAccess: { excludedSkillIds: [], excludedConnectorIds: [], connectorTools: [] },
          selectedCapabilities: {
            skillIds: ['literature-review'],
            connectorIds: [],
            connectorTools: []
          },
          revision: 1
        }
      ],
      isLoaded: true,
      loadError: undefined,
      integrity: { status: 'ok' }
    })
    useSettingsStore.setState((state) => ({
      ...state,
      skills: state.skills.map((skill) => ({ ...skill, enabled: false }))
    }))
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openPackageForSkill('literature-review')

    const card = container.querySelector<HTMLElement>(
      '[data-testid="resource-skill-literature-review"]'
    )
    expect(card).not.toBeNull()
    expect(card?.textContent).not.toContain('需配置')
    expect(card?.textContent).toContain('已安装')
    expect(card?.textContent).toContain('仅供专家使用')
    expect(card?.textContent).not.toContain('已停用')
    await openSkillDetails('literature-review')
    expect(
      document.body.querySelector<HTMLButtonElement>(
        '[data-testid="sheet-use-skill-literature-review"]'
      )?.disabled
    ).toBe(true)
    expect(document.body.textContent).toContain('已安装 · 仅供专家使用')
    expect(document.body.textContent).toContain('启用')
  })

  it('shows a disabled installed Skill as disabled when no enabled Specialist uses it', async () => {
    useSettingsStore.setState((state) => ({
      ...state,
      skills: state.skills.map((skill) => ({ ...skill, enabled: false }))
    }))
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openPackageForSkill('literature-review')

    const card = container.querySelector<HTMLElement>(
      '[data-testid="resource-skill-literature-review"]'
    )
    expect(card?.textContent).toContain('已安装')
    expect(card?.textContent).toContain('已停用')
    expect(card?.textContent).not.toContain('仅供专家使用')

    await openSkillDetails('literature-review')
    expect(document.body.textContent).toContain('已安装 · 已停用')
    expect(document.body.textContent).not.toContain('已安装 · 仅供专家使用')
  })

  it('does not call a Skill specialist-only while its Specialist still needs setup', async () => {
    useSpecialistStore.setState({
      items: [
        {
          kind: 'custom',
          id: 'pending-specialist',
          name: 'pending-specialist',
          displayName: '待完成设置的专家',
          description: '',
          systemPrompt: '',
          enabled: true,
          setupPending: true,
          capabilityMode: 'selected',
          fullAccess: { excludedSkillIds: [], excludedConnectorIds: [], connectorTools: [] },
          selectedCapabilities: {
            skillIds: ['literature-review'],
            connectorIds: [],
            connectorTools: []
          },
          revision: 1
        }
      ],
      isLoaded: true,
      loadError: undefined,
      integrity: { status: 'ok' }
    })
    useSettingsStore.setState((state) => ({
      ...state,
      skills: state.skills.map((skill) => ({ ...skill, enabled: false }))
    }))
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openPackageForSkill('literature-review')

    const card = container.querySelector<HTMLElement>(
      '[data-testid="resource-skill-literature-review"]'
    )
    expect(card?.textContent).toContain('已安装')
    expect(card?.textContent).toContain('已停用')
    expect(card?.textContent).not.toContain('仅供专家使用')
  })

  it('keeps the connector card focused on the source and a simple enable action', async () => {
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
          sources: ['PubMed', 'PMC', 'Europe PMC'],
          requiresNcbi: true,
          enabled: true,
          autoAllow: false,
          group: 'directory'
        }
      ],
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    await selectResourceDomain('literature')

    expect(container.textContent).toContain('PubMed 生物医学文献')
    expect(
      container.querySelector('[data-testid="connector-status-pubmed"]')?.textContent
    ).toContain('已启用')
    expect(container.textContent).not.toContain('用于新研究')
    expect(container.textContent).not.toContain('全局调用')
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-connector-pubmed"]')
        ?.click()
    )
    expect(document.body.textContent).toContain(
      '审批遵循每个工具的策略；只有设为“询问”的工具在没有已记住授权时才请求审批。'
    )
    expect(document.body.textContent).not.toContain('启用仅表示允许智能体调用')
    expect(document.body.textContent).toContain('停用')
    expect(document.body.textContent).toContain('用于新研究')
    const falseConnectionStates = [...document.body.querySelectorAll('*')].filter(
      (element) =>
        element.childElementCount === 0 &&
        ['已连接', '已授权'].includes(element.textContent?.trim() ?? '')
    )
    expect(falseConnectionStates).toEqual([])
  })

  it('shows catalogued sources and callable Connectors in one grouped page', async () => {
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
          sources: ['PubMed', 'PMC', 'Europe PMC'],
          requiresNcbi: true,
          enabled: true,
          autoAllow: false,
          group: 'directory'
        }
      ],
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    expect(container.querySelector('[data-testid^="database-view-"]')).toBeNull()
    setInputValue(
      container.querySelector<HTMLInputElement>('[aria-label="搜索科研数据库或数据源"]')!,
      'NHANES'
    )

    const sourceCard = container.querySelector<HTMLElement>(
      '[data-testid="database-source-SOMA-DB-0001"]'
    )
    expect(sourceCard).not.toBeNull()
    expect(sourceCard?.textContent).toContain('NHANES')
    expect(sourceCard?.getAttribute('data-access-state')).toBe('direct')
    expect(sourceCard?.textContent).toContain('浏览器')
    expect(
      sourceCard
        ?.querySelector('[data-testid="database-access-path-SOMA-DB-0001"]')
        ?.getAttribute('data-access-path')
    ).toBe('browser')
    expect(sourceCard?.textContent).not.toContain('已连接')

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-database-source-SOMA-DB-0001"]')
        ?.click()
    )
    expect(document.body.textContent).not.toContain('数据 / 临床与人群 / 可直接访问')
    expect(document.body.textContent).toContain('数据库介绍')
    expect(document.body.textContent).toContain('访问与使用条件')
    expect(document.body.textContent).toContain('National Health and Nutrition Examination Survey')
    expect(document.body.textContent).toContain('访问网站')
    expect(document.body.textContent).toContain('文档')
    expect(document.body.textContent).toContain('已核验可下载文件；以实际下载和解析结果为准。')
    expect(document.body.textContent).toContain('许可与使用条款')
    expect(document.body.textContent).toContain('本目录尚未核验该来源的具体许可条款')
    expect(document.body.textContent).toContain('目录未记录固定限额')
    expect(document.body.textContent).not.toContain('需在连接器接入时确认并记录 URL')
    expect(document.body.textContent).not.toContain('规划能力')
    expect(document.body.textContent).not.toContain('已连接')

    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="resource-detail-close"]')?.click()
    )
    setInputValue(
      container.querySelector<HTMLInputElement>('[aria-label="搜索科研数据库或数据源"]')!,
      ''
    )
    await selectResourceDomain('literature')
    expect(container.querySelector('[data-testid="resource-connector-pubmed"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="database-source-SOMA-DB-0017"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="database-source-SOMA-DB-0001"]')).not.toBeNull()
    expect(
      container.querySelector(
        '[data-testid="resource-library-group-database:literature-repositories"]'
      )
    ).not.toBeNull()
  })

  it('limits the enabled-only filter to callable Connectors, not static data sources', async () => {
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
          sources: ['PubMed', 'PMC', 'Europe PMC'],
          requiresNcbi: true,
          enabled: true,
          autoAllow: false,
          group: 'directory'
        }
      ],
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)
    await selectResourceDomain('literature')

    expect(container.querySelector('[data-testid="resource-connector-pubmed"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="database-source-SOMA-DB-0017"]')).not.toBeNull()

    const filter = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('只看已启用')
    )
    expect(filter).toBeTruthy()
    await act(async () => filter?.click())

    expect(container.querySelector('[data-testid="resource-connector-pubmed"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="database-source-SOMA-DB-0017"]')).toBeNull()
    expect(
      container.querySelectorAll('[data-testid^="resource-library-group-database:"]')
    ).toHaveLength(0)
  })

  it('starts research with a connected connector-backed source as a short source chip', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: true,
      connectors: [
        {
          id: 'clinical-trials',
          name: 'clinical-trials',
          displayName: 'ClinicalTrials.gov',
          description: 'Clinical trial registry',
          sources: ['ClinicalTrials.gov'],
          requiresNcbi: false,
          enabled: true,
          autoAllow: false,
          group: 'featured'
        }
      ],
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    setInputValue(
      container.querySelector<HTMLInputElement>('[aria-label="搜索科研数据库或数据源"]')!,
      'ClinicalTrials.gov'
    )
    const sourceCard = container.querySelector<HTMLElement>(
      '[data-testid="database-source-SOMA-DB-0012"]'
    )
    expect(sourceCard).not.toBeNull()
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-database-source-SOMA-DB-0012"]')
        ?.click()
    )
    expect(document.body.textContent).not.toContain('尚未验证')

    const start = document.querySelector<HTMLButtonElement>(
      '[data-testid="database-primary-action-SOMA-DB-0012"]'
    )
    expect(start).not.toBeNull()
    expect(start?.textContent).toContain('用于科研')
    await act(async () => start?.click())

    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(peekSomaGlobalSkillDraft()).toMatchObject({
      source: {
        type: 'source',
        sourceKind: 'database',
        sourceId: 'SOMA-DB-0012',
        name: 'ClinicalTrials.gov'
      }
    })
    expect(peekSomaGlobalSkillDraft()?.leadText).toBeUndefined()
    expect(useSessionStore.getState().sessions).toHaveLength(0)
    expect(useSessionStore.getState().selectedSessionId).toBeUndefined()
  })

  it('filters databases by research area, access method and current availability', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    setSelectValue(
      container.querySelector<HTMLSelectElement>('[data-testid="database-filter-domain"]')!,
      'genomics-omics'
    )
    await act(async () => undefined)
    expect(
      container.querySelector('[data-testid="resource-library-group-database:genomics-omics"]')
    ).not.toBeNull()
    expect(
      container.querySelector('[data-testid="resource-library-group-database:clinical-population"]')
    ).toBeNull()
    expect(container.querySelector('[data-testid^="resource-library-group-connector:"]')).toBeNull()

    setSelectValue(
      container.querySelector<HTMLSelectElement>('[data-testid="database-filter-access"]')!,
      'connector'
    )
    await act(async () => undefined)
    const visibleCards = [
      ...container.querySelectorAll<HTMLElement>('[data-resource-kind="database-source"]')
    ]
    expect(visibleCards.length).toBeGreaterThan(0)
    expect(visibleCards.every((card) => card.getAttribute('data-access-state') === 'direct')).toBe(
      true
    )
    expect(
      visibleCards.every(
        (card) =>
          card
            .querySelector('[data-testid^="database-access-path-"]')
            ?.getAttribute('data-access-path') === 'connector'
      )
    ).toBe(true)

    const ready = container.querySelector<HTMLButtonElement>(
      '[data-testid="database-filter-ready"]'
    )
    expect(ready?.getAttribute('aria-pressed')).toBe('false')
    await act(async () => ready?.click())
    expect(ready?.getAttribute('aria-pressed')).toBe('true')
  })

  it('does not present a normally disabled Connector as a health warning', async () => {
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
          sources: ['PubMed', 'PMC', 'Europe PMC'],
          requiresNcbi: true,
          enabled: false,
          autoAllow: false,
          group: 'directory'
        }
      ],
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)
    await selectResourceDomain('literature')

    const card = container.querySelector<HTMLElement>('[data-testid="resource-connector-pubmed"]')
    expect(card).not.toBeNull()
    const status = container.querySelector<HTMLElement>('[data-testid="connector-status-pubmed"]')
    expect(status?.textContent).toContain('已停用')
    expect(status?.className).not.toContain('status-warning-surface')
    expect(card?.textContent).not.toContain('需配置')
    expect(card?.textContent).not.toContain('用于新研究')
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-connector-pubmed"]')
        ?.click()
    )
    expect(document.body.textContent).toContain('启用')
  })

  it('does not show the catalog-empty state when a search has no matches', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    setInputValue(
      container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')!,
      'no-such-skill-zzzz'
    )

    expect(container.textContent).toContain('没有匹配的技能')
    expect(container.textContent).not.toContain('尚未发现科研技能')
  })

  it('keeps the built-in data sources visible when the connector catalog is empty', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    expect(
      container.querySelector(
        '[data-testid="resource-library-group-database:literature-repositories"]'
      )
    ).not.toBeNull()
    expect(container.textContent).not.toContain('设置中启用原生资源')
    expect(container.querySelector('[data-testid="resource-empty-retry"]')).toBeNull()
  })

  it('shows every matching Skill without pagination', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: Array.from({ length: 60 }, (_, index) => ({
        id: `paper-skill-${index}`,
        name: `paper-skill-${index}`,
        displayName: `Paper skill ${index}`,
        description:
          index % 2 === 0
            ? 'Clinical patient cohort trial workflow'
            : 'Genome analysis and transcriptomics workflow',
        source: 'featured' as const,
        updatedAt: '2026-10-19T00:00:00.000Z',
        enabled: true
      })),
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    setInputValue(
      container.querySelector<HTMLInputElement>('[aria-label="搜索科研技能"]')!,
      'paper-skill'
    )

    expect(
      container.querySelectorAll('[data-soma-resource-card][data-resource-kind="skill"]')
    ).toHaveLength(60)
    expect(container.querySelector('[data-testid="resource-pagination"]')).toBeNull()
    expect(container.querySelector('[data-testid="resource-show-more"]')).toBeNull()
  })

  it('shows a retry action instead of an endless loader when the catalog fails', async () => {
    const loadSkills = vi.fn().mockRejectedValue(new Error('offline'))
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [],
      skillsLoaded: false,
      connectors: [],
      connectorsLoaded: true,
      loadSkills
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    expect(container.textContent).toContain('科研技能目录加载失败')
    expect(container.textContent).not.toContain('正在加载真实资源目录')
    const retry = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('重试')
    )
    expect(retry).toBeTruthy()
    const callsBeforeRetry = loadSkills.mock.calls.length
    await act(async () => retry?.click())

    expect(loadSkills).toHaveBeenCalledTimes(callsBeforeRetry + 1)
    expect(loadSkills).toHaveBeenLastCalledWith(true)
  })

  it('shows custom MCP resources separately and routes their switch to the custom action', async () => {
    const setCustomServerEnabled = vi.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skillsLoaded: true,
      connectors: [],
      customServers: [
        {
          id: 'local-search',
          name: 'local-search',
          displayName: '本地文献检索',
          description: '在用户自己的环境中运行',
          transport: 'stdio',
          enabled: true,
          command: 'node',
          args: ['server.js']
        }
      ],
      connectorsLoaded: true,
      setCustomServerEnabled
    })

    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)
    expect(container.textContent).toContain('自定义连接器')
    await selectResourceDomain('custom-mcp')

    const card = container.querySelector<HTMLElement>(
      '[data-testid="resource-custom-connector-local-search"]'
    )
    expect(card).not.toBeNull()
    expect(card?.textContent).toContain('本地文献检索')
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-custom-connector-local-search"]')
        ?.click()
    )
    expect(document.body.textContent).toContain('stdio')
    expect(document.body.textContent).toContain('不暴露密钥值')

    const toggle = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('停用')
    )
    expect(toggle).toBeTruthy()
    await act(async () => toggle?.click())
    expect(setCustomServerEnabled).toHaveBeenCalledWith('local-search', false)
  })

  it('keeps an unavailable but enabled custom MCP switchable', async () => {
    const setCustomServerEnabled = vi.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skillsLoaded: true,
      connectors: [],
      customServers: [
        {
          id: 'oauth-search',
          name: 'oauth-search',
          displayName: '需登录检索',
          description: '需要完成认证后才能调用',
          transport: 'streamable_http',
          enabled: true,
          availability: 'unauthenticated',
          url: 'https://example.invalid/mcp'
        }
      ],
      connectorsLoaded: true,
      setCustomServerEnabled
    })

    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)
    await selectResourceDomain('custom-mcp')

    const card = container.querySelector<HTMLElement>(
      '[data-testid="resource-custom-connector-oauth-search"]'
    )
    expect(card?.textContent).toContain('需要认证')
    expect(card?.textContent).not.toContain('用于新研究')

    const filter = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('只看已启用')
    )
    await act(async () => filter?.click())
    expect(
      container.querySelector('[data-testid="resource-custom-connector-oauth-search"]')
    ).not.toBeNull()

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-custom-connector-oauth-search"]')
        ?.click()
    )
    expect(document.body.textContent).toContain('停用')
    const toggle = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('停用')
    )
    await act(async () => toggle?.click())
    expect(setCustomServerEnabled).toHaveBeenCalledWith('oauth-search', false)
  })

  it('offers Skill creation and import entry points inside the new resource page', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const create = container.querySelector<HTMLButtonElement>(
      '[data-testid="resource-create-skill"]'
    )
    expect(create?.textContent).toContain('创建技能')
    await act(async () => create?.click())
    expect(container.querySelector('[data-testid="resource-authoring-page"]')).not.toBeNull()
    expect(container.querySelector('input[aria-label="技能名称"]')).not.toBeNull()

    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="resource-authoring-back"]')?.click()
    )
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="resource-import-skill"]')?.click()
    )
    expect(container.querySelector('[data-testid="resource-skill-import-upload"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="resource-skill-import-github"]')).not.toBeNull()
  })

  it('offers Connector creation and configuration import entry points inside the new resource page', async () => {
    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)

    const add = container.querySelector<HTMLButtonElement>('[data-testid="resource-add-connector"]')
    expect(add?.textContent).toContain('添加连接器')
    await act(async () => add?.click())
    expect(container.querySelector('[data-testid="resource-authoring-page"]')).not.toBeNull()
    expect(container.textContent).toContain('本地命令')

    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="resource-authoring-back"]')?.click()
    )
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="resource-import-connector"]')
        ?.click()
    )
    expect(container.querySelector('[data-testid="resource-authoring-page"]')).not.toBeNull()
    expect(container.textContent).toContain('导入连接器或 MCP 配置')
  })

  it('exposes edit, export and delete for a personal Skill', async () => {
    const exportSkill = vi.fn().mockResolvedValue({ saved: true })
    window.api = { settings: { exportSkill } } as unknown as Window['api']
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        ...SOMA_SKILL_PACKAGE_CATALOG.basePackage.skillIds.map((id): SkillView => ({
          id,
          name: id,
          displayName: id,
          description: 'Preinstalled Skill',
          source: 'featured',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        })),
        {
          id: 'my-skill',
          name: 'my-skill',
          displayName: '我的技能',
          description: 'A personal Skill',
          source: 'personal',
          updatedAt: '2026-10-29T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openResourceDomainOverview('personal')
    await openSkillDetails('my-skill')

    expect(container.querySelector('[data-testid="resource-edit-skill-my-skill"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="resource-export-skill-my-skill"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="resource-delete-skill-my-skill"]')).not.toBeNull()

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="resource-export-skill-my-skill"]')
        ?.click()
    )
    expect(exportSkill).toHaveBeenCalledWith({ id: 'my-skill' })
    expect(
      container.querySelector('[data-testid="resource-export-status"]')?.textContent
    ).toContain('已导出')

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="resource-delete-skill-my-skill"]')
        ?.click()
    )
    expect(container.querySelector('[data-testid="resource-confirm-delete"]')).not.toBeNull()
    expect(container.textContent).toContain('删除“我的技能”？')
  })

  it('shows personal Skills in the installed view without treating them as a research field', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        ...SOMA_SKILL_PACKAGE_CATALOG.basePackage.skillIds.map((id): SkillView => ({
          id,
          name: id,
          displayName: id,
          description: 'Preinstalled Skill',
          source: 'featured',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        })),
        {
          id: 'my-skill',
          name: 'my-skill',
          displayName: 'My Skill',
          description: 'A personal Skill',
          source: 'personal',
          updatedAt: '2026-10-29T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="skill-view-installed"]')?.click()
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="resource-domain-select"]')).toBeNull()
    expect(container.querySelector('[data-testid="skill-personal-group"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="skill-domain-card-my-skill"]')).toBeNull()
  })

  it('keeps installed Skills outside the package catalog reachable from the overview', async () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        {
          id: 'legacy-library-note',
          name: 'legacy-library-note',
          displayName: 'Legacy library note',
          description: 'An imported Skill that predates the package catalog',
          source: 'imported',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)

    const card = container.querySelector<HTMLElement>(
      '[data-testid="skill-domain-card-other-skills"]'
    )
    expect(card).not.toBeNull()
    expect(card?.textContent).toContain('1/1')

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="skill-domain-open-other-skills"]')
        ?.click()
    )
    await act(async () => undefined)

    expect(container.querySelector('[data-testid="skill-components-view"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="skill-orphan-group"]')).not.toBeNull()
    expect(container.textContent).toContain('Legacy library note')
  })

  it('exposes edit, export and delete for a custom Connector', async () => {
    const previewCustomServerTemplateExport = vi.fn().mockResolvedValue({
      connectorId: 'local-search',
      ready: false,
      diagnostics: []
    })
    window.api = {
      settings: { previewCustomServerTemplateExport }
    } as unknown as Window['api']
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skillsLoaded: true,
      connectors: [],
      customServers: [
        {
          id: 'local-search',
          name: 'local-search',
          displayName: '本地文献检索',
          description: 'Local literature search',
          transport: 'stdio',
          enabled: false,
          command: 'npx',
          args: ['local-search']
        }
      ],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="connectors" />))
    await act(async () => undefined)
    await openResourceDomainOverview('custom-mcp')
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="details-custom-connector-local-search"]')
        ?.click()
    )

    expect(
      container.querySelector('[data-testid="resource-edit-connector-local-search"]')
    ).not.toBeNull()
    expect(
      container.querySelector('[data-testid="resource-export-connector-local-search"]')
    ).not.toBeNull()
    expect(
      container.querySelector('[data-testid="resource-delete-connector-local-search"]')
    ).not.toBeNull()

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="resource-export-connector-local-search"]')
        ?.click()
    )
    expect(container.textContent).toContain('导出连接器配置')

    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="resource-authoring-back"]')?.click()
    )
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="resource-delete-connector-local-search"]')
        ?.click()
    )
    expect(container.querySelector('[data-testid="resource-confirm-delete"]')).not.toBeNull()
    expect(container.textContent).toContain('删除“本地文献检索”？')
  })

  it('offers uninstall, not delete, for a Skill installed from a package', async () => {
    const bundledSkill = SOMA_BUNDLED_SKILLS.find(
      (item) => item.presentation.domainId === 'academic'
    )!
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      skills: [
        ...SOMA_SKILL_PACKAGE_CATALOG.basePackage.skillIds.map((id): SkillView => ({
          id,
          name: id,
          displayName: id,
          description: 'Preinstalled Skill',
          source: 'featured',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        })),
        {
          id: bundledSkill.id,
          name: bundledSkill.id,
          displayName: bundledSkill.presentation.name,
          description: bundledSkill.presentation.description,
          source: 'imported',
          updatedAt: '2026-10-29T00:00:00.000Z',
          enabled: true
        }
      ],
      skillsLoaded: true,
      connectors: [],
      connectorsLoaded: true
    })

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="skill-view-installed"]')?.click()
    )
    await act(async () => undefined)
    await openSkillDetails(bundledSkill.id)

    const uninstall = container.querySelector<HTMLButtonElement>(
      `[data-testid="resource-delete-skill-${bundledSkill.id}"]`
    )
    expect(uninstall).not.toBeNull()
    expect(uninstall?.textContent).toContain('卸载')
    await act(async () => uninstall?.click())
    expect(container.querySelector('[data-testid="resource-confirm-delete"]')).not.toBeNull()
    expect(container.textContent).toContain(`卸载“${bundledSkill.presentation.name}”？`)
  })

  it('stages a Skill example as the next study prompt', async () => {
    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openSkillDetails('literature-review')

    const section = document.body.querySelector<HTMLElement>(
      '[data-testid="skill-examples-literature-review"]'
    )
    expect(section).not.toBeNull()
    const buttons = section!.querySelectorAll<HTMLButtonElement>(
      '[data-testid^="skill-example-literature-review-"]'
    )
    expect(buttons).toHaveLength(2)
    expect(buttons[0]?.textContent).toContain('想系统检索 PubMed')
    expect(
      document.body.querySelector('[data-testid="skill-allowed-tools-literature-review"]')
    ).toBeNull()

    await act(async () => buttons[0]?.click())

    expect(useNavigationStore.getState().isSomaGlobalResearchDraft).toBe(true)
    expect(peekSomaGlobalSkillDraft()).toMatchObject({
      skillId: 'literature-review',
      skillName: '文献综述',
      leadText: '想系统检索 PubMed 并写一篇证据可追溯的综述'
    })
  })

  it('shows a read-only tool allowlist and omits an empty examples block', async () => {
    useSettingsStore.setState((state) => ({
      ...state,
      skills: [
        ...state.skills,
        {
          id: 'matlab',
          name: 'matlab',
          displayName: 'MATLAB',
          description: 'Numerical computing',
          source: 'featured',
          updatedAt: '2026-10-19T00:00:00.000Z',
          enabled: true
        }
      ]
    }))

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openSkillDetails('matlab')

    const tools = document.body.querySelector<HTMLElement>(
      '[data-testid="skill-allowed-tools-matlab"]'
    )
    expect(tools).not.toBeNull()
    expect(tools?.querySelector('button')).toBeNull()
    for (const tool of ['Read', 'Write', 'Bash', 'Glob', 'Python']) {
      expect(tools?.textContent).toContain(tool)
    }
    expect(document.body.querySelector('[data-testid="skill-examples-matlab"]')).toBeNull()
  })

  it('uses the English Skill description in an English UI', async () => {
    await i18next.changeLanguage('en')

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openPackageForSkill('literature-review')

    const cardDescription = container.querySelector<HTMLElement>(
      '[data-testid="skill-card-description-literature-review"]'
    )
    expect(cardDescription?.textContent).toContain(
      'Find, verify, and synthesize scientific literature'
    )

    await openSkillDetails('literature-review')
    const detailsDescription = document.body.querySelector<HTMLElement>(
      '[data-testid="skill-description-literature-review"]'
    )
    expect(detailsDescription?.textContent).toContain(
      'Find, verify, and synthesize scientific literature'
    )
  })

  it('falls back to the catalog description when English copy is absent', async () => {
    await i18next.changeLanguage('en')

    await act(async () => root.render(<SomaResourcePage kind="skills" />))
    await act(async () => undefined)
    await openMarketplaceSkillDetails('reproducibility-check')

    const description = document.body.querySelector<HTMLElement>(
      '[data-testid="skill-description-reproducibility-check"]'
    )
    expect(description?.textContent).toContain('在隔离副本中')
  })
})
