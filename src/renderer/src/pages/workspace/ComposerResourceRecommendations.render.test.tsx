// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import {
  canonicalSomaSkillId,
  presentConnectorName,
  presentSkillName,
  SOMA_BUNDLED_SKILLS
} from '@/pages/soma/resource-catalog'
import { SOMA_CLOUD_SKILLS } from '@/pages/soma/soma-cloud-skills.generated'
import {
  resetSomaMarketplaceForTests,
  useSomaMarketplaceStore
} from '@/stores/soma-marketplace-store'
import { resetSomaSkillInstallStoreForTests } from '@/stores/soma-skill-install-store'
import { useSettingsStore } from '@/stores/settings-store'
import type { ConnectorView, SkillView } from '../../../../shared/settings'

import { ComposerResourceRecommendations } from './ComposerResourceRecommendations'

const skill = (id: string): SkillView => ({
  id,
  name: id,
  displayName: id,
  description: '',
  source: 'featured',
  updatedAt: '2026-01-01T00:00:00.000Z',
  enabled: true
})

const connector = (id: string): ConnectorView => ({
  id,
  name: id,
  displayName: id,
  description: '',
  sources: [id],
  requiresNcbi: false,
  enabled: true,
  autoAllow: false,
  group: 'featured'
})

let container: HTMLDivElement
let root: Root

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  await i18next.changeLanguage('en')
  resetSomaMarketplaceForTests()
  resetSomaSkillInstallStoreForTests()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  resetSomaMarketplaceForTests()
  resetSomaSkillInstallStoreForTests()
  delete (window as unknown as { api?: unknown }).api
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ComposerResourceRecommendations', () => {
  it('uses the live signed catalog name for a newly installed Skill', () => {
    const remoteId = 'remote-single-cell-analysis'
    const installed = {
      ...skill(`imported-${remoteId}`),
      name: remoteId,
      displayName: 'Remote single-cell analysis',
      description: 'Raw package description'
    }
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
    const onAddSkill = vi.fn()

    act(() => {
      root.render(
        <ComposerResourceRecommendations
          question="请使用单细胞批次效应校正处理这批数据"
          skills={[installed]}
          connectors={[]}
          selectedSkillIds={[]}
          onAddSkill={onAddSkill}
          onOpenConnector={vi.fn()}
        />
      )
    })

    const button = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add suggested skill 单细胞批次效应校正"]'
    )
    expect(button).not.toBeNull()
    expect(button?.textContent).toContain('单细胞批次效应校正')
    expect(button?.textContent).not.toContain('Remote single-cell analysis')
    act(() => button?.click())
    expect(onAddSkill).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: '单细胞批次效应校正' })
    )
  })

  it('adds a suggested Skill only after the user selects it', () => {
    const onAddSkill = vi.fn()
    const scvi = skill('scvi-tools')

    act(() => {
      root.render(
        <ComposerResourceRecommendations
          question="请分析单细胞数据的批次效应并做降维"
          skills={[scvi, skill('literature-review')]}
          connectors={[]}
          selectedSkillIds={[]}
          onAddSkill={onAddSkill}
          onOpenConnector={vi.fn()}
        />
      )
    })

    const button = container.querySelector<HTMLButtonElement>(
      `button[aria-label="Add suggested skill ${presentSkillName(scvi)}"]`
    )
    expect(button).not.toBeNull()
    act(() => button?.click())
    expect(onAddSkill).toHaveBeenCalledWith(scvi)
  })

  it('does not suggest an installed Skill the runtime marked unavailable', () => {
    const scvi = { ...skill('scvi-tools'), available: false }

    act(() => {
      root.render(
        <ComposerResourceRecommendations
          question="请分析单细胞数据的批次效应并做降维"
          skills={[scvi]}
          connectors={[]}
          selectedSkillIds={[]}
          onAddSkill={vi.fn()}
          onOpenConnector={vi.fn()}
        />
      )
    })

    expect(container.querySelector('[data-testid="composer-resource-recommendations"]')).toBeNull()
  })

  it('opens the matching data source for review and shows its configured state', () => {
    const onOpenConnector = vi.fn()
    const pubmed = connector('pubmed')

    act(() => {
      root.render(
        <ComposerResourceRecommendations
          question="请检索 PubMed 上关于肥胖与糖尿病风险的文献"
          skills={[]}
          connectors={[pubmed]}
          selectedSkillIds={[]}
          onAddSkill={vi.fn()}
          onOpenConnector={onOpenConnector}
        />
      )
    })

    const button = container.querySelector<HTMLButtonElement>(
      `button[aria-label="Review suggested data source ${presentConnectorName(pubmed)}"]`
    )
    expect(button).not.toBeNull()
    expect(button?.textContent).toContain('Ready')
    act(() => button?.click())
    expect(onOpenConnector).toHaveBeenCalledWith(pubmed)
  })

  it('hides recommendations for short questions, selected Skills, or a locked composer', () => {
    const scvi = skill('scvi-tools')

    act(() => {
      root.render(
        <ComposerResourceRecommendations
          question="单细胞"
          skills={[scvi]}
          connectors={[]}
          selectedSkillIds={[]}
          onAddSkill={vi.fn()}
          onOpenConnector={vi.fn()}
        />
      )
    })
    expect(container.querySelector('[data-testid="composer-resource-recommendations"]')).toBeNull()

    act(() => {
      root.render(
        <ComposerResourceRecommendations
          question="请分析单细胞数据的批次效应并做降维"
          skills={[scvi]}
          connectors={[]}
          selectedSkillIds={[scvi.id]}
          onAddSkill={vi.fn()}
          onOpenConnector={vi.fn()}
        />
      )
    })
    expect(container.querySelector('[data-testid="composer-resource-recommendations"]')).toBeNull()

    act(() => {
      root.render(
        <ComposerResourceRecommendations
          question="请分析单细胞数据的批次效应并做降维"
          skills={[scvi]}
          connectors={[]}
          selectedSkillIds={[]}
          disabled
          onAddSkill={vi.fn()}
          onOpenConnector={vi.fn()}
        />
      )
    })
    expect(container.querySelector('[data-testid="composer-resource-recommendations"]')).toBeNull()
  })

  it('does not silently install a strongly matched remote Skill after typing settles', async () => {
    vi.useFakeTimers()
    const remoteId = 'remote-single-cell-analysis'
    const snapshotId = 'a'.repeat(64)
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
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId,
        revision: 'b'.repeat(64),
        entries: [{ id: remoteId, version: '1.0.0' }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: `imported-${remoteId}`, status: 'imported', version: '1.0.0' }
    })
    const installedSkill: SkillView = {
      ...skill(`imported-${remoteId}`),
      name: remoteId,
      displayName: '单细胞批次效应校正',
      description: '用于单细胞转录组批次效应校正与降维分析。'
    }
    const loadSkills = vi.fn(async () => {
      useSettingsStore.setState((state) => ({
        skills: [...state.skills, installedSkill],
        skillsLoaded: true
      }))
    })
    window.api = {
      settings: {
        installBundledSkill: vi.fn(),
        listSkillMarketplace,
        installSkillMarketplace
      }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })
    const onAddSkill = vi.fn()

    await act(async () => {
      root.render(
        <ComposerResourceRecommendations
          question="请使用单细胞批次效应校正处理这批数据"
          skills={[]}
          connectors={[]}
          selectedSkillIds={[]}
          onAddSkill={onAddSkill}
          onOpenConnector={vi.fn()}
        />
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(listSkillMarketplace).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(899)
    })
    expect(installSkillMarketplace).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })

    expect(listSkillMarketplace).not.toHaveBeenCalled()
    expect(installSkillMarketplace).not.toHaveBeenCalled()
    expect(onAddSkill).not.toHaveBeenCalled()
  })

  it('retries a failed Marketplace install without asking for confirmation twice', async () => {
    const remoteId = 'remote-single-cell-analysis'
    const snapshotId = 'a'.repeat(64)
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
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId,
        revision: 'b'.repeat(64),
        entries: [{ id: remoteId, version: '1.0.0' }]
      }
    })
    const installSkillMarketplace = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({
        ok: true,
        value: { id: `imported-${remoteId}`, status: 'imported', version: '1.0.0' }
      })
    const installedSkill: SkillView = {
      ...skill(`imported-${remoteId}`),
      name: remoteId,
      displayName: '单细胞批次效应校正',
      description: '用于单细胞转录组批次效应校正与降维分析。'
    }
    const loadSkills = vi.fn(async () => {
      useSettingsStore.setState((state) => ({
        skills: [...state.skills, installedSkill],
        skillsLoaded: true
      }))
    })
    window.api = {
      settings: {
        installBundledSkill: vi.fn(),
        listSkillMarketplace,
        installSkillMarketplace
      }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })
    const onAddSkill = vi.fn()

    await act(async () => {
      root.render(
        <ComposerResourceRecommendations
          question="请使用单细胞批次效应校正处理这批数据"
          skills={[]}
          connectors={[]}
          selectedSkillIds={[]}
          onAddSkill={onAddSkill}
          onOpenConnector={vi.fn()}
        />
      )
      await Promise.resolve()
    })

    const suggestion = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add suggested skill 单细胞批次效应校正"]'
    )
    expect(suggestion).not.toBeNull()
    await act(async () => suggestion?.click())
    const confirm = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="skill-install-confirm"]'
    )
    expect(confirm).not.toBeNull()
    await act(async () => confirm?.click())
    await act(async () => undefined)

    expect(installSkillMarketplace).toHaveBeenCalledTimes(1)
    expect(onAddSkill).not.toHaveBeenCalled()
    const retry = container.querySelector<HTMLButtonElement>(
      '[data-testid="composer-skill-preparation-retry"]'
    )
    expect(retry).not.toBeNull()
    await act(async () => retry?.click())
    await act(async () => undefined)

    expect(installSkillMarketplace).toHaveBeenCalledTimes(2)
    expect(document.body.querySelector('[data-testid="soma-skill-install-confirm"]')).toBeNull()
    expect(onAddSkill).toHaveBeenCalledTimes(1)
    expect(onAddSkill).toHaveBeenCalledWith(expect.objectContaining({ id: `imported-${remoteId}` }))
  })

  it('installs a Marketplace Skill whose signed entry still uses a retired ID', async () => {
    const renamed = SOMA_CLOUD_SKILLS.find(
      (candidate): candidate is (typeof SOMA_CLOUD_SKILLS)[number] & { legacyId: string } =>
        'legacyId' in candidate &&
        typeof candidate.legacyId === 'string' &&
        !SOMA_BUNDLED_SKILLS.some(
          (bundled) => canonicalSomaSkillId(bundled.id) === canonicalSomaSkillId(candidate.id)
        )
    )!
    const legacyId = renamed.legacyId
    const snapshotId = 'a'.repeat(64)
    useSomaMarketplaceStore.setState({
      entries: [
        {
          id: legacyId,
          displayName: renamed.name,
          summary: renamed.description,
          category: 'Data Analysis',
          version: renamed.version,
          publisher: { name: 'Soma', url: 'https://soma.restin.top' },
          source: {
            repository: 'https://github.com/M-houres/Soma',
            commit: 'a'.repeat(40),
            path: `skills/${legacyId}`
          },
          license: renamed.license
        }
      ],
      loaded: true,
      error: false
    })
    const listSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        snapshotId,
        revision: 'b'.repeat(64),
        entries: [{ id: legacyId, version: renamed.version }]
      }
    })
    const installSkillMarketplace = vi.fn().mockResolvedValue({
      ok: true,
      value: { id: `imported-${renamed.id}`, status: 'imported', version: renamed.version }
    })
    const installedSkill: SkillView = {
      ...skill(renamed.id),
      displayName: renamed.name,
      description: renamed.description
    }
    const loadSkills = vi.fn(async () => {
      useSettingsStore.setState({ skills: [installedSkill], skillsLoaded: true })
    })
    window.api = {
      settings: {
        installBundledSkill: vi.fn(),
        listSkillMarketplace,
        installSkillMarketplace
      }
    } as unknown as Window['api']
    useSettingsStore.setState({ loadSkills })
    const onAddSkill = vi.fn()

    await act(async () => {
      root.render(
        <ComposerResourceRecommendations
          question={renamed.name}
          skills={[]}
          connectors={[]}
          selectedSkillIds={[]}
          onAddSkill={onAddSkill}
          onOpenConnector={vi.fn()}
        />
      )
      await Promise.resolve()
    })

    const suggestion = container.querySelector<HTMLButtonElement>(
      `button[aria-label="Add suggested skill ${presentSkillName({ ...skill(renamed.id), displayName: renamed.name })}"]`
    )
    expect(suggestion).not.toBeNull()
    await act(async () => suggestion?.click())
    await act(async () =>
      document.body
        .querySelector<HTMLButtonElement>('[data-testid="skill-install-confirm"]')
        ?.click()
    )
    await act(async () => undefined)

    expect(installSkillMarketplace).toHaveBeenCalledWith(
      expect.objectContaining({ id: legacyId, snapshotId })
    )
    expect(onAddSkill).toHaveBeenCalledWith(installedSkill)
  })
})
