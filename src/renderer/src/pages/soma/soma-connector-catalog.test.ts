import { describe, expect, it } from 'vitest'

import type { ConnectorView, CustomServerView } from '../../../../shared/settings'

import {
  buildSomaConnectorCatalog,
  groupSomaConnectorCatalog,
  isSomaConnectorCatalogItemConfiguredEnabled,
  isSomaConnectorCatalogItemRunnable,
  presentSomaConnectorCatalogDomainId,
  presentSomaConnectorCatalogName
} from './soma-connector-catalog'

const connector = (id: string, displayName = id): ConnectorView => ({
  id,
  name: id,
  displayName,
  description: `${displayName} 内置数据源`,
  sources: [displayName],
  requiresNcbi: false,
  enabled: true,
  autoAllow: false,
  group: 'featured'
})

const customServer = (
  id: string,
  displayName = id,
  overrides: Partial<CustomServerView> = {}
): CustomServerView => ({
  id,
  name: id,
  displayName,
  description: `${displayName} 自定义服务`,
  transport: 'stdio',
  enabled: true,
  command: 'node',
  args: ['server.js'],
  ...overrides
})

describe('Soma unified connector catalog', () => {
  it('counts built-in and custom MCP resources with collision-safe physical keys', () => {
    const catalog = buildSomaConnectorCatalog(
      [connector('pubmed', 'PubMed')],
      [customServer('pubmed', '自定义 PubMed')]
    )

    expect(catalog).toHaveLength(2)
    expect(new Set(catalog.map((item) => item.key)).size).toBe(2)
    expect(catalog.map(presentSomaConnectorCatalogName)).toEqual([
      'PubMed 生物医学文献',
      '自定义 PubMed'
    ])
    expect(catalog.map(presentSomaConnectorCatalogDomainId)).toEqual([
      'literature',
      'custom-mcp'
    ])
  })

  it('keeps custom MCP resources in a separate taxonomy group', () => {
    const sections = groupSomaConnectorCatalog(
      buildSomaConnectorCatalog(
        [connector('pubmed', 'PubMed')],
        [customServer('local-search', '本地检索')]
      )
    )

    expect(sections[0]?.label).not.toBe('自定义连接器')
    expect(sections.at(-1)).toMatchObject({
      id: 'custom-mcp',
      label: '自定义连接器',
      groups: [{ id: 'custom-mcp', label: 'MCP 服务' }]
    })
  })

  it('searches both resource sources and keeps configured custom services in enabled-only mode', () => {
    const catalog = buildSomaConnectorCatalog(
      [connector('pubmed', 'PubMed')],
      [
        customServer('local-search', '本地检索'),
        customServer('broken', '损坏服务', { availability: 'unauthenticated' })
      ],
      { query: '本地' }
    )
    expect(catalog.map(presentSomaConnectorCatalogName)).toEqual(['本地检索'])
    expect(buildSomaConnectorCatalog([], [customServer('broken', '损坏服务', {
      availability: 'unauthenticated'
    })], { enabledOnly: true })).toHaveLength(1)
    expect(buildSomaConnectorCatalog([], [customServer('off', '已关闭', {
      enabled: false
    })], { enabledOnly: true })).toHaveLength(0)
  })

  it('separates the global enabled setting from the current runnable state', () => {
    const [unauthenticated] = buildSomaConnectorCatalog(
      [],
      [customServer('oauth', '需要登录', { availability: 'unauthenticated' })]
    )
    const [checking] = buildSomaConnectorCatalog(
      [],
      [customServer('checking', '检查中', { checking: true })]
    )
    const [ready] = buildSomaConnectorCatalog([], [customServer('ready', '已就绪')])

    expect(isSomaConnectorCatalogItemConfiguredEnabled(unauthenticated!)).toBe(true)
    expect(isSomaConnectorCatalogItemRunnable(unauthenticated!)).toBe(false)
    expect(isSomaConnectorCatalogItemConfiguredEnabled(checking!)).toBe(true)
    expect(isSomaConnectorCatalogItemRunnable(checking!)).toBe(false)
    expect(isSomaConnectorCatalogItemConfiguredEnabled(ready!)).toBe(true)
    expect(isSomaConnectorCatalogItemRunnable(ready!)).toBe(true)
  })
})
