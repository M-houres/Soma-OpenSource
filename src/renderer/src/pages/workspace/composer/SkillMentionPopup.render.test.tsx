// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SkillMentionPopup } from './SkillMentionPopup'
import { countBrowsableOfficialSkills } from '@/pages/soma/resource-catalog'
import { SOMA_DISCOVERABLE_MARKETPLACE_SKILLS } from '@/pages/soma/soma-marketplace-catalog'
import { resetSomaMarketplaceForTests } from '@/stores/soma-marketplace-store'
import { useSomaNavigationStore } from '@/pages/soma/soma-navigation-store'
import { useNavigationStore } from '@/stores/navigation-store'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'

let container: HTMLDivElement
let root: Root
const loadSkills = useSettingsStore.getState().loadSkills

const seedSkills = [
  {
    id: 'lit',
    name: 'Literature Review',
    displayName: 'Literature Review',
    description: 'Find, verify, and synthesize scientific papers',
    source: 'featured' as const,
    updatedAt: '2026-07-08T00:00:00.000Z',
    enabled: true
  },
  {
    id: 'mpnn',
    name: 'ProteinMPNN',
    displayName: 'ProteinMPNN',
    description: 'Inverse-fold a protein backbone into sequence',
    source: 'personal' as const,
    updatedAt: '2026-07-08T00:00:00.000Z',
    enabled: true
  },
  {
    id: 'imp',
    name: 'Imported Helper',
    displayName: 'Imported Helper',
    description: 'A literature-adjacent skill from GitHub',
    source: 'imported' as const,
    updatedAt: '2026-07-08T00:00:00.000Z',
    enabled: false
  }
]

const catalogSkillIds = [
  'alphafold2',
  'boltz',
  'borzoi',
  'chai1',
  'compute-env-setup',
  'customize',
  'diffdock',
  'env-management',
  'fair-esm2',
  'esmfold2',
  'evo2',
  'figure-composer',
  'figure-style',
  'indication-dossier',
  'ligandmpnn',
  'literature-review',
  'openfold3',
  'paper-narrative',
  'proteinmpnn',
  'remote-compute-ssh',
  'scgpt',
  'scvi-tools',
  'solublempnn'
]

beforeEach(() => {
  resetSomaMarketplaceForTests()
  useSettingsStore.setState({
    ...createInitialSettingsState(),
    loadSkills,
    skills: seedSkills
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  resetSomaMarketplaceForTests()
  delete (window as unknown as { api?: unknown }).api
})

const options = (): HTMLElement[] =>
  Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))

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

