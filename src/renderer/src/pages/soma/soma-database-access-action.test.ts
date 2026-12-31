import { describe, expect, it } from 'vitest'

import { SOMA_DATABASE_SOURCES } from './soma-database-sources.generated'
import {
  presentDatabaseSourceAccessPathLabel,
  presentDatabaseSourcePrimaryAction,
  type SomaDatabaseAccessActionStatus
} from './soma-database-source-catalog'

const statusFor = (
  source: (typeof SOMA_DATABASE_SOURCES)[number]
): SomaDatabaseAccessActionStatus => {
  if (source.accessPath === 'connector') return 'not_connected'
  if (source.accessPath === 'application') return 'needs_application'
  if (source.accessPath === 'paid') return 'paid'
  if (source.accessPath === 'directory') return 'directory_only'
  return 'not_connected'
}

const looksLikeOpen = (label: string): boolean => /打开|open/iu.test(label)

describe('database source primary action', () => {
  it('gives every audited source exactly one action that matches its accessPath', () => {
    expect(SOMA_DATABASE_SOURCES).toHaveLength(248)
    for (const source of SOMA_DATABASE_SOURCES) {
      const action = presentDatabaseSourcePrimaryAction(source, statusFor(source), 'zh-Hans')
      expect(action.kind, source.id).toBe(source.accessPath)
      expect(action.label.trim().length, source.id).toBeGreaterThan(0)
      expect(action.hint.trim().length, source.id).toBeGreaterThan(0)
    }
  })

  it('never presents paid or application-only sources as an open action', () => {
    for (const source of SOMA_DATABASE_SOURCES) {
      const action = presentDatabaseSourcePrimaryAction(source, statusFor(source), 'zh-Hans')
      if (source.accessPath === 'paid') {
        expect(action.label, source.id).toBe('需订阅')
        expect(action.hint, source.id).toContain('需要机构或个人订阅')
        expect(looksLikeOpen(action.label), source.id).toBe(false)
      }
      if (source.accessPath === 'application') {
        expect(action.label, source.id).toBe('去申请')
        expect(action.hint, source.id).toContain('需要提交申请')
        expect(looksLikeOpen(action.label), source.id).toBe(false)
      }
      if (source.accessPath === 'directory') {
        expect(action.href, source.id).toBe(source.entryUrl || source.officialHome)
        expect(action.label, source.id).toBe('打开官网')
        expect(action.hint, source.id).toContain('尚未接入自动取数')
      }
    }
  })

  it('routes an unconnected connector source to the real Connectors page', () => {
    const connectorSources = SOMA_DATABASE_SOURCES.filter(
      (source) => source.accessPath === 'connector'
    )
    expect(connectorSources).toHaveLength(47)
    for (const source of connectorSources) {
      const action = presentDatabaseSourcePrimaryAction(source, 'not_connected', 'zh-Hans')
      expect(action.label, source.id).toBe('连接')
      expect(action.href, source.id).toBeUndefined()
    }
  })

  it('offers a direct research action for a connected connector source', () => {
    for (const source of SOMA_DATABASE_SOURCES.filter(
      (candidate) => candidate.accessPath === 'connector'
    )) {
      const action = presentDatabaseSourcePrimaryAction(source, 'connected', 'zh-Hans')
      expect(action.label, source.id).toBe('用于科研')
      expect(action.href, source.id).toBeUndefined()
      expect(action.hint, source.id).toContain(`「${source.name}」会作为短标签加入`)
      expect(action.hint, source.id).not.toContain('http')
    }
  })

  it('never hands the renderer an unsupported soma:// route', () => {
    for (const source of SOMA_DATABASE_SOURCES) {
      for (const status of ['connected', 'not_connected'] as const) {
        const action = presentDatabaseSourcePrimaryAction(source, status, 'zh-Hans')
        if (action.href?.startsWith('soma://')) {
          expect(action.href, source.id).toMatch(/^soma:\/\/case\//u)
        }
      }
    }
  })

  it('opens a browser source at entryUrl and falls back to its official home', () => {
    const browserSources = SOMA_DATABASE_SOURCES.filter((source) => source.accessPath === 'browser')
    expect(browserSources).toHaveLength(91)
    for (const source of browserSources) {
      const action = presentDatabaseSourcePrimaryAction(source, 'not_connected', 'zh-Hans')
      const expected = source.entryUrl.trim() || source.officialHome?.trim() || undefined
      if (expected) {
        expect(action.label, source.id).toBe('在浏览器打开')
        expect(action.href, source.id).toBe(expected)
      } else {
        expect(action.href, source.id).toBeUndefined()
        expect(action.label, source.id).toBe('暂无入口')
      }
    }
  })

  it('keeps the five access-path badges in one place', () => {
    const counts = SOMA_DATABASE_SOURCES.reduce<Record<string, number>>((total, source) => {
      total[presentDatabaseSourceAccessPathLabel(source, 'zh-Hans')] =
        (total[presentDatabaseSourceAccessPathLabel(source, 'zh-Hans')] ?? 0) + 1
      return total
    }, {})
    expect(counts).toEqual({
      连接器直连: 47,
      浏览器: 91,
      需申请: 52,
      需订阅: 6,
      官网获取: 52
    })
  })
})
