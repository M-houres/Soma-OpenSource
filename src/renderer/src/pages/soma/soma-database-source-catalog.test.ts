import { describe, expect, it } from 'vitest'
import { CONNECTOR_CATALOG } from '@aipoch/connector-builtins/catalog'

import {
  buildSomaDatabaseSourceCatalog,
  hasSomaDatabaseDirectRoute,
  groupSomaDatabaseSources,
  isSomaDatabaseSourceReady,
  presentDatabaseSourceAccessHint,
  presentDatabaseSourceAccessLabel,
  presentDatabaseSourceAccessMode,
  presentDatabaseAccessPathLabel,
  presentDatabaseSourceMetadataLine,
  presentDatabaseSourceResourceType,
  presentDatabaseSourceIntroduction,
  presentDatabaseSourceConnector,
  presentDatabaseSourceLicense,
  presentDatabaseSourceLimitations,
  presentDatabaseSourceRateLimit,
  presentDatabaseSourceVerificationDate,
  sortSomaDatabaseSources,
  SOMA_DATABASE_SOURCE_COUNT
} from './soma-database-source-catalog'
import { SOMA_DATABASE_CONNECTOR_IDS } from './soma-database-connector-map'

describe('Soma database source catalog', () => {
  it('imports every researched source with a stable identity', () => {
    expect(SOMA_DATABASE_SOURCE_COUNT).toBe(248)
    const catalog = buildSomaDatabaseSourceCatalog()
    expect(catalog).toHaveLength(248)
    expect(new Set(catalog.map((source) => source.id)).size).toBe(248)
    expect(
      catalog.every((source) => {
        try {
          return new URL(source.officialHome).hostname.length > 0
        } catch {
          return false
        }
      })
    ).toBe(true)
  })

  it('searches official names and accessions without treating a catalog entry as connected', () => {
    const catalog = buildSomaDatabaseSourceCatalog('NHANES')
    expect(catalog).toHaveLength(1)
    expect(catalog[0]).toMatchObject({
      id: 'SOMA-DB-0001',
      category: 'clinical-population',
      adapterRoute: 'FILE',
      readiness: 'READY_FILE'
    })
    expect(catalog[0]).not.toHaveProperty('connected')
    expect(catalog[0]).not.toHaveProperty('authorized')
  })

  it('keeps connector-backed sources separate from catalog-only entries', () => {
    const catalog = buildSomaDatabaseSourceCatalog()
    const slugs = new Set(catalog.map((source) => source.slug))
    const mappings = Object.entries(SOMA_DATABASE_CONNECTOR_IDS)
    const connectorIds = new Set(CONNECTOR_CATALOG.map((connector) => connector.id))
    // The map is the source of truth: count mapped sources instead of freezing a migration-era snapshot.
    expect(mappings).toHaveLength(
      catalog.filter((source) => Boolean(SOMA_DATABASE_CONNECTOR_IDS[source.slug])).length
    )
    for (const [slug, connectorId] of mappings) {
      expect(slugs.has(slug)).toBe(true)
      expect(connectorId.length).toBeGreaterThan(0)
      expect(connectorIds.has(connectorId)).toBe(true)
    }
  })

  it('presents connector names in both product languages without leaking internal ids', () => {
    const nhanes = buildSomaDatabaseSourceCatalog('NHANES')[0]!
    expect(presentDatabaseSourceConnector(nhanes, 'zh-Hans')).toEqual({
      id: 'research-browser',
      label: '网页取数'
    })
    expect(presentDatabaseSourceConnector(nhanes, 'en')).toEqual({
      id: 'research-browser',
      label: 'Web retrieval'
    })
    expect(presentDatabaseSourceConnector(nhanes, 'en')?.label).not.toBe('research-browser')

    for (const source of buildSomaDatabaseSourceCatalog()) {
      const connector = presentDatabaseSourceConnector(source, 'en')
      if (!connector) continue
      expect(connector.label).not.toBe(connector.id)
      expect(connector.label).not.toMatch(/[\u3400-\u9fff]/u)
    }
  })

  it('introduces a source from audited fields without claiming a live Connector', () => {
    const source = buildSomaDatabaseSourceCatalog('NHANES')[0]!
    const introduction = presentDatabaseSourceIntroduction(source, 'zh-Hans')
    expect(introduction).toContain('NHANES（National Health and Nutrition Examination Survey）')
    expect(introduction).toContain('临床与人群')
    expect(introduction).not.toContain('来源页面简介')
    expect(introduction).not.toContain('is the only national survey')
    expect(introduction).not.toContain('数据级别')
    expect(introduction).not.toContain('主要访问方式')
    expect(introduction).not.toContain('规划能力')
    expect(introduction).not.toContain('已连接')

    const english = presentDatabaseSourceIntroduction(source, 'en')
    expect(english).toContain('NHANES')
    expect(english).toContain('Clinical & population')
    expect(english).not.toMatch(/[\u3400-\u9fff]/u)
    expect(presentDatabaseSourceResourceType(source, 'en')).toBe(
      'Population surveys, cohorts and registries'
    )
    expect(presentDatabaseSourceAccessMode(source, 'en')).toBe('File download')
    expect(presentDatabaseSourceMetadataLine(source, 'en')).toBe(
      'Population surveys, cohorts and registries'
    )
    expect(presentDatabaseSourceMetadataLine(source, 'zh-Hans')).toContain('人群调查/队列/登记库')

    for (const source of buildSomaDatabaseSourceCatalog()) {
      expect(presentDatabaseSourceIntroduction(source, 'zh-Hans').trim().length).toBeGreaterThan(
        100
      )
    }
  })

  it('uses audited access states instead of inferring connection or payment from the transport', () => {
    const catalog = buildSomaDatabaseSourceCatalog()
    const counts = catalog.reduce<Record<string, number>>((total, source) => {
      total[source.accessState] = (total[source.accessState] ?? 0) + 1
      return total
    }, {})

    expect(counts).toEqual({
      direct: 150,
      application: 55,
      login: 19,
      paid: 6,
      directory: 18
    })
    expect(
      presentDatabaseSourceAccessLabel(
        catalog.find((source) => source.id === 'SOMA-DB-0001')!,
        'zh-Hans'
      )
    ).toBe('可下载')
    expect(
      presentDatabaseSourceAccessLabel(
        catalog.find((source) => source.id === 'SOMA-DB-0002')!,
        'zh-Hans'
      )
    ).toBe('需申请')
    expect(
      presentDatabaseSourceAccessLabel(
        catalog.find((source) => source.id === 'SOMA-DB-0006')!,
        'zh-Hans'
      )
    ).toBe('需订阅')
    expect(
      presentDatabaseSourceAccessLabel(
        catalog.find((source) => source.id === 'SOMA-DB-0008')!,
        'zh-Hans'
      )
    ).toBe('需登录')
    expect(
      presentDatabaseSourceAccessLabel(
        catalog.find((source) => source.id === 'SOMA-DB-0022')!,
        'zh-Hans'
      )
    ).toBe('待接入')
    expect(
      presentDatabaseSourceAccessHint(
        catalog.find((source) => source.id === 'SOMA-DB-0010')!,
        'zh-Hans'
      )
    ).toBe('可在官网浏览或手动检索，暂未提供稳定的自动取数路径。')
    expect(isSomaDatabaseSourceReady(catalog.find((source) => source.id === 'SOMA-DB-0001')!)).toBe(
      true
    )
    expect(isSomaDatabaseSourceReady(catalog.find((source) => source.id === 'SOMA-DB-0010')!)).toBe(
      false
    )
    const readinessCounts = catalog.reduce<Record<string, number>>((total, source) => {
      total[source.readiness] = (total[source.readiness] ?? 0) + 1
      return total
    }, {})
    expect(readinessCounts).toEqual({
      READY_API: 66,
      READY_FILE: 22,
      BROWSER_FLOW: 72,
      PARTIAL_ACCESS: 25,
      APPLICATION_FLOW: 31,
      NEEDS_AUTH: 13,
      NEEDS_ENDPOINT: 16,
      NEEDS_RETEST: 3
    })
  })

  it('turns audit-only limitations into access and use conditions', () => {
    const catalog = buildSomaDatabaseSourceCatalog()
    const nhanes = catalog.find((source) => source.id === 'SOMA-DB-0001')!
    expect(presentDatabaseSourceLimitations(nhanes, 'zh-Hans')).toEqual([
      '通常以文件或批量数据包提供，需要预留下载、存储与版本管理时间。',
      '数据按周期发布，需要下载后整理；没有统一的即时查询接口。'
    ])

    const controlled = catalog.find((source) => source.id === 'SOMA-DB-0027')!
    expect(presentDatabaseSourceLimitations(controlled, 'zh-Hans').join(' ')).not.toMatch(
      /实现|验收/u
    )

    for (const source of catalog) {
      const visible = presentDatabaseSourceLimitations(source, 'zh-Hans').join(' ')
      expect(visible).not.toMatch(
        /不属于单次检索接口|未证明存在稳定的机器可读取数接口|公开层与受控层需要分开实现和验收|后续由数据包\/解析器处理/u
      )
    }
  })

  it('separates verified licenses from catalogue placeholders', () => {
    const catalog = buildSomaDatabaseSourceCatalog()
    const unverified = catalog.find((source) => source.id === 'SOMA-DB-0001')!
    expect(presentDatabaseSourceLicense(unverified, 'zh-Hans')).toEqual({
      text: '本目录尚未核验该来源的具体许可条款。下载、分析、再分发或发表前，请以来源官网公布的数据许可、使用协议和引用要求为准。',
      verified: false
    })

    const omop = catalog.find((source) => source.id === 'SOMA-DB-0241')!
    expect(omop.licenseTerms).toContain('Apache-2.0')
    expect(presentDatabaseSourceLicense(omop, 'zh-Hans')).toEqual({
      text: omop.licenseTerms,
      verified: true
    })

    expect(presentDatabaseSourceRateLimit(unverified, 'zh-Hans')).toBe(
      '目录未记录固定限额；以来源官网公布的配额和调用规则为准。'
    )
  })

  it('groups the directory by the same research domains shown in the UI', () => {
    const groups = groupSomaDatabaseSources(buildSomaDatabaseSourceCatalog(), 'zh-Hans')
    expect(groups.map((group) => [group.id, group.items.length])).toEqual([
      ['clinical-population', 69],
      ['genomics-omics', 63],
      ['protein-pathway', 34],
      ['drug-toxicology', 24],
      ['imaging-neuro', 16],
      ['literature-repositories', 29],
      ['clinical-knowledge', 13]
    ])
    expect(groups.map((group) => group.label)).toEqual([
      '临床与人群',
      '基因组与组学',
      '分子与通路',
      '药物与化学',
      '影像与神经',
      '文献索引与数据仓储',
      '临床知识与标准'
    ])
    expect(groups.flatMap((group) => group.items)).toHaveLength(SOMA_DATABASE_SOURCE_COUNT)
    expect(new Set(groups.flatMap((group) => group.items.map((item) => item.id))).size).toBe(
      SOMA_DATABASE_SOURCE_COUNT
    )
  })

  it('presents access-path filters and verification dates in the active language', () => {
    expect(presentDatabaseAccessPathLabel('connector', 'zh-Hans')).toBe('连接器直连')
    expect(presentDatabaseAccessPathLabel('browser', 'en')).toBe('Browser')
    expect(
      presentDatabaseSourceVerificationDate(
        {
          ...buildSomaDatabaseSourceCatalog()[0]!,
          lastVerifiedAt: '2026-12-05T00:00:00.000Z'
        },
        'zh-Hans'
      )
    ).toContain('2026')
    expect(presentDatabaseSourceVerificationDate(buildSomaDatabaseSourceCatalog()[0]!, 'en')).toBe(
      undefined
    )
  })

  it('puts usable sources before directory-only entries in recommended order', () => {
    const sources = buildSomaDatabaseSourceCatalog()
    const sorted = sortSomaDatabaseSources(sources, 'zh-Hans', 'recommended')
    const firstDirectory = sorted.findIndex((source) => source.accessPath === 'directory')
    expect(firstDirectory).toBeGreaterThan(0)
    expect(sorted.slice(firstDirectory).every((source) => source.accessPath === 'directory')).toBe(
      true
    )
    expect(isSomaDatabaseSourceReady(sorted[0]!)).toBe(true)
  })

  it('puts enabled Connector sources first when connection state is available', () => {
    const sorted = sortSomaDatabaseSources(
      buildSomaDatabaseSourceCatalog(),
      'zh-Hans',
      'recommended',
      new Set(['clinical-trials'])
    )
    expect(sorted[0]?.id).toBe('SOMA-DB-0012')
  })

  it('distinguishes an actionable route from verified retrieval readiness', () => {
    const catalog = buildSomaDatabaseSourceCatalog()
    const nhanes = catalog.find((source) => source.id === 'SOMA-DB-0001')!
    const geo = catalog.find((source) => source.id === 'SOMA-DB-0027')!
    const seer = catalog.find((source) => source.id === 'SOMA-DB-0002')!
    expect(hasSomaDatabaseDirectRoute(nhanes)).toBe(true)
    expect(isSomaDatabaseSourceReady(nhanes)).toBe(true)
    expect(hasSomaDatabaseDirectRoute(geo)).toBe(false)
    expect(hasSomaDatabaseDirectRoute(seer)).toBe(false)
  })

  it('uses a published taxonomy for grouping when one is supplied', () => {
    const groups = groupSomaDatabaseSources(buildSomaDatabaseSourceCatalog(), 'zh-Hans', [
      {
        id: 'combined',
        sourceCategoryIds: ['clinical-population', 'genomics-omics'],
        zhLabel: '合并分类',
        enLabel: 'Combined',
        zhDescription: '测试分类',
        enDescription: 'Test group'
      }
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ id: 'combined', label: '合并分类' })
    expect(groups[0]?.items).toHaveLength(69 + 63)
  })

  it('returns an empty result for a query that matches no source', () => {
    expect(buildSomaDatabaseSourceCatalog('no-such-database-zzzz')).toEqual([])
  })

  it('includes the audited clinical-data and oncology knowledge-base gaps', () => {
    for (const [query, id] of [
      ['OMOP', 'SOMA-DB-0241'],
      ['OHDSI', 'SOMA-DB-0241'],
      ['CDISC', 'SOMA-DB-0242'],
      ['FHIR', 'SOMA-DB-0243'],
      ['REDCap', 'SOMA-DB-0244'],
      ['DrugBank', 'SOMA-DB-0245'],
      ['OncoKB', 'SOMA-DB-0246'],
      ['COSMIC', 'SOMA-DB-0247'],
      ['LiverTox', 'SOMA-DB-0248'],
      ['PharmGKB', 'SOMA-DB-0208']
    ]) {
      expect(buildSomaDatabaseSourceCatalog(query).map((source) => source.id)).toContain(id)
    }
  })
})
