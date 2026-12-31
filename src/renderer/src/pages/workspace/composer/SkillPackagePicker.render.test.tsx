// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SkillView } from '../../../../../shared/settings'
import { useSomaNavigationStore } from '@/pages/soma/soma-navigation-store'
import {
  SOMA_CLOUD_MARKETPLACE_SKILLS,
  SOMA_SKILL_GROUPS
} from '@/pages/soma/soma-skill-group-catalog'
import { useSomaResourceSearchIntentStore } from '@/pages/soma/soma-resource-search-intent'
import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import {
  resetSomaMarketplaceForTests,
  useSomaMarketplaceStore
} from '@/stores/soma-marketplace-store'
import { resetSomaSkillInstallStoreForTests } from '@/stores/soma-skill-install-store'

import { SkillPackagePicker } from './SkillPackagePicker'

let container: HTMLDivElement
let root: Root
const loadSkills = useSettingsStore.getState().loadSkills
const firstGroup = SOMA_SKILL_GROUPS[0]
const firstSkillId = firstGroup.skillIds[0]
const cloudSkillId = '05-single-cell-virtual-cell-b04-t04'
const cloudSkillGroup = SOMA_SKILL_GROUPS.find((group) =>
  (group.skillIds as readonly string[]).includes(cloudSkillId)
)!
const installedGroup = SOMA_SKILL_GROUPS.find((group) =>
  (group.skillIds as readonly string[]).includes('reproducibility-check')
)!
const structureGroup = SOMA_SKILL_GROUPS.find((group) =>
  (group.skillIds as readonly string[]).includes('alphafold2')
)!

const options = (): HTMLElement[] =>
  Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))

const groupRow = (id: string): HTMLElement | null =>
  document.body.querySelector<HTMLElement>(`[data-testid="skill-package-row-${id}"]`)

const skillRow = (id: string): HTMLElement | null =>
  document.body.querySelector<HTMLElement>(`[data-testid="skill-package-skill-${id}"]`)

const pressKey = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init
  })
  act(() => {
    document.dispatchEvent(event)
  })
  return event
}

const seedInstalled = (ids: readonly string[], overrides: Record<string, boolean> = {}): void => {
  useSettingsStore.setState({
    ...createInitialSettingsState(),
    loadSkills,
    skillsLoaded: true,
    skills: ids.map((id) => ({
      id,
      name: id,
      displayName: id,
      description: `Installed ${id}`,
      source: 'featured' as const,
      updatedAt: '2026-11-04T00:00:00.000Z',
      enabled: overrides[id] ?? true
    }))
  })
}