describe('SkillMentionPopup', () => {
  it('offers the Windows WSL setup command after Skills using the same row treatment', async () => {
    const onSelectWslSetup = vi.fn()
    ;(window as unknown as { api: unknown }).api = {
      platform: 'win32',
      settings: {
        getWsl2BashPreviewStatus: vi.fn().mockResolvedValue({
          available: true,
          reason: 'available'
        })
      }
    }

    await act(async () => {
      root.render(
        <SkillMentionPopup
          query=""
          onSelect={vi.fn()}
          onSelectWslSetup={onSelectWslSetup}
          onClose={vi.fn()}
        />
      )
    })

    const command = document.body.querySelector<HTMLElement>(
      '[data-testid="product-command-setup-wsl"]'
    )
    expect(command?.textContent).toContain('/setup-wsl')
    expect(command?.textContent).not.toContain('Open-Science')
    expect(options().at(-1)).toBe(command)
    expect(command?.querySelector('svg')).not.toBeNull()
    act(() => command?.click())
    expect(onSelectWslSetup).toHaveBeenCalledOnce()
  })

  it.each(['darwin', 'linux'])('does not offer the WSL setup command on %s', async (platform) => {
    const getStatus = vi.fn().mockResolvedValue({
      available: false,
      reason: 'unsupported-platform'
    })
    ;(window as unknown as { api: unknown }).api = {
      platform,
      settings: {
        getWsl2BashPreviewStatus: getStatus
      }
    }

    await act(async () => {
      root.render(
        <SkillMentionPopup
          query="setup"
          onSelect={vi.fn()}
          onSelectWslSetup={vi.fn()}
          onClose={vi.fn()}
        />
      )
    })

    expect(document.body.querySelector('[data-testid="product-command-setup-wsl"]')).toBeNull()
    expect(getStatus).not.toHaveBeenCalled()
  })

  it('shows the exact Specialist scope and only Main-enabled Skills for Main', () => {
    act(() => {
      root.render(
        <SkillMentionPopup
          query=""
          allowedSkillIds={['lit']}
          onSelect={vi.fn()}
          onClose={vi.fn()}
        />
      )
    })
    expect(options()).toHaveLength(1)
    expect(options()[0]?.textContent).toContain('Literature Review')
    act(() => {
      root.render(<SkillMentionPopup query="" onSelect={vi.fn()} onClose={vi.fn()} />)
    })
    expect(options()).toHaveLength(2)
    expect(document.body.textContent).not.toContain('Imported Helper')
  })

  it('filters by name or description and renders name, path, and description', () => {
    act(() => {
      root.render(
        <SkillMentionPopup
          query="lit"
          allowedSkillIds={seedSkills.map((skill) => skill.id)}
          onSelect={vi.fn()}
          onClose={vi.fn()}
        />
      )
    })

    // "lit" matches "Literature Review" by name and "Imported Helper" by description, not ProteinMPNN.
    const rendered = options()
    expect(rendered).toHaveLength(2)
    const text = document.body.textContent ?? ''
    expect(text).toContain('Literature Review')
    expect(text).toContain('Imported Helper')
    expect(text).not.toContain('ProteinMPNN')

    // The catalog path and description are present without exposing the Skill source.
    expect(text).toContain('文献与证据综合')
    expect(text).toContain('Find, verify, and synthesize scientific papers')
    expect(text).not.toContain('Featured')
  })

  it('shows every installed Skill in Chinese and loads the catalog after the first 20', () => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      loadSkills,
      skills: catalogSkillIds.map((id) => ({
        id,
        name: id,
        displayName: id,
        description: 'Research method',
        source: 'featured' as const,
        updatedAt: '2026-10-19T00:00:00.000Z',
        enabled: true
      })),
      skillsLoaded: true
    })

    act(() => {
      root.render(<SkillMentionPopup query="" onSelect={vi.fn()} onClose={vi.fn()} />)
    })

    expect(options()).toHaveLength(20)
    for (const option of options()) {
      expect(option.textContent).toMatch(/[\u3400-\u9fff]/)
    }
    const loadMore = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="load-more-skills"]'
    )
    expect(loadMore?.textContent).toContain('20 / 23')
    act(() => loadMore?.click())
    expect(options()).toHaveLength(23)
  })

  it('omits Main-disabled Skills when the query is empty', () => {
    act(() => {
      root.render(<SkillMentionPopup query="" onSelect={vi.fn()} onClose={vi.fn()} />)
    })

    expect(options()).toHaveLength(2)
    const text = document.body.textContent ?? ''
    expect(text).toContain('Literature Review')
    expect(text).toContain('ProteinMPNN')
    expect(text).not.toContain('Imported Helper')
    expect(text).not.toContain('Featured')
    expect(text).not.toContain('Personal')
  })

  it('omits identity-conflicting Skills from Main and Specialist suggestions', () => {
    useSettingsStore.setState({
      skills: [
        {
          id: 'conflicting',
          name: 'Conflicting Skill',
          displayName: 'Conflicting Skill',
          description: 'Cannot be resolved by the runtime catalog',
          source: 'personal',
          updatedAt: '2026-09-02T00:00:00.000Z',
          enabled: true,
          available: false,
          availability: 'identity-conflict'
        }
      ]
    })

    act(() => {
      root.render(
        <SkillMentionPopup
          query=""
          allowedSkillIds={['conflicting']}
          onSelect={vi.fn()}
          onClose={vi.fn()}
        />
      )
    })

    expect(options()).toHaveLength(0)
  })

  it('keeps the shortcut footer outside the scrollable skill list', () => {
    act(() => {
      root.render(<SkillMentionPopup query="" onSelect={vi.fn()} onClose={vi.fn()} />)
    })

    const listbox = document.body.querySelector<HTMLElement>('[role="listbox"]')!
    const popup = listbox.parentElement!
    const footer = popup.lastElementChild as HTMLElement

    expect([...popup.classList]).toEqual(expect.arrayContaining(['flex', 'flex-col']))
    expect([...listbox.classList]).toEqual(expect.arrayContaining(['min-h-0', 'flex-1']))
    expect(footer.classList).toContain('shrink-0')
  })

  it('moves aria-selected with ArrowDown/ArrowUp and wraps', () => {
    act(() => {
      root.render(
        <SkillMentionPopup
          query=""
          allowedSkillIds={seedSkills.map((skill) => skill.id)}
          onSelect={vi.fn()}
          onClose={vi.fn()}
        />
      )
    })

    const selectedIndex = (): number =>
      options().findIndex((option) => option.getAttribute('aria-selected') === 'true')

    // Starts on the first option.
    expect(selectedIndex()).toBe(0)

    pressKey('ArrowDown')
    expect(selectedIndex()).toBe(1)

    pressKey('ArrowDown')
    expect(selectedIndex()).toBe(2)

    // Wraps forward past the end.
    pressKey('ArrowDown')
    expect(selectedIndex()).toBe(0)

    // Wraps backward before the start.
    pressKey('ArrowUp')
    expect(selectedIndex()).toBe(2)
  })

  it('selects the active skill on Enter', () => {
    const onSelect = vi.fn()
    act(() => {
      root.render(
        <SkillMentionPopup
          query=""
          allowedSkillIds={seedSkills.map((skill) => skill.id)}
          onSelect={onSelect}
          onClose={vi.fn()}
        />
      )
    })

    pressKey('ArrowDown')
    pressKey('Enter')

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'mpnn' }))
  })

  it('selects the active skill on plain Tab but preserves Shift+Tab navigation', () => {
    const onSelect = vi.fn()
    act(() => {
      root.render(<SkillMentionPopup query="" onSelect={onSelect} onClose={vi.fn()} />)
    })

    pressKey('ArrowDown')
    const tabEvent = pressKey('Tab')
    const shiftTabEvent = pressKey('Tab', { shiftKey: true })

    expect(tabEvent.defaultPrevented).toBe(true)
    expect(shiftTabEvent.defaultPrevented).toBe(false)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'mpnn' }))
    expect(document.body.textContent).not.toContain('Enter / Tab select')
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    act(() => {
      root.render(<SkillMentionPopup query="" onSelect={vi.fn()} onClose={onClose} />)
    })

    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('selects a skill on click and sets it active on hover', () => {
    const onSelect = vi.fn()
    act(() => {
      root.render(
        <SkillMentionPopup
          query=""
          allowedSkillIds={seedSkills.map((skill) => skill.id)}
          onSelect={onSelect}
          onClose={vi.fn()}
        />
      )
    })

    const third = options()[2]
    act(() => {
      // React synthesizes onMouseEnter from mouseover events at the root.
      third.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(third.getAttribute('aria-selected')).toBe('true')

    act(() => third.click())
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'imp' }))
  })

  it('ranks a name match above a description-only match', () => {
    act(() => {
      root.render(
        <SkillMentionPopup
          query="literature"
          allowedSkillIds={seedSkills.map((skill) => skill.id)}
          onSelect={vi.fn()}
          onClose={vi.fn()}
        />
      )
    })

    // "literature" hits Literature Review by name and Imported Helper only by description.
    const rendered = options()
    expect(rendered).toHaveLength(2)
    expect(rendered[0].textContent).toContain('Literature Review')
    expect(rendered[1].textContent).toContain('Imported Helper')
  })

  it('matches a fuzzy subsequence that a plain substring would miss', () => {
    act(() => {
      root.render(<SkillMentionPopup query="pmpnn" onSelect={vi.fn()} onClose={vi.fn()} />)
    })

    // "pmpnn" is not a substring of "ProteinMPNN" but is an ordered subsequence of it.
    const rendered = options()
    expect(rendered).toHaveLength(1)
    expect(rendered[0].textContent).toContain('ProteinMPNN')
  })

  it('highlights the matched characters in the name', () => {
    act(() => {
      root.render(<SkillMentionPopup query="lit" onSelect={vi.fn()} onClose={vi.fn()} />)
    })

    // The name match renders the matched run inside a <mark>; description-only matches do not.
    const marks = Array.from(document.body.querySelectorAll('mark'))
    expect(marks).toHaveLength(1)
    expect(marks[0].textContent?.toLowerCase()).toBe('lit')
  })

  it('opens the unified in-product Skill catalog without treating it as installed', async () => {
    const goHome = vi.fn()
    const onClose = vi.fn()
    useNavigationStore.setState({ goHome })
    useSomaNavigationStore.setState({ page: 'projects' })

    await act(async () => {
      root.render(<SkillMentionPopup query="" onSelect={vi.fn()} onClose={onClose} />)
    })

    const marketplace = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="skill-picker-open-marketplace"]'
    )
    const expectedCatalogTotal = countBrowsableOfficialSkills(
      seedSkills,
      SOMA_DISCOVERABLE_MARKETPLACE_SKILLS
    )
    expect(marketplace).not.toBeNull()
    expect(marketplace?.textContent).toContain('Browse all skills')
    expect(marketplace?.textContent).toContain(String(expectedCatalogTotal))
    expect(expectedCatalogTotal).toBeGreaterThan(seedSkills.length)

    await act(async () => marketplace?.click())
    expect(useSomaNavigationStore.getState().page).toBe('skills')
    expect(goHome).toHaveBeenCalledWith('user')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('uses the live signed catalog when reporting marketplace matches', async () => {
    const remoteId = 'newly-published-picker-skill'
    ;(window as unknown as { api: unknown }).api = {
      settings: {
        listSkillMarketplace: vi.fn().mockResolvedValue({
          ok: true,
          value: {
            snapshotId: 'a'.repeat(64),
            revision: 'b'.repeat(64),
            entries: [
              {
                id: remoteId,
                displayName: '新发布选择器技能',
                summary: '无需更新桌面版本即可发现的科研技能。',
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
            ]
          }
        })
      }
    }

    await act(async () => {
      root.render(<SkillMentionPopup query={remoteId} onSelect={vi.fn()} onClose={vi.fn()} />)
      await Promise.resolve()
      await Promise.resolve()
    })

    const marketplace = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="skill-picker-open-marketplace"]'
    )
    expect(marketplace?.textContent).toContain('1 · Browse all skills')
  })

  it('uses live presentation for an installed skill published after this desktop build', async () => {
    const remoteId = 'newly-installed-picker-skill'
    useSettingsStore.setState((state) => ({
      skills: [
        ...state.skills,
        {
          id: `imported-${remoteId}`,
          name: remoteId,
          displayName: remoteId,
          description: 'Raw English fallback',
          source: 'featured' as const,
          updatedAt: '2026-10-20T00:00:00.000Z',
          enabled: true
        }
      ]
    }))
    ;(window as unknown as { api: unknown }).api = {
      settings: {
        listSkillMarketplace: vi.fn().mockResolvedValue({
          ok: true,
          value: {
            snapshotId: 'a'.repeat(64),
            revision: 'b'.repeat(64),
            entries: [
              {
                id: remoteId,
                displayName: '新发布已安装技能',
                summary: '远程签名目录提供的中文科研说明。',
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
            ]
          }
        })
      }
    }

    await act(async () => {
      root.render(<SkillMentionPopup query={remoteId} onSelect={vi.fn()} onClose={vi.fn()} />)
      await Promise.resolve()
      await Promise.resolve()
    })

    const option = options()[0]
    expect(option?.textContent).toContain('新发布已安装技能')
    expect(option?.textContent).toContain('远程签名目录提供的中文科研说明。')
  })
})

