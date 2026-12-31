// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { SkillView } from '../../../../shared/settings'

import {
  buildSomaResearchRecoveryDoc,
  clearSomaResearchRecovery,
  composerDocContainsSomaResearchRecovery,
  migrateLegacySomaResearchNavigation,
  readSomaResearchRecovery,
  retargetSomaResearchRecovery,
  resolveSomaResearchRecoveryProjectId,
  SOMA_NAVIGATION_STORAGE_KEY,
  SOMA_RESEARCH_RECOVERY_STORAGE_KEY
} from './soma-research-recovery'

const literatureSkill: SkillView = {
  id: 'literature-review',
  name: 'literature-review',
  displayName: 'Literature review',
  description: 'Search and synthesize literature',
  source: 'featured',
  updatedAt: '2026-01-01T00:00:00.000Z',
  enabled: true
}

describe('Soma legacy research draft recovery', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('moves the retired launcher draft out of navigation storage without dropping content', () => {
    window.localStorage.setItem(
      SOMA_NAVIGATION_STORAGE_KEY,
      JSON.stringify({
        page: 'new-research',
        sidebarCollapsed: true,
        researchDraft: {
          question: '分析肥胖与糖尿病的共享机制',
          projectId: 'project-metabolism',
          skillIds: ['literature-review', 'literature-review']
        }
      })
    )

    migrateLegacySomaResearchNavigation(window.localStorage.getItem(SOMA_NAVIGATION_STORAGE_KEY))

    expect(JSON.parse(window.localStorage.getItem(SOMA_NAVIGATION_STORAGE_KEY)!)).toEqual({
      page: 'new-research',
      sidebarCollapsed: true
    })
    expect(readSomaResearchRecovery()).toMatchObject({
      question: '分析肥胖与糖尿病的共享机制',
      projectId: 'project-metabolism',
      skillIds: ['literature-review']
    })
  })

  it('does not replace an already captured recovery with stale navigation data', () => {
    window.localStorage.setItem(
      SOMA_NAVIGATION_STORAGE_KEY,
      JSON.stringify({
        researchDraft: { question: 'old copy', projectId: 'project-a', skillIds: [] }
      })
    )
    migrateLegacySomaResearchNavigation(window.localStorage.getItem(SOMA_NAVIGATION_STORAGE_KEY))
    const captured = readSomaResearchRecovery()!

    window.localStorage.setItem(
      SOMA_NAVIGATION_STORAGE_KEY,
      JSON.stringify({
        researchDraft: { question: 'stale second copy', projectId: 'project-b', skillIds: [] }
      })
    )
    migrateLegacySomaResearchNavigation(window.localStorage.getItem(SOMA_NAVIGATION_STORAGE_KEY))

    expect(readSomaResearchRecovery()).toEqual(captured)
  })

  it('keeps the draft in its original Project and never silently moves it elsewhere', () => {
    const recovery = {
      version: 1 as const,
      createdAt: 1,
      question: 'question',
      projectId: 'deleted-project',
      skillIds: []
    }
    expect(
      resolveSomaResearchRecoveryProjectId(recovery, [{ id: 'other-project', updatedAt: 99 }])
    ).toBeUndefined()
  })

  it('keeps a legacy draft without a Project parked instead of using the newest Project', () => {
    expect(
      resolveSomaResearchRecoveryProjectId(
        { version: 1, createdAt: 1, question: 'question', skillIds: [] },
        [
          { id: 'older', updatedAt: 1 },
          { id: 'archived', updatedAt: 100, archivedAt: 2 },
          { id: 'newest', updatedAt: 50 }
        ]
      )
    ).toBeUndefined()
  })

  it('rebuilds enabled Skills and makes unavailable Skills visible instead of silently dropping them', () => {
    const recovery = {
      version: 1 as const,
      createdAt: 1,
      question: '  分析这批数据  ',
      skillIds: ['literature-review', 'disabled-skill', 'missing-skill']
    }
    const plan = buildSomaResearchRecoveryDoc(recovery, [
      literatureSkill,
      { ...literatureSkill, id: 'disabled-skill', enabled: false }
    ])

    expect(plan).toMatchObject({
      restoredSkillIds: ['literature-review'],
      unavailableSkills: [
        { id: 'disabled-skill', label: 'Literature review', reason: 'disabled' },
        { id: 'missing-skill', label: 'missing-skill', reason: 'missing' }
      ]
    })
    expect(plan?.doc).toEqual({
      nodes: [
        { type: 'skill', id: 'literature-review', name: '文献综述' },
        { type: 'text', text: ' ' },
        { type: 'text', text: '分析这批数据' },
        {
          type: 'text',
          text: '\n\n[旧版草稿恢复提示：以下技能当前不可用，未加入草稿：Literature review、missing-skill。请在科研技能库启用或重新安装后再添加。]'
        }
      ]
    })
    expect(composerDocContainsSomaResearchRecovery(plan!.doc, recovery, plan!)).toBe(true)
    expect(
      composerDocContainsSomaResearchRecovery(
        { nodes: [{ type: 'text', text: '分析这批数据' }] },
        recovery,
        plan!
      )
    ).toBe(false)
  })

  it('only clears the recovery instance a caller actually applied', () => {
    window.localStorage.setItem(
      'soma.product.research-draft-recovery.v1',
      JSON.stringify({ version: 1, createdAt: 7, question: 'keep me', skillIds: [] })
    )

    clearSomaResearchRecovery(6)
    expect(readSomaResearchRecovery()?.createdAt).toBe(7)

    clearSomaResearchRecovery(7)
    expect(readSomaResearchRecovery()).toBeUndefined()
  })

  it('retargets a parked draft only after an explicit target is provided', () => {
    window.localStorage.setItem(
      SOMA_RESEARCH_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        createdAt: 11,
        question: 'restore this question',
        projectId: 'deleted-project',
        skillIds: ['literature-review']
      })
    )

    expect(retargetSomaResearchRecovery(10, 'project-b')).toBe(false)
    expect(readSomaResearchRecovery()?.projectId).toBe('deleted-project')

    expect(retargetSomaResearchRecovery(11, 'project-b')).toBe(true)
    expect(readSomaResearchRecovery()).toEqual({
      version: 1,
      createdAt: 11,
      question: 'restore this question',
      projectId: 'project-b',
      skillIds: ['literature-review']
    })
  })
})