const renderPicker = (
  props: Partial<React.ComponentProps<typeof SkillPackagePicker>> = {}
): void => {
  root.render(
    <SkillPackagePicker
      searchValue=""
      onSearchValueChange={vi.fn()}
      onSelect={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />
  )
}

beforeEach(() => {
  resetSomaMarketplaceForTests()
  resetSomaSkillInstallStoreForTests()
  useNavigationStore.setState({ goHome: vi.fn() })
  useSomaNavigationStore.setState({ page: 'projects' })
  useSettingsStore.setState({
    ...createInitialSettingsState(),
    loadSkills,
    skills: [],
    skillsLoaded: true
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
  resetSomaSkillInstallStoreForTests()
  delete (window as unknown as { api?: unknown }).api
  vi.restoreAllMocks()
  resetSomaMarketplaceForTests()
})

describe('SkillPackagePicker', () => {
  it('lists every research group', () => {
    act(() => renderPicker())

    expect(options()).toHaveLength(SOMA_SKILL_GROUPS.length)
    expect(groupRow(firstGroup.id)).not.toBeNull()
    expect(document.body.textContent).toContain(firstGroup.name)
    expect(document.body.textContent).toContain(firstGroup.category)
  })

  it('opens a group, lists its Skills, and returns to the group list', () => {
    act(() => renderPicker())
    act(() => groupRow(firstGroup.id)?.click())

    expect(document.body.querySelector('[data-testid="skill-package-back"]')).not.toBeNull()
    expect(options()).toHaveLength(firstGroup.skillIds.length)
    expect(document.body.textContent).toContain(firstGroup.name)
    expect(skillRow(firstSkillId)).not.toBeNull()

    act(() =>
      document.body.querySelector<HTMLElement>('[data-testid="skill-package-back"]')?.click()
    )
    expect(options()).toHaveLength(SOMA_SKILL_GROUPS.length)
  })

  it('shows installed, not-installed, disabled, and already-selected states', () => {
    const installedId = 'reproducibility-check'
    const disabledId = 'public-omics-study-design-report'
    const availableId = 'exploratory-data-analysis'
    seedInstalled([installedId, disabledId], { [disabledId]: false })

    act(() => renderPicker({ selectedSkillIds: [installedId] }))
    act(() => groupRow(installedGroup.id)?.click())

    expect(skillRow(installedId)?.textContent).toContain('Selected')
    expect(skillRow(disabledId)?.textContent).toContain('Disabled')
    expect(skillRow(availableId)?.textContent).toContain('Not installed')
  })

  it('opens a disabled Skill in the Skills library instead of inserting it', () => {
    const disabledId = 'public-omics-study-design-report'
    const onSelect = vi.fn()
    const onClose = vi.fn()
    seedInstalled([disabledId], { [disabledId]: false })

    act(() => renderPicker({ onSelect, onClose }))
    act(() => groupRow(installedGroup.id)?.click())
    act(() => skillRow(disabledId)?.click())

    expect(onSelect).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
    expect(useSomaNavigationStore.getState().page).toBe('skills')
    expect(useNavigationStore.getState().goHome).toHaveBeenCalledWith('user')
    expect(useSomaResourceSearchIntentStore.getState().intent?.detailsKey).toBe(
      `installed:${disabledId}`
    )
  })

  it('shows an installed but unavailable Skill as unavailable and does not offer a reinstall', () => {
    const unavailableId = 'reproducibility-check'
    const listSkillMarketplace = vi.fn()
    window.api = {
      settings: { listSkillMarketplace }
    } as unknown as typeof window.api
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      loadSkills,
      skillsLoaded: true,
      skills: [
        {
          id: unavailableId,
          name: unavailableId,
          displayName: unavailableId,
          description: 'Installed but excluded by identity checks',
          source: 'featured',
          updatedAt: '2026-11-04T00:00:00.000Z',
          enabled: true,
          available: false,
          availability: 'identity-conflict'
        }
      ]
    })

    act(() => renderPicker())
    act(() => groupRow(installedGroup.id)?.click())

    expect(skillRow(unavailableId)?.textContent).toContain('Unavailable')
    expect(skillRow(unavailableId)?.textContent).not.toContain('Not installed')
    const callsBeforeClick = listSkillMarketplace.mock.calls.length
    act(() => skillRow(unavailableId)?.click())
    expect(listSkillMarketplace).toHaveBeenCalledTimes(callsBeforeClick)
  })

  it('marks an on-demand Skill unavailable when a settled catalog omits it', () => {
    const omittedId = 'alphafold2'
    const listSkillMarketplace = vi.fn()
    window.api = {
      settings: { listSkillMarketplace }
    } as unknown as typeof window.api
    useSomaMarketplaceStore.setState({
      entries: SOMA_CLOUD_MARKETPLACE_SKILLS.map((skill) => ({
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
      })),
      loaded: true,
      error: false,
      refreshing: false,
      revalidate: false
    })

    act(() => renderPicker())
    act(() => groupRow(structureGroup.id)?.click())

    expect(skillRow(omittedId)?.textContent).toContain('Unavailable')
    const callsBeforeClick = listSkillMarketplace.mock.calls.length
    act(() => skillRow(omittedId)?.click())
    expect(listSkillMarketplace).toHaveBeenCalledTimes(callsBeforeClick)
  })

  it('inserts an installed Skill through the normal Skill chip callback', () => {
    const onSelect = vi.fn()
    seedInstalled([firstSkillId])

    act(() => renderPicker({ onSelect }))
    act(() => groupRow(firstGroup.id)?.click())
    act(() => skillRow(firstSkillId)?.click())

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: firstSkillId }))
  })

  it('installs a bundled Skill on selection and inserts the refreshed copy', async () => {
    const bundledSkillId = 'alphafold2'
    const bundledGroup = SOMA_SKILL_GROUPS.find((group) =>
      (group.skillIds as readonly string[]).includes(bundledSkillId)
    )!
    const onSelect = vi.fn()
    const installBundledSkill = vi.fn().mockResolvedValue({
      status: 'imported',
      id: `imported-${bundledSkillId}`,
      skills: [
        {
          id: `imported-${bundledSkillId}`,
          name: bundledSkillId,
          displayName: bundledSkillId,
          description: 'Installed now',
          source: 'imported',
          updatedAt: '2026-11-04T00:00:00.000Z',
          enabled: true
        }
      ]
    })
    const listSkillMarketplace = vi.fn()
    const installSkillMarketplace = vi.fn()
    const refreshed: SkillView = {
      id: `imported-${bundledSkillId}`,
      name: bundledSkillId,
      displayName: bundledSkillId,
      description: 'Installed now',
      source: 'imported',
      updatedAt: '2026-11-04T00:00:00.000Z',
      enabled: true
    }
    const loadRefreshedSkills = vi.fn(async () => {
      useSettingsStore.setState({ skills: [refreshed], skillsLoaded: true })
    })
    window.api = {
      settings: { installBundledSkill, listSkillMarketplace, installSkillMarketplace }
    } as unknown as typeof window.api
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      loadSkills: loadRefreshedSkills,
      skills: [],
      skillsLoaded: true
    })

    act(() => renderPicker({ onSelect }))
    act(() => groupRow(bundledGroup.id)?.click())
    await act(async () => skillRow(bundledSkillId)?.click())

    expect(installBundledSkill).toHaveBeenCalledWith(bundledSkillId)
    expect(installSkillMarketplace).not.toHaveBeenCalled()
    expect(loadRefreshedSkills).toHaveBeenCalledWith(true)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: refreshed.id }))
  })

  it('installs an uninstalled cloud Skill on selection and inserts it', async () => {
    const onSelect = vi.fn()
    const installBundledSkill = vi.fn()
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'snapshot-1',
        entries: [{ id: cloudSkillId, version: '1.0.0' }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: `imported-${cloudSkillId}`, version: '1.0.0' }
    })
    const refreshed: SkillView = {
      id: `imported-${cloudSkillId}`,
      name: cloudSkillId,
      displayName: '单细胞类型注释与参考映射',
      description: 'Installed from the cloud catalog',
      source: 'imported',
      updatedAt: '2026-11-04T00:00:00.000Z',
      enabled: true
    }
    const loadRefreshedSkills = vi.fn(async () => {
      useSettingsStore.setState({ skills: [refreshed], skillsLoaded: true })
    })
    window.api = {
      settings: { installBundledSkill, listSkillMarketplace, installSkillMarketplace }
    } as unknown as typeof window.api
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      loadSkills: loadRefreshedSkills,
      skills: [],
      skillsLoaded: true
    })

    act(() => renderPicker({ onSelect }))
    act(() => groupRow(cloudSkillGroup.id)?.click())
    await act(async () => skillRow(cloudSkillId)?.click())

    expect(installBundledSkill).not.toHaveBeenCalled()
    expect(listSkillMarketplace).toHaveBeenCalled()
    expect(installSkillMarketplace).toHaveBeenCalledWith({
      id: cloudSkillId,
      snapshotId: 'snapshot-1',
      expectedVersion: null
    })
    expect(loadRefreshedSkills).toHaveBeenCalledWith(true)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: refreshed.id }))
  })

  it('keeps a committed cloud install usable when the catalog refresh fails', async () => {
    const onSelect = vi.fn()
    const installBundledSkill = vi.fn()
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId: 'snapshot-1',
        entries: [{ id: cloudSkillId, version: '1.0.0' }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: `imported-${cloudSkillId}`, version: '1.0.0' }
    })
    const loadSkills = vi.fn().mockRejectedValue(new Error('catalog refresh failed'))

    window.api = {
      settings: { installBundledSkill, listSkillMarketplace, installSkillMarketplace }
    } as unknown as typeof window.api
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      loadSkills,
      skills: [],
      skillsLoaded: true
    })

    act(() => renderPicker({ onSelect }))
    act(() => groupRow(cloudSkillGroup.id)?.click())
    await act(async () => skillRow(cloudSkillId)?.click())

    expect(installSkillMarketplace).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(onSelect).toHaveBeenCalledOnce())
    expect(document.body.textContent).not.toContain('Could not install this Skill')
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: `imported-${cloudSkillId}` })
    )
  })

  it('searches every grouped Skill, including ones that are not installed', () => {
    act(() => renderPicker({ searchValue: 'CellTypist' }))

    expect(skillRow(cloudSkillId)).not.toBeNull()
    expect(document.body.textContent).toContain(cloudSkillGroup.name)
  })

  it('searches installed Skills and groups the results by research group', () => {
    const onSelect = vi.fn()
    seedInstalled(['alphafold2'])

    act(() => renderPicker({ searchValue: 'alphafold2', onSelect }))

    expect(skillRow('alphafold2')).not.toBeNull()
    expect(document.body.textContent).toContain(structureGroup.name)

    act(() => skillRow('alphafold2')?.click())
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'alphafold2' }))
  })

  it('matches Skill IDs when the user types spaces instead of hyphens', () => {
    act(() => renderPicker({ searchValue: 'Literature review' }))

    expect(skillRow('literature-review')).not.toBeNull()
  })

  it('limits groups and Skills to a Specialist allowed-Skill scope', () => {
    const allowedId = firstSkillId
    seedInstalled([allowedId])
    act(() => renderPicker({ allowedSkillIds: [allowedId] }))

    expect(options()).toHaveLength(1)
    expect(groupRow(firstGroup.id)?.textContent).toContain(
      `1 of ${firstGroup.skillIds.length} installed`
    )
    act(() => groupRow(firstGroup.id)?.click())
    expect(options()).toHaveLength(1)
    expect(skillRow(allowedId)).not.toBeNull()
    expect(document.body.textContent).toContain(`1/${firstGroup.skillIds.length}`)
  })

  it('navigates groups with the arrow keys and steps back with Escape', () => {
    const onClose = vi.fn()
    act(() => renderPicker({ onClose }))

    expect(options()[0]?.getAttribute('aria-selected')).toBe('true')
    pressKey('ArrowDown')
    expect(options()[1]?.getAttribute('aria-selected')).toBe('true')

    pressKey('Enter')
    expect(document.body.querySelector('[data-testid="skill-package-back"]')).not.toBeNull()
    expect(document.body.textContent).toContain(SOMA_SKILL_GROUPS[1].name)

    pressKey('Escape')
    expect(document.body.querySelector('[data-testid="skill-package-back"]')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('opens the Skills page from the footer and closes with the mouse', () => {
    const onClose = vi.fn()
    act(() => renderPicker({ onClose }))

    expect(document.body.textContent).not.toContain('Enter / Tab')
    expect(document.body.textContent).not.toContain('↑↓')
    expect(document.body.textContent).not.toContain('Esc')

    act(() =>
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="skill-package-open-marketplace"]')
        ?.click()
    )
    expect(useSomaNavigationStore.getState().page).toBe('skills')
    expect(useNavigationStore.getState().goHome).toHaveBeenCalledWith('user')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes with the mouse', () => {
    const onClose = vi.fn()
    act(() => renderPicker({ onClose }))

    act(() =>
      document.body.querySelector<HTMLButtonElement>('[data-testid="skill-package-close"]')?.click()
    )
    expect(onClose).toHaveBeenCalledTimes(1)

    act(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