describe('SkillMentionPopup catalog feedback', () => {
  const renderPopup = (): void => {
    act(() => root.render(<SkillMentionPopup query="" onSelect={vi.fn()} onClose={vi.fn()} />))
  }

  it('shows loading until the first catalog request settles', async () => {
    useSettingsStore.setState({ skills: [], skillsLoaded: false })
    let resolve!: () => void
    vi.spyOn(useSettingsStore.getState(), 'loadSkills').mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          resolve = done
        })
    )
    renderPopup()
    expect(document.body.textContent).toContain('Loading skills…')
    expect(document.body.textContent).not.toContain('navigate')
    await act(async () => {
      useSettingsStore.setState({ skills: [], skillsLoaded: true })
      resolve()
    })
    expect(document.body.textContent).toContain('No skills available')
  })

  it('shows a failed catalog request and retries successfully', async () => {
    useSettingsStore.setState({ skills: [], skillsLoaded: false })
    const load = vi
      .spyOn(useSettingsStore.getState(), 'loadSkills')
      .mockRejectedValueOnce(new Error('catalog unavailable'))
      .mockImplementationOnce(async () => {
        useSettingsStore.setState({ skills: seedSkills, skillsLoaded: true })
      })
    renderPopup()
    await act(async () => {
      await Promise.resolve()
    })
    expect(document.body.textContent).toContain('Could not load skills')
    const retry = Array.from(document.body.querySelectorAll('button')).find(
      (button) => button.textContent === 'Retry'
    )
    expect(retry).toBeDefined()
    await act(async () => retry!.click())
    expect(load).toHaveBeenCalledTimes(2)
    expect(options()).toHaveLength(2)
    expect(document.body.textContent).not.toContain('Could not load skills')
  })

  it('explains when every catalog skill is unavailable', () => {
    useSettingsStore.setState({
      skills: seedSkills.map((skill) => ({ ...skill, available: false })),
      skillsLoaded: true
    })
    renderPopup()
    expect(options()).toHaveLength(0)
    expect(document.body.textContent).toContain('No skills available')
    expect(document.body.textContent).not.toContain('navigate')
  })
})
